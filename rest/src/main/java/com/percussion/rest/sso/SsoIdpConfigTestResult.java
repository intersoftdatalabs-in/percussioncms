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
 * Configuration test outcome for one stored IdP (#8978; live probe #9123).
 *
 * <p>By default the test validates the persisted configuration locally — required fields per
 * protocol, URL shape, secret presence, and claim-mapping sanity — without contacting the IdP.
 * Live sign-in handshakes (OIDC token exchange in #8979, SAML AuthnRequest/ACS in #8980) remain
 * sign-in flows, not configuration tests. The optional live mode ({@code ?live=true}, #9123) adds
 * an SSRF-safe reachability probe of the stored endpoints only (OIDC discovery document / SAML
 * SSO URL) and reports it via {@link #getLive()} plus human-readable messages; no response body
 * or secret value is ever echoed.
 */
@XmlRootElement(name = "SsoIdpConfigTestResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Local configuration test outcome for one SSO identity provider")
public class SsoIdpConfigTestResult {

  private String id;
  private SsoProviderType type;
  private Boolean valid;
  private Boolean live;
  private List<String> messages = new ArrayList<>();

  public SsoIdpConfigTestResult() {}

  @Schema(description = "Provider id that was tested")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "OIDC or SAML")
  public SsoProviderType getType() {
    return type;
  }

  public void setType(SsoProviderType type) {
    this.type = type;
  }

  @Schema(description = "True when every required check passes")
  public Boolean getValid() {
    return valid;
  }

  public void setValid(Boolean valid) {
    this.valid = valid;
  }

  /**
   * True when this outcome includes the live IdP reachability probe ({@code ?live=true}, #9123);
   * false/absent for the local-only configuration test.
   */
  @Schema(description = "True when a live IdP reachability probe was attempted")
  public Boolean getLive() {
    return live;
  }

  public void setLive(Boolean live) {
    this.live = live;
  }

  @Schema(description = "Human-readable check messages (never contain secret values)")
  public List<String> getMessages() {
    return messages;
  }

  public void setMessages(List<String> messages) {
    this.messages = messages != null ? new ArrayList<>(messages) : new ArrayList<>();
  }
}
