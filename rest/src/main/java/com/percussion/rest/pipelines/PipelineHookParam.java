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
 * One named parameter passed into a pipeline lifecycle hook (parent #1690, HOK-03, #8552).
 *
 * <p>{@code source} is {@code LITERAL} (default), {@code REQUEST_PARAM} (value names a request
 * parameter resolved at execution time), or a server-trusted Value-system source:
 * {@code USER_CONTEXT}, {@code HEADER}, {@code COOKIE}, or {@code CMS_ITEM_STATUS} ({@code
 * TABLE.COLUMN} over {@code CONTENTSTATUS}/{@code WORKFLOWAPPS}/{@code STATES}). {@code
 * valueType} is {@code STRING} (default), {@code NUMBER}, {@code BOOLEAN}, or {@code DATE}.
 */
@XmlRootElement(name = "PipelineHookParam")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Named parameter for a pipeline lifecycle hook")
public class PipelineHookParam {

  private String name;
  private String value;
  private String source;
  private String valueType;

  public PipelineHookParam() {}

  public PipelineHookParam(String name, String value) {
    this.name = name;
    this.value = value;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getValue() {
    return value;
  }

  public void setValue(String value) {
    this.value = value;
  }

  public String getSource() {
    return source;
  }

  public void setSource(String source) {
    this.source = source;
  }

  public String getValueType() {
    return valueType;
  }

  public void setValueType(String valueType) {
    this.valueType = valueType;
  }
}
