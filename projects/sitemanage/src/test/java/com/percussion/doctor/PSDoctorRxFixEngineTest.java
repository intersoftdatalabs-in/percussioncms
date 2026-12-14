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
package com.percussion.doctor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import com.percussion.rxfix.IPSFix;
import com.percussion.rxfix.PSFixResult;
import com.percussion.rxfix.PSRxFix;
import com.percussion.tablefactory.PSJdbcDbmsDef;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.ServiceLoader;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Selection, config normalization and service wiring for the doctor RxFix engine (#8197). */
@Tag("UnitTest")
class PSDoctorRxFixEngineTest {

  @TempDir Path tempDir;

  /** Minimal IPSFix modules for exercising selection/mapping without a database. */
  public static class FakeFixA implements IPSFix {
    @Override
    public void fix(boolean preview) {}

    @Override
    public List<PSFixResult> getResults() {
      return List.of();
    }

    @Override
    public String getOperation() {
      return "Fix A";
    }

    @Override
    public boolean removeStartupOnSuccess() {
      return false;
    }
  }

  public static class FakeFixB implements IPSFix {
    @Override
    public void fix(boolean preview) {}

    @Override
    public List<PSFixResult> getResults() {
      return List.of();
    }

    @Override
    public String getOperation() {
      return "Fix B";
    }

    @Override
    public boolean removeStartupOnSuccess() {
      return false;
    }
  }

  @Test
  void serviceLoaderFindsServerEngine() {
    boolean found = false;
    for (DoctorRxFixEngine engine : ServiceLoader.load(DoctorRxFixEngine.class)) {
      if (engine instanceof PSDoctorRxFixEngine) {
        found = true;
        break;
      }
    }
    assertTrue(found, "META-INF/services provider must register PSDoctorRxFixEngine");
  }

  @Test
  void normalizeRequestedTrimsDedupesAndRejectsEmpty() {
    Set<String> requested =
        PSDoctorRxFixEngine.normalizeRequested(List.of(" Fix A ", "Fix A", "  ", "Fix B"));
    assertEquals(Set.of("Fix A", "Fix B"), requested);
    assertThrows(
        IllegalArgumentException.class,
        () -> PSDoctorRxFixEngine.normalizeRequested(List.of(" ")));
    assertThrows(
        IllegalArgumentException.class, () -> PSDoctorRxFixEngine.normalizeRequested(null));
  }

  @Test
  void applySelectionMarksRequestedEntriesAndRejectsUnknown() {
    List<PSRxFix.Entry> entries =
        new ArrayList<>(
            List.of(new PSRxFix.Entry(FakeFixA.class), new PSRxFix.Entry(FakeFixB.class)));

    PSDoctorRxFixEngine.applySelection(entries, Set.of("Fix A"));
    assertTrue(entries.get(0).isDofix());
    assertFalse(entries.get(1).isDofix());

    assertThrows(
        IllegalArgumentException.class,
        () -> PSDoctorRxFixEngine.applySelection(entries, Set.of("Unknown Fix")));
  }

  @Test
  void mapsEntriesAndResults() {
    List<PSRxFix.Entry> entries =
        List.of(new PSRxFix.Entry(FakeFixA.class), new PSRxFix.Entry(FakeFixB.class));
    assertEquals(
        List.of("Fix A", "Fix B"),
        PSDoctorRxFixEngine.toSummaries(entries).stream()
            .map(DoctorRxFixSummary::getFixName)
            .toList());
    assertEquals(List.of(), PSDoctorRxFixEngine.toSummaries(null));

    List<DoctorRxFixReport> reports = PSDoctorRxFixEngine.toReports(entries);
    assertEquals(2, reports.size());
    assertEquals("Fix A", reports.get(0).getFixName());
    assertEquals(List.of(), PSDoctorRxFixEngine.toReports(null));

    var mapped =
        PSDoctorRxFixEngine.toResults(
            List.of(
                new PSFixResult(PSFixResult.Status.PREVIEW, "id1", "Fix A", "would fix"),
                new PSFixResult(PSFixResult.Status.SUCCESS, null, "Fix B", "fixed")));
    assertEquals(2, mapped.size());
    assertEquals("PREVIEW", mapped.get(0).getStatus());
    assertEquals("id1", mapped.get(0).getItemId());
    assertEquals("would fix", mapped.get(0).getMessage());
    assertEquals("SUCCESS", mapped.get(1).getStatus());
    assertEquals(List.of(), PSDoctorRxFixEngine.toResults(null));
  }

  @Test
  void normalizeRelativeH2ServerResolvesAgainstJettyBase() {
    Properties props = new Properties();
    props.setProperty(
        "DB_SERVER", "file:../../Repository/CMDB;DB_CLOSE_ON_EXIT=FALSE;NON_KEYWORDS=VALUE,DAY");

    Properties normalized = PSDoctorRxFixEngine.normalizeRelativeH2Server(props, tempDir);
    Path expected =
        tempDir
            .resolve("jetty")
            .resolve("base")
            .resolve("../../Repository/CMDB")
            .normalize()
            .toAbsolutePath();
    assertEquals(
        "file:"
            + expected.toString().replace('\\', '/')
            + ";DB_CLOSE_ON_EXIT=FALSE;NON_KEYWORDS=VALUE,DAY",
        normalized.getProperty("DB_SERVER"));
  }

  @Test
  void normalizeRelativeH2ServerLeavesAbsoluteAndNonFileUntouched() {
    Path abs = tempDir.resolve("external").resolve("CMDB").toAbsolutePath().normalize();
    String absServer =
        "file:" + abs.toString().replace('\\', '/') + ";DB_CLOSE_ON_EXIT=FALSE";
    Properties absolute = new Properties();
    absolute.setProperty("DB_SERVER", absServer);
    PSDoctorRxFixEngine.normalizeRelativeH2Server(absolute, tempDir);
    assertEquals(absServer, absolute.getProperty("DB_SERVER"));

    Properties tcp = new Properties();
    tcp.setProperty("DB_SERVER", "tcp://localhost:9092");
    PSDoctorRxFixEngine.normalizeRelativeH2Server(tcp, tempDir);
    assertEquals("tcp://localhost:9092", tcp.getProperty("DB_SERVER"));
  }

  /** Test module that records the preview flag and returns a report row. */
  public static class PreviewFix implements IPSFix {
    static boolean lastPreview;

    @Override
    public void fix(boolean preview) {
      lastPreview = preview;
    }

    @Override
    public List<PSFixResult> getResults() {
      return List.of(
          new PSFixResult(
              PSFixResult.Status.PREVIEW, "row-1", getOperation(), "would fix"));
    }

    @Override
    public String getOperation() {
      return "Preview Fix";
    }

    @Override
    public boolean removeStartupOnSuccess() {
      return false;
    }
  }

  /** Test module that throws an oversized error message during fix(). */
  public static class ThrowingFix implements IPSFix {
    @Override
    public void fix(boolean preview) {
      throw new RuntimeException("x".repeat(700));
    }

    @Override
    public List<PSFixResult> getResults() {
      return List.of();
    }

    @Override
    public String getOperation() {
      return "Throwing Fix";
    }

    @Override
    public boolean removeStartupOnSuccess() {
      return false;
    }
  }

  @Test
  void runStandaloneMapsReportsAndContainsThrowableFailures() {
    List<PSRxFix.Entry> entries =
        List.of(
            new PSRxFix.Entry(PreviewFix.class),
            new PSRxFix.Entry(ThrowingFix.class),
            new PSRxFix.Entry(FakeFixB.class));
    List<DoctorRxFixReport> reports =
        PSDoctorRxFixEngine.runStandalone(entries, true);

    assertTrue(PreviewFix.lastPreview);
    assertEquals(3, reports.size());
    assertEquals("Preview Fix", reports.get(0).getFixName());
    assertEquals("PREVIEW", reports.get(0).getResults().get(0).getStatus());
    assertEquals("row-1", reports.get(0).getResults().get(0).getItemId());
    assertEquals("Throwing Fix", reports.get(1).getFixName());
    assertEquals("FAILURE", reports.get(1).getResults().get(0).getStatus());
    String failureMessage = reports.get(1).getResults().get(0).getMessage();
    assertTrue(failureMessage.startsWith("Module failed: RuntimeException: "));
    assertTrue(failureMessage.length() < 600, "failure detail should be truncated");
    assertEquals("Fix B", reports.get(2).getFixName());

    PSDoctorRxFixEngine.runStandalone(List.of(new PSRxFix.Entry(PreviewFix.class)), false);
    assertFalse(PreviewFix.lastPreview, "apply mode must pass preview=false");
  }

  @Test
  void buildJdbcUrlUsesRepositoryDbmsDef() throws Exception {
    Properties props = new Properties();
    props.setProperty("DB_DRIVER_NAME", "h2");
    props.setProperty("DB_DRIVER_CLASS_NAME", "org.h2.Driver");
    props.setProperty("DB_SERVER", "file:/opt/Percussion/Repository/CMDB;DB_CLOSE_ON_EXIT=FALSE");
    props.setProperty("DB_SCHEMA", "PUBLIC");
    props.setProperty("UID", "sa");
    props.setProperty("PWD", "");
    props.setProperty("PWD_ENCRYPTED", "N");

    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    String url = PSDoctorRxFixEngine.buildJdbcUrl(dbmsDef);
    assertTrue(url.startsWith("jdbc:h2:file:/opt/Percussion/Repository/CMDB;"), url);
    assertTrue(url.contains("DB_CLOSE_ON_EXIT=FALSE"), url);
    assertTrue(url.contains("NON_KEYWORDS="), url);
    assertTrue(url.contains("DAY"), url);
  }

  @Test
  void standaloneDatasourceManagerReportsRepositoryDetail() {
    var manager =
        new PSDoctorRxFixEngine.StandaloneDatasourceManager(
            "h2",
            "jdbc:h2:file:/opt/Percussion/Repository/CMDB",
            "sa",
            "",
            "",
            "PUBLIC");
    assertEquals("rxdefault", manager.getRepositoryDatasource());
    assertEquals(List.of("rxdefault"), manager.getDatasources());
    var detail = manager.getConnectionDetail(null);
    assertEquals("rxdefault", detail.getDatasourceName());
    assertEquals("PUBLIC", detail.getOrigin());
    assertEquals("jdbc:h2:file:/opt/Percussion/Repository/CMDB", detail.getJdbcUrl());
  }

  @Test
  void prepareWithMissingRepositoryConfigFailsClearly() {
    PSDoctorRxFixEngine engine = new PSDoctorRxFixEngine();
    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> engine.prepare(tempDir));
    assertTrue(ex.getMessage().contains("rxrepository.properties"));
  }

  @Test
  void engineImplementsContract() {
    assertInstanceOf(DoctorRxFixEngine.class, new PSDoctorRxFixEngine());
  }
}
