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

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSAssignedRole;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSNotification;
import com.percussion.services.workflow.data.PSNotificationDef;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.services.workflow.data.PSWorkflowRole;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.data.PSUiWorkflowStep;
import com.percussion.workflow.data.PSUiWorkflowStepRole;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Characterization tests for the helpers extracted from {@code toPSUiWorkflow}, {@code
 * getApprovedState}, {@code updateStep}, and {@code createStepInWorkflow} (#8489). These pin the
 * pre-refactor behavior: Remove folds into Publish only on the Approved projection, notification
 * role names keep encounter order, the Approved edited name remaps to Quick Edit, and only
 * strictly-later sort orders are bumped on step creation. The {@code createWorkflow}
 * retargeting helpers extracted in #8630 (content-valid values, Admin/Designer assignee
 * mapping, workflow-id retargeting of notifications/transition roles/aging transitions/
 * assigned roles/workflow roles/notification defs, and transition notification ensuring) are
 * pinned here as well.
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

  @Test
  void newWorkflowContentValidValueOnlyOverridesQuickEditAndArchive() {
    PSState quickEdit = state("Quick Edit");
    PSState archive = state("Archive");
    PSState draft = state("Draft");
    draft.setContentValidValue("n");

    PSSteppedWorkflowService.applyNewWorkflowContentValidValue(quickEdit);
    PSSteppedWorkflowService.applyNewWorkflowContentValidValue(archive);
    PSSteppedWorkflowService.applyNewWorkflowContentValidValue(draft);

    assertEquals("i", quickEdit.getContentValidValue());
    assertEquals("u", archive.getContentValidValue());
    assertEquals("n", draft.getContentValidValue());
  }

  @Test
  void assignmentTypeIsAssigneeOnlyForAdminOrDesignerRoleIds() {
    assertEquals(
        PSAssignmentTypeEnum.ASSIGNEE, PSSteppedWorkflowService.assignmentTypeForRoleId(11, 11, 22));
    assertEquals(
        PSAssignmentTypeEnum.ASSIGNEE, PSSteppedWorkflowService.assignmentTypeForRoleId(22, 11, 22));
    assertEquals(
        PSAssignmentTypeEnum.READER, PSSteppedWorkflowService.assignmentTypeForRoleId(33, 11, 22));
    // Faithful to the pre-refactor comparison: a missing Admin role resolves to id 0 upstream,
    // so a role id of 0 still compares equal to the Admin id.
    assertEquals(
        PSAssignmentTypeEnum.ASSIGNEE, PSSteppedWorkflowService.assignmentTypeForRoleId(0, 0, 22));
    assertEquals(
        PSAssignmentTypeEnum.READER, PSSteppedWorkflowService.assignmentTypeForRoleId(0, 11, 22));
  }

  @Test
  void retargetNotificationsAndTransitionRolesSetNewWorkflowId() {
    PSTransition transition = transition("Submit", 11L, 22L);
    PSNotification first = new PSNotification();
    PSNotification second = new PSNotification();
    transition.addNotification(first);
    transition.addNotification(second);

    PSSteppedWorkflowService.retargetNotifications(transition.getNotifications(), 99L);
    PSSteppedWorkflowService.retargetTransitionRoles(transition, 99L);

    assertEquals(
        List.of(99L, 99L),
        transition.getNotifications().stream().map(PSNotification::getWorkflowId).toList());
    assertEquals(
        List.of(99L, 99L),
        transition.getTransitionRoles().stream()
            .map(PSTransitionRole::getWorkflowId)
            .toList());
  }

  @Test
  void retargetAgingTransitionsSetsWorkflowIdOnTransitionAndItsNotifications() {
    PSState state = state("Review");
    PSAgingTransition aging = new PSAgingTransition();
    PSNotification notification = new PSNotification();
    aging.addNotification(notification);
    state.addAgingTransition(aging);

    PSSteppedWorkflowService.retargetAgingTransitions(state, 99L);

    // PSState stores aging transitions as hib copies, so assert through the stored transition.
    PSAgingTransition stored = state.getAgingTransitions().get(0);
    assertEquals(99L, stored.getWorkflowId());
    assertEquals(1, stored.getNotifications().size());
    assertEquals(99L, stored.getNotifications().get(0).getWorkflowId());
  }

  @Test
  void retargetAssignedRolesSetsWorkflowIdAndAdminDesignerAssigneeMapping() {
    PSState state = state("Review");
    PSAssignedRole admin = assignedRole(11L);
    PSAssignedRole designer = assignedRole(22L);
    PSAssignedRole author = assignedRole(33L);
    state.addAssignedRole(admin);
    state.addAssignedRole(designer);
    state.addAssignedRole(author);

    PSSteppedWorkflowService.retargetAssignedRoles(state, 99L, 11, 22);

    assertEquals(
        List.of(99L, 99L, 99L),
        state.getAssignedRoles().stream().map(PSAssignedRole::getWorkflowId).toList());
    assertEquals(
        List.of(
            PSAssignmentTypeEnum.ASSIGNEE,
            PSAssignmentTypeEnum.ASSIGNEE,
            PSAssignmentTypeEnum.READER),
        state.getAssignedRoles().stream().map(PSAssignedRole::getAssignmentType).toList());
  }

  private static PSAssignedRole assignedRole(long roleId) {
    PSAssignedRole assignedRole = new PSAssignedRole();
    assignedRole.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_ROLE, roleId));
    return assignedRole;
  }

  @Test
  void retargetWorkflowRolesAndNotificationDefsSetNewWorkflowId() {
    PSWorkflow workflow = new PSWorkflow();
    PSWorkflowRole role = new PSWorkflowRole();
    role.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_ROLE, 11L));
    workflow.addRole(role);
    PSNotificationDef def = new PSNotificationDef();
    def.setGUID(new PSGuid(PSTypeEnum.WORKFLOW, 77L));
    workflow.addNotificationDef(def);

    PSSteppedWorkflowService.retargetWorkflowRoles(workflow, 99L);
    PSSteppedWorkflowService.retargetNotificationDefs(workflow, 99L);

    assertEquals(99L, role.getWorkflowId());
    assertEquals(99L, def.getWorkflowId());
  }

  @Test
  void ensureNotificationPresentCreatesNotificationWhenTransitionHasNone() {
    PSTransition transition = new PSTransition();
    PSNotification created = new PSNotification();
    created.setNotificationId(777L);
    AtomicBoolean supplierCalled = new AtomicBoolean(false);

    PSSteppedWorkflowService.ensureNotificationPresent(
        transition,
        () -> {
          supplierCalled.set(true);
          return created;
        });

    assertTrue(supplierCalled.get());
    assertEquals(List.of(created), transition.getNotifications());
    assertEquals(777L, transition.getNotifications().get(0).getNotificationId());
  }

  @Test
  void ensureNotificationPresentKeepsExistingNotificationWithoutInvokingSupplier() {
    PSTransition transition = new PSTransition();
    PSNotification existing = new PSNotification();
    existing.setNotificationId(9L);
    transition.addNotification(existing);
    AtomicBoolean supplierCalled = new AtomicBoolean(false);

    PSSteppedWorkflowService.ensureNotificationPresent(
        transition,
        () -> {
          supplierCalled.set(true);
          return new PSNotification();
        });

    assertFalse(supplierCalled.get());
    assertEquals(List.of(existing), transition.getNotifications());
  }
}
