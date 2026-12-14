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
package com.intsof.percussioncms.doctor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngineLoader;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** CLI behavior for the folded PSRxFix repository/DB commands. */
class DoctorRepositoryCliTest {

  @TempDir Path installRoot;

  private String previousProperty;

  @BeforeEach
  void installFakeEngine() {
    previousProperty = System.getProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY);
    System.setProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY, FakeEngine.class.getName());
    FakeEngine.reset();
  }

  @AfterEach
  void restoreProperty() {
    if (previousProperty == null) {
      System.clearProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY);
    } else {
      System.setProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY, previousProperty);
    }
  }

  private static final class RunResult {
    int exit;
    String out;
    String err;
  }

  private RunResult run(String... args) {
    ByteArrayOutputStream outBytes = new ByteArrayOutputStream();
    ByteArrayOutputStream errBytes = new ByteArrayOutputStream();
    RunResult r = new RunResult();
    try (PrintStream out = new PrintStream(outBytes, true, StandardCharsets.UTF_8);
        PrintStream err = new PrintStream(errBytes, true, StandardCharsets.UTF_8)) {
      r.exit = DoctorCli.run(args, out, err);
    }
    r.out = outBytes.toString(StandardCharsets.UTF_8);
    r.err = errBytes.toString(StandardCharsets.UTF_8);
    return r;
  }

  @Test
  void rxfixListPrintsAvailableModules() {
    RunResult r = run("--install-root", installRoot.toString(), "rxfix-list");
    assertEquals(0, r.exit, r.err);
    assertTrue(r.out.contains("command=rxfix-list"));
    assertTrue(r.out.contains("fixes=2"));
    assertTrue(r.out.contains("Fix A"));
    assertTrue(r.out.contains("Fix B"));
    assertEquals(installRoot.toAbsolutePath().normalize(), FakeEngine.preparedRoot);
  }

  @Test
  void rxfixDryRunAllSelectsEveryModuleInPreviewMode() {
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "rxfix", "--all");
    assertEquals(0, r.exit, r.err);
    assertEquals(List.of("Fix A", "Fix B"), FakeEngine.lastFixes);
    assertTrue(FakeEngine.lastPreview);
    assertTrue(r.out.contains("command=rxfix"));
    assertTrue(r.out.contains("dry-run=true"));
    assertTrue(r.out.contains("selected=2"));
    assertTrue(r.out.contains("PREVIEW"));
  }

  @Test
  void rxfixApplyWithFixSelectsNamedModuleAndApplies() {
    RunResult r =
        run("--install-root", installRoot.toString(), "rxfix", "--fix", "Fix A");
    assertEquals(0, r.exit, r.err);
    assertEquals(List.of("Fix A"), FakeEngine.lastFixes);
    assertFalse(FakeEngine.lastPreview);
    assertTrue(r.out.contains("dry-run=false"));
    assertTrue(r.out.contains("SUCCESS"));
  }

  @Test
  void rxfixCommaSeparatedFixNamesAreAccepted() {
    RunResult r =
        run("--install-root", installRoot.toString(), "--dry-run", "rxfix", "--fix", "Fix A, Fix B");
    assertEquals(0, r.exit, r.err);
    assertEquals(List.of("Fix A", "Fix B"), FakeEngine.lastFixes);
  }

  @Test
  void rxfixWithoutSelectionIsUsageErrorAndDoesNotRun() {
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "rxfix");
    assertEquals(DoctorCli.EXIT_USAGE, r.exit);
    assertTrue(r.err.contains("requires --fix"));
    assertEquals(null, FakeEngine.lastFixes);
  }

  @Test
  void rxfixBlankFixOptionIsUsageError() {
    RunResult r = run("--install-root", installRoot.toString(), "rxfix", "--fix", "  ");
    assertEquals(DoctorCli.EXIT_USAGE, r.exit);
    assertTrue(r.err.contains("--fix"));
  }

  @Test
  void rxfixUnknownModuleReturnsErrorExit() {
    RunResult r =
        run("--install-root", installRoot.toString(), "--dry-run", "rxfix", "--fix", "Unknown");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit);
    assertTrue(r.err.contains("Unknown RxFix"));
  }

  @Test
  void rxfixMissingEngineReturnsErrorExit() {
    System.setProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY, "com.example.NoSuchEngine");
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "rxfix", "--all");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit);
    assertTrue(r.err.contains("NoSuchEngine"));
  }

  @Test
  void rxfixFailureStatusReturnsErrorExit() {
    FakeEngine.failResult = true;
    RunResult r = run("--install-root", installRoot.toString(), "rxfix", "--fix", "Fix A");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit);
    assertTrue(r.out.contains("failed=1"));
  }

  @Test
  void helpMentionsRxfixCommands() {
    RunResult r = run("--help");
    assertEquals(0, r.exit);
    assertTrue(r.out.contains("rxfix"));
    assertTrue(r.out.contains("rxfix-list"));
    assertTrue(r.out.contains("--fix"));
  }

  /** Test RxFix engine controlled by the CLI tests. */
  public static class FakeEngine implements DoctorRxFixEngine {
    static Path preparedRoot;
    static List<String> lastFixes;
    static boolean lastPreview;
    static boolean failResult;

    public FakeEngine() {}

    static void reset() {
      preparedRoot = null;
      lastFixes = null;
      lastPreview = false;
      failResult = false;
    }

    @Override
    public void prepare(Path installRoot) {
      preparedRoot = installRoot.toAbsolutePath().normalize();
    }

    @Override
    public List<DoctorRxFixSummary> listFixes() {
      return List.of(new DoctorRxFixSummary("Fix A"), new DoctorRxFixSummary("Fix B"));
    }

    @Override
    public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
      lastFixes = new ArrayList<>(fixes);
      lastPreview = preview;
      List<DoctorRxFixReport> reports = new ArrayList<>();
      for (String fix : fixes) {
        if (!"Fix A".equals(fix) && !"Fix B".equals(fix)) {
          throw new IllegalArgumentException("Unknown RxFix: " + fix);
        }
        String status = preview ? "PREVIEW" : (failResult ? "FAILURE" : "SUCCESS");
        reports.add(
            new DoctorRxFixReport(
                fix,
                List.of(
                    new DoctorRxFixResult(
                        status,
                        "item-1",
                        preview ? "would fix" : "fixed"))));
      }
      return reports;
    }
  }
}
