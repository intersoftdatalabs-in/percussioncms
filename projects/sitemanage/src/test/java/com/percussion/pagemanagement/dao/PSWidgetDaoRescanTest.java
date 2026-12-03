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
 * On-demand fail-open re-scan on {@link PSWidgetDao#rescanLegacyDefinitionXml()} (parent #2626,
 * operator status REST slice). Backs the {@code ?rescan=true} status read without changing any
 * poll-time behavior.
 */
class PSWidgetDaoRescanTest {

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
  void rescan_namesLegacyFileAndRefreshesLastDetection() throws Exception {
    Files.writeString(
        widgetsDir.resolve("customerLegacyWidget.xml"), MINIMAL_WIDGET_XML,
        StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlDetector.Report report = dao.rescanLegacyDefinitionXml();

    assertNotNull(report);
    assertFalse(report.isClean());
    assertEquals(1, report.legacyFileCount());
    assertEquals(
        PSLegacyDefinitionXmlDetector.Kind.WIDGET, report.legacy().get(0).kind());
    assertEquals(report, dao.getLastLegacyDetection());
  }

  @Test
  void rescan_cleanTree_reportsClean() {
    PSLegacyDefinitionXmlDetector.Report report = dao.rescanLegacyDefinitionXml();

    assertNotNull(report);
    assertTrue(report.isClean());
    assertEquals(report, dao.getLastLegacyDetection());
  }

  @Test
  void rescan_withoutInstallRoot_returnsLastWithoutThrowing() {
    PSWidgetDao rootless = new PSWidgetDao();
    rootless.setModernPackageRoots(List.of());

    assertNull(rootless.rescanLegacyDefinitionXml());
    assertNull(rootless.getLastLegacyDetection());
  }

  @Test
  void tryRescan_reportsFreshOnSuccess() throws Exception {
    Files.writeString(
        widgetsDir.resolve("customerLegacyWidget.xml"), MINIMAL_WIDGET_XML,
        StandardCharsets.UTF_8);

    PSWidgetDao.RescanOutcome outcome = dao.tryRescanLegacyDefinitionXml();

    assertTrue(outcome.fresh());
    assertNotNull(outcome.report());
    assertFalse(outcome.report().isClean());
    assertEquals(1, outcome.report().legacyFileCount());
    assertEquals(outcome.report(), dao.getLastLegacyDetection());
  }

  @Test
  void tryRescan_withoutInstallRoot_reportsNotFreshWithoutThrowing() {
    PSWidgetDao rootless = new PSWidgetDao();
    rootless.setModernPackageRoots(List.of());

    PSWidgetDao.RescanOutcome outcome = rootless.tryRescanLegacyDefinitionXml();

    assertFalse(outcome.fresh());
    assertNull(outcome.report());
    assertNull(rootless.getLastLegacyDetection());
  }
}
