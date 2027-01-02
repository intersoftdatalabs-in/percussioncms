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
import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Persistent identity-provider configuration (#8978, parent #8977 Track A).
 *
 * <p>One record configures one OIDC or SAML 2.0 provider. Secret fields ({@code clientSecret},
 * {@code signingPrivateKey}, {@code encryptionPrivateKey}) are <strong>write-only</strong>:
 * accepted on PUT, encrypted at rest by the sitemanage adaptor, and never serialized on read —
 * responses carry only the {@code *Configured} flags. On update, an absent/blank secret keeps the
 * stored value; the SP encryption keypair is removed only by an explicit {@code
 * clearEncryptionKeypair} request (#9272), and the primary SP signing keypair only by an
 * explicit {@code clearSigningKeypair} request (#9485), never by blanking a field.
 */
@XmlRootElement(name = "SsoIdpConfig")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "SSO identity provider configuration (secrets are write-only)")
public class SsoIdpConfig {

  /** Token-endpoint client authentication from provider discovery or the {@code client_secret_post} fallback. */
  public static final String TOKEN_AUTH_METHOD_AUTO = "auto";

  /** Token-endpoint client authentication via the HTTP Basic {@code Authorization} header. */
  public static final String TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC = "client_secret_basic";

  /** Token-endpoint client authentication via form-body {@code client_id}/{@code client_secret}. */
  public static final String TOKEN_AUTH_METHOD_CLIENT_SECRET_POST = "client_secret_post";

  /**
   * Token-endpoint client authentication via a signed JWT client assertion (RFC 7523 {@code
   * private_key_jwt}, #9361): the SP signing keypair signs a short-lived assertion; no shared
   * client secret is sent.
   */
  public static final String TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT = "private_key_jwt";

  /** SAML HTTP-Redirect binding ({@code urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect}). */
  public static final String SAML_BINDING_REDIRECT = "redirect";

  /** SAML HTTP-POST binding ({@code urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST}). */
  public static final String SAML_BINDING_POST = "post";

  /** Default username claim when {@code usernameClaim} is blank (#9241). */
  public static final String DEFAULT_USERNAME_CLAIM = "preferred_username";

  /** Default email claim when {@code emailClaim} is blank (#9241). */
  public static final String DEFAULT_EMAIL_CLAIM = "email";

  /** Default groups claim when {@code groupsClaim} is blank (#9241). */
  public static final String DEFAULT_GROUPS_CLAIM = "groups";

  /** SAML NameID format used when {@code nameIdFormat} is blank (#9317): the historical default. */
  public static final String NAMEID_FORMAT_UNSPECIFIED =
      "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified";

  /**
   * SAML NameID format: transient (#9317). Correct SAML 2.0 URN. Accepted on save only when
   * a usable {@code stableAttribute} is configured (#9416, after #9422): transient identifiers
   * are ephemeral per login, so without a stable authenticated attribute selecting the account
   * (resolved before any NameID mapping) an honoring IdP would break returning users.
   */
  public static final String NAMEID_FORMAT_TRANSIENT =
      "urn:oasis:names:tc:SAML:2.0:nameid-format:transient";

  /**
   * SAML NameID format: persistent (#9317). Persistent values are opaque (§8.3.7) and may
   * contain characters such as {@code =} or {@code /}; sign-in preserves the bounded opaque
   * subject through account-link resolution and validates the effective CMS user name
   * separately, so linked opaque subjects sign in as their linked user while unlinked
   * opaque subjects are rejected (#9354 round 4).
   */
  public static final String NAMEID_FORMAT_PERSISTENT =
      "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent";

  /** SAML NameID format: email address (#9317). */
  public static final String NAMEID_FORMAT_EMAIL =
      "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress";

  /**
   * SAML NameID format: encrypted (#9317) — a SAML 2.0 URN, not SAML 1.1. Retained with its
   * correct URN, but not accepted on save until {@code EncryptedID} subject handling exists
   * (the parser consumes only direct {@code NameID} values today; #9354 round 2).
   */
  public static final String NAMEID_FORMAT_ENCRYPTED =
      "urn:oasis:names:tc:SAML:2.0:nameid-format:encrypted";

  /**
   * SAML NameID format: Kerberos principal name (#9317) — a SAML 2.0 URN, not SAML 1.1.
   * Accepted on save since #9952: sign-in canonicalizes {@code name[/instance@REALM]} values
   * (realm upper-cased) before account-link resolution and rejects malformed principals
   * fail-closed.
   */
  public static final String NAMEID_FORMAT_KERBEROS =
      "urn:oasis:names:tc:SAML:2.0:nameid-format:kerberos";

  /**
   * SAML NameID format: X.509 subject name (#9317). Standard casing is {@code X509SubjectName}
   * (capital X) in the SAML 1.1 URN (SAML 2.0 Core §8.3.3). Accepted on save since #9952:
   * sign-in canonicalizes RFC 2253 DN values (types upper-cased, separator spacing
   * normalized) before account-link resolution and rejects malformed DNs fail-closed.
   */
  public static final String NAMEID_FORMAT_X509_SUBJECT_NAME =
      "urn:oasis:names:tc:SAML:1.1:nameid-format:X509SubjectName";

  /**
   * SAML NameID format: Windows domain qualified name (#9317). Standard casing is {@code
   * WindowsDomainQualifiedName} (capital W) in the SAML 1.1 URN (SAML 2.0 Core §8.3.4).
   * Accepted on save since #9952: sign-in canonicalizes {@code DOMAIN&#92;user} values
   * (domain upper-cased) before account-link resolution and rejects malformed values
   * fail-closed.
   */
  public static final String NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME =
      "urn:oasis:names:tc:SAML:1.1:nameid-format:WindowsDomainQualifiedName";

  private String id;
  private String displayName;

  /**
   * Optional display order (#9567): providers with a value sort ascending before providers
   * without one; {@code null} (unset) sorts after every ordered provider. Ties break by
   * provider id, case-insensitively. Absent on save means unordered — a full-replace save that
   * omits it clears any stored value, exactly like {@code maxAge}. Existing stored configs
   * without the field read as {@code null} and keep the historical id-sorted order.
   */
  private Integer displayOrder;

  private SsoProviderType type;
  private Boolean enabled;
  private SsoLoginPolicy policy;
  private Boolean breakGlassLocalAdminEnabled;
  private Boolean jitProvisioningEnabled;
  private SsoRoleSyncMode roleSyncMode;

  // OIDC fields
  private String issuer;
  private String clientId;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String clientSecret;

  private Boolean clientSecretConfigured;
  private String authorizationEndpoint;
  private String tokenEndpoint;
  private String tokenEndpointAuthMethod;

  /**
   * Provenance of {@link #tokenEndpointAuthMethod} (#9332): {@code true} only when an
   * administrator explicitly saved a non-{@code auto} method; {@code false} when the method is
   * automatic or was selected by an OIDC discovery refresh. Read responses always carry it for
   * OIDC providers; echo it back unchanged on save so an unrelated edit preserves provenance.
   * When omitted on save, a non-{@code auto} method is treated as an explicit override (legacy
   * clients).
   */
  private Boolean tokenEndpointAuthMethodExplicit;

  private String jwksUri;
  private String userInfoEndpoint;
  private String endSessionEndpoint;
  private String redirectUri;
  private List<String> scopes = new ArrayList<>();

  // OIDC claim-name overrides (#9241). Blank/absent preserves the exact historical
  // resolution: username from preferred_username, then a verified email claim, then sub.
  private String usernameClaim;
  private String emailClaim;
  private String groupsClaim;

  // OIDC authentication-policy controls (#9318). All optional: blank/absent preserves the
  // exact historical authorization request and ID-token validation behavior.
  private String prompt;
  private List<String> acrValues = new ArrayList<>();
  private Integer maxAge;
  private List<String> requiredAcrValues = new ArrayList<>();

  // SAML 2.0 fields
  private String entityId;
  private String ssoServiceUrl;
  private String ssoServiceBinding;
  private String sloServiceUrl;
  private String sloServiceBinding;
  private String idpCertificate;
  private List<SsoIdpCertificate> idpCertificates = new ArrayList<>();
  private String signingCertificate;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String signingPrivateKey;

  private Boolean signingPrivateKeyConfigured;

  /**
   * Write-only instruction (#9485): {@code true} on a save removes the stored primary SP signing
   * certificate and private key together. Applies to both protocols because the pair is shared
   * (SAML AuthnRequest signing, OIDC {@code private_key_jwt}); save validation still rejects a
   * clear that would leave an effectively {@code private_key_jwt} OIDC provider (or an OIDC
   * provider with no client secret) without usable credentials. Blank/absent keeps the stored
   * pair. Never persisted and never echoed on read.
   */
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private Boolean clearSigningKeypair;

  // SAML SP encryption keypair (#9272): optional; when configured, the certificate is published
  // in SP metadata as an encryption KeyDescriptor and the private key decrypts encrypted
  // assertions. Independent of the signing pair (either, both, or neither may be configured).
  private String encryptionCertificate;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String encryptionPrivateKey;

  private Boolean encryptionPrivateKeyConfigured;

  /**
   * Write-only instruction (#9272): {@code true} on a save removes the stored SP encryption
   * certificate and private key together. Blank/absent keeps the stored pair (the standing
   * secret rule above), so clearing is always explicit. Never persisted and never echoed on
   * read.
   */
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private Boolean clearEncryptionKeypair;

  private List<ClaimRoleMapping> claimRoleMappings = new ArrayList<>();

  // SAML 2.0 protocol options (#9317): blank/absent preserves the historical posture
  // (unspecified NameID format, no ForceAuthn, no required authentication context).
  private String nameIdFormat;
  private Boolean forceAuthn;
  private String authnContextClassRef;

  // SAML IdP-initiated (unsolicited) SSO opt-in (#9363): fail-closed by default. Only an
  // administrator explicitly enabling it on a SAML provider lets that provider's ACS accept
  // assertions that did not answer a pending AuthnRequest.
  private Boolean allowIdpInitiated;

  // SAML stable-attribute account selection (#9422): when set, sign-in selects the CMS
  // account and records account links from this authenticated attribute instead of the NameID.
  // Blank keeps the historical NameID mapping. Email attributes are rejected on save and at
  // sign-in because email attributes never select a CMS user.
  private String stableAttribute;

  // Staged (secondary) SP signing keypair for rollover (#9317): the certificate is published
  // in SP metadata as an additional signing KeyDescriptor so the IdP can trust it before the
  // staged key becomes active; the private key is write-only and encrypted at rest.
  private String secondarySigningCertificate;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String secondarySigningPrivateKey;

  private Boolean secondarySigningPrivateKeyConfigured;

  /**
   * Write-only instruction (#9317): {@code true} on a save removes the stored staged signing
   * certificate and private key together. Blank/absent keeps the stored pair. Never persisted
   * and never echoed on read.
   */
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private Boolean clearSecondarySigningKeypair;

  // Staged (secondary) SP encryption keypair for rollover (#9317): the certificate is published
  // as an additional encryption KeyDescriptor so the IdP may encrypt assertions to either key
  // during rollover; both private keys are tried when decrypting. Write-only key material.
  private String secondaryEncryptionCertificate;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String secondaryEncryptionPrivateKey;

  private Boolean secondaryEncryptionPrivateKeyConfigured;

  /**
   * Write-only instruction (#9317): {@code true} on a save removes the stored staged encryption
   * certificate and private key together. Blank/absent keeps the stored pair; never persisted
   * and never echoed on read.
   */
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private Boolean clearSecondaryEncryptionKeypair;

  // SAML metadata refresh schedule (#9364): the IdP metadata document URL is persisted on the
  // provider so the server can re-fetch it in the background when certificates rotate. The
  // last-refresh timestamp/error are server-maintained result fields: they are returned on
  // read, but a save never takes them from the caller (the stored values are kept).
  private String metadataUrl;
  private Integer metadataRefreshIntervalHours;
  private String metadataLastRefreshedAt;
  private String metadataLastRefreshError;

  public SsoIdpConfig() {}

  @Schema(description = "Stable provider id (letters, digits, dash, underscore, dot)")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "Human label shown in Admin; defaults to the provider id")
  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  @Schema(
      description =
          "Optional display order (#9567): providers with a value come first, ascending; ties"
              + " break by provider id (case-insensitive). Null/absent means unordered (after"
              + " every ordered provider, by provider id) and clears any stored value on save."
              + " Controls both the Admin provider table order and the login-page button order.")
  public Integer getDisplayOrder() {
    return displayOrder;
  }

  public void setDisplayOrder(Integer displayOrder) {
    this.displayOrder = displayOrder;
  }

  @Schema(description = "OIDC or SAML")
  public SsoProviderType getType() {
    return type;
  }

  public void setType(SsoProviderType type) {
    this.type = type;
  }

  @Schema(description = "Whether this provider is active for sign-in (default false)")
  public Boolean getEnabled() {
    return enabled;
  }

  public void setEnabled(Boolean enabled) {
    this.enabled = enabled;
  }

  @Schema(description = "HYBRID (default) keeps local passwords; SSO_ONLY hides them")
  public SsoLoginPolicy getPolicy() {
    return policy;
  }

  public void setPolicy(SsoLoginPolicy policy) {
    this.policy = policy;
  }

  @Schema(
      description =
          "Allow break-glass local admin sign-in even when SSO is misconfigured (default true)")
  public Boolean getBreakGlassLocalAdminEnabled() {
    return breakGlassLocalAdminEnabled;
  }

  public void setBreakGlassLocalAdminEnabled(Boolean breakGlassLocalAdminEnabled) {
    this.breakGlassLocalAdminEnabled = breakGlassLocalAdminEnabled;
  }

  @Schema(description = "Just-in-time provisioning of first-time SSO users (default false)")
  public Boolean getJitProvisioningEnabled() {
    return jitProvisioningEnabled;
  }

  public void setJitProvisioningEnabled(Boolean jitProvisioningEnabled) {
    this.jitProvisioningEnabled = jitProvisioningEnabled;
  }

  @Schema(
      description =
          "How sign-in reconciles existing CMS roles with claim-mapped roles: ADDITIVE"
              + " (default) only adds mapped roles; AUTHORITATIVE also revokes mapped roles"
              + " the IdP no longer asserts, preserving the local Admin role and non-mapped"
              + " local roles (#9316). Null on legacy stored configs means ADDITIVE.")
  public SsoRoleSyncMode getRoleSyncMode() {
    return roleSyncMode;
  }

  public void setRoleSyncMode(SsoRoleSyncMode roleSyncMode) {
    this.roleSyncMode = roleSyncMode;
  }

  @Schema(description = "OIDC issuer URL, or SAML IdP entityId mirror when type=SAML")
  public String getIssuer() {
    return issuer;
  }

  public void setIssuer(String issuer) {
    this.issuer = issuer;
  }

  @Schema(description = "OIDC client_id")
  public String getClientId() {
    return clientId;
  }

  public void setClientId(String clientId) {
    this.clientId = clientId;
  }

  @Schema(
      description =
          "OIDC client secret. Write-only: encrypted at rest, never returned. Blank on update keeps the stored secret.")
  public String getClientSecret() {
    return clientSecret;
  }

  public void setClientSecret(String clientSecret) {
    this.clientSecret = clientSecret;
  }

  @Schema(description = "True when a client secret is stored (read-only flag)")
  public Boolean getClientSecretConfigured() {
    return clientSecretConfigured;
  }

  public void setClientSecretConfigured(Boolean clientSecretConfigured) {
    this.clientSecretConfigured = clientSecretConfigured;
  }

  @Schema(description = "Optional OIDC authorization endpoint override (discovery otherwise)")
  public String getAuthorizationEndpoint() {
    return authorizationEndpoint;
  }

  public void setAuthorizationEndpoint(String authorizationEndpoint) {
    this.authorizationEndpoint = authorizationEndpoint;
  }

  @Schema(description = "Optional OIDC token endpoint override")
  public String getTokenEndpoint() {
    return tokenEndpoint;
  }

  public void setTokenEndpoint(String tokenEndpoint) {
    this.tokenEndpoint = tokenEndpoint;
  }

  @Schema(
      description =
          "OIDC token-endpoint client authentication override: auto (default; selected from discovery"
              + " metadata, client_secret_post fallback when discovery is omitted or skipped),"
              + " client_secret_basic, client_secret_post, or private_key_jwt (RFC 7523 signed"
              + " client assertion using the configured SP signing keypair; no client secret is"
              + " sent). An explicit non-auto value wins over discovery, including when explicit"
              + " endpoint overrides skip discovery (#9056, #9361).")
  public String getTokenEndpointAuthMethod() {
    return tokenEndpointAuthMethod;
  }

  public void setTokenEndpointAuthMethod(String tokenEndpointAuthMethod) {
    this.tokenEndpointAuthMethod = tokenEndpointAuthMethod;
  }

  @Schema(
      description =
          "Provenance of tokenEndpointAuthMethod (#9332): true when an administrator explicitly"
              + " saved a non-auto override, false when the value comes from Automatic or an"
              + " OIDC discovery refresh. Echo back unchanged on save to preserve provenance;"
              + " when omitted, a non-auto method is treated as an explicit override.")
  public Boolean getTokenEndpointAuthMethodExplicit() {
    return tokenEndpointAuthMethodExplicit;
  }

  public void setTokenEndpointAuthMethodExplicit(Boolean tokenEndpointAuthMethodExplicit) {
    this.tokenEndpointAuthMethodExplicit = tokenEndpointAuthMethodExplicit;
  }

  @Schema(description = "Optional OIDC JWKS URI override")
  public String getJwksUri() {
    return jwksUri;
  }

  public void setJwksUri(String jwksUri) {
    this.jwksUri = jwksUri;
  }

  @Schema(description = "Optional OIDC userinfo endpoint override")
  public String getUserInfoEndpoint() {
    return userInfoEndpoint;
  }

  public void setUserInfoEndpoint(String userInfoEndpoint) {
    this.userInfoEndpoint = userInfoEndpoint;
  }

  @Schema(description = "Optional OIDC end-session (logout) endpoint override")
  public String getEndSessionEndpoint() {
    return endSessionEndpoint;
  }

  public void setEndSessionEndpoint(String endSessionEndpoint) {
    this.endSessionEndpoint = endSessionEndpoint;
  }

  @Schema(description = "Optional explicit redirect URI registered with the IdP")
  public String getRedirectUri() {
    return redirectUri;
  }

  public void setRedirectUri(String redirectUri) {
    this.redirectUri = redirectUri;
  }

  @Schema(description = "OIDC scopes requested at sign-in")
  public List<String> getScopes() {
    return scopes;
  }

  public void setScopes(List<String> scopes) {
    this.scopes = scopes != null ? new ArrayList<>(scopes) : new ArrayList<>();
  }

  /**
   * Effective username claim (#9241): the configured override when non-blank, otherwise {@code
   * preferred_username}. Not a bean getter — never serialized as its own wire field.
   */
  public String effectiveUsernameClaim() {
    return usernameClaim != null && !usernameClaim.isBlank()
        ? usernameClaim.trim()
        : DEFAULT_USERNAME_CLAIM;
  }

  /**
   * Effective email claim (#9241): the configured override when non-blank, otherwise {@code
   * email}. Not a bean getter — never serialized as its own wire field.
   */
  public String effectiveEmailClaim() {
    return emailClaim != null && !emailClaim.isBlank() ? emailClaim.trim() : DEFAULT_EMAIL_CLAIM;
  }

  /**
   * Effective groups claim (#9241): the configured override when non-blank, otherwise {@code
   * groups}. Not a bean getter — never serialized as its own wire field.
   */
  public String effectiveGroupsClaim() {
    return groupsClaim != null && !groupsClaim.isBlank() ? groupsClaim.trim() : DEFAULT_GROUPS_CLAIM;
  }

  @Schema(
      description =
          "Optional OIDC claim tried first for the CMS user name (e.g. upn). Blank preserves"
              + " the default resolution: preferred_username, then a verified email claim, then"
              + " sub (#9241).")
  public String getUsernameClaim() {
    return usernameClaim;
  }

  public void setUsernameClaim(String usernameClaim) {
    this.usernameClaim = usernameClaim;
  }

  @Schema(
      description =
          "Optional OIDC claim read for the email address (e.g. mail). Blank uses the email"
              + " claim. The address is used only when email_verified is boolean true (#9241).")
  public String getEmailClaim() {
    return emailClaim;
  }

  public void setEmailClaim(String emailClaim) {
    this.emailClaim = emailClaim;
  }

  @Schema(
      description =
          "Optional OIDC claim carrying group memberships, shown in claim-mapping dry-run"
              + " previews. Blank uses the groups claim. Role granting remains"
              + " claim-role-mapping driven (#9241).")
  public String getGroupsClaim() {
    return groupsClaim;
  }

  public void setGroupsClaim(String groupsClaim) {
    this.groupsClaim = groupsClaim;
  }

  /**
   * Effective {@code prompt} request value (#9318): the configured space-separated prompt tokens
   * ({@code none}, {@code login}, {@code consent}, {@code select_account}), trimmed and joined
   * with single spaces, or {@code null} when unconfigured. Not a bean getter — never serialized
   * as its own wire field. Save-time validation is stricter (allowlist, {@code none} alone);
   * this normalization is the login path's defense-in-depth for stubbed configs.
   */
  public String effectivePrompt() {
    if (prompt == null || prompt.isBlank()) {
      return null;
    }
    List<String> tokens = new ArrayList<>();
    for (String token : prompt.trim().split("\\s+")) {
      if (!token.isBlank() && !tokens.contains(token)) {
        tokens.add(token);
      }
    }
    return tokens.isEmpty() ? null : String.join(" ", tokens);
  }

  /**
   * Effective requested {@code acr_values} (#9318): configured values trimmed, blank-dropped,
   * deduplicated in order. Not a bean getter — never serialized as its own wire field.
   */
  public List<String> effectiveAcrValues() {
    return effectiveTokenList(acrValues);
  }

  /**
   * Effective enforced {@code acr} values (#9318): configured values trimmed, blank-dropped,
   * deduplicated in order. Sign-in fails closed unless the ID token {@code acr} claim is one
   * of these. Not a bean getter — never serialized as its own wire field.
   */
  public List<String> effectiveRequiredAcrValues() {
    return effectiveTokenList(requiredAcrValues);
  }

  private static List<String> effectiveTokenList(List<String> values) {
    List<String> out = new ArrayList<>();
    if (values != null) {
      for (String value : values) {
        if (value != null && !value.isBlank()) {
          String trimmed = value.trim();
          if (!out.contains(trimmed)) {
            out.add(trimmed);
          }
        }
      }
    }
    return out;
  }

  @Schema(
      description =
          "Optional OIDC prompt parameter sent on authorization requests (space-separated"
              + " combination of none, login, consent, select_account; none cannot be combined"
              + " with other values) (#9318). Blank sends no prompt parameter.")
  public String getPrompt() {
    return prompt;
  }

  public void setPrompt(String prompt) {
    this.prompt = prompt;
  }

  @Schema(
      description =
          "Optional OIDC acr_values requested on authorization requests (#9318). Blank/absent"
              + " sends no acr_values parameter.")
  public List<String> getAcrValues() {
    return acrValues;
  }

  public void setAcrValues(List<String> acrValues) {
    this.acrValues = acrValues != null ? new ArrayList<>(acrValues) : new ArrayList<>();
  }

  @Schema(
      description =
          "Optional OIDC max_age (seconds) sent on authorization requests (#9318). When set,"
              + " sign-in also fails closed unless the ID token auth_time is within this age.")
  public Integer getMaxAge() {
    return maxAge;
  }

  public void setMaxAge(Integer maxAge) {
    this.maxAge = maxAge;
  }

  @Schema(
      description =
          "Optional acr values enforced on the ID token at sign-in (#9318): when non-empty,"
              + " the ID token acr claim must be one of these values or sign-in fails closed"
              + " with no session.")
  public List<String> getRequiredAcrValues() {
    return requiredAcrValues;
  }

  public void setRequiredAcrValues(List<String> requiredAcrValues) {
    this.requiredAcrValues =
        requiredAcrValues != null ? new ArrayList<>(requiredAcrValues) : new ArrayList<>();
  }

  @Schema(description = "SAML IdP entityID")
  public String getEntityId() {
    return entityId;
  }

  public void setEntityId(String entityId) {
    this.entityId = entityId;
  }

  @Schema(description = "SAML IdP SingleSignOnService URL")
  public String getSsoServiceUrl() {
    return ssoServiceUrl;
  }

  public void setSsoServiceUrl(String ssoServiceUrl) {
    this.ssoServiceUrl = ssoServiceUrl;
  }

  @Schema(
      description =
          "SAML binding of the stored SingleSignOnService endpoint: redirect or post (short"
              + " forms of the SAML binding URNs). Set by metadata import, which records the"
              + " binding of the Location it selected, so sign-in uses that endpoint with its"
              + " own binding when POST/Redirect Locations differ. Null (manual legacy entries)"
              + " defaults to redirect.")
  public String getSsoServiceBinding() {
    return ssoServiceBinding;
  }

  public void setSsoServiceBinding(String ssoServiceBinding) {
    this.ssoServiceBinding = ssoServiceBinding;
  }

  @Schema(description = "SAML IdP SingleLogoutService URL, when SLO is offered")
  public String getSloServiceUrl() {
    return sloServiceUrl;
  }

  public void setSloServiceUrl(String sloServiceUrl) {
    this.sloServiceUrl = sloServiceUrl;
  }

  @Schema(
      description =
          "SAML binding of the stored SingleLogoutService endpoint: redirect or post. Set by"
              + " metadata import alongside the selected Location; null defaults to redirect.")
  public String getSloServiceBinding() {
    return sloServiceBinding;
  }

  public void setSloServiceBinding(String sloServiceBinding) {
    this.sloServiceBinding = sloServiceBinding;
  }

  @Schema(description = "SAML IdP signing certificate (PEM or base64; public, returned on read)")
  public String getIdpCertificate() {
    return idpCertificate;
  }

  public void setIdpCertificate(String idpCertificate) {
    this.idpCertificate = idpCertificate;
  }

  @Schema(
      description =
          "Additional trusted SAML IdP signing certificates for zero-downtime rollover (#9193)."
              + " The effective trusted set is the primary idpCertificate (when present) plus"
              + " every entry here, deduplicated; signatures by any of them validate.")
  public List<SsoIdpCertificate> getIdpCertificates() {
    return idpCertificates;
  }

  public void setIdpCertificates(List<SsoIdpCertificate> idpCertificates) {
    this.idpCertificates =
        idpCertificates != null ? new ArrayList<>(idpCertificates) : new ArrayList<>();
  }

  /**
   * Effective trusted IdP signing-certificate strings (#9193): the primary {@code idpCertificate}
   * first, then each {@code idpCertificates} entry, trimmed and deduplicated. Not a bean getter —
   * never serialized as its own wire field.
   */
  public List<String> effectiveIdpCertificates() {
    List<String> out = new ArrayList<>();
    java.util.Set<String> seen = new java.util.LinkedHashSet<>();
    if (idpCertificate != null && !idpCertificate.isBlank()) {
      String trimmed = idpCertificate.trim();
      if (seen.add(trimmed)) {
        out.add(trimmed);
      }
    }
    if (idpCertificates != null) {
      for (SsoIdpCertificate entry : idpCertificates) {
        if (entry == null || entry.getCertificate() == null) {
          continue;
        }
        String trimmed = entry.getCertificate().trim();
        if (!trimmed.isEmpty() && seen.add(trimmed)) {
          out.add(trimmed);
        }
      }
    }
    return out;
  }

  @Schema(
      description =
          "SP signing certificate presented to the IdP (public; for OIDC private_key_jwt #9361"
              + " this certificate's public key is registered with the IdP to verify client"
              + " assertions)")
  public String getSigningCertificate() {
    return signingCertificate;
  }

  public void setSigningCertificate(String signingCertificate) {
    this.signingCertificate = signingCertificate;
  }

  @Schema(
      description =
          "SP signing private key. Write-only: encrypted at rest, never returned. Blank on update"
              + " keeps the stored key; use clearSigningKeypair to remove the pair (#9485). For"
              + " OIDC providers this key signs private_key_jwt client assertions (#9361); for"
              + " SAML providers it signs AuthnRequests.")
  public String getSigningPrivateKey() {
    return signingPrivateKey;
  }

  public void setSigningPrivateKey(String signingPrivateKey) {
    this.signingPrivateKey = signingPrivateKey;
  }

  @Schema(description = "True when a signing private key is stored (read-only flag)")
  public Boolean getSigningPrivateKeyConfigured() {
    return signingPrivateKeyConfigured;
  }

  public void setSigningPrivateKeyConfigured(Boolean signingPrivateKeyConfigured) {
    this.signingPrivateKeyConfigured = signingPrivateKeyConfigured;
  }

  @Schema(
      description =
          "Write-only clear instruction: true removes the stored primary SP signing certificate"
              + " and private key together (both protocols; save validation rejects a clear that"
              + " would strand an OIDC private_key_jwt provider). Cannot be combined with new"
              + " signing keypair material; never persisted and never returned on read (#9485).")
  public Boolean getClearSigningKeypair() {
    return clearSigningKeypair;
  }

  public void setClearSigningKeypair(Boolean clearSigningKeypair) {
    this.clearSigningKeypair = clearSigningKeypair;
  }

  @Schema(
      description =
          "SP encryption certificate presented to the IdP for encrypted assertions (public;"
              + " published in SP metadata as an encryption KeyDescriptor)")
  public String getEncryptionCertificate() {
    return encryptionCertificate;
  }

  public void setEncryptionCertificate(String encryptionCertificate) {
    this.encryptionCertificate = encryptionCertificate;
  }

  @Schema(
      description =
          "SP encryption private key (RSA). Write-only: encrypted at rest, never returned."
              + " Blank on update keeps the stored key; use clearEncryptionKeypair to remove"
              + " the pair.")
  public String getEncryptionPrivateKey() {
    return encryptionPrivateKey;
  }

  public void setEncryptionPrivateKey(String encryptionPrivateKey) {
    this.encryptionPrivateKey = encryptionPrivateKey;
  }

  @Schema(description = "True when an encryption private key is stored (read-only flag)")
  public Boolean getEncryptionPrivateKeyConfigured() {
    return encryptionPrivateKeyConfigured;
  }

  public void setEncryptionPrivateKeyConfigured(Boolean encryptionPrivateKeyConfigured) {
    this.encryptionPrivateKeyConfigured = encryptionPrivateKeyConfigured;
  }

  @Schema(
      description =
          "Write-only clear instruction: true removes the stored SP encryption certificate and"
              + " private key together. Cannot be combined with new encryption keypair material;"
              + " never persisted and never returned on read.")
  public Boolean getClearEncryptionKeypair() {
    return clearEncryptionKeypair;
  }

  public void setClearEncryptionKeypair(Boolean clearEncryptionKeypair) {
    this.clearEncryptionKeypair = clearEncryptionKeypair;
  }

  @Schema(description = "Claim/attribute-to-CMS-role mappings evaluated at SSO sign-in")
  public List<ClaimRoleMapping> getClaimRoleMappings() {
    return claimRoleMappings;
  }

  public void setClaimRoleMappings(List<ClaimRoleMapping> claimRoleMappings) {
    this.claimRoleMappings =
        claimRoleMappings != null ? new ArrayList<>(claimRoleMappings) : new ArrayList<>();
  }

  /**
   * Effective stable account-selection attribute (#9422): the configured attribute name when
   * non-blank, otherwise {@code null} (the historical NameID mapping). Not a bean getter —
   * never serialized as its own wire field.
   */
  public String effectiveStableAttribute() {
    return stableAttribute != null && !stableAttribute.isBlank()
        ? stableAttribute.trim()
        : null;
  }

  /**
   * Effective NameID format (#9317): the configured format when non-blank, otherwise the
   * historical {@code unspecified} format. Not a bean getter — never serialized as its own
   * wire field.
   */
  public String effectiveNameIdFormat() {
    return nameIdFormat != null && !nameIdFormat.isBlank()
        ? nameIdFormat.trim()
        : NAMEID_FORMAT_UNSPECIFIED;
  }

  /**
   * Effective required authentication-context class reference (#9317): the configured value
   * when non-blank, otherwise {@code null} (no assertion AuthnContext is required). Not a bean
   * getter — never serialized as its own wire field.
   */
  public String effectiveAuthnContextClassRef() {
    return authnContextClassRef != null && !authnContextClassRef.isBlank()
        ? authnContextClassRef.trim()
        : null;
  }

  /**
   * Whether ForceAuthn is requested (#9317): blank/absent means {@code false}. Deliberately
   * not named {@code isForceAuthn()}: Jackson would autodetect that as a second getter for
   * the {@code forceAuthn} property and break wire deserialization (live Playwright proof).
   */
  public boolean effectiveForceAuthn() {
    return Boolean.TRUE.equals(forceAuthn);
  }

  /**
   * Whether unsolicited IdP-initiated SAML assertions are accepted (#9363): only an explicit
   * {@code true}. Absent/false (every legacy stored config) preserves strict SP-initiated
   * rejection. Deliberately not named {@code isAllowIdpInitiated()} for the same Jackson
   * autodetect reason as {@link #effectiveForceAuthn()}.
   */
  public boolean effectiveAllowIdpInitiated() {
    return Boolean.TRUE.equals(allowIdpInitiated);
  }

  /**
   * Effective SP signing certificates (#9317): the primary certificate first, then the staged
   * secondary certificate, trimmed and deduplicated — mirrors {@link #effectiveIdpCertificates()}.
   * Not a bean getter — never serialized as its own wire field.
   */
  public List<String> effectiveSigningCertificates() {
    return dedupedCertificates(signingCertificate, secondarySigningCertificate);
  }

  /**
   * Effective SP encryption certificates (#9317): the primary certificate first, then the staged
   * secondary certificate, trimmed and deduplicated. Not a bean getter.
   */
  public List<String> effectiveEncryptionCertificates() {
    return dedupedCertificates(encryptionCertificate, secondaryEncryptionCertificate);
  }

  private static List<String> dedupedCertificates(String primary, String secondary) {
    List<String> out = new ArrayList<>();
    java.util.Set<String> seen = new java.util.LinkedHashSet<>();
    for (String certificate : new String[] {primary, secondary}) {
      if (certificate != null && !certificate.isBlank()) {
        String trimmed = certificate.trim();
        if (seen.add(trimmed)) {
          out.add(trimmed);
        }
      }
    }
    return out;
  }

  @Schema(
      description =
          "SAML NameID format requested in the AuthnRequest and advertised in SP metadata."
              + " Supported values are the unspecified, persistent, and emailAddress"
              + " nameid-format URNs — the stable formats the assertion parser can consume"
              + " (persistent values are opaque: linked subjects resolve through account"
              + " linking and unlinked opaque subjects are rejected at sign-in) — plus transient,"
              + " which is accepted only when stableAttribute is configured (#9416): transient"
              + " identifiers are ephemeral per login, so account selection must use the stable"
              + " authenticated attribute (resolved before NameID mapping, #9422) instead of"
              + " the NameID as the CMS username/account-link key. The extended formats"
              + " (kerberos, X509SubjectName, WindowsDomainQualifiedName, #9952) are also"
              + " accepted: sign-in canonicalizes their values (kerberos realm and Windows"
              + " domain upper-cased, X.509 DNs normalized per RFC 2253) before account-link"
              + " resolution and rejects malformed values fail-closed; canonical values that"
              + " are not usable CMS user names resolve only through an account link or a"
              + " configured stableAttribute. Encrypted remains rejected until EncryptedID"
              + " decryption exists. Blank uses unspecified, the historical default (#9317).")
  public String getNameIdFormat() {
    return nameIdFormat;
  }

  public void setNameIdFormat(String nameIdFormat) {
    this.nameIdFormat = nameIdFormat;
  }

  @Schema(
      description =
          "When true, the AuthnRequest carries ForceAuthn=\"true\", requiring the IdP to"
              + " re-authenticate the user (#9317). Blank/false preserves current behavior.")
  public Boolean getForceAuthn() {
    return forceAuthn;
  }

  public void setForceAuthn(Boolean forceAuthn) {
    this.forceAuthn = forceAuthn;
  }

  @Schema(
      description =
          "Required SAML authentication-context class reference (URI), sent as"
              + " RequestedAuthnContext in the AuthnRequest and verified against the assertion"
              + " AuthnContext at sign-in. Blank requires no particular context (#9317).")
  public String getAuthnContextClassRef() {
    return authnContextClassRef;
  }

  public void setAuthnContextClassRef(String authnContextClassRef) {
    this.authnContextClassRef = authnContextClassRef;
  }

  @Schema(
      description =
          "SAML only (#9363): when true, this provider accepts unsolicited IdP-initiated SAML"
              + " responses (no pending SP AuthnRequest) after full signature, Issuer, Audience,"
              + " Recipient, validity-window, and replay validation; assertions carrying a"
              + " non-empty InResponseTo still require a matching live pending request. Default"
              + " false/absent preserves strict SP-initiated-only sign-in. On update, omit to"
              + " keep the stored value; OIDC providers drop it.")
  public Boolean getAllowIdpInitiated() {
    return allowIdpInitiated;
  }

  public void setAllowIdpInitiated(Boolean allowIdpInitiated) {
    this.allowIdpInitiated = allowIdpInitiated;
  }

  @Schema(
      description =
          "Optional SAML attribute carrying a stable authenticated account identifier (for"
              + " example uid or employeeNumber) resolved before NameID mapping (#9422). When"
              + " configured, sign-in must assert exactly one usable value: account links are"
              + " looked up and recorded under the attribute value, and the attribute value (not"
              + " the NameID) names a first-time JIT account or matched CMS user, so ephemeral"
              + " per-login NameIDs never become CMS user names. Email attributes (email, mail,"
              + " and the standard OID/WS-Federation email URIs) are rejected because email"
              + " attributes never select a user. Required when nameIdFormat is transient"
              + " (#9416): the ephemeral NameID then never selects or names an account. Omit on"
              + " update to keep the stored attribute; send it blank to clear it (blank/absent"
              + " on a new provider keeps the historical NameID mapping).")
  public String getStableAttribute() {
    return stableAttribute;
  }

  public void setStableAttribute(String stableAttribute) {
    this.stableAttribute = stableAttribute;
  }

  @Schema(
      description =
          "Staged secondary SP signing certificate for key rollover (public; published as an"
              + " additional signing KeyDescriptor in SP metadata, #9317)")
  public String getSecondarySigningCertificate() {
    return secondarySigningCertificate;
  }

  public void setSecondarySigningCertificate(String secondarySigningCertificate) {
    this.secondarySigningCertificate = secondarySigningCertificate;
  }

  @Schema(
      description =
          "Staged secondary SP signing private key. Write-only: encrypted at rest, never"
              + " returned. Blank on update keeps the stored key; use"
              + " clearSecondarySigningKeypair to remove the staged pair (#9317).")
  public String getSecondarySigningPrivateKey() {
    return secondarySigningPrivateKey;
  }

  public void setSecondarySigningPrivateKey(String secondarySigningPrivateKey) {
    this.secondarySigningPrivateKey = secondarySigningPrivateKey;
  }

  @Schema(description = "True when a staged secondary signing private key is stored (read-only flag)")
  public Boolean getSecondarySigningPrivateKeyConfigured() {
    return secondarySigningPrivateKeyConfigured;
  }

  public void setSecondarySigningPrivateKeyConfigured(Boolean secondarySigningPrivateKeyConfigured) {
    this.secondarySigningPrivateKeyConfigured = secondarySigningPrivateKeyConfigured;
  }

  @Schema(
      description =
          "Write-only clear instruction: true removes the stored staged secondary SP signing"
              + " certificate and private key together. Cannot be combined with new staged"
              + " signing material; never persisted and never returned on read (#9317).")
  public Boolean getClearSecondarySigningKeypair() {
    return clearSecondarySigningKeypair;
  }

  public void setClearSecondarySigningKeypair(Boolean clearSecondarySigningKeypair) {
    this.clearSecondarySigningKeypair = clearSecondarySigningKeypair;
  }

  @Schema(
      description =
          "Staged secondary SP encryption certificate for key rollover (public; published as an"
              + " additional encryption KeyDescriptor in SP metadata, #9317)")
  public String getSecondaryEncryptionCertificate() {
    return secondaryEncryptionCertificate;
  }

  public void setSecondaryEncryptionCertificate(String secondaryEncryptionCertificate) {
    this.secondaryEncryptionCertificate = secondaryEncryptionCertificate;
  }

  @Schema(
      description =
          "Staged secondary SP encryption private key (RSA). Write-only: encrypted at rest,"
              + " never returned. Blank on update keeps the stored key; use"
              + " clearSecondaryEncryptionKeypair to remove the staged pair (#9317).")
  public String getSecondaryEncryptionPrivateKey() {
    return secondaryEncryptionPrivateKey;
  }

  public void setSecondaryEncryptionPrivateKey(String secondaryEncryptionPrivateKey) {
    this.secondaryEncryptionPrivateKey = secondaryEncryptionPrivateKey;
  }

  @Schema(
      description =
          "True when a staged secondary encryption private key is stored (read-only flag)")
  public Boolean getSecondaryEncryptionPrivateKeyConfigured() {
    return secondaryEncryptionPrivateKeyConfigured;
  }

  public void setSecondaryEncryptionPrivateKeyConfigured(
      Boolean secondaryEncryptionPrivateKeyConfigured) {
    this.secondaryEncryptionPrivateKeyConfigured = secondaryEncryptionPrivateKeyConfigured;
  }

  @Schema(
      description =
          "Write-only clear instruction: true removes the stored staged secondary SP encryption"
              + " certificate and private key together. Cannot be combined with new staged"
              + " encryption material; never persisted and never returned on read (#9317).")
  public Boolean getClearSecondaryEncryptionKeypair() {
    return clearSecondaryEncryptionKeypair;
  }

  public void setClearSecondaryEncryptionKeypair(Boolean clearSecondaryEncryptionKeypair) {
    this.clearSecondaryEncryptionKeypair = clearSecondaryEncryptionKeypair;
  }

  /**
   * Effective metadata refresh interval in hours (#9364): the configured value when present and
   * positive, otherwise {@code 0} (manual refresh only). Not a bean getter — never serialized as
   * its own wire field. Save-time validation is stricter (0–720); this is the refresh path's
   * defense-in-depth for stubbed or legacy stored configs.
   */
  public int effectiveMetadataRefreshIntervalHours() {
    return metadataRefreshIntervalHours != null && metadataRefreshIntervalHours > 0
        ? metadataRefreshIntervalHours
        : 0;
  }

  @Schema(
      description =
          "IdP metadata document URL for SAML providers (#9364). Persisted on save (absolute"
              + " https URL, http only for loopback mock IdPs, no embedded credentials) so a manual"
              + " refresh can reuse it and, when metadataRefreshIntervalHours is positive, the"
              + " server re-fetches it in the background before IdP certificates expire. Omit on"
              + " update to keep the stored URL; send an explicit blank to clear it. SAML only.")
  public String getMetadataUrl() {
    return metadataUrl;
  }

  public void setMetadataUrl(String metadataUrl) {
    this.metadataUrl = metadataUrl;
  }

  @Schema(
      description =
          "Background SAML metadata refresh interval in hours (#9364): 0 (default) means manual"
              + " refresh only; valid values are 0–720. Omit on update to keep the stored interval."
              + " SAML only.")
  public Integer getMetadataRefreshIntervalHours() {
    return metadataRefreshIntervalHours;
  }

  public void setMetadataRefreshIntervalHours(Integer metadataRefreshIntervalHours) {
    this.metadataRefreshIntervalHours = metadataRefreshIntervalHours;
  }

  @Schema(
      description =
          "ISO instant of the last successful SAML metadata refresh (#9364), server-maintained:"
              + " returned on read and ignored on save. Absent until a refresh has succeeded.")
  public String getMetadataLastRefreshedAt() {
    return metadataLastRefreshedAt;
  }

  public void setMetadataLastRefreshedAt(String metadataLastRefreshedAt) {
    this.metadataLastRefreshedAt = metadataLastRefreshedAt;
  }

  @Schema(
      description =
          "Sanitized message of the last failed SAML metadata refresh attempt (#9364),"
              + " server-maintained: returned on read and ignored on save. Never carries stack"
              + " traces, response bodies, or credentials; cleared by the next successful refresh.")
  public String getMetadataLastRefreshError() {
    return metadataLastRefreshError;
  }

  public void setMetadataLastRefreshError(String metadataLastRefreshError) {
    this.metadataLastRefreshError = metadataLastRefreshError;
  }
}
