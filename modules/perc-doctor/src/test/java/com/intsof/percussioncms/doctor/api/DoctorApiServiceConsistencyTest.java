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
package com.intsof.percussioncms.doctor.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** {@code check-consistency} through the unified Admin Doctor API (#8207). */
class DoctorApiServiceConsistencyTest {

  @TempDir Path installRoot;

  private FakeEngine engine;
  private DoctorApiService service;

  @BeforeEach
  void setUp() {
    engine = new FakeEngine();
    service = new DoctorApiService(() -> installRoot, engine);
  }

  @Test
  void catalogAdvertisesCheckConsistencyAsMutating() {
    var found =
        service.listCommands().stream()
            .filter(c -> c.name().equals("check-consistency"))
            .findFirst();
    assertTrue(found.isPresent());
    assertTrue(found.get().mutating());
  }

  @Test
  void previewDefaultsToDryRunAndReportsFindings() throws Exception {
    DoctorCommandView view = service.executeAny("check-consistency", null);
    assertEquals("check-consistency", view.getCommand());
    assertTrue(view.isDryRun());
    assertEquals(List.of(Boolean.TRUE), engine.previewCalls);
    assertEquals(2, view.getCheckCount());
    assertEquals(1, view.getFailCount());
    assertEquals(1, view.getInfoCount());
    assertEquals(Boolean.FALSE, view.getHealthy());
    assertFalse(view.getEntries().isEmpty());
    assertTrue(
        view.getEntries().stream()
            .anyMatch(e -> e.getMessage() != null && e.getMessage().contains("orphaned folder")));
  }

  @Test
  void applyRunsRepairsAndReverifies() throws Exception {
    DoctorRequest apply = new DoctorRequest();
    apply.setDryRun(false);
    DoctorCommandView view = service.executeAny("check-consistency", apply);
    assertEquals("check-consistency", view.getCommand());
    assertFalse(view.isDryRun());
    assertEquals(List.of(Boolean.FALSE, Boolean.TRUE), engine.previewCalls);
    assertEquals(0, view.getFailCount());
    assertEquals(Boolean.TRUE, view.getHealthy());
  }

  @Test
  void applyFailureSurfacedWhenReverifyIsClean() throws Exception {
    engine.failOnApply = true;
    DoctorRequest apply = new DoctorRequest();
    apply.setDryRun(false);
    DoctorCommandView view = service.executeAny("check-consistency", apply);
    assertFalse(view.isDryRun());
    assertEquals(1, view.getFailCount());
    assertEquals(Boolean.FALSE, view.getHealthy());
    assertTrue(
        view.getEntries().stream()
            .anyMatch(e -> e.getMessage() != null && e.getMessage().contains("write blew up")));
  }

  @Test
  void noAvailableModulesIsBadRequest() {
    engine.offerNothing = true;
    assertThrows(
        IllegalArgumentException.class, () -> service.executeAny("check-consistency", null));
  }

  /** Minimal engine: first preview reports one finding; later runs are clean. */
  private static final class FakeEngine implements DoctorRxFixEngine {
    final List<Boolean> previewCalls = new ArrayList<>();
    boolean offerNothing;
    boolean failOnApply;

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
      previewCalls.add(preview);
      if (!preview && failOnApply) {
        return List.of(
            new DoctorRxFixReport(
                "Fix orphaned folders",
                List.of(new DoctorRxFixResult("FAILURE", "42", "write blew up"))));
      }
      if (preview && previewCalls.size() == 1) {
        return List.of(
            new DoctorRxFixReport(
                "Fix orphaned folders",
                List.of(new DoctorRxFixResult("PREVIEW", "42", "orphaned folder"))));
      }
      List<DoctorRxFixReport> out = new ArrayList<>();
      for (String fix : fixes) {
        out.add(new DoctorRxFixReport(fix, List.of()));
      }
      return out;
    }
  }
}
