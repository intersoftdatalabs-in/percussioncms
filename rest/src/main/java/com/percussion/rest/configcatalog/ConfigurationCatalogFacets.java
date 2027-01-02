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
 * Server-driven browse facets for the configuration catalog (#9482, child of #9029). Returned by
 * {@code GET /configcatalog/facets} so the Admin UI populates its category/source-file filter
 * dropdowns and pill counts from the catalog itself — adding a category or source file on the
 * backend requires no UI list edit.
 *
 * <p>Facets are computed over the entries visible to the calling role (Admin or Designer; a
 * Designer-only caller never sees facets derived solely from ADMIN-visibility entries). Counts
 * summarize the full visible catalog, unfiltered by the browse search params.
 */
@XmlRootElement(name = "ConfigurationCatalogFacets")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(
    description =
        "Server-driven configuration catalog browse facets: distinct visible categories and source"
            + " files plus summary counts")
public class ConfigurationCatalogFacets {

  private List<String> categories;
  private List<String> sourceFiles;
  private int total;
  private int modifiedCount;
  private int pendingRestartCount;
  private int readOnlyCount;
  private int writableCount;
  private Boolean canEdit;
  private int inMemoryDriftCount;
  private int secretCount;
  private int restartRequiredCount;
  private List<String> types;

  public ConfigurationCatalogFacets() {}

  /** Distinct categories present in the visible catalog, sorted case-insensitively. */
  @Schema(description = "Distinct categories in the visible catalog, sorted case-insensitively")
  public List<String> getCategories() {
    return categories;
  }

  public void setCategories(List<String> categories) {
    this.categories = categories;
  }

  /** Distinct source files present in the visible catalog, sorted case-insensitively. */
  @Schema(description = "Distinct source files in the visible catalog, sorted case-insensitively")
  public List<String> getSourceFiles() {
    return sourceFiles;
  }

  public void setSourceFiles(List<String> sourceFiles) {
    this.sourceFiles = sourceFiles;
  }

  /** Total number of entries visible to the caller. */
  @Schema(description = "Total visible catalog entries")
  public int getTotal() {
    return total;
  }

  public void setTotal(int total) {
    this.total = total;
  }

  /** Visible entries whose live value differs from the shipped default. */
  @Schema(description = "Visible entries modified from the shipped default")
  public int getModifiedCount() {
    return modifiedCount;
  }

  public void setModifiedCount(int modifiedCount) {
    this.modifiedCount = modifiedCount;
  }

  /** Visible entries currently pending a restart. */
  @Schema(description = "Visible entries pending restart")
  public int getPendingRestartCount() {
    return pendingRestartCount;
  }

  public void setPendingRestartCount(int pendingRestartCount) {
    this.pendingRestartCount = pendingRestartCount;
  }

  /** Visible read-only (discovered domain) entries. */
  @Schema(description = "Visible read-only entries")
  public int getReadOnlyCount() {
    return readOnlyCount;
  }

  public void setReadOnlyCount(int readOnlyCount) {
    this.readOnlyCount = readOnlyCount;
  }

  /** Visible writable entries (total minus read-only). */
  @Schema(description = "Visible writable entries")
  public int getWritableCount() {
    return writableCount;
  }

  public void setWritableCount(int writableCount) {
    this.writableCount = writableCount;
  }

  /**
   * Caller write capability (#9653): {@code true} when the calling user may modify catalog values
   * (Admin role), {@code false} for read-only Designer callers (who may browse/export only). The
   * Admin UI uses this to render the role-aware read-only state without waiting for a 403.
   * {@code null} only on legacy payloads that do not report it; clients treat absent as editable.
   */
  @Schema(
      description =
          "True when the calling role can edit catalog values (Admin); false for read-only"
              + " Designer callers")
  public Boolean getCanEdit() {
    return canEdit;
  }

  public void setCanEdit(Boolean canEdit) {
    this.canEdit = canEdit;
  }

  /**
   * Visible {@code server.properties} entries whose live in-memory value differs from the value
   * currently on disk (#9838). Drives the count shown next to the **Drifted only** filter toggle.
   */
  @Schema(
      description =
          "Visible server.properties entries whose in-memory value differs from the on-disk value"
              + " (#9838)")
  public int getInMemoryDriftCount() {
    return inMemoryDriftCount;
  }

  public void setInMemoryDriftCount(int inMemoryDriftCount) {
    this.inMemoryDriftCount = inMemoryDriftCount;
  }

  /** Visible secret/credential entries (#9908). Drives the count next to the Secret only toggle. */
  @Schema(description = "Visible secret entries (#9908)")
  public int getSecretCount() {
    return secretCount;
  }

  public void setSecretCount(int secretCount) {
    this.secretCount = secretCount;
  }

  /**
   * Visible entries that require a restart to take effect (#9908) — distinct from entries
   * currently pending restart after an edit. Drives the Restart required only toggle count.
   */
  @Schema(description = "Visible restart-required entries (#9908)")
  public int getRestartRequiredCount() {
    return restartRequiredCount;
  }

  public void setRestartRequiredCount(int restartRequiredCount) {
    this.restartRequiredCount = restartRequiredCount;
  }

  /** Distinct data types present in the visible catalog, sorted case-insensitively (#9908). */
  @Schema(description = "Distinct data types in the visible catalog, sorted case-insensitively (#9908)")
  public List<String> getTypes() {
    return types;
  }

  public void setTypes(List<String> types) {
    this.types = types;
  }
}
