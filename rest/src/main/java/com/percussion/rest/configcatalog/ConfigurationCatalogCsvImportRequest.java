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
 * JSON-body request for the CSV import ({@code POST /configcatalog/import-csv}, #9907). Carries
 * the raw RFC 4180 {@code text/csv} payload plus the {@code dryRun} flag, the optional
 * selective-apply {@code selectedKeys} list (#9703), and the optional per-key
 * optimistic-concurrency {@code expectedTokens} map (#9905) — all in the request body, never the
 * URL query string (the same bulk-scale header-limit and colon-key reasons as {@link
 * ConfigurationCatalogPropertiesImportRequest}). The raw-text endpoint at {@code POST
 * /configcatalog/import} ({@code text/csv}) remains for legacy callers but no longer accepts
 * expectations there; OCC-protected applies use this JSON body.
 *
 * <p>{@code dryRun} defaults to {@code true}: when absent/null the server computes the per-key
 * diff/validation rows and never modifies any backing file. The CSV text itself is parsed by the
 * adaptor after its fail-closed Admin check, exactly as on the raw-text path — this DTO is
 * transport only and carries no parsed entries.
 */
@XmlRootElement(name = "ConfigurationCatalogCsvImportRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "CSV configuration catalog import request (JSON body; preview by default)")
public class ConfigurationCatalogCsvImportRequest {

  private String csvText;
  private Boolean dryRun;
  private List<String> selectedKeys;
  private Map<String, String> expectedTokens;

  public ConfigurationCatalogCsvImportRequest() {}

  public ConfigurationCatalogCsvImportRequest(String csvText, Boolean dryRun) {
    this.csvText = csvText;
    this.dryRun = dryRun;
  }

  /** Raw RFC 4180 CSV payload (header row plus one record per entry). */
  @Schema(
      description =
          "Raw CSV payload (header row carrying key and currentValue, as produced by a"
              + " format=csv export)")
  public String getCsvText() {
    return csvText;
  }

  public void setCsvText(String csvText) {
    this.csvText = csvText;
  }

  /**
   * {@code true} (also the default when null) computes the diff preview without writes; {@code
   * false} applies the valid changes after backing up each touched source file.
   */
  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  /**
   * Optional selective-apply key filter (#9703). {@code null} (absent) keeps the legacy
   * all-or-nothing apply; a non-null list (possibly empty) applies only those payload keys,
   * exactly as on the JSON import.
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
   * the legacy unconditional apply. Ignored on a dry-run preview. Keys are exact catalog keys —
   * a key containing {@code :} (for example a dynamic logger key) is carried verbatim, with no
   * separator parsing.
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

  @JsonIgnore
  @Schema(description = "True when dryRun is absent/null — preview is the safe default.")
  public boolean isDryRunEnabled() {
    return dryRun == null || dryRun;
  }
}
