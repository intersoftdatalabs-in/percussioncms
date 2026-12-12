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

/** One result-pager sort column in native pipeline IR (PAG-02). */
public class PagerSortIr {

  private String column;
  private boolean ascending = true;

  public PagerSortIr() {}

  public PagerSortIr(String column, boolean ascending) {
    this.column = column;
    this.ascending = ascending;
  }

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

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PagerSortIr that)) {
      return false;
    }
    return ascending == that.ascending && Objects.equals(column, that.column);
  }

  @Override
  public int hashCode() {
    return Objects.hash(column, ascending);
  }
}
