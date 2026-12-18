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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rest.workflows.WorkflowGraph;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.services.workflow.data.PSWorkflowRole;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class WorkflowGraphProjectorTest {

  private static final String ACTION_A = "Java/global/percussion/extensions/general/perc_LockLocalContent";
  private static final String ACTION_B =
      "Java/global/percussion/extensions/general/sys_TouchParentItems";

  @Test
  void collectSkipsNullTransitionsAndNullAgingLists() {
    PSState draft = mock(PSState.class);
    when(draft.getStateId()).thenReturn(1L);
    when(draft.getName()).thenReturn("Draft");
    when(draft.getTransitions()).thenReturn(Arrays.asList((PSTransition) null));
    when(draft.getAgingTransitions()).thenReturn(null);

    WorkflowGraph graph = WorkflowGraphProjector.project("WF", false, false, List.of(draft));

    assertEquals(List.of("Draft"), nodeNames(graph));
    assertTrue(graph.getEdges().isEmpty());
  }

  @Test
  void regularTransitionsProjectFieldsRolesAndTrimmedAction() {
    PSState draft = state(1, " Draft ");
    PSState review = state(2, "Review");
    PSWorkflowRole editor = role(11, "Editor");
    PSWorkflowRole ghost = role(22, "Ghost");

    PSTransition submit = new PSTransition();
    submit.setLabel(" Submit ");
    submit.setToState(2L);
    submit.setTransitionAction(" " + ACTION_A + " ");
    submit.setRequiresComment(PSTransition.PSWorkflowCommentEnum.REQUIRED);
    submit.setApprovals(2);
    submit.setDefaultTransition(true);
    submit.setAllowAllRoles(false);
    PSTransitionRole roleRef = new PSTransitionRole();
    roleRef.setRoleId(11L);
    submit.addTransitionRole(roleRef);
    draft.addTransition(submit);

    PSTransition approve = new PSTransition();
    approve.setLabel("Approve");
    approve.setToState(2L);
    approve.setAllowAllRoles(true);
    draft.addTransition(approve);

    WorkflowGraph graph =
        WorkflowGraphProjector.project(
            "WF", false, false, List.of(draft, review), List.of(editor, ghost));

    assertEquals(List.of("Draft", "Review"), nodeNames(graph));
    assertEquals(2, graph.getEdges().size());

    WorkflowGraph.Edge restricted = graph.getEdges().get(0);
    assertEquals("Draft", restricted.getFrom());
    assertEquals("Review", restricted.getTo());
    assertEquals("Submit", restricted.getLabel());
    assertFalse(restricted.isAging());
    assertEquals(ACTION_A, restricted.getTransitionAction());
    assertTrue(restricted.isCommentRequired());
    assertEquals(2, restricted.getApprovalsRequired());
    assertTrue(restricted.getDefaultTransition());
    assertFalse(restricted.getAllowAllRoles());
    assertEquals(List.of("Editor"), restricted.getAllowedRoles());
    assertNull(restricted.getAgingType());
    assertNull(restricted.getIntervalMinutes());
    assertNull(restricted.getSystemField());

    WorkflowGraph.Edge allowAll = graph.getEdges().get(1);
    assertEquals("Approve", allowAll.getLabel());
    assertFalse(allowAll.isCommentRequired());
    assertEquals(1, allowAll.getApprovalsRequired());
    assertFalse(allowAll.getDefaultTransition());
    assertTrue(allowAll.getAllowAllRoles());
    assertNull(allowAll.getAllowedRoles());
    assertNull(allowAll.getTransitionAction());
  }

  @Test
  void blankLabelDefaultsToDestinationAndDuplicateEdgesAreDeduplicated() {
    PSState draft = state(1, "Draft");
    PSState review = state(2, "Review");

    PSTransition unlabeled = new PSTransition();
    unlabeled.setToState(2L);
    draft.addTransition(unlabeled);

    PSTransition duplicate = new PSTransition();
    duplicate.setLabel("TO review");
    duplicate.setToState(2L);
    draft.addTransition(duplicate);

    WorkflowGraph graph = WorkflowGraphProjector.project("WF", false, false, List.of(draft, review));

    assertEquals(1, graph.getEdges().size());
    assertEquals("to Review", graph.getEdges().get(0).getLabel());
  }

  @Test
  void unknownTargetAddsSyntheticNodeOnlyOnce() {
    PSState draft = state(1, "Draft");

    PSTransition jumpA = new PSTransition();
    jumpA.setLabel("Jump A");
    jumpA.setToState(99L);
    draft.addTransition(jumpA);

    PSTransition jumpB = new PSTransition();
    jumpB.setLabel("Jump B");
    jumpB.setToState(99L);
    draft.addTransition(jumpB);

    WorkflowGraph graph = WorkflowGraphProjector.project("WF", false, false, List.of(draft));

    assertEquals(2, graph.getEdges().size());
    assertEquals("state-99", graph.getEdges().get(0).getTo());
    assertEquals(List.of("Draft", "state-99"), nodeNames(graph));
  }

  @Test
  void agingTransitionsProjectSystemFieldAndInterval() {
    PSState draft = state(1, "Draft");
    PSState review = state(2, "Review");

    PSAgingTransition system = new PSAgingTransition();
    system.setLabel("Expire");
    system.setToState(2L);
    system.setAgingTypeEnum(PSAgingTransition.PSAgingTypeEnum.SYSTEM_FIELD);
    system.setSystemField(" CONTENTSTARTDATE ");
    system.setTransitionAction(" " + ACTION_B + " ");
    draft.addAgingTransition(system);

    PSAgingTransition repeated = new PSAgingTransition();
    repeated.setLabel("Remind");
    repeated.setToState(1L);
    repeated.setAgingTypeEnum(PSAgingTransition.PSAgingTypeEnum.REPEATED);
    repeated.setInterval(45L);
    draft.addAgingTransition(repeated);

    WorkflowGraph graph = WorkflowGraphProjector.project("WF", false, false, List.of(draft, review));

    assertEquals(2, graph.getEdges().size());
    WorkflowGraph.Edge sysEdge = edgeByLabel(graph, "Expire");
    assertTrue(sysEdge.isAging());
    assertEquals("SYSTEM_FIELD", sysEdge.getAgingType());
    assertEquals("CONTENTSTARTDATE", sysEdge.getSystemField());
    assertNull(sysEdge.getIntervalMinutes());
    assertEquals(ACTION_B, sysEdge.getTransitionAction());
    assertNull(sysEdge.getDefaultTransition());
    assertNull(sysEdge.getAllowAllRoles());

    WorkflowGraph.Edge repEdge = edgeByLabel(graph, "Remind");
    assertTrue(repEdge.isAging());
    assertEquals("REPEATED", repEdge.getAgingType());
    assertEquals(Long.valueOf(45L), repEdge.getIntervalMinutes());
    assertNull(repEdge.getSystemField());
    assertNull(repEdge.getTransitionAction());
  }

  @Test
  void nodesCarryDescriptionEligibilityAndSortOrder() {
    PSState draft = state(1, "Draft");
    draft.setDescription("Authoring in progress");
    draft.setContentValidValue("n");
    draft.setSortOrder(10);
    PSState live = state(2, "Live");
    live.setDescription("Published");
    live.setContentValidValue("y");
    live.setSortOrder(50);

    WorkflowGraph graph = WorkflowGraphProjector.project("WF", false, false, List.of(draft, live));

    assertEquals(2, graph.getNodes().size());
    WorkflowGraph.Node draftNode = graph.getNodes().get(0);
    assertEquals("Authoring in progress", draftNode.getDescription());
    assertEquals("n", draftNode.getContentValidValue());
    assertEquals(Integer.valueOf(10), draftNode.getSortOrder());
    WorkflowGraph.Node liveNode = graph.getNodes().get(1);
    assertEquals("Published", liveNode.getDescription());
    assertEquals("y", liveNode.getContentValidValue());
    assertEquals(Integer.valueOf(50), liveNode.getSortOrder());
  }

  private static List<String> nodeNames(WorkflowGraph graph) {
    return graph.getNodes().stream().map(WorkflowGraph.Node::getName).toList();
  }

  private static WorkflowGraph.Edge edgeByLabel(WorkflowGraph graph, String label) {
    return graph.getEdges().stream()
        .filter(edge -> label.equals(edge.getLabel()))
        .findFirst()
        .orElseThrow();
  }

  private static PSState state(long id, String name) {
    PSState state = new PSState();
    state.setStateId(id);
    state.setName(name);
    state.setWorkflowId(7);
    return state;
  }

  private static PSWorkflowRole role(long id, String name) {
    PSWorkflowRole role = new PSWorkflowRole();
    role.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_ROLE, id));
    role.setName(name);
    role.setWorkflowId(7);
    return role;
  }
}
