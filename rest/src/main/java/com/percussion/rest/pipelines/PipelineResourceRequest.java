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
 * Request payload for creating or updating/renaming a native pipeline resource (APP-03).
 *
 * <p>Create supports optional schema bootstrap (parent #1690 §4, #8552): {@code bootstrapMode}
 * is {@code BLANK} (default), {@code JSON_SCHEMA}, or {@code SAMPLE_JSON}; {@code
 * bootstrapDocument} carries the inline JSON Schema text ({@code JSON_SCHEMA}) or the sample JSON
 * document ({@code SAMPLE_JSON}) used to infer and enable the resource's inline Page Data Tank
 * JSON Schema contract. Update/rename ignores the bootstrap fields.
 */
@XmlRootElement(name = "PipelineResourceRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Pipeline resource create/update request (APP-03)")
public class PipelineResourceRequest {

  private String name;
  private String description;
  private String kind;
  private String requestPage;
  private String bootstrapMode;
  private String bootstrapDocument;

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getKind() {
    return kind;
  }

  public void setKind(String kind) {
    this.kind = kind;
  }

  public String getRequestPage() {
    return requestPage;
  }

  public void setRequestPage(String requestPage) {
    this.requestPage = requestPage;
  }

  /** Bootstrap mode: {@code BLANK} (default), {@code JSON_SCHEMA}, or {@code SAMPLE_JSON}. */
  public String getBootstrapMode() {
    return bootstrapMode;
  }

  public void setBootstrapMode(String bootstrapMode) {
    this.bootstrapMode = bootstrapMode;
  }

  /** Inline JSON Schema text or sample JSON document for the selected bootstrap mode. */
  public String getBootstrapDocument() {
    return bootstrapDocument;
  }

  public void setBootstrapDocument(String bootstrapDocument) {
    this.bootstrapDocument = bootstrapDocument;
  }
}
