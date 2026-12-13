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

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Body for attaching one notification definition to a regular workflow transition, or updating the
 * recipient settings of an attachment that already exists (slice 81).
 *
 * <p>Jackson root wrap is {@code WorkflowTransitionNotificationWrite}. An attachment is identified
 * by {@code notificationId}; posting the same id again updates recipients instead of duplicating
 * the link.
 */
@XmlRootElement(name = "WorkflowTransitionNotificationWrite")
@Schema(description = "Attach or update one notification on a workflow transition")
public class WorkflowTransitionNotificationWrite {

  @Schema(description = "Required definition uuid")
  private Long notificationId;

  @Schema(
      description =
          "State-role recipient type; defaults to NO_STATE_RECIPIENTS when omitted. "
              + "Allowed: NO_STATE_RECIPIENTS, TO_STATE_RECIPIENTS, FROM_STATE_RECIPIENTS, "
              + "TO_AND_FROM_STATE_RECIPIENTS")
  private String stateRoleRecipientType;

  @Schema(description = "Additional TO email addresses")
  private List<String> recipients;

  @Schema(description = "Additional CC email addresses")
  private List<String> ccRecipients;

  public WorkflowTransitionNotificationWrite() {}

  public Long getNotificationId() {
    return notificationId;
  }

  public void setNotificationId(Long notificationId) {
    this.notificationId = notificationId;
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
    this.recipients = recipients;
  }

  public List<String> getCcRecipients() {
    return ccRecipients;
  }

  public void setCcRecipients(List<String> ccRecipients) {
    this.ccRecipients = ccRecipients;
  }
}
