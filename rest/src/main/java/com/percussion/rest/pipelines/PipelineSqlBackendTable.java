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
 * One SQL backend table reference on a native pipeline resource (parent #1690, BDT slice).
 *
 * <p>{@code table} is the physical table or view name; {@code alias} is the qualifier used by
 * join edges and mapper {@code alias.column} backends (defaults to the table name when blank).
 * {@code datasource} is an optional per-table override and is unused by the BDT slice.
 */
@XmlRootElement(name = "PipelineSqlBackendTable")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One SQL backend table reference on a native pipeline resource")
public class PipelineSqlBackendTable {

  /** Table qualifier used by join edges and mapper backends. */
  private String alias;

  /** Physical table or view name. */
  private String table;

  /**
   * Optional per-table datasource label carried from classic import (often a JNDI name).
   * Opaque passthrough: never validated as an identifier, never routed, never inlined
   * into SQL (the planner ignores it). Execution routing uses the tank-level
   * {@code datasourceId}.
   */
  private String datasource;

  public String getAlias() {
    return alias;
  }

  public void setAlias(String alias) {
    this.alias = alias;
  }

  public String getTable() {
    return table;
  }

  public void setTable(String table) {
    this.table = table;
  }

  public String getDatasource() {
    return datasource;
  }

  public void setDatasource(String datasource) {
    this.datasource = datasource;
  }
}
