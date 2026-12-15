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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import com.percussion.rest.admintools.DoctorCommandReport;
import com.percussion.rest.admintools.DoctorCommandRequest;
import com.percussion.rest.admintools.DoctorFixReport;
import com.percussion.rest.admintools.UnknownDoctorCommandException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Admin gating + unified diagnostics/cleanup/repository-fix wiring for DoctorAdaptor (#8197). */
@Tag("UnitTest")
class DoctorAdaptorTest {

  @TempDir Path tempDir;

  private Path installRoot;
  private AtomicBoolean admin;
  private FakeEngine engine;
  private DoctorAdaptor adaptor;

  private static final class FakeEngine implements DoctorRxFixEngine {
    List<String> lastFixes;
    boolean lastPreview;
    List<DoctorRxFixReport> reports = List.of();
    List<DoctorRxFixSummary> summaries =
        List.of(new DoctorRxFixSummary("Fix A"), new DoctorRxFixSummary("Fix B"));

    @Override
    public List<DoctorRxFixSummary> listFixes() {
      return summaries;
    }

    @Override
    public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
      lastFixes = new ArrayList<>(fixes);
      lastPreview = preview;
      return reports;
    }
  }

  @BeforeEach
  void setUp() throws Exception {
    installRoot = Files.createDirectories(tempDir.resolve("cms-install"));
    Files.createDirectories(installRoot.resolve("jetty").resolve("base"));
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("Server"));
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("Installer"));
    admin = new AtomicBoolean(true);
    engine = new FakeEngine();
    adaptor = new DoctorAdaptor(admin::get, () -> installRoot, null, engine);
  }

  @Test
  void listCommandsExposesDiagnosticsAndCleanups() {
    var names = adaptor.listCommands().stream().map(c -> c.getName()).toList();
    assertTrue(names.contains("diagnose"));
    assertTrue(names.contains("check-config"));
    assertTrue(names.contains("clean-temp"));
    assertTrue(names.contains("fix-permissions"));
    assertNotNull(
        adaptor.listCommands().stream().filter(c -> c.getName().equals("diagnose")).findFirst()
            .orElseThrow());
    assertFalse(
        adaptor.listCommands().stream()
            .filter(c -> c.getName().equals("diagnose"))
            .findFirst()
            .orElseThrow()
            .isMutating());
    assertTrue(
        adaptor.listCommands().stream()
            .filter(c -> c.getName().equals("clean-temp"))
            .findFirst()
            .orElseThrow()
            .isMutating());
  }

  @Test
  void runCommandDiagnoseReturnsReportWithEntries() {
    DoctorCommandReport report = adaptor.runCommand("diagnose", null);
    assertEquals("diagnose", report.getCommand());
    assertEquals(Boolean.TRUE, report.isDryRun());
    assertTrue(report.getCheckCount() > 0);
    assertFalse(report.getEntries().isEmpty());
  }

  @Test
  void runCommandCleanDefaultsToDryRunAndAppliesWhenRequested() throws Exception {
    Path heapDump = installRoot.resolve("crash.hprof");
    Files.write(heapDump, "HEAP".getBytes(StandardCharsets.UTF_8));

    DoctorCommandReport dry =
        adaptor.runCommand("clean-heap-dumps", new DoctorCommandRequest());
    assertTrue(dry.isDryRun());
    assertEquals(1, dry.getCandidateCount());
    assertTrue(Files.exists(heapDump));

    DoctorCommandRequest applyRequest = new DoctorCommandRequest();
    applyRequest.setDryRun(false);
    DoctorCommandReport applied = adaptor.runCommand("clean-heap-dumps", applyRequest);
    assertFalse(applied.isDryRun());
    assertEquals(1, applied.getChangedCount());
    assertFalse(Files.exists(heapDump));
  }

  @Test
  void runCommandRejectsUnknownCommand() {
    assertThrows(
        UnknownDoctorCommandException.class, () -> adaptor.runCommand("bogus", null));
  }

  @Test
  void runCommandRejectsMismatchedInstallRoot() {
    DoctorCommandRequest req = new DoctorCommandRequest();
    req.setInstallRoot(tempDir.resolve("elsewhere").toString());
    assertThrows(IllegalArgumentException.class, () -> adaptor.runCommand("diagnose", req));
  }

  @Test
  void listFixesDelegatesToEngine() {
    assertEquals(
        List.of("Fix A", "Fix B"),
        adaptor.listFixes().stream().map(f -> f.getFixName()).toList());
  }

  @Test
  void previewFixesRunsInPreviewMode() {
    adaptor.previewFixes(List.of("Fix A"));
    assertTrue(engine.lastPreview);
    assertEquals(List.of("Fix A"), engine.lastFixes);
  }

  @Test
  void executeFixesRunsForReal() {
    adaptor.executeFixes(List.of("Fix A"));
    assertFalse(engine.lastPreview);
    assertEquals(List.of("Fix A"), engine.lastFixes);
  }

  @Test
  void emptySelectionIsRejectedBeforeEngine() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.previewFixes(List.of()));
    assertThrows(IllegalArgumentException.class, () -> adaptor.previewFixes(null));
    assertThrows(IllegalArgumentException.class, () -> adaptor.executeFixes(List.of("   ")));
    assertEquals(null, engine.lastFixes, "engine must not run for an empty selection");
  }

  @Test
  void fixReportsAreMappedToRestDtos() {
    engine.reports =
        List.of(
            new DoctorRxFixReport(
                "Fix A",
                List.of(new DoctorRxFixResult("PREVIEW", "row-1", "would fix"))));
    List<DoctorFixReport> reports = adaptor.previewFixes(List.of("Fix A"));
    assertEquals(1, reports.size());
    assertEquals("Fix A", reports.get(0).getFixName());
    assertEquals("PREVIEW", reports.get(0).getResults().get(0).getStatus());
    assertEquals("row-1", reports.get(0).getResults().get(0).getItemId());
    assertEquals("would fix", reports.get(0).getResults().get(0).getMessage());
  }

  @Test
  void runCommandCheckConsistencyUsesEnginePreviewAndReverifies() {
    FakeEngine consistencyEngine = new FakeEngine();
    DoctorAdaptor consistencyAdaptor =
        new DoctorAdaptor(admin::get, () -> installRoot, null, consistencyEngine);

    DoctorCommandRequest preview = new DoctorCommandRequest();
    preview.setDryRun(true);
    consistencyEngine.reports =
        List.of(
            new DoctorRxFixReport(
                "Fix orphaned folders",
                List.of(new DoctorRxFixResult("PREVIEW", "42", "orphaned folder"))));
    // The fake offers only Fix A/B, so expose a curated module for this run.
    consistencyEngine.summaries =
        List.of(new DoctorRxFixSummary("Fix orphaned folders"));
    DoctorCommandReport dry = consistencyAdaptor.runCommand("check-consistency", preview);
    assertEquals("check-consistency", dry.getCommand());
    assertEquals(Boolean.TRUE, dry.isDryRun());
    assertEquals(1, dry.getFailCount());
    assertEquals(Boolean.FALSE, dry.getHealthy());
  }

  @Test
  void nonAdminIsForbiddenAcrossSurface() {
    admin.set(false);
    assertThrows(SecurityException.class, adaptor::listCommands);
    assertThrows(SecurityException.class, () -> adaptor.runCommand("diagnose", null));
    assertThrows(SecurityException.class, adaptor::listFixes);
    assertThrows(SecurityException.class, () -> adaptor.previewFixes(List.of("Fix A")));
    assertThrows(SecurityException.class, () -> adaptor.executeFixes(List.of("Fix A")));
  }

  @Test
  void adminCheckerFailureIsForbidden() {
    DoctorAdaptor broken =
        new DoctorAdaptor(
            () -> {
              throw new IllegalStateException("auth broke");
            },
            () -> installRoot,
            null,
            engine);
    assertThrows(SecurityException.class, broken::listCommands);
  }
}
