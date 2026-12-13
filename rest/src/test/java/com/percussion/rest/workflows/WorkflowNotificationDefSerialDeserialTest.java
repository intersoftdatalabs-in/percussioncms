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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Slice 81 notification bodies: Jackson root wrap round-trip. */
@Tag("UnitTest")
public class WorkflowNotificationDefSerialDeserialTest {

  @Test
  public void definitionRoundTrip() {
    WorkflowNotificationDef def = new WorkflowNotificationDef();
    def.setNotificationId(42L);
    def.setDescription("Notify editors");
    def.setSubject("Submitted for review");
    def.setBody("Please review this item.");

    ObjectMapper mapper = new JacksonContextResolver().getContext(WorkflowNotificationDef.class);
    String json = mapper.writeValueAsString(def);
    assertTrue(json.contains("WorkflowNotificationDef"), json);
    assertTrue(json.contains("notificationId"), json);
    assertTrue(json.contains("Notify editors"), json);

    WorkflowNotificationDef roundTrip = mapper.readValue(json, WorkflowNotificationDef.class);
    assertEquals(42L, roundTrip.getNotificationId());
    assertEquals("Submitted for review", roundTrip.getSubject());
    assertEquals("Please review this item.", roundTrip.getBody());
  }

  @Test
  public void writeBodyOmitsId() {
    WorkflowNotificationDefWrite body = new WorkflowNotificationDefWrite();
    body.setSubject("Subject");

    ObjectMapper mapper =
        new JacksonContextResolver().getContext(WorkflowNotificationDefWrite.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("WorkflowNotificationDefWrite"), json);
    assertTrue(json.contains("subject"), json);
    assertFalse(json.contains("notificationId"), json);
  }

  @Test
  public void transitionAssignmentRoundTrip() {
    WorkflowTransitionNotification row = new WorkflowTransitionNotification();
    row.setNotificationId(7L);
    row.setDescription("Notify editors");
    row.setSubject("Submitted");
    row.setStateRoleRecipientType("TO_AND_FROM_STATE_RECIPIENTS");
    row.setRecipients(List.of("a@example.com"));
    row.setCcRecipients(List.of("cc@example.com"));

    WorkflowTransitionNotificationList list = new WorkflowTransitionNotificationList();
    list.setFrom("Draft");
    list.setLabel("Submit");
    list.setTo("Review");
    list.setNotifications(List.of(row));

    ObjectMapper mapper =
        new JacksonContextResolver().getContext(WorkflowTransitionNotificationList.class);
    String json = mapper.writeValueAsString(list);
    assertTrue(json.contains("WorkflowTransitionNotificationList"), json);
    assertTrue(json.contains("TO_AND_FROM_STATE_RECIPIENTS"), json);

    WorkflowTransitionNotificationList roundTrip =
        mapper.readValue(json, WorkflowTransitionNotificationList.class);
    assertEquals("Draft", roundTrip.getFrom());
    assertEquals("Submit", roundTrip.getLabel());
    assertEquals("Review", roundTrip.getTo());
    assertEquals(1, roundTrip.getNotifications().size());
    assertEquals(7L, roundTrip.getNotifications().get(0).getNotificationId());
    assertEquals(
        List.of("a@example.com"), roundTrip.getNotifications().get(0).getRecipients());
    assertEquals(
        List.of("cc@example.com"), roundTrip.getNotifications().get(0).getCcRecipients());
  }

  @Test
  public void writeBodyCarriesRecipients() {
    WorkflowTransitionNotificationWrite body = new WorkflowTransitionNotificationWrite();
    body.setNotificationId(9L);
    body.setStateRoleRecipientType("NO_STATE_RECIPIENTS");
    body.setRecipients(List.of("to@example.com"));
    body.setCcRecipients(List.of("cc@example.com"));

    ObjectMapper mapper =
        new JacksonContextResolver().getContext(WorkflowTransitionNotificationWrite.class);
    String json = mapper.writeValueAsString(body);
    assertTrue(json.contains("WorkflowTransitionNotificationWrite"), json);
    assertTrue(json.contains("to@example.com"), json);

    WorkflowTransitionNotificationWrite roundTrip =
        mapper.readValue(json, WorkflowTransitionNotificationWrite.class);
    assertEquals(9L, roundTrip.getNotificationId());
    assertEquals(List.of("cc@example.com"), roundTrip.getCcRecipients());
  }
}
