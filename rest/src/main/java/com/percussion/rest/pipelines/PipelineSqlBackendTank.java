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
import java.util.List;

/**
 * SQL backend tank (tables and ANSI joins) on one native pipeline resource (parent #1690, BDT
 * slice).
 *
 * <p>{@code tables} must carry at least one entry; multi-table tanks require {@code joins} and
 * single-table tanks reject them (mirroring the SQL planner). {@code datasourceId} is an
 * optional allow-listed catalog token — never a JDBC URL; a {@code null} id leaves the stored
 * binding unchanged while a blank id clears it. Resources already backed by an HTTP tank are
 * rejected so the SQL write never clobbers them.
 */
@XmlRootElement(name = "PipelineSqlBackendTank")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "SQL backend tank tables and ANSI joins on a native pipeline resource")
public class PipelineSqlBackendTank {

  /** Adapter type: SQL (or JDBC for a datasource-bound tank); blank keeps the stored value. */
  private String adapterType;

  /** Allow-listed datasource catalog id (never a JDBC URL); null preserves, blank clears. */
  private String datasourceId;

  /** Backend tables; at least one entry is required. */
  private List<PipelineSqlBackendTable> tables;

  /** ANSI join edges; required for multi-table tanks, rejected for single-table tanks. */
  private List<PipelineSqlBackendJoin> joins;

  public String getAdapterType() {
    return adapterType;
  }

  public void setAdapterType(String adapterType) {
    this.adapterType = adapterType;
  }

  public String getDatasourceId() {
    return datasourceId;
  }

  public void setDatasourceId(String datasourceId) {
    this.datasourceId = datasourceId;
  }

  public List<PipelineSqlBackendTable> getTables() {
    return tables;
  }

  public void setTables(List<PipelineSqlBackendTable> tables) {
    this.tables = tables;
  }

  public List<PipelineSqlBackendJoin> getJoins() {
    return joins;
  }

  public void setJoins(List<PipelineSqlBackendJoin> joins) {
    this.joins = joins;
  }
}
