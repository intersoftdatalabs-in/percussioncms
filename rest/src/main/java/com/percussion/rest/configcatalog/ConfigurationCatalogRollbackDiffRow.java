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
 * One file-wide rollback diff row (#9702): a catalog key sharing the requested key's source file
 * whose live value differs from the value stored in the rollback snapshot.
 *
 * <p>Secret entries never echo a raw value: {@code currentValue} and {@code backupValue} are the
 * mask {@code ********} (or null when unset), exactly like catalog entries and history entries.
 * Only keys whose raw values actually differ produce a row, so every row is a key a rollback
 * would revert — the requested key when it changed, plus any sibling keys in the same file.
 */
@XmlRootElement(name = "ConfigurationCatalogRollbackDiffRow")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One affected-key row of a file-wide configuration rollback diff (secrets masked)")
public class ConfigurationCatalogRollbackDiffRow {

  private String key;
  private String sourceFile;
  private String currentValue;
  private String backupValue;
  private Boolean secret;
  private Boolean restartRequired;

  public ConfigurationCatalogRollbackDiffRow() {}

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

  @Schema(description = "Live value before rollback; secret entries are always masked")
  public String getCurrentValue() {
    return currentValue;
  }

  public void setCurrentValue(String currentValue) {
    this.currentValue = currentValue;
  }

  @Schema(description = "Value stored in the rollback snapshot (after rollback); secrets are always masked")
  public String getBackupValue() {
    return backupValue;
  }

  public void setBackupValue(String backupValue) {
    this.backupValue = backupValue;
  }

  @Schema(description = "True when the entry is classified secret and its values are masked")
  public Boolean getSecret() {
    return secret;
  }

  public void setSecret(Boolean secret) {
    this.secret = secret;
  }

  @Schema(description = "True when the key requires a CMS restart to take effect")
  public Boolean getRestartRequired() {
    return restartRequired;
  }

  public void setRestartRequired(Boolean restartRequired) {
    this.restartRequired = restartRequired;
  }
}
