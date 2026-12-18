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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/** One notifier recipient in {@link PipelineSecuritySettings} (APP-09 / §5.11, parent #1690). */
@XmlRootElement(name = "PipelineNotifierRecipient")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Pipeline notifier recipient")
public class PipelineNotifierRecipient {

  private String name;
  private Boolean sendEnabled = Boolean.TRUE;

  public PipelineNotifierRecipient() {}

  public PipelineNotifierRecipient(String name, Boolean sendEnabled) {
    this.name = name;
    this.sendEnabled = sendEnabled;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public Boolean getSendEnabled() {
    return sendEnabled;
  }

  public void setSendEnabled(Boolean sendEnabled) {
    this.sendEnabled = sendEnabled;
  }
}
