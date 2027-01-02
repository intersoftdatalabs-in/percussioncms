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
import java.util.Map;

/**
 * Redacted configuration catalog import request for {@code POST /configcatalog/import} (#9120,
 * Slice 3 of #9029). Accepts the shape of the redacted export envelope ({@code schemaVersion},
 * {@code exportedAt}, {@code entries}) plus a {@code dryRun} flag; each entry's {@code
 * currentValue} is the proposed value to import.
 *
 * <p>{@code dryRun} defaults to {@code true}: when absent/null the server computes the per-key
 * diff/validation rows and never modifies any backing file. Set {@code dryRun=false} only after
 * reviewing the diff to apply the valid changes.
 */
@XmlRootElement(name = "ConfigurationCatalogImportRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Redacted configuration catalog import request (dry-run diff by default)")
public class ConfigurationCatalogImportRequest {

  private String schemaVersion;
  private String exportedAt;
  private Boolean dryRun;
  private List<String> selectedKeys;
  private Map<String, String> expectedTokens;
  private List<ConfigurationCatalogEntry> entries;

  public ConfigurationCatalogImportRequest() {}

  public ConfigurationCatalogImportRequest(
      String schemaVersion,
      String exportedAt,
      Boolean dryRun,
      List<ConfigurationCatalogEntry> entries) {
    this(schemaVersion, exportedAt, dryRun, null, entries);
  }

  public ConfigurationCatalogImportRequest(
      String schemaVersion,
      String exportedAt,
      Boolean dryRun,
      List<String> selectedKeys,
      List<ConfigurationCatalogEntry> entries) {
    this.schemaVersion = schemaVersion;
    this.exportedAt = exportedAt;
    this.dryRun = dryRun;
    this.selectedKeys = selectedKeys;
    this.entries = entries;
  }

  /**
   * Envelope schema version of the supplied payload. When blank/null the adapter assumes the
   * current {@link ConfigurationCatalogExport#SCHEMA_VERSION}; an unsupported version is 400.
   */
  public String getSchemaVersion() {
    return schemaVersion;
  }

  public void setSchemaVersion(String schemaVersion) {
    this.schemaVersion = schemaVersion;
  }

  /** Optional echo of the source snapshot's {@code exportedAt} (informational only). */
  public String getExportedAt() {
    return exportedAt;
  }

  public void setExportedAt(String exportedAt) {
    this.exportedAt = exportedAt;
  }

  /**
   * {@code true} (also the default when null) computes the diff and validation rows without
   * writing; {@code false} applies the valid changes after backing up each touched file.
   */
  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  /**
   * Optional selective-apply key filter (#9703). {@code null} (absent) keeps the legacy
   * all-or-nothing apply: every {@code CHANGED} row is applicable and any {@code INVALID}/
   * {@code UNKNOWN_KEY} row blocks the whole apply. A non-null list (possibly empty) selects
   * exactly those payload keys: only selected {@code CHANGED} rows are written, only selected
   * blocking rows reject the apply, and cross-key validation runs against the combined
   * post-import state formed by the current values plus the selected rows only. Blank or
   * duplicate entries, and keys absent from the payload, are 400.
   */
  public List<String> getSelectedKeys() {
    return selectedKeys;
  }

  public void setSelectedKeys(List<String> selectedKeys) {
    this.selectedKeys = selectedKeys;
  }

  /**
   * Optional per-key optimistic-concurrency expectations (#9905): key to the preview row's opaque
   * {@code concurrencyToken} (or, for non-secret keys, the exact current value). On an apply
   * ({@code dryRun=false}) every selected/applicable key with an entry here is verified against
   * the live value under the per-file write lock before any backup, file write, or audit; a stale
   * expectation is HTTP 409 (nothing written). Absent/null (and keys omitted from the map) keeps
   * the legacy unconditional apply. Ignored on a dry-run preview.
   */
  @Schema(
      description =
          "Optional per-key optimistic-concurrency expectations (key -> preview concurrencyToken);"
              + " stale on apply is HTTP 409 with nothing written (#9905)")
  public Map<String, String> getExpectedTokens() {
    return expectedTokens;
  }

  public void setExpectedTokens(Map<String, String> expectedTokens) {
    this.expectedTokens = expectedTokens;
  }

  /** Export-shaped entries; each entry's {@code currentValue} is the proposed value. */
  public List<ConfigurationCatalogEntry> getEntries() {
    return entries;
  }

  public void setEntries(List<ConfigurationCatalogEntry> entries) {
    this.entries = entries;
  }

  @JsonIgnore
  @Schema(description = "True when dryRun is absent/null — preview is the safe default.")
  public boolean isDryRunEnabled() {
    return dryRun == null || dryRun;
  }
}
