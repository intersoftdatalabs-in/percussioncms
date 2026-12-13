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

package com.percussion.rest.databaseexplorer;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlElement;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Bounded read-only row preview for a table or view in an allow-listed Database
 * Explorer datasource. Column names run parallel to each row's values; values are
 * driver-rendered strings ({@code null} stays {@code null}).
 */
@XmlRootElement(name = "DatabaseExplorerPreview")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Bounded read-only row preview (column names parallel to row values)")
public class DatabaseExplorerPreview {

  private List<String> columns = new ArrayList<>();
  private List<DatabaseExplorerPreviewRow> rows = new ArrayList<>();
  private Integer limit;

  public DatabaseExplorerPreview() {}

  @XmlElement(name = "column")
  public List<String> getColumns() {
    return columns;
  }

  public void setColumns(List<String> columns) {
    this.columns = columns != null ? columns : new ArrayList<>();
  }

  @XmlElement(name = "row")
  public List<DatabaseExplorerPreviewRow> getRows() {
    return rows;
  }

  public void setRows(List<DatabaseExplorerPreviewRow> rows) {
    this.rows = rows != null ? rows : new ArrayList<>();
  }

  /** Row cap actually applied (the clamped request limit). */
  public Integer getLimit() {
    return limit;
  }

  public void setLimit(Integer limit) {
    this.limit = limit;
  }
}
