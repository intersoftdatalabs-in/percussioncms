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

/**
 * Page Data Tank authoring body/result on one native pipeline resource (parent #1690,
 * PDT-01..PDT-04, PDT-03/#8405).
 *
 * <p>{@code schemaSource} is the DTD/XML schema URL describing the page document and {@code
 * actionTypeXmlField} names the document field carrying the per-object action type (classic
 * {@code PSPageDataTank}). Both are validated fail-closed at save time: a null field preserves the
 * stored value and a blank value clears it.
 *
 * <p>The optional JSON Schema contract ({@code jsonSchema} inline text or {@code jsonSchemaRef}
 * app-file path, gated by {@code jsonSchemaEnabled}) follows the same null-preserves / blank-clears
 * rule for the string fields; a {@code null} {@code jsonSchemaEnabled} preserves the stored flag.
 */
@XmlRootElement(name = "PipelinePageDataTank")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Page Data Tank schema source and action-type field on a pipeline resource")
public class PipelinePageDataTank {

  /** DTD/XML schema URL for the page document; null preserves, blank clears. */
  private String schemaSource;

  /** XML field carrying the per-object action type (max 255 chars); null preserves, blank clears. */
  private String actionTypeXmlField;

  /** Inline JSON Schema contract text (max 65536 chars); null preserves, blank clears. */
  private String jsonSchema;

  /**
   * App-file-referenced JSON Schema path (relative to the pipeline IR store, max 255 chars); null
   * preserves, blank clears.
   */
  private String jsonSchemaRef;

  /** Opt-in request/response JSON Schema validation flag; null preserves the stored value. */
  private Boolean jsonSchemaEnabled;

  public String getSchemaSource() {
    return schemaSource;
  }

  public void setSchemaSource(String schemaSource) {
    this.schemaSource = schemaSource;
  }

  public String getActionTypeXmlField() {
    return actionTypeXmlField;
  }

  public void setActionTypeXmlField(String actionTypeXmlField) {
    this.actionTypeXmlField = actionTypeXmlField;
  }

  public String getJsonSchema() {
    return jsonSchema;
  }

  public void setJsonSchema(String jsonSchema) {
    this.jsonSchema = jsonSchema;
  }

  public String getJsonSchemaRef() {
    return jsonSchemaRef;
  }

  public void setJsonSchemaRef(String jsonSchemaRef) {
    this.jsonSchemaRef = jsonSchemaRef;
  }

  public Boolean getJsonSchemaEnabled() {
    return jsonSchemaEnabled;
  }

  public void setJsonSchemaEnabled(Boolean jsonSchemaEnabled) {
    this.jsonSchemaEnabled = jsonSchemaEnabled;
  }
}
