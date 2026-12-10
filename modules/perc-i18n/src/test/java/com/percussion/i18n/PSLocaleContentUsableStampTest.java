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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.tablefactory.PSJdbcDbmsDef;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * GH-7987: upgrade stamps pre-existing enabled locales content-enabled and merges duplicate
 * language strings onto the pre-existing row. In-memory H2; mem JDBC URLs only (cross-platform).
 */
@Tag("UnitTest")
class PSLocaleContentUsableStampTest {

  @Test
  void stamp_enabledPreExistingLocales_onlyNullRows() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Pre-8.2 shapes: no explicit flag (NULL). Seed-style rows carry explicit flags.
      insertLocale(conn, 1, "en-us", "US English", 1, null);
      insertLocale(conn, 2, "es", "Spanish", 1, null);
      insertLocale(conn, 3, "de-de", "German (Germany)", 0, null);
      insertLocale(conn, 4, "fr-fr", "French (France)", 1, 0); // upgrade-added seed default
      insertLocale(conn, 5, "it-it", "Italian (Italy)", 1, 1);

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(2, result.contentUsableStamped());
      assertEquals(Integer.valueOf(1), queryContentUsable(conn, 1));
      assertEquals(Integer.valueOf(1), queryContentUsable(conn, 2));
      assertNull(queryContentUsable(conn, 3), "disabled pre-existing rows stay untouched");
      assertEquals(
          Integer.valueOf(0), queryContentUsable(conn, 4), "explicit seed default is preserved");
      assertEquals(Integer.valueOf(1), queryContentUsable(conn, 5));
      assertTrue(logs.stream().anyMatch(l -> l.contains("CONTENTUSABLE stamp: 2")));
    }
  }

  @Test
  void stamp_dryRunCountsWithoutWriting() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      insertLocale(conn, 1, "en-us", "US English", 1, null);
      insertLocale(conn, 2, "es", "Spanish", 1, null);

      PSLocaleCodeMigrator.Result dry =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, true);

      assertEquals(2, dry.contentUsableStamped());
      assertNull(queryContentUsable(conn, 1), "dry-run rolls back the stamp");
      assertNull(queryContentUsable(conn, 2), "dry-run rolls back the stamp");
      assertTrue(logs.stream().anyMatch(l -> l.contains("[dry-run]")));
    }
  }

  @Test
  void merge_duplicateLanguageString_keepsPreExisting_carriesProperties() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Pre-existing 'es' (LOCALEID 2, enabled, pre-flag) plus backfilled seed 'es' (LOCALEID 4).
      insertLocaleFull(conn, 2, "es", "Spanish (old)", "old desc", 40, 1, null, null);
      insertLocaleFull(conn, 4, "es", "Spanish", "General Spanish language locale", 40, 1, 1, 0);
      insertProperty(conn, 2, "tz", "X");

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, result.duplicateLocaleRowsRemoved());
      // Survivor is the pre-existing row: keeps its display name, gains the 8.2 base flag,
      // gains the content-enabled stamp for being enabled, keeps its property value.
      assertEquals("Spanish (old)", queryColumn(conn, 2, "DISPLAYNAME"));
      assertEquals(Integer.valueOf(1), queryIsBase(conn, 2));
      assertEquals(Integer.valueOf(1), queryContentUsable(conn, 2));
      assertEquals("X", queryProperty(conn, 2, "tz"));
      assertEquals(1, countLocales(conn, "es"), "exactly one row remains");
      assertTrue(logs.stream().anyMatch(l -> l.contains("duplicate locale 'es' merged")));

      PSLocaleCodeMigrator.Result second =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);
      assertEquals(0, second.duplicateLocalesMerged(), "second pass is a no-op");
      assertEquals(0, second.duplicateLocaleRowsRemoved());
      assertEquals(0, second.contentUsableStamped());
    }
  }

  @Test
  void merge_blankFieldsFilledFromDuplicate_conflictingPropertiesKept() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Disabled pre-existing row with no description; enabled seed duplicate carries one.
      // Each side owns a different property name plus a conflicting one (survivor wins).
      insertLocaleFull(conn, 50, "de-de", "German (custom)", null, 31, 0, 0, null);
      insertLocaleFull(conn, 3, "de-de", "German (Germany)", "seed desc", 31, 1, 0, 0);
      insertProperty(conn, 50, "tz", "mine");
      insertProperty(conn, 3, "tz", "seed");
      insertProperty(conn, 3, "TZ", "upper");
      insertProperty(conn, 3, "calendar", "gregory");
      // Nullable sort order exercises the typed SORTORDER carry (setInt, not setString).
      try (Statement st = conn.createStatement()) {
        st.execute("UPDATE RXLOCALE SET SORTORDER = NULL WHERE LOCALEID = 50");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      // Disabled pre-existing row keeps the LOCALEID (properties stay attached to it).
      assertEquals("seed desc", queryColumn(conn, 50, "DESCRIPTION"));
      assertEquals("German (custom)", queryColumn(conn, 50, "DISPLAYNAME"));
      assertEquals("mine", queryProperty(conn, 50, "tz"), "survivor value wins conflicts");
      assertEquals("gregory", queryProperty(conn, 50, "calendar"), "new names are carried");
      assertEquals(
          "upper",
          queryProperty(conn, 50, "TZ"),
          "case-distinct names are kept on case-sensitive backends");
      assertEquals(Integer.valueOf(31), queryIntColumn(conn, 50, "SORTORDER"));
      assertEquals(1, countLocales(conn, "de-de"), "exactly one row remains");
      assertNull(queryContentUsable(conn, 50), "disabled rows are not stamped");
    }
  }

  @Test
  void merge_configuredLocaleBeatsLowerIdSeedDefault() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Enabled, content-usable customer locale with an explicit flag and a high id;
      // the backfilled seed row has the lower id but ships disabled for content.
      insertLocaleFull(conn, 1000, "fr-fr", "French (custom)", null, 51, 1, 0, 1);
      insertLocaleFull(conn, 40, "fr-fr", "French (France)", "seed desc", 51, 1, 0, 0);

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals("French (custom)", queryColumn(conn, 1000, "DISPLAYNAME"));
      assertEquals(Integer.valueOf(1), queryContentUsable(conn, 1000));
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one row remains");
    }
  }

  @Test
  void carry_usabilityFollowsMigratedContentToNewLocale() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Pre-8.2 'es' holds content; the upgrade rewrites it to 'es-es', an
      // upgrade-added seed row that ships disabled for content.
      insertLocaleFull(conn, 2, "es", "Spanish", null, 40, 1, null, null);
      insertLocaleFull(conn, 6, "es-es", "Spanish (Spain)", null, 41, 1, 0, 0);
      try (Statement st = conn.createStatement()) {
        st.execute("INSERT INTO CONTENTSTATUS (CONTENTID, LOCALE) VALUES (1, 'es')");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals("es-es", queryContentLocale(conn, 1));
      assertEquals(1, result.contentLocaleUsabilityCarried());
      assertEquals(
          Integer.valueOf(1),
          queryContentUsable(conn, 6),
          "destination of migrated content is stamped usable");
      assertEquals(
          Integer.valueOf(1), queryContentUsable(conn, 2), "enabled source keeps its stamp");
      assertTrue(
          logs.stream().anyMatch(l -> l.contains("usability carry") || l.contains("CONTENTUSABLE carry")));
    }
  }

  @Test
  void carry_separatorNormalizationStampsDestination() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      insertLocaleFull(conn, 1, "en-us", "US English", null, 10, 1, 0, 0);
      try (Statement st = conn.createStatement()) {
        st.execute("INSERT INTO CONTENTSTATUS (CONTENTID, LOCALE) VALUES (1, 'en_US')");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(new ArrayList<String>()::add).migrate(conn, dbmsDef, false);

      assertEquals("en-us", queryContentLocale(conn, 1));
      assertEquals(1, result.contentLocaleUsabilityCarried());
      assertEquals(
          Integer.valueOf(1),
          queryContentUsable(conn, 1),
          "separator-normalized destination is stamped usable");
    }
  }

  @Test
  void merge_thenCarry_preservesDisabledCustomerRow() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Disabled pre-existing locale plus an enabled seed duplicate, with content stored
      // under a case variant. Dedup must run before the usability carry so the NULL
      // discriminator still identifies the pre-existing row.
      insertLocaleFull(conn, 700, "FR-FR", "French (old)", null, 51, 0, 0, null);
      insertLocaleFull(conn, 9, "fr-fr", "French (France)", "seed desc", 51, 1, 0, 0);
      try (Statement st = conn.createStatement()) {
        st.execute("INSERT INTO CONTENTSTATUS (CONTENTID, LOCALE) VALUES (1, 'FR-fr')");
        st.execute(
            "INSERT INTO RXLOCALEFORMAT (LANGUAGESTRING, TEXTDIR) VALUES ('FR-FR', 'ltr')");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals("fr-fr", queryContentLocale(conn, 1));
      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one row remains");
      assertEquals("French (old)", queryColumn(conn, 700, "DISPLAYNAME"));
      assertEquals(Integer.valueOf(0), queryIntColumn(conn, 700, "STATUS"));
      assertEquals(
          Integer.valueOf(1),
          queryContentUsable(conn, 700),
          "carry follows the migrated content onto the survivor");
      assertEquals(
          "fr-fr",
          queryColumn(conn, 700, "LANGUAGESTRING"),
          "survivor code is canonicalized");
      assertEquals("ltr", queryFormatTextDir(conn, "fr-fr"), "format profile is re-keyed");
      assertNull(queryFormatTextDir(conn, "FR-FR"));
    }
  }

  @Test
  void merge_formatConflictMergesIntoCanonicalRow() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      insertLocaleFull(conn, 701, "FR-FR", "French (old)", null, 51, 1, 0, null);
      insertLocaleFull(conn, 9, "fr-fr", "French (France)", null, 51, 1, 0, 0);
      try (Statement st = conn.createStatement()) {
        st.execute(
            "INSERT INTO RXLOCALEFORMAT (LANGUAGESTRING, TEXTDIR, DATEPATTERN)"
                + " VALUES ('FR-FR', 'ltr', 'dd/MM/yyyy')");
        st.execute(
            "INSERT INTO RXLOCALEFORMAT (LANGUAGESTRING, TEXTDIR, DATEPATTERN)"
                + " VALUES ('fr-fr', 'rtl', NULL)");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one locale row remains");
      // Pre-existing spelling wins conflicts (seed defaults must not replace configuration).
      assertEquals("ltr", queryFormatColumn(conn, "fr-fr", "TEXTDIR"));
      assertEquals("dd/MM/yyyy", queryFormatColumn(conn, "fr-fr", "DATEPATTERN"));
      assertNull(queryFormatTextDir(conn, "FR-FR"));
      assertTrue(logs.stream().anyMatch(l -> l.contains("merged format profile")));
    }
  }

  @Test
  void merge_underscoreVariantMergesOntoCanonicalCode() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      insertLocaleFull(conn, 702, "fr_FR", "French (old)", null, 51, 1, 0, null);
      insertLocaleFull(conn, 9, "fr-fr", "French (France)", null, 51, 1, 0, 0);

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(new ArrayList<String>()::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one row remains");
      assertEquals("fr-fr", queryColumn(conn, 702, "LANGUAGESTRING"));
    }
  }

  @Test
  void merge_caseInsensitiveFormatTableRekeysInsteadOfDeleting() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Case-insensitive backend collation (MySQL/SQL Server default): both spellings
      // address the same format row, so the merge must only normalize its key.
      try (Statement st = conn.createStatement()) {
        st.execute("DROP TABLE RXLOCALEFORMAT");
        st.execute(
            "CREATE TABLE RXLOCALEFORMAT ("
                + "LANGUAGESTRING VARCHAR_IGNORECASE(16) NOT NULL PRIMARY KEY,"
                + "TEXTDIR VARCHAR(5),"
                + "DATEPATTERN VARCHAR(20))");
        st.execute(
            "INSERT INTO RXLOCALEFORMAT (LANGUAGESTRING, TEXTDIR, DATEPATTERN)"
                + " VALUES ('FR-FR', 'ltr', 'dd/MM/yyyy')");
      }
      insertLocaleFull(conn, 701, "FR-FR", "French (old)", null, 51, 1, 0, null);
      insertLocaleFull(conn, 9, "fr-fr", "French (France)", null, 51, 1, 0, 0);

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one locale row remains");
      assertEquals(1, countFormatRows(conn), "the sole format profile is kept, not deleted");
      assertEquals("ltr", queryFormatColumn(conn, "fr-fr", "TEXTDIR"));
      assertEquals("dd/MM/yyyy", queryFormatColumn(conn, "fr-fr", "DATEPATTERN"));
    }
  }

  @Test
  void merge_touchedCustomerRowBeatsHigherSeedId() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Fully tied on flags with no properties, but the customer row was saved after
      // install (Hibernate bumps VERSION; seed inserts stay 0).
      insertLocaleFull(conn, 40, "uk-ua", "Ukrainian (old)", "old desc", 61, 1, 0, 0);
      insertLocaleFull(conn, 61, "uk-ua", "Ukrainian (Ukraine)", "seed desc", 61, 1, 0, 0);
      try (Statement st = conn.createStatement()) {
        st.execute("UPDATE RXLOCALE SET VERSION = 3 WHERE LOCALEID = 40");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "uk-ua"), "exactly one row remains");
      assertEquals("Ukrainian (old)", queryColumn(conn, 40, "DISPLAYNAME"));
      assertTrue(
          logs.stream().anyMatch(l -> l.contains("removed duplicate LOCALEID=61")),
          "removal is logged with the dropped row's identity");
    }
  }

  @Test
  void merge_threeWayDuplicatesReconcileEverySpelling() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Two pre-existing spellings plus the backfilled seed row; the survivor already
      // carries the canonical spelling, so only the per-dropped-row re-key can rescue
      // the legacy profile.
      insertLocaleFull(conn, 100, "fr-fr", "French (old)", null, 51, 1, 0, null);
      insertLocaleFull(conn, 700, "FR-FR", "French (legacy)", null, 52, 1, 0, null);
      insertLocaleFull(conn, 9, "fr-fr", "French (France)", null, 51, 1, 0, 0);
      insertProperty(conn, 100, "tz", "mine");
      try (Statement st = conn.createStatement()) {
        st.execute(
            "INSERT INTO RXLOCALEFORMAT (LANGUAGESTRING, TEXTDIR, DATEPATTERN)"
                + " VALUES ('FR-FR', 'ltr', 'dd/MM/yyyy')");
        st.execute(
            "INSERT INTO RXLOCALEFORMAT (LANGUAGESTRING, TEXTDIR, DATEPATTERN)"
                + " VALUES ('fr-fr', 'rtl', NULL)");
      }

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(2, result.duplicateLocaleRowsRemoved());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one locale row remains");
      assertEquals("French (old)", queryColumn(conn, 100, "DISPLAYNAME"));
      assertEquals(1, countFormatRows(conn), "exactly one format profile remains");
      assertEquals("ltr", queryFormatColumn(conn, "fr-fr", "TEXTDIR"));
      assertEquals("dd/MM/yyyy", queryFormatColumn(conn, "fr-fr", "DATEPATTERN"));
      assertEquals("mine", queryProperty(conn, 100, "tz"));
    }
  }

  @Test
  void merge_fullyTiedRowsPreferHigherId() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Both rows exactly match the seed default shape; the higher id is likelier
      // the pre-existing row (customer ids are MAX+1 assigned).
      insertLocaleFull(conn, 40, "fr-fr", "French (France)", null, 51, 1, 0, 0);
      insertLocaleFull(conn, 1000, "fr-fr", "French (custom)", null, 51, 1, 0, 0);

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one row remains");
      assertEquals("French (custom)", queryColumn(conn, 1000, "DISPLAYNAME"));
    }
  }

  @Test
  void merge_disabledPreExistingBeatsEnabledSeedDefault() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      // Disabled customer locale on a backend that backfilled the flag default (explicit 1);
      // the backfilled seed row is enabled-visible but ships disabled for content.
      insertLocaleFull(conn, 900, "fr-fr", "French (old)", null, 51, 0, 0, 1);
      insertLocaleFull(conn, 9, "fr-fr", "French (France)", "seed desc", 51, 1, 0, 0);

      PSLocaleCodeMigrator.Result result =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, false);

      assertEquals(1, result.duplicateLocalesMerged());
      assertEquals(1, countLocales(conn, "fr-fr"), "exactly one row remains");
      assertEquals("French (old)", queryColumn(conn, 900, "DISPLAYNAME"));
      assertEquals("seed desc", queryColumn(conn, 900, "DESCRIPTION"));
      assertEquals(Integer.valueOf(0), queryIntColumn(conn, 900, "STATUS"));
    }
  }

  @Test
  void merge_dryRunCountsWithoutWriting() throws Exception {
    Properties props = memDbmsProps();
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    List<String> logs = new ArrayList<>();

    try (Connection conn =
        DriverManager.getConnection(props.getProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY))) {
      createSchema(conn);
      insertLocaleFull(conn, 2, "es", "Spanish (old)", null, 40, 1, null, null);
      insertLocaleFull(conn, 4, "es", "Spanish", "seed desc", 40, 1, 1, 0);
      insertProperty(conn, 2, "tz", "X");

      PSLocaleCodeMigrator.Result dry =
          new PSLocaleCodeMigrator(logs::add).migrate(conn, dbmsDef, true);

      assertEquals(1, dry.duplicateLocalesMerged());
      assertEquals(1, dry.duplicateLocaleRowsRemoved());
      assertEquals(2, countLocales(conn, "es"), "dry-run keeps both rows");
      assertEquals("X", queryProperty(conn, 2, "tz"));
    }
  }

  private static Properties memDbmsProps() {
    String url = "jdbc:h2:mem:i18n_locale_stamp_" + System.nanoTime() + ";DB_CLOSE_DELAY=-1";
    Properties props = new Properties();
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_NAME_PROPERTY, "h2");
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_CLASS_NAME_PROPERTY, "org.h2.Driver");
    props.setProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY, url);
    props.setProperty(PSJdbcDbmsDef.UID_PROPERTY, "sa");
    props.setProperty(PSJdbcDbmsDef.PWD_PROPERTY, "");
    props.setProperty(PSJdbcDbmsDef.DB_NAME_PROPERTY, "");
    props.setProperty(PSJdbcDbmsDef.DB_SCHEMA_PROPERTY, "PUBLIC");
    return props;
  }

  private static void createSchema(Connection conn) throws Exception {
    try (Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE PSX_PERSISTEDPROPERTYVALUES ("
              + "CONTEXT VARCHAR(25) NOT NULL,"
              + "USERNAME VARCHAR(100) NOT NULL,"
              + "CATEGORY VARCHAR(25) NOT NULL,"
              + "PROPERTYNAME VARCHAR(50) NOT NULL,"
              + "PROPERTYVALUE CLOB NOT NULL,"
              + "PRIMARY KEY (USERNAME, PROPERTYNAME, CATEGORY, CONTEXT))");
      st.execute(
          "CREATE TABLE CONTENTSTATUS ("
              + "CONTENTID INT NOT NULL PRIMARY KEY,"
              + "LOCALE VARCHAR(50))");
      // Test double of the 8.2 RXLOCALE shape; NULLABLE display fields exercise the
      // additive merge (production DISPLAYNAME is NOT NULL, DESCRIPTION is nullable).
      st.execute(
          "CREATE TABLE RXLOCALE ("
              + "LOCALEID INT NOT NULL PRIMARY KEY,"
              + "LANGUAGESTRING VARCHAR(16),"
              + "DISPLAYNAME VARCHAR(50),"
              + "SORTORDER INT,"
              + "DESCRIPTION VARCHAR(255),"
              + "STATUS INT,"
              + "ISBASE INT,"
              + "CONTENTUSABLE INT,"
              + "VERSION INT DEFAULT 0)");
      st.execute(
          "CREATE TABLE RXLOCALEPROPERTY ("
              + "LOCALEID INT NOT NULL,"
              + "PROPERTYNAME VARCHAR(50) NOT NULL,"
              + "PROPERTYVALUE VARCHAR(50),"
              + "DESCRIPTION VARCHAR(255),"
              + "PRIMARY KEY (LOCALEID, PROPERTYNAME))");
      st.execute(
          "CREATE TABLE RXLOCALEFORMAT ("
              + "LANGUAGESTRING VARCHAR(16) NOT NULL PRIMARY KEY,"
              + "TEXTDIR VARCHAR(5),"
              + "DATEPATTERN VARCHAR(20))");
    }
  }

  private static void insertLocale(
      Connection conn, int id, String code, String display, int status, Integer contentUsable)
      throws Exception {
    insertLocaleFull(conn, id, code, display, null, id, status, 0, contentUsable);
  }

  private static void insertLocaleFull(
      Connection conn,
      int id,
      String code,
      String display,
      String description,
      int sortOrder,
      int status,
      Integer isBase,
      Integer contentUsable)
      throws Exception {
    try (PreparedStatement ps =
        conn.prepareStatement(
            "INSERT INTO RXLOCALE (LOCALEID, LANGUAGESTRING, DISPLAYNAME, SORTORDER,"
                + " DESCRIPTION, STATUS, ISBASE, CONTENTUSABLE) VALUES (?,?,?,?,?,?,?,?)")) {
      ps.setInt(1, id);
      ps.setString(2, code);
      ps.setString(3, display);
      ps.setInt(4, sortOrder);
      ps.setString(5, description);
      ps.setInt(6, status);
      if (isBase == null) {
        ps.setNull(7, java.sql.Types.INTEGER);
      } else {
        ps.setInt(7, isBase);
      }
      if (contentUsable == null) {
        ps.setNull(8, java.sql.Types.INTEGER);
      } else {
        ps.setInt(8, contentUsable);
      }
      ps.executeUpdate();
    }
  }

  private static void insertProperty(Connection conn, int localeId, String name, String value)
      throws Exception {
    try (PreparedStatement ps =
        conn.prepareStatement(
            "INSERT INTO RXLOCALEPROPERTY (LOCALEID, PROPERTYNAME, PROPERTYVALUE)"
                + " VALUES (?,?,?)")) {
      ps.setInt(1, localeId);
      ps.setString(2, name);
      ps.setString(3, value);
      ps.executeUpdate();
    }
  }

  private static Integer queryContentUsable(Connection conn, int localeId) throws Exception {
    return queryIntColumn(conn, localeId, "CONTENTUSABLE");
  }

  private static Integer queryIsBase(Connection conn, int localeId) throws Exception {
    return queryIntColumn(conn, localeId, "ISBASE");
  }

  private static Integer queryIntColumn(Connection conn, int localeId, String column)
      throws Exception {
    try (PreparedStatement ps =
            conn.prepareStatement("SELECT " + column + " FROM RXLOCALE WHERE LOCALEID = ?");
        ResultSet rs = bindAndExecute(ps, localeId)) {
      rs.next();
      int value = rs.getInt(1);
      return rs.wasNull() ? null : value;
    }
  }

  private static String queryColumn(Connection conn, int localeId, String column) throws Exception {
    try (PreparedStatement ps =
            conn.prepareStatement("SELECT " + column + " FROM RXLOCALE WHERE LOCALEID = ?");
        ResultSet rs = bindAndExecute(ps, localeId)) {
      rs.next();
      return rs.getString(1);
    }
  }

  private static String queryContentLocale(Connection conn, int contentId) throws Exception {
    try (PreparedStatement ps =
        conn.prepareStatement("SELECT LOCALE FROM CONTENTSTATUS WHERE CONTENTID = ?")) {
      ps.setInt(1, contentId);
      try (ResultSet rs = ps.executeQuery()) {
        rs.next();
        return rs.getString(1);
      }
    }
  }

  private static String queryProperty(Connection conn, int localeId, String name) throws Exception {
    try (PreparedStatement ps =
            conn.prepareStatement(
                "SELECT PROPERTYVALUE FROM RXLOCALEPROPERTY WHERE LOCALEID = ?"
                    + " AND PROPERTYNAME = ?")) {
      ps.setInt(1, localeId);
      ps.setString(2, name);
      try (ResultSet rs = ps.executeQuery()) {
        return rs.next() ? rs.getString(1) : null;
      }
    }
  }

  private static String queryFormatTextDir(Connection conn, String code) throws Exception {
    return queryFormatColumn(conn, code, "TEXTDIR");
  }

  private static String queryFormatColumn(Connection conn, String code, String column)
      throws Exception {
    try (PreparedStatement ps =
        conn.prepareStatement(
            "SELECT " + column + " FROM RXLOCALEFORMAT WHERE LANGUAGESTRING = ?")) {
      ps.setString(1, code);
      try (ResultSet rs = ps.executeQuery()) {
        return rs.next() ? rs.getString(1) : null;
      }
    }
  }

  private static int countFormatRows(Connection conn) throws Exception {
    try (Statement st = conn.createStatement();
        ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM RXLOCALEFORMAT")) {
      rs.next();
      return rs.getInt(1);
    }
  }

  private static int countLocales(Connection conn, String code) throws Exception {
    try (PreparedStatement ps =
        conn.prepareStatement("SELECT COUNT(*) FROM RXLOCALE WHERE LANGUAGESTRING = ?")) {
      ps.setString(1, code);
      try (ResultSet rs = ps.executeQuery()) {
        rs.next();
        return rs.getInt(1);
      }
    }
  }

  private static ResultSet bindAndExecute(PreparedStatement ps, int localeId) throws Exception {
    ps.setInt(1, localeId);
    return ps.executeQuery();
  }
}
