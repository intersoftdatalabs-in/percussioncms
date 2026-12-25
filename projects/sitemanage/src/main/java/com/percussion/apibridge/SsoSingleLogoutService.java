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

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.PSSsoSamlSpEndpoints;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.system.utils.PSSiteManageBean;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.Optional;
import java.util.zip.Deflater;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Provider Single Logout redirects (#8981): OIDC {@code end_session_endpoint} with
 * {@code id_token_hint} + {@code post_logout_redirect_uri}, and SAML redirect-binding
 * {@code LogoutRequest} to the configured SingleLogoutService URL. Every endpoint passes
 * the issuer-origin allowlist shared with the login flows ({@link
 * SsoIdpConfigAdaptor#isSafeServiceUrl} plus same-origin checks); any failure yields
 * {@link Optional#empty()} so local logout always completes.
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
  private static final String NAMEID_UNSPECIFIED =
      "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified";

  private final SsoIdpConfigAdaptor configAdaptor;
  private final HttpClient httpClient;
  private final Clock clock;

  @Autowired
  public SsoSingleLogoutService(SsoIdpConfigAdaptor configAdaptor) {
    this(configAdaptor, defaultHttpClient(), Clock.systemUTC());
  }

  /** Package-visible constructor for isolated tests (mock discovery server). */
  SsoSingleLogoutService(SsoIdpConfigAdaptor configAdaptor, HttpClient httpClient, Clock clock) {
    if (configAdaptor == null) {
      throw new IllegalArgumentException("configAdaptor may not be null");
    }
    this.configAdaptor = configAdaptor;
    this.httpClient = httpClient != null ? httpClient : defaultHttpClient();
    this.clock = clock != null ? clock : Clock.systemUTC();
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
        return buildSamlLogoutRedirect(cfg, identity, postLogoutRedirectUri.trim());
      }
      return buildOidcLogoutRedirect(cfg, identity, postLogoutRedirectUri.trim());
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
    String xml =
        buildSamlLogoutRequestXml(
            requestId, clock.instant().toString(), sloUrl, endpoints.entityId(), subject, sessionIndex);
    String encodedRequest = urlEncode(deflateAndBase64(xml));
    String separator = sloUrl.indexOf('?') >= 0 ? "&" : "?";
    return Optional.of(
        sloUrl
            + separator
            + "SAMLRequest="
            + encodedRequest
            + "&RelayState="
            + urlEncode(postLogoutRedirectUri));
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
      sb.append("<saml:NameID Format=\"")
          .append(NAMEID_UNSPECIFIED)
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
