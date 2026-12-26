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

/**
 * One timestamped backup snapshot in a key's configuration history (#9121), returned by {@code GET
 * /configcatalog/{key}/history}.
 *
 * <p>The diff is expressed relative to a rollback to this snapshot: {@code currentValue} is the
 * live value <em>before</em> a rollback and {@code backupValue} is the value stored in this backup
 * (<em>after</em> rolling back to it). {@code changed} tells whether the two differ — computed
 * from the raw values server-side, so for secret keys the boolean is the only signal and both
 * values stay masked.
 *
 * <p>Secret entries never carry a raw value: {@code currentValue} and {@code backupValue} are the
 * literal mask {@code ********} when a value is present (null when unset), exactly like catalog
 * entries. {@code backupId} is the managed backup file name (never a path) accepted by {@code
 * POST /configcatalog/{key}/rollback?backupId=...}.
 */
@XmlRootElement(name = "ConfigurationCatalogHistoryEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One timestamped configuration backup snapshot with its masked key-level diff")
public class ConfigurationCatalogHistoryEntry {

  private String key;
  private String sourceFile;
  private String backupId;
  private String timestamp;
  private String currentValue;
  private String backupValue;
  private Boolean changed;
  private Boolean secret;
  private Boolean restartRequired;

  public ConfigurationCatalogHistoryEntry() {}

  public String getKey() {
    return key;
  }

  public void setKey(String key) {
    this.key = key;
  }

  public String getSourceFile() {
    return sourceFile;
  }

  public void setSourceFile(String sourceFile) {
    this.sourceFile = sourceFile;
  }

  @Schema(
      description =
          "Managed backup file name (e.g. server.properties.bak.20260101000000000); pass as the"
              + " backupId rollback parameter to restore this snapshot")
  public String getBackupId() {
    return backupId;
  }

  public void setBackupId(String backupId) {
    this.backupId = backupId;
  }

  @Schema(description = "ISO-8601 instant the backup was taken (UTC)")
  public String getTimestamp() {
    return timestamp;
  }

  public void setTimestamp(String timestamp) {
    this.timestamp = timestamp;
  }

  @Schema(
      description =
          "Live value before a rollback to this backup; secret entries are always masked")
  public String getCurrentValue() {
    return currentValue;
  }

  public void setCurrentValue(String currentValue) {
    this.currentValue = currentValue;
  }

  @Schema(
      description =
          "Value stored in this backup (the value a rollback to it would restore); secret"
              + " entries are always masked")
  public String getBackupValue() {
    return backupValue;
  }

  public void setBackupValue(String backupValue) {
    this.backupValue = backupValue;
  }

  @Schema(description = "True when the backup value differs from the live value")
  public Boolean getChanged() {
    return changed;
  }

  public void setChanged(Boolean changed) {
    this.changed = changed;
  }

  public Boolean getSecret() {
    return secret;
  }

  public void setSecret(Boolean secret) {
    this.secret = secret;
  }

  @Schema(description = "True when rolling back this key requires a CMS restart")
  public Boolean getRestartRequired() {
    return restartRequired;
  }

  public void setRestartRequired(Boolean restartRequired) {
    this.restartRequired = restartRequired;
  }
}
