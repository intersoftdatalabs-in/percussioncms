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

package com.percussion.services.pipeline.model;

import java.util.Objects;

/**
 * Page / document tank stage (classic {@code PSPageDataTank}).
 *
 * <p>Issue #8405 (PDT-03/MAP-03) adds the optional JSON Schema contract: {@code jsonSchema} holds
 * inline schema JSON, {@code jsonSchemaRef} names an app-file-referenced schema (relative to the
 * pipeline IR store), and {@code jsonSchemaEnabled} opts request/response rows into validation by
 * {@code PSPipelineJsonSchemaValidator}. All three are inert while {@code jsonSchemaEnabled} is
 * {@code false}, preserving pre-#8405 documents.
 */
public class PageTankStageIr {

  private boolean present;
  private String schemaSource;
  private String actionTypeXmlField;
  private String jsonSchema;
  private String jsonSchemaRef;
  private boolean jsonSchemaEnabled;

  public boolean isPresent() {
    return present;
  }

  public void setPresent(boolean present) {
    this.present = present;
  }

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

  /** Inline JSON Schema contract text; {@code null} when unset. */
  public String getJsonSchema() {
    return jsonSchema;
  }

  public void setJsonSchema(String jsonSchema) {
    this.jsonSchema = jsonSchema;
  }

  /** App-file-referenced JSON Schema path (relative to the pipeline IR store); null when unset. */
  public String getJsonSchemaRef() {
    return jsonSchemaRef;
  }

  public void setJsonSchemaRef(String jsonSchemaRef) {
    this.jsonSchemaRef = jsonSchemaRef;
  }

  /** True when request/response JSON Schema validation is opted in for this resource. */
  public boolean isJsonSchemaEnabled() {
    return jsonSchemaEnabled;
  }

  public void setJsonSchemaEnabled(boolean jsonSchemaEnabled) {
    this.jsonSchemaEnabled = jsonSchemaEnabled;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PageTankStageIr that)) {
      return false;
    }
    return present == that.present
        && Objects.equals(schemaSource, that.schemaSource)
        && Objects.equals(actionTypeXmlField, that.actionTypeXmlField)
        && Objects.equals(jsonSchema, that.jsonSchema)
        && Objects.equals(jsonSchemaRef, that.jsonSchemaRef)
        && jsonSchemaEnabled == that.jsonSchemaEnabled;
  }

  @Override
  public int hashCode() {
    return Objects.hash(
        present, schemaSource, actionTypeXmlField, jsonSchema, jsonSchemaRef, jsonSchemaEnabled);
  }
}
