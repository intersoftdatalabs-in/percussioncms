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
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Test-invoke request for one native pipeline resource (Slice C part 2, parent #1690): sample
 * payload ({@code params} / {@code rows}) plus an explicit mutation {@code confirm}.
 *
 * <p>Test invoke is read-only by default: update-kind resources (the only mutation path) require
 * {@code confirm=true}, otherwise the call fails closed with 400 and nothing executes. Query and
 * binary resources run without confirmation. Mirrors the {@code PipelineExecuteRequest} sample
 * shape so UI try-it editors can post the same body.
 *
 * <p>{@code @JsonRootName} (not {@code @XmlRootElement}) matches the {@code JacksonContextResolver}
 * WRAP/UNWRAP_ROOT_VALUE contract for JSON: JAXB cannot bind the {@code List<Map>} rows shape,
 * so the request DTO must stay with the Jackson provider.
 */
@JsonRootName("PipelineTestInvokeRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Test-invoke sample payload with explicit mutation confirm")
public class PipelineTestInvokeRequest {

  private Map<String, Object> params = new LinkedHashMap<>();
  private List<Map<String, Object>> rows = new ArrayList<>();
  private String operation;
  private List<String> keyColumns = new ArrayList<>();
  /**
   * Explicit mutation confirm. Required {@code true} for update-kind resources; ignored
   * (read-only run) otherwise.
   */
  private Boolean confirm;
  /**
   * Optional 1-based page number for paged query reads (PAG-03). Forwarded to the
   * execute request; {@code null} means unpaged.
   */
  private Integer page;
  /**
   * Optional page size for paged query reads (PAG-03). Must be {@code >= 1} when set.
   */
  private Integer pageSize;

  public Map<String, Object> getParams() {
    return params;
  }

  public void setParams(Map<String, Object> params) {
    this.params = params != null ? new LinkedHashMap<>(params) : new LinkedHashMap<>();
  }

  public List<Map<String, Object>> getRows() {
    return rows;
  }

  public void setRows(List<Map<String, Object>> rows) {
    this.rows = rows != null ? new ArrayList<>(rows) : new ArrayList<>();
  }

  public String getOperation() {
    return operation;
  }

  public void setOperation(String operation) {
    this.operation = operation;
  }

  public List<String> getKeyColumns() {
    return keyColumns;
  }

  public void setKeyColumns(List<String> keyColumns) {
    this.keyColumns = keyColumns != null ? new ArrayList<>(keyColumns) : new ArrayList<>();
  }

  public Boolean getConfirm() {
    return confirm;
  }

  public void setConfirm(Boolean confirm) {
    this.confirm = confirm;
  }

  public Integer getPage() {
    return page;
  }

  public void setPage(Integer page) {
    this.page = page;
  }

  public Integer getPageSize() {
    return pageSize;
  }

  public void setPageSize(Integer pageSize) {
    this.pageSize = pageSize;
  }
}
