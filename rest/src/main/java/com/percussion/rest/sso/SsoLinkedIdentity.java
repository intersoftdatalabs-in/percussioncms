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

/**
 * Wire DTO for one explicit SSO account link held by the signed-in user (#8981).
 *
 * <p>Self-service only: rows are always the caller's own links. The {@code subject} is the
 * caller's own IdP subject (OIDC {@code sub} / SAML NameID) as recorded at link time.
 */
@XmlRootElement(name = "SsoLinkedIdentity")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One linked external identity for the signed-in user")
public class SsoLinkedIdentity {

  private String providerId;
  private SsoProviderType providerType;
  private String subject;
  private Long linkedAtEpochMs;

  public SsoLinkedIdentity() {}

  @Schema(description = "Configured SSO provider id")
  public String getProviderId() {
    return providerId;
  }

  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  @Schema(description = "OIDC or SAML")
  public SsoProviderType getProviderType() {
    return providerType;
  }

  public void setProviderType(SsoProviderType providerType) {
    this.providerType = providerType;
  }

  @Schema(description = "IdP subject (OIDC sub / SAML NameID) linked to the signed-in user")
  public String getSubject() {
    return subject;
  }

  public void setSubject(String subject) {
    this.subject = subject;
  }

  @Schema(description = "Link creation time (epoch millis)")
  public Long getLinkedAtEpochMs() {
    return linkedAtEpochMs;
  }

  public void setLinkedAtEpochMs(Long linkedAtEpochMs) {
    this.linkedAtEpochMs = linkedAtEpochMs;
  }
}
