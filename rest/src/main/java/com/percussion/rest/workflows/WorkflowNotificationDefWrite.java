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

/**
 * Body for creating or updating one workflow notification definition (slice 81).
 *
 * <p>Jackson root wrap is {@code WorkflowNotificationDefWrite}. {@code subject} is required and
 * must not be blank. {@code body} and {@code description} may be null or empty; a null value on
 * update keeps the stored text, while the empty string clears it.
 */
@XmlRootElement(name = "WorkflowNotificationDefWrite")
@Schema(description = "Create or update body for a workflow notification definition")
public class WorkflowNotificationDefWrite {

  @Schema(description = "Required, non-blank email subject template")
  private String subject;

  @Schema(description = "Email body template; null keeps the stored text on update")
  private String body;

  @Schema(description = "Short catalog description; null keeps the stored text on update")
  private String description;

  public WorkflowNotificationDefWrite() {}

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

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }
}
