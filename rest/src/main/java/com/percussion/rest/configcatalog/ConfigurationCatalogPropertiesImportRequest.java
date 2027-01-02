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
 * JSON-body request for the {@code .properties} import ({@code POST
 * /configcatalog/import-properties}, #9561). Carries the raw {@code .properties} text plus the
 * {@code dryRun} flag, the optional selective-apply {@code selectedKeys} list (#9703), and the
 * optional per-key optimistic-concurrency {@code expectedTokens} map (#9905) — all in the request
 * body, never the URL query string.
 *
 * <p>The query-string form of {@code expectedTokens} ({@code ?expectedTokens=<key>:<token>},
 * removed for the {@code text/plain} endpoint) breaks twice over at bulk-apply scale: ~60 keys
 * need roughly 8.2&nbsp;KB of query text, exceeding Jetty's 8192-byte request-header limit (HTTP
 * 431 before the resource is reached), and keys containing {@code :} (dynamic logger keys) cannot
 * survive the {@code key:token} colon split. A JSON map keyed by the exact catalog key has
 * neither problem. The raw-text endpoint at {@code POST /configcatalog/import} ({@code
 * text/plain}) remains for legacy callers but no longer accepts expectations there (legacy {@code
 * ?expectedTokens=} parameters are ignored); OCC-protected applies use this JSON body.
 *
 * <p>{@code dryRun} defaults to {@code true}: when absent/null the server computes the per-key
 * diff/validation rows and never modifies any backing file. The properties text itself is parsed
 * by the adaptor after its fail-closed Admin check, exactly as on the raw-text path — this DTO is
 * transport only and carries no parsed entries.
 */
@XmlRootElement(name = "ConfigurationCatalogPropertiesImportRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = ".properties configuration catalog import request (JSON body; preview by default)")
public class ConfigurationCatalogPropertiesImportRequest {

  private String propertiesText;
  private Boolean dryRun;
  private List<String> selectedKeys;
  private Map<String, String> expectedTokens;

  public ConfigurationCatalogPropertiesImportRequest() {}

  public ConfigurationCatalogPropertiesImportRequest(String propertiesText, Boolean dryRun) {
    this.propertiesText = propertiesText;
    this.dryRun = dryRun;
  }

  /** Raw {@code .properties} payload (one {@code key=value} line per entry). */
  @Schema(
      description =
          "Raw .properties payload (key=value lines, as produced by a format=properties export)")
  public String getPropertiesText() {
    return propertiesText;
  }

  public void setPropertiesText(String propertiesText) {
    this.propertiesText = propertiesText;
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
