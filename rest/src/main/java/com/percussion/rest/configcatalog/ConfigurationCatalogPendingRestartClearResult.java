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
import java.util.List;

/**
 * Result of {@code POST /configcatalog/pending-restart/clear} (#9704, child of #9029): the
 * pending-restart records that were actually cleared (metadata only), the count cleared, and how
 * many pending-restart records remain. Clearing a key with no pending record is a harmless no-op
 * and is not listed in {@link #getClearedKeys()} or audited.
 */
@XmlRootElement(name = "ConfigurationCatalogPendingRestartClearResult")
@JsonRootName("ConfigurationCatalogPendingRestartClearResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Result of clearing pending-restart state (metadata only)")
public class ConfigurationCatalogPendingRestartClearResult {

  private List<String> clearedKeys;
  private List<ConfigurationCatalogPendingRestartEntry> clearedEntries;
  private int clearedCount;
  private int remainingCount;

  public ConfigurationCatalogPendingRestartClearResult() {}

  public ConfigurationCatalogPendingRestartClearResult(
      List<String> clearedKeys,
      List<ConfigurationCatalogPendingRestartEntry> clearedEntries,
      int clearedCount,
      int remainingCount) {
    this.clearedKeys = clearedKeys;
    this.clearedEntries = clearedEntries;
    this.clearedCount = clearedCount;
    this.remainingCount = remainingCount;
  }

  /** Catalog keys whose pending-restart records were cleared by this call. */
  @Schema(description = "Catalog keys whose pending-restart records were cleared")
  public List<String> getClearedKeys() {
    return clearedKeys;
  }

  public void setClearedKeys(List<String> clearedKeys) {
    this.clearedKeys = clearedKeys;
  }

  /** The cleared records with their owning node id, actor, and change timestamp. */
  @Schema(description = "Cleared pending-restart records (metadata only)")
  public List<ConfigurationCatalogPendingRestartEntry> getClearedEntries() {
    return clearedEntries;
  }

  public void setClearedEntries(List<ConfigurationCatalogPendingRestartEntry> clearedEntries) {
    this.clearedEntries = clearedEntries;
  }

  /** Number of pending-restart records cleared by this call. */
  @Schema(description = "Number of pending-restart records cleared")
  public int getClearedCount() {
    return clearedCount;
  }

  public void setClearedCount(int clearedCount) {
    this.clearedCount = clearedCount;
  }

  /** Number of pending-restart records still present after the clear. */
  @Schema(description = "Number of pending-restart records remaining after the clear")
  public int getRemainingCount() {
    return remainingCount;
  }

  public void setRemainingCount(int remainingCount) {
    this.remainingCount = remainingCount;
  }
}
