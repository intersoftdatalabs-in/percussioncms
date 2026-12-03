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
package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector;
import com.percussion.pagemanagement.dao.impl.PSWidgetDao;
import com.percussion.rest.migration.LegacyDefinitionXmlStatus;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Unit tests for {@link LegacyDefinitionXmlMigrationAdaptor} (parent #2626, operator status REST
 * slice). Domain I/O stays in {@link PSWidgetDao} (mocked here); mapping is verified here.
 */
class LegacyDefinitionXmlMigrationAdaptorTest {

  @TempDir Path tempDir;

  private static PSLegacyDefinitionXmlDetector.Report reportOf(
      Path root, int legacy, int malformed) {
    List<PSLegacyDefinitionXmlDetector.Finding> legacyFindings = new ArrayList<>();
    for (int i = 0; i < legacy; i++) {
      legacyFindings.add(new PSLegacyDefinitionXmlDetector.Finding(
          PSLegacyDefinitionXmlDetector.Kind.WIDGET,
          root.resolve("legacy-" + i + ".xml"), false));
    }
    List<PSLegacyDefinitionXmlDetector.Finding> malformedFindings = new ArrayList<>();
    for (int i = 0; i < malformed; i++) {
      malformedFindings.add(new PSLegacyDefinitionXmlDetector.Finding(
          PSLegacyDefinitionXmlDetector.Kind.UNKNOWN,
          root.resolve("broken-" + i + ".xml"), true));
    }
    return new PSLegacyDefinitionXmlDetector.Report(
        List.copyOf(legacyFindings), List.copyOf(malformedFindings), 3);
  }

  private static LegacyDefinitionXmlMigrationAdaptor adaptorFor(
      PSWidgetDao dao, List<String> roles) {
    return new LegacyDefinitionXmlMigrationAdaptor(dao, () -> roles);
  }

  @Test
  void nonAdminIsRejectedBeforeTouchingDao() {
    PSWidgetDao dao = mock(PSWidgetDao.class);

    assertThrows(
        SecurityException.class,
        () -> adaptorFor(dao, List.of("Editor")).getStatus(false));
    verify(dao, never()).getLastLegacyDetection();
    verify(dao, never()).tryRescanLegacyDefinitionXml();
  }

  @Test
  void reusesLastPollDetectionWhenPresent() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    PSLegacyDefinitionXmlDetector.Report report = reportOf(tempDir, 2, 1);
    when(dao.getLastLegacyDetection()).thenReturn(report);

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(false);

    verify(dao, never()).tryRescanLegacyDefinitionXml();
    assertTrue(status.isDetectionRan());
    assertEquals("LAST_POLL", status.getDetectionSource());
    assertFalse(status.isStale());
    assertFalse(status.isClean());
    assertEquals(2, status.getLegacyFileCount());
    assertEquals(1, status.getMalformedFileCount());
    assertEquals(2, status.getWidgetCount());
    assertEquals(0, status.getPageCount());
    assertEquals(0, status.getGadgetCount());
    assertEquals(3, status.getOtherXmlCount());
    assertEquals(
        List.of(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID), status.getGuidanceDocIds());
    assertEquals(3, status.getFindings().size());
    assertFalse(status.isFindingsTruncated());
    assertEquals("WIDGET", status.getFindings().get(0).getKind());
    assertFalse(status.getFindings().get(0).isMalformed());
    assertTrue(status.getFindings().get(2).isMalformed());
  }

  @Test
  void fallsBackToOneScanWhenNoPollDetectionRan() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    when(dao.getLastLegacyDetection()).thenReturn(null);
    when(dao.tryRescanLegacyDefinitionXml()).thenReturn(
        new PSWidgetDao.RescanOutcome(reportOf(tempDir, 0, 0), true));

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(false);

    verify(dao).tryRescanLegacyDefinitionXml();
    assertTrue(status.isDetectionRan());
    assertEquals("ON_DEMAND", status.getDetectionSource());
    assertFalse(status.isStale());
    assertTrue(status.isClean());
  }

  @Test
  void forcedRescanIgnoresLastPollDetection() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    PSLegacyDefinitionXmlDetector.Report fresh = reportOf(tempDir, 1, 0);
    when(dao.tryRescanLegacyDefinitionXml()).thenReturn(
        new PSWidgetDao.RescanOutcome(fresh, true));

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(true);

    verify(dao, never()).getLastLegacyDetection();
    assertEquals("ON_DEMAND", status.getDetectionSource());
    assertFalse(status.isStale());
    assertEquals(1, status.getLegacyFileCount());
  }

  @Test
  void forcedRescanFailureServesStaleCachedReport() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    PSLegacyDefinitionXmlDetector.Report cached = reportOf(tempDir, 1, 0);
    when(dao.tryRescanLegacyDefinitionXml()).thenReturn(
        new PSWidgetDao.RescanOutcome(cached, false));

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(true);

    verify(dao, never()).getLastLegacyDetection();
    assertTrue(status.isDetectionRan());
    assertEquals("ON_DEMAND", status.getDetectionSource());
    assertTrue(status.isStale());
    assertEquals(1, status.getLegacyFileCount());
    assertTrue(status.getSummary().contains("last-known"));
  }

  @Test
  void fallbackScanFailureWithCachedReportIsStale() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    when(dao.getLastLegacyDetection()).thenReturn(null);
    when(dao.tryRescanLegacyDefinitionXml()).thenReturn(
        new PSWidgetDao.RescanOutcome(reportOf(tempDir, 2, 0), false));

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(false);

    assertTrue(status.isDetectionRan());
    assertEquals("ON_DEMAND", status.getDetectionSource());
    assertTrue(status.isStale());
    assertEquals(2, status.getLegacyFileCount());
  }

  @Test
  void noScanPossibleYieldsUnavailableStatus() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    when(dao.getLastLegacyDetection()).thenReturn(null);
    when(dao.tryRescanLegacyDefinitionXml()).thenReturn(
        new PSWidgetDao.RescanOutcome(null, false));

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(false);

    assertFalse(status.isDetectionRan());
    assertEquals("UNAVAILABLE", status.getDetectionSource());
    assertFalse(status.isStale());
    assertFalse(status.isFindingsTruncated());
    assertTrue(status.getFindings().isEmpty());
  }

  @Test
  void largeFindingListIsCappedAndFlagged() {
    PSWidgetDao dao = mock(PSWidgetDao.class);
    when(dao.getLastLegacyDetection()).thenReturn(reportOf(tempDir, 30, 0));

    LegacyDefinitionXmlStatus status = adaptorFor(dao, List.of("Admin")).getStatus(false);

    assertEquals(30, status.getLegacyFileCount());
    assertEquals(LegacyDefinitionXmlMigrationAdaptor.MAX_LISTED_FINDINGS,
        status.getFindings().size());
    assertTrue(status.isFindingsTruncated());
  }
}
