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
package com.percussion.rxfix.dbfixes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rxfix.PSFixResult;
import com.percussion.rxfix.PSRxFix;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral preview no-write coverage for #8234: {@link PSFixFormUrl} and {@link
 * PSFixWidgetVisibility} must report {@code PREVIEW} rows without issuing UPDATE statements,
 * including through the {@link PSRxFix} preview runner used by {@code perc-doctor} and the Admin
 * Doctor preview endpoint.
 */
@Tag("UnitTest")
class PSRxFixPreviewNoWriteTest {

  private static final String ORIGINAL_FORM =
      "<form action=\"/perc-form-processor/form/\" method=\"post\"></form>";
  private static final String UPGRADED_FORM_MARKER = "/perc-form-processor/forms/form/";

  private String jdbcUrl;
  private List<String> writes;
  private RxFixPreviewTestSupport.ConnectionOverride connectionOverride;

  @BeforeEach
  void setUp() throws Exception {
    jdbcUrl = "jdbc:h2:mem:rxfix_preview_" + System.nanoTime() + ";DB_CLOSE_DELAY=-1";
    writes = new ArrayList<>();
    try (Connection c = DriverManager.getConnection(jdbcUrl, "sa", "");
        Statement s = c.createStatement()) {
      s.execute(
          "CREATE TABLE CT_PERCFORMASSET (CONTENTID INT, REVISIONID INT, NAME VARCHAR(255),"
              + " RENDEREDFORM CLOB)");
      try (PreparedStatement insert =
          c.prepareStatement(
              "INSERT INTO CT_PERCFORMASSET (CONTENTID, REVISIONID, NAME, RENDEREDFORM)"
                  + " VALUES (?, ?, ?, ?)")) {
        insert.setInt(1, 101);
        insert.setInt(2, 1);
        insert.setString(3, "contact-form");
        insert.setString(4, ORIGINAL_FORM);
        insert.executeUpdate();
      }
      s.execute(
          "CREATE TABLE PSX_WIDGETBUILDERDEFINITION (PREFIX VARCHAR(64), LABEL VARCHAR(128))");
      s.execute(
          "INSERT INTO PSX_WIDGETBUILDERDEFINITION (PREFIX, LABEL) VALUES ('sys_',"
              + " 'CustomWidget'), ('sys_', 'AlreadyHidden')");
      s.execute("CREATE TABLE CONTENTTYPES (CONTENTTYPENAME VARCHAR(128), HIDEFROMMENU INT)");
      s.execute(
          "INSERT INTO CONTENTTYPES (CONTENTTYPENAME, HIDEFROMMENU) VALUES"
              + " ('sys_customwidget', 0), ('sys_alreadyhidden', 1)");
    }
    connectionOverride =
        RxFixPreviewTestSupport.installConnectionHelper(
            new RxFixPreviewTestSupport.H2DatasourceManager(jdbcUrl, writes));
  }

  @AfterEach
  void tearDown() throws Exception {
    if (connectionOverride != null) {
      connectionOverride.close();
    }
  }

  @Test
  void formUrlPreviewReportsCandidatesWithoutUpdatingRows() throws Exception {
    String before = renderedForm(101);

    PSFixFormUrl fix = new PSFixFormUrl();
    fix.fix(true);

    assertEquals(before, renderedForm(101));
    assertFalse(fix.removeStartupOnSuccess());
    List<PSFixResult> results = fix.getResults();
    assertTrue(
        results.stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.PREVIEW),
        "preview must report PREVIEW rows");
    assertFalse(
        results.stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.SUCCESS),
        "preview must not report SUCCESS");
    assertTrue(writes.isEmpty(), () -> "preview executed write SQL: " + writes);
  }

  @Test
  void formUrlApplyUpdatesRowAndReportsSuccess() throws Exception {
    PSFixFormUrl fix = new PSFixFormUrl();
    fix.fix(false);

    String after = renderedForm(101);
    assertTrue(after.contains(UPGRADED_FORM_MARKER), after);
    assertFalse(after.contains("\"/perc-form-processor/form/\""), after);
    assertTrue(
        fix.getResults().stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.SUCCESS));
    assertTrue(fix.removeStartupOnSuccess());
    assertTrue(
        writes.stream().anyMatch(sql -> sql.toUpperCase(Locale.ROOT).startsWith("UPDATE")),
        () -> "apply must execute UPDATE: " + writes);
  }

  @Test
  void widgetVisibilityPreviewReportsCandidatesWithoutUpdatingRows() throws Exception {
    assertEquals(0, hideFromMenu("sys_customwidget"));

    PSFixWidgetVisibility fix = new PSFixWidgetVisibility();
    fix.fix(true);

    assertEquals(0, hideFromMenu("sys_customwidget"));
    assertEquals(1, hideFromMenu("sys_alreadyhidden"));
    assertFalse(fix.removeStartupOnSuccess());
    List<PSFixResult> results = fix.getResults();
    assertTrue(
        results.stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.PREVIEW),
        "preview must report PREVIEW rows");
    assertTrue(
        results.stream()
            .anyMatch(
                r ->
                    r.getStatus() == PSFixResult.Status.PREVIEW
                        && "sys_customwidget".equals(r.getId())),
        "preview row should identify the custom widget content type");
    assertFalse(
        results.stream()
            .anyMatch(
                r ->
                    r.getStatus() == PSFixResult.Status.PREVIEW
                        && "sys_alreadyhidden".equals(r.getId())),
        "already-hidden widgets must not be reported as would-update candidates");
    assertFalse(
        results.stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.SUCCESS),
        "preview must not report SUCCESS");
    assertTrue(writes.isEmpty(), () -> "preview executed write SQL: " + writes);
  }

  @Test
  void widgetVisibilityApplyUpdatesRowAndReportsSuccess() throws Exception {
    PSFixWidgetVisibility fix = new PSFixWidgetVisibility();
    fix.fix(false);

    assertEquals(1, hideFromMenu("sys_customwidget"));
    assertEquals(1, hideFromMenu("sys_alreadyhidden"));
    assertTrue(
        fix.getResults().stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.SUCCESS));
    assertTrue(fix.removeStartupOnSuccess());
    assertTrue(
        writes.stream().anyMatch(sql -> sql.toUpperCase(Locale.ROOT).startsWith("UPDATE")),
        () -> "apply must execute UPDATE: " + writes);
  }

  @Test
  void rxFixFrameworkPreviewRunsBothModulesWithoutWriting() throws Exception {
    PSRxFix fixer = new PSRxFix();
    for (PSRxFix.Entry entry : fixer.getEntries()) {
      boolean selected =
          entry.getFix().equals(PSFixFormUrl.class)
              || entry.getFix().equals(PSFixWidgetVisibility.class);
      entry.setDofix(selected);
    }
    assertEquals(2, fixer.getRunentries().size());

    String before = renderedForm(101);
    fixer.doFix(true);

    assertEquals(before, renderedForm(101));
    assertEquals(0, hideFromMenu("sys_customwidget"));
    assertTrue(writes.isEmpty(), () -> "framework preview executed write SQL: " + writes);
    for (PSRxFix.Entry entry : fixer.getRunentries()) {
      assertNotNull(entry.getResults(), "entry results must be populated for " + entry.getFixname());
      assertTrue(
          entry.getResults().stream().anyMatch(r -> r.getStatus() == PSFixResult.Status.PREVIEW),
          "entry must report PREVIEW rows for " + entry.getFixname());
    }
  }

  @Test
  void navigationFixRefusesToRunInPreview() throws Exception {
    PSFixNavigation fix = new PSFixNavigation();
    assertThrows(UnsupportedOperationException.class, () -> fix.fix(true));
    assertTrue(writes.isEmpty(), () -> "navigation preview executed write SQL: " + writes);
  }

  private String renderedForm(int contentId) throws SQLException {
    try (Connection c = DriverManager.getConnection(jdbcUrl, "sa", "");
        PreparedStatement ps =
            c.prepareStatement("SELECT RENDEREDFORM FROM CT_PERCFORMASSET WHERE CONTENTID = ?")) {
      ps.setInt(1, contentId);
      try (ResultSet rs = ps.executeQuery()) {
        assertTrue(rs.next(), "form row missing");
        return rs.getString(1);
      }
    }
  }

  private int hideFromMenu(String contentTypeName) throws SQLException {
    try (Connection c = DriverManager.getConnection(jdbcUrl, "sa", "");
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT HIDEFROMMENU FROM CONTENTTYPES WHERE CONTENTTYPENAME = ?")) {
      ps.setString(1, contentTypeName);
      try (ResultSet rs = ps.executeQuery()) {
        assertTrue(rs.next(), "content type missing");
        return rs.getInt(1);
      }
    }
  }
}
