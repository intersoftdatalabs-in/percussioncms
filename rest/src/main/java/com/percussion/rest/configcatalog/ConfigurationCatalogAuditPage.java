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

package com.percussion.rest.configcatalog;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Paged result of {@code GET /configcatalog/audit} (#9190): the requested slice of durable
 * configuration change audit entries (newest first) plus the filtered {@code total}, the clamped
 * {@code offset}, and the server-clamped page {@code limit}.
 *
 * <p>Wire root {@code ConfigurationCatalogAuditPage} matches the CXF/Jackson {@code
 * WRAP_ROOT_VALUE} provider; clients unwrap before reading {@code entries}/{@code total}.
 */
@XmlRootElement(name = "ConfigurationCatalogAuditPage")
@JsonRootName("ConfigurationCatalogAuditPage")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Paged configuration change audit history query result")
public class ConfigurationCatalogAuditPage {

  private List<ConfigurationCatalogAuditEntry> entries = new ArrayList<>();
  private long total;
  private int offset;
  private int limit;

  public ConfigurationCatalogAuditPage() {}

  public ConfigurationCatalogAuditPage(
      List<ConfigurationCatalogAuditEntry> entries, long total, int offset, int limit) {
    this.entries = entries != null ? entries : new ArrayList<>();
    this.total = total;
    this.offset = offset;
    this.limit = limit;
  }

  @Schema(description = "Audit entries in this page, newest first; masked values only")
  public List<ConfigurationCatalogAuditEntry> getEntries() {
    return entries;
  }

  public void setEntries(List<ConfigurationCatalogAuditEntry> entries) {
    this.entries = entries != null ? entries : new ArrayList<>();
  }

  @Schema(description = "Total entries matching the filters before pagination")
  public long getTotal() {
    return total;
  }

  public void setTotal(long total) {
    this.total = total;
  }

  @Schema(description = "Zero-based offset of the first returned entry")
  public int getOffset() {
    return offset;
  }

  public void setOffset(int offset) {
    this.offset = offset;
  }

  @Schema(description = "Server-clamped page size (default 50, max 200)")
  public int getLimit() {
    return limit;
  }

  public void setLimit(int limit) {
    this.limit = limit;
  }
}
