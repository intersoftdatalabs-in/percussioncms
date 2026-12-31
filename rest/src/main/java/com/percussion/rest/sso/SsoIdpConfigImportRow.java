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

/**
 * One per-provider row of an SSO identity-provider bundle import preview/apply (#9568, parent
 * #8977). Never carries secret material: {@code secretPreserved} only records that a redacted
 * placeholder was supplied for an existing provider so the stored secret is kept.
 */
@XmlRootElement(name = "SsoIdpConfigImportRow")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Per-provider import outcome (create, update, or validation error)")
public class SsoIdpConfigImportRow {

  /** New provider id (no stored configuration with that id). */
  public static final String ACTION_CREATE = "CREATE";

  /** Existing provider configuration replaced, preserving stored secrets when placeholders are sent. */
  public static final String ACTION_UPDATE = "UPDATE";

  /** Entry failed validation; the message explains why and no state was changed for it. */
  public static final String ACTION_ERROR = "ERROR";

  private String id;
  private String action;
  private Boolean secretPreserved;
  private Boolean applied;
  private String error;

  public SsoIdpConfigImportRow() {}

  @Schema(description = "Provider id (normalized when valid)")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "CREATE, UPDATE, or ERROR")
  public String getAction() {
    return action;
  }

  public void setAction(String action) {
    this.action = action;
  }

  @Schema(
      description =
          "True when the entry supplied redacted secret placeholders for an existing provider"
              + " and the stored secrets were preserved")
  public Boolean getSecretPreserved() {
    return secretPreserved;
  }

  public void setSecretPreserved(Boolean secretPreserved) {
    this.secretPreserved = secretPreserved;
  }

  @Schema(description = "True when this row was written by an apply (false on dry-run/error)")
  public Boolean getApplied() {
    return applied;
  }

  public void setApplied(Boolean applied) {
    this.applied = applied;
  }

  @Schema(description = "Validation error message for ERROR rows")
  public String getError() {
    return error;
  }

  public void setError(String error) {
    this.error = error;
  }
}
