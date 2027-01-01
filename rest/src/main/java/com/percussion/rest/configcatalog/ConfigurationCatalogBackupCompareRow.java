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
 * One changed-key row of a backup-versus-backup comparison (#9796): a catalog key sharing the
 * requested key's source file whose raw value differs between the {@code from} and {@code to}
 * snapshots.
 *
 * <p>Secret entries never echo a raw value: {@code fromValue} and {@code toValue} are the mask
 * {@code ********} (or null when unset), exactly like catalog entries and history entries. Only
 * keys whose raw values actually differ produce a row, so every row is a key that changed between
 * the two snapshots.
 */
@XmlRootElement(name = "ConfigurationCatalogBackupCompareRow")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One changed-key row of a backup snapshot comparison (secrets masked)")
public class ConfigurationCatalogBackupCompareRow {

  private String key;
  private String sourceFile;
  private String fromValue;
  private String toValue;
  private Boolean secret;
  private Boolean restartRequired;

  public ConfigurationCatalogBackupCompareRow() {}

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

  @Schema(description = "Value stored in the 'from' snapshot; secret entries are always masked")
  public String getFromValue() {
    return fromValue;
  }

  public void setFromValue(String fromValue) {
    this.fromValue = fromValue;
  }

  @Schema(description = "Value stored in the 'to' snapshot; secret entries are always masked")
  public String getToValue() {
    return toValue;
  }

  public void setToValue(String toValue) {
    this.toValue = toValue;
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
