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
package com.percussion.schedule.web.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.schedule.IPSSchedulingService;
import com.percussion.services.schedule.data.PSNotifyWhen;
import com.percussion.services.schedule.data.PSScheduledTask;
import com.percussion.utils.guid.IPSGuid;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for the payload-to-task mapping split out of
 * {@link PSTaskManagementService#updateTaskFromPayload} (#8279). Exercises the public
 * create/update paths so extracted helpers and error contracts stay covered.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSTaskManagementServicePayloadTest {

  @Mock private IPSSchedulingService schedulingService;

  @Mock private IPSGuidManager guidManager;

  private PSTaskManagementService service;

  @BeforeEach
  void setUp() {
    service = new PSTaskManagementService(schedulingService, guidManager);
  }

  @Test
  void createTaskAppliesAllPayloadFields() throws Exception {
    PSScheduledTask task = scheduledTask("task-1");
    IPSGuid templateId = templateGuid("tmpl-1");
    when(schedulingService.createSchedule()).thenReturn(task);
    when(guidManager.makeGuid("tmpl-1", PSTypeEnum.SCHEDULE_NOTIFICATION_TEMPLATE))
        .thenReturn(templateId);

    Map<String, Object> payload = new HashMap<>();
    payload.put("name", "Nightly publish");
    payload.put("cronSpecification", "0 0 1 * * ?");
    payload.put("extensionName", "com.example.PublishExtension");
    payload.put("emailAddresses", "ops@example.com");
    payload.put("notify", 42);
    payload.put("notifyWhen", "ALWAYS");
    payload.put("server", "server-1");
    Map<String, Object> params = new HashMap<>();
    params.put("fileName", "index.html");
    params.put("count", 7);
    params.put("optional", null);
    payload.put("parameters", params);
    payload.put("notificationTemplateId", "tmpl-1");

    Map<String, Object> result = service.createTask(payload);

    verify(schedulingService).saveSchedule(task);
    assertEquals("Nightly publish", task.getName());
    assertEquals("0 0 1 * * ?", task.getCronSpecification());
    assertEquals("com.example.PublishExtension", task.getExtensionName());
    assertEquals("ops@example.com", task.getEmailAddresses());
    assertEquals("42", task.getNotify());
    assertEquals(PSNotifyWhen.ALWAYS, task.getNotifyWhen());
    assertEquals("server-1", task.getServer());
    assertEquals("index.html", task.getParameters().get("fileName"));
    assertEquals("7", task.getParameters().get("count"));
    assertTrue(task.getParameters().containsKey("optional"));
    assertNull(task.getParameters().get("optional"));
    assertEquals(templateId, task.getNotificationTemplateId());
    assertEquals("task-1", result.get("id"));
  }

  @Test
  void createTaskClearsParametersWhenPayloadIsNotMapAndNullsNotify() throws Exception {
    PSScheduledTask task = scheduledTask("task-2");
    task.getParameters().put("stale", "value");
    task.setNotify("role-1");
    when(schedulingService.createSchedule()).thenReturn(task);

    Map<String, Object> payload = new HashMap<>();
    payload.put("parameters", List.of("not-a-map"));
    payload.put("notify", null);

    service.createTask(payload);

    verify(schedulingService).saveSchedule(task);
    assertTrue(task.getParameters().isEmpty());
    assertNull(task.getNotify());
  }

  @Test
  void createTaskClearsNotificationTemplateWhenBlank() throws Exception {
    PSScheduledTask task = scheduledTask("task-3");
    task.setNotificationTemplateId(templateGuid("tmpl-old"));
    when(schedulingService.createSchedule()).thenReturn(task);

    Map<String, Object> payload = new HashMap<>();
    payload.put("notificationTemplateId", "   ");

    service.createTask(payload);

    verify(schedulingService).saveSchedule(task);
    assertNull(task.getNotificationTemplateId());
  }

  @Test
  void updateTaskRejectsInvalidNotifyWhenWithBadRequest() throws Exception {
    IPSGuid taskGuid = mock(IPSGuid.class);
    PSScheduledTask task = scheduledTask("task-4");
    when(guidManager.makeGuid("task-4", PSTypeEnum.SCHEDULED_TASK)).thenReturn(taskGuid);
    when(schedulingService.findScheduledTaskById(taskGuid)).thenReturn(Optional.of(task));

    Map<String, Object> payload = new HashMap<>();
    payload.put("notifyWhen", "BOGUS");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.updateTask("task-4", payload));

    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Invalid notifyWhen value: BOGUS", ex.getResponse().getEntity());
    verify(schedulingService, never()).saveSchedule(any());
  }

  @Test
  void updateTaskAppliesPayloadToExistingTask() throws Exception {
    IPSGuid taskGuid = taskGuid("task-5");
    PSScheduledTask task = scheduledTask("task-5");
    when(guidManager.makeGuid("task-5", PSTypeEnum.SCHEDULED_TASK)).thenReturn(taskGuid);
    when(schedulingService.findScheduledTaskById(taskGuid)).thenReturn(Optional.of(task));

    Map<String, Object> payload = new HashMap<>();
    payload.put("name", "Updated name");
    payload.put("notifyWhen", "FAILURE");

    Map<String, Object> result = service.updateTask("task-5", payload);

    verify(schedulingService).saveSchedule(task);
    assertEquals("Updated name", task.getName());
    assertEquals(PSNotifyWhen.FAILURE, task.getNotifyWhen());
    assertEquals("Updated name", result.get("name"));
  }

  private static PSScheduledTask scheduledTask(String idText) {
    PSScheduledTask task = new PSScheduledTask();
    task.setId(taskGuid(idText));
    return task;
  }

  private static IPSGuid taskGuid(String text) {
    IPSGuid guid = mock(IPSGuid.class);
    lenient().when(guid.getType()).thenReturn(PSTypeEnum.SCHEDULED_TASK.getOrdinal());
    lenient().when(guid.toString()).thenReturn(text);
    return guid;
  }

  private static IPSGuid templateGuid(String text) {
    IPSGuid guid = mock(IPSGuid.class);
    lenient().when(guid.getType()).thenReturn(PSTypeEnum.SCHEDULE_NOTIFICATION_TEMPLATE.getOrdinal());
    lenient().when(guid.toString()).thenReturn(text);
    return guid;
  }
}
