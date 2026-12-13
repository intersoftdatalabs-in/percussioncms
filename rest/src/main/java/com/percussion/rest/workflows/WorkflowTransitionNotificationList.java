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
 * Notifications attached to one regular workflow transition (slice 81).
 *
 * <p>Jackson root wrap is {@code WorkflowTransitionNotificationList}. {@code from}, {@code label},
 * and {@code to} echo the addressed transition so a reload can keep the selection. Aging
 * transitions are not notification targets.
 */
@XmlRootElement(name = "WorkflowTransitionNotificationList")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Notifications attached to one workflow transition")
public class WorkflowTransitionNotificationList {

  @Schema(description = "Source step name")
  private String from;

  @Schema(description = "Transition label or trigger")
  private String label;

  @Schema(description = "Destination step name, empty when the label was unambiguous")
  private String to;

  @Schema(description = "One row per attached notification. May be empty.")
  private List<WorkflowTransitionNotification> notifications = new ArrayList<>();

  public WorkflowTransitionNotificationList() {}

  public String getFrom() {
    return from;
  }

  public void setFrom(String from) {
    this.from = from;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public String getTo() {
    return to;
  }

  public void setTo(String to) {
    this.to = to;
  }

  public List<WorkflowTransitionNotification> getNotifications() {
    return notifications;
  }

  public void setNotifications(List<WorkflowTransitionNotification> notifications) {
    this.notifications =
        notifications == null ? new ArrayList<>() : new ArrayList<>(notifications);
  }
}
