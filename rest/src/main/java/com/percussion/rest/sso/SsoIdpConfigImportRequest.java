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

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * SSO identity-provider configuration import request for {@code POST /sso/idp-configs/import}
 * (#9568, parent #8977). Accepts the shape of the redacted export envelope ({@code format},
 * {@code schemaVersion}, {@code exportedAt}, {@code providers}) plus a {@code dryRun} flag.
 *
 * <p>{@code dryRun} defaults to {@code true}: when absent/null the server validates every provider
 * entry with the normal save rules and reports creates/updates/errors without mutating persisted
 * configuration. Set {@code dryRun=false} only after reviewing the preview; invalid entries then
 * reject the whole import (HTTP 400) with nothing written. A configured secret supplied as the
 * {@link SsoIdpConfigBundle#REDACTED} placeholder is never stored: on update the stored secret is
 * preserved, and on create the normal save validation fails closed.
 */
@XmlRootElement(name = "SsoIdpConfigImportRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "SSO identity provider configuration bundle import (dry-run preview by default)")
public class SsoIdpConfigImportRequest {

  private String format;
  private String schemaVersion;
  private String exportedAt;
  private Boolean dryRun;
  private List<SsoIdpConfig> providers;

  public SsoIdpConfigImportRequest() {}

  public SsoIdpConfigImportRequest(
      String format,
      String schemaVersion,
      String exportedAt,
      Boolean dryRun,
      List<SsoIdpConfig> providers) {
    this.format = format;
    this.schemaVersion = schemaVersion;
    this.exportedAt = exportedAt;
    this.dryRun = dryRun;
    this.providers = providers;
  }

  /** Bundle format marker; blank assumes the current format, anything else is 400. */
  public String getFormat() {
    return format;
  }

  public void setFormat(String format) {
    this.format = format;
  }

  /** Envelope schema version; blank assumes the current version, unsupported is 400. */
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
   * {@code true} (also the default when null) validates and reports creates/updates/errors
   * without writing; {@code false} applies every valid entry atomically.
   */
  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  /** Provider entries in the export shape; redacted secret placeholders are preserved. */
  public List<SsoIdpConfig> getProviders() {
    return providers;
  }

  public void setProviders(List<SsoIdpConfig> providers) {
    this.providers = providers;
  }

  @JsonIgnore
  @Schema(description = "True when dryRun is absent/null — preview is the safe default.")
  public boolean isDryRunEnabled() {
    return dryRun == null || dryRun;
  }
}
