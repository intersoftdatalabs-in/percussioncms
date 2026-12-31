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
package com.percussion.services.auth.data;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.util.Date;

/**
 * JPA entity for {@code PSX_SSO_PENDING_LOGIN} (#9533). One short-lived row per in-flight SAML or
 * OIDC login transaction, keyed by the callback correlation value (SAML RelayState / OIDC
 * {@code state}). SAML rows carry the AuthnRequest ID plus the SHA-256 hash of the browser
 * correlation token; OIDC rows carry {@code nonce} and the PKCE code verifier. Rows are
 * single-use (deleted on consume, match or not) and expire after the 10-minute login-state TTL.
 * Never expose {@code correlationHash}, {@code nonce}, or {@code codeVerifier} in {@code toString}.
 *
 * <p>Since #9658 this table also carries the two single-logout record kinds: {@link #KIND_OIDC_LOGOUT_JTI}
 * (OIDC back-channel {@code logout_token} {@code jti} replay records, keyed by the SHA-256 of the
 * provider + {@code jti} pair) and {@link #KIND_SAML_LOGOUT} (SAML SP-initiated pending {@code
 * LogoutRequest} correlations, keyed by the SHA-256 of the request ID). Neither kind persists its
 * raw token/ID as the state key.
 */
@Entity
@Table(name = "PSX_SSO_PENDING_LOGIN")
public class PSSsoPendingLogin implements Serializable {

  private static final long serialVersionUID = 1L;

  public static final String KIND_SAML = "SAML";
  public static final String KIND_OIDC = "OIDC";

  /** OIDC back-channel logout-token {@code jti} replay records (#9658). */
  public static final String KIND_OIDC_LOGOUT_JTI = "OIDC_LOGOUT_JTI";

  /** SAML SP-initiated pending logout correlations (#9658). */
  public static final String KIND_SAML_LOGOUT = "SAML_LOGOUT";

  @Id
  @Column(name = "STATE_KEY", nullable = false, length = 64)
  private String stateKey;

  @Column(name = "KIND", nullable = false, length = 16)
  private String kind;

  @Column(name = "PROVIDER_ID", nullable = false, length = 64)
  private String providerId;

  /** SAML AuthnRequest ID ({@code InResponseTo}); {@code null} for OIDC rows. */
  @Column(name = "REQUEST_ID", length = 128)
  private String requestId;

  /** OIDC replay-resistant nonce; {@code null} for SAML rows. */
  @Column(name = "NONCE", length = 512)
  private String nonce;

  /** OIDC PKCE code verifier (short-lived, single-use); {@code null} for SAML rows. */
  @Column(name = "CODE_VERIFIER", length = 512)
  private String codeVerifier;

  /** OIDC callback redirect URI; {@code null} for SAML rows. */
  @Column(name = "REDIRECT_URI", length = 2048)
  private String redirectUri;

  @Column(name = "POST_LOGIN_REDIRECT", length = 2048)
  private String postLoginRedirect;

  @Column(name = "LOCALE", length = 32)
  private String locale;

  /** SHA-256 hex of the SAML browser correlation token; {@code null} for OIDC rows. */
  @Column(name = "CORRELATION_HASH", length = 64)
  private String correlationHash;

  @Column(name = "LINKING_USER_NAME", length = 255)
  private String linkingUserName;

  @Column(name = "CREATED_AT", nullable = false)
  private Date createdAt;

  @Column(name = "EXPIRES_AT", nullable = false)
  private Date expiresAt;

  public String getStateKey() {
    return stateKey;
  }

  public void setStateKey(String stateKey) {
    this.stateKey = stateKey;
  }

  public String getKind() {
    return kind;
  }

  public void setKind(String kind) {
    this.kind = kind;
  }

  public String getProviderId() {
    return providerId;
  }

  public void setProviderId(String providerId) {
    this.providerId = providerId;
  }

  public String getRequestId() {
    return requestId;
  }

  public void setRequestId(String requestId) {
    this.requestId = requestId;
  }

  public String getNonce() {
    return nonce;
  }

  public void setNonce(String nonce) {
    this.nonce = nonce;
  }

  public String getCodeVerifier() {
    return codeVerifier;
  }

  public void setCodeVerifier(String codeVerifier) {
    this.codeVerifier = codeVerifier;
  }

  public String getRedirectUri() {
    return redirectUri;
  }

  public void setRedirectUri(String redirectUri) {
    this.redirectUri = redirectUri;
  }

  public String getPostLoginRedirect() {
    return postLoginRedirect;
  }

  public void setPostLoginRedirect(String postLoginRedirect) {
    this.postLoginRedirect = postLoginRedirect;
  }

  public String getLocale() {
    return locale;
  }

  public void setLocale(String locale) {
    this.locale = locale;
  }

  public String getCorrelationHash() {
    return correlationHash;
  }

  public void setCorrelationHash(String correlationHash) {
    this.correlationHash = correlationHash;
  }

  public String getLinkingUserName() {
    return linkingUserName;
  }

  public void setLinkingUserName(String linkingUserName) {
    this.linkingUserName = linkingUserName;
  }

  public Date getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(Date createdAt) {
    this.createdAt = createdAt;
  }

  public Date getExpiresAt() {
    return expiresAt;
  }

  public void setExpiresAt(Date expiresAt) {
    this.expiresAt = expiresAt;
  }

  @Override
  public String toString() {
    return "PSSsoPendingLogin{kind="
        + kind
        + ", providerId="
        + providerId
        + ", correlationHash=[REDACTED], nonce=[REDACTED], codeVerifier=[REDACTED]}";
  }
}
