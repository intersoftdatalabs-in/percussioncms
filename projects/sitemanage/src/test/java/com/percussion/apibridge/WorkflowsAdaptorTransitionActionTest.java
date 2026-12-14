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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.extension.IPSWorkflowAction;
import com.percussion.extension.PSExtensionRef;
import com.percussion.extensions.IPSExtensionService;
import com.percussion.rest.workflows.WorkflowAgingTransitionWrite;
import com.percussion.rest.workflows.WorkflowGraph;
import com.percussion.rest.workflows.WorkflowTransitionWrite;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.service.IPSSteppedWorkflowService;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class WorkflowsAdaptorTransitionActionTest {

  private static final String ACTION_A =
      "Java/global/percussion/extensions/general/perc_LockLocalContent";
  private static final String ACTION_B =
      "Java/global/percussion/extensions/general/sys_TouchParentItems";

  private IPSWorkflowService workflowService;
  private IPSSteppedWorkflowService stepped;
  private WorkflowsAdaptor adaptor;
  private final AtomicLong ids = new AtomicLong(900);

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "Admin");
    workflowService = mock(IPSWorkflowService.class);
    stepped = mock(IPSSteppedWorkflowService.class);
    when(workflowService.createTransition(any(), any()))
        .thenAnswer(
            inv -> {
              PSTransition created = new PSTransition();
              created.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_TRANSITION, ids.incrementAndGet()));
              IPSGuid stateId = inv.getArgument(1);
              created.setStateId(stateId.longValue());
              created.setWorkflowId(7);
              return created;
            });
    adaptor =
        new WorkflowsAdaptor(
            mock(IPSContentDesignWs.class),
            workflowService,
            mock(IPSContentMgr.class),
            () -> true,
            stepped);
    adaptor.setExtensionService(extensionServiceWith(ACTION_A, ACTION_B));
  }

  @AfterEach
  void tearDown() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void graphReadsBackRegularAndAgingActionsAndListsRegisteredActions() {
    PSState draft = state(1, "Draft");
    PSState review = state(2, "Review");
    PSTransition submit = transition("Submit", 2);
    submit.setTransitionAction(ACTION_A);
    draft.addTransition(submit);
    PSAgingTransition aging = aging(2, "Aging 15", 15);
    aging.setTransitionAction(ACTION_B);
    draft.addAgingTransition(aging);
    PSWorkflow wf = workflow("Nightly QA", draft, review);
    stub(wf, false);

    WorkflowGraph graph = adaptor.getWorkflowGraph(null, "Nightly QA");

    assertEquals(List.of(ACTION_A, ACTION_B), graph.getTransitionActions());
    assertEquals(2, graph.getEdges().size());
    WorkflowGraph.Edge regular =
        graph.getEdges().stream().filter(e -> !e.isAging()).findFirst().orElseThrow();
    WorkflowGraph.Edge agingEdge =
        graph.getEdges().stream().filter(WorkflowGraph.Edge::isAging).findFirst().orElseThrow();
    assertEquals(ACTION_A, regular.getTransitionAction());
    assertEquals(ACTION_B, agingEdge.getTransitionAction());
  }

  @Test
  void createTransitionPersistsRegisteredActionAndReadsItBack() {
    PSWorkflow wf =
        workflow("Nightly QA", state(1, "Draft"), state(2, "Review"));
    stub(wf, false);

    WorkflowTransitionWrite body = body("Draft", "Review", "Send");
    body.setTransitionAction(ACTION_A);
    WorkflowGraph graph = adaptor.createWorkflowTransition(null, "Nightly QA", body);

    PSState draft = wf.getStates().get(0);
    assertEquals(ACTION_A, draft.getTransitions().get(0).getTransitionAction());
    assertEquals(ACTION_A, graph.getEdges().get(0).getTransitionAction());
    assertEquals(List.of(ACTION_A, ACTION_B), graph.getTransitionActions());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void createTransitionAllowsBlankActionAndRejectsUnknownAction() {
    PSWorkflow wf = workflow("Nightly QA", state(1, "Draft"), state(2, "Review"));
    stub(wf, false);

    WorkflowTransitionWrite unknown = body("Draft", "Review", "Send");
    unknown.setTransitionAction("Java/global/not-registered");
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.createWorkflowTransition(null, "Nightly QA", unknown));
    verify(workflowService, never()).saveWorkflow(wf);
    verify(workflowService, never()).createTransition(any(), any());

    WorkflowTransitionWrite blank = body("Draft", "Review", "Send");
    blank.setTransitionAction("   ");
    WorkflowGraph graph = adaptor.createWorkflowTransition(null, "Nightly QA", blank);
    assertNull(wf.getStates().get(0).getTransitions().get(0).getTransitionAction());
    assertNull(graph.getEdges().get(0).getTransitionAction());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void updateTransitionSetsClearsAndKeepsActionWhenOmitted() {
    PSState draft = state(1, "Draft");
    PSState review = state(2, "Review");
    PSTransition submit = transition("Submit", 2);
    submit.setTransitionAction(ACTION_A);
    draft.addTransition(submit);
    PSWorkflow wf = workflow("Nightly QA", draft, review);
    stub(wf, false);

    WorkflowTransitionWrite change = body(null, "Review", "Submit");
    change.setTransitionAction(ACTION_B);
    adaptor.updateWorkflowTransition(null, "Nightly QA", "Draft", "Submit", "Review", change);
    assertEquals(ACTION_B, draft.getTransitions().get(0).getTransitionAction());

    WorkflowTransitionWrite omitted = body(null, "Review", "Submit");
    adaptor.updateWorkflowTransition(null, "Nightly QA", "Draft", "Submit", "Review", omitted);
    assertEquals(ACTION_B, draft.getTransitions().get(0).getTransitionAction());

    WorkflowTransitionWrite clear = body(null, "Review", "Submit");
    clear.setTransitionAction("");
    WorkflowGraph graph =
        adaptor.updateWorkflowTransition(null, "Nightly QA", "Draft", "Submit", "Review", clear);
    assertNull(draft.getTransitions().get(0).getTransitionAction());
    assertNull(graph.getEdges().get(0).getTransitionAction());
  }

  @Test
  void updateTransitionRejectsUnknownActionWithoutChangingOrSaving() {
    PSState draft = state(1, "Draft");
    PSState review = state(2, "Review");
    PSTransition submit = transition("Submit", 2);
    submit.setTransitionAction(ACTION_A);
    draft.addTransition(submit);
    PSWorkflow wf = workflow("Nightly QA", draft, review);
    stub(wf, false);

    WorkflowTransitionWrite unknown = body(null, "Review", "Submit");
    unknown.setTransitionAction("not-registered");
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.updateWorkflowTransition(
                null, "Nightly QA", "Draft", "Submit", "Review", unknown));
    assertEquals(ACTION_A, draft.getTransitions().get(0).getTransitionAction());
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void agingCreatePersistsActionForAbsoluteRepeatedAndSystemField() {
    PSWorkflow wf = workflow("Nightly QA", state(1, "Draft"), state(2, "Review"));
    stub(wf, false);

    WorkflowAgingTransitionWrite absolute = agingBody("Draft", "Review", 15);
    absolute.setTransitionAction(ACTION_A);
    adaptor.createAbsoluteAgingTransition(null, "Nightly QA", absolute);

    WorkflowAgingTransitionWrite repeated = agingBody("Draft", "Review", 30);
    repeated.setType("REPEATED");
    repeated.setTransitionAction(ACTION_B);
    adaptor.createAbsoluteAgingTransition(null, "Nightly QA", repeated);

    WorkflowAgingTransitionWrite system = new WorkflowAgingTransitionWrite();
    system.setFrom("Draft");
    system.setTo("Review");
    system.setType("SYSTEM_FIELD");
    system.setSystemField("CONTENTSTARTDATE");
    system.setTransitionAction(ACTION_A);
    WorkflowGraph graph = adaptor.createAbsoluteAgingTransition(null, "Nightly QA", system);

    PSState draft = wf.getStates().get(0);
    assertEquals(3, draft.getAgingTransitions().size());
    assertEquals(ACTION_A, draft.getAgingTransitions().get(0).getTransitionAction());
    assertEquals(ACTION_B, draft.getAgingTransitions().get(1).getTransitionAction());
    assertEquals(ACTION_A, draft.getAgingTransitions().get(2).getTransitionAction());
    assertEquals(3, graph.getEdges().size());
    for (WorkflowGraph.Edge edge : graph.getEdges()) {
      assertTrue(edge.isAging());
      assertTrue(
          ACTION_A.equals(edge.getTransitionAction())
              || ACTION_B.equals(edge.getTransitionAction()));
    }
  }

  @Test
  void agingCreateRejectsUnknownActionWithoutSaving() {
    PSWorkflow wf = workflow("Nightly QA", state(1, "Draft"), state(2, "Review"));
    stub(wf, false);

    WorkflowAgingTransitionWrite body = agingBody("Draft", "Review", 15);
    body.setTransitionAction("not-registered");
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.createAbsoluteAgingTransition(null, "Nightly QA", body));
    assertTrue(wf.getStates().get(0).getAgingTransitions().isEmpty());
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void updateTransitionActionSetsAndClearsOnRegularAndAgingEdges() {
    PSState draft = state(1, "Draft");
    PSState review = state(2, "Review");
    draft.addTransition(transition("Submit", 2));
    draft.addAgingTransition(aging(2, "Aging 15", 15));
    PSWorkflow wf = workflow("Nightly QA", draft, review);
    stub(wf, false);

    WorkflowGraph afterRegular =
        adaptor.updateTransitionAction(null, "Nightly QA", "Draft", "Submit", "Review", ACTION_A);
    assertEquals(ACTION_A, draft.getTransitions().get(0).getTransitionAction());
    assertEquals(ACTION_A, afterRegular.getEdges().get(0).getTransitionAction());

    WorkflowGraph afterAging =
        adaptor.updateTransitionAction(null, "Nightly QA", "Draft", "Aging 15", "Review", ACTION_B);
    assertEquals(ACTION_B, draft.getAgingTransitions().get(0).getTransitionAction());
    WorkflowGraph.Edge agingEdge =
        afterAging.getEdges().stream().filter(WorkflowGraph.Edge::isAging).findFirst().orElseThrow();
    assertEquals(ACTION_B, agingEdge.getTransitionAction());

    adaptor.updateTransitionAction(null, "Nightly QA", "Draft", "Submit", "Review", "");
    adaptor.updateTransitionAction(null, "Nightly QA", "Draft", "Aging 15", "Review", "  ");
    assertNull(draft.getTransitions().get(0).getTransitionAction());
    assertNull(draft.getAgingTransitions().get(0).getTransitionAction());
    verify(workflowService, times(4)).saveWorkflow(wf);
  }

  @Test
  void updateTransitionActionRejectsUnknownPackagedMissingAndAmbiguous() {
    PSState draft = state(1, "Draft");
    draft.addTransition(transition("Submit", 2));
    PSWorkflow wf = workflow("Nightly QA", draft, state(2, "Review"));
    stub(wf, false);

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateTransitionAction(null, "Nightly QA", "Draft", "Submit", null, "bad"));
    verify(workflowService, never()).saveWorkflow(wf);

    WebApplicationException missingTransition =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.updateTransitionAction(
                    null, "Nightly QA", "Draft", "Missing", null, ACTION_A));
    assertEquals(404, missingTransition.getResponse().getStatus());

    WebApplicationException missingWorkflow =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.updateTransitionAction(
                    null, "Nope", "Draft", "Submit", null, ACTION_A));
    assertEquals(404, missingWorkflow.getResponse().getStatus());

    PSWorkflow packaged =
        workflow("Simple Workflow", state(1, "Draft"), state(2, "Review"));
    stub(packaged, false);
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.updateTransitionAction(
                    null, "Simple Workflow", "Draft", "Submit", null, ACTION_A));
    assertEquals(403, forbidden.getResponse().getStatus());
    verify(workflowService, never()).saveWorkflow(packaged);

    PSState ambiguousDraft = state(1, "Draft");
    ambiguousDraft.addTransition(transition("Submit", 2));
    ambiguousDraft.addTransition(transition("Submit", 3));
    PSWorkflow ambiguous = workflow("Ambiguous WF", ambiguousDraft, state(2, "Review"), state(3, "Live"));
    stub(ambiguous, false);
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.updateTransitionAction(
                null, "Ambiguous WF", "Draft", "Submit", null, ACTION_A));
    verify(workflowService, never()).saveWorkflow(ambiguous);
  }

  private static IPSExtensionService extensionServiceWith(String... fqns) throws Exception {
    IPSExtensionService service = mock(IPSExtensionService.class);
    List<PSExtensionRef> refs = new ArrayList<>();
    for (String fqn : fqns) {
      refs.add(
          new PSExtensionRef(
              "Java",
              "global/percussion/extensions/general/",
              fqn.substring(fqn.lastIndexOf('/') + 1)));
    }
    when(service.getExtensionNames(
            eq("Java"), isNull(), eq(IPSWorkflowAction.class.getName()), isNull()))
        .thenAnswer(inv -> refs.iterator());
    return service;
  }

  private static WorkflowTransitionWrite body(String from, String to, String label) {
    WorkflowTransitionWrite body = new WorkflowTransitionWrite();
    body.setFrom(from);
    body.setTo(to);
    body.setLabel(label);
    return body;
  }

  private static WorkflowAgingTransitionWrite agingBody(String from, String to, long minutes) {
    WorkflowAgingTransitionWrite body = new WorkflowAgingTransitionWrite();
    body.setFrom(from);
    body.setTo(to);
    body.setIntervalMinutes(minutes);
    return body;
  }

  private void stub(PSWorkflow wf, boolean defaultWorkflow) {
    when(workflowService.findWorkflowsByName(wf.getName())).thenReturn(List.of(wf));
    PSUiWorkflow ui = new PSUiWorkflow();
    ui.setDefaultWorkflow(defaultWorkflow);
    when(stepped.getWorkflow(wf.getName())).thenReturn(ui);
  }

  private static PSWorkflow workflow(String name, PSState... states) {
    PSWorkflow wf = mock(PSWorkflow.class);
    when(wf.getName()).thenReturn(name);
    when(wf.getStates()).thenReturn(List.of(states));
    when(wf.getGUID()).thenReturn(new PSGuid(PSTypeEnum.WORKFLOW, 7));
    return wf;
  }

  private static PSState state(long id, String name) {
    PSState state = new PSState();
    state.setStateId(id);
    state.setName(name);
    state.setWorkflowId(7);
    return state;
  }

  private static PSTransition transition(String label, long toState) {
    PSTransition transition = new PSTransition();
    transition.setLabel(label);
    transition.setTrigger(label);
    transition.setToState(toState);
    return transition;
  }

  private static PSAgingTransition aging(long toState, String label, long minutes) {
    PSAgingTransition aging = new PSAgingTransition();
    aging.setLabel(label);
    aging.setTrigger(label);
    aging.setToState(toState);
    aging.setInterval(minutes);
    return aging;
  }
}
