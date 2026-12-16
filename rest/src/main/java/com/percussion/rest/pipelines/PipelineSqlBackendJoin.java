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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One ANSI join edge on a native pipeline SQL backend tank (parent #1690, BDT slice).
 *
 * <p>{@code left} and {@code right} are qualified {@code alias.column} references whose
 * qualifiers must match a persisted table alias (blank aliases default to the table name,
 * so the qualifier is always the effective alias). {@code joinType} is one of
 * {@code INNER}, {@code LEFT}, {@code RIGHT}, or {@code FULL} (case-insensitive).
 */
@XmlRootElement(name = "PipelineSqlBackendJoin")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One ANSI join edge on a native pipeline SQL backend tank")
public class PipelineSqlBackendJoin {

  /** Join type: INNER, LEFT, RIGHT, or FULL (case-insensitive). */
  private String joinType;

  /** Left side qualified column ({@code alias.column}). */
  private String left;

  /** Right side qualified column ({@code alias.column}). */
  private String right;

  public String getJoinType() {
    return joinType;
  }

  public void setJoinType(String joinType) {
    this.joinType = joinType;
  }

  public String getLeft() {
    return left;
  }

  public void setLeft(String left) {
    this.left = left;
  }

  public String getRight() {
    return right;
  }

  public void setRight(String right) {
    this.right = right;
  }
}
