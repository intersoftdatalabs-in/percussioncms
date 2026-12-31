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

/**
 * One durable configuration change audit record (#9190), returned by {@code GET
 * /configcatalog/audit}.
 *
 * <p>Every accepted catalog write appends one entry: {@code action} is {@code UPDATE}, {@code
 * IMPORT} (applied import rows only; dry runs are never audited), {@code ROLLBACK}, {@code RESET}
 * (#9481), or {@code CLEAR} (pending-restart metadata clear, #9704; values are never involved and
 * both masked value fields are null). {@code
 * oldValueMasked} / {@code newValueMasked} are ALWAYS secret-masked server-side — a secret key's
 * audit values are the literal mask {@code ********} (or {@code <unset>} when the value was
 * unset), never the raw secret. {@code backupFileName} is the managed backup file name (never a
 * path) created for the change, when one exists.
 *
 * <p>Wire root {@code ConfigurationCatalogAuditEntry} matches the CXF/Jackson
 * {@code WRAP_ROOT_VALUE} provider; clients unwrap before reading fields.
 */
@XmlRootElement(name = "ConfigurationCatalogAuditEntry")
@JsonRootName("ConfigurationCatalogAuditEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One durable configuration change audit record with masked old/new values")
public class ConfigurationCatalogAuditEntry {

  /** Action recorded when a value is changed through the typed write endpoint. */
  public static final String ACTION_UPDATE = "UPDATE";

  /** Action recorded for each applied (non-dry-run) import row. */
  public static final String ACTION_IMPORT = "IMPORT";

  /** Action recorded when a key is rolled back to a backup snapshot. */
  public static final String ACTION_ROLLBACK = "ROLLBACK";

  /** Action recorded when a key is reset to its shipped catalog default (#9481). */
  public static final String ACTION_RESET = "RESET";

  /**
   * Action recorded when a pending-restart record is cleared (#9704); metadata-only — no
   * configuration value changed, so both masked value fields are null.
   */
  public static final String ACTION_CLEAR = "CLEAR";

  private String key;
  private String action;
  private String actor;
  private String timestamp;
  private String sourceFile;
  private String oldValueMasked;
  private String newValueMasked;
  private Boolean restartRequired;
  private String backupFileName;

  public ConfigurationCatalogAuditEntry() {}

  @Schema(description = "Catalog configuration key that changed (e.g. bindPort)")
  public String getKey() {
    return key;
  }

  public void setKey(String key) {
    this.key = key;
  }

  @Schema(description = "Change action: UPDATE, IMPORT (apply only), ROLLBACK, RESET, or CLEAR")
  public String getAction() {
    return action;
  }

  public void setAction(String action) {
    this.action = action;
  }

  @Schema(description = "Authenticated user name that performed the change")
  public String getActor() {
    return actor;
  }

  public void setActor(String actor) {
    this.actor = actor;
  }

  @Schema(description = "ISO-8601 instant the change was accepted (UTC)")
  public String getTimestamp() {
    return timestamp;
  }

  public void setTimestamp(String timestamp) {
    this.timestamp = timestamp;
  }

  @Schema(description = "Source file backing the key (e.g. server.properties or config.xml)")
  public String getSourceFile() {
    return sourceFile;
  }

  public void setSourceFile(String sourceFile) {
    this.sourceFile = sourceFile;
  }

  @Schema(
      description =
          "Value before the change; secret keys are always masked (******** or <unset>)")
  public String getOldValueMasked() {
    return oldValueMasked;
  }

  public void setOldValueMasked(String oldValueMasked) {
    this.oldValueMasked = oldValueMasked;
  }

  @Schema(
      description =
          "Value after the change; secret keys are always masked (******** or <unset>)")
  public String getNewValueMasked() {
    return newValueMasked;
  }

  public void setNewValueMasked(String newValueMasked) {
    this.newValueMasked = newValueMasked;
  }

  @Schema(description = "True when the changed key requires a CMS restart to take effect")
  public Boolean getRestartRequired() {
    return restartRequired;
  }

  public void setRestartRequired(Boolean restartRequired) {
    this.restartRequired = restartRequired;
  }

  @Schema(description = "Managed backup file name created for this change (never a path)")
  public String getBackupFileName() {
    return backupFileName;
  }

  public void setBackupFileName(String backupFileName) {
    this.backupFileName = backupFileName;
  }
}
