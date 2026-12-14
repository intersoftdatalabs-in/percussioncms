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
package com.percussion.rest.admintools;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/** One migratable legacy variant set (wire DTO for Variant Migration, #8176). */
@XmlRootElement(name = "VariantSummary")
@JsonRootName("VariantSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A migratable legacy variant set")
public class VariantSummary {

  private String name;
  private String resource;
  private String stylesheet;
  private List<Integer> contentTypes = new ArrayList<>();
  private boolean processed;
  private String newTemplateName;
  private List<String> errors = new ArrayList<>();

  public VariantSummary() {}

  @Schema(description = "Computed common variant name")
  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  @Schema(description = "Assembly resource (application URL)")
  public String getResource() {
    return resource;
  }

  public void setResource(String resource) {
    this.resource = resource;
  }

  @Schema(description = "XSL stylesheet path")
  public String getStylesheet() {
    return stylesheet;
  }

  public void setStylesheet(String stylesheet) {
    this.stylesheet = stylesheet;
  }

  @Schema(description = "Associated content type ids")
  public List<Integer> getContentTypes() {
    return contentTypes;
  }

  public void setContentTypes(List<Integer> contentTypes) {
    this.contentTypes = contentTypes == null ? new ArrayList<>() : new ArrayList<>(contentTypes);
  }

  @Schema(description = "True when the variant set has already been migrated")
  public boolean isProcessed() {
    return processed;
  }

  public void setProcessed(boolean processed) {
    this.processed = processed;
  }

  @Schema(description = "Target template name (proposed, or final after conversion)")
  public String getNewTemplateName() {
    return newTemplateName;
  }

  public void setNewTemplateName(String newTemplateName) {
    this.newTemplateName = newTemplateName;
  }

  @Schema(description = "Per-variant conversion errors; may be empty")
  public List<String> getErrors() {
    return errors;
  }

  public void setErrors(List<String> errors) {
    this.errors = errors == null ? new ArrayList<>() : new ArrayList<>(errors);
  }
}
