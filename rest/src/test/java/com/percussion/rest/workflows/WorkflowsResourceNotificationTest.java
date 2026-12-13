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

package com.percussion.rest.workflows;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Slice 81: notification definition CRUD and transition assignment delegation. */
@Tag("UnitTest")
public class WorkflowsResourceNotificationTest {

  private IWorkflowsAdaptor adaptor;
  private WorkflowsResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IWorkflowsAdaptor.class);
    resource = new WorkflowsResource(adaptor);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    resource.setUriInfo(uriInfo);
  }

  @Test
  public void listDefsDelegatesAndNeverReturnsNull() {
    WorkflowNotificationDef def = def(11L, "Notify editors", "Submitted", "Hello");
    WorkflowNotificationDefList list = new WorkflowNotificationDefList();
    list.setNotifications(List.of(def));
    when(adaptor.listNotificationDefs(any(), eq("Nightly QA"))).thenReturn(list);

    WorkflowNotificationDefList out = resource.listNotificationDefs("Nightly QA");
    assertEquals(1, out.getNotifications().size());
    assertEquals(11L, out.getNotifications().get(0).getNotificationId());

    when(adaptor.listNotificationDefs(any(), eq("Empty"))).thenReturn(null);
    assertEquals(0, resource.listNotificationDefs("Empty").getNotifications().size());
  }

  @Test
  public void createRejectsBlankSubjectWithoutCallingAdaptor() {
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject(" ");

    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.createNotificationDef("Nightly QA", body))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class, () -> resource.createNotificationDef("Nightly QA", null))
            .getResponse()
            .getStatus());
    verify(adaptor, never()).createNotificationDef(any(), any(), any());
  }

  @Test
  public void createDelegatesValidBody() {
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Submitted for review");
    body.setBody("Please review");
    body.setDescription("Notify editors");
    WorkflowNotificationDef created = def(21L, "Notify editors", "Submitted for review", "Please review");
    when(adaptor.createNotificationDef(any(), eq("Nightly QA"), eq(body))).thenReturn(created);

    WorkflowNotificationDef out = resource.createNotificationDef("Nightly QA", body);
    assertSame(created, out);
    verify(adaptor).createNotificationDef(any(), eq("Nightly QA"), eq(body));
  }

  @Test
  public void updateRejectsBadIdAndBlankSubject() {
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Subject");

    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateNotificationDef("Nightly QA", "abc", body))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateNotificationDef("Nightly QA", "0", body))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateNotificationDef("Nightly QA", "5", null))
            .getResponse()
            .getStatus());
    body.setSubject("");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateNotificationDef("Nightly QA", "5", body))
            .getResponse()
            .getStatus());
    verify(adaptor, never()).updateNotificationDef(any(), any(), anyLong(), any());
  }

  @Test
  public void updateAndDeleteDelegateParsedId() {
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Subject");
    WorkflowNotificationDef updated = def(5L, "Desc", "Subject", "Body");
    when(adaptor.updateNotificationDef(any(), eq("Nightly QA"), eq(5L), eq(body)))
        .thenReturn(updated);

    assertSame(updated, resource.updateNotificationDef("Nightly QA", "5", body));
    resource.deleteNotificationDef("Nightly QA", "5");

    verify(adaptor).updateNotificationDef(any(), eq("Nightly QA"), eq(5L), eq(body));
    verify(adaptor).deleteNotificationDef(any(), eq("Nightly QA"), eq(5L));
  }

  @Test
  public void listTransitionNotificationsRequiresFromAndLabel() {
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.listTransitionNotifications("Nightly QA", " ", "Submit", "Review"))
            .getResponse()
            .getStatus());
    verify(adaptor, never())
        .listTransitionNotifications(any(), any(), any(), any(), any());
  }

  @Test
  public void setTransitionNotificationRequiresDefinitionId() {
    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () ->
                    resource.setTransitionNotification(
                        "Nightly QA", "Draft", "Submit", "Review", body))
            .getResponse()
            .getStatus());
    body.setNotificationId(0L);
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () ->
                    resource.setTransitionNotification(
                        "Nightly QA", "Draft", "Submit", "Review", body))
            .getResponse()
            .getStatus());
    verify(adaptor, never())
        .setTransitionNotification(any(), any(), any(), any(), any(), any());
  }

  @Test
  public void transitionNotificationWritesDelegate() {
    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    body.setNotificationId(7L);
    body.setStateRoleRecipientType("TO_STATE_RECIPIENTS");
    WorkflowTransitionNotificationList written = new WorkflowTransitionNotificationList();
    when(adaptor.setTransitionNotification(
            any(), eq("Nightly QA"), eq("Draft"), eq("Submit"), eq("Review"), eq(body)))
        .thenReturn(written);
    when(adaptor.removeTransitionNotification(
            any(), eq("Nightly QA"), eq("Draft"), eq("Submit"), eq("Review"), eq(7L)))
        .thenReturn(written);

    assertSame(
        written,
        resource.setTransitionNotification("Nightly QA", "Draft", "Submit", "Review", body));
    assertSame(
        written,
        resource.removeTransitionNotification("Nightly QA", "7", "Draft", "Submit", "Review"));

    verify(adaptor)
        .setTransitionNotification(
            any(), eq("Nightly QA"), eq("Draft"), eq("Submit"), eq("Review"), eq(body));
    verify(adaptor)
        .removeTransitionNotification(
            any(), eq("Nightly QA"), eq("Draft"), eq("Submit"), eq("Review"), eq(7L));
  }

  @Test
  public void adaptorUnavailableIs503() {
    WorkflowsResource unwired = new WorkflowsResource();
    assertEquals(
        503,
        assertThrows(WebApplicationException.class, () -> unwired.listNotificationDefs("Nightly QA"))
            .getResponse()
            .getStatus());
  }

  private static WorkflowNotificationDef def(
      Long id, String description, String subject, String body) {
    WorkflowNotificationDef def = new WorkflowNotificationDef();
    def.setNotificationId(id);
    def.setDescription(description);
    def.setSubject(subject);
    def.setBody(body);
    return def;
  }
}
