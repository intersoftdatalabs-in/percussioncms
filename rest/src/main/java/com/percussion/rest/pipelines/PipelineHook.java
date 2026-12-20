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
import java.util.ArrayList;
import java.util.List;

/**
 * One ordered pipeline lifecycle hook / Java exit (parent #1690, HOK-01..HOK-06, CND-03).
 *
 * <p>{@code extensionRef} names the exit (built-in id, Java exit class, or registered extension
 * reference). {@code parameters} are ordered named values; {@code condition} optionally gates
 * execution (request params, {@code meta.<key>}, plus Value-system subjects {@code user.<key>},
 * {@code header.<key>}, {@code cookie.<key>}, and {@code cms.TABLE.COLUMN}); {@code onError} is
 * {@code FAIL} (default) or {@code CONTINUE}.
 */
@XmlRootElement(name = "PipelineHook")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Ordered pipeline lifecycle hook / Java exit")
public class PipelineHook {

  private String name;
  private String extensionRef;
  private List<PipelineHookParam> parameters = new ArrayList<>();
  private String condition;
  private String onError;

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getExtensionRef() {
    return extensionRef;
  }

  public void setExtensionRef(String extensionRef) {
    this.extensionRef = extensionRef;
  }

  public List<PipelineHookParam> getParameters() {
    return parameters;
  }

  public void setParameters(List<PipelineHookParam> parameters) {
    this.parameters = parameters != null ? parameters : new ArrayList<>();
  }

  public String getCondition() {
    return condition;
  }

  public void setCondition(String condition) {
    this.condition = condition;
  }

  public String getOnError() {
    return onError;
  }

  public void setOnError(String onError) {
    this.onError = onError;
  }
}
