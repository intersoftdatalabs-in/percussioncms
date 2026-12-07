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
package com.percussion.itemmanagement.workflow;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationClassification;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationRole;
import com.percussion.itemmanagement.workflow.EditorWorkflowAdhocRules.DelegationTargets;
import com.percussion.services.workflow.data.PSAdhocTypeEnum;
import com.percussion.services.workflow.data.PSAssignedRole;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSWorkflow;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Ad-hoc assignee classification for editor transitions (#5163). */
class EditorWorkflowAdhocRulesTest {

  @Test
  void parseDropsBlanksAndKeepsFirstSeenOrder() {
    assertEquals(List.of(), EditorWorkflowAdhocRules.parseAdhocAssignees(null));
    assertEquals(List.of(), EditorWorkflowAdhocRules.parseAdhocAssignees("  "));
    assertEquals(List.of(), EditorWorkflowAdhocRules.parseAdhocAssignees(", ,"));
    assertEquals(
        List.of("alice", "bob"),
        EditorWorkflowAdhocRules.parseAdhocAssignees(" alice, bob,alice , ,bob "));
  }

  @Test
  void assigneeOrAdminWithAdhocEnabledRequiresAssignees() {
    PSWorkflow workflow = workflow(adhocState(2, PSAssignmentTypeEnum.ASSIGNEE, PSAdhocTypeEnum.ENABLED));
    assertTrue(EditorWorkflowAdhocRules.triggerRequiresAssignees(workflow, transition("Submit", 2)));
    assertTrue(
        EditorWorkflowAdhocRules.triggerRequiresAssignees(
            workflow(adhocState(3, PSAssignmentTypeEnum.ADMIN, PSAdhocTypeEnum.ANONYMOUS)),
            transition("Route", 3)));
  }

  @Test
  void disabledAdhocReaderOrMissingStateDoesNotRequireAssignees() {
    assertFalse(
        EditorWorkflowAdhocRules.triggerRequiresAssignees(
            workflow(adhocState(2, PSAssignmentTypeEnum.ASSIGNEE, PSAdhocTypeEnum.DISABLED)),
            transition("Submit", 2)));
    assertFalse(
        EditorWorkflowAdhocRules.triggerRequiresAssignees(
            workflow(adhocState(2, PSAssignmentTypeEnum.READER, PSAdhocTypeEnum.ENABLED)),
            transition("Submit", 2)));
    assertFalse(
        EditorWorkflowAdhocRules.triggerRequiresAssignees(
            workflow(adhocState(2, PSAssignmentTypeEnum.ASSIGNEE, PSAdhocTypeEnum.ENABLED)),
            transition("Reject", 9)));
    assertFalse(
        EditorWorkflowAdhocRules.triggerRequiresAssignees(
            workflow(adhocState(2, PSAssignmentTypeEnum.ASSIGNEE, PSAdhocTypeEnum.ENABLED)),
            transition("  ", 2)));
    assertFalse(EditorWorkflowAdhocRules.triggerRequiresAssignees(null, transition("Submit", 2)));
    assertFalse(
        EditorWorkflowAdhocRules.triggerRequiresAssignees(
            workflow(adhocState(2, PSAssignmentTypeEnum.ASSIGNEE, PSAdhocTypeEnum.ENABLED)),
            null));
  }

  @Test
  void normalizeAssigneeNamesTrimsAndDedupesLists() {
    assertEquals(List.of(), EditorWorkflowAdhocRules.normalizeAssigneeNames(null));
    assertEquals(List.of(), EditorWorkflowAdhocRules.normalizeAssigneeNames(List.of()));
    assertEquals(List.of(), EditorWorkflowAdhocRules.normalizeAssigneeNames(List.of("  ", "")));
    assertEquals(
        List.of("alice", "bob"),
        EditorWorkflowAdhocRules.normalizeAssigneeNames(
            java.util.Arrays.asList(" alice", "bob", "alice ", null, "bob")));
  }

  @Test
  void classifyPlacesMembersOnNormalRoles() {
    DelegationRole reviewers =
        new DelegationRole(7, "Reviewers", PSAdhocTypeEnum.ENABLED.getValue());
    DelegationTargets targets = new DelegationTargets(List.of(reviewers), List.of(), 5);
    DelegationClassification result =
        EditorWorkflowAdhocRules.classifyDelegationAssignees(
            List.of("Alice"), targets, Map.of("alice", Set.of("reviewers")));
    assertEquals(
        List.of(
            new EditorWorkflowAdhocRules.DelegationPlacement(
                "Alice", 7, PSAdhocTypeEnum.ENABLED.getValue())),
        result.placements());
    assertEquals(List.of(), result.unplaced());
  }

  @Test
  void classifyFallsBackToAnonymousRolesForNonMembers() {
    DelegationRole reviewers =
        new DelegationRole(7, "Reviewers", PSAdhocTypeEnum.ENABLED.getValue());
    DelegationRole anyone =
        new DelegationRole(9, "Anyone", PSAdhocTypeEnum.ANONYMOUS.getValue());
    DelegationTargets targets = new DelegationTargets(List.of(reviewers), List.of(anyone), 5);
    DelegationClassification result =
        EditorWorkflowAdhocRules.classifyDelegationAssignees(
            List.of("bob"), targets, Map.of("bob", Set.of("other")));
    assertEquals(
        List.of(
            new EditorWorkflowAdhocRules.DelegationPlacement(
                "bob", 9, PSAdhocTypeEnum.ANONYMOUS.getValue())),
        result.placements());
    assertEquals(List.of(), result.unplaced());
  }

  @Test
  void classifyLeavesNamesUnplacedWithoutAnEligibleRole() {
    DelegationRole reviewers =
        new DelegationRole(7, "Reviewers", PSAdhocTypeEnum.ENABLED.getValue());
    DelegationTargets targets = new DelegationTargets(List.of(reviewers), List.of(), 5);
    DelegationClassification result =
        EditorWorkflowAdhocRules.classifyDelegationAssignees(
            List.of("ghost"), targets, Map.of("ghost", Set.of()));
    assertEquals(List.of(), result.placements());
    assertEquals(List.of("ghost"), result.unplaced());
  }

  @Test
  void classifyDedupesCaseVariantsToTheFirstSeenSpelling() {
    DelegationRole reviewers =
        new DelegationRole(7, "Reviewers", PSAdhocTypeEnum.ENABLED.getValue());
    DelegationTargets targets = new DelegationTargets(List.of(reviewers), List.of(), 5);
    DelegationClassification result =
        EditorWorkflowAdhocRules.classifyDelegationAssignees(
            List.of("Alice", "alice", "ALICE"), targets, Map.of("alice", Set.of("reviewers")));
    assertEquals(1, result.placements().size());
    assertEquals("Alice", result.placements().get(0).user());
    assertEquals(List.of(), result.unplaced());
  }

  @Test
  void classifyEmptyNamesYieldNoPlacements() {
    DelegationTargets targets = new DelegationTargets(List.of(), List.of(), 5);
    DelegationClassification result =
        EditorWorkflowAdhocRules.classifyDelegationAssignees(List.of(), targets, Map.of());
    assertEquals(List.of(), result.placements());
    assertEquals(List.of(), result.unplaced());
  }

  private static PSWorkflow workflow(PSState to) {
    PSState from = new PSState();
    from.setStateId(1);
    PSWorkflow workflow = new PSWorkflow();
    workflow.setStates(List.of(from, to));
    return workflow;
  }

  private static PSState adhocState(long id, PSAssignmentTypeEnum assignment, PSAdhocTypeEnum adhoc) {
    PSAssignedRole role = new PSAssignedRole();
    role.setAssignmentType(assignment);
    role.setAdhocType(adhoc);
    PSState state = new PSState();
    state.setStateId(id);
    state.setAssignedRoles(List.of(role));
    return state;
  }

  private static PSTransition transition(String trigger, long toState) {
    PSTransition transition = new PSTransition();
    transition.setTrigger(trigger);
    transition.setToState(toState);
    return transition;
  }
}
