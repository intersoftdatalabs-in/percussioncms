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
package com.percussion.rest.templates;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import jakarta.xml.bind.annotation.XmlType;
import java.util.ArrayList;
import java.util.List;

/**
 * Paged query result for stored assembly-template versions (#7569, parent #7546).
 *
 * <p>Deliberately a plain envelope (not an {@code ArrayList} subclass): Jackson serializes
 * collection subclasses as bare arrays and would silently drop the {@code total}, so the page
 * total must live on a POJO (same shape as {@code SystemAuditLogPage}). Wire root {@code
 * TemplateVersionList} matches {@code WRAP_ROOT_VALUE}/{@code UNWRAP_ROOT_VALUE}
 * (JacksonContextResolver).
 */
@XmlRootElement(name = "TemplateVersionList")
@JsonRootName(value = "TemplateVersionList")
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonPropertyOrder()
@XmlType(propOrder = {})
@Schema(description = "Newest-first page of stored assembly-template versions")
public class TemplateVersionList {

  @Schema(description = "Stored versions, newest first")
  private List<TemplateVersion> versions = new ArrayList<>();

  @Schema(description = "Total stored revisions for the template (before paging)")
  private long total;

  @Schema(description = "Zero-based offset into the newest-first sequence")
  private int offset;

  @Schema(description = "Requested page size (server clamps)")
  private int limit;

  public TemplateVersionList() {
    super();
  }

  public TemplateVersionList(List<TemplateVersion> versions, long total, int offset, int limit) {
    this.versions = versions != null ? new ArrayList<>(versions) : new ArrayList<>();
    this.total = total;
    this.offset = offset;
    this.limit = limit;
  }

  public List<TemplateVersion> getVersions() {
    return versions;
  }

  public void setVersions(List<TemplateVersion> versions) {
    this.versions = versions != null ? new ArrayList<>(versions) : new ArrayList<>();
  }

  public long getTotal() {
    return total;
  }

  public void setTotal(long total) {
    this.total = total;
  }

  public int getOffset() {
    return offset;
  }

  public void setOffset(int offset) {
    this.offset = offset;
  }

  public int getLimit() {
    return limit;
  }

  public void setLimit(int limit) {
    this.limit = limit;
  }
}
