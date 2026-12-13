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

import com.percussion.rest.problems.DesignProblem;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Pure validation rules for live design problems (no CMS database). */
@Tag("UnitTest")
class DesignProblemsScannerTest {

  @Test
  void validateTemplate_flagsMissingLabelAssemblerAndBadBindings() {
    List<DesignProblem> out =
        DesignProblemsScanner.validateTemplate(
            "my-template", null, null, List.of("", "ok"), List.of("x", ""), List.of("slot-1", ""));
    assertTrue(out.stream().anyMatch(p -> "MISSING_LABEL".equals(p.getCode())));
    assertTrue(out.stream().anyMatch(p -> "MISSING_ASSEMBLER".equals(p.getCode())));
    assertTrue(out.stream().anyMatch(p -> "INVALID_BINDING".equals(p.getCode())));
    assertTrue(out.stream().anyMatch(p -> "EMPTY_BINDING_EXPR".equals(p.getCode())));
    assertTrue(out.stream().anyMatch(p -> "BROKEN_SLOT_REF".equals(p.getCode())));
    for (DesignProblem p : out) {
      assertEquals("templates", p.getObjectType());
      assertTrue(p.getId().matches("[A-Za-z][A-Za-z0-9_-]{0,63}"));
    }
  }

  @Test
  void validateSlot_flagsMissingNameAndFinder() {
    List<DesignProblem> out = DesignProblemsScanner.validateSlot(null, null, null);
    assertTrue(out.stream().anyMatch(p -> "MISSING_NAME".equals(p.getCode())));
    assertTrue(out.stream().anyMatch(p -> "MISSING_FINDER".equals(p.getCode())));
  }

  @Test
  void validateWorkflow_flagsNoStates() {
    List<DesignProblem> out = DesignProblemsScanner.validateWorkflow("wf", 0);
    assertEquals(1, out.size());
    assertEquals("NO_STATES", out.get(0).getCode());
    assertEquals("ERROR", out.get(0).getSeverity());
  }

  @Test
  void filter_appliesSeverityAndDomain() {
    List<DesignProblem> all =
        List.of(
            DesignProblemsScanner.problem(
                "tmpl-a", "ERROR", "MISSING_ASSEMBLER", "m", "templates", null, "t", "assembler",
                "templates"),
            DesignProblemsScanner.problem(
                "slot-a", "WARNING", "MISSING_LABEL", "m", "slots", null, "s", "label", "slots"));
    assertEquals(1, DesignProblemsScanner.filter(all, "error", null).size());
    assertEquals(1, DesignProblemsScanner.filter(all, null, "slots").size());
    assertEquals(0, DesignProblemsScanner.filter(all, "ERROR", "slots").size());
  }

  @Test
  void filter_invalidSeverityThrows() {
    assertThrows(
        IllegalArgumentException.class,
        () -> DesignProblemsScanner.filter(List.of(), "BOGUS", null));
  }

  @Test
  void safeProblemId_alwaysIncludesIndexForUniqueness() {
    String first = DesignProblemsScanner.safeProblemId("tmpl-invalid-binding", "my-template", 0);
    String second = DesignProblemsScanner.safeProblemId("tmpl-invalid-binding", "my-template", 1);
    assertTrue(first.matches("[A-Za-z][A-Za-z0-9_-]{0,63}"));
    assertTrue(second.matches("[A-Za-z][A-Za-z0-9_-]{0,63}"));
    assertTrue(!first.equals(second), "repeated problems must not share an id");
  }

  @Test
  void validateTemplate_repeatedBindingAndSlotProblemsHaveUniqueIds() {
    List<DesignProblem> out =
        DesignProblemsScanner.validateTemplate(
            "my-template",
            null,
            null,
            List.of("", ""),
            List.of("", ""),
            List.of("", ""));
    long distinct =
        out.stream().map(DesignProblem::getId).distinct().count();
    assertEquals(out.size(), distinct, "every problem needs a unique id (React key safety)");
    assertTrue(out.size() >= 4);
  }

  @Test
  void validateTemplate_carriesObjectIdForIdentifiableObjects() {
    List<DesignProblem> out =
        DesignProblemsScanner.validateTemplate(
            "my-template", null, null, List.of(), List.of(), List.of());
    assertTrue(out.stream().anyMatch(p -> "my-template".equals(p.getObjectId())));
    assertTrue(out.stream().anyMatch(p -> "my-template".equals(p.getObjectName())));
  }

  @Test
  void validatePipeline_noDatasetsFiresOnlyOnRealZeroCount() {
    List<DesignProblem> empty =
        DesignProblemsScanner.validatePipeline("pipe-app", 0);
    assertTrue(empty.stream().anyMatch(p -> "NO_DATASETS".equals(p.getCode())));
    assertTrue(empty.stream().anyMatch(p -> "pipe-app".equals(p.getObjectId())));
    List<DesignProblem> nonEmpty =
        DesignProblemsScanner.validatePipeline("pipe-app", 2);
    assertTrue(nonEmpty.stream().noneMatch(p -> "NO_DATASETS".equals(p.getCode())));
    List<DesignProblem> unknown =
        DesignProblemsScanner.validatePipeline("pipe-app", -1);
    assertTrue(unknown.stream().noneMatch(p -> "NO_DATASETS".equals(p.getCode())));
  }
}
