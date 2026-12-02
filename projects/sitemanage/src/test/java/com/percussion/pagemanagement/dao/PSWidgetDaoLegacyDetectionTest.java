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

package com.percussion.pagemanagement.dao;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector;
import com.percussion.pagemanagement.dao.impl.PSWidgetDao;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Startup / poll fail-open legacy definition-XML detection on {@link PSWidgetDao} (parent #2626,
 * slice #7557).
 *
 * <p>Detection runs when a poll leaves loaded ids unclassified, names the legacy files still on
 * disk, and never breaks the poll — startup continues with guidance logged.
 */
class PSWidgetDaoLegacyDetectionTest {

  private static final String MINIMAL_WIDGET_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Customer Widget"
          contenttype_name="CustomerCT"
          description="Legacy customer widget"
          author="Customer" />
      </Widget>
      """;

  private static final String MALFORMED_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Unclosed
      """;

  @TempDir Path tempDir;

  private PSWidgetDao dao;
  private Path installRoot;
  private Path widgetsDir;

  @BeforeEach
  void setUp() throws Exception {
    installRoot = tempDir.resolve("install");
    widgetsDir = installRoot.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgetsDir);
    dao = new PSWidgetDao();
    dao.setRepositoryDirectory(widgetsDir.toString());
    dao.setModernPackageRoots(List.of());
    dao.setRxDeployDir(installRoot.toString());
  }

  @Test
  void poll_legacyXmlPresent_detectionNamesFileAndPollStillLoads() throws Exception {
    String id = "customerLegacyWidget";
    Files.writeString(
        widgetsDir.resolve(id + ".xml"), MINIMAL_WIDGET_XML, StandardCharsets.UTF_8);

    // Fail-open: poll succeeds even though the id has no modern package.
    dao.poll();

    assertNotNull(dao.find(id));
    assertFalse(dao.getSelectionKindsById().containsKey(id));

    PSLegacyDefinitionXmlDetector.Report report = dao.getLastLegacyDetection();
    assertNotNull(report, "detection must run when a poll leaves ids unclassified");
    assertFalse(report.isClean());
    assertEquals(1, report.legacyFileCount());
    assertEquals(
        PSLegacyDefinitionXmlDetector.Kind.WIDGET, report.legacy().get(0).kind());
    assertTrue(
        report.legacy().get(0).xmlPath().toString().contains(id + ".xml"));
    assertTrue(
        report.formatGuidance().contains(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID));
  }

  @Test
  void poll_malformedSibling_recordedWithoutBreakingPoll() throws Exception {
    String id = "customerLegacyWidget";
    Files.writeString(
        widgetsDir.resolve(id + ".xml"), MINIMAL_WIDGET_XML, StandardCharsets.UTF_8);
    Files.writeString(widgetsDir.resolve("broken.xml"), MALFORMED_XML, StandardCharsets.UTF_8);

    dao.poll();

    assertNotNull(dao.find(id));
    PSLegacyDefinitionXmlDetector.Report report = dao.getLastLegacyDetection();
    assertNotNull(report);
    assertEquals(1, report.legacyFileCount());
    assertEquals(1, report.malformed().size());
    assertTrue(report.malformed().get(0).malformed());
  }

  @Test
  void poll_allIdsModern_noDetectionRun() throws Exception {
    String id = "modernWidget";
    Files.writeString(
        widgetsDir.resolve(id + ".xml"), MINIMAL_WIDGET_XML, StandardCharsets.UTF_8);
    Path modernRoot = tempDir.resolve("modern").resolve(id);
    Path widgetDir = modernRoot.resolve("widgets").resolve(id);
    Files.createDirectories(widgetDir);
    Files.writeString(
        // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7557,
        // same as #7387/#7388/#7421/#7452) — "component-package.json" is a single file-name
        // segment passed to Path.resolve, not a separator-joined path; no "/" or "\" literal.
        widgetDir.resolve("component-package.json"),
        "{\"schemaVersion\":\"1.0\",\"id\":\"" + id + "\"}",
        StandardCharsets.UTF_8);
    dao.setModernPackageRoots(List.of(modernRoot));

    dao.poll();

    assertNull(
        dao.getLastLegacyDetection(),
        "no unclassified ids means no detection run is needed");
  }
}
