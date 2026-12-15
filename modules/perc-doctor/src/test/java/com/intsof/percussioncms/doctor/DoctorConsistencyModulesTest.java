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
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Curated consistency-subset resolution shared by the CLI, REST, and legacy delegation. */
class DoctorConsistencyModulesTest {

  private static DoctorRxFixEngine engineOf(String... names) {
    return new DoctorRxFixEngine() {
      @Override
      public List<DoctorRxFixSummary> listFixes() {
        return java.util.Arrays.stream(names).map(DoctorRxFixSummary::new).toList();
      }

      @Override
      public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
        return List.of();
      }
    };
  }

  @Test
  void resolveAvailableIntersectsInCuratedOrder() {
    DoctorRxFixEngine engine =
        engineOf("Fix broken relationships", "Unrelated fix", "Fix orphaned folders");
    List<String> resolved = DoctorConsistencyModules.resolveAvailable(engine);
    assertEquals(
        List.of("Fix orphaned folders", "Fix broken relationships"), resolved);
  }

  @Test
  void resolveAvailableIgnoresCaseAndBlanks() {
    DoctorRxFixEngine engine = engineOf("  fix ORPHANED data ", "   ", "fix dangling associations");
    List<String> resolved = DoctorConsistencyModules.resolveAvailable(engine);
    // Exact engine spellings are returned (downstream selection is case-sensitive).
    assertEquals(List.of("fix dangling associations", "fix ORPHANED data"), resolved);
  }

  @Test
  void resolveAvailableEmptyWhenEngineHasNone() {
    assertTrue(DoctorConsistencyModules.resolveAvailable(engineOf("Unrelated fix")).isEmpty());
    assertTrue(DoctorConsistencyModules.resolveAvailable(engineOf()).isEmpty());
  }

  @Test
  void isConsistencyFixMatchesCuratedNames() {
    assertTrue(DoctorConsistencyModules.isConsistencyFix("Fix orphaned folders"));
    assertTrue(DoctorConsistencyModules.isConsistencyFix("fix ORPHANED FOLDERS"));
    assertFalse(DoctorConsistencyModules.isConsistencyFix("Unrelated fix"));
    assertFalse(DoctorConsistencyModules.isConsistencyFix(null));
    assertFalse(DoctorConsistencyModules.isConsistencyFix("  "));
  }

  @Test
  void commandTokenIsCheckConsistency() {
    assertEquals("check-consistency", DoctorConsistencyModules.COMMAND_NAME);
    assertEquals(DoctorConsistencyModules.COMMAND_NAME, DoctorCli.CHECK_CONSISTENCY_COMMAND);
  }

  @Test
  void prepareAcceptsNullRoot() {
    // Default method must tolerate server-side null roots.
    engineOf().prepare(null);
  }
}
