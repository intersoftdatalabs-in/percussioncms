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
import java.util.ArrayList;
import java.util.List;

/**
 * Result of an OIDC discovery auto-import / refresh for one stored provider (#9273, parent
 * #8977).
 *
 * <p>The server fetched the issuer's {@code /.well-known/openid-configuration} SSRF-safely,
 * verified the discovered issuer matches the configured issuer, and updated the stored
 * {@code authorizationEndpoint}, {@code tokenEndpoint}, {@code jwksUri}, {@code userInfoEndpoint},
 * {@code endSessionEndpoint}, and supported {@code tokenEndpointAuthMethod}. {@code changes}
 * lists only fields whose stored value actually changed (previous / new), and {@code config}
 * is the refreshed stored configuration with secrets redacted.
 */
@XmlRootElement(name = "SsoOidcDiscoveryRefreshResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "OIDC discovery auto-import / refresh outcome for one SSO identity provider")
public class SsoOidcDiscoveryRefreshResult {

  private String id;
  private SsoProviderType type;
  private String issuer;
  private Boolean changed;
  private List<SsoOidcDiscoveryChange> changes = new ArrayList<>();
  private SsoIdpConfig config;
  private List<String> messages = new ArrayList<>();

  public SsoOidcDiscoveryRefreshResult() {}

  @Schema(description = "Provider id the discovery refresh ran for")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "OIDC (discovery refresh applies to OIDC providers only)")
  public SsoProviderType getType() {
    return type;
  }

  public void setType(SsoProviderType type) {
    this.type = type;
  }

  @Schema(description = "Normalized configured issuer URL the discovery document was fetched from")
  public String getIssuer() {
    return issuer;
  }

  public void setIssuer(String issuer) {
    this.issuer = issuer;
  }

  @Schema(description = "True when at least one stored field changed")
  public Boolean getChanged() {
    return changed;
  }

  public void setChanged(Boolean changed) {
    this.changed = changed;
  }

  @Schema(description = "Field-level diff of stored changes (empty when nothing changed)")
  public List<SsoOidcDiscoveryChange> getChanges() {
    return changes;
  }

  public void setChanges(List<SsoOidcDiscoveryChange> changes) {
    this.changes = changes != null ? new ArrayList<>(changes) : new ArrayList<>();
  }

  @Schema(description = "Updated stored configuration (secrets redacted)")
  public SsoIdpConfig getConfig() {
    return config;
  }

  public void setConfig(SsoIdpConfig config) {
    this.config = config;
  }

  @Schema(description = "Human-readable status messages (never contain secrets or IdP bodies)")
  public List<String> getMessages() {
    return messages;
  }

  public void setMessages(List<String> messages) {
    this.messages = messages != null ? new ArrayList<>(messages) : new ArrayList<>();
  }
}
