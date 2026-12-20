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
import java.util.Map;
import java.util.Objects;

/**
 * JSON request body subset for pipeline execute: named parameters and optional update rows.
 *
 * <p>Example query body:
 *
 * <pre>
 * { "params": { "TYPE": "workflow" } }
 * </pre>
 *
 * <p>Example insert body:
 *
 * <pre>
 * { "operation": "insert", "rows": [ { "TYPE": "workflow", "NAME": "wf1" } ] }
 * </pre>
 *
 * <p>Example update body (SET non-key columns; WHERE from {@code keyColumns} values on each row):
 *
 * <pre>
 * {
 *   "operation": "update",
 *   "keyColumns": ["TYPE", "NAME"],
 *   "rows": [ { "TYPE": "workflow", "NAME": "wf1", "LOOKUPVALUE": "99" } ]
 * }
 * </pre>
 *
 * <p>Example delete body:
 *
 * <pre>
 * {
 *   "operation": "delete",
 *   "keyColumns": ["TYPE", "NAME"],
 *   "rows": [ { "TYPE": "locale", "NAME": "en-us" } ]
 * }
 * </pre>
 *
 * <p>When an UPDATE resource allows only one of insert/update/delete, {@code operation} may be
 * omitted and is inferred. When more than one is allowed, {@code operation} is required.
 */
public class PipelineExecuteRequest {

  public static final String OP_INSERT = "insert";
  public static final String OP_UPDATE = "update";
  public static final String OP_DELETE = "delete";

  private String operation;
  private Map<String, Object> params = new LinkedHashMap<>();
  private List<Map<String, Object>> rows = new ArrayList<>();
  private List<String> keyColumns = new ArrayList<>();
  /** Request extension for presentation ({@code .html} applies the result-page XSL). */
  private String requestExtension;
  /** Optional Accept hint ({@code text/html} applies the result-page XSL). */
  private String accept;
  /**
   * Optional 1-based page number for paged query reads (PAG-03). {@code null} (and a
   * {@code null} pageSize) means unpaged: every row returns with no paging metadata.
   */
  private Integer page;
  /**
   * Optional page size for paged query reads (PAG-03). Must be {@code >= 1} when set.
   * Capped by the resource pager {@code maxRowsPerPage} when that stage is present.
   */
  private Integer pageSize;
  /**
   * Server-trusted user-context values (#8351, VAL-04: {@code name}, {@code email}, {@code roles},
   * …) populated by the REST adaptor from the authenticated session. Client-supplied values in a
   * request body are overwritten by the adaptor before execution — never trust this map from the
   * wire.
   */
  private Map<String, Object> userContext = new LinkedHashMap<>();
  /** Server-trusted request headers (#8351, VAL-03), keyed by header name. Adaptor-populated. */
  private Map<String, Object> headers = new LinkedHashMap<>();
  /** Server-trusted request cookies (#8351, VAL-03), keyed by cookie name. Adaptor-populated. */
  private Map<String, Object> cookies = new LinkedHashMap<>();
  /**
   * Server-trusted CMS item status values (#8351, VAL-05), keyed {@code TABLE.COLUMN} over {@code
   * CONTENTSTATUS}/{@code WORKFLOWAPPS}/{@code STATES}. Adaptor-populated from the classic
   * content-item-status document for the {@code sys_contentid} in scope.
   */
  private Map<String, Object> cmsItemStatus = new LinkedHashMap<>();
  /**
   * Server-trusted transport flag (APP-09): {@code true} when the request arrived over TLS.
   * Adaptor-populated from the live servlet request; client body values are overwritten.
   */
  private Boolean secureTransport;
  /**
   * Server-trusted TLS key size in bits (APP-09), or {@code null} when unknown. Adaptor-populated
   * from the servlet key-size attribute; client body values are overwritten.
   */
  private Integer tlsKeyBits;

  public static PipelineExecuteRequest ofParams(Map<String, Object> params) {
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    if (params != null) {
      req.params.putAll(params);
    }
    return req;
  }

  public static PipelineExecuteRequest empty() {
    return new PipelineExecuteRequest();
  }

  public String getOperation() {
    return operation;
  }

  public void setOperation(String operation) {
    this.operation = operation;
  }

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

  /**
   * Mapped column names used as equality WHERE keys for update/delete. Values are taken from each
   * row (or from {@link #params} when used as a single-row body).
   */
  public List<String> getKeyColumns() {
    return keyColumns;
  }

  public void setKeyColumns(List<String> keyColumns) {
    this.keyColumns = keyColumns != null ? new ArrayList<>(keyColumns) : new ArrayList<>();
  }

  public String getRequestExtension() {
    return requestExtension;
  }

  public void setRequestExtension(String requestExtension) {
    this.requestExtension = requestExtension;
  }

  public String getAccept() {
    return accept;
  }

  public void setAccept(String accept) {
    this.accept = accept;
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

  public Map<String, Object> getUserContext() {
    return userContext;
  }

  public void setUserContext(Map<String, Object> userContext) {
    this.userContext =
      userContext != null ? new LinkedHashMap<>(userContext) : new LinkedHashMap<>();
  }

  public Map<String, Object> getHeaders() {
    return headers;
  }

  public void setHeaders(Map<String, Object> headers) {
    this.headers = headers != null ? new LinkedHashMap<>(headers) : new LinkedHashMap<>();
  }

  public Map<String, Object> getCookies() {
    return cookies;
  }

  public void setCookies(Map<String, Object> cookies) {
    this.cookies = cookies != null ? new LinkedHashMap<>(cookies) : new LinkedHashMap<>();
  }

  public Map<String, Object> getCmsItemStatus() {
    return cmsItemStatus;
  }

  public void setCmsItemStatus(Map<String, Object> cmsItemStatus) {
    this.cmsItemStatus =
      cmsItemStatus != null ? new LinkedHashMap<>(cmsItemStatus) : new LinkedHashMap<>();
  }

  public Boolean getSecureTransport() {
    return secureTransport;
  }

  public void setSecureTransport(Boolean secureTransport) {
    this.secureTransport = secureTransport;
  }

  public Integer getTlsKeyBits() {
    return tlsKeyBits;
  }

  public void setTlsKeyBits(Integer tlsKeyBits) {
    this.tlsKeyBits = tlsKeyBits;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineExecuteRequest that)) {
      return false;
    }
    return sameRequestFields(that) && sameTrustedContext(that);
  }

  private boolean sameRequestFields(PipelineExecuteRequest that) {
    return Objects.equals(operation, that.operation)
        && Objects.equals(params, that.params)
        && Objects.equals(rows, that.rows)
        && Objects.equals(keyColumns, that.keyColumns)
        && Objects.equals(requestExtension, that.requestExtension)
        && Objects.equals(accept, that.accept)
        && Objects.equals(page, that.page)
        && Objects.equals(pageSize, that.pageSize);
  }

  private boolean sameTrustedContext(PipelineExecuteRequest that) {
    return Objects.equals(userContext, that.userContext)
        && Objects.equals(headers, that.headers)
        && Objects.equals(cookies, that.cookies)
        && Objects.equals(cmsItemStatus, that.cmsItemStatus)
        && Objects.equals(secureTransport, that.secureTransport)
        && Objects.equals(tlsKeyBits, that.tlsKeyBits);
  }

  @Override
  public int hashCode() {
    return Objects.hash(operation, params, rows, keyColumns, requestExtension, accept, page,
        pageSize, userContext, headers, cookies, cmsItemStatus, secureTransport, tlsKeyBits);
  }
}
