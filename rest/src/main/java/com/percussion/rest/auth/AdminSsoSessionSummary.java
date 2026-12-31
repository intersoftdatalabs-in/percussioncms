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
package com.percussion.rest.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Metadata-only summary of one active SSO session registration for the Admin session inspector
 * (#9657). Protocol, provider, a short opaque registration-hash prefix, and registration/expiry
 * instants only — raw IdP subjects ({@code sub}/NameID), session indexes ({@code sid}), and full
 * registration hashes never cross the wire.
 */
@XmlRootElement(name = "AdminSsoSessionSummary")
@JsonRootName("AdminSsoSessionSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Summary of one active SSO session registration (metadata only)")
public class AdminSsoSessionSummary {

  private String protocol;
  private String providerId;
  private String registrationIdHashPrefix;

  @Schema(description = "Registration creation time (epoch millis), or null")
  private Long createdAtEpochMs;

  @Schema(description = "Registration retention deadline (epoch millis), or null")
  private Long expiresAtEpochMs;

  public AdminSsoSessionSummary() {}

  public AdminSsoSessionSummary(
      String protocol,
      String providerId,
      String registrationIdHashPrefix,
      Long createdAtEpochMs,
      Long expiresAtEpochMs) {
    this.protocol = protocol;
    this.providerId = providerId;
    this.registrationIdHashPrefix = registrationIdHashPrefix;
    this.createdAtEpochMs = createdAtEpochMs;
    this.expiresAtEpochMs = expiresAtEpochMs;
  }

  @Schema(description = "OIDC or SAML")
  public String getProtocol() {
    return protocol;
  }

  public void setProtocol(String protocol) {
    this.protocol = protocol;
  }

  @Schema(description = "Configured SSO provider id")
  public String getProviderId() {
    return providerId;
  }

  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  @Schema(description = "Opaque prefix of the session registration hash (never the full hash)")
  public String getRegistrationIdHashPrefix() {
    return registrationIdHashPrefix;
  }

  public void setRegistrationIdHashPrefix(String registrationIdHashPrefix) {
    this.registrationIdHashPrefix = registrationIdHashPrefix;
  }

  public Long getCreatedAtEpochMs() {
    return createdAtEpochMs;
  }

  public void setCreatedAtEpochMs(Long createdAtEpochMs) {
    this.createdAtEpochMs = createdAtEpochMs;
  }

  public Long getExpiresAtEpochMs() {
    return expiresAtEpochMs;
  }

  public void setExpiresAtEpochMs(Long expiresAtEpochMs) {
    this.expiresAtEpochMs = expiresAtEpochMs;
  }
}
