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
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoBackChannelLogoutUnavailableException;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoOidcLogoutToken;
import com.percussion.services.auth.sso.PSSsoLogoutStart;
import com.percussion.services.auth.sso.PSSsoSamlLogoutIdentity;
import com.percussion.services.auth.sso.PSSsoSamlLogoutResponse;
import com.percussion.services.auth.sso.PSSsoSamlSpEndpoints;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.system.utils.PSSiteManageBean;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.X509Certificate;
import java.text.ParseException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.zip.Deflater;
import java.util.zip.Inflater;
import javax.xml.XMLConstants;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Provider Single Logout redirects (#8981): OIDC {@code end_session_endpoint} with
 * {@code id_token_hint} + {@code post_logout_redirect_uri}, and SAML {@code LogoutRequest} to the
 * configured SingleLogoutService URL using that endpoint's recorded binding (#9219 follow-up):
 * Redirect yields a redirect URL, POST (when POST/Redirect Locations differ) yields an
 * auto-submitting form via {@link #buildLogoutStart}. Every endpoint passes the issuer-origin
 * allowlist shared with the login flows ({@link SsoIdpConfigAdaptor#isSafeServiceUrl} plus
 * same-origin checks); any failure yields {@link Optional#empty()} so local logout always
 * completes.
 *
 * <p>The OIDC back-channel {@code jti} replay guard and the SAML pending-logout correlations live
 * in the shared {@link IPSSsoStateStore} (#9658, database-backed in production) instead of
 * JVM-local maps, so a replayed token is rejected on every node and after a restart and a {@code
 * LogoutResponse} correlates on whichever node receives it. Tests and contexts without the store
 * bean fall back to a per-instance in-memory store.
 */
@PSSiteManageBean("sys_ssoSingleLogoutService")
@Lazy
public class SsoSingleLogoutService implements IPSSsoSingleLogoutService {

  private static final Logger log = LogManager.getLogger(SsoSingleLogoutService.class);

  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);
  private static final int MAX_DISCOVERY_BYTES = 256 * 1024;
  private static final int MAX_URL_LENGTH = 2048;
  private static final int MAX_ID_TOKEN_LENGTH = 16384;
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private static final String NS_SAML_PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol";
  private static final String NS_SAML_ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion";
  private static final String NS_XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";
  private static final String NAMEID_UNSPECIFIED =
      "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified";
  private static final long MAX_REDIRECT_QUERY_LENGTH = 16 * 1024;
  private static final long MAX_REQUEST_BASE64_LENGTH = 2_000_000;
  private static final int MAX_XML_BYTES = 512 * 1024;
  private static final int MAX_BASE64_DECODED_BYTES = 512 * 1024;
  private static final long CLOCK_SKEW_MILLIS = 2L * 60L * 1000L;

  /** OIDC Back-Channel Logout 1.0 token bounds (#9192). */
  private static final int MAX_LOGOUT_TOKEN_LENGTH = 16 * 1024;

  /** Length bound for a {@code sid}/{@code sub} identity value (back-channel claims, front-channel query). */
  private static final int MAX_IDENTITY_CLAIM_LENGTH = 256;
  private static final long MAX_LOGOUT_TOKEN_AGE_MILLIS = 15L * 60L * 1000L;
  /**
   * Replay retention covers the full acceptance window: a token with {@code iat} up to {@link
   * #CLOCK_SKEW_MILLIS} in the future stays fresh until {@code iat + MAX_LOGOUT_TOKEN_AGE_MILLIS},
   * i.e. up to age-plus-skew after first receipt (Codex P2, #9192).
   */
  private static final long LOGOUT_REPLAY_TTL_MILLIS =
      MAX_LOGOUT_TOKEN_AGE_MILLIS + CLOCK_SKEW_MILLIS + 60_000L;
  static final int DEFAULT_MAX_REPLAY_ENTRIES = 100_000;
  private static final String BACKCHANNEL_LOGOUT_EVENT =
      "http://schemas.openid.net/event/backchannel-logout";

  private static final Pattern PROVIDER_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");

  private static final Map<String, String> SAML_REDIRECT_SIG_ALGORITHMS =
      Map.of(
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", "SHA256withRSA",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha384", "SHA384withRSA",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512", "SHA512withRSA",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256", "SHA256withECDSA",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha384", "SHA384withECDSA",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha512", "SHA512withECDSA");

  private static final java.util.Set<String> ALLOWED_XML_SIGNATURE_METHODS =
      java.util.Set.of(
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha384",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha384",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha512");

  private static final java.util.Set<String> ALLOWED_XML_DIGEST_METHODS =
      java.util.Set.of(
          "http://www.w3.org/2001/04/xmlenc#sha256",
          "http://www.w3.org/2001/04/xmldsig-more#sha384",
          "http://www.w3.org/2001/04/xmlenc#sha512");

  private static final java.util.Set<String> ALLOWED_XML_TRANSFORMS =
      java.util.Set.of(
          "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
          "http://www.w3.org/2001/10/xml-exc-c14n#",
          "http://www.w3.org/TR/2001/REC-xml-c14n-20010315");

  private final SsoIdpConfigAdaptor configAdaptor;
  private final HttpClient httpClient;
  private final Clock clock;
  private final int maxReplayEntries;
  private transient SsoOidcJwksCache jwksCache;
  // Shared SSO state store (#9658): the logout-token replay guard and pending SAML logout
  // correlations live here instead of JVM-local maps so they hold across cluster nodes and
  // restarts. The production Spring wiring injects the database-backed store; tests and contexts
  // without the store bean fall back to a per-instance in-memory store.
  private transient IPSSsoStateStore stateStore;

  private static final long PENDING_LOGOUT_TTL_MILLIS = 10L * 60L * 1000L;
  private static final String STATUS_SUCCESS = "urn:oasis:names:tc:SAML:2.0:status:Success";

  @Autowired
  public SsoSingleLogoutService(SsoIdpConfigAdaptor configAdaptor) {
    this(
        configAdaptor,
        defaultHttpClient(),
        Clock.systemUTC(),
        DEFAULT_MAX_REPLAY_ENTRIES,
        new PSInMemorySsoStateStore());
  }

  /** Package-visible constructor for isolated tests (mock discovery server). */
  SsoSingleLogoutService(SsoIdpConfigAdaptor configAdaptor, HttpClient httpClient, Clock clock) {
    this(configAdaptor, httpClient, clock, DEFAULT_MAX_REPLAY_ENTRIES);
  }

  /** Package-visible constructor with an explicit replay-cache capacity (tests). */
  SsoSingleLogoutService(
      SsoIdpConfigAdaptor configAdaptor,
      HttpClient httpClient,
      Clock clock,
      int maxReplayEntries) {
    this(configAdaptor, httpClient, clock, maxReplayEntries, new PSInMemorySsoStateStore());
  }

  /** Package-visible constructor with a shared state store (cross-node tests, #9658). */
  SsoSingleLogoutService(
      SsoIdpConfigAdaptor configAdaptor,
      HttpClient httpClient,
      Clock clock,
      int maxReplayEntries,
      IPSSsoStateStore stateStore) {
    if (configAdaptor == null) {
      throw new IllegalArgumentException("configAdaptor may not be null");
    }
    this.configAdaptor = configAdaptor;
    this.httpClient = httpClient != null ? httpClient : defaultHttpClient();
    this.clock = clock != null ? clock : Clock.systemUTC();
    this.maxReplayEntries = maxReplayEntries > 0 ? maxReplayEntries : DEFAULT_MAX_REPLAY_ENTRIES;
    this.jwksCache = new SsoOidcJwksCache();
    this.stateStore = stateStore != null ? stateStore : new PSInMemorySsoStateStore();
  }

  /**
   * Shared SSO state store (#9658), injected by Spring; {@code null} keeps the current store. The
   * database-backed {@code sys_ssoStateStore} bean is the production default so the logout replay
   * guard and pending-logout correlation are cluster-wide and survive restarts.
   */
  @Autowired(required = false)
  public void setSsoStateStore(IPSSsoStateStore stateStore) {
    if (stateStore != null) {
      this.stateStore = stateStore;
    }
  }

  /** The active shared store, lazily falling back to a per-instance in-memory store. */
  private IPSSsoStateStore stateStore() {
    IPSSsoStateStore store = this.stateStore;
    if (store == null) {
      store = new PSInMemorySsoStateStore();
      this.stateStore = store;
    }
    return store;
  }

  /**
   * Shared JWKS cache (#9192), injected by Spring so back-channel logout validation shares the
   * login service's cached key set and diagnostics.
   */
  @Autowired(required = false)
  public void setJwksCache(SsoOidcJwksCache jwksCache) {
    this.jwksCache = jwksCache != null ? jwksCache : new SsoOidcJwksCache();
  }

  static HttpClient defaultHttpClient() {
    return HttpClient.newBuilder()
        .followRedirects(HttpClient.Redirect.NEVER)
        .connectTimeout(Duration.ofSeconds(5))
        .build();
  }

  @Override
  public Optional<String> buildLogoutRedirect(
      PSSsoSessionIdentity identity, String postLogoutRedirectUri) {
    // Redirect-only contract: a POST-binding SAML SLO endpoint yields empty here rather than a
    // wrong-binding redirect to its Location (#9219 follow-up); callers that can render the
    // POST form use buildLogoutStart.
    return buildLogoutStart(identity, postLogoutRedirectUri)
        .filter(start -> !start.isPostBinding())
        .map(PSSsoLogoutStart::redirectUrl);
  }

  @Override
  public Optional<PSSsoLogoutStart> buildLogoutStart(
      PSSsoSessionIdentity identity, String postLogoutRedirectUri) {
    if (identity == null
        || StringUtils.isBlank(identity.providerId())
        || !isSafePostLogoutUri(postLogoutRedirectUri)) {
      return Optional.empty();
    }
    SsoIdpConfig cfg;
    try {
      cfg = configAdaptor.findConfigForLogin(identity.providerId().trim()).orElse(null);
    } catch (RuntimeException e) {
      log.debug("SSO SLO provider lookup failed: {}", e.getMessage());
      return Optional.empty();
    }
    if (cfg == null || !Boolean.TRUE.equals(cfg.getEnabled())) {
      return Optional.empty();
    }
    String type =
        StringUtils.defaultIfBlank(identity.providerType(), String.valueOf(cfg.getType()));
    try {
      if (SsoProviderType.SAML.name().equalsIgnoreCase(type)) {
        return buildSamlLogoutStart(cfg, identity, postLogoutRedirectUri.trim());
      }
      return buildOidcLogoutRedirect(cfg, identity, postLogoutRedirectUri.trim())
          .map(url -> new PSSsoLogoutStart(url, null));
    } catch (RuntimeException e) {
      log.debug("SSO SLO redirect unavailable for provider {}: {}", cfg.getId(), e.getMessage());
      return Optional.empty();
    }
  }

  // ---------------------------------------------------------------- OIDC

  Optional<String> buildOidcLogoutRedirect(
      SsoIdpConfig cfg, PSSsoSessionIdentity identity, String postLogoutRedirectUri) {
    String endpoint = resolveOidcEndSessionEndpoint(cfg);
    if (endpoint == null) {
      return Optional.empty();
    }
    return Optional.of(
        buildOidcLogoutUrl(endpoint, identity.idTokenHint(), postLogoutRedirectUri));
  }

  /** Configured override first, then OIDC discovery; both issuer-origin validated. */
  String resolveOidcEndSessionEndpoint(SsoIdpConfig cfg) {
    String configured = StringUtils.trimToNull(cfg.getEndSessionEndpoint());
    if (configured != null) {
      return SsoIdpConfigAdaptor.isSafeServiceUrl(configured) ? configured : null;
    }
    String issuer = StringUtils.trimToNull(cfg.getIssuer());
    if (issuer == null || !SsoIdpConfigAdaptor.isSafeServiceUrl(issuer)) {
      return null;
    }
    String normalizedIssuer = stripTrailingSlash(issuer);
    String discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
    if (!SsoIdpConfigAdaptor.isSafeServiceUrl(discoveryUrl)) {
      return null;
    }
    JsonNode discovery = fetchDiscovery(discoveryUrl);
    if (discovery == null) {
      return null;
    }
    JsonNode discoveredIssuer = discovery.get("issuer");
    if (discoveredIssuer == null
        || !discoveredIssuer.isString()
        || !stripTrailingSlash(StringUtils.trimToEmpty(discoveredIssuer.stringValue()))
            .equalsIgnoreCase(normalizedIssuer)) {
      return null;
    }
    JsonNode endpointNode = discovery.get("end_session_endpoint");
    if (endpointNode == null || !endpointNode.isString()) {
      return null;
    }
    String endpoint = StringUtils.trimToNull(endpointNode.stringValue());
    if (endpoint == null || !isSameOrigin(endpoint, normalizedIssuer)) {
      return null;
    }
    return endpoint;
  }

  private JsonNode fetchDiscovery(String discoveryUrl) {
    try {
      HttpRequest request =
          HttpRequest.newBuilder(URI.create(discoveryUrl))
              .timeout(REQUEST_TIMEOUT)
              .header("Accept", "application/json")
              .GET()
              .build();
      HttpResponse<String> response =
          httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() / 100 != 2
          || response.body() == null
          || response.body().length() > MAX_DISCOVERY_BYTES) {
        return null;
      }
      return MAPPER.readTree(response.body());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return null;
    } catch (IOException | RuntimeException e) {
      log.debug("SSO OIDC discovery for SLO failed: {}", e.getMessage());
      return null;
    }
  }

  static String buildOidcLogoutUrl(String endpoint, String idTokenHint, String postLogoutRedirectUri) {
    StringBuilder sb = new StringBuilder(endpoint);
    char separator = endpoint.indexOf('?') >= 0 ? '&' : '?';
    if (StringUtils.isNotBlank(idTokenHint) && idTokenHint.length() <= MAX_ID_TOKEN_LENGTH) {
      sb.append(separator).append("id_token_hint=").append(urlEncode(idTokenHint.trim()));
      separator = '&';
    }
    sb.append(separator)
        .append("post_logout_redirect_uri=")
        .append(urlEncode(postLogoutRedirectUri));
    return sb.toString();
  }

  // ---------------------------------------------------------------- SAML

  Optional<String> buildSamlLogoutRedirect(
      SsoIdpConfig cfg, PSSsoSessionIdentity identity, String postLogoutRedirectUri) {
    return buildSamlLogoutStart(cfg, identity, postLogoutRedirectUri)
        .filter(start -> !start.isPostBinding())
        .map(PSSsoLogoutStart::redirectUrl);
  }

  /**
   * Build the SAML logout start honoring the stored SLO endpoint binding (#9219 follow-up):
   * {@code post} yields an auto-submitting POST form to the SLO Location; otherwise (recorded
   * Redirect or legacy unspecified) the deflated redirect-binding URL.
   */
  Optional<PSSsoLogoutStart> buildSamlLogoutStart(
      SsoIdpConfig cfg, PSSsoSessionIdentity identity, String postLogoutRedirectUri) {
    String sloUrl = StringUtils.trimToNull(cfg.getSloServiceUrl());
    if (sloUrl == null || !SsoIdpConfigAdaptor.isSafeServiceUrl(sloUrl)) {
      return Optional.empty();
    }
    String subject = StringUtils.trimToNull(identity.subject());
    String sessionIndex = StringUtils.trimToNull(identity.sessionIndex());
    if (subject == null && sessionIndex == null) {
      return Optional.empty();
    }
    String baseUrl = deriveBaseUrl(postLogoutRedirectUri);
    if (baseUrl == null) {
      return Optional.empty();
    }
    PSSsoSamlSpEndpoints endpoints;
    try {
      endpoints = PSSsoSamlSpEndpoints.forProvider(baseUrl, cfg.getId().trim());
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
    String requestId = "_" + randomToken(24);
    recordPendingLogout(cfg.getId().trim(), requestId);
    // #9354: emit only the assertion NameID format preserved at sign-in. A LogoutRequest must
    // carry the sign-in format (SAML 2.0 Core §3.7.1); when the assertion omitted Format it is
    // unspecified (§2.2.2), so a null session format stays null here and the XML builder defaults
    // it to unspecified. Never substitute the currently configured format: provider config is
    // mutable and may have changed since sign-in.
    String nameIdFormat = StringUtils.trimToNull(identity.nameIdFormat());
    String xml =
        buildSamlLogoutRequestXml(
            requestId,
            clock.instant().toString(),
            sloUrl,
            endpoints.entityId(),
            subject,
            sessionIndex,
            nameIdFormat);
    SamlSpSigner spSigner;
    try {
      spSigner = SamlSpSigner.resolveForProvider(cfg, configAdaptor);
    } catch (RuntimeException e) {
      log.debug("SAML LogoutRequest signing unavailable for provider {}: {}", cfg.getId(), e.getMessage());
      return Optional.empty();
    }
    if (SsoIdpConfig.SAML_BINDING_POST.equalsIgnoreCase(cfg.getSloServiceBinding())) {
      try {
        String postXml = spSigner == null ? xml : spSigner.signAuthnRequestXml(xml);
        return Optional.of(
            new PSSsoLogoutStart(
                null, buildSamlLogoutPostHtml(sloUrl, postXml, postLogoutRedirectUri)));
      } catch (RuntimeException e) {
        log.debug("SAML LogoutRequest signing unavailable for provider {}: {}", cfg.getId(), e.getMessage());
        return Optional.empty();
      }
    }
    String encodedRequest = urlEncode(deflateAndBase64(xml));
    String separator = sloUrl.indexOf('?') >= 0 ? "&" : "?";
    String query =
        "SAMLRequest=" + encodedRequest + "&RelayState=" + urlEncode(postLogoutRedirectUri);
    try {
      if (spSigner != null) {
        query = spSigner.appendRedirectSignature(query);
      }
    } catch (RuntimeException e) {
      log.debug("SAML LogoutRequest signing unavailable for provider {}: {}", cfg.getId(), e.getMessage());
      return Optional.empty();
    }
    return Optional.of(new PSSsoLogoutStart(sloUrl + separator + query, null));
  }

  /**
   * Auto-submitting HTTP-POST form carrying the (possibly enveloped-signed) LogoutRequest XML
   * Base64-encoded — POST binding carries plain XML, never the deflated redirect form.
   */
  static String buildSamlLogoutPostHtml(String sloUrl, String logoutRequestXml, String relayState) {
    String encodedRequest =
        Base64.getEncoder().encodeToString(logoutRequestXml.getBytes(StandardCharsets.UTF_8));
    return "<!DOCTYPE html><html><head><meta charset=\"UTF-8\">"
        + "<title>SAML 2.0 Sign-out</title></head>"
        + "<body onload=\"document.forms[0].submit()\">"
        + "<noscript><p>JavaScript is required to continue SAML sign-out.</p></noscript>"
        + "<form method=\"post\" action=\""
        + escapeXml(sloUrl)
        + "\">"
        + "<input type=\"hidden\" name=\"SAMLRequest\" value=\""
        + escapeXml(encodedRequest)
        + "\"/>"
        + "<input type=\"hidden\" name=\"RelayState\" value=\""
        + escapeXml(relayState)
        + "\"/>"
        + "<noscript><button type=\"submit\">Continue</button></noscript>"
        + "</form></body></html>";
  }

  /**
   * Record one SP-initiated LogoutRequest id for later LogoutResponse correlation (#9193) in the
   * shared store (#9658), so the response correlates on whichever node receives it.
   */
  private void recordPendingLogout(String providerId, String requestId) {
    long nowMs = clock.millis();
    stateStore()
        .storePendingLogout(providerId, requestId, nowMs, nowMs + PENDING_LOGOUT_TTL_MILLIS);
  }

  /**
   * Consume (single-use) one pending LogoutRequest id from the shared store (#9658). Returns true
   * only when the id exists, is unexpired, and belongs to {@code providerId}.
   */
  private boolean consumePendingLogout(String providerId, String requestId) {
    return stateStore().consumePendingLogout(providerId, requestId, clock.millis());
  }

  // ---------------------------------------------------------------- IdP-initiated logout

  @Override
  public Optional<PSSsoSamlLogoutIdentity> verifySamlLogoutRequest(
      String providerId, String samlRequest, String rawQueryString, String baseUrl) {
    try {
      return verifySamlLogoutRequestInternal(providerId, samlRequest, rawQueryString, baseUrl);
    } catch (RuntimeException e) {
      log.debug("SAML IdP-initiated LogoutRequest verification failed: {}", e.getMessage());
      return Optional.empty();
    }
  }

  /** Payload admitted past transport authentication, plus how it was authenticated. */
  private record VerifiedPayload(String payload, boolean redirectSignatureVerified) {}

  private Optional<PSSsoSamlLogoutIdentity> verifySamlLogoutRequestInternal(
      String providerId, String samlRequest, String rawQueryString, String baseUrl) {
    String id = StringUtils.trimToNull(providerId);
    if (id == null || !PROVIDER_ID.matcher(id).matches()) {
      return Optional.empty();
    }
    SsoIdpConfig cfg = findUsableSamlConfig(id);
    if (cfg == null) {
      return Optional.empty();
    }
    List<PublicKey> idpKeys = resolveIdpPublicKeys(cfg);
    if (idpKeys.isEmpty()) {
      return Optional.empty();
    }
    PSSsoSamlSpEndpoints endpoints = resolveEndpoints(baseUrl, id);
    VerifiedPayload verified = resolveVerifiedPayload(samlRequest, rawQueryString, idpKeys);
    if (verified == null) {
      return Optional.empty();
    }
    Document doc = parseLogoutRequestXml(verified.payload());
    if (doc == null) {
      return Optional.empty();
    }
    Element root = doc.getDocumentElement();
    if (!isLogoutRequestRoot(root)) {
      return Optional.empty();
    }
    if (!verified.redirectSignatureVerified()
        && !verifyXmlSignatureWithAnyKey(doc, root, idpKeys)) {
      return Optional.empty();
    }
    if (!validateLogoutRequestEnvelope(root, cfg.getEntityId().trim(), endpoints)) {
      return Optional.empty();
    }
    String nameId = firstChildText(root, NS_SAML_ASSERTION, "NameID");
    String nameIdFormat = firstChildAttribute(root, NS_SAML_ASSERTION, "NameID", "Format");
    String sessionIndex = firstChildText(root, NS_SAML_PROTOCOL, "SessionIndex");
    if (StringUtils.isBlank(nameId) && StringUtils.isBlank(sessionIndex)) {
      return Optional.empty();
    }
    return Optional.of(new PSSsoSamlLogoutIdentity(id, nameId, sessionIndex, nameIdFormat));
  }

  // ---------------------------------------------------------- LogoutResponse (#9193)

  @Override
  public Optional<PSSsoSamlLogoutResponse> verifySamlLogoutResponse(
      String providerId, String samlResponse, String rawQueryString, String baseUrl) {
    try {
      return verifySamlLogoutResponseInternal(providerId, samlResponse, rawQueryString, baseUrl);
    } catch (RuntimeException e) {
      log.debug("SAML LogoutResponse verification failed: {}", e.getMessage());
      return Optional.empty();
    }
  }

  private Optional<PSSsoSamlLogoutResponse> verifySamlLogoutResponseInternal(
      String providerId, String samlResponse, String rawQueryString, String baseUrl) {
    String id = StringUtils.trimToNull(providerId);
    if (id == null || !PROVIDER_ID.matcher(id).matches()) {
      return Optional.empty();
    }
    SsoIdpConfig cfg = findUsableSamlConfig(id);
    if (cfg == null) {
      return Optional.empty();
    }
    List<PublicKey> idpKeys = resolveIdpPublicKeys(cfg);
    if (idpKeys.isEmpty()) {
      return Optional.empty();
    }
    PSSsoSamlSpEndpoints endpoints = resolveEndpoints(baseUrl, id);
    VerifiedPayload verified =
        resolveVerifiedLogoutResponsePayload(samlResponse, rawQueryString, idpKeys);
    if (verified == null) {
      return Optional.empty();
    }
    Document doc = parseSamlXmlPayload(verified.payload());
    if (doc == null) {
      return Optional.empty();
    }
    Element root = doc.getDocumentElement();
    if (root == null
        || !"LogoutResponse".equals(root.getLocalName())
        || !NS_SAML_PROTOCOL.equals(root.getNamespaceURI())) {
      return Optional.empty();
    }
    if (!verified.redirectSignatureVerified()
        && !verifyXmlSignatureWithAnyKey(doc, root, idpKeys)) {
      return Optional.empty();
    }
    if (!validateLogoutRequestEnvelope(root, cfg.getEntityId().trim(), endpoints)) {
      return Optional.empty();
    }
    String statusCode = logoutResponseStatusCode(root);
    if (statusCode == null) {
      return Optional.empty();
    }
    String inResponseTo = StringUtils.trimToNull(root.getAttribute("InResponseTo"));
    boolean correlated = false;
    if (inResponseTo != null) {
      if (!consumePendingLogout(id, inResponseTo)) {
        return Optional.empty();
      }
      correlated = true;
    }
    return Optional.of(
        new PSSsoSamlLogoutResponse(
            id, inResponseTo, STATUS_SUCCESS.equals(statusCode), statusCode, correlated));
  }

  /**
   * Admit a LogoutResponse payload: a verified signed redirect query (never an unsigned one), or
   * the POST {@code SAMLResponse} parameter whose embedded XML signature is checked afterwards.
   */
  private VerifiedPayload resolveVerifiedLogoutResponsePayload(
      String samlResponse, String rawQueryString, List<PublicKey> idpKeys) {
    if (rawQueryString != null && hasQueryParam(rawQueryString, "SAMLResponse")) {
      if (!hasQueryParam(rawQueryString, "Signature")) {
        return null;
      }
      RedirectQuery redirect = parseSignedRedirectQuery(rawQueryString, "SAMLResponse");
      if (redirect == null || !verifyRedirectSignatureWithAnyKey(redirect, idpKeys)) {
        return null;
      }
      return new VerifiedPayload(redirect.payload(), true);
    }
    String payload = StringUtils.trimToNull(samlResponse);
    return payload == null ? null : new VerifiedPayload(payload, false);
  }

  private static String logoutResponseStatusCode(Element root) {
    List<Element> statuses = childElements(root, NS_SAML_PROTOCOL, "Status");
    if (statuses.isEmpty()) {
      return null;
    }
    List<Element> codes = childElements(statuses.get(0), NS_SAML_PROTOCOL, "StatusCode");
    if (codes.isEmpty()) {
      return null;
    }
    return StringUtils.trimToNull(codes.get(0).getAttribute("Value"));
  }

  /** SAML config for {@code id}, or {@code null} when missing, disabled, or incomplete. */
  private SsoIdpConfig findUsableSamlConfig(String id) {
    SsoIdpConfig cfg;
    try {
      cfg = configAdaptor.findSamlConfigForLogin(id).orElse(null);
    } catch (IllegalArgumentException e) {
      return null;
    }
    return isUsableSamlConfig(cfg) ? cfg : null;
  }

  private static boolean isUsableSamlConfig(SsoIdpConfig cfg) {
    return cfg != null
        && cfg.getType() == SsoProviderType.SAML
        && Boolean.TRUE.equals(cfg.getEnabled())
        && StringUtils.isNotBlank(cfg.getEntityId())
        && !cfg.effectiveIdpCertificates().isEmpty();
  }

  /**
   * Trusted IdP public keys (#9193 rollover): primary plus additional certificates, skipping
   * unparseable entries. Signature valid under any one key is trusted.
   */
  private static List<PublicKey> resolveIdpPublicKeys(SsoIdpConfig cfg) {
    List<PublicKey> keys = new ArrayList<>();
    for (String raw : cfg.effectiveIdpCertificates()) {
      try {
        X509Certificate cert = SamlSpSigner.parseX509Certificate(raw);
        if (cert.getPublicKey() != null) {
          keys.add(cert.getPublicKey());
        }
      } catch (RuntimeException e) {
        log.debug("Skipping unparseable IdP certificate during SLO verification");
      }
    }
    return keys;
  }

  /**
   * Admit the transport payload: a verified signed redirect query, or — when no redirect query
   * is present — the POST {@code samlRequest} parameter (its embedded XML signature is checked
   * later). An unsigned redirect query is never admitted. Returns {@code null} to reject.
   */
  private VerifiedPayload resolveVerifiedPayload(
      String samlRequest, String rawQueryString, List<PublicKey> idpKeys) {
    if (StringUtils.isNotBlank(rawQueryString) && hasQueryParam(rawQueryString, "Signature")) {
      RedirectQuery redirect = parseSignedRedirectQuery(rawQueryString, "SAMLRequest");
      if (redirect == null || !verifyRedirectSignatureWithAnyKey(redirect, idpKeys)) {
        return null;
      }
      return new VerifiedPayload(redirect.payload(), true);
    }
    if (rawQueryString != null && hasQueryParam(rawQueryString, "SAMLRequest")) {
      // Unsigned redirect-binding requests are never trusted for cross-session logout.
      return null;
    }
    String payload = StringUtils.trimToNull(samlRequest);
    return payload == null ? null : new VerifiedPayload(payload, false);
  }

  private static boolean isLogoutRequestRoot(Element root) {
    return root != null
        && "LogoutRequest".equals(root.getLocalName())
        && NS_SAML_PROTOCOL.equals(root.getNamespaceURI());
  }

  private static PSSsoSamlSpEndpoints resolveEndpoints(String baseUrl, String providerId) {
    if (StringUtils.isBlank(baseUrl)) {
      return null;
    }
    try {
      return PSSsoSamlSpEndpoints.forProvider(baseUrl, providerId);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  private boolean validateLogoutRequestEnvelope(
      Element root, String expectedIssuer, PSSsoSamlSpEndpoints endpoints) {
    List<Element> issuers = childElements(root, NS_SAML_ASSERTION, "Issuer");
    if (issuers.isEmpty()
        || !constantTimeEquals(StringUtils.trimToEmpty(issuers.get(0).getTextContent()), expectedIssuer)) {
      return false;
    }
    if (endpoints != null) {
      String destination = StringUtils.trimToEmpty(root.getAttribute("Destination"));
      if (!destination.isEmpty() && !constantTimeEquals(destination, endpoints.sloUrl())) {
        return false;
      }
    }
    String notOnOrAfterRaw = StringUtils.trimToNull(root.getAttribute("NotOnOrAfter"));
    if (notOnOrAfterRaw != null) {
      try {
        Instant notOnOrAfter = Instant.parse(notOnOrAfterRaw);
        if (!clock.instant().isBefore(notOnOrAfter.plusMillis(CLOCK_SKEW_MILLIS))) {
          return false;
        }
      } catch (DateTimeParseException e) {
        return false;
      }
    }
    return true;
  }

  private static String firstChildText(Element parent, String ns, String localName) {
    List<Element> matches = childElements(parent, ns, localName);
    if (matches.isEmpty()) {
      return null;
    }
    return StringUtils.trimToNull(matches.get(0).getTextContent());
  }

  private static String firstChildAttribute(
      Element parent, String ns, String localName, String attribute) {
    List<Element> matches = childElements(parent, ns, localName);
    if (matches.isEmpty()) {
      return null;
    }
    return StringUtils.trimToNull(matches.get(0).getAttribute(attribute));
  }

  private static List<Element> childElements(Element parent, String ns, String localName) {
    List<Element> out = new ArrayList<>();
    if (parent == null) {
      return out;
    }
    for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE) {
        Element element = (Element) child;
        if (ns.equals(element.getNamespaceURI()) && localName.equals(element.getLocalName())) {
          out.add(element);
        }
      }
    }
    return out;
  }

  private static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }

  // -------------------------------------------------- redirect-binding signature verification

  private record RedirectQuery(String payload, String signedContent, String sigAlgUri, String signatureBase64) {}

  private static boolean hasQueryParam(String rawQuery, String name) {
    if (rawQuery == null || rawQuery.isEmpty()) {
      return false;
    }
    for (String segment : rawQuery.split("&", -1)) {
      int eq = segment.indexOf('=');
      String key = eq >= 0 ? segment.substring(0, eq) : segment;
      String decoded;
      try {
        decoded = URLDecoder.decode(key, StandardCharsets.UTF_8);
      } catch (IllegalArgumentException e) {
        continue;
      }
      if (name.equals(decoded)) {
        return true;
      }
    }
    return false;
  }

  /** Parse and structurally validate a signed redirect-binding query string. */
  private static RedirectQuery parseSignedRedirectQuery(String rawQuery, String payloadParam) {
    if (rawQuery == null
        || rawQuery.isEmpty()
        || rawQuery.length() > MAX_REDIRECT_QUERY_LENGTH
        || rawQuery.chars().anyMatch(c -> c > 0x7f)) {
      return null;
    }
    String[] segments = rawQuery.split("&", -1);
    String payload = null;
    String sigAlg = null;
    String signature = null;
    String signedContent = null;
    int payloadCount = 0;
    int sigAlgCount = 0;
    int signatureCount = 0;
    int relayStateCount = 0;
    for (int i = 0; i < segments.length; i++) {
      String segment = segments[i];
      int eq = segment.indexOf('=');
      if (eq <= 0) {
        return null;
      }
      String key;
      String value;
      try {
        key = URLDecoder.decode(segment.substring(0, eq), StandardCharsets.UTF_8);
        value = URLDecoder.decode(segment.substring(eq + 1), StandardCharsets.UTF_8);
      } catch (IllegalArgumentException e) {
        return null;
      }
      switch (key) {
        case "SAMLRequest", "SAMLResponse" -> {
          if (!key.equals(payloadParam)) {
            return null;
          }
          payloadCount++;
          payload = value;
        }
        case "SigAlg" -> {
          sigAlgCount++;
          sigAlg = value;
        }
        case "RelayState" -> {
          relayStateCount++;
          if (relayStateCount > 1) {
            return null;
          }
        }
        case "Signature" -> {
          signatureCount++;
          signature = value;
          if (i != segments.length - 1) {
            // SAML Bindings §3.4.4.1: Signature is the final query parameter.
            return null;
          }
          signedContent = String.join("&", java.util.Arrays.copyOf(segments, i));
        }
        default -> {
          return null;
        }
      }
    }
    if (payloadCount != 1
        || sigAlgCount != 1
        || signatureCount != 1
        || payload == null
        || sigAlg == null
        || signature == null
        || signedContent == null) {
      return null;
    }
    return new RedirectQuery(payload, signedContent, sigAlg, signature);
  }

  private static boolean verifyRedirectSignature(
      String signedContent, String sigAlgUri, String signatureBase64, PublicKey key) {
    String jcaAlgorithm = SAML_REDIRECT_SIG_ALGORITHMS.get(sigAlgUri);
    if (jcaAlgorithm == null) {
      return false;
    }
    byte[] signatureBytes;
    try {
      signatureBytes = Base64.getDecoder().decode(stripWhitespace(signatureBase64));
    } catch (IllegalArgumentException e) {
      return false;
    }
    if (signatureBytes.length == 0) {
      return false;
    }
    try {
      Signature verifier = Signature.getInstance(jcaAlgorithm);
      verifier.initVerify(key);
      verifier.update(signedContent.getBytes(StandardCharsets.US_ASCII));
      return verifier.verify(signatureBytes);
    } catch (GeneralSecurityException e) {
      return false;
    }
  }

  private static boolean verifyRedirectSignatureWithAnyKey(
      RedirectQuery redirect, List<PublicKey> keys) {
    for (PublicKey key : keys) {
      if (verifyRedirectSignature(
          redirect.signedContent(), redirect.sigAlgUri(), redirect.signatureBase64(), key)) {
        return true;
      }
    }
    return false;
  }

  private static boolean verifyXmlSignatureWithAnyKey(
      Document doc, Element root, List<PublicKey> keys) {
    for (PublicKey key : keys) {
      if (verifyLogoutRequestXmlSignature(doc, root, key)) {
        return true;
      }
    }
    return false;
  }

  // --------------------------------------------------------- POST-binding XML signature

  private static boolean verifyLogoutRequestXmlSignature(
      Document doc, Element root, PublicKey idpKey) {
    List<Element> signatures = childElements(root, NS_XMLDSIG, "Signature");
    if (signatures.size() != 1) {
      return false;
    }
    String rootId = StringUtils.trimToEmpty(root.getAttribute("ID"));
    try {
      DOMValidateContext context = new DOMValidateContext(idpKey, signatures.get(0));
      context.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
      registerRootId(root, context);
      XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
      XMLSignature signature = factory.unmarshalXMLSignature(context);
      return hasAllowedSignedInfo(signature.getSignedInfo(), rootId) && signature.validate(context);
    } catch (Exception e) {
      return false;
    }
  }

  private static boolean hasAllowedSignedInfo(SignedInfo signedInfo, String rootId) {
    if (signedInfo == null
        || !ALLOWED_XML_SIGNATURE_METHODS.contains(
            signedInfo.getSignatureMethod().getAlgorithm())) {
      return false;
    }
    List<Reference> references = signedInfo.getReferences();
    if (references == null || references.isEmpty()) {
      return false;
    }
    for (Reference reference : references) {
      if (!isAllowedReference(reference, rootId)) {
        return false;
      }
    }
    return true;
  }

  /** A reference is allowed only when its digest, transforms, and target all pass. */
  private static boolean isAllowedReference(Reference reference, String rootId) {
    if (!ALLOWED_XML_DIGEST_METHODS.contains(reference.getDigestMethod().getAlgorithm())) {
      return false;
    }
    if (!areAllowedTransforms(reference)) {
      return false;
    }
    String uri = StringUtils.defaultString(reference.getURI());
    return uri.isEmpty() || (rootId.length() > 0 && uri.equals("#" + rootId));
  }

  private static boolean areAllowedTransforms(Reference reference) {
    List<?> transforms = reference.getTransforms();
    if (transforms == null) {
      return true;
    }
    for (Object transformObj : transforms) {
      if (!(transformObj instanceof Transform transform)
          || !ALLOWED_XML_TRANSFORMS.contains(transform.getAlgorithm())) {
        return false;
      }
    }
    return true;
  }

  /**
   * Register only the root {@code ID}: {@link #hasAllowedSignedInfo} admits just the
   * whole-document reference ({@code ""}) and {@code "#<rootId>"} before {@code validate()}
   * runs, so no other element ID needs resolving.
   */
  private static void registerRootId(Element root, DOMValidateContext context) {
    if (root.hasAttribute("ID")) {
      context.setIdAttributeNS(root, null, "ID");
    }
  }

  // ---------------------------------------------------------- LogoutRequest XML parsing

  private static Document parseLogoutRequestXml(String base64Payload) {
    if (base64Payload == null
        || base64Payload.isBlank()
        || base64Payload.length() > MAX_REQUEST_BASE64_LENGTH) {
      return null;
    }
    String compact = stripWhitespace(base64Payload);
    byte[] decoded;
    try {
      decoded = Base64.getDecoder().decode(compact);
    } catch (IllegalArgumentException e) {
      return null;
    }
    if (decoded.length == 0 || decoded.length > MAX_BASE64_DECODED_BYTES) {
      return null;
    }
    byte[] xmlBytes = inflateBounded(decoded);
    if (xmlBytes == null || xmlBytes.length == 0) {
      xmlBytes = decoded;
    }
    if (xmlBytes.length > MAX_XML_BYTES) {
      return null;
    }
    String text = new String(xmlBytes, StandardCharsets.UTF_8);
    String upper = text.toUpperCase(Locale.ROOT);
    if (upper.contains("<!DOCTYPE") || upper.contains("<!ENTITY")) {
      return null;
    }
    try {
      DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
      factory.setNamespaceAware(true);
      factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
      factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
      factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
      factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
      factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
      factory.setXIncludeAware(false);
      factory.setExpandEntityReferences(false);
      try {
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
      } catch (IllegalArgumentException ignored) {
        // Alternate parser implementations may not support these attributes.
      }
      return factory.newDocumentBuilder().parse(new ByteArrayInputStream(xmlBytes));
    } catch (Exception e) {
      return null;
    }
  }

  /**
   * Parse one Base64 SAML payload (redirect DEFLATE or POST plain XML) with the same XXE-hardened
   * posture as {@link #parseLogoutRequestXml}; shared by LogoutRequest and LogoutResponse (#9193).
   */
  private static Document parseSamlXmlPayload(String base64Payload) {
    return parseLogoutRequestXml(base64Payload);
  }

  private static byte[] inflateBounded(byte[] input) {
    Inflater inflater = new Inflater(true);
    try {
      inflater.setInput(input);
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[512];
      while (!inflater.finished()) {
        int count;
        try {
          count = inflater.inflate(buffer);
        } catch (java.util.zip.DataFormatException e) {
          return null;
        }
        if (count == 0) {
          break;
        }
        out.write(buffer, 0, count);
        if (out.size() > MAX_XML_BYTES) {
          return null;
        }
      }
      return inflater.finished() ? out.toByteArray() : null;
    } finally {
      inflater.end();
    }
  }

  private static String stripWhitespace(String value) {
    StringBuilder out = new StringBuilder(value.length());
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (!Character.isWhitespace(c)) {
        out.append(c);
      }
    }
    return out.toString();
  }

  /** The post-logout URI is {@code {base}/logout} by the caller's contract; derive {@code {base}}. */
  static String deriveBaseUrl(String postLogoutRedirectUri) {
    if (postLogoutRedirectUri == null || !postLogoutRedirectUri.endsWith("/logout")) {
      return null;
    }
    String base = postLogoutRedirectUri.substring(0, postLogoutRedirectUri.length() - "/logout".length());
    try {
      return PSSsoSamlSpEndpoints.normalizeBaseUrl(base);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  static String buildSamlLogoutRequestXml(
      String requestId,
      String issueInstant,
      String destination,
      String issuerEntityId,
      String nameId,
      String sessionIndex) {
    return buildSamlLogoutRequestXml(
        requestId, issueInstant, destination, issuerEntityId, nameId, sessionIndex, null);
  }

  /**
   * LogoutRequest carrying the assertion NameID format (#9354): {@code nameIdFormat} is the
   * format preserved at sign-in; blank/null keeps the historical {@code unspecified} default.
   * The format value is IdP-asserted data, so it is XML-escaped like every other value here.
   */
  static String buildSamlLogoutRequestXml(
      String requestId,
      String issueInstant,
      String destination,
      String issuerEntityId,
      String nameId,
      String sessionIndex,
      String nameIdFormat) {
    StringBuilder sb = new StringBuilder();
    sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
    sb.append("<samlp:LogoutRequest xmlns:samlp=\"")
        .append(NS_SAML_PROTOCOL)
        .append("\" xmlns:saml=\"")
        .append(NS_SAML_ASSERTION)
        .append("\" ID=\"")
        .append(escapeXml(requestId))
        .append("\" Version=\"2.0\" IssueInstant=\"")
        .append(escapeXml(issueInstant))
        .append("\" Destination=\"")
        .append(escapeXml(destination))
        .append("\">");
    sb.append("<saml:Issuer>").append(escapeXml(issuerEntityId)).append("</saml:Issuer>");
    if (StringUtils.isNotBlank(nameId)) {
      String format = StringUtils.defaultIfBlank(StringUtils.trimToNull(nameIdFormat), NAMEID_UNSPECIFIED);
      sb.append("<saml:NameID Format=\"")
          .append(escapeXml(format))
          .append("\">")
          .append(escapeXml(nameId.trim()))
          .append("</saml:NameID>");
    }
    if (StringUtils.isNotBlank(sessionIndex)) {
      sb.append("<samlp:SessionIndex>")
          .append(escapeXml(sessionIndex.trim()))
          .append("</samlp:SessionIndex>");
    }
    sb.append("</samlp:LogoutRequest>");
    return sb.toString();
  }

  // ------------------------------------------------- OIDC back-channel logout

  @Override
  public Optional<PSSsoOidcLogoutToken> verifyOidcBackChannelLogout(
      String providerId, String logoutToken) {
    try {
      return verifyOidcBackChannelLogoutInternal(providerId, logoutToken);
    } catch (PSSsoBackChannelLogoutUnavailableException e) {
      // Transient JWKS/discovery/replay-capacity failure: let the servlet answer retryable 5xx.
      throw e;
    } catch (RuntimeException e) {
      log.debug("OIDC back-channel logout verification failed: {}", e.getMessage());
      return Optional.empty();
    }
  }

  /**
   * Release the single-use replay record for a verified {@code logout_token} whose downstream
   * session invalidation failed (or was incomplete), so a retried delivery is accepted (#9192,
   * Codex P1). The retry still has to pass every signature and claim validation again.
   */
  @Override
  public void releaseOidcBackChannelLogoutReplay(String providerId, String logoutToken) {
    String id = StringUtils.trimToNull(providerId);
    String token = StringUtils.trimToNull(logoutToken);
    if (id == null || token == null || token.length() > MAX_LOGOUT_TOKEN_LENGTH) {
      return;
    }
    try {
      SignedJWT jwt = SignedJWT.parse(token);
      String jti = StringUtils.trimToNull(jwt.getJWTClaimsSet().getJWTID());
      if (jti == null) {
        return;
      }
      stateStore().releaseLogoutJti(id, jti);
    } catch (ParseException | RuntimeException e) {
      log.debug("OIDC back-channel logout replay release skipped: {}", e.getMessage());
    }
  }

  /**
   * OpenID Connect Front-Channel Logout 1.0 notification validation (#9563): the unsigned
   * {@code iss}/{@code sid} iframe query. The provider must be a usable (enabled) OIDC config,
   * {@code iss} must match the configured issuer (trailing-slash normalized, constant-time), and
   * {@code sid} must be present and length-bounded (same bound as a back-channel {@code sid}
   * claim). There is no signature, audience, or expiry to check — the notification is
   * unauthenticated by design, so the caller may only match sessions by provider + {@code sid}.
   * Any failure yields {@link Optional#empty()} before any session state is touched.
   */
  @Override
  public Optional<PSSsoOidcLogoutToken> verifyOidcFrontChannelLogout(
      String providerId, String issuer, String sessionId) {
    try {
      return verifyOidcFrontChannelLogoutInternal(providerId, issuer, sessionId);
    } catch (RuntimeException e) {
      log.debug("OIDC front-channel logout verification failed: {}", e.getMessage());
      return Optional.empty();
    }
  }

  private Optional<PSSsoOidcLogoutToken> verifyOidcFrontChannelLogoutInternal(
      String providerId, String issuer, String sessionId) {
    String id = StringUtils.trimToNull(providerId);
    if (id == null || !PROVIDER_ID.matcher(id).matches()) {
      return Optional.empty();
    }
    String iss = StringUtils.trimToNull(issuer);
    String sid = StringUtils.trimToNull(sessionId);
    if (iss == null
        || sid == null
        || iss.length() > MAX_URL_LENGTH
        || sid.length() > MAX_IDENTITY_CLAIM_LENGTH) {
      return Optional.empty();
    }
    SsoIdpConfig cfg = findUsableOidcConfig(id);
    if (cfg == null) {
      return Optional.empty();
    }
    String configuredIssuer = StringUtils.trimToNull(cfg.getIssuer());
    if (configuredIssuer == null || !SsoIdpConfigAdaptor.isSafeServiceUrl(configuredIssuer)) {
      return Optional.empty();
    }
    if (!constantTimeEquals(
        stripTrailingSlash(iss), stripTrailingSlash(configuredIssuer))) {
      return Optional.empty();
    }
    return Optional.of(new PSSsoOidcLogoutToken(id, null, sid));
  }

  /**
   * OIDC Back-Channel Logout 1.0 §2.6 token validation (#9192): signed JWT verified against the
   * provider JWKS (with one throttled rotation refresh), {@code iss} = configured issuer, {@code
   * aud} containing the client id, fresh {@code iat}, the back-channel-logout {@code events}
   * member, no {@code nonce}, single-use {@code jti}, and at least one of {@code sid}/{@code
   * sub}. Any failure yields {@link Optional#empty()} before any replay state is recorded.
   */
  private Optional<PSSsoOidcLogoutToken> verifyOidcBackChannelLogoutInternal(
      String providerId, String logoutToken) {
    String id = StringUtils.trimToNull(providerId);
    if (id == null || !PROVIDER_ID.matcher(id).matches()) {
      return Optional.empty();
    }
    String token = StringUtils.trimToNull(logoutToken);
    if (token == null || token.length() > MAX_LOGOUT_TOKEN_LENGTH) {
      return Optional.empty();
    }
    SsoIdpConfig cfg = findUsableOidcConfig(id);
    if (cfg == null) {
      return Optional.empty();
    }
    String issuer = StringUtils.trimToNull(cfg.getIssuer());
    String clientId = StringUtils.trimToNull(cfg.getClientId());
    if (issuer == null || clientId == null || !SsoIdpConfigAdaptor.isSafeServiceUrl(issuer)) {
      return Optional.empty();
    }
    String normalizedIssuer = stripTrailingSlash(issuer);

    SignedJWT jwt;
    try {
      jwt = SignedJWT.parse(token);
    } catch (ParseException e) {
      return Optional.empty();
    }
    JWSHeader header = jwt.getHeader();
    JWSAlgorithm algorithm = header == null ? null : header.getAlgorithm();
    if (!isAllowedLogoutAlgorithm(algorithm)) {
      return Optional.empty();
    }
    String jwksUri = resolveOidcJwksUri(cfg, normalizedIssuer);
    if (jwksUri == null) {
      return Optional.empty();
    }
    jwksCache.rememberProviderJwksUri(id, jwksUri);
    if (!verifyLogoutTokenSignature(jwt, algorithm, header.getKeyID(), jwksUri)) {
      return Optional.empty();
    }
    JWTClaimsSet claims;
    try {
      claims = jwt.getJWTClaimsSet();
    } catch (ParseException e) {
      return Optional.empty();
    }
    LogoutClaims logoutClaims = validateLogoutClaims(claims, normalizedIssuer, clientId);
    if (logoutClaims == null) {
      return Optional.empty();
    }
    // All validations passed: now enforce single-use jti (replay guard).
    if (!markLogoutJtiFresh(id, logoutClaims.jti(), clock.millis())) {
      return Optional.empty();
    }
    return Optional.of(
        new PSSsoOidcLogoutToken(id, logoutClaims.subject(), logoutClaims.sessionId()));
  }

  /** Validated logout-token claims needed for session termination. */
  private record LogoutClaims(String jti, String subject, String sessionId) {}

  private static boolean isAllowedLogoutAlgorithm(JWSAlgorithm algorithm) {
    return algorithm != null
        && !JWSAlgorithm.NONE.equals(algorithm)
        && (JWSAlgorithm.Family.RSA.contains(algorithm)
            || JWSAlgorithm.Family.EC.contains(algorithm));
  }

  /** Verify the logout token signature against the provider JWKS (one rotation refresh). */
  private boolean verifyLogoutTokenSignature(
      SignedJWT jwt, JWSAlgorithm algorithm, String keyId, String jwksUri) {
    JWKSet jwks;
    try {
      jwks = jwksCache.getJwks(jwksUri);
    } catch (PSSsoLoginException e) {
      // No cached key set and the JWKS could not be retrieved: transient, retryable by the IdP.
      log.debug("OIDC back-channel logout JWKS unavailable: {}", e.getMessage());
      throw new PSSsoBackChannelLogoutUnavailableException("Provider JWKS is unavailable");
    }
    boolean verified = verifySignedJwt(jwt, algorithm, jwks, keyId);
    if (!verified) {
      // Signing-key rotation (#9192): one throttled forced refresh before rejecting. A refresh
      // failure is provider unavailability (retryable 503), not an invalid token (400).
      JWKSet refreshed;
      try {
        refreshed = jwksCache.refreshForRotation(jwksUri);
      } catch (PSSsoLoginException e) {
        log.debug("OIDC back-channel logout rotation refresh unavailable: {}", e.getMessage());
        throw new PSSsoBackChannelLogoutUnavailableException(
            "Provider JWKS rotation refresh unavailable");
      }
      if (refreshed != null && refreshed != jwks) {
        verified = verifySignedJwt(jwt, algorithm, refreshed, keyId);
      }
    }
    if (!verified) {
      jwksCache.recordSignatureFailure(jwksUri, "Logout token signature could not be verified");
      return false;
    }
    jwksCache.recordSignatureSuccess(jwksUri);
    return true;
  }

  /**
   * Validate the OIDC Back-Channel Logout 1.0 claim set: {@code iss}, {@code aud} containing the
   * client id, fresh {@code iat}, the back-channel-logout {@code events} member, no {@code
   * nonce}, non-blank {@code jti}, string {@code sid}/{@code sub} with at least one present.
   */
  private LogoutClaims validateLogoutClaims(
      JWTClaimsSet claims, String normalizedIssuer, String clientId) {
    if (claims == null
        || !matchesLogoutIssuer(claims, normalizedIssuer)
        || !audienceContainsClient(claims, clientId)
        || !isFreshLogoutIssuedAt(claims)
        || !isLogoutTokenNotExpired(claims)
        || !hasBackChannelLogoutEvent(claims)) {
      return null;
    }
    // Back-Channel Logout 1.0: a logout token MUST NOT contain a nonce claim.
    if (claims.getClaim("nonce") != null) {
      return null;
    }
    String jti = StringUtils.trimToNull(claims.getJWTID());
    if (jti == null || jti.length() > 512) {
      return null;
    }
    // sid/sub must be strings when present; at least one is required.
    if (!isValidOptionalIdentityClaim(claims, "sub")
        || !isValidOptionalIdentityClaim(claims, "sid")) {
      return null;
    }
    String subject = StringUtils.trimToNull(claimAsString(claims, "sub"));
    String sessionId = StringUtils.trimToNull(claimAsString(claims, "sid"));
    if (subject == null && sessionId == null) {
      return null;
    }
    return new LogoutClaims(jti, subject, sessionId);
  }

  private static boolean matchesLogoutIssuer(JWTClaimsSet claims, String normalizedIssuer) {
    String tokenIssuer = claims.getIssuer();
    return tokenIssuer != null
        && constantTimeEquals(stripTrailingSlash(tokenIssuer), normalizedIssuer);
  }

  private static boolean audienceContainsClient(JWTClaimsSet claims, String clientId) {
    List<String> audience = claims.getAudience();
    return audience != null && !audience.isEmpty() && audience.contains(clientId);
  }

  private boolean isFreshLogoutIssuedAt(JWTClaimsSet claims) {
    Date issuedAt = claims.getIssueTime();
    if (issuedAt == null) {
      return false;
    }
    long now = clock.millis();
    long iat = issuedAt.getTime();
    return now - iat <= MAX_LOGOUT_TOKEN_AGE_MILLIS && iat - now <= CLOCK_SKEW_MILLIS;
  }

  /**
   * {@code exp} is optional for Back-Channel Logout tokens (the spec relies on {@code iat} and
   * {@code jti}, but a JWT may carry it); when present, an expired token is rejected with the
   * shared clock skew (#9192 Codex P2).
   */
  private boolean isLogoutTokenNotExpired(JWTClaimsSet claims) {
    Date expiration = claims.getExpirationTime();
    return expiration == null || expiration.getTime() + CLOCK_SKEW_MILLIS >= clock.millis();
  }

  private static boolean hasBackChannelLogoutEvent(JWTClaimsSet claims) {
    Object eventsRaw = claims.getClaim("events");
    return eventsRaw instanceof Map<?, ?> events
        && events.get(BACKCHANNEL_LOGOUT_EVENT) instanceof Map<?, ?>;
  }

  /** OIDC provider config for {@code id}, or {@code null} when missing/disabled/non-OIDC. */
  private SsoIdpConfig findUsableOidcConfig(String id) {
    SsoIdpConfig cfg;
    try {
      cfg = configAdaptor.findConfigForLogin(id).orElse(null);
    } catch (IllegalArgumentException e) {
      return null;
    }
    if (cfg == null
        || cfg.getType() != SsoProviderType.OIDC
        || !Boolean.TRUE.equals(cfg.getEnabled())) {
      return null;
    }
    return cfg;
  }

  /**
   * Resolve the provider's JWKS URI (configured override or discovery {@code jwks_uri}), enforcing
   * the same issuer-origin SSRF allowlist as the login flow. Returns {@code null} when missing or
   * unsafe.
   */
  private String resolveOidcJwksUri(SsoIdpConfig cfg, String normalizedIssuer) {
    String jwksUri = StringUtils.trimToNull(cfg.getJwksUri());
    if (jwksUri == null) {
      String discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
      if (!SsoIdpConfigAdaptor.isSafeServiceUrl(discoveryUrl)) {
        return null;
      }
      JsonNode discovery = fetchDiscovery(discoveryUrl);
      if (discovery == null) {
        // Discovery fetch/parse failure is a transient provider outage, not an invalid token.
        throw new PSSsoBackChannelLogoutUnavailableException(
            "Provider OIDC discovery is unavailable");
      }
      JsonNode discoveredIssuer = discovery.get("issuer");
      if (discoveredIssuer == null
          || !discoveredIssuer.isString()
          || !stripTrailingSlash(StringUtils.trimToEmpty(discoveredIssuer.stringValue()))
              .equalsIgnoreCase(normalizedIssuer)) {
        return null;
      }
      JsonNode node = discovery.get("jwks_uri");
      if (node == null || !node.isString()) {
        return null;
      }
      jwksUri = StringUtils.trimToNull(node.stringValue());
      if (jwksUri == null) {
        return null;
      }
    }
    if (!SsoIdpConfigAdaptor.isSafeServiceUrl(jwksUri)
        || !isSameOrigin(jwksUri, normalizedIssuer)) {
      return null;
    }
    return jwksUri;
  }

  private static boolean verifySignedJwt(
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

  private static JWSVerifier verifierFor(JWK key, JWSAlgorithm algorithm) {
    try {
      if (JWSAlgorithm.Family.RSA.contains(algorithm) && key instanceof RSAKey rsaKey) {
        return new RSASSAVerifier(rsaKey.toRSAPublicKey());
      }
      if (JWSAlgorithm.Family.EC.contains(algorithm) && key instanceof ECKey ecKey) {
        return new ECDSAVerifier(ecKey.toECPublicKey());
      }
    } catch (JOSEException | RuntimeException e) {
      // Unusable key material: skip this key.
    }
    return null;
  }

  private static boolean isValidOptionalIdentityClaim(JWTClaimsSet claims, String name) {
    Object raw = claims.getClaim(name);
    if (raw == null) {
      return true;
    }
    return raw instanceof String value
        && StringUtils.isNotBlank(value)
        && value.trim().length() <= MAX_IDENTITY_CLAIM_LENGTH;
  }

  private static String claimAsString(JWTClaimsSet claims, String name) {
    Object raw = claims.getClaim(name);
    return raw instanceof String value ? value : null;
  }

  /**
   * Single-use {@code jti} guard keyed by provider, backed by the shared store (#9658) so a token
   * accepted on one node is a replay on every node and after a restart. Entries live at least as
   * long as the maximum accepted token age plus clock skew. At capacity, unexpired entries are
   * never evicted (which would reopen a replay window); instead new admissions fail closed with a
   * retryable {@link PSSsoBackChannelLogoutUnavailableException} (#9192 Codex P2), as does a
   * shared-store outage.
   */
  private boolean markLogoutJtiFresh(String providerId, String jti, long nowMs) {
    IPSSsoStateStore.LogoutJtiInsertOutcome outcome;
    try {
      outcome =
          stateStore()
              .insertLogoutJtiIfAbsent(
                  providerId, jti, nowMs + LOGOUT_REPLAY_TTL_MILLIS, nowMs, maxReplayEntries);
    } catch (RuntimeException e) {
      // Transient shared-store failure: retryable 5xx (still fail-closed) rather than
      // misclassifying a valid token as permanently invalid. The jti is never logged.
      log.debug("OIDC logout replay store unavailable: {}", e.getMessage());
      throw new PSSsoBackChannelLogoutUnavailableException(
          "OIDC logout replay store is unavailable");
    }
    if (outcome == IPSSsoStateStore.LogoutJtiInsertOutcome.AT_CAPACITY) {
      throw new PSSsoBackChannelLogoutUnavailableException(
          "OIDC logout replay cache is at capacity");
    }
    return outcome == IPSSsoStateStore.LogoutJtiInsertOutcome.INSERTED;
  }

  // ---------------------------------------------------------------- helpers

  static boolean isSafePostLogoutUri(String value) {
    if (StringUtils.isBlank(value) || value.length() > MAX_URL_LENGTH) {
      return false;
    }
    try {
      URI uri = new URI(value.trim());
      String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
      return ("http".equals(scheme) || "https".equals(scheme))
          && uri.getHost() != null
          && uri.getUserInfo() == null
          && uri.getRawFragment() == null;
    } catch (Exception e) {
      return false;
    }
  }

  static boolean isSameOrigin(String candidate, String issuer) {
    if (!SsoIdpConfigAdaptor.isSafeServiceUrl(candidate)) {
      return false;
    }
    try {
      URI a = new URI(candidate.trim());
      URI b = new URI(stripTrailingSlash(issuer));
      return a.getScheme().equalsIgnoreCase(b.getScheme())
          && a.getHost().equalsIgnoreCase(b.getHost())
          && effectivePort(a) == effectivePort(b);
    } catch (Exception e) {
      return false;
    }
  }

  private static int effectivePort(URI uri) {
    if (uri.getPort() != -1) {
      return uri.getPort();
    }
    return "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
  }

  static String stripTrailingSlash(String value) {
    String result = value;
    while (result.endsWith("/")) {
      result = result.substring(0, result.length() - 1);
    }
    return result;
  }

  static String urlEncode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }

  static String deflateAndBase64(String xml) {
    byte[] input = xml.getBytes(StandardCharsets.UTF_8);
    Deflater deflater = new Deflater(Deflater.DEFAULT_COMPRESSION, true);
    try {
      deflater.setInput(input);
      deflater.finish();
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[512];
      while (!deflater.finished()) {
        int count = deflater.deflate(buffer);
        out.write(buffer, 0, count);
      }
      return Base64.getEncoder().encodeToString(out.toByteArray());
    } finally {
      deflater.end();
    }
  }

  static String escapeXml(String value) {
    if (value == null) {
      return "";
    }
    StringBuilder out = new StringBuilder(value.length() + 16);
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      switch (c) {
        case '&' -> out.append("&amp;");
        case '<' -> out.append("&lt;");
        case '>' -> out.append("&gt;");
        case '"' -> out.append("&quot;");
        case '\'' -> out.append("&apos;");
        default -> out.append(c);
      }
    }
    return out.toString();
  }

  private static String randomToken(int bytes) {
    byte[] buf = new byte[bytes];
    RANDOM.nextBytes(buf);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(buf);
  }
}
