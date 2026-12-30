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

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Bulk reset-to-default request for {@code POST /configcatalog/reset-bulk} (#9655, child of #9029).
 * Carries an explicit list of catalog keys and a {@code dryRun} flag.
 *
 * <p>{@code dryRun} defaults to {@code true}: when absent/null the server computes the exact
 * current-to-default diff rows without modifying any backing file. Set {@code dryRun=false} only
 * after reviewing the preview to apply the resets.
 */
@XmlRootElement(name = "ConfigurationCatalogBulkResetRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Bulk configuration catalog reset request (preview by default)")
public class ConfigurationCatalogBulkResetRequest {

  private List<String> keys;
  private Boolean dryRun;

  public ConfigurationCatalogBulkResetRequest() {}

  public ConfigurationCatalogBulkResetRequest(List<String> keys, Boolean dryRun) {
    this.keys = keys;
    this.dryRun = dryRun;
  }

  /** Explicit catalog keys to reset to their shipped defaults. */
  @Schema(description = "Catalog keys to reset to their shipped default values")
  public List<String> getKeys() {
    return keys;
  }

  public void setKeys(List<String> keys) {
    this.keys = keys;
  }

  /**
   * {@code true} (also the default when null) computes the diff preview without writes; {@code
   * false} applies the resets after backing up each touched source file.
   */
  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  @JsonIgnore
  @Schema(description = "True when dryRun is absent/null — preview is the safe default.")
  public boolean isDryRunEnabled() {
    return dryRun == null || dryRun;
  }
}
