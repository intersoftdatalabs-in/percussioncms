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
package com.percussion.publishingdesign.data;

import com.fasterxml.jackson.annotation.JsonRootName;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * JSON/XML view of one edition pre/post task ({@code IPSEditionTaskDef}) for the design façade.
 *
 * <p>Phase is carried by the sign of {@code sequence} at runtime: negative runs before the
 * edition, zero or positive runs after it. On write, {@code phase} ({@code pre} or {@code post})
 * names the phase when {@code sequence} is omitted (create appends to that phase; update moves
 * the task to the end of that phase). Output always carries both.
 */
@XmlRootElement(name = "editionTask")
@JsonRootName("editionTask")
public class PSEditionTaskSummary {
  private String taskId;
  private String editionId;
  private String extensionName;
  private Boolean continueOnFailure;
  private Integer sequence;
  private String phase;
  private Map<String, String> params;

  public String getTaskId() {
    return taskId;
  }

  public void setTaskId(String taskId) {
    this.taskId = taskId;
  }

  public String getEditionId() {
    return editionId;
  }

  public void setEditionId(String editionId) {
    this.editionId = editionId;
  }

  public String getExtensionName() {
    return extensionName;
  }

  public void setExtensionName(String extensionName) {
    this.extensionName = extensionName;
  }

  public Boolean getContinueOnFailure() {
    return continueOnFailure;
  }

  public void setContinueOnFailure(Boolean continueOnFailure) {
    this.continueOnFailure = continueOnFailure;
  }

  public Integer getSequence() {
    return sequence;
  }

  public void setSequence(Integer sequence) {
    this.sequence = sequence;
  }

  public String getPhase() {
    return phase;
  }

  public void setPhase(String phase) {
    this.phase = phase;
  }

  public Map<String, String> getParams() {
    return params;
  }

  public void setParams(Map<String, String> params) {
    this.params = params == null ? null : new LinkedHashMap<>(params);
  }
}
