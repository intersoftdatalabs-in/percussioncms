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

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One workflow notification definition (NOTIFICATIONS table) returned by {@code GET
 * /services/workflows/{idOrName}/notifications} (slice 81).
 *
 * <p>The definition carries the reusable subject, body, and description. Recipients and the
 * attach/detach link to a transition live on {@link WorkflowTransitionNotification}. Jackson root
 * wrap is {@code WorkflowNotificationDef}.
 */
@XmlRootElement(name = "WorkflowNotificationDef")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Workflow notification definition (subject, body, description)")
public class WorkflowNotificationDef {

  @Schema(description = "Notification uuid used by the transition assignment endpoints")
  private Long notificationId;

  @Schema(description = "Short description shown in the notifications catalog")
  private String description;

  @Schema(description = "Email subject template")
  private String subject;

  @Schema(description = "Email body template")
  private String body;

  public WorkflowNotificationDef() {}

  public Long getNotificationId() {
    return notificationId;
  }

  public void setNotificationId(Long notificationId) {
    this.notificationId = notificationId;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getSubject() {
    return subject;
  }

  public void setSubject(String subject) {
    this.subject = subject;
  }

  public String getBody() {
    return body;
  }

  public void setBody(String body) {
    this.body = body;
  }
}
