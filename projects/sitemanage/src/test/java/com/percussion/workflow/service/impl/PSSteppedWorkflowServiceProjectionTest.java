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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.data.PSUiWorkflowStep;
import com.percussion.workflow.data.PSUiWorkflowStepRole;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Characterization tests for the helpers extracted from {@code toPSUiWorkflow}, {@code
 * getApprovedState}, {@code updateStep}, and {@code createStepInWorkflow} (#8489). These pin the
 * pre-refactor behavior: Remove folds into Publish only on the Approved projection, notification
 * role names keep encounter order, the Approved edited name remaps to Quick Edit, and only
 * strictly-later sort orders are bumped on step creation.
 */
@Tag("UnitTest")
class PSSteppedWorkflowServiceProjectionTest {

  private static PSTransition transition(String label, long... roleIds) {
    PSTransition transition = new PSTransition();
    transition.setLabel(label);
    for (long roleId : roleIds) {
      PSTransitionRole role = new PSTransitionRole();
      role.setRoleId(roleId);
      transition.addTransitionRole(role);
    }
    return transition;
  }

  private static PSState state(String name, PSTransition... transitions) {
    PSState state = new PSState();
    state.setName(name);
    for (PSTransition transition : transitions) {
      state.addTransition(transition);
    }
    return state;
  }

  @Test
  void permissionNamesIncludeRemoveByDefaultAndExcludeItWhenAsked() {
    PSState state =
        state("Quick Edit", transition("Publish"), transition("Remove"), transition("Edit"));

    assertEquals(
        List.of("Publish", "Remove", "Edit"),
        PSSteppedWorkflowService.permissionNames(state, false));
    assertEquals(
        List.of("Publish", "Edit"), PSSteppedWorkflowService.permissionNames(state, true));
  }

  @Test
  void roleTransitionsMatchRoleIdAndExcludeRemoveWhenAsked() {
    PSState state =
        state(
            "Quick Edit",
            transition("Publish", 11L),
            transition("Remove", 11L),
            transition("Edit", 22L));

    assertEquals(
        List.of("Publish", "Remove"),
        PSSteppedWorkflowService.roleTransitionsForRole(state, 11, false).stream()
            .map(t -> t.getTransitionPermission())
            .toList());
    assertEquals(
        List.of("Publish"),
        PSSteppedWorkflowService.roleTransitionsForRole(state, 11, true).stream()
            .map(t -> t.getTransitionPermission())
            .toList());
    assertTrue(PSSteppedWorkflowService.roleTransitionsForRole(state, 99, false).isEmpty());
  }

  @Test
  void stepRoleNamesSplitNotifiedRolesInEncounterOrder() {
    List<PSUiWorkflowStepRole> roles =
        List.of(
            new PSUiWorkflowStepRole("Editor", 11, true),
            new PSUiWorkflowStepRole("Author", 22, false),
            new PSUiWorkflowStepRole("Admin", 33, true));

    PSSteppedWorkflowService.StepRoleNames names = PSSteppedWorkflowService.stepRoleNames(roles);

    assertEquals(List.of("Editor", "Author", "Admin"), names.names());
    assertEquals(List.of("Editor", "Admin"), names.notifiedNames());
  }

  @Test
  void editedStepNamesTrimAndRemapApprovedToQuickEdit() {
    PSUiWorkflowStep step = new PSUiWorkflowStep();
    step.setStepName(" Approved ");
    PSUiWorkflow uiWorkflow = new PSUiWorkflow();
    uiWorkflow.setPreviousStepName(" Review ");
    uiWorkflow.getWorkflowSteps().add(step);

    PSSteppedWorkflowService.EditedStepNames names =
        PSSteppedWorkflowService.editedStepNames(uiWorkflow);

    assertEquals("Quick Edit", names.editedName());
    assertEquals("Quick Edit", names.previousName());
  }

  @Test
  void editedStepNamesTrimOrdinaryNamesAndTreatNullAsEmpty() {
    PSUiWorkflowStep step = new PSUiWorkflowStep();
    step.setStepName(" Legal ");
    PSUiWorkflow uiWorkflow = new PSUiWorkflow();
    uiWorkflow.setPreviousStepName(" Review ");
    uiWorkflow.getWorkflowSteps().add(step);

    PSSteppedWorkflowService.EditedStepNames names =
        PSSteppedWorkflowService.editedStepNames(uiWorkflow);

    assertEquals("Legal", names.editedName());
    assertEquals("Review", names.previousName());

    step.setStepName(null);
    uiWorkflow.setPreviousStepName(null);
    names = PSSteppedWorkflowService.editedStepNames(uiWorkflow);

    assertEquals("", names.editedName());
    assertEquals("", names.previousName());
  }

  @Test
  void approvedCandidateRequiresExcludedQuickEditStateAndPendingFlag() {
    PSState quickEdit = state("Quick Edit");
    PSState pending = state("Pending");
    PSState draft = state("Draft");

    assertTrue(PSSteppedWorkflowService.isApprovedCandidate(quickEdit, true));
    assertFalse(PSSteppedWorkflowService.isApprovedCandidate(quickEdit, false));
    assertFalse(PSSteppedWorkflowService.isApprovedCandidate(pending, true));
    assertFalse(PSSteppedWorkflowService.isApprovedCandidate(draft, true));
  }

  @Test
  void bumpSortOrdersAfterOnlyBumpsStrictlyGreaterSortOrders() {
    PSState first = state("Draft");
    first.setSortOrder(10);
    PSState equal = state("Review");
    equal.setSortOrder(20);
    PSState later = state("Archive");
    later.setSortOrder(25);
    PSState last = state("Live");
    last.setSortOrder(30);
    List<PSState> states = List.of(first, equal, later, last);

    PSSteppedWorkflowService.bumpSortOrdersAfter(states, 20);

    assertEquals(List.of(10, 20, 35, 40), states.stream().map(PSState::getSortOrder).toList());
  }

  @Test
  void quickEditPublishRequiresQuickEditStateAndPublishTransition() {
    PSState quickEdit = state("Quick Edit");
    PSState review = state("Review");

    assertTrue(PSSteppedWorkflowService.isQuickEditPublish(quickEdit, "Publish"));
    assertFalse(PSSteppedWorkflowService.isQuickEditPublish(quickEdit, "Edit"));
    assertFalse(PSSteppedWorkflowService.isQuickEditPublish(review, "Publish"));
  }
}
