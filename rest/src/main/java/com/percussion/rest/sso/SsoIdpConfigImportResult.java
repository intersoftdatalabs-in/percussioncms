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

package com.percussion.rest.sso;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Result of {@code POST /sso/idp-configs/import} (#9568, parent #8977): per-provider rows plus
 * summary counts. On {@code dryRun=true} nothing is persisted ({@code applied=false}, {@code
 * appliedCount=0}); on {@code dryRun=false} every valid entry is written atomically and each
 * create/update is audited with a redacted summary.
 */
@XmlRootElement(name = "SsoIdpConfigImportResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "SSO identity provider bundle import preview/apply result (secrets never echoed)")
public class SsoIdpConfigImportResult {

  private Boolean dryRun;
  private Boolean applied;
  private String schemaVersion;
  private Integer createdCount;
  private Integer updatedCount;
  private Integer errorCount;
  private Integer appliedCount;
  private List<SsoIdpConfigImportRow> rows = new ArrayList<>();

  public SsoIdpConfigImportResult() {}

  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  @Schema(description = "True only when dryRun=false and the apply completed")
  public Boolean getApplied() {
    return applied;
  }

  public void setApplied(Boolean applied) {
    this.applied = applied;
  }

  public String getSchemaVersion() {
    return schemaVersion;
  }

  public void setSchemaVersion(String schemaVersion) {
    this.schemaVersion = schemaVersion;
  }

  @Schema(description = "Providers that would be created (dry-run) or were created")
  public Integer getCreatedCount() {
    return createdCount;
  }

  public void setCreatedCount(Integer createdCount) {
    this.createdCount = createdCount;
  }

  @Schema(description = "Existing providers that would be updated (dry-run) or were updated")
  public Integer getUpdatedCount() {
    return updatedCount;
  }

  public void setUpdatedCount(Integer updatedCount) {
    this.updatedCount = updatedCount;
  }

  @Schema(description = "Entries that failed validation")
  public Integer getErrorCount() {
    return errorCount;
  }

  public void setErrorCount(Integer errorCount) {
    this.errorCount = errorCount;
  }

  @Schema(description = "Rows written by an apply (0 on dry-run)")
  public Integer getAppliedCount() {
    return appliedCount;
  }

  public void setAppliedCount(Integer appliedCount) {
    this.appliedCount = appliedCount;
  }

  public List<SsoIdpConfigImportRow> getRows() {
    return rows;
  }

  public void setRows(List<SsoIdpConfigImportRow> rows) {
    this.rows = rows != null ? new ArrayList<>(rows) : new ArrayList<>();
  }
}
