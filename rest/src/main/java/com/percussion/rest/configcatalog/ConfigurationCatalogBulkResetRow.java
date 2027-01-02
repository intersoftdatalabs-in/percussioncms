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
 * One per-key current-to-default diff/outcome row returned by {@code
 * POST /configcatalog/reset-bulk} (#9655).
 *
 * <p>Secret entries never echo a raw value: {@code currentValue} and {@code defaultValue} are the
 * mask {@code ********} (or null when unset). {@code status} is one of {@link #STATUS_CHANGED},
 * {@link #STATUS_UNCHANGED}, {@link #STATUS_UNKNOWN_KEY}, {@link #STATUS_READ_ONLY}, or {@link
 * #STATUS_INVALID}. {@code validationError} is populated for blocked rows and never contains a
 * raw secret value.
 */
@XmlRootElement(name = "ConfigurationCatalogBulkResetRow")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Per-key configuration bulk reset diff/outcome row (secrets masked)")
public class ConfigurationCatalogBulkResetRow {

  /** Key differs from its shipped default and is reset when dryRun=false. */
  public static final String STATUS_CHANGED = "CHANGED";

  /** Key already matches its shipped default — nothing to write or audit. */
  public static final String STATUS_UNCHANGED = "UNCHANGED";

  /** Key is not in the catalog — blocks apply; nothing written. */
  public static final String STATUS_UNKNOWN_KEY = "UNKNOWN_KEY";

  /** Key belongs to a read-only discovered domain — blocks apply; nothing written. */
  public static final String STATUS_READ_ONLY = "READ_ONLY";

  /** Reset would violate a cross-key rule — blocks apply; nothing written. */
  public static final String STATUS_INVALID = "INVALID";

  private String key;
  private String sourceFile;
  private String currentValue;
  private String defaultValue;
  private String status;
  private Boolean restartRequired;
  private String validationError;
  private String concurrencyToken;

  public ConfigurationCatalogBulkResetRow() {}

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

  @Schema(description = "Live value before reset; secret entries are always masked")
  public String getCurrentValue() {
    return currentValue;
  }

  public void setCurrentValue(String currentValue) {
    this.currentValue = currentValue;
  }

  @Schema(description = "Shipped default targeted by reset; secret entries are always masked")
  public String getDefaultValue() {
    return defaultValue;
  }

  public void setDefaultValue(String defaultValue) {
    this.defaultValue = defaultValue;
  }

  @Schema(description = "CHANGED | UNCHANGED | UNKNOWN_KEY | READ_ONLY | INVALID")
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

  @Schema(description = "Validation or lookup error for blocked rows")
  public String getValidationError() {
    return validationError;
  }

  public void setValidationError(String validationError) {
    this.validationError = validationError;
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
