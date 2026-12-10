/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.i18n;

import com.percussion.tablefactory.PSJdbcDbmsDef;
import com.percussion.util.PSSqlHelper;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

/**
 * One-time upgrade migrator for locale codes and content-usable defaults (GH-1547, GH-7987).
 *
 * <p>Targets:
 *
 * <ul>
 *   <li>{@code PSX_PERSISTEDPROPERTYVALUES.PROPERTYVALUE} where {@code PROPERTYNAME='sys_lang'}
 *   <li>{@code CONTENTSTATUS.LOCALE} (issue text may call this CT_LOCALE) bare {@code es} → {@code
 *       es-es}
 *   <li>{@code RXLOCALE.CONTENTUSABLE}: pre-8.2 locales that are configured and enabled ({@code
 *       STATUS=1}) but predate the flag ({@code CONTENTUSABLE IS NULL}) are stamped content-enabled
 *       ({@code =1}). Rows that already carry an explicit flag — including newly backfilled 8.2
 *       seed rows, which ship disabled ({@code =0}) except {@code en-us} — are never touched.
 *   <li>{@code RXLOCALE} duplicate language strings: when a pre-existing locale matches the name of
 *       a newly backfilled 8.2 locale, the surviving (pre-existing) row absorbs the duplicate's
 *       property values ({@code RXLOCALEPROPERTY} entries, base flag, blank display fields) and the
 *       duplicate row is removed so each code resolves to exactly one locale.
 * </ul>
 *
 * <p>Uses portable prepared statements against table names qualified via {@link PSSqlHelper} (same
 * idiom as {@code PSLocaleHandler} / tablefactory-style updates). Never deletes user content rows.
 * Runs inside a single transaction; dry-run counts only and rolls back.
 */
public final class PSLocaleCodeMigrator {

  public static final String TABLE_PERSISTED_VALUES = "PSX_PERSISTEDPROPERTYVALUES";
  public static final String TABLE_CONTENT_STATUS = "CONTENTSTATUS";
  /** Repository table holding locale definitions (GH-7987 stamp/merge target). */
  public static final String TABLE_RXLOCALE = "RXLOCALE";
  /** Repository table holding per-locale property values re-keyed by the merge. */
  public static final String TABLE_RXLOCALE_PROPERTY = "RXLOCALEPROPERTY";
  /** Repository table holding locale format profiles keyed by language string. */
  public static final String TABLE_RXLOCALE_FORMAT = "RXLOCALEFORMAT";
  public static final String PROP_SYS_LANG = "sys_lang";

  private final Consumer<String> log;

  /**
   * @param log sink for operator-visible messages; must not be {@code null}
   */
  public PSLocaleCodeMigrator(Consumer<String> log) {
    this.log = Objects.requireNonNull(log, "log");
  }

  /**
   * Runs the migration on an open connection.
   *
   * @param conn open JDBC connection (caller owns lifecycle)
   * @param dbmsDef repository DBMS definition used for table qualification
   * @param dryRun when {@code true}, counts and logs would-be rewrites but does not commit
   * @return scan/rewrite counts
   * @throws SQLException on JDBC failure (connection left rolled back when possible)
   */
  public Result migrate(Connection conn, PSJdbcDbmsDef dbmsDef, boolean dryRun)
      throws SQLException {
    Objects.requireNonNull(conn, "conn");
    Objects.requireNonNull(dbmsDef, "dbmsDef");

    boolean previousAutoCommit = conn.getAutoCommit();
    conn.setAutoCommit(false);
    try {
      Result result = new Result();
      rewriteSysLangRows(conn, dbmsDef, dryRun, result);
      List<ContentLocaleRow> movedContentLocales = rewriteContentLocaleRows(conn, dbmsDef, dryRun, result);
      // Merge before any usability writes: the carry and the stamp set explicit flags,
      // which would erase the NULL-versus-explicit discriminator used to identify
      // pre-existing rows during survivor selection.
      mergeDuplicateLocales(conn, dbmsDef, dryRun, result);
      carryUsabilityToMigrationDestinations(conn, dbmsDef, dryRun, result, movedContentLocales);
      stampContentUsableForEnabledLocales(conn, dbmsDef, dryRun, result);

      if (dryRun) {
        conn.rollback();
        log.accept(
            "i18n locale migration dry-run complete (rolled back): "
                + "sys_lang rewritten="
                + result.sysLangRewritten()
                + "/"
                + result.sysLangScanned()
                + ", CONTENTSTATUS.LOCALE rewritten="
                + result.contentLocaleRewritten()
                + "/"
                + result.contentLocaleScanned()
                + ", CONTENTUSABLE stamped="
                + result.contentUsableStamped()
                + ", usability carried="
                + result.contentLocaleUsabilityCarried()
                + ", duplicate locales merged="
                + result.duplicateLocalesMerged()
                + " (rows removed="
                + result.duplicateLocaleRowsRemoved()
                + ")");
      } else {
        conn.commit();
        log.accept(
            "i18n locale migration committed: "
                + "sys_lang rewritten="
                + result.sysLangRewritten()
                + "/"
                + result.sysLangScanned()
                + ", CONTENTSTATUS.LOCALE rewritten="
                + result.contentLocaleRewritten()
                + "/"
                + result.contentLocaleScanned()
                + ", CONTENTUSABLE stamped="
                + result.contentUsableStamped()
                + ", usability carried="
                + result.contentLocaleUsabilityCarried()
                + ", duplicate locales merged="
                + result.duplicateLocalesMerged()
                + " (rows removed="
                + result.duplicateLocaleRowsRemoved()
                + ")");
      }
      return result;
    } catch (SQLException | RuntimeException e) {
      try {
        conn.rollback();
      } catch (SQLException rollbackEx) {
        e.addSuppressed(rollbackEx);
      }
      log.accept("i18n locale migration failed and rolled back: " + e.getMessage());
      throw e;
    } finally {
      try {
        conn.setAutoCommit(previousAutoCommit);
      } catch (SQLException ignore) {
        // leave connection state as-is if restore fails
      }
    }
  }

  private void rewriteSysLangRows(
      Connection conn, PSJdbcDbmsDef dbmsDef, boolean dryRun, Result result) throws SQLException {
    String table =
        PSSqlHelper.qualifyTableName(
            TABLE_PERSISTED_VALUES,
            dbmsDef.getDataBase(),
            dbmsDef.getSchema(),
            dbmsDef.getDriver());

    String selectSql =
        "SELECT USERNAME, PROPERTYNAME, CATEGORY, CONTEXT, PROPERTYVALUE FROM "
            + table
            + " WHERE PROPERTYNAME = ?";
    String updateSql =
        "UPDATE "
            + table
            + " SET PROPERTYVALUE = ? WHERE USERNAME = ? AND PROPERTYNAME = ? AND CATEGORY = ?"
            + " AND CONTEXT = ?";

    List<SysLangRow> pending = new ArrayList<>();
    try (PreparedStatement select = conn.prepareStatement(selectSql)) {
      select.setString(1, PROP_SYS_LANG);
      try (ResultSet rs = select.executeQuery()) {
        while (rs.next()) {
          result.sysLangScanned++;
          String user = rs.getString(1);
          String propName = rs.getString(2);
          String category = rs.getString(3);
          String context = rs.getString(4);
          String value = rs.getString(5);
          if (!PSLocaleCodeRewrite.sysLangNeedsRewrite(value)) {
            continue;
          }
          String rewritten = PSLocaleCodeRewrite.rewriteSysLang(value);
          pending.add(new SysLangRow(user, propName, category, context, value, rewritten));
        }
      }
    }

    if (pending.isEmpty()) {
      log.accept("sys_lang: no rows require rewrite (scanned=" + result.sysLangScanned + ")");
      return;
    }

    try (PreparedStatement update = conn.prepareStatement(updateSql)) {
      for (SysLangRow row : pending) {
        log.accept(
            "sys_lang rewrite user="
                + row.user
                + " context="
                + row.context
                + " "
                + row.from
                + " -> "
                + row.to
                + (dryRun ? " [dry-run]" : ""));
        if (!dryRun) {
          update.setString(1, row.to);
          update.setString(2, row.user);
          update.setString(3, row.propName);
          update.setString(4, row.category);
          update.setString(5, row.context);
          update.executeUpdate();
        }
        result.sysLangRewritten++;
      }
    }
  }

  /**
   * Rewrites non-canonical content locale codes and returns the moved rows so the caller can carry
   * usability to the destinations after duplicate merging.
   *
   * @return content rows whose locale string changed, never {@code null}
   */
  private List<ContentLocaleRow> rewriteContentLocaleRows(
      Connection conn, PSJdbcDbmsDef dbmsDef, boolean dryRun, Result result)
      throws SQLException {
    String table =
        PSSqlHelper.qualifyTableName(
            TABLE_CONTENT_STATUS, dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    // Scan all non-null locales so underscore/case forms are normalized; promote es → es-es.
    String selectSql = "SELECT CONTENTID, LOCALE FROM " + table + " WHERE LOCALE IS NOT NULL";
    String updateSql = "UPDATE " + table + " SET LOCALE = ? WHERE CONTENTID = ?";

    List<ContentLocaleRow> pending = new ArrayList<>();
    try (PreparedStatement select = conn.prepareStatement(selectSql);
        ResultSet rs = select.executeQuery()) {
      while (rs.next()) {
        result.contentLocaleScanned++;
        int contentId = rs.getInt(1);
        String locale = rs.getString(2);
        if (!PSLocaleCodeRewrite.contentLocaleNeedsRewrite(locale)) {
          continue;
        }
        String rewritten = PSLocaleCodeRewrite.rewriteContentLocale(locale);
        pending.add(new ContentLocaleRow(contentId, locale, rewritten));
      }
    }

    if (pending.isEmpty()) {
      log.accept(
          "CONTENTSTATUS.LOCALE: no rows require rewrite (scanned="
              + result.contentLocaleScanned
              + ")");
      return pending;
    }

    try (PreparedStatement update = conn.prepareStatement(updateSql)) {
      for (ContentLocaleRow row : pending) {
        log.accept(
            "CONTENTSTATUS.LOCALE rewrite contentId="
                + row.contentId
                + " "
                + row.from
                + " -> "
                + row.to
                + (dryRun ? " [dry-run]" : ""));
        if (!dryRun) {
          update.setString(1, row.to);
          update.setInt(2, row.contentId);
          update.executeUpdate();
        }
        result.contentLocaleRewritten++;
      }
    }

    return pending;
  }

  /**
   * Carries content usability to locales that received migrated content (GH-7987).
   *
   * <p>When a rewrite moves content across code strings (e.g. {@code es} → {@code es-es}, or
   * separator normalization such as {@code en_US} → {@code en-us}), the destination is stamped
   * usable when it is not already: post-migration the content points at that code, so the locale
   * must not hide it from translation targets. Codes with no {@code RXLOCALE} row are skipped.
   */
  private void carryUsabilityToMigrationDestinations(
      Connection conn,
      PSJdbcDbmsDef dbmsDef,
      boolean dryRun,
      Result result,
      List<ContentLocaleRow> moved)
      throws SQLException {
    Set<String> destinations = new java.util.LinkedHashSet<>();
    for (ContentLocaleRow row : moved) {
      if (row.to != null && (row.from == null || !row.to.equals(row.from))) {
        destinations.add(row.to);
      }
    }
    if (destinations.isEmpty()) {
      return;
    }
    String localeTable = qualifyTable(TABLE_RXLOCALE, dbmsDef);
    if (!hasColumn(conn, localeTable, "CONTENTUSABLE")) {
      log.accept(
          "CONTENTUSABLE carry skipped: RXLOCALE.CONTENTUSABLE column not present"
              + " (schema alter has not run)");
      return;
    }
    for (String code : destinations) {
      int pending = 0;
      try (PreparedStatement count =
          conn.prepareStatement(
              "SELECT COUNT(*) FROM "
                  + localeTable
                  + " WHERE LANGUAGESTRING = ? AND (CONTENTUSABLE IS NULL OR CONTENTUSABLE <> 1)")) {
        count.setString(1, code);
        try (ResultSet rs = count.executeQuery()) {
          rs.next();
          pending = rs.getInt(1);
        }
      }
      if (pending == 0) {
        continue;
      }
      if (!dryRun) {
        try (PreparedStatement update =
            conn.prepareStatement(
                "UPDATE " + localeTable + " SET CONTENTUSABLE = 1 WHERE LANGUAGESTRING = ?")) {
          update.setString(1, code);
          update.executeUpdate();
        }
      }
      result.contentLocaleUsabilityCarried++;
      log.accept(
          "CONTENTUSABLE carry: locale '"
              + code
              + "' received migrated content, stamped content-enabled"
              + (dryRun ? " [dry-run]" : ""));
    }
  }

  /** Mutable counters returned to callers (also exposed as immutable accessors). */
  public static final class Result {
    private int sysLangScanned;
    private int sysLangRewritten;
    private int contentLocaleScanned;
    private int contentLocaleRewritten;
    private int contentUsableStamped;
    private int contentLocaleUsabilityCarried;
    private int duplicateLocalesMerged;
    private int duplicateLocaleRowsRemoved;

    public int sysLangScanned() {
      return sysLangScanned;
    }

    public int sysLangRewritten() {
      return sysLangRewritten;
    }

    public int contentLocaleScanned() {
      return contentLocaleScanned;
    }

    public int contentLocaleRewritten() {
      return contentLocaleRewritten;
    }

    /**
     * Pre-existing enabled locales stamped content-enabled ({@code CONTENTUSABLE=1}).
     *
     * @return the stamp count
     */
    public int contentUsableStamped() {
      return contentUsableStamped;
    }

    /**
     * Migration-destination locales stamped content-enabled because they received migrated content.
     *
     * @return the carry count
     */
    public int contentLocaleUsabilityCarried() {
      return contentLocaleUsabilityCarried;
    }

    /**
     * Language strings that had more than one {@code RXLOCALE} row and were merged.
     *
     * @return the merged group count
     */
    public int duplicateLocalesMerged() {
      return duplicateLocalesMerged;
    }

    /**
     * Duplicate {@code RXLOCALE} rows removed by the merge.
     *
     * @return the removed row count
     */
    public int duplicateLocaleRowsRemoved() {
      return duplicateLocaleRowsRemoved;
    }
  }

  private record SysLangRow(
      String user, String propName, String category, String context, String from, String to) {}

  private record ContentLocaleRow(int contentId, String from, String to) {}

  /**
   * Stamps pre-existing enabled locales as content-enabled (GH-7987).
   *
   * <p>Only rows that predate the flag ({@code CONTENTUSABLE IS NULL}) and are configured and
   * enabled ({@code STATUS=1}) are stamped {@code =1}. Rows that already carry an explicit flag —
   * including newly backfilled 8.2 seed rows, which ship disabled ({@code =0}) except {@code
   * en-us} — are never touched, so upgrade-added locales keep their out-of-box default.
   */
  private void stampContentUsableForEnabledLocales(
      Connection conn, PSJdbcDbmsDef dbmsDef, boolean dryRun, Result result) throws SQLException {
    String table = qualifyTable(TABLE_RXLOCALE, dbmsDef);
    if (!hasColumn(conn, table, "CONTENTUSABLE")) {
      log.accept(
          "CONTENTUSABLE stamp skipped: RXLOCALE.CONTENTUSABLE column not present"
              + " (schema alter has not run)");
      return;
    }
    int pending;
    try (PreparedStatement count =
        conn.prepareStatement(
            "SELECT COUNT(*) FROM " + table + " WHERE STATUS = 1 AND CONTENTUSABLE IS NULL");
        java.sql.ResultSet rs = count.executeQuery()) {
      rs.next();
      pending = rs.getInt(1);
    }
    if (pending == 0) {
      log.accept("CONTENTUSABLE stamp: no pre-existing enabled locales require stamping");
      return;
    }
    if (!dryRun) {
      try (PreparedStatement update =
          conn.prepareStatement(
              "UPDATE " + table + " SET CONTENTUSABLE = 1 WHERE STATUS = 1 AND CONTENTUSABLE IS NULL")) {
        update.executeUpdate();
      }
    }
    result.contentUsableStamped = pending;
    log.accept(
        "CONTENTUSABLE stamp: "
            + pending
            + " pre-existing enabled locale(s) stamped content-enabled"
            + (dryRun ? " [dry-run]" : ""));
  }

  /**
   * Merges {@code RXLOCALE} rows that share a language string (GH-7987).
   *
   * <p>A pre-existing locale whose name matches a newly backfilled 8.2 locale leaves two rows for
   * one code after the seed pass. The surviving (pre-existing) row absorbs the duplicate's property
   * values — {@code RXLOCALEPROPERTY} entries are re-keyed to it, the base flag is OR-ed in, and
   * blank display fields are filled — then the duplicate row is removed so each code resolves to
   * exactly one locale. Content references locales by language string (not {@code LOCALEID}), so no
   * content is affected.
   */
  private void mergeDuplicateLocales(
      Connection conn, PSJdbcDbmsDef dbmsDef, boolean dryRun, Result result) throws SQLException {
    String localeTable = qualifyTable(TABLE_RXLOCALE, dbmsDef);
    String propTable = qualifyTable(TABLE_RXLOCALE_PROPERTY, dbmsDef);
    String formatTable = qualifyTable(TABLE_RXLOCALE_FORMAT, dbmsDef);
    List<MutableLocaleRow> rows = loadLocaleRows(conn, localeTable);
    Map<String, List<MutableLocaleRow>> byCode = new java.util.LinkedHashMap<>();
    for (MutableLocaleRow row : rows) {
      byCode.computeIfAbsent(canonicalCode(row.languageString), k -> new ArrayList<>()).add(row);
    }
    Map<Integer, Integer> propertyCounts = loadPropertyCounts(conn, propTable);
    for (Map.Entry<String, List<MutableLocaleRow>> entry : byCode.entrySet()) {
      List<MutableLocaleRow> group = entry.getValue();
      if (group.size() < 2 || entry.getKey().isEmpty()) {
        continue;
      }
      // Survivor first: the pre-existing row keeps its LOCALEID, its configured
      // values, and its property entries. Upgrade-backfilled seed rows always
      // carry an explicit flag, so a NULL flag unambiguously marks a
      // pre-existing row; rank by that first, then property entries (seed rows
      // never ship any), then rows that differ from the seed default shape
      // (STATUS=1, CONTENTUSABLE=0 — a configured usable or disabled locale
      // beats a disabled seed insert regardless of id), then enabled status,
      // then lowest id for determinism.
      group.sort(
          (a, b) -> {
            // Pre-flag (CONTENTUSABLE IS NULL) rows sort before explicit ones.
            int preFlag =
                Boolean.compare(b.contentUsable == null, a.contentUsable == null);
            if (preFlag != 0) {
              return preFlag;
            }
            int props =
                Integer.compare(
                    propertyCounts.getOrDefault(b.localeId, 0),
                    propertyCounts.getOrDefault(a.localeId, 0));
            if (props != 0) {
              return props;
            }
            int configured =
                Boolean.compare(isSeedDefaultShape(a), isSeedDefaultShape(b));
            if (configured != 0) {
              return configured;
            }
            int enabled = Integer.compare(statusValue(b.status), statusValue(a.status));
            if (enabled != 0) {
              return enabled;
            }
            // Touched rows (design saves bump the Hibernate version; seed inserts stay 0)
            // sort before untouched ones — a saved row is definitely configured.
            int version = Integer.compare(versionValue(b.version), versionValue(a.version));
            if (version != 0) {
              return version;
            }
            // Fully ambiguous ties (identical flags, no properties, never saved) resolve by
            // higher id: UI-assigned customer ids grow past fixed seed ids, so the higher id is
            // the likelier pre-existing row. The dropped row's values are logged at removal.
            return Integer.compare(b.localeId, a.localeId);
          });
      MutableLocaleRow survivor = group.get(0);
      for (int i = 1; i < group.size(); i++) {
        mergeLocaleRow(
            conn, localeTable, propTable, formatTable, survivor, group.get(i), dryRun, result);
      }
      result.duplicateLocalesMerged++;
      log.accept(
          "duplicate locale '"
              + survivor.languageString
              + "' merged onto LOCALEID="
              + survivor.localeId
              + (dryRun ? " [dry-run]" : ""));
    }
    if (result.duplicateLocalesMerged() == 0) {
      log.accept("duplicate locale merge: no shared language strings found");
    }
  }

  /**
   * Folds one duplicate locale row into the survivor: additive field carries, property re-keying,
   * code canonicalization, then removal of the duplicate row. Writes are skipped (but counted and
   * logged) in dry-run mode. When the property migration fails, the duplicate row is kept and the
   * failure is logged so no property values are orphaned.
   */
  private void mergeLocaleRow(
      Connection conn,
      String localeTable,
      String propTable,
      String formatTable,
      MutableLocaleRow survivor,
      MutableLocaleRow dropped,
      boolean dryRun,
      Result result)
      throws SQLException {
    List<String> setClauses = new ArrayList<>();
    List<String> setValues = new ArrayList<>();
    Integer sortOrderCarry = null;
    if (isBlank(survivor.displayName) && !isBlank(dropped.displayName)) {
      setClauses.add("DISPLAYNAME = ?");
      setValues.add(dropped.displayName.trim());
      survivor.displayName = dropped.displayName.trim();
    }
    if (isBlank(survivor.description) && !isBlank(dropped.description)) {
      setClauses.add("DESCRIPTION = ?");
      setValues.add(dropped.description.trim());
      survivor.description = dropped.description.trim();
    }
    if (survivor.sortOrder == null && dropped.sortOrder != null) {
      sortOrderCarry = dropped.sortOrder;
      survivor.sortOrder = dropped.sortOrder;
    }
    if (Integer.valueOf(1).equals(dropped.isBase) && !Integer.valueOf(1).equals(survivor.isBase)) {
      setClauses.add("ISBASE = 1");
      survivor.isBase = 1;
    }
    if ((!setClauses.isEmpty() || sortOrderCarry != null) && !dryRun) {
      StringBuilder sql =
          new StringBuilder("UPDATE ").append(localeTable).append(" SET ");
      if (!setClauses.isEmpty()) {
        sql.append(String.join(", ", setClauses));
        if (sortOrderCarry != null) {
          sql.append(", ");
        }
      }
      if (sortOrderCarry != null) {
        sql.append("SORTORDER = ?");
      }
      sql.append(" WHERE LOCALEID = ?");
      try (PreparedStatement update = conn.prepareStatement(sql.toString())) {
        int idx = 1;
        for (String value : setValues) {
          update.setString(idx++, value);
        }
        // SORTORDER is INTEGER: bind typed (setString fails on PostgreSQL).
        if (sortOrderCarry != null) {
          update.setInt(idx++, sortOrderCarry);
        }
        update.setInt(idx, survivor.localeId);
        update.executeUpdate();
      }
    }
    if (!setClauses.isEmpty() || sortOrderCarry != null) {
      List<String> carried = new ArrayList<>(setClauses);
      if (sortOrderCarry != null) {
        carried.add("SORTORDER = ?");
      }
      log.accept(
          "duplicate locale '"
              + survivor.languageString
              + "': carried "
              + String.join(", ", carried)
              + " from LOCALEID="
              + dropped.localeId
              + " onto LOCALEID="
              + survivor.localeId
              + (dryRun ? " [dry-run]" : ""));
    }
    boolean propsMoved = moveLocaleProperties(conn, propTable, survivor.localeId, dropped.localeId, dryRun);
    canonicalizeSurvivorCode(conn, localeTable, formatTable, survivor, dryRun);
    // Reconcile the dropped spelling's own format profile (profiles are keyed by language string,
    // not locale id): without this, a dropped spelling's customized profile is stranded when the
    // survivor already carries the canonical spelling and canonicalization no-ops.
    String droppedCode = dropped.languageString;
    String canonical = canonicalCode(survivor.languageString);
    if (droppedCode != null && !droppedCode.equals(canonical)) {
      rekeyLocaleFormat(conn, formatTable, droppedCode, canonical, dryRun);
    }
    if (dryRun) {
      if (propsMoved) {
        result.duplicateLocaleRowsRemoved++;
        log.accept(
            "duplicate locale '"
                + survivor.languageString
                + "': would remove duplicate LOCALEID="
                + dropped.localeId
                + " [dry-run]");
      } else {
        log.accept(
            "duplicate locale '"
                + survivor.languageString
                + "': would keep duplicate LOCALEID="
                + dropped.localeId
                + " (properties not readable) [dry-run]");
      }
      return;
    }
    if (!propsMoved) {
      log.accept(
          "duplicate locale '"
              + survivor.languageString
              + "': keeping duplicate LOCALEID="
              + dropped.localeId
              + " because its properties could not be migrated");
      return;
    }
    try (PreparedStatement delete =
        conn.prepareStatement("DELETE FROM " + localeTable + " WHERE LOCALEID = ?")) {
      delete.setInt(1, dropped.localeId);
      delete.executeUpdate();
    }
    result.duplicateLocaleRowsRemoved++;
    log.accept(
        "duplicate locale '"
            + survivor.languageString
            + "': removed duplicate LOCALEID="
            + dropped.localeId
            + " (displayName='"
            + dropped.displayName
            + "', status="
            + statusValue(dropped.status)
            + ")");
  }

  /**
   * Re-keys {@code RXLOCALEPROPERTY} entries from the dropped locale onto the survivor, keeping the
   * survivor's own values on name conflicts so existing property values stay with the existing
   * locale. Surplus dropped rows are deleted.
   *
   * <p>Savepoint-guarded and side-effect free on failure: returns {@code false} when the move could
   * not complete, in which case the caller must keep the duplicate locale row so its properties
   * are not orphaned. Conflicts are detected with the database's own equality (a per-name
   * existence check on the survivor) so case-insensitive backends treat {@code tz}/{@code TZ} as
   * one name while case-sensitive backends keep both. Implemented as portable single-table
   * statements: MySQL rejects {@code UPDATE} whose {@code WHERE} sub-selects the target table
   * (error 1093), so no statement here reads and writes the same table at once.
   *
   * @return {@code true} when the move completed (or there was nothing to move)
   */
  private boolean moveLocaleProperties(
      Connection conn, String propTable, int survivorId, int droppedId, boolean dryRun) {
    final boolean[] completed = {false};
    boolean ran =
        inSavepoint(
            conn,
            "property-move-" + droppedId,
            () -> {
              Set<String> droppedNames = loadPropertyNames(conn, propTable, droppedId);
              int carried = 0;
              int droppedConflicts = 0;
              for (String name : droppedNames) {
                if (hasLocaleProperty(conn, propTable, survivorId, name)) {
                  // Survivor keeps its value under this backend's collation.
                  if (!dryRun) {
                    try (PreparedStatement delete =
                        conn.prepareStatement(
                            "DELETE FROM "
                                + propTable
                                + " WHERE LOCALEID = ? AND PROPERTYNAME = ?")) {
                      delete.setInt(1, droppedId);
                      delete.setString(2, name);
                      delete.executeUpdate();
                    }
                  }
                  droppedConflicts++;
                } else {
                  if (!dryRun) {
                    try (PreparedStatement update =
                        conn.prepareStatement(
                            "UPDATE "
                                + propTable
                                + " SET LOCALEID = ? WHERE LOCALEID = ? AND PROPERTYNAME = ?")) {
                      update.setInt(1, survivorId);
                      update.setInt(2, droppedId);
                      update.setString(3, name);
                      update.executeUpdate();
                    }
                  }
                  carried++;
                }
              }
              if (carried > 0 || droppedConflicts > 0) {
                log.accept(
                    "duplicate locale properties: moved "
                        + carried
                        + ", dropped "
                        + droppedConflicts
                        + " conflicting value(s) from LOCALEID="
                        + droppedId
                        + " onto LOCALEID="
                        + survivorId
                        + (dryRun ? " [dry-run]" : ""));
              }
              completed[0] = true;
            });
    return ran && completed[0];
  }

  /** Whether the locale holds a property under this backend's name-equality semantics. */
  private boolean hasLocaleProperty(Connection conn, String propTable, int localeId, String name)
      throws SQLException {
    try (PreparedStatement select =
        conn.prepareStatement(
            "SELECT COUNT(*) FROM " + propTable + " WHERE LOCALEID = ? AND PROPERTYNAME = ?")) {
      select.setInt(1, localeId);
      select.setString(2, name);
      try (java.sql.ResultSet rs = select.executeQuery()) {
        rs.next();
        return rs.getInt(1) > 0;
      }
    }
  }

  /**
   * Normalizes the survivor's stored language string to the canonical lowercase BCP-47 form
   * (GH-7987).
   *
   * <p>Duplicate detection groups case-insensitively, so a pre-existing {@code FR-FR} row can
   * survive while the seeded {@code fr-fr} row is removed. On case-sensitive backends exact-code
   * lookups would then miss the locale even though content and session preferences use the
   * normalized code, so the surviving row is rewritten to the canonical form and any format
   * profile keyed by the old spelling is re-keyed with it. A missing format table is skipped
   * without failing the upgrade.
   */
  private void canonicalizeSurvivorCode(
      Connection conn, String localeTable, String formatTable, MutableLocaleRow survivor,
      boolean dryRun)
      throws SQLException {
    if (survivor.languageString == null) {
      return;
    }
    String canonical = canonicalCode(survivor.languageString);
    if (canonical.isEmpty() || canonical.equals(survivor.languageString)) {
      return;
    }
    String previous = survivor.languageString;
    if (!dryRun) {
      try (PreparedStatement update =
          conn.prepareStatement(
              "UPDATE " + localeTable + " SET LANGUAGESTRING = ? WHERE LOCALEID = ?")) {
        update.setString(1, canonical);
        update.setInt(2, survivor.localeId);
        update.executeUpdate();
      }
      rekeyLocaleFormat(conn, formatTable, previous, canonical, dryRun);
    }
    survivor.languageString = canonical;
    log.accept(
        "duplicate locale '"
            + previous
            + "' normalized to '"
            + canonical
            + "' on LOCALEID="
            + survivor.localeId
            + (dryRun ? " [dry-run]" : ""));
  }

  /**
   * Re-keys {@code RXLOCALEFORMAT} profiles from a pre-normalization code spelling to the canonical
   * one (GH-7987).
   *
   * <p>When both spellings hold a profile, the previous (pre-existing) spelling's configured
   * values win conflicts over the canonical row's values — seed rows ship defaults that must not
   * replace configuration — and the previous row is then removed. A blind re-key would
   * violate the table's primary key and, on PostgreSQL, abort the
   * migration transaction. A missing format table is skipped (logged) without failing the upgrade.
   * All statements are single-table and PK-keyed (no same-table subqueries).
   */
  private void rekeyLocaleFormat(
      Connection conn, String formatTable, String previous, String canonical, boolean dryRun) {
    inSavepoint(
        conn,
        "format-rekey-" + previous,
        () -> {
          Map<String, Object> prevRow = loadFormatRow(conn, formatTable, previous);
          if (prevRow.isEmpty()) {
            return;
          }
          Map<String, Object> canonRow = loadFormatRow(conn, formatTable, canonical);
          if (canonRow.isEmpty() || prevRow.equals(canonRow)) {
            // Same-row (case-insensitive backends return one row for both spellings):
            // only normalize the stored key, never merge-then-delete.
            if (!dryRun) {
              try (PreparedStatement update =
                  conn.prepareStatement(
                      "UPDATE "
                          + formatTable
                          + " SET LANGUAGESTRING = ? WHERE LANGUAGESTRING = ?")) {
                update.setString(1, canonical);
                update.setString(2, previous);
                update.executeUpdate();
              }
            }
            log.accept(
                "duplicate locale: re-keyed format profile '"
                    + previous
                    + "' -> '"
                    + canonical
                    + "'"
                    + (dryRun ? " [dry-run]" : ""));
            return;
          }
          List<String> carry = new ArrayList<>();
          List<String> overwritten = new ArrayList<>();
          for (Map.Entry<String, Object> col : prevRow.entrySet()) {
            String name = col.getKey();
            if ("LANGUAGESTRING".equals(name) || "VERSION".equals(name)) {
              continue;
            }
            if (col.getValue() == null) {
              continue;
            }
            if (!canonRow.containsKey(name)
                || canonRow.get(name) == null
                || !canonRow.get(name).equals(col.getValue())) {
              // Pre-existing spelling wins: seed rows ship defaults that must not
              // replace configured values (GH-7987).
              carry.add(name);
              if (canonRow.containsKey(name) && canonRow.get(name) != null) {
                overwritten.add(name);
              }
            }
          }
          if (!dryRun) {
            for (String name : carry) {
              try (PreparedStatement update =
                  conn.prepareStatement(
                      "UPDATE " + formatTable + " SET " + name + " = ? WHERE LANGUAGESTRING = ?")) {
                update.setObject(1, prevRow.get(name));
                update.setString(2, canonical);
                update.executeUpdate();
              }
            }
            try (PreparedStatement delete =
                conn.prepareStatement("DELETE FROM " + formatTable + " WHERE LANGUAGESTRING = ?")) {
              delete.setString(1, previous);
              delete.executeUpdate();
            }
          }
          log.accept(
              "duplicate locale: merged format profile '"
                  + previous
                  + "' into '"
                  + canonical
                  + "'"
                  + " (carried "
                  + carry.size()
                  + " value(s), overwrote "
                  + overwritten.size()
                  + " default(s))"
                  + (dryRun ? " [dry-run]" : ""));
        });
  }

  /**
   * Loads one format profile row as an ordered column map (values via {@code getObject} so integer
   * columns keep their type on write-back). Empty when the row is absent; a missing table throws so
   * the caller's savepoint rolls back and the step is skipped without poisoning the transaction.
   */
  private Map<String, Object> loadFormatRow(Connection conn, String formatTable, String code)
      throws SQLException {
    Map<String, Object> row = new java.util.LinkedHashMap<>();
    try (PreparedStatement select =
        conn.prepareStatement("SELECT * FROM " + formatTable + " WHERE LANGUAGESTRING = ?")) {
      select.setString(1, code);
      try (java.sql.ResultSet rs = select.executeQuery()) {
        if (!rs.next()) {
          return row;
        }
        java.sql.ResultSetMetaData meta = rs.getMetaData();
        for (int i = 1; i <= meta.getColumnCount(); i++) {
          row.put(meta.getColumnName(i).toUpperCase(java.util.Locale.ROOT), rs.getObject(i));
        }
      }
    }
    return row;
  }

  /** Loads the property names held by one locale. */
  private Set<String> loadPropertyNames(Connection conn, String propTable, int localeId)
      throws SQLException {
    Set<String> names = new java.util.LinkedHashSet<>();
    try (PreparedStatement select =
        conn.prepareStatement(
            "SELECT PROPERTYNAME FROM " + propTable + " WHERE LOCALEID = ? ORDER BY PROPERTYNAME")) {
      select.setInt(1, localeId);
      try (java.sql.ResultSet rs = select.executeQuery()) {
        while (rs.next()) {
          String name = rs.getString(1);
          if (name != null) {
            names.add(name);
          }
        }
      }
    }
    return names;
  }

  /** Loads the locale rows needed for duplicate detection, tolerating pre-flag row shapes. */
  private List<MutableLocaleRow> loadLocaleRows(Connection conn, String localeTable)
      throws SQLException {
    List<MutableLocaleRow> rows = new ArrayList<>();
    boolean hasContentUsable = hasColumn(conn, localeTable, "CONTENTUSABLE");
    boolean hasIsBase = hasColumn(conn, localeTable, "ISBASE");
    String sql =
        "SELECT LOCALEID, LANGUAGESTRING, DISPLAYNAME, DESCRIPTION, SORTORDER, STATUS, VERSION"
            + (hasIsBase ? ", ISBASE" : "")
            + (hasContentUsable ? ", CONTENTUSABLE" : "")
            + " FROM "
            + localeTable
            + " ORDER BY LOCALEID";
    try (PreparedStatement select = conn.prepareStatement(sql);
        java.sql.ResultSet rs = select.executeQuery()) {
      while (rs.next()) {
        MutableLocaleRow row = new MutableLocaleRow();
        row.localeId = rs.getInt(1);
        row.languageString = rs.getString(2);
        row.displayName = rs.getString(3);
        row.description = rs.getString(4);
        int sortOrder = rs.getInt(5);
        row.sortOrder = rs.wasNull() ? null : sortOrder;
        int status = rs.getInt(6);
        row.status = rs.wasNull() ? null : status;
        int version = rs.getInt(7);
        row.version = rs.wasNull() ? null : version;
        int col = 8;
        if (hasIsBase) {
          int isBase = rs.getInt(col++);
          row.isBase = rs.wasNull() ? null : isBase;
        }
        if (hasContentUsable) {
          int contentUsable = rs.getInt(col);
          row.contentUsable = rs.wasNull() ? null : contentUsable;
        }
        rows.add(row);
      }
    }
    return rows;
  }

  /** Counts {@code RXLOCALEPROPERTY} entries per locale; missing table means no properties. */
  private Map<Integer, Integer> loadPropertyCounts(Connection conn, String propTable) {
    Map<Integer, Integer> counts = new java.util.HashMap<>();
    inSavepoint(
        conn,
        "property-counts",
        () -> {
          String sql = "SELECT LOCALEID, COUNT(*) FROM " + propTable + " GROUP BY LOCALEID";
          try (PreparedStatement select = conn.prepareStatement(sql);
              java.sql.ResultSet rs = select.executeQuery()) {
            while (rs.next()) {
              counts.put(rs.getInt(1), rs.getInt(2));
            }
          }
        });
    return counts;
  }

  /** Single JDBC step used with {@link #inSavepoint}. */
  private interface SqlStep {
    void run() throws SQLException;
  }

  /**
   * Runs an optional migration step guarded by a savepoint. Backends such as PostgreSQL abort the
   * whole transaction when a statement fails, so a failed optional read (absent column or table on
   * an older schema) must roll back to the savepoint instead of poisoning the migration. Returns
   * {@code false} (logged) when the step threw; the caller then skips its dependent writes.
   */
  private boolean inSavepoint(Connection conn, String step, SqlStep action) {
    java.sql.Savepoint sp = null;
    try {
      sp = conn.setSavepoint("i18n_" + step);
    } catch (SQLException e) {
      log.accept(
          "i18n locale migration: savepoints unavailable, running '" + step + "' unguarded");
    }
    try {
      action.run();
      return true;
    } catch (SQLException e) {
      if (sp != null) {
        try {
          conn.rollback(sp);
        } catch (SQLException rollbackEx) {
          e.addSuppressed(rollbackEx);
        }
      }
      log.accept("i18n locale migration: '" + step + "' skipped (" + e.getMessage() + ")");
      return false;
    }
  }

  /**
   * Portable column probe: selects the column with no rows. A failure means the column (or table)
   * is absent on this backend, so the caller can skip the step instead of aborting the upgrade.
   * Savepoint-guarded so the probe itself never poisons the transaction.
   */
  private boolean hasColumn(Connection conn, String qualifiedTable, String column) {
    final boolean[] found = {false};
    inSavepoint(
        conn,
        "column-probe-" + column,
        () -> {
          String sql = "SELECT " + column + " FROM " + qualifiedTable + " WHERE 1 = 0";
          try (PreparedStatement probe = conn.prepareStatement(sql);
              java.sql.ResultSet rs = probe.executeQuery()) {
            found[0] = rs.getMetaData() != null;
          }
        });
    return found[0];
  }

  /** Qualifies a repository table name for the install backend (same idiom as the code rewrites). */
  private String qualifyTable(String table, PSJdbcDbmsDef dbmsDef) {
    return PSSqlHelper.qualifyTableName(
        table, dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());
  }

  /**
   * Canonical code form for duplicate grouping and survivor storage: trimmed, lower-cased,
   * {@code _} → {@code -}, matching the platform lowercase-hyphen BCP-47 convention so
   * {@code fr_FR} and {@code fr-fr} merge onto one row.
   */
  private static String canonicalCode(String code) {
    if (code == null) {
      return "";
    }
    return code.trim().toLowerCase(java.util.Locale.ROOT).replace('_', '-');
  }

  private static boolean isBlank(String value) {
    return value == null || value.trim().isEmpty();
  }

  private static int statusValue(Integer status) {
    return status == null ? 0 : status;
  }

  private static int versionValue(Integer version) {
    return version == null ? 0 : version;
  }

  /**
   * Whether the row matches the out-of-box seed shape for upgrade-added locales ({@code STATUS=1},
   * {@code CONTENTUSABLE=0}; {@code en-us} excepted). Such rows sort after configured rows when a
   * language string is duplicated.
   */
  private static boolean isSeedDefaultShape(MutableLocaleRow row) {
    return row != null && statusValue(row.status) == 1 && Integer.valueOf(0).equals(row.contentUsable);
  }

  /** Mutable locale row used while merging duplicates. */
  private static final class MutableLocaleRow {
    private int localeId;
    private String languageString;
    private String displayName;
    private String description;
    private Integer sortOrder;
    private Integer status;
    private Integer version;
    private Integer isBase;
    private Integer contentUsable;
  }
}
