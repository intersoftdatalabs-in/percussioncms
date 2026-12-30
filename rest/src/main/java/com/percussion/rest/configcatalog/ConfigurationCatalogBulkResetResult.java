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

package com.percussion.rest.configcatalog;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Result of {@code POST /configcatalog/reset-bulk} (#9655): per-key current-to-default diff rows
 * plus summary counts. On {@code dryRun=true} no backing file is modified ({@code applied=false},
 * {@code appliedCount=0}); on {@code dryRun=false} every changed key is backed up, written
 * atomically, audit-logged with action {@code RESET}, and restart-required keys are marked
 * pending-restart.
 */
@XmlRootElement(name = "ConfigurationCatalogBulkResetResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Bulk configuration catalog reset preview/apply result (secrets masked)")
public class ConfigurationCatalogBulkResetResult {

  private Boolean dryRun;
  private Boolean applied;
  private Integer requestedCount;
  private Integer changedCount;
  private Integer unchangedCount;
  private Integer invalidCount;
  private Integer appliedCount;
  private List<String> restartRequiredKeys;
  private List<String> backupFileNames;
  private List<ConfigurationCatalogBulkResetRow> rows;

  public ConfigurationCatalogBulkResetResult() {}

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

  public Integer getRequestedCount() {
    return requestedCount;
  }

  public void setRequestedCount(Integer requestedCount) {
    this.requestedCount = requestedCount;
  }

  public Integer getChangedCount() {
    return changedCount;
  }

  public void setChangedCount(Integer changedCount) {
    this.changedCount = changedCount;
  }

  public Integer getUnchangedCount() {
    return unchangedCount;
  }

  public void setUnchangedCount(Integer unchangedCount) {
    this.unchangedCount = unchangedCount;
  }

  public Integer getInvalidCount() {
    return invalidCount;
  }

  public void setInvalidCount(Integer invalidCount) {
    this.invalidCount = invalidCount;
  }

  public Integer getAppliedCount() {
    return appliedCount;
  }

  public void setAppliedCount(Integer appliedCount) {
    this.appliedCount = appliedCount;
  }

  @Schema(description = "Keys among the CHANGED rows that require a CMS restart")
  public List<String> getRestartRequiredKeys() {
    return restartRequiredKeys;
  }

  public void setRestartRequiredKeys(List<String> restartRequiredKeys) {
    this.restartRequiredKeys = restartRequiredKeys;
  }

  @Schema(description = "Timestamped backup file names created before an apply (empty on dry-run)")
  public List<String> getBackupFileNames() {
    return backupFileNames;
  }

  public void setBackupFileNames(List<String> backupFileNames) {
    this.backupFileNames = backupFileNames;
  }

  public List<ConfigurationCatalogBulkResetRow> getRows() {
    return rows;
  }

  public void setRows(List<ConfigurationCatalogBulkResetRow> rows) {
    this.rows = rows;
  }
}
