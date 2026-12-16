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
 * Query selector authoring body/result on one native pipeline resource (parent #1690, SEL-05 /
 * SEL-06).
 *
 * <p>{@code nativeStatement} is the planner's single-{@code SELECT} escape hatch with {@code
 * :param} bindings; the save endpoint validates it fail-closed (DML/DDL, multi-statement, or
 * non-query SQL is 400). {@code unique} toggles {@code SELECT DISTINCT} for generated selects.
 * A {@code null} field preserves the stored value and a blank statement clears it.
 */
@XmlRootElement(name = "PipelineSelector")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Selector native statement and DISTINCT flag on a native pipeline resource")
public class PipelineSelector {

  /** Single-SELECT native statement with {@code :param} bindings; null preserves, blank clears. */
  private String nativeStatement;

  /** True emits {@code SELECT DISTINCT} for generated selects; null preserves the stored flag. */
  private Boolean unique;

  public String getNativeStatement() {
    return nativeStatement;
  }

  public void setNativeStatement(String nativeStatement) {
    this.nativeStatement = nativeStatement;
  }

  public Boolean getUnique() {
    return unique;
  }

  public void setUnique(Boolean unique) {
    this.unique = unique;
  }
}
