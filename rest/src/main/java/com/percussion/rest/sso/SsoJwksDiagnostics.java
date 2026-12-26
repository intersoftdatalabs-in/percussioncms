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

package com.percussion.rest.sso;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * OIDC JWKS cache diagnostics for one stored identity provider (#9192, parent #8977 Track A).
 *
 * <p>Reported to Admins so key rotation problems are visible without reading server logs: cached
 * key ids ({@code kid}), the last fetch time, the next scheduled refresh, and any last fetch or
 * signature-verification error. Never carries secret material or a raw IdP response body.
 */
@XmlRootElement(name = "SsoJwksDiagnostics")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Cached OIDC JWKS diagnostics for one SSO identity provider")
public class SsoJwksDiagnostics {

  private String id;
  private SsoProviderType type;
  private String jwksUri;
  private Boolean cached;
  private List<String> keyIds = new ArrayList<>();
  private Integer keyCount;
  private String lastFetchAt;
  private String nextRefreshAt;
  private String lastError;
  private String lastSignatureError;
  private String lastRotationAt;
  private Boolean valid;
  private List<String> messages = new ArrayList<>();

  public SsoJwksDiagnostics() {}

  @Schema(description = "Provider id the diagnostics were collected for")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "OIDC or SAML (JWKS diagnostics apply to OIDC providers)")
  public SsoProviderType getType() {
    return type;
  }

  public void setType(SsoProviderType type) {
    this.type = type;
  }

  @Schema(description = "Resolved JWKS URI for the provider (null when unknown or unsafe)")
  public String getJwksUri() {
    return jwksUri;
  }

  public void setJwksUri(String jwksUri) {
    this.jwksUri = jwksUri;
  }

  @Schema(description = "True when a JWKS key set is currently cached")
  public Boolean getCached() {
    return cached;
  }

  public void setCached(Boolean cached) {
    this.cached = cached;
  }

  @Schema(description = "Key ids (kid) present in the cached JWKS")
  public List<String> getKeyIds() {
    return keyIds;
  }

  public void setKeyIds(List<String> keyIds) {
    this.keyIds = keyIds != null ? new ArrayList<>(keyIds) : new ArrayList<>();
  }

  @Schema(description = "Number of keys in the cached JWKS")
  public Integer getKeyCount() {
    return keyCount;
  }

  public void setKeyCount(Integer keyCount) {
    this.keyCount = keyCount;
  }

  @Schema(description = "ISO-8601 instant of the last successful JWKS fetch (null when never fetched)")
  public String getLastFetchAt() {
    return lastFetchAt;
  }

  public void setLastFetchAt(String lastFetchAt) {
    this.lastFetchAt = lastFetchAt;
  }

  @Schema(description = "ISO-8601 instant when the cached JWKS is next due for refresh")
  public String getNextRefreshAt() {
    return nextRefreshAt;
  }

  public void setNextRefreshAt(String nextRefreshAt) {
    this.nextRefreshAt = nextRefreshAt;
  }

  @Schema(description = "Last JWKS fetch/parse error message (cleared by the next successful fetch)")
  public String getLastError() {
    return lastError;
  }

  public void setLastError(String lastError) {
    this.lastError = lastError;
  }

  @Schema(
      description =
          "Last token signature-verification error message (cleared by the next verified token)")
  public String getLastSignatureError() {
    return lastSignatureError;
  }

  public void setLastSignatureError(String lastSignatureError) {
    this.lastSignatureError = lastSignatureError;
  }

  @Schema(description = "ISO-8601 instant of the last detected signing-key rotation")
  public String getLastRotationAt() {
    return lastRotationAt;
  }

  public void setLastRotationAt(String lastRotationAt) {
    this.lastRotationAt = lastRotationAt;
  }

  @Schema(description = "True when the JWKS cache is present and no error is recorded")
  public Boolean getValid() {
    return valid;
  }

  public void setValid(Boolean valid) {
    this.valid = valid;
  }

  @Schema(description = "Human-readable status messages (never contain secrets or IdP bodies)")
  public List<String> getMessages() {
    return messages;
  }

  public void setMessages(List<String> messages) {
    this.messages = messages != null ? new ArrayList<>(messages) : new ArrayList<>();
  }
}
