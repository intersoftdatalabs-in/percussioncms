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

package com.percussion.workflow.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.percussion.services.workflow.data.PSState;
import com.percussion.workflow.data.PSUiWorkflowStep;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral coverage for the #8401 step-field mapping in {@link PSSteppedWorkflowService}:
 * create-time defaults vs explicit values, update-time null-preserves vs clears, and the {@code
 * PSState} → {@code PSUiWorkflowStep} projection used by workflow detail reads.
 */
@Tag("UnitTest")
class PSSteppedWorkflowServiceStepFieldsTest {

  private static PSState state() {
    PSState state = new PSState();
    state.setName("Review");
    state.setDescription("Stored description");
    state.setContentValidValue("n");
    state.setSortOrder(10);
    return state;
  }

  private static PSUiWorkflowStep step() {
    PSUiWorkflowStep step = new PSUiWorkflowStep();
    step.setStepName("Review");
    return step;
  }

  @Test
  void createAppliesExplicitFields() {
    PSState created = state();
    PSUiWorkflowStep step = step();
    step.setDescription("Legal sign-off");
    step.setContentValidValue("y");
    step.setSortOrder(40);

    PSSteppedWorkflowService.applyStepCreateFields(created, step, 20);

    assertEquals("Legal sign-off", created.getDescription());
    assertEquals("y", created.getContentValidValue());
    assertEquals(Integer.valueOf(40), created.getSortOrder());
  }

  @Test
  void createOmittedDescriptionDefaultsToStepNameAndOmittedValuesKeepDefaults() {
    PSState created = state();
    PSUiWorkflowStep step = step();

    PSSteppedWorkflowService.applyStepCreateFields(created, step, 20);

    assertEquals("Review", created.getDescription());
    // Omitted eligibility keeps the createState default already on the state.
    assertEquals("n", created.getContentValidValue());
    assertEquals(Integer.valueOf(20), created.getSortOrder());
  }

  @Test
  void createBlankDescriptionFallsBackToStepName() {
    PSState created = state();
    PSUiWorkflowStep step = step();
    step.setDescription("   ");

    PSSteppedWorkflowService.applyStepCreateFields(created, step, 20);

    assertEquals("Review", created.getDescription());
  }

  @Test
  void updateAppliesNonNullFieldsIncludingEmptyDescriptionClear() {
    PSState current = state();
    PSUiWorkflowStep edited = step();
    edited.setDescription("");
    edited.setContentValidValue("x");
    edited.setSortOrder(0);

    PSSteppedWorkflowService.applyStepUpdateFields(current, edited);

    assertEquals("", current.getDescription());
    assertEquals("x", current.getContentValidValue());
    assertEquals(Integer.valueOf(0), current.getSortOrder());
  }

  @Test
  void updateNullFieldsPreserveStoredValues() {
    PSState current = state();
    PSUiWorkflowStep edited = step();

    PSSteppedWorkflowService.applyStepUpdateFields(current, edited);

    assertEquals("Stored description", current.getDescription());
    assertEquals("n", current.getContentValidValue());
    assertEquals(Integer.valueOf(10), current.getSortOrder());
  }

  @Test
  void copyStepFieldsProjectsStoredValuesOntoUiStep() {
    PSUiWorkflowStep uiStep = step();

    PSSteppedWorkflowService.copyStepFields(state(), uiStep);

    assertEquals("Stored description", uiStep.getDescription());
    assertEquals("n", uiStep.getContentValidValue());
    assertEquals(Integer.valueOf(10), uiStep.getSortOrder());
  }
}
