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

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Backend data tank stage (classic {@code PSBackEndDataTank}).
 *
 * <p>{@link #joins} holds the join-graph edges used by the multi-table SQL planner. {@link
 * #joinCount} remains for inventory / legacy IR and should match {@code joins.size()} when edges
 * were imported.
 *
 * <p>Slice C HTTP adapter: {@link #adapterType} {@code HTTP} (or {@code REST}) plus {@link #url}
 * (loopback / local fixture only). Slice C part 2 adds operator-configured {@link #httpHeaders} /
 * {@link #httpParams} and a dotted {@link #responsePath} records selector; blank adapter type
 * remains SQL.
 *
 * <p>Datasource write slice: {@link #adapterType} {@code JDBC} plus {@link #datasourceId} (an
 * allow-listed catalog id — never a JDBC URL). Execute dispatch is unchanged: datasource tanks
 * are not HTTP adapters, so the native IR execute path is untouched.
 */
public class BackendTankStageIr {

  public static final String ADAPTER_SQL = "SQL";
  public static final String ADAPTER_HTTP = "HTTP";
  public static final String ADAPTER_REST = "REST";
  public static final String ADAPTER_JDBC = "JDBC";

  private boolean present;
  private List<BackendTableRefIr> tables = new ArrayList<>();
  private List<BackendJoinIr> joins = new ArrayList<>();
  private int joinCount;
  private String adapterType;
  private String url;
  private String httpMethod;

  /**
   * Operator-configured HTTP request headers for the REST datasource adapter (Slice C part 2,
   * parent #1690). Keys are header names, values are literal header values. Credential-bearing
   * and hop-by-hop headers are rejected fail-closed at persist time; the runtime never invents
   * defaults beyond {@code Accept: application/json}.
   */
  private java.util.Map<String, String> httpHeaders = new LinkedHashMap<>();

  /**
   * Operator-configured HTTP query parameters for the REST datasource adapter (Slice C part 2,
   * parent #1690). Appended URL-encoded to the request URI at execute time.
   */
  private java.util.Map<String, String> httpParams = new LinkedHashMap<>();

  /**
   * Dotted JSON response path selecting the records node (Slice C part 2, parent #1690), e.g.
   * {@code $.data.items}. Blank keeps the whole-document heuristic (top-level array, {@code
   * rows} member, or single object).
   */
  private String responsePath;

  /**
   * Allow-listed JDBC datasource catalog id backing this tank (datasource write
   * slice). Never a JDBC URL or credentials — ids resolve via {@code
   * databaseExplorer.allowListedDatasources}. Blank when this tank is not
   * datasource-backed.
   */
  private String datasourceId;

  public boolean isPresent() {
    return present;
  }

  public void setPresent(boolean present) {
    this.present = present;
  }

  public List<BackendTableRefIr> getTables() {
    return tables;
  }

  public void setTables(List<BackendTableRefIr> tables) {
    this.tables = tables != null ? tables : new ArrayList<>();
  }

  public List<BackendJoinIr> getJoins() {
    return joins;
  }

  public void setJoins(List<BackendJoinIr> joins) {
    this.joins = joins != null ? joins : new ArrayList<>();
  }

  public int getJoinCount() {
    return joinCount;
  }

  public void setJoinCount(int joinCount) {
    this.joinCount = joinCount;
  }

  public String getAdapterType() {
    return adapterType;
  }

  public void setAdapterType(String adapterType) {
    this.adapterType = adapterType;
  }

  public String getUrl() {
    return url;
  }

  public void setUrl(String url) {
    this.url = url;
  }

  public String getHttpMethod() {
    return httpMethod;
  }

  public void setHttpMethod(String httpMethod) {
    this.httpMethod = httpMethod;
  }

  public Map<String, String> getHttpHeaders() {
    return httpHeaders;
  }

  public void setHttpHeaders(Map<String, String> httpHeaders) {
    this.httpHeaders = httpHeaders != null ? new LinkedHashMap<>(httpHeaders) : new LinkedHashMap<>();
  }

  public Map<String, String> getHttpParams() {
    return httpParams;
  }

  public void setHttpParams(Map<String, String> httpParams) {
    this.httpParams = httpParams != null ? new LinkedHashMap<>(httpParams) : new LinkedHashMap<>();
  }

  public String getResponsePath() {
    return responsePath;
  }

  public void setResponsePath(String responsePath) {
    this.responsePath = responsePath;
  }

  public String getDatasourceId() {
    return datasourceId;
  }

  public void setDatasourceId(String datasourceId) {
    this.datasourceId = datasourceId;
  }

  /** True when this tank is an HTTP/REST datasource (Slice C). */
  public boolean isHttpAdapter() {
    if (adapterType == null || adapterType.isBlank()) {
      return false;
    }
    String n = adapterType.trim().toUpperCase(Locale.ROOT);
    return ADAPTER_HTTP.equals(n) || ADAPTER_REST.equals(n);
  }

  /**
   * True when this tank references a named allow-listed JDBC datasource
   * (datasource write slice). The id is a catalog token — never a JDBC URL.
   */
  public boolean isDatasourceAdapter() {
    if (datasourceId == null || datasourceId.isBlank()) {
      return false;
    }
    if (adapterType == null || adapterType.isBlank()) {
      return true;
    }
    String n = adapterType.trim().toUpperCase(Locale.ROOT);
    return ADAPTER_SQL.equals(n) || ADAPTER_JDBC.equals(n);
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof BackendTankStageIr that)) {
      return false;
    }
    return present == that.present
        && joinCount == that.joinCount
        && Objects.equals(tables, that.tables)
        && Objects.equals(joins, that.joins)
        && Objects.equals(adapterType, that.adapterType)
        && Objects.equals(url, that.url)
        && Objects.equals(httpMethod, that.httpMethod)
        && Objects.equals(httpHeaders, that.httpHeaders)
        && Objects.equals(httpParams, that.httpParams)
        && Objects.equals(responsePath, that.responsePath)
        && Objects.equals(datasourceId, that.datasourceId);
  }

  @Override
  public int hashCode() {
    return Objects.hash(
        present,
        tables,
        joins,
        joinCount,
        adapterType,
        url,
        httpMethod,
        httpHeaders,
        httpParams,
        responsePath,
        datasourceId);
  }
}
