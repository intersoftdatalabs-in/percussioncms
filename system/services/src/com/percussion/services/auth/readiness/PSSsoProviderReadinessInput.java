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
import java.util.Objects;

/**
 * Secret-free snapshot of one stored SSO identity provider for readiness evaluation (#9276,
 * #9484).
 *
 * <p>The system layer cannot depend on the REST SSO wire DTOs, so the sitemanage adaptor projects
 * each enabled provider onto this input: identity fields, the OIDC endpoint-presence fields, the
 * parsed {@code notAfter} instants of the trusted SAML IdP certificates, the parsed {@code
 * notAfter} instants of the configured SAML SP signing/encryption certificates (primary and
 * staged secondary, distinguished by {@link SpCertificateKind}), and the persisted SAML metadata
 * refresh state (URL, interval, last successful refresh timestamp, last sanitized error). A
 * {@code null} entry in {@link #getCertificateNotAfter()} or {@link SpCertificate#notAfter()}
 * marks a configured certificate that could not be parsed as X.509. No certificate material,
 * client secrets, or private keys ever cross this boundary.
 */
public final class PSSsoProviderReadinessInput {

  /**
   * Role of a configured SP certificate (#9484 SAML signing/encryption; #9659 OIDC signing only):
   * primary vs staged secondary, and signing vs encryption, so readiness summaries can name
   * exactly which certificate is expiring/expired. OIDC providers populate only the signing
   * kinds.
   */
  public enum SpCertificateKind {
    PRIMARY_SIGNING("primary signing"),
    SECONDARY_SIGNING("secondary signing"),
    PRIMARY_ENCRYPTION("primary encryption"),
    SECONDARY_ENCRYPTION("secondary encryption");

    private final String label;

    SpCertificateKind(String label) {
      this.label = label;
    }

    /** Human-readable role used in readiness summaries, e.g. {@code secondary signing}. */
    public String label() {
      return label;
    }

    /** {@code true} for a staged rollover (secondary) certificate. */
    public boolean isSecondary() {
      return this == SECONDARY_SIGNING || this == SECONDARY_ENCRYPTION;
    }
  }

  /**
   * One configured SAML SP certificate reduced to its role and parsed expiry instant.
   *
   * @param kind role of the certificate (primary/secondary, signing/encryption)
   * @param notAfter parsed {@code notAfter} instant, or {@code null} when the stored certificate
   *     could not be parsed as X.509
   */
  public record SpCertificate(SpCertificateKind kind, Instant notAfter) {
    public SpCertificate {
      Objects.requireNonNull(kind, "kind");
    }
  }

  private final String providerId;
  private final String displayName;
  private final String providerType;
  private final boolean enabled;
  private final List<Instant> certificateNotAfter;
  private final String issuer;
  private final String authorizationEndpoint;
  private final String tokenEndpoint;
  private final String jwksUri;
  private final List<SpCertificate> spCertificates;
  private final String metadataUrl;
  private final int metadataRefreshIntervalHours;
  private final String metadataLastRefreshedAt;
  private final String metadataLastRefreshError;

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
    this(
        providerId,
        displayName,
        providerType,
        enabled,
        certificateNotAfter,
        issuer,
        authorizationEndpoint,
        tokenEndpoint,
        jwksUri,
        List.of(),
        null,
        0,
        null,
        null);
  }

  public PSSsoProviderReadinessInput(
      String providerId,
      String displayName,
      String providerType,
      boolean enabled,
      List<Instant> certificateNotAfter,
      String issuer,
      String authorizationEndpoint,
      String tokenEndpoint,
      String jwksUri,
      List<SpCertificate> spCertificates,
      String metadataUrl,
      int metadataRefreshIntervalHours,
      String metadataLastRefreshedAt,
      String metadataLastRefreshError) {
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
    this.spCertificates =
        spCertificates == null
            ? List.of()
            : Collections.unmodifiableList(new ArrayList<>(spCertificates));
    this.metadataUrl = metadataUrl;
    this.metadataRefreshIntervalHours = Math.max(metadataRefreshIntervalHours, 0);
    this.metadataLastRefreshedAt = metadataLastRefreshedAt;
    this.metadataLastRefreshError = metadataLastRefreshError;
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

  /**
   * Configured SAML SP signing/encryption certificates (primary and staged secondary) reduced to
   * role + parsed expiry (#9484). Empty when no SP keypairs are configured.
   */
  public List<SpCertificate> getSpCertificates() {
    return spCertificates;
  }

  /** Persisted SAML metadata URL, or {@code null}/blank when no URL is configured (#9484). */
  public String getMetadataUrl() {
    return metadataUrl;
  }

  /**
   * Persisted scheduled metadata refresh interval in hours (#9484): {@code 0} means manual-only.
   */
  public int getMetadataRefreshIntervalHours() {
    return metadataRefreshIntervalHours;
  }

  /**
   * Persisted ISO instant of the last successful SAML metadata refresh (#9484), as stored, or
   * {@code null} when no refresh has succeeded yet. Kept as text so the evaluator can flag an
   * unreadable stored timestamp.
   */
  public String getMetadataLastRefreshedAt() {
    return metadataLastRefreshedAt;
  }

  /** Last sanitized metadata refresh error message, or {@code null}/blank when none (#9484). */
  public String getMetadataLastRefreshError() {
    return metadataLastRefreshError;
  }
}
