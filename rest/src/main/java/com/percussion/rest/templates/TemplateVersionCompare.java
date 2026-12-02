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
package com.percussion.rest.templates;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import jakarta.xml.bind.annotation.XmlType;
import java.util.ArrayList;
import java.util.List;

/**
 * Field-level change notes between two stored assembly-template revisions (#7569, parent #7546).
 */
@XmlRootElement(name = "TemplateVersionCompare")
@JsonRootName(value = "TemplateVersionCompare")
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonPropertyOrder()
@XmlType(propOrder = {})
@Schema(description = "Field-level change notes between two stored template revisions")
public class TemplateVersionCompare {

  @Schema(description = "The numeric template id")
  private long templateId;

  @Schema(description = "Older compared revision")
  private int fromRevision;

  @Schema(description = "Newer compared revision")
  private int toRevision;

  @Schema(description = "Human-readable change notes from the older to the newer revision")
  private List<String> notes = new ArrayList<>();

  public long getTemplateId() {
    return templateId;
  }

  public void setTemplateId(long templateId) {
    this.templateId = templateId;
  }

  public int getFromRevision() {
    return fromRevision;
  }

  public void setFromRevision(int fromRevision) {
    this.fromRevision = fromRevision;
  }

  public int getToRevision() {
    return toRevision;
  }

  public void setToRevision(int toRevision) {
    this.toRevision = toRevision;
  }

  public List<String> getNotes() {
    return notes;
  }

  public void setNotes(List<String> notes) {
    this.notes = notes == null ? new ArrayList<>() : new ArrayList<>(notes);
  }
}
