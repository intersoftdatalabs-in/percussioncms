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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.workflows.WorkflowNotificationDef;
import com.percussion.rest.workflows.WorkflowNotificationDefList;
import com.percussion.rest.workflows.WorkflowNotificationDefWrite;
import com.percussion.rest.workflows.WorkflowTransitionNotificationList;
import com.percussion.rest.workflows.WorkflowTransitionNotificationWrite;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSNotification;
import com.percussion.services.workflow.data.PSNotification.PSStateRoleRecipientTypeEnum;
import com.percussion.services.workflow.data.PSNotificationDef;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.service.IPSSteppedWorkflowService;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Slice 81: notification definition CRUD and transition assignment writes. */
@Tag("UnitTest")
class WorkflowsAdaptorNotificationTest {

  private IPSWorkflowService workflowService;
  private IPSSteppedWorkflowService stepped;
  private WorkflowsAdaptor adaptor;

  @BeforeEach
  void setUp() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "Admin");
    workflowService = mock(IPSWorkflowService.class);
    stepped = mock(IPSSteppedWorkflowService.class);
    adaptor =
        new WorkflowsAdaptor(
            mock(IPSContentDesignWs.class),
            workflowService,
            mock(IPSContentMgr.class),
            () -> true,
            stepped);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void listDefsSortsByDescriptionThenId() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(9L, "Zeta", "z", "body"));
    wf.addNotificationDef(def(3L, "alpha", "a", "body"));
    stub(wf);

    WorkflowNotificationDefList list = adaptor.listNotificationDefs(null, "Nightly QA");

    assertEquals(2, list.getNotifications().size());
    assertEquals(3L, list.getNotifications().get(0).getNotificationId());
    assertEquals(9L, list.getNotifications().get(1).getNotificationId());
  }

  @Test
  void createAllocatesIdAndSaves() {
    PSWorkflow wf = workflow("Nightly QA");
    stub(wf);
    adaptor.setNotificationIdFactory(() -> 41L);

    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("  Submitted for review  ");
    body.setBody(" Please review ");
    body.setDescription(" Notify editors ");

    WorkflowNotificationDef created = adaptor.createNotificationDef(null, "Nightly QA", body);

    assertEquals(41L, created.getNotificationId());
    assertEquals("Submitted for review", created.getSubject());
    assertEquals("Please review", created.getBody());
    assertEquals("Notify editors", created.getDescription());
    assertEquals(1, wf.getNotificationDefs().size());
    assertEquals(41L, wf.getNotificationDefs().get(0).getGUID().longValue());
    assertEquals(wf.getGUID().longValue(), wf.getNotificationDefs().get(0).getWorkflowId());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void createRejectsBlankSubjectAndDuplicateId() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(41L, "taken", "s", "b"));
    stub(wf);
    adaptor.setNotificationIdFactory(() -> 41L);

    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject(" ");
    IllegalArgumentException blank =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.createNotificationDef(null, "Nightly QA", body));
    assertTrue(blank.getMessage().toLowerCase().contains("subject"));

    body.setSubject("OK");
    WebApplicationException dup =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.createNotificationDef(null, "Nightly QA", body));
    assertEquals(409, dup.getResponse().getStatus());
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void createOnPackagedWorkflowIs403() {
    PSWorkflow wf = workflow("Simple Workflow");
    stub(wf);
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Subject");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.createNotificationDef(null, "Simple Workflow", body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void updateKeepsNullFieldsAndClearsEmpty() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(5L, "Keep me", "Old subject", "Old body"));
    stub(wf);

    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("New subject");
    WorkflowNotificationDef updated = adaptor.updateNotificationDef(null, "Nightly QA", 5L, body);

    assertEquals("New subject", updated.getSubject());
    assertEquals("Old body", updated.getBody());
    assertEquals("Keep me", updated.getDescription());

    body.setBody("");
    body.setDescription("");
    WorkflowNotificationDef cleared = adaptor.updateNotificationDef(null, "Nightly QA", 5L, body);
    assertNull(cleared.getBody());
    assertNull(cleared.getDescription(), "an empty description clears the stored text");
    verify(workflowService, org.mockito.Mockito.times(2)).saveWorkflow(wf);

    body.setDescription(null);
    WorkflowNotificationDef kept = adaptor.updateNotificationDef(null, "Nightly QA", 5L, body);
    assertNull(kept.getDescription(), "a null description after clearing keeps the empty value");
    verify(workflowService, org.mockito.Mockito.times(3)).saveWorkflow(wf);
  }

  @Test
  void updateMissingDefIs404() {
    PSWorkflow wf = workflow("Nightly QA");
    stub(wf);
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Subject");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateNotificationDef(null, "Nightly QA", 77L, body));
    assertEquals(404, ex.getResponse().getStatus());
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void deleteDetachesAttachmentsOnEveryTransition() {
    PSWorkflow wf = workflow("Nightly QA");
    PSNotificationDef doomed = def(5L, "doomed", "s", "b");
    PSNotificationDef kept = def(6L, "kept", "s2", "b2");
    wf.addNotificationDef(doomed);
    wf.addNotificationDef(kept);
    PSTransition submit = transition("Submit", 2);
    submit.addNotification(notification(100L, 5L));
    submit.addNotification(notification(101L, 6L));
    wf.getStates().get(0).addTransition(submit);
    PSTransition reject = transition("Reject", 3);
    reject.addNotification(notification(102L, 5L));
    wf.getStates().get(0).addTransition(reject);
    stub(wf);

    adaptor.deleteNotificationDef(null, "Nightly QA", 5L);

    assertEquals(1, wf.getNotificationDefs().size());
    assertEquals(6L, wf.getNotificationDefs().get(0).getGUID().longValue());
    assertEquals(1, wf.getStates().get(0).getTransitions().get(0).getNotifications().size());
    assertEquals(
        6L,
        wf.getStates().get(0).getTransitions().get(0).getNotifications().get(0).getNotificationId());
    assertEquals(0, wf.getStates().get(0).getTransitions().get(1).getNotifications().size());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void deleteDetachesAttachmentsOnAgingTransitionsToo() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(5L, "doomed", "s", "b"));
    PSState draft = wf.getStates().get(0);
    PSAgingTransition expire = new PSAgingTransition();
    expire.setLabel("Expire");
    expire.setTrigger("Expire");
    expire.setToState(3L);
    expire.setWorkflowId(7L);
    expire.setStateId(1L);
    expire.setInterval(60L);
    expire.addNotification(notification(300L, 5L));
    draft.addAgingTransition(expire);
    assertEquals(
        1,
        draft.getAgingTransitions().get(0).getNotifications().size(),
        "aging transition stores the attachment before the delete");
    stub(wf);

    adaptor.deleteNotificationDef(null, "Nightly QA", 5L);

    assertEquals(0, wf.getNotificationDefs().size());
    assertEquals(1, draft.getAgingTransitions().size(), "the aging transition itself stays");
    assertEquals(
        0,
        draft.getAgingTransitions().get(0).getNotifications().size(),
        "the deleted definition is detached from the aging transition");
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void descriptionOverColumnLengthIs400AndDoesNotSave() {
    PSWorkflow wf = workflow("Nightly QA");
    stub(wf);
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Subject");
    body.setDescription("x".repeat(WorkflowsAdaptor.NOTIFICATION_DESCRIPTION_MAX_LENGTH + 1));

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.createNotificationDef(null, "Nightly QA", body));
    assertTrue(ex.getMessage().toLowerCase().contains("description"));
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void addressListOverColumnLengthIs400AndDoesNotSave() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(5L, "Notify editors", "s", "b"));
    PSTransition submit = transition("Submit", 2);
    wf.getStates().get(0).addTransition(submit);
    stub(wf);

    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    body.setNotificationId(5L);
    List<String> longList = new ArrayList<>();
    for (int i = 0; i < 120; i++) {
      longList.add("recipient" + i + "@example.com");
    }
    body.setRecipients(longList);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.setTransitionNotification(
                    null, "Nightly QA", "Draft", "Submit", "Review", body));
    assertTrue(ex.getMessage().toLowerCase().contains("recipients"));
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void setTransitionNotificationCreatesAndCleansRecipients() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(5L, "Notify editors", "s", "b"));
    PSTransition submit = transition("Submit", 2);
    wf.getStates().get(0).addTransition(submit);
    stub(wf);
    PSNotification created = notification(200L, 0L);
    when(workflowService.createNotification(any(), any())).thenReturn(created);

    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    body.setNotificationId(5L);
    body.setStateRoleRecipientType("to-and-from-state-recipients");
    body.setRecipients(Arrays.asList(" a@example.com ", "A@example.com", " "));
    body.setCcRecipients(List.of("cc@example.com"));

    WorkflowTransitionNotificationList list =
        adaptor.setTransitionNotification(null, "Nightly QA", "Draft", "Submit", "Review", body);

    assertEquals(1, list.getNotifications().size());
    assertEquals(5L, list.getNotifications().get(0).getNotificationId());
    assertEquals("TO_AND_FROM_STATE_RECIPIENTS", list.getNotifications().get(0).getStateRoleRecipientType());
    assertEquals(List.of("a@example.com"), list.getNotifications().get(0).getRecipients());
    assertEquals(List.of("cc@example.com"), list.getNotifications().get(0).getCcRecipients());
    assertEquals("Draft", list.getFrom());
    assertEquals("Submit", list.getLabel());
    assertEquals("Review", list.getTo());
    assertEquals(5L, wf.getStates().get(0).getTransitions().get(0).getNotifications().get(0).getNotificationId());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void setTransitionNotificationUpdatesExistingAttachment() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(5L, "Notify editors", "s", "b"));
    PSTransition submit = transition("Submit", 2);
    PSNotification existing = notification(200L, 5L);
    existing.setStateRoleRecipientType(PSStateRoleRecipientTypeEnum.NO_STATE_RECIPIENTS);
    existing.setRecipients(List.of("old@example.com"));
    submit.addNotification(existing);
    wf.getStates().get(0).addTransition(submit);
    stub(wf);

    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    body.setNotificationId(5L);
    body.setRecipients(List.of("new@example.com"));

    WorkflowTransitionNotificationList list =
        adaptor.setTransitionNotification(null, "Nightly QA", "Draft", "Submit", "Review", body);

    assertEquals(1, list.getNotifications().size());
    assertEquals(List.of("new@example.com"), list.getNotifications().get(0).getRecipients());
    assertEquals(0, list.getNotifications().get(0).getCcRecipients().size());
    verify(workflowService, never()).createNotification(any(), any());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void setTransitionNotificationRejectsUnknownDefinitionAndType() {
    PSWorkflow wf = workflow("Nightly QA");
    PSTransition submit = transition("Submit", 2);
    wf.getStates().get(0).addTransition(submit);
    stub(wf);

    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    body.setNotificationId(5L);
    WebApplicationException missing =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.setTransitionNotification(
                    null, "Nightly QA", "Draft", "Submit", "Review", body));
    assertEquals(404, missing.getResponse().getStatus());

    wf.addNotificationDef(def(5L, "Notify editors", "s", "b"));
    body.setStateRoleRecipientType("everyone");
    IllegalArgumentException badType =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.setTransitionNotification(
                    null, "Nightly QA", "Draft", "Submit", "Review", body));
    assertTrue(badType.getMessage().contains("stateRoleRecipientType"));
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void removeTransitionNotificationKeepsOtherAttachments() {
    PSWorkflow wf = workflow("Nightly QA");
    wf.addNotificationDef(def(5L, "one", "s", "b"));
    wf.addNotificationDef(def(6L, "two", "s2", "b2"));
    PSTransition submit = transition("Submit", 2);
    submit.addNotification(notification(200L, 5L));
    submit.addNotification(notification(201L, 6L));
    wf.getStates().get(0).addTransition(submit);
    stub(wf);

    WorkflowTransitionNotificationList list =
        adaptor.removeTransitionNotification(null, "Nightly QA", "Draft", "Submit", "Review", 5L);

    assertEquals(1, list.getNotifications().size());
    assertEquals(6L, list.getNotifications().get(0).getNotificationId());
    assertEquals(2, wf.getNotificationDefs().size());
    verify(workflowService).saveWorkflow(wf);
  }

  @Test
  void removeMissingAttachmentIs404AndDoesNotSave() {
    PSWorkflow wf = workflow("Nightly QA");
    PSTransition submit = transition("Submit", 2);
    wf.getStates().get(0).addTransition(submit);
    stub(wf);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.removeTransitionNotification(
                    null, "Nightly QA", "Draft", "Submit", "Review", 5L));
    assertEquals(404, ex.getResponse().getStatus());
    verify(workflowService, never()).saveWorkflow(wf);
  }

  @Test
  void missingWorkflowIs404() {
    when(workflowService.findWorkflowsByName("Missing")).thenReturn(List.of());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.listNotificationDefs(null, "Missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  private void stub(PSWorkflow wf) {
    when(workflowService.findWorkflowsByName(wf.getName())).thenReturn(List.of(wf));
    PSUiWorkflow ui = new PSUiWorkflow();
    ui.setDefaultWorkflow(false);
    when(stepped.getWorkflow(wf.getName())).thenReturn(ui);
  }

  private static PSWorkflow workflow(String name) {
    PSWorkflow wf = new PSWorkflow();
    wf.setGUID(new PSGuid(PSTypeEnum.WORKFLOW, 7L));
    wf.setName(name);
    List<PSState> states = new ArrayList<>();
    states.add(state(1L, "Draft"));
    states.add(state(2L, "Review"));
    states.add(state(3L, "Archive"));
    wf.setStates(states);
    return wf;
  }

  private static PSState state(long id, String name) {
    PSState state = new PSState();
    state.setStateId(id);
    state.setName(name);
    state.setWorkflowId(7L);
    return state;
  }

  private static PSTransition transition(String label, long toState) {
    PSTransition transition = new PSTransition();
    transition.setLabel(label);
    transition.setTrigger(label);
    transition.setToState(toState);
    transition.setWorkflowId(7L);
    transition.setStateId(1L);
    return transition;
  }

  private static PSNotificationDef def(long id, String description, String subject, String body) {
    PSNotificationDef def = new PSNotificationDef();
    def.setWorkflowId(7L);
    def.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_NOTIFICATION, id));
    def.setDescription(description);
    def.setSubject(subject);
    def.setBody(body);
    return def;
  }

  private static PSNotification notification(long id, long notificationId) {
    PSNotification notification = new PSNotification();
    notification.setGUID(new PSGuid(PSTypeEnum.WORKFLOW_NOTIFICATION, id));
    notification.setNotificationId(notificationId);
    notification.setWorkflowId(7L);
    notification.setTransitionId(1L);
    return notification;
  }
}
