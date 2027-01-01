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

package com.percussion.apibridge;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.JWSVerifier;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.util.Base64URL;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoLoginResult;
import com.percussion.services.auth.sso.PSSsoLoginStart;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoProviderSummary;
import com.percussion.system.utils.PSSiteManageBean;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.text.ParseException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * OpenID Connect Authorization Code + PKCE (S256) sign-in service (#8979, parent #8977 Track A).
 *
 * <p>Uses the persisted SSO identity-provider configuration registry (#8978) and Nimbus JOSE+JWT
 * for JWS/JWK verification (no custom cryptography). Flow:
 *
 * <ol>
 *   <li>{@link #startLogin} resolves provider metadata from the configured issuer's {@code
 *       /.well-known/openid-configuration} (admin endpoint overrides allowed), validates every URL
 *       is https (or http loopback for local mock IdPs) and same-origin with the issuer, generates
 *       single-use {@code state}, {@code nonce}, and a PKCE {@code code_verifier} (S256
 *       challenge), and returns the IdP authorization URL.
 *   <li>{@link #completeLogin} validates the pending state, exchanges the authorization code at
 *       the token endpoint with the PKCE verifier and client credentials (an explicit provider
 *       {@code tokenEndpointAuthMethod} override wins; otherwise discovery {@code
 *       token_endpoint_auth_methods_supported} selects {@code client_secret_basic} HTTP Basic when
 *       post is not advertised, {@code private_key_jwt} (RFC 7523 signed client assertion, #9361)
 *       when only that method is advertised and an SP signing keypair is configured, and {@code
 *       client_secret_post} stays the default/fallback), verifies
 *       the ID token signature against the IdP JWKS and validates {@code iss}, {@code aud}, {@code
 *       exp}, {@code nbf}, and {@code nonce}, then maps claims to a CMS user and roles.
 * </ol>
 *
 * <p>Claim mapping: CMS user name comes from the first usable claim in the configured {@code
 * usernameClaim} override when set (#9241), then {@code preferred_username}, then the {@code
 * emailClaim} override (or {@code email}; only when {@code email_verified} is boolean {@code
 * true}; fail-closed otherwise, falling through to {@code sub}), then {@code sub}. Blank
 * overrides preserve that historical default chain exactly. Resolution is shared with the Admin
 * claim-mapping dry-run preview via {@link SsoOidcClaimResolution}. Roles come from the
 * provider's configured
 * {@link ClaimRoleMapping}
 * rules, canonicalized against defined CMS roles. Existing CMS users keep their roles and gain
 * mapped roles; unknown users are provisioned only when JIT provisioning is enabled and at least
 * one CMS role maps. Role directory membership is checked by exact name (see {@link
 * PsSsoRoleDirectory}).
 *
 * <p>UserInfo fallback (#9274): when a UserInfo endpoint is configured or discovered and the
 * verified ID token lacks the effective username claim ({@code preferred_username} by default),
 * the effective email claim, the effective groups claim, or a claim named by a role mapping, the
 * token response's access token is presented as a Bearer token to that endpoint (same-origin
 * HTTPS or loopback HTTP, no redirects, bounded timeout and response size). The UserInfo {@code
 * sub} must match the ID token {@code sub} exactly or sign-in is rejected; only claims missing
 * from the ID token are filled (ID-token values always win, and reserved claims never come from
 * UserInfo). Any other UserInfo failure (unsafe endpoint, non-2xx, timeout, oversized or
 * malformed body, missing access token) degrades to the ID-token claims alone. Diagnostics name
 * the provider and HTTP status/host only — never tokens, subjects, or claim values.
 *
 * <p>Account linking (#8981): when an explicit {@code (providerId, sub)} link exists, the
 * linked CMS user wins over claim-derived names. A new link is auto-recorded only when the
 * IdP asserted a verified email ({@code email_verified} boolean {@code true}) — verified
 * ownership — never on an unverified email collision (which also never selects the
 * email-matching account; see {@code resolveUserName}). Explicit profile linking via an
 * authenticated session is handled by the servlet callback.
 */
@PSSiteManageBean("sys_ssoOidcLoginService")
public class SsoOidcLoginService implements IPSSsoOidcLoginService {

  private static final Logger log = LogManager.getLogger(SsoOidcLoginService.class);

  private static final ObjectMapper JSON = JsonMapper.builder().build();

  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
  private static final int MAX_RESPONSE_BYTES = 256 * 1024;
  private static final long CLOCK_SKEW_MILLIS = 60_000L;
  private static final int MAX_FIELD_LENGTH = 2048;
  private static final String TOKEN_AUTH_METHOD_AUTO = SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO;
  private static final String TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC =
      SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC;
  private static final String TOKEN_AUTH_METHOD_CLIENT_SECRET_POST =
      SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_POST;
  private static final String TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT =
      SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT;

  private static final SecureRandom RANDOM = new SecureRandom();

  private static final Pattern USER_NAME_PATTERN =
      Pattern.compile("[A-Za-z0-9._@+|~-]{1,128}");

  /**
   * Upper bound for a preserved {@code sub} subject (#9417): OIDC {@code sub} values are opaque
   * pairwise identifiers and commonly are not CMS user names, so the raw subject is bounded here
   * and carried through account-link resolution instead of being forced through the CMS {@link
   * #USER_NAME_PATTERN}; only the effective CMS user name is validated against that pattern. The
   * bound matches the account-link store's subject limit ({@code
   * SsoAccountLinkService.MAX_SUBJECT_LENGTH}), so every linkable subject survives — mirroring
   * the SAML NameID handling in {@code SsoSamlLoginService} (#9354).
   */
  private static final int MAX_SUBJECT_LENGTH = SsoAccountLinkService.MAX_SUBJECT_LENGTH;

  /**
   * Claims never taken from the UserInfo response (#9274): the registered ID-token claims
   * already verified against the signed token ({@code iss}, {@code aud}, {@code exp}, {@code
   * nbf}, {@code iat}, {@code jti}), the authorization-bound {@code azp}/{@code nonce}, {@code sub}
   * (verified equal before merging, never copied), and {@code sid} (the back-channel-logout
   * session binding always comes from the verified ID token alone).
   */
  private static final Set<String> USERINFO_NEVER_MERGED_CLAIMS =
      Set.of("iss", "sub", "aud", "exp", "nbf", "iat", "jti", "azp", "nonce", "sid");

  private final transient SsoIdpConfigAdaptor configAdaptor;
  private final transient SsoRoleDirectory directory;
  private transient IPSSsoAccountLinkService accountLinkService;
  private transient SsoOidcJwksCache jwksCache;
  private final transient HttpClient httpClient;
  private final transient Duration responseReadTimeout;

  @Autowired
  public SsoOidcLoginService(SsoIdpConfigAdaptor configAdaptor) {
    this(configAdaptor, new PsSsoRoleDirectory(), defaultHttpClient());
  }

  /** Package-visible constructor for isolated tests (mock IdP, fake role directory). */
  SsoOidcLoginService(
      SsoIdpConfigAdaptor configAdaptor, SsoRoleDirectory directory, HttpClient httpClient) {
    this(configAdaptor, directory, httpClient, REQUEST_TIMEOUT);
  }

  /**
   * Package-visible constructor for isolated tests, with an explicit IdP response-body read
   * deadline (production uses {@link #REQUEST_TIMEOUT}).
   */
  SsoOidcLoginService(
      SsoIdpConfigAdaptor configAdaptor,
      SsoRoleDirectory directory,
      HttpClient httpClient,
      Duration responseReadTimeout) {
    if (configAdaptor == null) {
      throw new IllegalArgumentException("configAdaptor may not be null");
    }
    if (directory == null) {
      throw new IllegalArgumentException("directory may not be null");
    }
    this.configAdaptor = configAdaptor;
    this.directory = directory;
    this.httpClient = httpClient != null ? httpClient : defaultHttpClient();
    this.jwksCache = new SsoOidcJwksCache();
    this.responseReadTimeout =
        (responseReadTimeout == null
                || responseReadTimeout.isZero()
                || responseReadTimeout.isNegative())
            ? REQUEST_TIMEOUT
            : responseReadTimeout;
  }

  /**
   * Shared JWKS cache (#9192), injected by Spring so login validation, back-channel logout, and
   * the Admin JWKS diagnostics share one cache; {@code null} keeps an isolated instance.
   */
  @Autowired(required = false)
  public void setJwksCache(SsoOidcJwksCache jwksCache) {
    this.jwksCache = jwksCache != null ? jwksCache : new SsoOidcJwksCache();
  }

  static HttpClient defaultHttpClient() {
    return HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(CONNECT_TIMEOUT)
        .build();
  }

  @Override
  public List<PSSsoProviderSummary> listEnabledOidcProviders() {
    List<SsoIdpConfig> configs;
    try {
      configs = configAdaptor.listEnabledOidcProvidersForLogin();
    } catch (RuntimeException e) {
      log.debug("SSO OIDC provider lookup failed: {}", e.getMessage());
      return List.of();
    }
    List<PSSsoProviderSummary> out = new ArrayList<>();
    for (SsoIdpConfig cfg : configs) {
      if (cfg == null || StringUtils.isBlank(cfg.getId())) {
        continue;
      }
      String display = StringUtils.defaultIfBlank(cfg.getDisplayName(), cfg.getId());
      out.add(
          new PSSsoProviderSummary(cfg.getId().trim(), display.trim(), "OIDC", cfg.getDisplayOrder()));
    }
    return out;
  }

  /** Both-protocol listing for the login page (#8981): OIDC and SAML buttons, type-tagged. */
  @Override
  public List<PSSsoProviderSummary> listEnabledProviders() {
    List<SsoIdpConfig> configs;
    try {
      configs = configAdaptor.listEnabledProvidersForLogin();
    } catch (RuntimeException e) {
      log.debug("SSO provider lookup failed: {}", e.getMessage());
      return listEnabledOidcProviders();
    }
    List<PSSsoProviderSummary> out = new ArrayList<>();
    for (SsoIdpConfig cfg : configs) {
      if (cfg == null || StringUtils.isBlank(cfg.getId()) || cfg.getType() == null) {
        continue;
      }
      String display = StringUtils.defaultIfBlank(cfg.getDisplayName(), cfg.getId());
      out.add(
          new PSSsoProviderSummary(
              cfg.getId().trim(), display.trim(), cfg.getType().name(), cfg.getDisplayOrder()));
    }
    return out;
  }

  /**
   * Public SP JWKS document (#9512): built from the stored {@code signingCertificate} only —
   * the login-safe config path ({@link SsoIdpConfigAdaptor#findConfigForLogin(String)}) carries
   * the public certificate but never secret material, and {@link SsoSpJwksPublisher} reads no
   * private key. A staged {@code secondarySigningCertificate} (#9659) is published alongside
   * the primary so JWKS-URI registrations trust the rollover key before promotion — identical
   * to the Admin {@code GET /{id}/sp-jwks} document. Mirrors SAML SP metadata publication: the
   * provider need not be enabled for
   * sign-in (IdP registration precedes enablement), so the enabled/issuer/credential completeness
   * checks of {@code requireUsableOidcProvider} deliberately do not apply here.
   */
  @Override
  public String buildSpJwksJson(String providerId) throws PSSsoLoginException {
    Optional<SsoIdpConfig> found;
    try {
      found = configAdaptor.findConfigForLogin(providerId);
    } catch (IllegalArgumentException e) {
      throw new PSSsoLoginException(ErrorCode.PROVIDER_NOT_FOUND, "Invalid provider id", e);
    } catch (RuntimeException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider configuration unavailable", e);
    }
    SsoIdpConfig cfg = found == null ? null : found.orElse(null);
    if (cfg == null) {
      throw new PSSsoLoginException(ErrorCode.PROVIDER_NOT_FOUND, "Identity provider not found");
    }
    if (cfg.getType() != SsoProviderType.OIDC) {
      throw new PSSsoLoginException(
          ErrorCode.PROVIDER_UNSUPPORTED, "Identity provider is not an OIDC provider");
    }
    if (StringUtils.isBlank(cfg.getSigningCertificate())) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "No SP signing certificate is configured for this provider");
    }
    try {
      return SsoSpJwksPublisher.buildJwksJson(
          cfg.getSigningCertificate(), cfg.getSecondarySigningCertificate());
    } catch (IllegalArgumentException e) {
      // Malformed certificate / unsupported key type: safe message only, no key material echoed.
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "SP signing certificate cannot be published as JWKS", e);
    }
  }

  /**
   * Linking store (#8981), injected by Spring; {@code null} disables linking/reresolution.
   * Qualified by bean name (#9785): the database-backed store ({@code sys_ssoAccountLinkStore},
   * #9706) implements the same interface in the same webapp context, so an unqualified by-type
   * injection fails context refresh with {@code NoUniqueBeanDefinitionException}. The named
   * delegating service ({@code sys_ssoAccountLinkService}) is the canonical {@link
   * IPSSsoAccountLinkService} bean — it delegates to that store when available and owns the
   * legacy-import/audit behavior — mirroring {@code PSAuthServiceLocator.getSsoAccountLinkService()}.
   */
  @Autowired(required = false)
  public void setAccountLinkService(
      @Qualifier("sys_ssoAccountLinkService") IPSSsoAccountLinkService accountLinkService) {
    this.accountLinkService = accountLinkService;
  }

  @Override
  public PSSsoLoginStart startLogin(
      String providerId, String requestedRedirectUri, String postLoginRedirect, String locale)
      throws PSSsoLoginException {
    return startLogin(providerId, requestedRedirectUri, postLoginRedirect, locale, null);
  }

  @Override
  public PSSsoLoginStart startLogin(
      String providerId,
      String requestedRedirectUri,
      String postLoginRedirect,
      String locale,
      String linkingUserName)
      throws PSSsoLoginException {
    SsoIdpConfig cfg = requireUsableOidcProvider(providerId);
    OidcMetadata meta = resolveMetadata(cfg);
    String redirectUri = resolveRedirectUri(cfg, requestedRedirectUri);

    String state = randomToken();
    String nonce = randomToken();
    String codeVerifier = randomToken();
    String challenge = s256Challenge(codeVerifier);

    String authorizationUrl =
        buildAuthorizationUrl(cfg, meta, redirectUri, state, nonce, challenge);
    PSSsoLoginState pendingState =
        new PSSsoLoginState(
            cfg.getId().trim(),
            state,
            nonce,
            codeVerifier,
            redirectUri,
            StringUtils.defaultString(postLoginRedirect),
            StringUtils.trimToNull(locale),
            System.currentTimeMillis(),
            StringUtils.trimToNull(linkingUserName));
    return new PSSsoLoginStart(authorizationUrl, pendingState);
  }

  @Override
  public PSSsoLoginResult completeLogin(
      String providerId, String code, PSSsoLoginState storedState) throws PSSsoLoginException {
    if (storedState == null
        || StringUtils.isBlank(storedState.providerId())
        || !storedState.providerId().equals(StringUtils.trimToEmpty(providerId))) {
      throw new PSSsoLoginException(ErrorCode.INVALID_STATE, "Pending login state mismatch");
    }
    long now = System.currentTimeMillis();
    if (now - storedState.createdAtEpochMs() > IPSSsoOidcLoginService.STATE_TTL_MILLIS) {
      throw new PSSsoLoginException(ErrorCode.INVALID_STATE, "Pending login state expired");
    }
    if (StringUtils.isBlank(code)) {
      throw new PSSsoLoginException(ErrorCode.INVALID_CODE, "Authorization code is required");
    }
    if (StringUtils.isBlank(storedState.nonce())
        || StringUtils.isBlank(storedState.codeVerifier())
        || StringUtils.isBlank(storedState.redirectUri())) {
      throw new PSSsoLoginException(ErrorCode.INVALID_STATE, "Pending login state incomplete");
    }

    SsoIdpConfig cfg = requireUsableOidcProvider(storedState.providerId());
    SsoIdpConfigAdaptor.SsoSecrets secrets = requireSecrets(storedState.providerId());
    OidcMetadata meta = resolveMetadata(cfg);
    TokenExchangeResult tokens = exchangeCode(cfg, secrets, meta, code.trim(), storedState);
    JWTClaimsSet claims = validateIdToken(cfg, meta, tokens.idToken(), storedState.nonce());
    claims = enrichClaimsFromUserInfo(cfg, meta, claims, tokens.accessToken());
    return mapClaims(cfg, claims, tokens.idToken(), storedState.linkingUserName());
  }

  private SsoIdpConfig requireUsableOidcProvider(String providerId) throws PSSsoLoginException {
    Optional<SsoIdpConfig> found;
    try {
      found = configAdaptor.findConfigForLogin(providerId);
    } catch (IllegalArgumentException e) {
      throw new PSSsoLoginException(ErrorCode.PROVIDER_NOT_FOUND, "Invalid provider id", e);
    } catch (RuntimeException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider configuration unavailable", e);
    }
    SsoIdpConfig cfg = found == null ? null : found.orElse(null);
    if (cfg == null) {
      throw new PSSsoLoginException(ErrorCode.PROVIDER_NOT_FOUND, "Identity provider not found");
    }
    if (cfg.getType() != SsoProviderType.OIDC) {
      throw new PSSsoLoginException(
          ErrorCode.PROVIDER_UNSUPPORTED, "Identity provider is not an OIDC provider");
    }
    if (!Boolean.TRUE.equals(cfg.getEnabled())) {
      throw new PSSsoLoginException(
          ErrorCode.PROVIDER_DISABLED, "Identity provider is not enabled for sign-in");
    }
    if (StringUtils.isBlank(cfg.getIssuer()) || StringUtils.isBlank(cfg.getClientId())) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider configuration is incomplete");
    }
    // Credential completeness (#9361): an explicit private_key_jwt provider authenticates with
    // the SP signing keypair and may have no client secret at all; every other configuration
    // needs a stored client secret — unless a signing keypair is present, in which case an
    // `auto` provider may still resolve to private_key_jwt from discovery (the resolved method
    // is re-checked against the actual decrypted secrets in exchangeCode, fail closed).
    boolean explicitPrivateKeyJwt =
        TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT.equalsIgnoreCase(
            StringUtils.trimToEmpty(cfg.getTokenEndpointAuthMethod()));
    if (explicitPrivateKeyJwt && !hasSigningKeypair(cfg)) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider configuration is incomplete");
    }
    if (!explicitPrivateKeyJwt
        && !Boolean.TRUE.equals(cfg.getClientSecretConfigured())
        && !hasSigningKeypair(cfg)) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider configuration is incomplete");
    }
    return cfg;
  }

  private SsoIdpConfigAdaptor.SsoSecrets requireSecrets(String providerId)
      throws PSSsoLoginException {
    SsoIdpConfigAdaptor.SsoSecrets secrets;
    try {
      secrets = configAdaptor.decryptSecrets(providerId).orElse(null);
    } catch (RuntimeException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider secret could not be decrypted", e);
    }
    // The client secret may legitimately be absent for a private_key_jwt provider (#9361);
    // exchangeCode fails closed per resolved method when the credential it needs is missing.
    if (secrets == null) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider client secret is not configured");
    }
    return secrets;
  }

  private static String resolveRedirectUri(SsoIdpConfig cfg, String requestedRedirectUri)
      throws PSSsoLoginException {
    String configured = StringUtils.trimToNull(cfg.getRedirectUri());
    String candidate = configured != null ? configured : StringUtils.trimToNull(requestedRedirectUri);
    if (candidate == null
        || candidate.length() > MAX_FIELD_LENGTH
        || !isSafeRedirectUri(candidate)) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "OIDC redirect URI is not a valid absolute http(s) URL");
    }
    return candidate;
  }

  private static boolean isSafeRedirectUri(String value) {
    try {
      URI uri = new URI(value);
      String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
      return ("http".equals(scheme) || "https".equals(scheme))
          && uri.getHost() != null
          && uri.getUserInfo() == null
          && uri.getFragment() == null;
    } catch (URISyntaxException e) {
      return false;
    }
  }

  /** Resolved OIDC endpoints and token-endpoint client authentication method. */
  record OidcMetadata(
      String issuer,
      String authorizationEndpoint,
      String tokenEndpoint,
      String jwksUri,
      String userInfoEndpoint,
      String tokenEndpointAuthMethod) {}

  /** Token-endpoint result (#9274): the ID token plus the access token UserInfo fallback needs. */
  record TokenExchangeResult(String idToken, String accessToken) {}

  private OidcMetadata resolveMetadata(SsoIdpConfig cfg) throws PSSsoLoginException {
    String issuer = StringUtils.trimToNull(cfg.getIssuer());
    if (issuer == null || !SsoIdpConfigAdaptor.isSafeServiceUrl(issuer)) {
      throw new PSSsoLoginException(ErrorCode.CONFIG_ERROR, "Issuer URL is not allowed");
    }
    String normalizedIssuer = stripTrailingSlash(issuer);
    String authorizationEndpoint = StringUtils.trimToNull(cfg.getAuthorizationEndpoint());
    String tokenEndpoint = StringUtils.trimToNull(cfg.getTokenEndpoint());
    String jwksUri = StringUtils.trimToNull(cfg.getJwksUri());
    // UserInfo fallback (#9274): an explicit configured endpoint always wins; discovery supplies
    // one only when a discovery fetch happens anyway for a missing handshake endpoint.
    String userInfoEndpoint = StringUtils.trimToNull(cfg.getUserInfoEndpoint());
    List<String> tokenEndpointAuthMethods = List.of();

    if (authorizationEndpoint == null || tokenEndpoint == null || jwksUri == null) {
      String discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
      if (!SsoIdpConfigAdaptor.isSafeServiceUrl(discoveryUrl)) {
        throw new PSSsoLoginException(
            ErrorCode.DISCOVERY_FAILED, "Issuer discovery URL is not allowed");
      }
      JsonNode discovery = fetchJson(discoveryUrl, ErrorCode.DISCOVERY_FAILED);
      String discoveredIssuer = textOrNull(discovery, "issuer");
      if (discoveredIssuer == null
          || !stripTrailingSlash(discoveredIssuer.trim()).equalsIgnoreCase(normalizedIssuer)) {
        throw new PSSsoLoginException(
            ErrorCode.DISCOVERY_FAILED, "Discovery issuer does not match configured issuer");
      }
      if (authorizationEndpoint == null) {
        authorizationEndpoint = textOrNull(discovery, "authorization_endpoint");
      }
      if (tokenEndpoint == null) {
        tokenEndpoint = textOrNull(discovery, "token_endpoint");
      }
      if (jwksUri == null) {
        jwksUri = textOrNull(discovery, "jwks_uri");
      }
      if (userInfoEndpoint == null) {
        userInfoEndpoint = StringUtils.trimToNull(textOrNull(discovery, "userinfo_endpoint"));
      }
      tokenEndpointAuthMethods = parseTokenEndpointAuthMethods(discovery);
    }

    requireSafeEndpoint(authorizationEndpoint, normalizedIssuer, ErrorCode.DISCOVERY_FAILED);
    requireSafeEndpoint(tokenEndpoint, normalizedIssuer, ErrorCode.DISCOVERY_FAILED);
    requireSafeEndpoint(jwksUri, normalizedIssuer, ErrorCode.DISCOVERY_FAILED);
    // The UserInfo endpoint is deliberately NOT required safe here (#9274): an unsafe or
    // cross-origin value must not break logins whose ID token already carries every claim
    // UserInfo would fill. It is validated immediately before any fetch in
    // enrichClaimsFromUserInfo and ignored (degraded) when unsafe.
    return new OidcMetadata(
        normalizedIssuer,
        authorizationEndpoint,
        tokenEndpoint,
        jwksUri,
        userInfoEndpoint,
        resolveTokenEndpointAuthMethod(cfg, tokenEndpointAuthMethods));
  }

  /**
   * Parses discovery {@code token_endpoint_auth_methods_supported}. Absent or null metadata means
   * "not advertised"; malformed metadata fails discovery closed instead of guessing.
   */
  private static List<String> parseTokenEndpointAuthMethods(JsonNode discovery)
      throws PSSsoLoginException {
    if (discovery == null || !discovery.has("token_endpoint_auth_methods_supported")) {
      return List.of();
    }
    JsonNode raw = discovery.get("token_endpoint_auth_methods_supported");
    if (raw == null || raw.isNull()) {
      return List.of();
    }
    if (!raw.isArray()) {
      throw new PSSsoLoginException(
          ErrorCode.DISCOVERY_FAILED,
          "Discovery token_endpoint_auth_methods_supported is not an array");
    }
    List<String> methods = new ArrayList<>();
    for (int i = 0; i < raw.size(); i++) {
      JsonNode entry = raw.get(i);
      if (entry == null || !entry.isString() || StringUtils.isBlank(entry.stringValue())) {
        throw new PSSsoLoginException(
            ErrorCode.DISCOVERY_FAILED,
            "Discovery token_endpoint_auth_methods_supported contains an invalid entry");
      }
      methods.add(entry.stringValue().trim());
    }
    return methods;
  }

  /**
   * Picks the token-endpoint client authentication method to send. An explicit provider {@code
   * tokenEndpointAuthMethod} override ({@code client_secret_basic}, {@code client_secret_post}, or
   * {@code private_key_jwt}; #9056, #9361) always wins — including when explicit endpoint
   * overrides skip discovery entirely and when discovery advertises a different method. Under
   * {@code auto} (the default), keeps {@code client_secret_post} when discovery metadata is
   * unavailable (including explicit endpoint overrides) or advertises post; selects {@code
   * client_secret_basic} when the provider advertises only basic (client_secret_basic-only
   * registrations reject body credentials); selects {@code private_key_jwt} when the provider
   * advertises only that method and an SP signing keypair is configured. Fails closed when the
   * provider advertises none of the usable supported methods.
   *
   * <p>Decision (#9056): {@code auto} with omitted discovery metadata deliberately keeps the
   * documented {@code client_secret_post} fallback rather than switching to the OIDC Discovery
   * 1.0 default {@code client_secret_basic}. Providers already working via explicit endpoint
   * overrides rely on the existing fallback; basic-only IdPs without usable discovery metadata
   * set the explicit {@code client_secret_basic} override instead.
   */
  private static String resolveTokenEndpointAuthMethod(SsoIdpConfig cfg, List<String> advertised)
      throws PSSsoLoginException {
    String explicit = explicitTokenEndpointAuthMethod(cfg);
    if (explicit != null) {
      if (TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT.equals(explicit) && !hasSigningKeypair(cfg)) {
        throw new PSSsoLoginException(
            ErrorCode.CONFIG_ERROR,
            "private_key_jwt requires a configured SP signing certificate and private key");
      }
      return explicit;
    }
    if (advertised == null
        || advertised.isEmpty()
        || advertised.contains(TOKEN_AUTH_METHOD_CLIENT_SECRET_POST)) {
      return TOKEN_AUTH_METHOD_CLIENT_SECRET_POST;
    }
    if (advertised.contains(TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC)) {
      return TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC;
    }
    if (advertised.contains(TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT) && hasSigningKeypair(cfg)) {
      return TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT;
    }
    throw new PSSsoLoginException(
        ErrorCode.CONFIG_ERROR,
        "Identity provider does not advertise a supported token endpoint authentication method");
  }

  /**
   * Whether the provider carries a usable SP signing keypair for {@code private_key_jwt} (#9361):
   * a signing certificate plus a stored (encrypted) signing private key. Mirrors the save-time
   * pair validation in {@code SsoIdpConfigAdaptor}; legacy/hand-edited configs without the pair
   * fail closed instead of attempting an unsigned assertion.
   */
  private static boolean hasSigningKeypair(SsoIdpConfig cfg) {
    return cfg != null
        && StringUtils.isNotBlank(cfg.getSigningCertificate())
        && Boolean.TRUE.equals(cfg.getSigningPrivateKeyConfigured());
  }

  /**
   * The provider-configured explicit token-endpoint auth-method override, normalized, or {@code
   * null} for {@code auto}/absent (discovery-driven selection). An unrecognized configured value
   * fails closed: save-time validation rejects it, so this guards hand-edited registries and
   * non-standard adaptor implementations.
   */
  private static String explicitTokenEndpointAuthMethod(SsoIdpConfig cfg)
      throws PSSsoLoginException {
    String raw = cfg == null ? null : StringUtils.trimToNull(cfg.getTokenEndpointAuthMethod());
    if (raw == null) {
      return null;
    }
    String normalized = raw.toLowerCase(Locale.ROOT);
    if (TOKEN_AUTH_METHOD_AUTO.equals(normalized)) {
      return null;
    }
    if (TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC.equals(normalized)
        || TOKEN_AUTH_METHOD_CLIENT_SECRET_POST.equals(normalized)
        || TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT.equals(normalized)) {
      return normalized;
    }
    throw new PSSsoLoginException(
        ErrorCode.CONFIG_ERROR,
        "Identity provider tokenEndpointAuthMethod is not supported");
  }

  /**
   * SSRF/allowlist safeguard: every handshake endpoint (authorization, token, JWKS) must be https
   * (http loopback for mock IdPs in dev/QA), free of embedded credentials, and share
   * scheme/host/port with the configured issuer so discovered metadata cannot pivot the server to
   * another host. The optional UserInfo endpoint (#9274) is held to the same allowlist, but only
   * immediately before it is fetched (see {@link #isSafeUserInfoEndpoint}).
   */
  private static void requireSafeEndpoint(String endpoint, String issuer, ErrorCode code)
      throws PSSsoLoginException {
    if (endpoint == null
        || endpoint.length() > MAX_FIELD_LENGTH
        || !SsoIdpConfigAdaptor.isSafeServiceUrl(endpoint)
        || !sameOrigin(endpoint, issuer)) {
      throw new PSSsoLoginException(code, "OIDC endpoint is not an allowed issuer-origin URL");
    }
  }

  private static boolean sameOrigin(String endpoint, String issuer) {
    try {
      URI e = new URI(endpoint);
      URI i = new URI(issuer);
      return e.getHost() != null
          && i.getHost() != null
          && e.getScheme() != null
          && i.getScheme() != null
          && e.getScheme().equalsIgnoreCase(i.getScheme())
          && e.getHost().equalsIgnoreCase(i.getHost())
          && effectivePort(e) == effectivePort(i);
    } catch (URISyntaxException ex) {
      return false;
    }
  }

  private static int effectivePort(URI uri) {
    if (uri.getPort() >= 0) {
      return uri.getPort();
    }
    return "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
  }

  private static String stripTrailingSlash(String value) {
    String out = value == null ? "" : value.trim();
    while (out.endsWith("/")) {
      out = out.substring(0, out.length() - 1);
    }
    return out;
  }

  private static String buildAuthorizationUrl(
      SsoIdpConfig cfg,
      OidcMetadata meta,
      String redirectUri,
      String state,
      String nonce,
      String challenge)
      throws PSSsoLoginException {
    URI endpoint;
    try {
      endpoint = new URI(meta.authorizationEndpoint());
    } catch (URISyntaxException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Authorization endpoint is not a valid URL", e);
    }
    if (endpoint.getRawFragment() != null) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Authorization endpoint must not contain a fragment");
    }
    StringBuilder sb = new StringBuilder(meta.authorizationEndpoint());
    char sep = StringUtils.isBlank(endpoint.getRawQuery()) ? '?' : '&';
    sep = appendParam(sb, sep, "response_type", "code");
    sep = appendParam(sb, sep, "client_id", cfg.getClientId().trim());
    sep = appendParam(sb, sep, "redirect_uri", redirectUri);
    sep = appendParam(sb, sep, "scope", effectiveScopes(cfg));
    sep = appendParam(sb, sep, "state", state);
    sep = appendParam(sb, sep, "nonce", nonce);
    sep = appendParam(sb, sep, "code_challenge", challenge);
    sep = appendParam(sb, sep, "code_challenge_method", "S256");
    // OIDC authentication-policy controls (#9318): appended only when configured, so an
    // unconfigured provider keeps the exact historical authorization request.
    String prompt = cfg.effectivePrompt();
    if (prompt != null) {
      sep = appendParam(sb, sep, "prompt", prompt);
    }
    List<String> acrValues = cfg.effectiveAcrValues();
    if (!acrValues.isEmpty()) {
      sep = appendParam(sb, sep, "acr_values", String.join(" ", acrValues));
    }
    if (cfg.getMaxAge() != null) {
      appendParam(sb, sep, "max_age", String.valueOf(cfg.getMaxAge()));
    }
    return sb.toString();
  }

  private static char appendParam(StringBuilder sb, char sep, String name, String value) {
    sb.append(sep).append(urlEncode(name)).append('=').append(urlEncode(value));
    return '&';
  }

  private static String effectiveScopes(SsoIdpConfig cfg) {
    List<String> scopes = new ArrayList<>();
    if (cfg.getScopes() != null) {
      for (String scope : cfg.getScopes()) {
        if (StringUtils.isNotBlank(scope)) {
          scopes.add(scope.trim());
        }
      }
    }
    if (scopes.isEmpty()) {
      return "openid profile email";
    }
    boolean hasOpenid =
        scopes.stream().anyMatch(scope -> "openid".equalsIgnoreCase(scope));
    if (!hasOpenid) {
      scopes.add(0, "openid");
    }
    return String.join(" ", scopes);
  }

  private TokenExchangeResult exchangeCode(
      SsoIdpConfig cfg,
      SsoIdpConfigAdaptor.SsoSecrets secrets,
      OidcMetadata meta,
      String code,
      PSSsoLoginState state)
      throws PSSsoLoginException {
    Map<String, String> form = new LinkedHashMap<>();
    form.put("grant_type", "authorization_code");
    form.put("code", code);
    form.put("redirect_uri", state.redirectUri());
    form.put("code_verifier", state.codeVerifier());
    String authorization = null;
    if (!TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT.equals(meta.tokenEndpointAuthMethod())
        && StringUtils.isBlank(secrets.clientSecret())) {
      // Secret-based methods fail closed here (#9361): a keypair-only provider whose discovery
      // resolves to client_secret_* must never send a blank credential.
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Identity provider client secret is not configured");
    }
    if (TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC.equals(meta.tokenEndpointAuthMethod())) {
      authorization = basicAuthorization(cfg.getClientId().trim(), secrets.clientSecret());
    } else if (TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT.equals(meta.tokenEndpointAuthMethod())) {
      // RFC 7523 private_key_jwt (#9361): present the signed client assertion only — no shared
      // client_secret (body or header) is ever sent for this method.
      form.put("client_id", cfg.getClientId().trim());
      form.put(
          "client_assertion_type", SsoOidcClientAssertionSigner.CLIENT_ASSERTION_TYPE);
      form.put("client_assertion", createClientAssertion(cfg, secrets, meta.tokenEndpoint()));
    } else {
      form.put("client_id", cfg.getClientId().trim());
      form.put("client_secret", secrets.clientSecret());
    }
    String body =
        form.entrySet().stream()
            .map(e -> urlEncode(e.getKey()) + "=" + urlEncode(e.getValue()))
            .collect(Collectors.joining("&"));

    HttpRequest.Builder requestBuilder =
        HttpRequest.newBuilder(URI.create(meta.tokenEndpoint()))
            .timeout(REQUEST_TIMEOUT)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("Accept", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
    if (authorization != null) {
      requestBuilder.header("Authorization", authorization);
    }
    HttpResponse<InputStream> response =
        send(requestBuilder.build(), ErrorCode.TOKEN_EXCHANGE_FAILED);
    try (InputStream in = response.body()) {
      if (response.statusCode() / 100 != 2) {
        throw new PSSsoLoginException(
            ErrorCode.INVALID_CODE,
            "Token endpoint rejected the authorization code (HTTP "
                + response.statusCode()
                + ")");
      }
      byte[] bytes = readLimited(in, ErrorCode.TOKEN_EXCHANGE_FAILED);
      JsonNode doc = parseJson(bytes, ErrorCode.TOKEN_EXCHANGE_FAILED);
      String idToken = textOrNull(doc, "id_token");
      if (idToken == null) {
        throw new PSSsoLoginException(
            ErrorCode.INVALID_TOKEN, "Token response did not include an ID token");
      }
      // The access token is only ever presented to the validated UserInfo endpoint (#9274);
      // it is never logged, audited, or returned beyond this service.
      return new TokenExchangeResult(idToken, textOrNull(doc, "access_token"));
    } catch (IOException e) {
      throw new PSSsoLoginException(
          ErrorCode.TOKEN_EXCHANGE_FAILED, "Token response could not be read", e);
    }
  }

  /**
   * Builds the RFC 7523 {@code private_key_jwt} client assertion (#9361) from the provider's SP
   * signing keypair. Any defect — missing or undecryptable key, malformed key material, or a key
   * that does not match the configured certificate — fails closed as {@link
   * ErrorCode#CONFIG_ERROR} before the token request is sent; key material never appears in the
   * exception.
   */
  private String createClientAssertion(
      SsoIdpConfig cfg, SsoIdpConfigAdaptor.SsoSecrets secrets, String tokenEndpoint)
      throws PSSsoLoginException {
    if (secrets == null || StringUtils.isBlank(secrets.signingPrivateKey())) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR,
          "private_key_jwt requires a configured SP signing certificate and private key");
    }
    try {
      return SsoOidcClientAssertionSigner.createClientAssertion(
          cfg.getClientId(),
          tokenEndpoint,
          cfg.getSigningCertificate(),
          secrets.signingPrivateKey(),
          java.time.Instant.now());
    } catch (IllegalArgumentException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR,
          "private_key_jwt SP signing keypair is unavailable or unusable",
          e);
    }
  }

  /**
   * UserInfo fallback enrichment (#9274): some IdPs omit the email, username, or group claims
   * from the ID token and serve them only from the UserInfo endpoint. When an endpoint is
   * configured/discovered and the verified ID token lacks a claim sign-in needs, fetch UserInfo
   * with the access token, require its {@code sub} to match the ID token exactly, and fill only
   * the missing claims. ID-token values always win and {@link #USERINFO_NEVER_MERGED_CLAIMS} are
   * never copied, so a UserInfo response can never widen or rebind the verified identity. Email
   * and {@code email_verified} merge as a bound pair: a verification flag is imported only for
   * the address it verifies, and an address supplied by UserInfo never inherits a verified flag
   * the ID token asserted without that address. Every
   * failure except a subject mismatch degrades to the ID-token claims alone (with a sanitized
   * warning); a mismatch rejects sign-in closed, because merging another subject's claims would
   * be claim confusion.
   */
  private JWTClaimsSet enrichClaimsFromUserInfo(
      SsoIdpConfig cfg, OidcMetadata meta, JWTClaimsSet claims, String accessToken)
      throws PSSsoLoginException {
    String endpoint = meta.userInfoEndpoint();
    if (StringUtils.isBlank(endpoint) || !needsUserInfoClaims(cfg, claims.getClaims())) {
      return claims;
    }
    String providerId = StringUtils.trimToNull(cfg.getId());
    if (StringUtils.isBlank(accessToken)) {
      log.warn(
          "SSO OIDC UserInfo fallback skipped for provider {}:"
              + " token response carried no access token; continuing with ID token claims only",
          providerId);
      return claims;
    }
    if (!isSafeUserInfoEndpoint(endpoint, meta.issuer())) {
      log.warn(
          "SSO OIDC UserInfo fallback skipped for provider {} at {}:"
              + " endpoint is not an allowed issuer-origin URL; continuing with ID token claims"
              + " only",
          providerId,
          SsoLiveIdpProbe.hostLabel(endpoint));
      return claims;
    }
    JsonNode userInfo = fetchUserInfoClaims(cfg, endpoint, accessToken);
    if (userInfo == null) {
      return claims;
    }
    String idTokenSubject = claimAsString(claims, "sub");
    String userInfoSubject = textOrNull(userInfo, "sub");
    if (StringUtils.isBlank(userInfoSubject) || StringUtils.isBlank(idTokenSubject)) {
      log.warn(
          "SSO OIDC UserInfo fallback for provider {} returned no verifiable subject;"
              + " continuing with ID token claims only",
          providerId);
      return claims;
    }
    if (!constantTimeEquals(userInfoSubject, idTokenSubject)) {
      log.warn(
          "SSO OIDC UserInfo subject mismatch for provider {}; rejecting sign-in", providerId);
      throw new PSSsoLoginException(
          ErrorCode.INVALID_TOKEN, "UserInfo subject does not match ID token subject");
    }
    return mergeUserInfoClaims(cfg, claims, userInfo);
  }

  /**
   * Email/email_verified binding snapshot for one UserInfo merge (#9167): the email claim names
   * in scope, the usable retained ID-token addresses, the UserInfo addresses, and both sides'
   * {@code email_verified} truth values.
   */
  private record UserInfoEmailBinding(
      Set<String> emailClaimNames,
      Map<String, String> retainedEmails,
      Map<String, String> userInfoEmails,
      boolean retainedEmailVerifiedTrue,
      boolean userInfoEmailVerifiedTrue) {}

  /**
   * Collect the email binding for {@link #mergeUserInfoClaims} (#9167): the configured email
   * claim plus the standard {@code email} claim (which a {@code usernameClaim=email}
   * configuration resolves through), retained ID-token addresses with usable values, and the
   * UserInfo addresses for the same names.
   */
  private static UserInfoEmailBinding collectUserInfoEmailBinding(
      SsoIdpConfig cfg, JWTClaimsSet claims, JsonNode userInfo) {
    Set<String> emailClaimNames = new LinkedHashSet<>();
    emailClaimNames.add(SsoOidcClaimResolution.effectiveEmailClaim(cfg.getEmailClaim()));
    emailClaimNames.add(SsoIdpConfig.DEFAULT_EMAIL_CLAIM);
    Map<String, String> retainedEmails = new LinkedHashMap<>();
    Map<String, String> userInfoEmails = new LinkedHashMap<>();
    for (String emailClaimName : emailClaimNames) {
      if (hasUsableClaimValue(claims.getClaims(), emailClaimName)) {
        retainedEmails.put(
            emailClaimName,
            SsoOidcClaimResolution.claimAsString(claims.getClaims(), emailClaimName));
      }
      userInfoEmails.put(emailClaimName, textOrNull(userInfo, emailClaimName));
    }
    boolean retainedEmailVerifiedTrue =
        Boolean.TRUE.equals(claims.getClaims().get("email_verified"));
    JsonNode userInfoEmailVerifiedNode = userInfo.get("email_verified");
    boolean userInfoEmailVerifiedTrue =
        userInfoEmailVerifiedNode != null
            && userInfoEmailVerifiedNode.isBoolean()
            && userInfoEmailVerifiedNode.booleanValue();
    return new UserInfoEmailBinding(
        emailClaimNames,
        retainedEmails,
        userInfoEmails,
        retainedEmailVerifiedTrue,
        userInfoEmailVerifiedTrue);
  }

  /**
   * Whether {@link #mergeUserInfoClaims} must skip one UserInfo field (#9167), evaluated in the
   * former inline order: reserved claims first; then the {@code email_verified} bound-pair rule;
   * then the unbound-verified email fill guard; then already-present ID-token values. Email and
   * email_verified merge as a bound pair (#9274, Codex P1 rounds 1-3): a verification flag
   * imported from UserInfo may fill a missing {@code email_verified} only for the address it
   * verifies; symmetrically, an address filled from UserInfo must never inherit a verified flag
   * the ID token asserted without that address.
   */
  private static boolean shouldSkipUserInfoField(
      String name, JWTClaimsSet claims, UserInfoEmailBinding binding) {
    if (USERINFO_NEVER_MERGED_CLAIMS.contains(name)) {
      return true;
    }
    if ("email_verified".equals(name) && !emailVerifiedMayMerge(binding)) {
      return true;
    }
    if (binding.emailClaimNames().contains(name)
        && !binding.retainedEmails().containsKey(name)
        && binding.retainedEmailVerifiedTrue()
        && !binding.userInfoEmailVerifiedTrue()) {
      // Filling this address would pair it with the ID token's unbound verified=true.
      return true;
    }
    return hasUsableClaimValue(claims.getClaims(), name);
  }

  /** Bound-pair rule for importing {@code email_verified} from UserInfo (#9274). */
  private static boolean emailVerifiedMayMerge(UserInfoEmailBinding binding) {
    if (!binding.retainedEmails().isEmpty()) {
      return binding.retainedEmails().entrySet().stream()
          .allMatch(
              retained ->
                  retained.getValue() != null
                      && binding.userInfoEmails().get(retained.getKey()) != null
                      && retained
                          .getValue()
                          .trim()
                          .equalsIgnoreCase(binding.userInfoEmails().get(retained.getKey()).trim()));
    }
    // A verification flag without its address is unbound; never import it alone.
    return binding.userInfoEmails().values().stream().anyMatch(value -> value != null);
  }

  /**
   * Merges subject-verified UserInfo claims into the ID-token claims (#9274): only claims the ID
   * token lacks are filled; reserved claims are never copied. Email and {@code email_verified}
   * merge as a bound pair (see {@link #enrichClaimsFromUserInfo}).
   */
  private static JWTClaimsSet mergeUserInfoClaims(
      SsoIdpConfig cfg, JWTClaimsSet claims, JsonNode userInfo) {
    // Email and email_verified must merge as a bound pair (#9274, Codex P1 rounds 1-3): a
    // verification flag imported from UserInfo may fill a missing email_verified only for the
    // address it verifies; symmetrically, an address filled from UserInfo must never inherit a
    // verified flag the ID token asserted without that address. The binding covers every email
    // claim username resolution can consume — the configured email claim and the standard
    // {@code email} claim (which a {@code usernameClaim=email} configuration resolves through) —
    // not only the configured email-storage claim.
    UserInfoEmailBinding binding = collectUserInfoEmailBinding(cfg, claims, userInfo);
    JWTClaimsSet.Builder enriched = new JWTClaimsSet.Builder(claims);
    List<String> filledClaims = new ArrayList<>();
    for (Map.Entry<String, JsonNode> field : userInfo.properties()) {
      String name = field.getKey();
      if (shouldSkipUserInfoField(name, claims, binding)) {
        continue;
      }
      Object value = userInfoClaimValue(field.getValue());
      if (value == null) {
        continue;
      }
      enriched.claim(name, value);
      filledClaims.add(name);
    }
    if (!filledClaims.isEmpty()) {
      // Claim names only: values (emails, group names) and the access token never reach logs.
      log.debug(
          "SSO OIDC UserInfo fallback for provider {} filled missing claims {}",
          StringUtils.trimToNull(cfg.getId()),
          filledClaims);
    }
    return enriched.build();
  }

  /**
   * Fetches the UserInfo document, or {@code null} when the fallback must degrade to the ID-token
   * claims alone. Every diagnostic carries the provider id and HTTP status only — never the
   * access token, the response body, or claim values.
   */
  private JsonNode fetchUserInfoClaims(SsoIdpConfig cfg, String endpoint, String accessToken) {
    String providerId = StringUtils.trimToNull(cfg.getId());
    HttpRequest request;
    try {
      request =
          HttpRequest.newBuilder(URI.create(endpoint))
              .timeout(REQUEST_TIMEOUT)
              .header("Accept", "application/json")
              .header("Authorization", "Bearer " + accessToken)
              .GET()
              .build();
    } catch (IllegalArgumentException e) {
      // Header-invalid access token (or URI): degrade like a network failure (Codex P2, #9274)
      // instead of aborting an otherwise valid ID-token sign-in.
      log.warn(
          "SSO OIDC UserInfo fallback unavailable for provider {} at {}:"
              + " request could not be constructed; continuing with ID token claims only",
          providerId,
          SsoLiveIdpProbe.hostLabel(endpoint));
      return null;
    }
    HttpResponse<InputStream> response;
    try {
      response = send(request, ErrorCode.TOKEN_EXCHANGE_FAILED);
    } catch (PSSsoLoginException e) {
      log.warn(
          "SSO OIDC UserInfo fallback unavailable for provider {} at {}: request failed ({})",
          providerId,
          SsoLiveIdpProbe.hostLabel(endpoint),
          e.getErrorCode());
      return null;
    }
    try (InputStream in = response.body()) {
      if (response.statusCode() / 100 != 2) {
        log.warn(
            "SSO OIDC UserInfo fallback unavailable for provider {} at {}: HTTP {};"
                + " continuing with ID token claims only",
            providerId,
            SsoLiveIdpProbe.hostLabel(endpoint),
            response.statusCode());
        return null;
      }
      byte[] bytes = readLimited(in, ErrorCode.TOKEN_EXCHANGE_FAILED);
      return parseJson(bytes, ErrorCode.TOKEN_EXCHANGE_FAILED);
    } catch (PSSsoLoginException e) {
      // Read deadline, size cap, or malformed JSON: degrade, never fail the sign-in on these.
      log.warn(
          "SSO OIDC UserInfo fallback unavailable for provider {} at {}: response unusable ({})",
          providerId,
          SsoLiveIdpProbe.hostLabel(endpoint),
          e.getErrorCode());
      return null;
    } catch (IOException e) {
      log.warn(
          "SSO OIDC UserInfo fallback unavailable for provider {} at {}: response read failed;"
              + " continuing with ID token claims only",
          providerId,
          SsoLiveIdpProbe.hostLabel(endpoint));
      return null;
    }
  }

  /**
   * Whether the verified ID token lacks a claim sign-in resolves from (#9274): the effective
   * username claim (the configured override, or {@code preferred_username}), the effective email
   * claim (override or {@code email}), the effective groups claim, or any claim a role mapping
   * reads. An email that is present but unverified does not by itself trigger the fallback — the
   * verified-email safeguard stays ID-token-driven unless the email itself is absent.
   */
  private static boolean needsUserInfoClaims(SsoIdpConfig cfg, Map<String, ?> claims) {
    if (claims == null) {
      return true;
    }
    String usernameClaim =
        SsoOidcClaimResolution.effectiveUsernameClaim(cfg == null ? null : cfg.getUsernameClaim());
    // A missing configured username claim triggers the fallback even when a fallback name
    // (preferred_username, a verified email, sub) is present: the configured claim outranks
    // those fallbacks at resolution, so only UserInfo can supply the intended account name
    // (Codex P2, #9274 round 3).
    boolean usernameMissing =
        !SsoOidcClaimResolution.isUsableUserName(
            SsoOidcClaimResolution.claimAsString(claims, usernameClaim));
    if (usernameMissing) {
      return true;
    }
    String emailClaim =
        SsoOidcClaimResolution.effectiveEmailClaim(cfg == null ? null : cfg.getEmailClaim());
    if (StringUtils.isBlank(SsoOidcClaimResolution.claimAsString(claims, emailClaim))) {
      return true;
    }
    String groupsClaim =
        SsoOidcClaimResolution.effectiveGroupsClaim(cfg == null ? null : cfg.getGroupsClaim());
    if (SsoOidcClaimResolution.claimValues(claims, groupsClaim).isEmpty()) {
      return true;
    }
    if (cfg != null && cfg.getClaimRoleMappings() != null) {
      for (ClaimRoleMapping mapping : cfg.getClaimRoleMappings()) {
        if (mapping == null) {
          continue;
        }
        String sourceClaim = StringUtils.trimToNull(mapping.getSourceClaim());
        if (sourceClaim != null
            && SsoOidcClaimResolution.claimValues(claims, sourceClaim).isEmpty()) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Immediate pre-fetch SSRF validation for the UserInfo endpoint (#9274): the same allowlist as
   * the handshake endpoints (safe service URL plus issuer scheme/host/port, no fragment).
   * Checked at fetch time — not during metadata resolution — so an unsafe configured value only
   * disables the optional fallback instead of breaking otherwise-working sign-ins.
   */
  private static boolean isSafeUserInfoEndpoint(String endpoint, String issuer) {
    if (endpoint == null || endpoint.length() > MAX_FIELD_LENGTH) {
      return false;
    }
    try {
      URI uri = new URI(endpoint.trim());
      return uri.getRawFragment() == null
          && SsoIdpConfigAdaptor.isSafeServiceUrl(endpoint)
          && sameOrigin(endpoint, issuer);
    } catch (URISyntaxException e) {
      return false;
    }
  }

  /**
   * Whether an ID-token claim already carries a usable value (#9274 merge gate). Present
   * booleans (including {@code false}, so an ID token's {@code email_verified=false} is never
   * overwritten) and numbers count as present; blank strings and empty collections do not.
   */
  private static boolean hasUsableClaimValue(Map<String, ?> claims, String name) {
    Object raw = claims == null ? null : claims.get(name);
    if (raw == null) {
      return false;
    }
    if (raw instanceof String text) {
      return StringUtils.isNotBlank(text);
    }
    if (raw instanceof Collection<?> collection) {
      return collection.stream()
          .anyMatch(
              item -> item != null && !(item instanceof String text && StringUtils.isBlank(text)));
    }
    if (raw instanceof Map<?, ?> map) {
      return !map.isEmpty();
    }
    return true;
  }

  /**
   * Converts one UserInfo JSON value to the plain types claim resolution understands (strings,
   * booleans, numbers, arrays thereof). Nested objects and blank strings yield {@code null} and
   * are never merged.
   */
  private static Object userInfoClaimValue(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (node.isString()) {
      String value = node.stringValue();
      return StringUtils.isBlank(value) ? null : value;
    }
    if (node.isBoolean()) {
      return node.booleanValue();
    }
    if (node.isNumber()) {
      return node.isIntegralNumber() ? node.longValue() : node.doubleValue();
    }
    if (node.isArray()) {
      List<Object> values = new ArrayList<>();
      for (int i = 0; i < node.size(); i++) {
        Object item = userInfoClaimValue(node.get(i));
        if (item != null) {
          values.add(item);
        }
      }
      return values.isEmpty() ? null : values;
    }
    return null;
  }

  private JsonNode fetchJson(String url, ErrorCode failureCode) throws PSSsoLoginException {
    HttpRequest request =
        HttpRequest.newBuilder(URI.create(url))
            .timeout(REQUEST_TIMEOUT)
            .header("Accept", "application/json")
            .GET()
            .build();
    HttpResponse<InputStream> response = send(request, failureCode);
    try (InputStream in = response.body()) {
      if (response.statusCode() / 100 != 2) {
        throw new PSSsoLoginException(
            failureCode, "Identity provider returned HTTP " + response.statusCode());
      }
      byte[] bytes = readLimited(in, failureCode);
      return parseJson(bytes, failureCode);
    } catch (IOException e) {
      throw new PSSsoLoginException(failureCode, "Identity provider response read failed", e);
    }
  }

  private HttpResponse<InputStream> send(HttpRequest request, ErrorCode failureCode)
      throws PSSsoLoginException {
    try {
      return httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new PSSsoLoginException(failureCode, "Identity provider request interrupted", e);
    } catch (IOException e) {
      throw new PSSsoLoginException(failureCode, "Identity provider request failed", e);
    }
  }

  /**
   * Reads an IdP response body with both a size cap ({@link #MAX_RESPONSE_BYTES}) and a read
   * deadline. {@code BodyHandlers.ofInputStream()} lets {@code send()} return after the headers,
   * so the request timeout alone does not bound the subsequent reads: an IdP that stalls mid-body
   * would otherwise pin the servlet thread indefinitely. The actual reads run on a daemon worker;
   * on deadline expiry (or interruption) the stream is closed to unblock that worker and the
   * future is cancelled before failing closed.
   */
  private byte[] readLimited(InputStream in, ErrorCode failureCode)
      throws IOException, PSSsoLoginException {
    ThreadFactory threadFactory =
        runnable -> {
          Thread thread = new Thread(runnable, "sso-oidc-body-read");
          thread.setDaemon(true);
          return thread;
        };
    ExecutorService executor = Executors.newSingleThreadExecutor(threadFactory);
    Future<byte[]> future = executor.submit(() -> readUpToLimit(in, failureCode));
    try {
      return future.get(responseReadTimeout.toMillis(), TimeUnit.MILLISECONDS);
    } catch (TimeoutException e) {
      future.cancel(true);
      closeQuietly(in);
      throw new PSSsoLoginException(
          failureCode, "Identity provider response read timed out", e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      future.cancel(true);
      closeQuietly(in);
      throw new PSSsoLoginException(
          failureCode, "Identity provider response read interrupted", e);
    } catch (ExecutionException e) {
      Throwable cause = e.getCause();
      if (cause instanceof PSSsoLoginException sso) {
        throw sso;
      }
      if (cause instanceof IOException io) {
        throw io;
      }
      throw new PSSsoLoginException(
          failureCode, "Identity provider response read failed", cause);
    } finally {
      executor.shutdownNow();
    }
  }

  private static byte[] readUpToLimit(InputStream in, ErrorCode failureCode)
      throws IOException, PSSsoLoginException {
    byte[] buffer = new byte[8192];
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    int total = 0;
    int read;
    while ((read = in.read(buffer)) != -1) {
      total += read;
      if (total > MAX_RESPONSE_BYTES) {
        throw new PSSsoLoginException(
            failureCode, "Identity provider response exceeded size limit");
      }
      out.write(buffer, 0, read);
    }
    return out.toByteArray();
  }

  private static void closeQuietly(InputStream in) {
    try {
      in.close();
    } catch (IOException | RuntimeException e) {
      // Best effort: the timeout/interrupt path already fails the login closed.
      log.debug("SSO OIDC IdP response stream close failed: {}", e.getMessage());
    }
  }

  private static JsonNode parseJson(byte[] bytes, ErrorCode failureCode)
      throws PSSsoLoginException {
    try {
      JsonNode node = JSON.readTree(bytes);
      if (node == null || !node.isObject()) {
        throw new PSSsoLoginException(failureCode, "Identity provider response was not JSON");
      }
      return node;
    } catch (PSSsoLoginException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new PSSsoLoginException(failureCode, "Identity provider response was not JSON", e);
    }
  }

  private static String textOrNull(JsonNode node, String field) {
    if (node == null || !node.has(field) || !node.get(field).isString()) {
      return null;
    }
    String value = node.get(field).stringValue();
    return value == null || value.isBlank() ? null : value;
  }

  private JWTClaimsSet validateIdToken(
      SsoIdpConfig cfg, OidcMetadata meta, String idToken, String expectedNonce)
      throws PSSsoLoginException {
    SignedJWT jwt;
    try {
      jwt = SignedJWT.parse(idToken);
    } catch (ParseException e) {
      throw new PSSsoLoginException(ErrorCode.INVALID_TOKEN, "ID token could not be parsed", e);
    }
    JWSHeader header = jwt.getHeader();
    JWSAlgorithm algorithm = header == null ? null : header.getAlgorithm();
    if (algorithm == null
        || JWSAlgorithm.NONE.equals(algorithm)
        || !(JWSAlgorithm.Family.RSA.contains(algorithm)
            || JWSAlgorithm.Family.EC.contains(algorithm))) {
      throw new PSSsoLoginException(
          ErrorCode.INVALID_SIGNATURE, "ID token signing algorithm is not allowed");
    }
    rememberProviderJwksUri(cfg, meta);
    verifyIdTokenSignature(jwt, algorithm, header, meta.jwksUri());

    JWTClaimsSet claims;
    try {
      claims = jwt.getJWTClaimsSet();
    } catch (ParseException e) {
      throw new PSSsoLoginException(
          ErrorCode.INVALID_TOKEN, "ID token claims could not be parsed", e);
    }
    long now = System.currentTimeMillis();

    String expectedIssuer = stripTrailingSlash(cfg.getIssuer());
    String tokenIssuer = claims.getIssuer();
    if (tokenIssuer == null
        || !constantTimeEquals(stripTrailingSlash(tokenIssuer), expectedIssuer)) {
      throw new PSSsoLoginException(
          ErrorCode.INVALID_ISSUER, "ID token issuer does not match the configured issuer");
    }
    if (!audienceMatches(claims, cfg.getClientId().trim())) {
      throw new PSSsoLoginException(
          ErrorCode.INVALID_AUDIENCE,
          "ID token audience does not match the configured client id");
    }
    Date expiration = claims.getExpirationTime();
    if (expiration == null) {
      throw new PSSsoLoginException(ErrorCode.INVALID_TOKEN, "ID token is missing exp");
    }
    if (expiration.getTime() + CLOCK_SKEW_MILLIS < now) {
      throw new PSSsoLoginException(ErrorCode.EXPIRED_TOKEN, "ID token has expired");
    }
    Date notBefore = claims.getNotBeforeTime();
    if (notBefore != null && notBefore.getTime() - CLOCK_SKEW_MILLIS > now) {
      throw new PSSsoLoginException(ErrorCode.TOKEN_NOT_YET_VALID, "ID token is not yet valid");
    }
    Object nonceClaim = claims.getClaim("nonce");
    if (!(nonceClaim instanceof String tokenNonce)
        || StringUtils.isBlank(tokenNonce)
        || expectedNonce == null
        || !constantTimeEquals(tokenNonce.trim(), expectedNonce)) {
      throw new PSSsoLoginException(
          ErrorCode.INVALID_NONCE, "ID token nonce does not match the pending login");
    }
    enforceAuthenticationPolicy(cfg, claims, now);
    return claims;
  }

  /**
   * Enforces the configured OIDC authentication policy (#9318) after the standard ID-token
   * checks: when {@code requiredAcrValues} is configured the token {@code acr} claim must be
   * present and one of them; when {@code maxAge} is configured the token {@code auth_time} must
   * be present and within {@code maxAge} of now. Either failure rejects the sign-in — no
   * session is created — and is logged without echoing claim values. The {@code auth_time}
   * comparison is done in seconds so out-of-range or absurd claim values fail closed without
   * overflowing. Unconfigured providers keep the exact historical validation behavior.
   */
  private static void enforceAuthenticationPolicy(SsoIdpConfig cfg, JWTClaimsSet claims, long now)
      throws PSSsoLoginException {
    List<String> requiredAcrValues = cfg.effectiveRequiredAcrValues();
    if (!requiredAcrValues.isEmpty()) {
      Object acrClaim = claims.getClaim("acr");
      String tokenAcr = acrClaim instanceof String s ? s.trim() : null;
      if (tokenAcr == null || tokenAcr.isEmpty() || !requiredAcrValues.contains(tokenAcr)) {
        log.warn(
            "SSO OIDC sign-in rejected for provider {}: ID token acr does not satisfy the"
                + " configured required acr values (present={})",
            cfg.getId(),
            tokenAcr != null && !tokenAcr.isEmpty());
        throw new PSSsoLoginException(
            ErrorCode.INVALID_TOKEN,
            "ID token acr does not satisfy the configured required acr values");
      }
    }
    Integer maxAge = cfg.getMaxAge();
    if (maxAge != null) {
      Long authTimeSeconds = authTimeSeconds(claims.getClaim("auth_time"));
      if (authTimeSeconds == null) {
        log.warn(
            "SSO OIDC sign-in rejected for provider {}: ID token has no usable auth_time"
                + " although max_age is configured",
            cfg.getId());
        throw new PSSsoLoginException(
            ErrorCode.INVALID_TOKEN, "ID token is missing auth_time required by max_age");
      }
      // Compare in whole seconds instead of multiplying the untrusted claim by 1000: an absurd
      // value (Long.MAX_VALUE, or one that wraps modulo 2^64 on * 1000L) would otherwise
      // overflow into the acceptance window instead of failing closed (#9387).
      long authTimeUpperSeconds = Math.floorDiv(now + CLOCK_SKEW_MILLIS, 1000L);
      long authTimeLowerSeconds = Math.ceilDiv(now - CLOCK_SKEW_MILLIS, 1000L) - maxAge;
      if (authTimeSeconds > authTimeUpperSeconds || authTimeSeconds < authTimeLowerSeconds) {
        log.warn(
            "SSO OIDC sign-in rejected for provider {}: ID token auth_time exceeds the"
                + " configured max_age",
            cfg.getId());
        throw new PSSsoLoginException(
            ErrorCode.INVALID_TOKEN, "ID token auth_time exceeds the configured max_age");
      }
    }
  }

  /** Parses an {@code auth_time} claim (NumericDate seconds, numeric or string form) or null. */
  private static Long authTimeSeconds(Object authTimeClaim) {
    if (authTimeClaim instanceof Number number) {
      return number.longValue();
    }
    if (authTimeClaim instanceof String text && !text.isBlank()) {
      try {
        return Long.valueOf(text.trim());
      } catch (NumberFormatException e) {
        return null;
      }
    }
    return null;
  }

  /** Remember the resolved JWKS URI for this provider so Admin diagnostics stay cache-only. */
  private void rememberProviderJwksUri(SsoIdpConfig cfg, OidcMetadata meta) {
    String providerKey = StringUtils.trimToNull(cfg.getId());
    if (providerKey != null) {
      jwksCache.rememberProviderJwksUri(providerKey, meta.jwksUri());
    }
  }

  /**
   * Verify the ID token signature against the cached JWKS, retrying once after a throttled forced
   * refresh when the cached keys cannot verify it (signing-key rotation, #9192). Records the
   * outcome in the JWKS diagnostics and fails closed with {@link ErrorCode#INVALID_SIGNATURE}.
   */
  private void verifyIdTokenSignature(
      SignedJWT jwt, JWSAlgorithm algorithm, JWSHeader header, String jwksUri)
      throws PSSsoLoginException {
    JWKSet jwks = jwksCache.getJwks(jwksUri);
    String keyId = header.getKeyID();
    boolean verified = verifySignature(jwt, algorithm, jwks, keyId);
    if (!verified) {
      JWKSet refreshed = jwksCache.refreshForRotation(jwksUri);
      if (refreshed != null && refreshed != jwks) {
        verified = verifySignature(jwt, algorithm, refreshed, keyId);
      }
    }
    if (!verified) {
      jwksCache.recordSignatureFailure(jwksUri, "ID token signature could not be verified");
      throw new PSSsoLoginException(
          ErrorCode.INVALID_SIGNATURE, "ID token signature could not be verified");
    }
    jwksCache.recordSignatureSuccess(jwksUri);
  }

  private static boolean verifySignature(
      SignedJWT jwt, JWSAlgorithm algorithm, JWKSet jwks, String keyId) {
    List<JWK> keys = jwks == null ? null : jwks.getKeys();
    if (keys == null || keys.isEmpty()) {
      return false;
    }
    for (JWK key : keys) {
      if (key == null) {
        continue;
      }
      if (keyId != null && !keyId.equals(key.getKeyID())) {
        continue;
      }
      JWSVerifier verifier = verifierFor(key, algorithm);
      if (verifier == null) {
        continue;
      }
      try {
        if (jwt.verify(verifier)) {
          return true;
        }
      } catch (JOSEException | RuntimeException e) {
        // Try the next candidate key.
      }
    }
    return false;
  }

  /** Verifier for one JWK/algorithm pair, or {@code null} when the key type cannot serve it. */
  private static JWSVerifier verifierFor(JWK key, JWSAlgorithm algorithm) {
    try {
      if (JWSAlgorithm.Family.RSA.contains(algorithm) && key instanceof RSAKey rsaKey) {
        return new RSASSAVerifier(rsaKey.toRSAPublicKey());
      }
      if (JWSAlgorithm.Family.EC.contains(algorithm) && key instanceof ECKey ecKey) {
        return new ECDSAVerifier(ecKey.toECPublicKey());
      }
    } catch (JOSEException | RuntimeException e) {
      // Unusable key material: not a verification failure, just skip this key.
    }
    return null;
  }

  private static boolean audienceMatches(JWTClaimsSet claims, String clientId) {
    List<String> audience = claims.getAudience();
    if (audience == null || audience.isEmpty() || StringUtils.isBlank(clientId)) {
      return false;
    }
    boolean contains = audience.stream().anyMatch(a -> clientId.equals(a));
    if (!contains) {
      return false;
    }
    if (audience.size() > 1) {
      Object azp = claims.getClaim("azp");
      return azp instanceof String authorizedParty && clientId.equals(authorizedParty);
    }
    return true;
  }

  private static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }

  /** Role sets loaded from the CMS directory for one identity mapping (#9167). */
  private record RoleSets(List<String> allRoles, List<String> existingRoles) {}

  /** Load all + existing roles, wrapping directory failures as CONFIG_ERROR (#9167). */
  private RoleSets loadRoleSets(String userName) throws PSSsoLoginException {
    try {
      return new RoleSets(nullSafe(directory.allRoles()), nullSafe(directory.rolesForUser(userName)));
    } catch (RuntimeException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "CMS role directory lookup failed", e);
    }
  }

  /**
   * Sync roles for an existing CMS account (#9167): ADDITIVE (default) only adds mapped roles;
   * AUTHORITATIVE also revokes roles this provider maps that the IdP no longer asserts,
   * preserving local Admin and non-mapped local roles (see SsoRoleSync, #9316). The
   * authoritative-empty guardrail denies sign-in instead of persisting a roleless account.
   * Persisted only when the final set differs, then audited.
   */
  private List<String> syncExistingUserRoles(
      SsoIdpConfig cfg,
      String userName,
      List<String> allRoles,
      List<String> existingRoles,
      List<String> mappedRoles)
      throws PSSsoLoginException {
    List<String> finalRoles =
        SsoRoleSync.syncRoles(
            SsoRoleSync.effectiveMode(cfg),
            existingRoles,
            mappedRoles,
            SsoRoleSync.mappableRoleKeys(cfg.getClaimRoleMappings(), allRoles));
    if (SsoRoleSync.isAuthoritative(cfg) && finalRoles.isEmpty()) {
      // Guardrail: never persist an empty role set or strip the account roleless on an
      // IdP-side removal of every mapped group; deny sign-in instead (existing roles in
      // the CMS directory are left untouched).
      log.warn(
          "OIDC authoritative role sync for {} would leave the account roleless; denying sign-in",
          userName);
      throw new PSSsoLoginException(
          ErrorCode.NO_ROLES,
          "Authoritative SSO role sync would leave this account without any CMS role");
    }
    if (!sameRoleSet(existingRoles, finalRoles)) {
      try {
        directory.setUserRoles(userName, finalRoles);
      } catch (RuntimeException e) {
        throw new PSSsoLoginException(
            ErrorCode.CONFIG_ERROR, "Failed to update CMS roles for SSO user", e);
      }
      auditRoleSync(cfg, userName, existingRoles, finalRoles, "oidc");
    }
    return finalRoles;
  }

  /**
   * JIT-provision a new CMS account with the mapped roles (#9167): denied when JIT is disabled
   * or no role is mapped; email/display-name stores are best-effort (logged and skipped) while
   * the role write is required. Audited after provisioning.
   */
  private void provisionNewUser(
      SsoIdpConfig cfg, String userName, JWTClaimsSet claims, List<String> mappedRoles)
      throws PSSsoLoginException {
    if (!Boolean.TRUE.equals(cfg.getJitProvisioningEnabled())) {
      throw new PSSsoLoginException(
          ErrorCode.PROVISIONING_DENIED,
          "No CMS account exists and JIT provisioning is disabled");
    }
    if (mappedRoles.isEmpty()) {
      throw new PSSsoLoginException(
          ErrorCode.NO_ROLES, "No CMS role is mapped for this identity");
    }
    try {
      directory.setUserRoles(userName, mappedRoles);
      // JIT email (#9241): the effective email claim (override or email), stored only when
      // email_verified is boolean true and the address is well-formed — same fail-closed rule
      // as the verified-email user-name fallback, shared with the dry-run preview.
      String email = SsoOidcClaimResolution.resolveEmail(claims.getClaims(), cfg.getEmailClaim());
      if (email != null) {
        try {
          directory.setUserEmail(userName, email);
        } catch (RuntimeException e) {
          log.debug("SSO JIT email store skipped for {}: {}", userName, e.getMessage());
        }
      }
      // #9316 parity with SAML JIT: populate displayName from the OIDC `name` claim.
      String displayName = usableDisplayName(claimAsString(claims, "name"));
      if (displayName != null) {
        try {
          directory.setUserDisplayName(userName, displayName);
        } catch (RuntimeException e) {
          log.debug("SSO JIT display name store skipped for {}: {}", userName, e.getMessage());
        }
      }
    } catch (RuntimeException e) {
      throw new PSSsoLoginException(
          ErrorCode.CONFIG_ERROR, "Failed to provision CMS roles for SSO user", e);
    }
    auditJitProvisioned(cfg, userName, mappedRoles, "oidc");
  }

  private PSSsoLoginResult mapClaims(
      SsoIdpConfig cfg, JWTClaimsSet claims, String idToken, String linkingUserName)
      throws PSSsoLoginException {
    String subject = boundedSubject(claims);
    String linkedUserName = resolveLinkedUserName(cfg, subject);
    String linkingUser = StringUtils.trimToNull(linkingUserName);
    String userName = effectiveUserName(cfg, claims, linkedUserName, linkingUser);
    boolean emailVerified = isEmailVerified(claims);
    RoleSets roleSets = loadRoleSets(userName);
    List<String> mappedRoles =
        canonicalRoles(cfg.getClaimRoleMappings(), claims, roleSets.allRoles());
    List<String> finalRoles;
    if (!roleSets.existingRoles().isEmpty()) {
      finalRoles =
          syncExistingUserRoles(
              cfg, userName, roleSets.allRoles(), roleSets.existingRoles(), mappedRoles);
    } else {
      provisionNewUser(cfg, userName, claims, mappedRoles);
      finalRoles = mappedRoles;
    }
    if (finalRoles.isEmpty()) {
      throw new PSSsoLoginException(ErrorCode.NO_ROLES, "No CMS role is assigned for this user");
    }
    // Auto-link only on verified ownership (#8981, #9417): the IdP authenticated this subject
    // and asserted a verified email, or this completion is the explicit profile-linking
    // handshake for the already-authenticated linking user (whose session proved ownership
    // before the handshake started). Unverified-email claim-mapped sign-ins never create a link.
    if (linkedUserName == null && (emailVerified || linkingUser != null)) {
      maybeAutoLink(cfg, subject, userName);
    }
    // OIDC sid (#9192): identifies the IdP session for back-channel logout matching; optional.
    String sessionId = StringUtils.trimToNull(claimAsString(claims, "sid"));
    return new PSSsoLoginResult(userName, finalRoles, subject, idToken, sessionId);
  }

  /**
   * Structured audit for claim-driven role sync (#9238): role names only, never claims or
   * tokens. Failures are swallowed so audit problems never fail a completed sign-in.
   */
  private static void auditRoleSync(
      SsoIdpConfig cfg, String userName, List<String> before, List<String> after, String source) {
    try {
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.ROLE_SYNCED,
          userName,
          userName,
          "provider="
              + StringUtils.defaultString(cfg == null ? null : cfg.getId()).trim()
              + " source="
              + source
              + " added="
              + minus(after, before)
              + " removed="
              + minus(before, after));
    } catch (RuntimeException e) {
      log.debug("SSO role-sync audit emission skipped for {}: {}", userName, e.getMessage());
    }
  }

  /** Structured audit for JIT provisioning (#9238); never fails the sign-in. */
  private static void auditJitProvisioned(
      SsoIdpConfig cfg, String userName, List<String> roles, String source) {
    try {
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.JIT_PROVISIONED,
          userName,
          userName,
          "provider="
              + StringUtils.defaultString(cfg == null ? null : cfg.getId()).trim()
              + " source="
              + source
              + " roles="
              + roles);
    } catch (RuntimeException e) {
      log.debug("SSO JIT audit emission skipped for {}: {}", userName, e.getMessage());
    }
  }

  private static List<String> minus(List<String> left, List<String> right) {
    List<String> out = new ArrayList<>();
    if (left != null) {
      for (String value : left) {
        if (right == null || !right.contains(value)) {
          out.add(value);
        }
      }
    }
    return out;
  }

  /**
   * Bounded preserved {@code sub} (#9417): OIDC subjects are opaque pairwise identifiers and
   * commonly contain characters outside the CMS user-name pattern (or exceed its length), so
   * the raw subject is bounded here and carried through account-link/linking resolution in
   * {@link #mapClaims}, which validates only the effective CMS user name. Only a blank,
   * overlong (beyond the shared account-link subject bound), or control-character-bearing
   * subject is unusable at this stage.
   */
  private static String boundedSubject(JWTClaimsSet claims) {
    String sub = StringUtils.trimToNull(claimAsString(claims, "sub"));
    return sub == null
            || sub.length() > MAX_SUBJECT_LENGTH
            || sub.chars().anyMatch(c -> c < 0x20 || c == 0x7F)
        ? null
        : sub;
  }

  /**
   * Effective CMS user name for a validated subject (#8981, #9417): an explicit account link
   * wins (a previously linked opaque {@code sub} resolves to its CMS user even when today's
   * claims carry a different preferred name), then the profile-linking user from the pending
   * state (the already-authenticated CMS user, so the validated subject can be linked to it),
   * then the claim chain. Only the effective name must match the USER_NAME pattern; when no
   * link, linking user, or usable claim supplies one — an unlinked opaque sub with no other
   * usable claim — sign-in is rejected cleanly here, before any JIT provisioning could create
   * an account named by an opaque identifier.
   */
  private String effectiveUserName(
      SsoIdpConfig cfg, JWTClaimsSet claims, String linkedUserName, String linkingUser)
      throws PSSsoLoginException {
    String userName =
        linkedUserName != null
            ? linkedUserName
            : linkingUser != null ? linkingUser : resolveUserName(cfg, claims);
    if (userName == null || !isUsableUserName(userName)) {
      throw new PSSsoLoginException(
          ErrorCode.PROVISIONING_DENIED, "OIDC claims did not contain a usable CMS user name");
    }
    return userName;
  }

  private String resolveLinkedUserName(SsoIdpConfig cfg, String subject) {
    if (accountLinkService == null || subject == null) {
      return null;
    }
    try {
      return accountLinkService.resolveLinkedUserName(cfg.getId().trim(), subject).orElse(null);
    } catch (RuntimeException e) {
      log.warn("SSO account-link lookup failed, falling back to claim mapping: {}", e.getMessage());
      return null;
    }
  }

  private void maybeAutoLink(SsoIdpConfig cfg, String subject, String userName)
      throws PSSsoLoginException {
    if (accountLinkService == null || subject == null) {
      return;
    }
    try {
      accountLinkService.link(cfg.getId().trim(), "OIDC", subject, userName);
    } catch (IllegalStateException e) {
      if (StringUtils.defaultString(e.getMessage()).contains("different CMS account")) {
        throw new PSSsoLoginException(
            ErrorCode.PROVISIONING_DENIED,
            "Identity is already linked to a different CMS account",
            e);
      }
      log.warn("SSO auto-link skipped: {}", e.getMessage());
    } catch (RuntimeException e) {
      log.warn("SSO auto-link skipped: {}", e.getMessage());
    }
  }

  /**
   * Resolve the CMS user name with the provider's claim overrides (#9241). Delegates to {@link
   * SsoOidcClaimResolution} — the same code the dry-run preview uses — so blank overrides keep
   * the exact historical chain ({@code preferred_username}, then a verified {@code email},
   * failing closed to {@code sub} when {@code email_verified} is not boolean {@code true}).
   */
  private static String resolveUserName(SsoIdpConfig cfg, JWTClaimsSet claims) {
    return SsoOidcClaimResolution.resolveUserName(
            claims.getClaims(),
            cfg == null ? null : cfg.getUsernameClaim(),
            cfg == null ? null : cfg.getEmailClaim())
        .userName();
  }

  private static boolean isUsableUserName(String value) {
    if (value == null) {
      return false;
    }
    String candidate = value.trim();
    return !candidate.isEmpty() && USER_NAME_PATTERN.matcher(candidate).matches();
  }

  /**
   * {@code true} only when {@code email_verified} is the JSON boolean {@code true}. Missing,
   * {@code false}, or string-typed values are treated as unverified (fail-closed).
   */
  private static boolean isEmailVerified(JWTClaimsSet claims) {
    return Boolean.TRUE.equals(claims.getClaim("email_verified"));
  }

  private static String claimAsString(JWTClaimsSet claims, String claimName) {
    Object raw = claims.getClaim(claimName);
    return raw instanceof String value ? value : null;
  }

  /**
   * Usable JIT display name from the OIDC {@code name} claim (#9316): trimmed, non-blank, and
   * bounded like other profile fields. Anything else yields {@code null} (no display name
   * stored), matching the SAML JIT best-effort posture.
   */
  private static String usableDisplayName(String raw) {
    String trimmed = StringUtils.trimToNull(raw);
    return trimmed == null || trimmed.length() > MAX_FIELD_LENGTH ? null : trimmed;
  }

  /**
   * Canonical CMS roles for the mappings that match these claims. Delegates to {@link
   * SsoOidcClaimResolution} (#9241) so sign-in and the dry-run preview evaluate mappings
   * identically (unknown role names are dropped, as before).
   */
  private static List<String> canonicalRoles(
      List<ClaimRoleMapping> mappings, JWTClaimsSet claims, List<String> allRoles) {
    return SsoOidcClaimResolution.matchedRoles(
        SsoOidcClaimResolution.evaluateMappings(mappings, claims.getClaims(), allRoles));
  }

  private static boolean sameRoleSet(List<String> left, List<String> right) {
    Set<String> a = lowerSet(left);
    Set<String> b = lowerSet(right);
    return a.equals(b);
  }

  private static Set<String> lowerSet(List<String> roles) {
    Set<String> out = new LinkedHashSet<>();
    for (String role : roles) {
      if (StringUtils.isNotBlank(role)) {
        out.add(role.trim().toLowerCase(Locale.ROOT));
      }
    }
    return out;
  }

  private static List<String> nullSafe(List<String> values) {
    return values == null ? List.of() : new ArrayList<>(values);
  }

  private static String randomToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return Base64URL.encode(bytes).toString();
  }

  private static String s256Challenge(String codeVerifier) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return Base64URL.encode(digest.digest(codeVerifier.getBytes(StandardCharsets.US_ASCII)))
          .toString();
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 is unavailable", e);
    }
  }

  /**
   * RFC 6749 section 2.3.1 {@code client_secret_basic} authorization header: client id and secret
   * are each {@code application/x-www-form-urlencoded} encoded, joined with a colon, and Base64
   * encoded.
   */
  private static String basicAuthorization(String clientId, String clientSecret) {
    String credentials =
        URLEncoder.encode(StringUtils.defaultString(clientId), StandardCharsets.UTF_8)
            + ":"
            + URLEncoder.encode(StringUtils.defaultString(clientSecret), StandardCharsets.UTF_8);
    return "Basic "
        + Base64.getEncoder().encodeToString(credentials.getBytes(StandardCharsets.UTF_8));
  }

  private static String urlEncode(String value) {
    return URLEncoder.encode(StringUtils.defaultString(value), StandardCharsets.UTF_8)
        .replace("+", "%20");
  }
}
