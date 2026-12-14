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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.workflows;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Body for setting or clearing the workflow action on one existing transition (regular or aging).
 *
 * <p>Jackson root wrap is {@code WorkflowTransitionAction}. A registered {@code
 * IPSWorkflowAction} extension FQN is required for a non-blank value; blank or omitted clears the
 * stored action.
 */
@XmlRootElement(name = "WorkflowTransitionAction")
@Schema(description = "Registered workflow action extension assigned to the addressed transition")
public class WorkflowTransitionAction {

  @Schema(
      description =
          "Registered IPSWorkflowAction extension FQN, or blank/null to clear the assignment")
  private String transitionAction;

  public String getTransitionAction() {
    return transitionAction;
  }

  public void setTransitionAction(String transitionAction) {
    this.transitionAction = transitionAction;
  }
}
