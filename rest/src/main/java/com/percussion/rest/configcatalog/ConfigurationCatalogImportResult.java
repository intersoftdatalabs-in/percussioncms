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
 * Result of {@code POST /configcatalog/import} (#9120): the per-key diff/validation rows plus
 * summary counts. On {@code dryRun=true} no backing file was modified ({@code applied=false},
 * {@code appliedCount=0}); on {@code dryRun=false} valid changes were applied atomically after a
 * timestamped backup of each touched source file ({@code backupFileNames}) and every change was
 * audit-logged with masked values.
 */
@XmlRootElement(name = "ConfigurationCatalogImportResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Configuration catalog import diff/apply result (secrets masked)")
public class ConfigurationCatalogImportResult {

  private Boolean dryRun;
  private String schemaVersion;
  private Boolean applied;
  private Integer changedCount;
  private Integer unchangedCount;
  private Integer invalidCount;
  private Integer skippedCount;
  private Integer excludedCount;
  private Integer selectedCount;
  private Integer appliedCount;
  private List<String> restartRequiredKeys;
  private List<String> backupFileNames;
  private List<ConfigurationCatalogImportRow> rows;

  public ConfigurationCatalogImportResult() {}

  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  public String getSchemaVersion() {
    return schemaVersion;
  }

  public void setSchemaVersion(String schemaVersion) {
    this.schemaVersion = schemaVersion;
  }

  @Schema(description = "True only when dryRun=false and the apply completed")
  public Boolean getApplied() {
    return applied;
  }

  public void setApplied(Boolean applied) {
    this.applied = applied;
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

  public Integer getSkippedCount() {
    return skippedCount;
  }

  public void setSkippedCount(Integer skippedCount) {
    this.skippedCount = skippedCount;
  }

  /**
   * Rows excluded by a selective {@code selectedKeys} filter (#9703); {@code 0} in legacy
   * all-or-nothing mode. Excluded rows are still reported in {@code rows} but never written and
   * (when {@code INVALID}/{@code UNKNOWN_KEY}) never block a selective apply.
   */
  @Schema(description = "Rows excluded by selectedKeys (0 in legacy all-or-nothing mode)")
  public Integer getExcludedCount() {
    return excludedCount;
  }

  public void setExcludedCount(Integer excludedCount) {
    this.excludedCount = excludedCount;
  }

  /**
   * Rows named by a selective {@code selectedKeys} filter (#9703); equal to the row count in
   * legacy mode. Selected {@code CHANGED} rows are the applicable set on apply.
   */
  @Schema(description = "Rows named by selectedKeys (all rows in legacy mode)")
  public Integer getSelectedCount() {
    return selectedCount;
  }

  public void setSelectedCount(Integer selectedCount) {
    this.selectedCount = selectedCount;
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

  public List<ConfigurationCatalogImportRow> getRows() {
    return rows;
  }

  public void setRows(List<ConfigurationCatalogImportRow> rows) {
    this.rows = rows;
  }
}
