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

/** CLI behavior for the curated {@code check-consistency} integrity diagnostics (#8207). */
class DoctorCliCheckConsistencyTest {

  @TempDir Path installRoot;

  private String previousProperty;

  @BeforeEach
  void installFakeEngine() {
    previousProperty = System.getProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY);
    System.setProperty(DoctorRxFixEngineLoader.ENGINE_PROPERTY, FakeConsistencyEngine.class.getName());
    FakeConsistencyEngine.reset();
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
  void previewReportsRealFindingsWithoutWriting() {
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "check-consistency");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit, r.err + r.out);
    assertTrue(FakeConsistencyEngine.lastPreview);
    assertEquals(DoctorConsistencyModules.resolveAvailable(new FakeConsistencyEngine()),
        FakeConsistencyEngine.lastFixes);
    assertTrue(r.out.contains("command=check-consistency"));
    assertTrue(r.out.contains("dry-run=true"));
    assertTrue(r.out.contains("issues=2"));
    assertTrue(r.out.contains("fixable=1"));
    assertTrue(r.out.contains("RESULT:FAIL STEP:check-consistency"));
    assertTrue(r.out.contains("[Fix orphaned folders]"));
  }

  @Test
  void previewCleanReportsHealthy() {
    FakeConsistencyEngine.clean = true;
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "check-consistency");
    assertEquals(DoctorCli.EXIT_OK, r.exit, r.err + r.out);
    assertTrue(r.out.contains("issues=0"));
    assertTrue(r.out.contains("healthy=true"));
    assertTrue(r.out.contains("RESULT:OK STEP:check-consistency"));
  }

  @Test
  void applyRunsForRealThenReverifies() {
    RunResult r = run("--install-root", installRoot.toString(), "check-consistency");
    assertEquals(DoctorCli.EXIT_OK, r.exit, r.err + r.out);
    // Apply run first (preview=false), then a preview re-verification.
    assertEquals(List.of(Boolean.FALSE, Boolean.TRUE), FakeConsistencyEngine.previewCalls);
    assertTrue(r.out.contains("dry-run=false"));
    assertTrue(r.out.contains("reverify-issues=0"));
    assertTrue(r.out.contains("reverify-healthy=true"));
  }

  @Test
  void applyWithDirtyReverifyReportsFailureExit() {
    FakeConsistencyEngine.dirtyReverify = true;
    RunResult r = run("--install-root", installRoot.toString(), "check-consistency");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit, r.err + r.out);
    assertTrue(r.out.contains("dry-run=false"));
    assertTrue(r.out.contains("reverify-issues=1"));
    assertTrue(r.out.contains("reverify-healthy=false"));
    // The RESULT line agrees with the exit code (both follow the re-verification).
    assertTrue(r.out.contains("RESULT:FAIL STEP:check-consistency"));
  }

  @Test
  void applyFailureSurfacedWhenReverifyIsClean() {
    FakeConsistencyEngine.failApply = true;
    RunResult r = run("--install-root", installRoot.toString(), "check-consistency");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit, r.err + r.out);
    assertTrue(r.out.contains("reverify-issues=1"));
    assertTrue(r.out.contains("[Fix orphaned folders]"));
    assertTrue(r.out.contains("RESULT:FAIL STEP:check-consistency"));
  }

  @Test
  void noAvailableModulesIsAnError() {
    FakeConsistencyEngine.offerNothing = true;
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "check-consistency");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit);
    assertTrue(r.err.contains("no consistency fix modules are available"));
  }

  @Test
  void missingEngineIsAnError() {
    System.setProperty(
        DoctorRxFixEngineLoader.ENGINE_PROPERTY, "com.example.NoSuchConsistencyEngine");
    RunResult r = run("--install-root", installRoot.toString(), "--dry-run", "check-consistency");
    assertEquals(DoctorCli.EXIT_ERROR, r.exit);
    assertTrue(r.err.contains("NoSuchConsistencyEngine"));
  }

  @Test
  void helpMentionsCheckConsistency() {
    RunResult r = run("--help");
    assertEquals(0, r.exit);
    assertTrue(r.out.contains("check-consistency"));
  }

  /** Test engine offering two curated modules with one preview finding and one failure row. */
  public static class FakeConsistencyEngine implements DoctorRxFixEngine {
    static List<String> lastFixes;
    static boolean lastPreview;
    static List<Boolean> previewCalls = new ArrayList<>();
    static boolean clean;
    static boolean applied;
    static boolean dirtyReverify;
    static boolean failApply;
    static boolean offerNothing;

    public FakeConsistencyEngine() {}

    static void reset() {
      lastFixes = null;
      lastPreview = true;
      previewCalls = new ArrayList<>();
      clean = false;
      applied = false;
      dirtyReverify = false;
      failApply = false;
      offerNothing = false;
    }

    @Override
    public void prepare(Path installRoot) {}

    @Override
    public List<DoctorRxFixSummary> listFixes() {
      if (offerNothing) {
        return List.of(new DoctorRxFixSummary("Unrelated fix"));
      }
      return List.of(
          new DoctorRxFixSummary("Fix orphaned folders"),
          new DoctorRxFixSummary("Fix broken relationships"));
    }

    @Override
    public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
      lastFixes = new ArrayList<>(fixes);
      lastPreview = preview;
      previewCalls.add(preview);
      if (!preview) {
        applied = true;
        if (failApply) {
          // Apply fails for one module while the follow-up preview is clean:
          // the failure must still surface.
          return List.of(
              new DoctorRxFixReport(
                  "Fix orphaned folders",
                  List.of(new DoctorRxFixResult("FAILURE", "42", "write blew up"))),
              new DoctorRxFixReport("Fix broken relationships", List.of()));
        }
        // Apply run fixes everything; the follow-up preview re-verifies clean.
        return List.of(
            new DoctorRxFixReport(
                "Fix orphaned folders",
                List.of(new DoctorRxFixResult("SUCCESS", "42", "fixed"))),
            new DoctorRxFixReport("Fix broken relationships", List.of()));
      }
      if (dirtyReverify && applied) {
        return List.of(
            new DoctorRxFixReport(
                "Fix broken relationships",
                List.of(new DoctorRxFixResult("PREVIEW", "7", "still dangling"))));
      }
      if (clean || applied) {
        return List.of(
            new DoctorRxFixReport("Fix orphaned folders", List.of()),
            new DoctorRxFixReport("Fix broken relationships", List.of()));
      }
      return List.of(
          new DoctorRxFixReport(
              "Fix orphaned folders",
              List.of(new DoctorRxFixResult("PREVIEW", "42", "orphaned folder"))),
          new DoctorRxFixReport(
              "Fix broken relationships",
              List.of(new DoctorRxFixResult("FAILURE", null, "Module failed: boom"))));
    }
  }
}
