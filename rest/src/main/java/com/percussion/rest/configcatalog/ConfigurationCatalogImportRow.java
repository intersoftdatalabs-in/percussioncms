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
 * One per-key diff/validation row returned by {@code POST /configcatalog/import} (#9120).
 *
 * <p>Secret entries never echo a raw value: {@code currentValue} and {@code proposedValue} are the
 * mask {@code ********} (or null when unset). {@code status} is one of {@link #STATUS_CHANGED},
 * {@link #STATUS_UNCHANGED}, {@link #STATUS_INVALID}, {@link #STATUS_SKIPPED_SECRET}, or {@link
 * #STATUS_UNKNOWN_KEY}. {@code validationError} is populated for {@code INVALID} and {@code
 * UNKNOWN_KEY} rows and never contains a raw secret value.
 */
@XmlRootElement(name = "ConfigurationCatalogImportRow")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Per-key configuration import diff/validation row (secrets masked)")
public class ConfigurationCatalogImportRow {

  /** Valid change; applied when dryRun=false. */
  public static final String STATUS_CHANGED = "CHANGED";

  /** Proposed value already matches the live value — nothing to write. */
  public static final String STATUS_UNCHANGED = "UNCHANGED";

  /** Proposed value failed catalog validation — blocks apply; nothing written. */
  public static final String STATUS_INVALID = "INVALID";

  /** Secret entry proposed blank or masked — stored secret is kept (never overwritten). */
  public static final String STATUS_SKIPPED_SECRET = "SKIPPED_SECRET";

  /** Key is not in the Server/JVM catalog — blocks apply; nothing written. */
  public static final String STATUS_UNKNOWN_KEY = "UNKNOWN_KEY";

  private String key;
  private String sourceFile;
  private String currentValue;
  private String proposedValue;
  private String status;
  private Boolean restartRequired;
  private String validationError;
  private Boolean selected;
  private String concurrencyToken;

  public ConfigurationCatalogImportRow() {}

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

  @Schema(description = "Live value before import; secret entries are always masked")
  public String getCurrentValue() {
    return currentValue;
  }

  public void setCurrentValue(String currentValue) {
    this.currentValue = currentValue;
  }

  @Schema(description = "Proposed value; secret entries are always masked (********)")
  public String getProposedValue() {
    return proposedValue;
  }

  public void setProposedValue(String proposedValue) {
    this.proposedValue = proposedValue;
  }

  @Schema(
      description =
          "CHANGED | UNCHANGED | INVALID | SKIPPED_SECRET | UNKNOWN_KEY")
  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  @Schema(description = "True when the key requires a CMS restart to take effect")
  public Boolean getRestartRequired() {
    return restartRequired;
  }

  public void setRestartRequired(Boolean restartRequired) {
    this.restartRequired = restartRequired;
  }

  @Schema(description = "Validation or lookup error for INVALID/UNKNOWN_KEY rows")
  public String getValidationError() {
    return validationError;
  }

  public void setValidationError(String validationError) {
    this.validationError = validationError;
  }

  /**
   * Selective-import membership (#9703): {@code true} when the row's key was in the request's
   * {@code selectedKeys}, {@code false} when the row was excluded from a selective apply.
   * {@code null} on legacy all-or-nothing results (no {@code selectedKeys} supplied).
   */
  @Schema(description = "True when selected for a selective apply; null in legacy all-or-nothing mode")
  public Boolean getSelected() {
    return selected;
  }

  public void setSelected(Boolean selected) {
    this.selected = selected;
  }

  /**
   * Opaque optimistic-concurrency token for the row key's live value at preview time (#9905).
   * Echo the previewed tokens back on an apply via the request's {@code expectedTokens} map so a
   * concurrent change since the preview is rejected with HTTP 409 instead of silently overwritten.
   * Always safe to expose (keyed server-side HMAC, never a raw secret value). {@code null} for
   * unknown keys.
   */
  @Schema(
      description =
          "Opaque optimistic-concurrency token of the live value at preview time; echo as"
              + " expectedTokens on apply for 409-on-stale protection (#9905)")
  public String getConcurrencyToken() {
    return concurrencyToken;
  }

  public void setConcurrencyToken(String concurrencyToken) {
    this.concurrencyToken = concurrencyToken;
  }
}
