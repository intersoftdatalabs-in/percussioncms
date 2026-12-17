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
 * Request for the "create resource from DB table" bootstrap (§4): introspects the named table on
 * an allow-listed JDBC datasource and creates a native pipeline resource with a SQL backend tank
 * referencing that table plus starter {@code COLUMN} mapper mappings derived from live JDBC
 * metadata. {@code datasourceId} is an allow-listed catalog id (never a JDBC URL or credentials).
 */
@XmlRootElement(name = "PipelineResourceFromTableRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Create a pipeline resource from a live JDBC table (backend tank + starter mappings)")
public class PipelineResourceFromTableRequest {

  /** Resource name (required, path-safe). */
  private String name;

  /** Optional description. */
  private String description;

  /** Resource kind: QUERY (default), UPDATE, or BINARY. */
  private String kind;

  /** Allow-listed datasource catalog id (required). */
  private String datasourceId;

  /** Physical table or view name (required, path-safe identifier). */
  private String table;

  /** Optional table qualifier alias; blank defaults to the table name. */
  private String alias;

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

  public String getDatasourceId() {
    return datasourceId;
  }

  public void setDatasourceId(String datasourceId) {
    this.datasourceId = datasourceId;
  }

  public String getTable() {
    return table;
  }

  public void setTable(String table) {
    this.table = table;
  }

  public String getAlias() {
    return alias;
  }

  public void setAlias(String alias) {
    this.alias = alias;
  }
}
