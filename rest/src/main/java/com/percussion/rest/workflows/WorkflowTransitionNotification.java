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
import java.util.ArrayList;
import java.util.List;

/**
 * One notification attached to a workflow transition (TRANSITIONNOTIFICATIONS row, slice 81).
 *
 * <p>Carries the assigned definition's subject/description for display, the state-role recipient
 * type, and the additional TO/CC email lists. Jackson root wrap is {@code
 * WorkflowTransitionNotification}.
 */
@XmlRootElement(name = "WorkflowTransitionNotification")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Notification assigned to a workflow transition")
public class WorkflowTransitionNotification {

  @Schema(description = "Definition uuid this assignment points at")
  private Long notificationId;

  @Schema(description = "Definition description, copied for display")
  private String description;

  @Schema(description = "Definition subject, copied for display")
  private String subject;

  @Schema(
      description =
          "State-role recipient type: NO_STATE_RECIPIENTS, TO_STATE_RECIPIENTS, "
              + "FROM_STATE_RECIPIENTS, or TO_AND_FROM_STATE_RECIPIENTS")
  private String stateRoleRecipientType;

  @Schema(description = "Additional TO email addresses. May be empty.")
  private List<String> recipients = new ArrayList<>();

  @Schema(description = "Additional CC email addresses. May be empty.")
  private List<String> ccRecipients = new ArrayList<>();

  public WorkflowTransitionNotification() {}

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

  public String getStateRoleRecipientType() {
    return stateRoleRecipientType;
  }

  public void setStateRoleRecipientType(String stateRoleRecipientType) {
    this.stateRoleRecipientType = stateRoleRecipientType;
  }

  public List<String> getRecipients() {
    return recipients;
  }

  public void setRecipients(List<String> recipients) {
    this.recipients = recipients == null ? new ArrayList<>() : new ArrayList<>(recipients);
  }

  public List<String> getCcRecipients() {
    return ccRecipients;
  }

  public void setCcRecipients(List<String> ccRecipients) {
    this.ccRecipients =
        ccRecipients == null ? new ArrayList<>() : new ArrayList<>(ccRecipients);
  }
}
