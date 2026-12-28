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
package com.percussion.services.auth.readiness;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Secret-free snapshot of one stored SSO identity provider for readiness evaluation (#9276).
 *
 * <p>The system layer cannot depend on the REST SSO wire DTOs, so the sitemanage adaptor projects
 * each enabled provider onto this input: identity fields, the OIDC endpoint-presence fields, and
 * the parsed {@code notAfter} instants of the trusted SAML IdP certificates. A {@code null} entry
 * in {@link #getCertificateNotAfter()} marks a configured certificate that could not be parsed as
 * X.509. No certificate material, client secrets, or private keys ever cross this boundary.
 */
public final class PSSsoProviderReadinessInput {

  private final String providerId;
  private final String displayName;
  private final String providerType;
  private final boolean enabled;
  private final List<Instant> certificateNotAfter;
  private final String issuer;
  private final String authorizationEndpoint;
  private final String tokenEndpoint;
  private final String jwksUri;

  public PSSsoProviderReadinessInput(
      String providerId,
      String displayName,
      String providerType,
      boolean enabled,
      List<Instant> certificateNotAfter,
      String issuer,
      String authorizationEndpoint,
      String tokenEndpoint,
      String jwksUri) {
    this.providerId = providerId;
    this.displayName = displayName;
    this.providerType = providerType;
    this.enabled = enabled;
    // ArrayList copy (not List.copyOf): null entries are the unparseable-certificate signal.
    this.certificateNotAfter =
        certificateNotAfter == null
            ? List.of()
            : Collections.unmodifiableList(new ArrayList<>(certificateNotAfter));
    this.issuer = issuer;
    this.authorizationEndpoint = authorizationEndpoint;
    this.tokenEndpoint = tokenEndpoint;
    this.jwksUri = jwksUri;
  }

  public String getProviderId() {
    return providerId;
  }

  public String getDisplayName() {
    return displayName;
  }

  /** {@code OIDC} or {@code SAML} (any other value is ignored by the evaluator). */
  public String getProviderType() {
    return providerType;
  }

  public boolean isEnabled() {
    return enabled;
  }

  /** Parsed certificate expiry instants; a {@code null} entry is an unparseable certificate. */
  public List<Instant> getCertificateNotAfter() {
    return certificateNotAfter;
  }

  public String getIssuer() {
    return issuer;
  }

  public String getAuthorizationEndpoint() {
    return authorizationEndpoint;
  }

  public String getTokenEndpoint() {
    return tokenEndpoint;
  }

  public String getJwksUri() {
    return jwksUri;
  }
}
