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

package com.percussion.apibridge;

import com.percussion.rest.databaseexplorer.DatabaseExplorerColumn;
import com.percussion.rest.databaseexplorer.DatabaseExplorerDatasource;
import com.percussion.rest.databaseexplorer.DatabaseExplorerPreview;
import com.percussion.rest.databaseexplorer.DatabaseExplorerPreviewRow;
import com.percussion.rest.databaseexplorer.DatabaseExplorerTable;
import com.percussion.rest.databaseexplorer.IDatabaseExplorerAdaptor;
import com.percussion.server.PSServer;
import com.percussion.services.datasource.PSDatasourceMgrLocator;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.jdbc.IPSConnectionInfo;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import com.percussion.utils.jdbc.PSConnectionInfo;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Database Explorer browse (Workbench §12.2) over operator-configured allow-listed
 * JDBC datasources.
 *
 * <p>Distinct from File Explorer. Catalog ids and CMS datasource names are
 * validated before any JDBC metadata call. Non-allow-listed names never open a
 * connection. Responses never include JDBC URLs or credentials.
 */
@PSSiteManageBean
@Lazy
public class DatabaseExplorerAdaptor implements IDatabaseExplorerAdaptor {

  private static final Logger log = LogManager.getLogger(DatabaseExplorerAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to browse Database Explorer";
  static final String INVALID_DATASOURCE = "Invalid datasource";
  static final String NOT_ALLOW_LISTED = "Datasource is not allow-listed";
  static final String INVALID_TABLE = "Invalid table";
  static final String INVALID_SCHEMA = "Invalid schema";
  static final String INVALID_LIMIT = "Invalid preview limit";

  /** Hard row cap for read-only previews (requests above this are clamped). */
  static final int MAX_PREVIEW_LIMIT = 100;

  /** Per-cell string truncation keeps previews bounded on wide text columns. */
  static final int MAX_CELL_CHARS = 4000;

  /** server.properties key: {@code id;id2=cmsName;cms=repository}. */
  public static final String PROP_ALLOW_LISTED_DATASOURCES =
      "databaseExplorer.allowListedDatasources";

  /** Maps a catalog id to the CMS repository datasource. */
  public static final String REPOSITORY_TOKEN = "repository";

  private static final Pattern SAFE_CATALOG_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_-]{0,63}");
  private static final Pattern SAFE_CMS_DS_NAME = Pattern.compile("[A-Za-z][A-Za-z0-9_-]{0,127}");
  private static final Pattern SAFE_SQL_IDENT = Pattern.compile("[A-Za-z][A-Za-z0-9_$#]{0,127}");

  private static final String[] TABLE_TYPES = {"TABLE", "VIEW"};

  private final Supplier<Map<String, ConfiguredDatasource>> catalog;
  private final BooleanSupplier adminChecker;
  private final DatasourceRuntime runtime;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public DatabaseExplorerAdaptor() {
    this(
        DatabaseExplorerAdaptor::loadDatasourcesFromServerProperties,
        null,
        new ProductionDatasourceRuntime());
  }

  /** Package-visible for tests. */
  DatabaseExplorerAdaptor(
      Supplier<Map<String, ConfiguredDatasource>> catalog,
      BooleanSupplier adminChecker,
      DatasourceRuntime runtime) {
    this.catalog = catalog;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.runtime = runtime != null ? runtime : new ProductionDatasourceRuntime();
  }

  @Override
  public List<DatabaseExplorerDatasource> listDatasources() {
    requireAdmin();
    List<DatabaseExplorerDatasource> out = new ArrayList<>();
    for (ConfiguredDatasource ds : catalog.get().values()) {
      DatabaseExplorerDatasource dto = new DatabaseExplorerDatasource();
      dto.setId(ds.id());
      dto.setDisplayName(ds.displayName());
      dto.setRepository(ds.repository());
      dto.setAvailable(runtime.isAvailable(ds.cmsDatasourceName()));
      out.add(dto);
    }
    return out;
  }

  @Override
  public List<DatabaseExplorerTable> listTables(String datasourceId) {
    requireAdmin();
    if (!isSafeCatalogId(datasourceId)) {
      throw new IllegalArgumentException(INVALID_DATASOURCE);
    }
    ConfiguredDatasource ds = catalog.get().get(datasourceId);
    if (ds == null) {
      throw new IllegalArgumentException(NOT_ALLOW_LISTED);
    }
    if (!runtime.isAvailable(ds.cmsDatasourceName())) {
      return null;
    }
    return runtime.listTables(ds.cmsDatasourceName());
  }

  @Override
  public List<DatabaseExplorerColumn> listColumns(
      String datasourceId, String tableName, String schema) {
    ConfiguredDatasource ds = requireTableAccess(datasourceId, tableName, schema);
    if (!runtime.isAvailable(ds.cmsDatasourceName())) {
      return null;
    }
    return runtime.listColumns(ds.cmsDatasourceName(), tableName, emptyToNull(schema));
  }

  @Override
  public DatabaseExplorerPreview previewRows(
      String datasourceId, String tableName, String schema, int limit) {
    ConfiguredDatasource ds = requireTableAccess(datasourceId, tableName, schema);
    if (limit <= 0) {
      throw new IllegalArgumentException(INVALID_LIMIT);
    }
    if (!runtime.isAvailable(ds.cmsDatasourceName())) {
      return null;
    }
    return runtime.previewRows(
        ds.cmsDatasourceName(), tableName, emptyToNull(schema), Math.min(limit, MAX_PREVIEW_LIMIT));
  }

  /**
   * Shared admin + identifier gate for table-level reads. Returns the resolved
   * allow-listed datasource.
   */
  private ConfiguredDatasource requireTableAccess(
      String datasourceId, String tableName, String schema) {
    requireAdmin();
    if (!isSafeCatalogId(datasourceId)) {
      throw new IllegalArgumentException(INVALID_DATASOURCE);
    }
    if (!isSafeSqlIdent(tableName)) {
      throw new IllegalArgumentException(INVALID_TABLE);
    }
    if (schema != null && !schema.isBlank()) {
      if (!isSafeSqlIdent(schema)) {
        throw new IllegalArgumentException(INVALID_SCHEMA);
      }
      if (isSystemSchema(schema)) {
        throw new IllegalArgumentException(INVALID_SCHEMA);
      }
    }
    ConfiguredDatasource ds = catalog.get().get(datasourceId);
    if (ds == null) {
      throw new IllegalArgumentException(NOT_ALLOW_LISTED);
    }
    return ds;
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Admin check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }

  static Map<String, ConfiguredDatasource> loadDatasourcesFromServerProperties() {
    return parseAllowListedDatasources(PSServer.getProperty(PROP_ALLOW_LISTED_DATASOURCES));
  }

  /**
   * Parse {@code id} or {@code id=cmsName} entries separated by {@code ;}. The reserved
   * token {@code repository} maps to the CMS repository datasource. Malformed or unsafe
   * entries are skipped.
   */
  static Map<String, ConfiguredDatasource> parseAllowListedDatasources(String spec) {
    Map<String, ConfiguredDatasource> out = new LinkedHashMap<>();
    if (spec == null || spec.isBlank()) {
      return out;
    }
    String[] entries = spec.split(";");
    for (String entry : entries) {
      if (entry == null) {
        continue;
      }
      String trimmed = entry.trim();
      if (trimmed.isEmpty()) {
        continue;
      }
      String id;
      String cmsName;
      int eq = trimmed.indexOf('=');
      if (eq < 0) {
        id = trimmed;
        cmsName = trimmed;
      } else if (eq == 0 || eq >= trimmed.length() - 1) {
        continue;
      } else {
        id = trimmed.substring(0, eq).trim();
        cmsName = trimmed.substring(eq + 1).trim();
      }
      if (!isSafeCatalogId(id) || !isSafeCmsDatasourceName(cmsName)) {
        continue;
      }
      boolean repository = REPOSITORY_TOKEN.equalsIgnoreCase(cmsName);
      out.putIfAbsent(id, new ConfiguredDatasource(id, id, cmsName, repository));
    }
    return out;
  }

  static boolean isSafeCatalogId(String id) {
    return id != null && SAFE_CATALOG_ID.matcher(id).matches();
  }

  static boolean isSafeCmsDatasourceName(String name) {
    if (name == null || name.isBlank()) {
      return false;
    }
    if (REPOSITORY_TOKEN.equalsIgnoreCase(name)) {
      return true;
    }
    return SAFE_CMS_DS_NAME.matcher(name).matches();
  }

  static boolean isSafeSqlIdent(String name) {
    return name != null && SAFE_SQL_IDENT.matcher(name).matches();
  }

  static boolean isSystemSchema(String schema) {
    if (schema == null || schema.isBlank()) {
      return false;
    }
    String upper = schema.trim().toUpperCase(Locale.ROOT);
    return "INFORMATION_SCHEMA".equals(upper)
        || "SYS".equals(upper)
        || "SYSTEM".equals(upper)
        || upper.startsWith("PG_");
  }

  static String normalizeObjectType(String jdbcType) {
    if (jdbcType == null) {
      return null;
    }
    String t = jdbcType.trim().toUpperCase(Locale.ROOT);
    if ("TABLE".equals(t) || "BASE TABLE".equals(t)) {
      return "TABLE";
    }
    if ("VIEW".equals(t)) {
      return "VIEW";
    }
    return null;
  }

  record ConfiguredDatasource(
      String id, String displayName, String cmsDatasourceName, boolean repository) {}

  /** JDBC catalog runtime — production uses the CMS datasource manager. */
  interface DatasourceRuntime {
    boolean isAvailable(String cmsDatasourceName);

    List<DatabaseExplorerTable> listTables(String cmsDatasourceName);

    List<DatabaseExplorerColumn> listColumns(String cmsDatasourceName, String tableName, String schema);

    DatabaseExplorerPreview previewRows(
        String cmsDatasourceName, String tableName, String schema, int limit);
  }

  static final class ProductionDatasourceRuntime implements DatasourceRuntime {

    @Override
    public boolean isAvailable(String cmsDatasourceName) {
      try {
        IPSDatasourceManager mgr = PSDatasourceMgrLocator.getDatasourceMgr();
        if (mgr == null) {
          return false;
        }
        if (REPOSITORY_TOKEN.equalsIgnoreCase(cmsDatasourceName)) {
          return StringUtils.isNotBlank(mgr.getRepositoryDatasource());
        }
        List<String> names = mgr.getDatasources();
        return names != null && names.contains(cmsDatasourceName);
      } catch (RuntimeException e) {
        log.debug("Database Explorer datasource availability check failed: {}", e.toString());
        return false;
      }
    }

    @Override
    public List<DatabaseExplorerTable> listTables(String cmsDatasourceName) {
      try (Connection conn = openConnection(cmsDatasourceName)) {
        PSConnectionDetail detail = PSConnectionHelper.getConnectionDetail(connectionInfo(cmsDatasourceName));
        String catalogName = detail != null ? emptyToNull(detail.getDatabase()) : null;
        String schema = detail != null ? emptyToNull(detail.getOrigin()) : null;
        return listTablesFromMeta(conn, catalogName, schema);
      } catch (SQLException | javax.naming.NamingException e) {
        log.warn("Failed to list Database Explorer tables: {}", e.toString());
        throw new WebApplicationException(
            "Failed to list tables", e, Response.Status.INTERNAL_SERVER_ERROR);
      }
    }

    @Override
    public List<DatabaseExplorerColumn> listColumns(
        String cmsDatasourceName, String tableName, String schema) {
      try (Connection conn = openConnection(cmsDatasourceName)) {
        PSConnectionDetail detail = PSConnectionHelper.getConnectionDetail(connectionInfo(cmsDatasourceName));
        String catalogName = detail != null ? emptyToNull(detail.getDatabase()) : null;
        return listColumnsFromMeta(conn, catalogName, effectiveSchema(schema, detail), tableName);
      } catch (SQLException | javax.naming.NamingException e) {
        log.warn("Failed to list Database Explorer columns: {}", e.toString());
        throw new WebApplicationException(
            "Failed to list columns", e, Response.Status.INTERNAL_SERVER_ERROR);
      }
    }

    @Override
    public DatabaseExplorerPreview previewRows(
        String cmsDatasourceName, String tableName, String schema, int limit) {
      try (Connection conn = openConnection(cmsDatasourceName)) {
        PSConnectionDetail detail = PSConnectionHelper.getConnectionDetail(connectionInfo(cmsDatasourceName));
        String catalogName = detail != null ? emptyToNull(detail.getDatabase()) : null;
        return previewRowsFromMeta(
            conn, catalogName, effectiveSchema(schema, detail), tableName, limit);
      } catch (SQLException | javax.naming.NamingException e) {
        log.warn("Failed to preview Database Explorer rows: {}", e.toString());
        throw new WebApplicationException(
            "Failed to preview rows", e, Response.Status.INTERNAL_SERVER_ERROR);
      }
    }

    private static Connection openConnection(String cmsDatasourceName)
        throws SQLException, javax.naming.NamingException {
      return PSConnectionHelper.getDbConnection(connectionInfo(cmsDatasourceName));
    }

    private static IPSConnectionInfo connectionInfo(String cmsDatasourceName) {
      return REPOSITORY_TOKEN.equalsIgnoreCase(cmsDatasourceName)
          ? null
          : new PSConnectionInfo(cmsDatasourceName);
    }

    /**
     * Mirror {@link #listTables}'s origin scoping for table-level reads: an explicit
     * caller schema wins, otherwise the connection origin scopes metadata + SELECT.
     */
    private static String effectiveSchema(String schema, PSConnectionDetail detail) {
      if (schema != null && !schema.isBlank()) {
        return schema;
      }
      return detail != null ? emptyToNull(detail.getOrigin()) : null;
    }
  }

  static List<DatabaseExplorerTable> listTablesFromMeta(
      Connection conn, String catalogName, String schema) throws SQLException {
    List<DatabaseExplorerTable> out = new ArrayList<>();
    DatabaseMetaData meta = conn.getMetaData();
    try (ResultSet rs = meta.getTables(catalogName, schema, "%", TABLE_TYPES)) {
      if (rs == null) {
        return out;
      }
      while (rs.next()) {
        String name = rs.getString("TABLE_NAME");
        if (!isSafeSqlIdent(name) || name.startsWith("BIN$")) {
          continue;
        }
        String type = normalizeObjectType(rs.getString("TABLE_TYPE"));
        if (type == null) {
          continue;
        }
        String tableSchema = rs.getString("TABLE_SCHEM");
        if (isSystemSchema(tableSchema)) {
          continue;
        }
        DatabaseExplorerTable row = new DatabaseExplorerTable();
        row.setName(name);
        row.setType(type);
        if (isSafeSqlIdent(tableSchema)) {
          row.setSchema(tableSchema);
        }
        out.add(row);
      }
    }
    out.sort(
        Comparator.comparing(
                (DatabaseExplorerTable t) -> "TABLE".equals(t.getType()) ? 0 : 1)
            .thenComparing(
                DatabaseExplorerTable::getName,
                Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
    return out;
  }

  /**
   * Resolve a caller-supplied table name to its metadata-canonical row. The exact-name
   * (case-insensitive) match avoids JDBC {@code LIKE}-pattern pitfalls ({@code _} is a
   * wildcard in {@code getTables}/{@code getColumns} patterns, and {@code _} is legal in
   * {@code SAFE_SQL_IDENT}). Returns {@code null} when no such table exists — including
   * system-schema objects, which {@link #listTablesFromMeta} never lists.
   */
  static DatabaseExplorerTable resolveTable(
      Connection conn, String catalogName, String schema, String table) throws SQLException {
    for (DatabaseExplorerTable t : listTablesFromMeta(conn, catalogName, schema)) {
      if (t.getName() == null || !t.getName().equalsIgnoreCase(table)) {
        continue;
      }
      if (schema != null
          && !schema.isBlank()
          && (t.getSchema() == null || !t.getSchema().equalsIgnoreCase(schema))) {
        continue;
      }
      return t;
    }
    return null;
  }

  /**
   * Column metadata plus PK flags for one table or view. Returns {@code null} when the
   * table does not exist (callers map to HTTP 404). An existing table always yields its
   * columns in ordinal order.
   */
  static List<DatabaseExplorerColumn> listColumnsFromMeta(
      Connection conn, String catalogName, String schema, String table) throws SQLException {
    DatabaseExplorerTable resolved = resolveTable(conn, catalogName, schema, table);
    if (resolved == null) {
      return null;
    }
    String effectiveSchema =
        resolved.getSchema() != null ? resolved.getSchema() : emptyToNull(schema);
    String canonicalName = resolved.getName();
    DatabaseMetaData meta = conn.getMetaData();
    java.util.Set<String> primaryKeys =
        readPrimaryKeys(meta, catalogName, effectiveSchema, canonicalName);
    return readColumns(meta, catalogName, effectiveSchema, canonicalName, primaryKeys);
  }

  /** PK column names for one table (case-insensitive set). */
  private static java.util.Set<String> readPrimaryKeys(
      DatabaseMetaData meta, String catalogName, String schema, String table)
      throws SQLException {
    java.util.Set<String> primaryKeys = new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER);
    try (ResultSet rs = meta.getPrimaryKeys(catalogName, schema, table)) {
      if (rs == null) {
        return primaryKeys;
      }
      while (rs.next()) {
        String pkCol = rs.getString("COLUMN_NAME");
        if (pkCol != null) {
          primaryKeys.add(pkCol);
        }
      }
    }
    return primaryKeys;
  }

  /** Column rows for one table in ordinal order, skipping foreign-pattern rows. */
  private static List<DatabaseExplorerColumn> readColumns(
      DatabaseMetaData meta,
      String catalogName,
      String schema,
      String table,
      java.util.Set<String> primaryKeys)
      throws SQLException {
    List<DatabaseExplorerColumn> out = new ArrayList<>();
    try (ResultSet rs = meta.getColumns(catalogName, schema, table, "%")) {
      if (rs == null) {
        return out;
      }
      while (rs.next()) {
        DatabaseExplorerColumn col = toColumn(rs, schema, table, primaryKeys);
        if (col != null) {
          out.add(col);
        }
      }
    }
    return out;
  }

  /**
   * One {@code getColumns} row as a DTO, or {@code null} when the row belongs to a
   * foreign-pattern match or is blank.
   */
  private static DatabaseExplorerColumn toColumn(
      ResultSet rs, String schema, String table, java.util.Set<String> primaryKeys)
      throws SQLException {
    if (!isSameTableRow(rs, schema, table)) {
      return null;
    }
    String name = rs.getString("COLUMN_NAME");
    if (name == null || name.isBlank()) {
      return null;
    }
    DatabaseExplorerColumn col = new DatabaseExplorerColumn();
    col.setName(name);
    col.setTypeName(emptyToNull(rs.getString("TYPE_NAME")));
    int size = rs.getInt("COLUMN_SIZE");
    if (!rs.wasNull()) {
      col.setColumnSize(size);
    }
    int nullable = rs.getInt("NULLABLE");
    col.setNullable(!rs.wasNull() && nullable == DatabaseMetaData.columnNullable);
    col.setPrimaryKey(primaryKeys.contains(name));
    return col;
  }

  /**
   * True when a {@code getColumns} row belongs to the resolved table — guards against
   * drivers that broaden {@code LIKE}-pattern matches ({@code _}, case folding).
   */
  private static boolean isSameTableRow(ResultSet rs, String schema, String table)
      throws SQLException {
    String rowTable = rs.getString("TABLE_NAME");
    if (rowTable == null || !rowTable.equalsIgnoreCase(table)) {
      return false;
    }
    if (schema == null || schema.isBlank()) {
      return true;
    }
    String rowSchema = rs.getString("TABLE_SCHEM");
    return rowSchema != null && rowSchema.equalsIgnoreCase(schema);
  }

  /**
   * Bounded read-only preview: one {@code SELECT} over the metadata-resolved columns with
   * driver-quoted identifiers and {@code Statement#setMaxRows}. Returns {@code null} when the
   * table does not exist (callers map to HTTP 404).
   */
  static DatabaseExplorerPreview previewRowsFromMeta(
      Connection conn, String catalogName, String schema, String table, int limit)
      throws SQLException {
    DatabaseExplorerTable resolved = resolveTable(conn, catalogName, schema, table);
    if (resolved == null) {
      return null;
    }
    String effectiveSchema =
        resolved.getSchema() != null ? resolved.getSchema() : emptyToNull(schema);
    String canonicalName = resolved.getName();
    List<DatabaseExplorerColumn> columns =
        listColumnsFromMeta(conn, catalogName, effectiveSchema, canonicalName);
    if (columns == null) {
      return null;
    }
    int capped = Math.min(Math.max(limit, 1), MAX_PREVIEW_LIMIT);
    DatabaseExplorerPreview preview = new DatabaseExplorerPreview();
    List<String> names = new ArrayList<>();
    for (DatabaseExplorerColumn col : columns) {
      names.add(col.getName());
    }
    preview.setColumns(names);
    preview.setLimit(capped);
    if (names.isEmpty()) {
      return preview;
    }
    String quote = identifierQuote(conn);
    StringBuilder sql = new StringBuilder("SELECT ");
    for (int i = 0; i < names.size(); i++) {
      if (i > 0) {
        sql.append(", ");
      }
      sql.append(quotedIdent(quote, names.get(i)));
    }
    sql.append(" FROM ");
    if (effectiveSchema != null && !effectiveSchema.isBlank()) {
      sql.append(quotedIdent(quote, effectiveSchema)).append('.');
    }
    sql.append(quotedIdent(quote, canonicalName));
    try (java.sql.Statement st = conn.createStatement()) {
      st.setMaxRows(capped);
      try (ResultSet rs = st.executeQuery(sql.toString())) { // codeql[java/sql-injection]
        if (rs == null) {
          return preview;
        }
        int count = 0;
        int width = rs.getMetaData().getColumnCount();
        while (rs.next() && count < capped) {
          DatabaseExplorerPreviewRow row = new DatabaseExplorerPreviewRow();
          List<String> values = new ArrayList<>(width);
          for (int i = 1; i <= width; i++) {
            values.add(renderCell(rs.getObject(i)));
          }
          row.setValues(values);
          preview.getRows().add(row);
          count++;
        }
      }
    }
    return preview;
  }

  /**
   * Driver identifier quote (backtick on MySQL, brackets on SQL Server, double-quote
   * elsewhere). Double-quote fallback keeps H2/Postgres/Oracle working when the driver
   * reports a blank quote string.
   */
  static String identifierQuote(Connection conn) throws SQLException {
    String quote = conn.getMetaData().getIdentifierQuoteString();
    if (quote == null || quote.isBlank()) {
      return "\"";
    }
    return quote;
  }

  /** Quote a metadata-resolved identifier for the preview SELECT. */
  static String quotedIdent(String quote, String ident) {
    if ("[".equals(quote)) {
      return "[" + ident.replace("]", "]]") + "]";
    }
    String q = (quote == null || quote.isBlank()) ? "\"" : quote;
    return q + ident.replace(q, q + q) + q;
  }

  /** Render one preview cell as a bounded string; binary LOB payloads stay opaque. */
  static String renderCell(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof byte[] || value instanceof java.sql.Blob || value instanceof java.sql.Clob) {
      return "[binary]";
    }
    String text = String.valueOf(value);
    if (text.length() > MAX_CELL_CHARS) {
      return text.substring(0, MAX_CELL_CHARS) + "\u2026";
    }
    return text;
  }

  private static String emptyToNull(String value) {
    return StringUtils.isBlank(value) ? null : value;
  }
}
