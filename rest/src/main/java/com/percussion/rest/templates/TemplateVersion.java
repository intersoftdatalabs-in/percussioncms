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

/**
 * Wire summary of one stored assembly-template version (#7569, parent #7546).
 *
 * <p>The {@code revision} is the canonical gap-free per-template sequence assigned by the durable
 * version store — not the entity optimistic-lock {@code version}. List and compare payloads omit
 * the full definition; {@link TemplateVersionDetail} adds it for the single-revision read and
 * restore flows.
 */
@XmlRootElement(name = "TemplateVersion")
@JsonRootName(value = "TemplateVersion")
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonPropertyOrder()
@XmlType(propOrder = {})
@Schema(description = "One stored assembly-template version (canonical per-template revision)")
public class TemplateVersion {

  @Schema(description = "The numeric template id")
  private long templateId;

  @Schema(description = "The template name at capture time")
  private String templateName;

  @Schema(description = "Canonical 1-based per-template revision assigned by the version store")
  private int revision;

  @Schema(description = "Operator responsible for this revision")
  private String actor;

  @Schema(description = "Capture time, ISO-8601 instant string")
  private String capturedAt;

  @Schema(description = "The template label at capture time")
  private String label;

  @Schema(description = "The assembler name at capture time")
  private String assembler;

  @Schema(description = "The output format name at capture time")
  private String outputFormat;

  @Schema(description = "Binding count at capture time")
  private int bindingCount;

  @Schema(description = "Slot count at capture time")
  private int slotCount;

  @Schema(description = "Template text length at capture time")
  private int templateTextLength;

  public long getTemplateId() {
    return templateId;
  }

  public void setTemplateId(long templateId) {
    this.templateId = templateId;
  }

  public String getTemplateName() {
    return templateName;
  }

  public void setTemplateName(String templateName) {
    this.templateName = templateName;
  }

  public int getRevision() {
    return revision;
  }

  public void setRevision(int revision) {
    this.revision = revision;
  }

  public String getActor() {
    return actor;
  }

  public void setActor(String actor) {
    this.actor = actor;
  }

  public String getCapturedAt() {
    return capturedAt;
  }

  public void setCapturedAt(String capturedAt) {
    this.capturedAt = capturedAt;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public String getAssembler() {
    return assembler;
  }

  public void setAssembler(String assembler) {
    this.assembler = assembler;
  }

  public String getOutputFormat() {
    return outputFormat;
  }

  public void setOutputFormat(String outputFormat) {
    this.outputFormat = outputFormat;
  }

  public int getBindingCount() {
    return bindingCount;
  }

  public void setBindingCount(int bindingCount) {
    this.bindingCount = bindingCount;
  }

  public int getSlotCount() {
    return slotCount;
  }

  public void setSlotCount(int slotCount) {
    this.slotCount = slotCount;
  }

  public int getTemplateTextLength() {
    return templateTextLength;
  }

  public void setTemplateTextLength(int templateTextLength) {
    this.templateTextLength = templateTextLength;
  }
}
