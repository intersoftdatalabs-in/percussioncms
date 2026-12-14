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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.doctor.api.DoctorApiService;
import com.percussion.rest.admintools.DoctorCommandReport;
import com.percussion.rest.admintools.DoctorCommandRequest;
import com.percussion.rest.admintools.DoctorCommandSummary;
import com.percussion.rest.admintools.IRxFixAdaptor;
import com.percussion.rest.admintools.RxFixReport;
import com.percussion.rest.admintools.RxFixSummary;
import com.percussion.rest.admintools.UnknownDoctorCommandException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Admin gating + delegation for the unified Admin Doctor tool (#8197). */
@Tag("UnitTest")
class DoctorAdaptorTest {

  @TempDir Path tempDir;

  private static final List<String> ADMIN = List.of("Admin");

  /** Records what the adaptor asked the RxFix delegate to do. */
  private static final class FakeRxFix implements IRxFixAdaptor {
    List<String> lastFixes;
    boolean lastPreview;
    boolean listed;

    @Override
    public List<RxFixSummary> listFixes() {
      listed = true;
      return List.of(new RxFixSummary("Fix A"));
    }

    @Override
    public List<RxFixReport> preview(List<String> fixes) {
      lastFixes = new ArrayList<>(fixes);
      lastPreview = true;
      return List.of(new RxFixReport("Fix A", List.of()));
    }

    @Override
    public List<RxFixReport> execute(List<String> fixes) {
      lastFixes = new ArrayList<>(fixes);
      lastPreview = false;
      return List.of(new RxFixReport("Fix A", List.of()));
    }
  }

  private FakeRxFix rxFix;
  private DoctorApiService apiService;
  private DoctorAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    Files.createDirectories(tempDir);
    rxFix = new FakeRxFix();
    apiService = new DoctorApiService(() -> tempDir);
    adaptor = new DoctorAdaptor(rxFix, apiService, () -> ADMIN);
  }

  @Test
  void catalogListsDiagnosticsCleanupsAndRepositoryFixes() {
    List<DoctorCommandSummary> commands = adaptor.listCommands();

    assertTrue(commands.size() >= 11);
    assertTrue(
        commands.stream()
            .anyMatch(c -> c.getName().equals("fix-repository")
                && c.getVia().equals("repository-fixes")
                && c.isMutating()));
    assertTrue(
        commands.stream()
            .anyMatch(c -> c.getName().equals("diagnose") && !c.isMutating()));
    assertTrue(
        commands.stream()
            .anyMatch(c -> c.getName().equals("clean-logs") && c.isDryRunSupported()));
  }

  @Test
  void listFixesDelegatesToRxFix() {
    assertEquals("Fix A", adaptor.listFixes().get(0).getFixName());
    assertTrue(rxFix.listed);
  }

  @Test
  void previewRunsInPreviewMode() {
    adaptor.preview(List.of("Fix A"));
    assertTrue(rxFix.lastPreview);
    assertEquals(List.of("Fix A"), rxFix.lastFixes);
  }

  @Test
  void executeRunsForReal() {
    adaptor.execute(List.of("Fix A"));
    assertTrue(!rxFix.lastPreview);
  }

  @Test
  void emptySelectionIsRejectedBeforeEngine() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.preview(List.of()));
    assertThrows(IllegalArgumentException.class, () -> adaptor.execute(null));
  }

  @Test
  void runCommandRunsDiagnosticsAgainstInstallRoot() {
    DoctorCommandReport report = adaptor.runCommand("diagnose", null);

    assertEquals("diagnose", report.getCommand());
    assertTrue(report.isDryRun());
    assertTrue(report.getCandidateCount() > 0);
  }

  @Test
  void runCommandHonorsDryRunFalseForCleanups() throws Exception {
    Path dump = tempDir.resolve("java_pid9.hprof");
    Files.write(dump, "HEAP".getBytes());
    DoctorCommandRequest request = new DoctorCommandRequest();
    request.setDryRun(false);

    DoctorCommandReport report = adaptor.runCommand("clean-heap-dumps", request);

    assertTrue(!report.isDryRun());
    assertEquals(1, report.getDeletedCount());
    assertTrue(Files.notExists(dump));
  }

  @Test
  void runCommandDryRunDefaultDoesNotDelete() throws Exception {
    Path dump = tempDir.resolve("java_pid1.hprof");
    Files.write(dump, "HEAP".getBytes());

    DoctorCommandReport report = adaptor.runCommand("clean-heap-dumps", new DoctorCommandRequest());

    assertTrue(report.isDryRun());
    assertTrue(Files.exists(dump));
  }

  @Test
  void runCommandUnknownIs404() {
    assertThrows(
        UnknownDoctorCommandException.class,
        () -> adaptor.runCommand("nope", new DoctorCommandRequest()));
    assertThrows(
        UnknownDoctorCommandException.class, () -> adaptor.runCommand("fix-repository", null));
  }

  @Test
  void runCommandNullIs404() {
    assertThrows(
        UnknownDoctorCommandException.class,
        () -> adaptor.runCommand(null, new DoctorCommandRequest()));
  }

  @Test
  void nonAdminIsForbiddenEverywhere() {
    DoctorAdaptor nonAdmin = new DoctorAdaptor(rxFix, apiService, () -> List.of("Designer"));
    assertThrows(SecurityException.class, nonAdmin::listCommands);
    assertThrows(SecurityException.class, nonAdmin::listFixes);
    assertThrows(SecurityException.class, () -> nonAdmin.preview(List.of("Fix A")));
    assertThrows(SecurityException.class, () -> nonAdmin.execute(List.of("Fix A")));
    assertThrows(
        SecurityException.class,
        () -> nonAdmin.runCommand("diagnose", new DoctorCommandRequest()));
  }
}
