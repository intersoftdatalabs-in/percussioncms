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

package com.percussion.webservices.ui.impl;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.cms.objectstore.IPSDbComponent;
import com.percussion.cms.objectstore.PSDisplayColumn;
import com.percussion.cms.objectstore.PSDisplayFormat;
import com.percussion.cms.objectstore.PSKey;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * UI-05 persist: createDisplayFormats + saveDisplayFormats must INSERT a row
 * visible to findDisplayFormats (H2 REST POST 201 then GET-by-name 404 / By_Author
 * replay). {@code updateDisplayFormats} Dataset105 is INSERT only when HTML
 * {@code DISPLAYID IS NULL}; catalog GET inner-joins columns so sys_title is required.
 */
@Tag("UnitTest")
class PSUiDesignWsDisplayFormatPersistTest {

  @Test
  void prepareDisplayFormatForSave_newForcesInsert() throws Exception {
    PSDisplayFormat source = newDisplayFormat(1031, "QaDf4101");
    assertFalse(source.isPersisted());

    PSDisplayFormat prepared = PSUiDesignWs.prepareDisplayFormatForSave(source);

    assertNotSame(source, prepared);
    assertFalse(prepared.isPersisted());
    assertEquals(IPSDbComponent.DBSTATE_NEW, prepared.getState());
    assertEquals("QaDf4101", prepared.getName());
  }

  @Test
  void prepareDisplayFormatForSave_persistedKeepsLocator() throws Exception {
    PSDisplayFormat source = newDisplayFormat(42, "MyFmt");
    PSKey key = PSDisplayFormat.createKey(new String[] {"42"});
    source.setLocator(key);
    assertTrue(source.isPersisted());

    PSDisplayFormat prepared = PSUiDesignWs.prepareDisplayFormatForSave(source);

    assertTrue(prepared.isPersisted());
    assertEquals(42, prepared.getDisplayId());
  }

  @Test
  void displayFormatRowSpec_mapsAssignedNewFormatForInsert() throws Exception {
    PSDisplayFormat source = newDisplayFormat(1031, "QaDf4101");
    source.setDisplayName("QA DF label");
    source.setDescription("issue 4101 persist");

    PSUiDesignWs.DisplayFormatRowSpec spec =
        PSUiDesignWs.displayFormatRowSpec(PSUiDesignWs.prepareDisplayFormatForSave(source));

    assertEquals(1031, spec.displayId);
    assertEquals("QaDf4101", spec.internalName);
    assertEquals("QA DF label", spec.displayName);
    assertEquals("issue 4101 persist", spec.description);
    assertFalse(spec.columns.isEmpty());
    assertEquals("sys_title", spec.columns.get(0).source);
    assertTrue(
        spec.properties.stream()
            .anyMatch(
                p ->
                    PSDisplayFormat.PROP_COMMUNITY.equals(p.name)
                        && PSDisplayFormat.PROP_COMMUNITY_ALL.equals(p.value)));
  }

  @Test
  void displayFormatRowSpec_restrictCommunityDropsAllSentinel() throws Exception {
    PSDisplayFormat source = newDisplayFormat(1031, "QaDf4098");
    source.addCommunity("1001");

    PSUiDesignWs.DisplayFormatRowSpec spec = PSUiDesignWs.displayFormatRowSpec(source);

    assertTrue(
        spec.properties.stream()
            .anyMatch(p -> PSDisplayFormat.PROP_COMMUNITY.equals(p.name) && "1001".equals(p.value)));
    assertFalse(
        spec.properties.stream()
            .anyMatch(
                p ->
                    PSDisplayFormat.PROP_COMMUNITY.equals(p.name)
                        && PSDisplayFormat.PROP_COMMUNITY_ALL.equals(p.value)));
  }

  @Test
  void displayFormatRowSpec_includesAddedColumn() throws Exception {
    PSDisplayFormat source = newDisplayFormat(1031, "QaDf4101");
    PSDisplayColumn extra =
        new PSDisplayColumn(
            "sys_contentcreatedby",
            "Created by",
            PSDisplayColumn.GROUPING_FLAT,
            PSDisplayColumn.DATATYPE_TEXT,
            "",
            true);
    extra.setPosition(1);
    source.getColumnContainer().add(extra);

    PSUiDesignWs.DisplayFormatRowSpec spec = PSUiDesignWs.displayFormatRowSpec(source);

    assertTrue(spec.columns.stream().anyMatch(c -> "sys_title".equals(c.source)));
    assertTrue(spec.columns.stream().anyMatch(c -> "sys_contentcreatedby".equals(c.source)));
  }

  @Test
  void invalidateDisplayFormatCatalog_doesNotThrowWhenCacheUnavailable() {
    assertDoesNotThrow(PSUiDesignWs::invalidateDisplayFormatCatalog);
  }

  @Test
  void displayFormatLoadUsesUuidNotPackedLong() {
    // host 0 GUIDs: longValue == uuid; DISPLAYID HTML param must be the uuid
    // so getDisplayFormats (DISPLAYID IS NOT NULL) does not miss and replay By_Author.
    com.percussion.services.guidmgr.data.PSGuid guid =
        new com.percussion.services.guidmgr.data.PSGuid(
            com.percussion.services.catalog.PSTypeEnum.DISPLAY_FORMAT, 1031L);
    assertEquals(1031, guid.getUUID());
    assertEquals(1031L, guid.longValue());
  }

  @Test
  void insertDisplayFormatRow_isVisibleToSelectOnH2() throws Exception {
    String url = "jdbc:h2:mem:issue4101displayformats" + System.nanoTime();
    try (Connection conn = DriverManager.getConnection(url);
        Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATS ("
              + "DISPLAYID INTEGER NOT NULL PRIMARY KEY,"
              + "INTERNALNAME VARCHAR(255) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "VERSION INTEGER NOT NULL)");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATCOLUMNS ("
              + "DISPLAYID INTEGER NOT NULL,"
              + "SOURCE VARCHAR(50) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "TYPE INTEGER,"
              + "RENDERTYPE VARCHAR(50),"
              + "SORTORDER CHAR(1),"
              + "SEQUENCE INTEGER,"
              + "DESCRIPTION VARCHAR(255),"
              + "WIDTH INTEGER,"
              + "PRIMARY KEY (DISPLAYID, SOURCE))");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATPROPERTIES ("
              + "PROPERTYID INTEGER NOT NULL,"
              + "PROPERTYNAME VARCHAR(50) NOT NULL,"
              + "PROPERTYVALUE VARCHAR(100) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "PRIMARY KEY (PROPERTYID, PROPERTYNAME, PROPERTYVALUE))");
      PSDisplayFormat source = newDisplayFormat(2048, "QaH2Df");
      source.setDisplayName("QA H2 DF");
      PSUiDesignWs.DisplayFormatRowSpec spec =
          PSUiDesignWs.displayFormatRowSpec(PSUiDesignWs.prepareDisplayFormatForSave(source));
      assertFalse(PSUiDesignWs.displayFormatRowExists(conn, spec.displayId, spec.internalName));
      PSUiDesignWs.insertDisplayFormatRow(conn, spec);
      PSUiDesignWs.ensureDisplayFormatColumns(conn, spec);
      PSUiDesignWs.ensureDisplayFormatProperties(conn, spec);
      assertTrue(PSUiDesignWs.displayFormatRowExists(conn, spec.displayId, spec.internalName));
      assertTrue(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_title"));
      PSUiDesignWs.ensureDisplayFormatColumns(conn, spec);
      assertTrue(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_title"));
      PSUiDesignWs.DisplayFormatColumnSpec extra =
          new PSUiDesignWs.DisplayFormatColumnSpec(
              "sys_checkoutstatus",
              "Checkout status",
              0,
              "Text",
              "A",
              1,
              null,
              null);
      PSUiDesignWs.insertDisplayFormatColumn(conn, spec.displayId, extra);
      assertTrue(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_checkoutstatus"));
      PSUiDesignWs.ensureDisplayFormatColumns(conn, spec);
      assertFalse(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_checkoutstatus"));
      assertTrue(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_title"));
      PSDisplayFormat loaded = PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("QaH2Df", loaded.getName());
      assertEquals(2048, loaded.getDisplayId());
      assertTrue(loaded.getColumnContainer().size() >= 1);
      assertTrue(
          loaded.doesPropertyHaveValue(
              PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));

      PSDisplayFormat restricted = newDisplayFormat(2048, "QaH2Df");
      restricted.setDisplayName("QA H2 DF");
      restricted.addCommunity("1001");
      PSUiDesignWs.DisplayFormatRowSpec restrictedSpec = PSUiDesignWs.displayFormatRowSpec(restricted);
      PSUiDesignWs.ensureDisplayFormatProperties(conn, restrictedSpec);
      assertTrue(
          PSUiDesignWs.displayFormatPropertyExists(
              conn, spec.displayId, PSDisplayFormat.PROP_COMMUNITY, "1001"));
      assertFalse(
          PSUiDesignWs.displayFormatPropertyExists(
              conn,
              spec.displayId,
              PSDisplayFormat.PROP_COMMUNITY,
              PSDisplayFormat.PROP_COMMUNITY_ALL));
      PSDisplayFormat loadedRestricted =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertTrue(loadedRestricted.doesPropertyHaveValue(PSDisplayFormat.PROP_COMMUNITY, "1001"));
      assertFalse(
          loadedRestricted.doesPropertyHaveValue(
              PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));

      PSDisplayFormat allAgain = newDisplayFormat(2048, "QaH2Df");
      allAgain.setDisplayName("QA H2 DF");
      allAgain.addCommunity(null);
      PSUiDesignWs.ensureDisplayFormatProperties(conn, PSUiDesignWs.displayFormatRowSpec(allAgain));
      PSDisplayFormat loadedAll =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertTrue(
          loadedAll.doesPropertyHaveValue(
              PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));
      assertFalse(loadedAll.doesPropertyHaveValue(PSDisplayFormat.PROP_COMMUNITY, "1001"));

      source.setDescription("Folder list");
      PSUiDesignWs.DisplayFormatRowSpec described =
          PSUiDesignWs.displayFormatRowSpec(source);
      PSUiDesignWs.updateDisplayFormatDescription(conn, described);
      PSDisplayFormat loadedDescribed =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("Folder list", loadedDescribed.getDescription());
      assertEquals("QA H2 DF", loadedDescribed.getDisplayName());

      source.setDisplayName("changed label");
      source.setDescription("note");
      PSUiDesignWs.DisplayFormatRowSpec renamed =
          PSUiDesignWs.displayFormatRowSpec(source);
      assertEquals("note", renamed.description);
      PSUiDesignWs.updateDisplayFormatDescription(conn, renamed);
      PSDisplayFormat loadedNote =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("note", loadedNote.getDescription());
      assertEquals("QA H2 DF", loadedNote.getDisplayName());
      assertEquals("QaH2Df", loadedNote.getName());

      source.setDescription("");
      PSUiDesignWs.DisplayFormatRowSpec cleared = PSUiDesignWs.displayFormatRowSpec(source);
      assertNull(cleared.description);
      PSUiDesignWs.updateDisplayFormatDescription(conn, cleared);
      PSDisplayFormat loadedCleared =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("", loadedCleared.getDescription());
      assertEquals("QA H2 DF", loadedCleared.getDisplayName());

      source.setDisplayName("Folder label");
      PSUiDesignWs.DisplayFormatRowSpec labeled = PSUiDesignWs.displayFormatRowSpec(source);
      PSUiDesignWs.updateDisplayFormatLabel(conn, labeled);
      PSDisplayFormat loadedLabel =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("Folder label", loadedLabel.getDisplayName());
      assertEquals("QaH2Df", loadedLabel.getName());
      assertEquals("", loadedLabel.getDescription());
      assertTrue(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_title"));

      source.setDisplayName("QaH2Df");
      PSUiDesignWs.updateDisplayFormatLabel(conn, PSUiDesignWs.displayFormatRowSpec(source));
      PSDisplayFormat echoed =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("QaH2Df", echoed.getDisplayName());
      assertEquals("QaH2Df", echoed.getName());
      assertEquals("", echoed.getDescription());

      // Rename updates INTERNALNAME on the existing row and leaves label/columns.
      source.setInternalName("QaH2DfRenamed");
      PSUiDesignWs.DisplayFormatRowSpec renamedSpec =
          PSUiDesignWs.displayFormatRowSpec(source);
      PSUiDesignWs.updateDisplayFormatInternalName(conn, renamedSpec);
      PSDisplayFormat renamedRow =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, "QaH2DfRenamed");
      assertEquals("QaH2DfRenamed", renamedRow.getName());
      assertEquals("QaH2Df", renamedRow.getDisplayName());
      assertTrue(renamedRow.getColumnContainer().size() >= 1);
      assertThrows(
          IllegalArgumentException.class,
          () ->
              PSUiDesignWs.updateDisplayFormatInternalName(
                  conn,
                  new PSUiDesignWs.DisplayFormatRowSpec(
                      spec.displayId, " ", "QaH2Df", null, 0, List.of(), List.of())));
      // Restore the original internal name for the remaining assertions.
      PSUiDesignWs.updateDisplayFormatInternalName(conn, spec);
      PSDisplayFormat restoredRow =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("QaH2Df", restoredRow.getName());

      assertThrows(
          IllegalArgumentException.class,
          () ->
              PSUiDesignWs.updateDisplayFormatLabel(
                  conn,
                  new PSUiDesignWs.DisplayFormatRowSpec(
                      spec.displayId, spec.internalName, " ", null, 0, List.of(), List.of())));
      PSDisplayFormat afterBlankRefusal =
          PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName);
      assertEquals("QaH2Df", afterBlankRefusal.getName());
      assertEquals("QaH2Df", afterBlankRefusal.getDisplayName());

      PSUiDesignWs.deleteDisplayFormatRow(conn, spec.displayId);
      assertFalse(PSUiDesignWs.displayFormatRowExists(conn, spec.displayId, spec.internalName));
      assertFalse(PSUiDesignWs.displayFormatColumnExists(conn, spec.displayId, "sys_title"));
      assertNull(PSUiDesignWs.loadDisplayFormatFromDb(conn, spec.displayId, spec.internalName));
    }
  }

  @Test
  void loadDisplayFormatFromDb_acceptsSeededDisplayIdZero() throws Exception {
    String url = "jdbc:h2:mem:seededDisplayZero" + System.nanoTime();
    try (Connection conn = DriverManager.getConnection(url);
        Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATS ("
              + "DISPLAYID INTEGER NOT NULL PRIMARY KEY,"
              + "INTERNALNAME VARCHAR(255) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "VERSION INTEGER NOT NULL)");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATCOLUMNS ("
              + "DISPLAYID INTEGER NOT NULL,"
              + "SOURCE VARCHAR(50) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "TYPE INTEGER,"
              + "RENDERTYPE VARCHAR(50),"
              + "SORTORDER CHAR(1),"
              + "SEQUENCE INTEGER,"
              + "DESCRIPTION VARCHAR(255),"
              + "WIDTH INTEGER,"
              + "PRIMARY KEY (DISPLAYID, SOURCE))");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATPROPERTIES ("
              + "PROPERTYID INTEGER NOT NULL,"
              + "PROPERTYNAME VARCHAR(50) NOT NULL,"
              + "PROPERTYVALUE VARCHAR(100) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "PRIMARY KEY (PROPERTYID, PROPERTYNAME, PROPERTYVALUE))");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATS (DISPLAYID, INTERNALNAME, DISPLAYNAME, DESCRIPTION, VERSION) "
              + "VALUES (0, 'Default', 'Default', 'Default display format.', 0)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATCOLUMNS (DISPLAYID, SOURCE, DISPLAYNAME, TYPE, RENDERTYPE, SORTORDER, SEQUENCE, DESCRIPTION, WIDTH) "
              + "VALUES (0, 'sys_title', 'Content Title', 0, 'Text', 'A', 0, 'The title of the item.', NULL)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATCOLUMNS (DISPLAYID, SOURCE, DISPLAYNAME, TYPE, RENDERTYPE, SORTORDER, SEQUENCE, DESCRIPTION, WIDTH) "
              + "VALUES (0, 'sys_statename', 'State', 0, 'Text', 'A', 1, NULL, NULL)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATPROPERTIES (PROPERTYID, PROPERTYNAME, PROPERTYVALUE, DESCRIPTION) "
              + "VALUES (0, 'sortColumn', 'sys_title', NULL)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATPROPERTIES (PROPERTYID, PROPERTYNAME, PROPERTYVALUE, DESCRIPTION) "
              + "VALUES (0, 'sys_community', '55', NULL)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATPROPERTIES (PROPERTYID, PROPERTYNAME, PROPERTYVALUE, DESCRIPTION) "
              + "VALUES (0, 'folders', 'yes', NULL)");

      PSDisplayFormat loaded = PSUiDesignWs.loadDisplayFormatFromDb(conn, -1, "Default");

      assertTrue(loaded != null);
      assertEquals(0, loaded.getDisplayId());
      assertEquals("Default", loaded.getName());
      assertEquals(2, loaded.getColumnContainer().size());
      assertEquals("sys_title", loaded.getSortedColumnName());
      assertTrue(loaded.doesPropertyHaveValue(PSDisplayFormat.PROP_COMMUNITY, "55"));
      assertTrue(loaded.isValidForFolder());
    }
  }

  @Test
  void loadDisplayFormatFromDb_skipsBlankSourceAndHonorsSortWidthAndNameMatch() throws Exception {
    String url = "jdbc:h2:mem:seededRefactorFmt" + System.nanoTime();
    try (Connection conn = DriverManager.getConnection(url);
        Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATS ("
              + "DISPLAYID INTEGER NOT NULL PRIMARY KEY,"
              + "INTERNALNAME VARCHAR(255) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "VERSION INTEGER NOT NULL)");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATCOLUMNS ("
              + "DISPLAYID INTEGER NOT NULL,"
              + "SOURCE VARCHAR(50) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "TYPE INTEGER,"
              + "RENDERTYPE VARCHAR(50),"
              + "SORTORDER CHAR(1),"
              + "SEQUENCE INTEGER,"
              + "DESCRIPTION VARCHAR(255),"
              + "WIDTH INTEGER,"
              + "PRIMARY KEY (DISPLAYID, SOURCE))");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATPROPERTIES ("
              + "PROPERTYID INTEGER NOT NULL,"
              + "PROPERTYNAME VARCHAR(50) NOT NULL,"
              + "PROPERTYVALUE VARCHAR(100) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "PRIMARY KEY (PROPERTYID, PROPERTYNAME, PROPERTYVALUE))");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATS (DISPLAYID, INTERNALNAME, DISPLAYNAME, DESCRIPTION, VERSION) "
              + "VALUES (77, 'RefactorFmt', 'Refactor Fmt', NULL, 0)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATCOLUMNS (DISPLAYID, SOURCE, DISPLAYNAME, TYPE, RENDERTYPE, SORTORDER, SEQUENCE, DESCRIPTION, WIDTH) "
              + "VALUES (77, 'sys_title', 'Content Title', 1, 'Text', 'D', 0, 'title desc', 42)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATCOLUMNS (DISPLAYID, SOURCE, DISPLAYNAME, TYPE, RENDERTYPE, SORTORDER, SEQUENCE, DESCRIPTION, WIDTH) "
              + "VALUES (77, '', 'Blank source', 0, 'Text', 'A', 1, NULL, NULL)");
      st.execute(
          "INSERT INTO PSX_DISPLAYFORMATCOLUMNS (DISPLAYID, SOURCE, DISPLAYNAME, TYPE, RENDERTYPE, SORTORDER, SEQUENCE, DESCRIPTION, WIDTH) "
              + "VALUES (77, 'sys_body', '', 0, NULL, NULL, 2, NULL, NULL)");

      PSDisplayFormat loaded = PSUiDesignWs.loadDisplayFormatFromDb(conn, 77, "RefactorFmt");

      assertTrue(loaded != null);
      assertEquals("RefactorFmt", loaded.getName());
      assertEquals(2, loaded.getColumnContainer().size());
      PSDisplayColumn first = (PSDisplayColumn) loaded.getColumnContainer().get(0);
      assertEquals("sys_title", first.getSource());
      assertTrue(first.isCategorized());
      assertTrue(first.isDescendingSort());
      assertFalse(first.isAscendingSort());
      assertEquals(42, first.getWidth());
      PSDisplayColumn second = (PSDisplayColumn) loaded.getColumnContainer().get(1);
      assertEquals("sys_body", second.getSource());
      assertEquals("sys_body", second.getDisplayName());
      assertFalse(second.isCategorized());
      assertTrue(second.isAscendingSort());
      // Case-insensitive internal-name match when found by id (#8585 preserves this check);
      // the name-only SQL equality itself is case-sensitive in H2.
      PSDisplayFormat byName = PSUiDesignWs.loadDisplayFormatFromDb(conn, 77, "refactorfmt");
      assertTrue(byName != null);
      assertEquals("RefactorFmt", byName.getName());
      // Id row found by OR, but requested name does not match the row name.
      assertNull(PSUiDesignWs.loadDisplayFormatFromDb(conn, 77, "OtherName"));
      // No positive id and blank name: nothing to look up.
      assertNull(PSUiDesignWs.loadDisplayFormatFromDb(conn, -1, " "));
      assertThrows(
          IllegalArgumentException.class, () -> PSUiDesignWs.loadDisplayFormatFromDb(null, 77, "x"));
    }
  }

  @Test
  void tryLoadDisplayFormatsFromDb_requiresPersistedUuid() {
    assertNull(PSUiDesignWs.tryLoadDisplayFormatsFromDb(null));
    assertNull(PSUiDesignWs.tryLoadDisplayFormatsFromDb(List.of()));
  }

  @Test
  void mergePreferJdbcDisplayFormats_keepsJdbcHitsWhenXmlMissesOneId() throws Exception {
    com.percussion.services.guidmgr.data.PSGuid jdbcId =
        new com.percussion.services.guidmgr.data.PSGuid(
            com.percussion.services.catalog.PSTypeEnum.DISPLAY_FORMAT, 4172L);
    com.percussion.services.guidmgr.data.PSGuid xmlId =
        new com.percussion.services.guidmgr.data.PSGuid(
            com.percussion.services.catalog.PSTypeEnum.DISPLAY_FORMAT, 4173L);
    PSDisplayFormat jdbcHit = newDisplayFormat(4172, "FromJdbc");
    PSDisplayFormat xmlHit = newDisplayFormat(4173, "FromXml");
    PSDisplayFormat staleXml = newDisplayFormat(99, "StaleXml");
    List<PSDisplayFormat> merged =
        PSUiDesignWs.mergePreferJdbcDisplayFormats(
            List.of(jdbcId, xmlId),
            Arrays.asList(jdbcHit, null),
            List.of(staleXml, xmlHit));
    assertSame(jdbcHit, merged.get(0));
    assertSame(xmlHit, merged.get(1));
    assertTrue(PSUiDesignWs.allDisplayFormatsLoaded(List.of(jdbcId, xmlId), List.of(jdbcHit, xmlHit)));
    assertFalse(
        PSUiDesignWs.allDisplayFormatsLoaded(
            List.of(jdbcId, xmlId), Arrays.asList(jdbcHit, null)));
  }

  @Test
  void ensureDisplayFormatRowDeleted_skipsUnpersistedId() {
    assertDoesNotThrow(() -> PSUiDesignWs.ensureDisplayFormatRowDeleted(0));
    assertDoesNotThrow(() -> PSUiDesignWs.ensureDisplayFormatRowDeleted(-1));
  }

  @Test
  void tryLoadDisplayFormatsFromDb_matchesInsertedRow() throws Exception {
    String url = "jdbc:h2:mem:issue4172displayformats" + System.nanoTime();
    try (Connection conn = DriverManager.getConnection(url);
        Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATS ("
              + "DISPLAYID INTEGER NOT NULL PRIMARY KEY,"
              + "INTERNALNAME VARCHAR(255) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "VERSION INTEGER NOT NULL)");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATCOLUMNS ("
              + "DISPLAYID INTEGER NOT NULL,"
              + "SOURCE VARCHAR(50) NOT NULL,"
              + "DISPLAYNAME VARCHAR(255) NOT NULL,"
              + "TYPE INTEGER,"
              + "RENDERTYPE VARCHAR(50),"
              + "SORTORDER CHAR(1),"
              + "SEQUENCE INTEGER,"
              + "DESCRIPTION VARCHAR(255),"
              + "WIDTH INTEGER,"
              + "PRIMARY KEY (DISPLAYID, SOURCE))");
      st.execute(
          "CREATE TABLE PSX_DISPLAYFORMATPROPERTIES ("
              + "PROPERTYID INTEGER NOT NULL,"
              + "PROPERTYNAME VARCHAR(50) NOT NULL,"
              + "PROPERTYVALUE VARCHAR(100) NOT NULL,"
              + "DESCRIPTION VARCHAR(255),"
              + "PRIMARY KEY (PROPERTYID, PROPERTYNAME, PROPERTYVALUE))");
      PSDisplayFormat source = newDisplayFormat(4172, "QaH2Del");
      source.setDisplayName("QA H2 delete");
      PSUiDesignWs.DisplayFormatRowSpec spec =
          PSUiDesignWs.displayFormatRowSpec(PSUiDesignWs.prepareDisplayFormatForSave(source));
      PSUiDesignWs.insertDisplayFormatRow(conn, spec);
      PSUiDesignWs.ensureDisplayFormatColumns(conn, spec);
      PSUiDesignWs.ensureDisplayFormatProperties(conn, spec);

      com.percussion.services.guidmgr.data.PSGuid guid =
          new com.percussion.services.guidmgr.data.PSGuid(
              com.percussion.services.catalog.PSTypeEnum.DISPLAY_FORMAT, 4172L);
      // Without PSConnectionHelper the production tryLoad uses the CMS datasource;
      // assert the JDBC delete+select contract used after a resolved DISPLAYID.
      PSDisplayFormat loaded = PSUiDesignWs.loadDisplayFormatFromDb(conn, 4172, "QaH2Del");
      assertEquals("QaH2Del", loaded.getName());
      assertEquals(4172, loaded.getDisplayId());
      assertEquals(4172, guid.getUUID());
      PSUiDesignWs.deleteDisplayFormatRow(conn, 4172);
      assertFalse(PSUiDesignWs.displayFormatRowExists(conn, 4172, "QaH2Del"));
    }
  }

  private static PSDisplayFormat newDisplayFormat(int displayId, String name) throws Exception {
    PSDisplayFormat source = new PSDisplayFormat();
    source.setInternalName(name);
    source.setDisplayName(name);
    PSKey key = PSDisplayFormat.createKey(new String[] {String.valueOf(displayId)});
    key.setPersisted(false);
    source.setLocator(key);
    return source;
  }
}
