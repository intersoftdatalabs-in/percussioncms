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
package com.percussion.workflow.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.workflow.data.PSState;
import com.percussion.share.data.PSEnumVals;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.data.PSUiWorkflowList;
import com.percussion.workflow.service.IPSSteppedWorkflowService;
import com.percussion.workflow.service.impl.PSSteppedWorkflowRestService;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSSteppedWorkflowRestService} (issue #9129): REST operations delegate
 * to the workflow service, strip surrounding double quotes from path parameters, wrap workflow
 * metadata in {@link PSUiWorkflowList}, and build the state choices map from state GUIDs.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSSteppedWorkflowRestServiceTest {

  @Mock private IPSSteppedWorkflowService service;

  private PSSteppedWorkflowRestService restService;

  @BeforeEach
  void setUp() {
    restService = new PSSteppedWorkflowRestService(service);
  }

  private static PSState state(String name, long guidValue) {
    PSState state = org.mockito.Mockito.mock(PSState.class);
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(state.getName()).thenReturn(name);
    when(state.getGUID()).thenReturn(guid);
    when(guid.longValue()).thenReturn(guidValue);
    return state;
  }

  @Test
  void getWorkflowDelegates() {
    PSUiWorkflow workflow = new PSUiWorkflow("Default", List.of());
    when(service.getWorkflow("Default")).thenReturn(workflow);

    assertSame(workflow, restService.getWorflow("Default"));
  }

  @Test
  void getWorkflowListDelegates() {
    PSEnumVals list = new PSEnumVals();
    list.addEntry("Default", "Default");
    when(service.getWorkflowList()).thenReturn(list);

    assertSame(list, restService.getWorflowList());
  }

  @Test
  void getWorkflowMetadataListWrapsInWorkflowList() {
    when(service.getWorkflowMetadataList())
        .thenReturn(List.of(new PSUiWorkflow("A", List.of()), new PSUiWorkflow("B", List.of())));

    List<PSUiWorkflow> result = restService.getWorflowMetadataList();

    assertInstanceOf(PSUiWorkflowList.class, result);
    assertEquals(2, result.size());
  }

  @Test
  void getDefaultWorkflowMetadataDelegates() {
    PSEnumVals metadata = new PSEnumVals();
    when(service.getDefaultWorkflowMetadata()).thenReturn(metadata);

    assertSame(metadata, restService.getDefaultWorkflowMetadata());
  }

  @Test
  void createWorkflowStripsQuotesFromWorkflowName() throws Exception {
    PSUiWorkflow workflow = new PSUiWorkflow("My Workflow", List.of());
    when(service.createWorkflow("My Workflow", workflow)).thenReturn(workflow);

    assertSame(workflow, restService.createWorflow("\"My Workflow\"", workflow));
  }

  @Test
  void createWorkflowWrapsUnreadableNameFailure() {
    assertThrows(WebApplicationException.class, () -> restService.createWorflow(null, new PSUiWorkflow()));
  }

  @Test
  void updateWorkflowStripsQuotesFromWorkflowName() throws Exception {
    PSUiWorkflow workflow = new PSUiWorkflow("My Workflow", List.of());
    when(service.updateWorkflow("My Workflow", workflow)).thenReturn(workflow);

    assertSame(workflow, restService.updateWorkflow("\"My Workflow\"", workflow));
  }

  @Test
  void deleteWorkflowDelegates() throws Exception {
    restService.deleteWorkflow("Default");

    verify(service).deleteWorkflow("Default");
  }

  @Test
  void createStepStripsQuotesFromWorkflowAndStepNames() throws Exception {
    PSUiWorkflow workflow = new PSUiWorkflow("My Workflow", List.of());
    when(service.createStep("My Workflow", "Review Step", workflow)).thenReturn(workflow);

    assertSame(
        workflow, restService.createStep("\"My Workflow\"", "\"Review Step\"", workflow));
  }

  @Test
  void updateStepStripsQuotesFromWorkflowAndStepNames() throws Exception {
    PSUiWorkflow workflow = new PSUiWorkflow("My Workflow", List.of());
    when(service.updateStep("My Workflow", "Review Step", workflow)).thenReturn(workflow);

    assertSame(
        workflow, restService.updateStep("\"My Workflow\"", "\"Review Step\"", workflow));
  }

  @Test
  void deleteStepDelegates() throws Exception {
    PSUiWorkflow workflow = new PSUiWorkflow("My Workflow", List.of());
    when(service.deleteStep("My Workflow", "Review Step")).thenReturn(workflow);

    assertSame(workflow, restService.deleteStep("My Workflow", "Review Step"));
  }

  @Test
  void getStatesChoicesMapsStateNamesToGuidValues() {
    PSState draft = state("Draft", 101L);
    PSState live = state("Live", 102L);
    when(service.getStates("Default")).thenReturn(List.of(draft, live));

    PSEnumVals choices = restService.getStatesChoices("Default");

    assertEquals(2, choices.getEntries().size());
    assertEquals("Draft", choices.getEntries().get(0).getValue());
    assertEquals("101", choices.getEntries().get(0).getDisplayValue());
    assertEquals("Live", choices.getEntries().get(1).getValue());
    assertEquals("102", choices.getEntries().get(1).getDisplayValue());
  }

  @Test
  void getStatesChoicesFallsBackToFirstWorkflowWhenStatesMissing() {
    PSState draft = state("Draft", 101L);
    PSEnumVals workflows = new PSEnumVals();
    workflows.addEntry("Default", "Default");
    when(service.getStates("Unknown")).thenReturn(null);
    when(service.getWorkflowList()).thenReturn(workflows);
    when(service.getStates("Default")).thenReturn(List.of(draft));

    PSEnumVals choices = restService.getStatesChoices("Unknown");

    assertEquals(1, choices.getEntries().size());
    assertEquals("Draft", choices.getEntries().get(0).getValue());
  }

  @Test
  void getStatesChoicesRejectsBlankWorkflowName() {
    assertThrows(WebApplicationException.class, () -> restService.getStatesChoices(" "));
  }

  @Test
  void getStatesChoicesReturnsEmptyChoicesWhenNoStatesAvailable() {
    when(service.getStates("Empty")).thenReturn(null);
    PSEnumVals workflows = new PSEnumVals();
    workflows.addEntry("Default", "Default");
    when(service.getWorkflowList()).thenReturn(workflows);
    when(service.getStates("Default")).thenReturn(null);

    PSEnumVals choices = restService.getStatesChoices("Empty");

    assertTrue(choices.getEntries().isEmpty());
  }
}
