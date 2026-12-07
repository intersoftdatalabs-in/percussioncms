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

/** One result-pager sort column (classic {@code PSSortedColumn}, PAG-02 read). */
@XmlRootElement(name = "PipelinePagerSort")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One result-pager sort column (backend alias.column + direction)")
public class PipelinePagerSort {

  /** Backend column display ({@code alias.column}, classic {@code getValueText}). */
  private String column;

  /** {@code true} for ascending, {@code false} for descending. */
  private boolean ascending;

  public String getColumn() {
    return column;
  }

  public void setColumn(String column) {
    this.column = column;
  }

  public boolean isAscending() {
    return ascending;
  }

  public void setAscending(boolean ascending) {
    this.ascending = ascending;
  }
}
