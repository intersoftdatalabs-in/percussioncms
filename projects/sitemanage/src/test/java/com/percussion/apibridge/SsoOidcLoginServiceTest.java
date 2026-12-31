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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.util.Base64URL;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.rest.sso.SsoRoleSyncMode;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.services.auth.sso.PSSsoLoginException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoLoginResult;
import com.percussion.services.auth.sso.PSSsoLoginStart;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoProviderSummary;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * OIDC authorization-code + PKCE (S256) login service against a local mock IdP: discovery,
 * PKCE/state/nonce, token exchange, ID token signature/claim validation (iss, aud, exp, nbf,
 * nonce), SSRF endpoint allowlist, and claim-to-role mapping / JIT provisioning (#8979).
 */
@Tag("UnitTest")
class SsoOidcLoginServiceTest {

  private static final String CLIENT_ID = "percussion-qa";
  private static final String CLIENT_SECRET = "client-secret";
  private static final String REDIRECT_URI =
      "http://127.0.0.1:9993/Rhythmyx/auth/sso/corp/callback";

  private static final SsoIdpConfigAdaptor.SecretCipher FAKE_CIPHER =
      new SsoIdpConfigAdaptor.SecretCipher() {
        @Override
        public String encrypt(String plaintext) {
          return "ENCFAKE:"
              + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
        }

        @Override
        public String decrypt(String ciphertext) {
          if (ciphertext == null || !ciphertext.startsWith("ENCFAKE:")) {
            return null;
          }
          return new String(
              Base64.getDecoder().decode(ciphertext.substring("ENCFAKE:".length())),
              StandardCharsets.UTF_8);
        }
      };

  @TempDir Path tempDir;

  private AtomicReference<Path> registryFile;
  private SsoIdpConfigAdaptor configAdaptor;
  private FakeRoleDirectory directory;
  private MockIdp idp;
  private SsoOidcLoginService service;

  @BeforeEach
  void setUp() throws Exception {
    registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    configAdaptor = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    directory = new FakeRoleDirectory();
    idp = new MockIdp();
    service = new SsoOidcLoginService(configAdaptor, directory, SsoOidcLoginService.defaultHttpClient());
  }

  @AfterEach
  void tearDown() {
    if (idp != null) {
      idp.close();
    }
  }

  private ConcurrentMemoryAuditLogRepository auditRepo;

  @BeforeEach
  void setUpAuditCapture() {
    auditRepo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(auditRepo));
  }

  @AfterEach
  void resetAuditHolder() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private List<AuditRecord> recordsWithCode(String qualifiedCode) {
    return auditRepo.findAll().stream()
        .filter(r -> qualifiedCode.equals(r.code().qualifiedCode()))
        .toList();
  }

  // ------------------------------------------------------------------ helpers

  private SsoIdpConfig oidcBody(boolean jit, ClaimRoleMapping... mappings) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setDisplayName("Corp OIDC");
    body.setEnabled(true);
    body.setJitProvisioningEnabled(jit);
    body.setIssuer(idp.issuer);
    body.setClientId(CLIENT_ID);
    body.setClientSecret(CLIENT_SECRET);
    body.setClaimRoleMappings(Arrays.asList(mappings));
    return body;
  }

  private void saveProvider(String id, SsoIdpConfig body) {
    configAdaptor.saveConfig(id, body);
  }

  // ------------------------------------------------------------------ SP JWKS publication (#9512)

  @Test
  void buildSpJwksJsonPublishesSavedSigningCertificateWithoutEnablement() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody(false);
    body.setEnabled(false);
    body.setClientSecret(null);
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    body.setSigningCertificate(material.certificatePem());
    body.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    saveProvider("corp", body);

    // Registration precedes enablement: a disabled provider with a certificate still publishes.
    String jwks = service.buildSpJwksJson("corp");
    assertTrue(jwks.contains("\"kty\":\"RSA\""), jwks);
    assertFalse(jwks.contains(material.privateKeyPkcs8Pem()));
    assertFalse(jwks.contains("\"d\""), jwks);
  }

  @Test
  void buildSpJwksJsonPublishesStagedSecondaryAlongsidePrimary() throws Exception {
    // #9659: the public (no-sign-in) JWKS document matches the Admin document — both keys with
    // distinct kids — so JWKS-URI registrations trust the rollover key before promotion.
    KeyMaterial primary = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial secondary = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody(false);
    body.setEnabled(false);
    body.setClientSecret(null);
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    body.setSigningCertificate(primary.certificatePem());
    body.setSigningPrivateKey(primary.privateKeyPkcs8Pem());
    body.setSecondarySigningCertificate(secondary.certificatePem());
    body.setSecondarySigningPrivateKey(secondary.privateKeyPkcs8Pem());
    saveProvider("corp", body);

    String jwks = service.buildSpJwksJson("corp");
    assertEquals(
        SsoSpJwksPublisher.buildJwksJson(primary.certificatePem(), secondary.certificatePem()),
        jwks);
    assertEquals(2, jwks.split("\"kid\"", -1).length - 1, "two published kids expected: " + jwks);
    assertFalse(jwks.contains(secondary.privateKeyPkcs8Pem()));
    assertFalse(jwks.contains(primary.privateKeyPkcs8Pem()));
  }

  @Test
  void buildSpJwksJsonRejectsUnknownSamlAndCertlessProviders() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig pkjwt = oidcBody(false);
    pkjwt.setClientSecret(null);
    pkjwt.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    pkjwt.setSigningCertificate(material.certificatePem());
    pkjwt.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    saveProvider("corp", pkjwt);
    saveProvider("secret-only", oidcBody(false));

    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setType(SsoProviderType.SAML);
    saml.setEntityId("https://idp.example.com/saml");
    saml.setSsoServiceUrl("https://idp.example.com/saml/sso");
    saml.setIdpCertificate("MIICertIdp");
    saml.setSigningCertificate(material.certificatePem());
    saml.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    saveProvider("adfs", saml);

    PSSsoLoginException missing =
        assertThrows(PSSsoLoginException.class, () -> service.buildSpJwksJson("missing"));
    assertEquals(ErrorCode.PROVIDER_NOT_FOUND, missing.getErrorCode());

    PSSsoLoginException unsupported =
        assertThrows(PSSsoLoginException.class, () -> service.buildSpJwksJson("adfs"));
    assertEquals(ErrorCode.PROVIDER_UNSUPPORTED, unsupported.getErrorCode());

    PSSsoLoginException certless =
        assertThrows(PSSsoLoginException.class, () -> service.buildSpJwksJson("secret-only"));
    assertEquals(ErrorCode.CONFIG_ERROR, certless.getErrorCode());
  }

  private PSSsoLoginStart start() throws PSSsoLoginException {
    return service.startLogin("corp", REDIRECT_URI, "/cm/app/", "en-us");
  }

  private PSSsoLoginStart startWithMatchingNonce() throws Exception {
    PSSsoLoginStart start = start();
    idp.expectedNonce = start.state().nonce();
    return start;
  }

  private static String queryParam(String url, String name) {
    String query = URI.create(url).getRawQuery();
    assertNotNull(query, "URL has no query: " + url);
    for (String pair : query.split("&")) {
      int eq = pair.indexOf('=');
      if (eq > 0 && name.equals(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8))) {
        return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
      }
    }
    return null;
  }

  private static String s256(String verifier) throws Exception {
    return Base64URL.encode(
            MessageDigest.getInstance("SHA-256")
                .digest(verifier.getBytes(StandardCharsets.US_ASCII)))
        .toString();
  }



  // ------------------------------------------------------------------ discovery + start

  @Test
  void startLoginBuildsPkceS256AuthorizationUrlFromDiscovery() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));

    PSSsoLoginStart start =
        service.startLogin("corp", REDIRECT_URI, "/cm/app/spa.jsp?entry=home", "fr-fr");

    String url = start.authorizationUrl();
    assertTrue(url.startsWith(idp.issuer + "/authorize?"), url);
    assertEquals("code", queryParam(url, "response_type"));
    assertEquals(CLIENT_ID, queryParam(url, "client_id"));
    assertEquals(REDIRECT_URI, queryParam(url, "redirect_uri"));
    assertEquals("openid profile email", queryParam(url, "scope"));
    assertEquals("S256", queryParam(url, "code_challenge_method"));
    assertEquals(start.state().state(), queryParam(url, "state"));
    assertEquals(start.state().nonce(), queryParam(url, "nonce"));
    assertEquals(s256(start.state().codeVerifier()), queryParam(url, "code_challenge"));
    assertTrue(start.state().codeVerifier().length() >= 43);
    assertEquals("corp", start.state().providerId());
    assertEquals(REDIRECT_URI, start.state().redirectUri());
    assertEquals("/cm/app/spa.jsp?entry=home", start.state().postLoginRedirect());
    assertEquals("fr-fr", start.state().locale());
  }

  @Test
  void startLoginUsesConfiguredRedirectUriAndScopes() throws Exception {
    SsoIdpConfig body = oidcBody(true);
    body.setRedirectUri("https://cms.example.com/Rhythmyx/auth/sso/corp/callback");
    body.setScopes(List.of("profile", "groups"));
    saveProvider("corp", body);

    PSSsoLoginStart start = start();

    assertEquals(
        "https://cms.example.com/Rhythmyx/auth/sso/corp/callback",
        queryParam(start.authorizationUrl(), "redirect_uri"));
    assertEquals("openid profile groups", queryParam(start.authorizationUrl(), "scope"));
  }

  // ------------------------------------------------------- policy controls (#9318)

  @Test
  void startLoginOmitsPolicyParamsWhenUnconfigured() throws Exception {
    saveProvider("corp", oidcBody(true));

    PSSsoLoginStart start = start();

    assertNull(queryParam(start.authorizationUrl(), "prompt"));
    assertNull(queryParam(start.authorizationUrl(), "acr_values"));
    assertNull(queryParam(start.authorizationUrl(), "max_age"));
  }

  @Test
  void startLoginSendsConfiguredPromptAcrValuesAndMaxAge() throws Exception {
    SsoIdpConfig body = oidcBody(true);
    body.setPrompt("login consent");
    body.setAcrValues(List.of("phr", "urn:mace:incommon:iap:silver"));
    body.setMaxAge(300);
    saveProvider("corp", body);

    PSSsoLoginStart start = start();

    assertEquals("login consent", queryParam(start.authorizationUrl(), "prompt"));
    assertEquals(
        "phr urn:mace:incommon:iap:silver", queryParam(start.authorizationUrl(), "acr_values"));
    assertEquals("300", queryParam(start.authorizationUrl(), "max_age"));
  }

  private SsoIdpConfig policyBody() {
    SsoIdpConfig body =
        oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setRequiredAcrValues(List.of("phr"));
    body.setMaxAge(300);
    saveProvider("corp", body);
    return body;
  }

  private void setExtraClaim(String name, Object value) {
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put(name, value);
  }

  @Test
  void completeLoginAllowsSatisfiedAcrAndFreshAuthTime() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    idp.extraClaims.put("auth_time", System.currentTimeMillis() / 1000);
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
  }

  @Test
  void completeLoginRejectsMissingAcrWhenRequired() throws Exception {
    policyBody();
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on acr rejection");
  }

  @Test
  void completeLoginRejectsMismatchedAcrWhenRequired() throws Exception {
    policyBody();
    setExtraClaim("acr", "password");
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on acr rejection");
  }

  @Test
  void completeLoginRejectsStaleAuthTimeWhenMaxAgeConfigured() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    idp.extraClaims.put("auth_time", System.currentTimeMillis() / 1000 - 7200);
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on stale auth_time");
  }

  @Test
  void completeLoginRejectsMissingAuthTimeWhenMaxAgeConfigured() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on missing auth_time");
  }

  @Test
  void completeLoginRejectsMaxLongAuthTimeWhenMaxAgeConfigured() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    idp.extraClaims.put("auth_time", Long.MAX_VALUE);
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on absurd auth_time");
  }

  @Test
  void completeLoginRejectsFarFutureStringAuthTimeWhenMaxAgeConfigured() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    idp.extraClaims.put("auth_time", "4102444800"); // year 2100, far future but no overflow
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on far-future auth_time");
  }

  @Test
  void completeLoginRejectsOverflowingAuthTimeThatWrapsIntoWindow() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    long nowSeconds = System.currentTimeMillis() / 1000L;
    // (2^61 * 1000) is an exact multiple of 2^64, so before the fix the wrapped value
    // (nowSeconds + 2^61) * 1000L landed inside the acceptance window (#9387).
    idp.extraClaims.put("auth_time", nowSeconds + (1L << 61));
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on overflowed auth_time");
  }

  @Test
  void completeLoginRejectsAbsurdNegativeAuthTimeWhenMaxAgeConfigured() throws Exception {
    policyBody();
    setExtraClaim("acr", "phr");
    idp.extraClaims.put("auth_time", Long.MIN_VALUE);
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty(), "no session/JIT provisioning on negative auth_time");
  }

  @Test
  void discoveryRejectsIssuerMismatch() throws Exception {
    saveProvider("corp", oidcBody(true));
    idp.discoveryIssuerMismatch = true;

    PSSsoLoginException ex = assertThrows(PSSsoLoginException.class, this::start);
    assertEquals(ErrorCode.DISCOVERY_FAILED, ex.getErrorCode());
  }

  @Test
  void discoveryRejectsCrossOriginEndpointForSsrfAllowlist() throws Exception {
    saveProvider("corp", oidcBody(true));
    idp.crossOriginAuthorizationEndpoint = true;

    PSSsoLoginException ex = assertThrows(PSSsoLoginException.class, this::start);
    assertEquals(ErrorCode.DISCOVERY_FAILED, ex.getErrorCode());
  }

  @Test
  void explicitEndpointOverridesSkipDiscovery() throws Exception {
    idp.discoveryFails = true;
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setAuthorizationEndpoint(idp.issuer + "/authorize");
    body.setTokenEndpoint(idp.issuer + "/token");
    body.setJwksUri(idp.issuer + "/jwks");
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
  }

  @Test
  void explicitBasicOverrideWithExplicitEndpointsAgainstBasicOnlyTokenEndpoint() throws Exception {
    // #9056: all three endpoint overrides skip discovery, so no
    // token_endpoint_auth_methods_supported is ever read; the explicit
    // client_secret_basic override must still authenticate against a basic-only IdP.
    idp.discoveryFails = true;
    idp.acceptedTokenAuthMethod = "client_secret_basic";
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setAuthorizationEndpoint(idp.issuer + "/authorize");
    body.setTokenEndpoint(idp.issuer + "/token");
    body.setJwksUri(idp.issuer + "/jwks");
    body.setTokenEndpointAuthMethod("client_secret_basic");
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertNotNull(idp.lastAuthorizationHeader);
    assertTrue(idp.lastAuthorizationHeader.startsWith("Basic "));
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
  }

  @Test
  void explicitBasicOverrideWinsOverDiscoveryAdvertisedPost() throws Exception {
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC);
    saveProvider("corp", body);
    idp.discoveryTokenAuthMethods = List.of("client_secret_post");
    idp.acceptedTokenAuthMethod = "client_secret_basic";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertTrue(idp.lastAuthorizationHeader.startsWith("Basic "));
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
  }

  @Test
  void explicitBasicOverrideWithOmittedDiscoveryMetadata() throws Exception {
    // Discovery is fetched but omits token_endpoint_auth_methods_supported; the explicit
    // basic override (not the auto post fallback) must reach the basic-only endpoint.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setTokenEndpointAuthMethod("client_secret_basic");
    saveProvider("corp", body);
    idp.discoveryTokenAuthMethods = null;
    idp.acceptedTokenAuthMethod = "client_secret_basic";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertTrue(idp.lastAuthorizationHeader.startsWith("Basic "));
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
  }

  @Test
  void explicitPostOverrideWinsOverDiscoveryBasicOnly() throws Exception {
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_POST);
    saveProvider("corp", body);
    idp.discoveryTokenAuthMethods = List.of("client_secret_basic");
    idp.acceptedTokenAuthMethod = "client_secret_post";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
    assertNull(idp.lastAuthorizationHeader);
  }

  @Test
  void autoWithOmittedDiscoveryMetadataKeepsPostFallback() throws Exception {
    // #9056 decision: auto + omitted metadata keeps the documented client_secret_post
    // fallback (backward compatibility with explicit-endpoint providers); basic-only
    // IdPs in this situation set the explicit client_secret_basic override instead.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO);
    saveProvider("corp", body);
    idp.discoveryTokenAuthMethods = null;
    idp.acceptedTokenAuthMethod = "client_secret_post";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
    assertNull(idp.lastAuthorizationHeader);
  }

  @Test
  void unsupportedConfiguredTokenAuthMethodFailsClosed() throws Exception {
    // Save-time validation rejects unknown methods and registry reads normalize them
    // to auto, so exercise the fail-closed service branch with a stub adaptor that
    // returns an unrecognized configured value directly (#9056). private_key_jwt is
    // recognized since #9361, but without a signing keypair it still fails closed here.
    idp.discoveryFails = true;
    SsoIdpConfig stubCfg = oidcBody(true);
    stubCfg.setId("corp");
    stubCfg.setAuthorizationEndpoint(idp.issuer + "/authorize");
    stubCfg.setTokenEndpoint(idp.issuer + "/token");
    stubCfg.setJwksUri(idp.issuer + "/jwks");
    stubCfg.setClientSecretConfigured(true);
    stubCfg.setTokenEndpointAuthMethod("private_key_jwt");
    SsoIdpConfigAdaptor stubAdaptor =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER) {
          @Override
          public Optional<SsoIdpConfig> findConfigForLogin(String id) {
            return Optional.of(stubCfg);
          }
        };
    SsoOidcLoginService stubService =
        new SsoOidcLoginService(stubAdaptor, directory, SsoOidcLoginService.defaultHttpClient());

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> stubService.startLogin("corp", REDIRECT_URI, "/cm/app/", "en-us"));
    assertEquals(ErrorCode.CONFIG_ERROR, ex.getErrorCode());
  }

  // ------------------------------------------------------------------ happy paths

  @Test
  void completeLoginValidatesTokenAndProvisionsJitUser() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertTrue(idp.sawPkceVerifier);
    assertEquals(start.state().codeVerifier(), idp.lastCodeVerifier);
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
    assertEquals(REDIRECT_URI, idp.lastRedirectUri);
    assertEquals("oidc-editor", directory.roles.keySet().iterator().next());
    assertEquals(Set.of("Editor"), directory.roles.get("oidc-editor"));
    assertEquals("oidc-editor@example.com", directory.emails.get("oidc-editor"));
    assertTrue(directory.setRolesCalls > 0);
  }

  @Test
  void completeLoginUsesClientSecretBasicWhenTokenEndpointRejectsBodyCredentials() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.discoveryTokenAuthMethods = List.of("client_secret_basic");
    idp.acceptedTokenAuthMethod = "client_secret_basic";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertNotNull(idp.lastAuthorizationHeader);
    assertTrue(idp.lastAuthorizationHeader.startsWith("Basic "));
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
  }

  @Test
  void clientSecretBasicFormEncodesCredentials() throws Exception {
    String secret = "s3cr3t+/= value";
    idp.expectedClientSecret = secret;
    idp.discoveryTokenAuthMethods = List.of("client_secret_basic");
    idp.acceptedTokenAuthMethod = "client_secret_basic";
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setClientSecret(secret);
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(secret, idp.lastClientSecret);
  }

  @Test
  void clientSecretPostStaysPreferredWhenDiscoveryAdvertisesBoth() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.discoveryTokenAuthMethods = List.of("client_secret_basic", "client_secret_post");
    idp.acceptedTokenAuthMethod = "client_secret_post";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(CLIENT_SECRET, idp.lastClientSecret);
    assertNull(idp.lastAuthorizationHeader);
  }

  @Test
  void unsupportedDiscoveryTokenAuthMethodFailsClosed() throws Exception {
    // private_key_jwt is supported since #9361, but only with a configured SP signing
    // keypair; this provider has a client secret and no keypair, so it still fails closed.
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.discoveryTokenAuthMethods = List.of("private_key_jwt");

    PSSsoLoginException ex = assertThrows(PSSsoLoginException.class, this::start);
    assertEquals(ErrorCode.CONFIG_ERROR, ex.getErrorCode());
  }

  @Test
  void explicitPrivateKeyJwtExchangesCodeWithSignedAssertionAndNoSecret() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setClientSecret(null);
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    body.setSigningCertificate(material.certificatePem());
    body.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    saveProvider("corp", body);
    idp.discoveryTokenAuthMethods = List.of("private_key_jwt");
    idp.acceptedTokenAuthMethod = "private_key_jwt";
    idp.clientAssertionPublicKey =
        SamlSpSigner.parseX509Certificate(material.certificatePem()).getPublicKey();

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertTrue(idp.sawPkceVerifier);
    // No shared-secret credential was sent in any form.
    assertNull(idp.lastClientSecret);
    assertNull(idp.lastAuthorizationHeader);
    assertEquals(
        "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", idp.lastClientAssertionType);
    assertNotNull(idp.lastClientAssertion);
    assertTrue(idp.lastClientAssertionSignatureValid);
    JWTClaimsSet assertion = idp.lastClientAssertionClaims;
    assertNotNull(assertion);
    assertEquals(CLIENT_ID, assertion.getIssuer());
    assertEquals(CLIENT_ID, assertion.getSubject());
    assertEquals(idp.issuer + "/token", assertion.getAudience().iterator().next());
    assertNotNull(assertion.getJWTID());
    long lifetimeSeconds =
        (assertion.getExpirationTime().getTime() - assertion.getIssueTime().getTime()) / 1000;
    assertEquals(120L, lifetimeSeconds);
  }

  @Test
  void autoSelectsPrivateKeyJwtWhenOnlyAdvertisedAndKeypairConfigured() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setClientSecret(null);
    body.setSigningCertificate(material.certificatePem());
    body.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    saveProvider("corp", body);
    idp.discoveryTokenAuthMethods = List.of("private_key_jwt");
    idp.acceptedTokenAuthMethod = "private_key_jwt";
    idp.clientAssertionPublicKey =
        SamlSpSigner.parseX509Certificate(material.certificatePem()).getPublicKey();

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertTrue(idp.lastClientAssertionSignatureValid);
    assertNull(idp.lastClientSecret);
  }

  @Test
  void privateKeyJwtWithMismatchedSigningPairFailsClosedAtExchange() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial other = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setClientSecret(null);
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    body.setSigningCertificate(material.certificatePem());
    // Key does not match the certificate: save-time presence checks pass, signing must not.
    body.setSigningPrivateKey(other.privateKeyPkcs8Pem());
    saveProvider("corp", body);
    idp.acceptedTokenAuthMethod = "private_key_jwt";
    idp.clientAssertionPublicKey =
        SamlSpSigner.parseX509Certificate(material.certificatePem()).getPublicKey();

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.CONFIG_ERROR, ex.getErrorCode());
    assertNull(idp.lastClientAssertion, "no assertion may be sent with an unusable keypair");
  }

  @Test
  void malformedDiscoveryTokenAuthMethodsFailsClosed() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.malformedDiscoveryTokenAuthMethods = true;

    PSSsoLoginException ex = assertThrows(PSSsoLoginException.class, this::start);
    assertEquals(ErrorCode.DISCOVERY_FAILED, ex.getErrorCode());
  }

  @Test
  void preProvisionedUserKeepsExistingRolesAndGainsMappedRoles() throws Exception {
    directory.roles.put("oidc-admin", new LinkedHashSet<>(List.of("Admin")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-admin");
    saveProvider("corp", oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor")));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-admin", result.userName());
    assertEquals(List.of("Admin", "Editor"), result.roles());
    assertEquals(Set.of("Admin", "Editor"), directory.roles.get("oidc-admin"));
  }

  @Test
  void jitProvisioningEmitsSsoAuditEventWithoutSecrets() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();

    service.completeLogin("corp", "good-code-1", start.state());

    List<AuditRecord> jit = recordsWithCode("SSO-2007");
    assertEquals(1, jit.size());
    assertEquals("oidc-editor", jit.get(0).actor().orElseThrow());
    assertEquals("oidc-editor", jit.get(0).target().orElseThrow());
    String detail = jit.get(0).attributes().get("detail");
    assertTrue(detail.contains("provider=corp"));
    assertTrue(detail.contains("source=oidc"));
    assertTrue(detail.contains("Editor"));
    for (AuditRecord record : auditRepo.findAll()) {
      String text = record.formattedLine() + record.logMessage() + record.attributes();
      assertFalse(text.contains(CLIENT_SECRET), "client secret must never be audited");
      assertFalse(text.contains("good-code-1"), "authorization code must never be audited");
    }
  }

  @Test
  void claimDrivenRoleSyncEmitsSsoAuditEvent() throws Exception {
    directory.roles.put("oidc-admin", new LinkedHashSet<>(List.of("Admin")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-admin");
    saveProvider("corp", oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor")));

    PSSsoLoginStart start = startWithMatchingNonce();
    service.completeLogin("corp", "good-code-1", start.state());

    List<AuditRecord> synced = recordsWithCode("SSO-2008");
    assertEquals(1, synced.size());
    assertEquals("oidc-admin", synced.get(0).target().orElseThrow());
    String detail = synced.get(0).attributes().get("detail");
    assertTrue(detail.contains("source=oidc"));
    assertTrue(detail.contains("added=[Editor]"), detail);
    assertTrue(detail.contains("removed=[]"), detail);
    assertTrue(recordsWithCode("SSO-2007").isEmpty(), "pre-provisioned user is not JIT");
  }

  @Test
  void existingUserWithoutMappedRolesKeepsExistingRoles() throws Exception {
    directory.roles.put("oidc-admin", new LinkedHashSet<>(List.of("Admin")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-admin");
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals(List.of("Admin"), result.roles());
    assertEquals(0, directory.setRolesCalls);
  }


  @Test
  void jitProvisioningStoresDisplayNameFromNameClaim() throws Exception {
    // #9316 parity with SAML JIT: the OIDC `name` claim populates displayName on JIT creation.
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("name", "Alice Example");
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals("Alice Example", directory.displayNames.get("oidc-editor"));
  }

  @Test
  void jitProvisioningSkipsBlankDisplayName() throws Exception {
    // #9316: a blank `name` claim stores nothing (never an empty displayName attribute).
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("name", "   ");
    PSSsoLoginStart start = startWithMatchingNonce();

    service.completeLogin("corp", "good-code-1", start.state());

    assertFalse(directory.displayNames.containsKey("oidc-editor"));
  }

  @Test
  void authoritativeSyncRevokesMappedRoleButKeepsLocalAndAdminRoles() throws Exception {
    // #9316: Editor is SSO-managed and still asserted (kept); Contributor is SSO-managed and
    // no longer asserted (revoked); Admin (protected) and Default (not mapped here) survive.
    directory.roles.put(
        "oidc-editor", new LinkedHashSet<>(List.of("Admin", "Editor", "Contributor", "Default")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-editor");
    SsoIdpConfig body =
        oidcBody(
            false,
            new ClaimRoleMapping("groups", "qa-editors", "Editor"),
            new ClaimRoleMapping("groups", "qa-contributors", "Contributor"));
    body.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals(List.of("Admin", "Default", "Editor"), result.roles());
    assertEquals(
        Set.of("Admin", "Editor", "Default"), directory.roles.get("oidc-editor"));
  }

  @Test
  void authoritativeSyncNeverRevokesProtectedAdminRole() throws Exception {
    // #9316 guardrail: even when Admin itself is a mapped role and the IdP no longer asserts
    // it, authoritative sync preserves the protected local Admin role.
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Admin")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-editor");
    idp.extraClaims.put("groups", List.of("someone-else"));
    SsoIdpConfig body =
        oidcBody(false, new ClaimRoleMapping("groups", "qa-admins", "Admin"));
    body.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals(List.of("Admin"), result.roles());
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void authoritativeSyncThatWouldLeaveAccountRolelessIsDeniedWithoutPersisting() throws Exception {
    // #9316 guardrail: removing the user from every mapped group must not persist an empty
    // role set; sign-in is denied NO_ROLES and the stored roles are left untouched.
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-editor");
    idp.extraClaims.put("groups", List.of("someone-else"));
    SsoIdpConfig body =
        oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.NO_ROLES, ex.getErrorCode());
    assertEquals(Set.of("Editor"), directory.roles.get("oidc-editor"));
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void additiveSyncKeepsMappedRolesWhenIdpGroupRemoved() throws Exception {
    // #9316: ADDITIVE is the default and stays unchanged — a removed IdP group never revokes.
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "oidc-editor");
    idp.extraClaims.put("groups", List.of("someone-else"));
    saveProvider(
        "corp", oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor")));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals(List.of("Editor"), result.roles());
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void mapsRolesClaimArrayAndIgnoresUnknownCmsRoles() throws Exception {
    saveProvider(
        "corp",
        oidcBody(
            true,
            new ClaimRoleMapping("groups", "", "Editor"),
            new ClaimRoleMapping("roles", "writer", "Contributor"),
            new ClaimRoleMapping("groups", "qa-editors", "GhostRole")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("groups", List.of("qa-editors"));
    idp.extraClaims.put("roles", List.of("writer"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals(List.of("Editor", "Contributor"), result.roles());
  }

  @Test
  void userNameFallsBackToVerifiedEmailThenSub() throws Exception {
    directory.roles.put("oidc-user@example.com", new LinkedHashSet<>(List.of("Contributor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "bad name with spaces");
    idp.extraClaims.put("email", "oidc-user@example.com");
    idp.extraClaims.put("email_verified", Boolean.TRUE);
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-user@example.com", result.userName());
    assertEquals(List.of("Contributor"), result.roles());
  }

  @Test
  void linkedSubjectResolvesToLinkedUserAndExposesSubjectAndIdToken() throws Exception {
    // #8981: an explicit (provider, sub) link wins over claim-derived names.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link("corp", "OIDC", "sub-123", "linked-user");
    directory.roles.put("linked-user", new LinkedHashSet<>(List.of("Editor")));
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Contributor")));
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("linked-user", result.userName());
    assertEquals("sub-123", result.subject());
    assertNotNull(result.idTokenHint(), "validated ID token is kept for SLO id_token_hint");
    assertFalse(result.idTokenHint().isBlank());
  }

  @Test
  void verifiedEmailSignInAutoLinksSubjectToResolvedUser() throws Exception {
    // #8981: email_verified=true (default mock claims) records a link for the subject.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Editor")));
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals("oidc-editor", links.resolveLinkedUserName("corp", "sub-123").orElseThrow());
  }

  @Test
  void unverifiedEmailSignInDoesNotAutoLink() throws Exception {
    // #8981: unverified email ownership must never create an account link.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Editor")));
    idp.extraClaims = new LinkedHashMap<>(Map.of("email_verified", Boolean.FALSE));
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertTrue(links.findLink("corp", "sub-123").isEmpty());
  }

  @Test
  void linkedOpaqueSubjectResolvesToLinkedUserAndExposesSubject() throws Exception {
    // #9417: OIDC subs are opaque pairwise identifiers and need not be CMS user names. A
    // bounded opaque sub (here with base64 '=' padding, outside the CMS user-name pattern)
    // resolves through its explicit account link — mirroring the SAML #9354 fix — and wins
    // over the claim-derived preferred name. JIT is off, so only the link admits sign-in.
    String opaqueSubject = "YWxpY2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link("corp", "OIDC", opaqueSubject, "linked-user");
    directory.roles.put("linked-user", new LinkedHashSet<>(List.of("Editor")));
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Contributor")));
    idp.extraClaims = new LinkedHashMap<>(Map.of("sub", opaqueSubject));
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("linked-user", result.userName());
    assertEquals(opaqueSubject, result.subject());
    assertEquals(List.of("Editor"), result.roles());
  }

  @Test
  void unlinkedOpaqueSubjectIsRejectedWithoutJitProvisioning() throws Exception {
    // #9417: with no account link, no linking handshake, and no other usable claim naming a
    // CMS user (preferred_username unusable, email unverified), the opaque sub must not
    // become a JIT account name even when JIT provisioning is enabled — sign-in is denied
    // cleanly before any provisioning or linking occurs.
    String opaqueSubject = "YWxpY2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("sub", opaqueSubject);
    idp.extraClaims.put("preferred_username", "bad name with spaces");
    idp.extraClaims.put("email", "oidc-editor@example.com");
    idp.extraClaims.put("email_verified", Boolean.FALSE);
    saveProvider(
        "corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.PROVISIONING_DENIED, ex.getErrorCode());
    assertEquals(0, directory.setRolesCalls);
    assertFalse(directory.roles.containsKey(opaqueSubject));
    assertTrue(links.findLink("corp", opaqueSubject).isEmpty());
  }

  @Test
  void linkingHandshakeResolvesOpaqueSubjectToLinkingUserAndEnrollsLink() throws Exception {
    // #9417: profile linking is how an opaque sub first becomes linked — the pending state
    // carries the already-authenticated CMS user, so the validated opaque subject resolves
    // to that user and completion records the link. email_verified is false here, proving
    // enrollment comes from the linking handshake, not the verified-email auto-link path;
    // JIT is off for the plain-login path, so the linking state — not provisioning and not
    // the claim-mapped preferred_username account (which has no CMS roles) — admits sign-in.
    String opaqueSubject = "YWxpY2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    directory.roles.put("linked-user", new LinkedHashSet<>(List.of("Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("sub", opaqueSubject);
    idp.extraClaims.put("email_verified", Boolean.FALSE);
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start =
        service.startLogin("corp", REDIRECT_URI, "/cm/app/", "en-us", "linked-user");
    idp.expectedNonce = start.state().nonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("linked-user", result.userName());
    assertEquals(opaqueSubject, result.subject());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals("linked-user", links.resolveLinkedUserName("corp", opaqueSubject).orElseThrow());
  }

  @Test
  void opaqueSubjectIsPreservedAndAutoLinkedOnVerifiedEmailSignIn() throws Exception {
    // #9417: an unlinked opaque sub still signs in through the normal claim chain when a
    // usable preferred name / verified email selects the account; the bounded opaque subject
    // is exposed on the result (back-channel logout / SLO identity) and auto-linked on the
    // verified-email path instead of being dropped as unusable.
    String opaqueSubject = "YWxpY2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    directory.roles.put("oidc-editor", new LinkedHashSet<>(List.of("Editor")));
    idp.extraClaims = new LinkedHashMap<>(Map.of("sub", opaqueSubject));
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(opaqueSubject, result.subject());
    assertEquals("oidc-editor", links.resolveLinkedUserName("corp", opaqueSubject).orElseThrow());
  }

  @Test
  void unverifiedEmailClaimDoesNotMatchExistingAccountAndFallsThroughToSub() throws Exception {
    // Regression (#8979 Erlang P1): an unverified email naming a pre-provisioned account must not
    // authenticate as that account (even with JIT off); the login falls through to sub.
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    directory.roles.put("subuser", new LinkedHashSet<>(List.of("Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "bad name with spaces");
    idp.extraClaims.put("email", "victim@example.com");
    idp.extraClaims.put("email_verified", Boolean.FALSE);
    idp.extraClaims.put("sub", "subuser");
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("subuser", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(Set.of("Contributor"), directory.roles.get("victim@example.com"));
  }

  @Test
  void missingEmailVerifiedClaimDoesNotMatchExistingAccount() throws Exception {
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "bad name with spaces");
    idp.extraClaims.put("email", "victim@example.com");
    idp.extraClaims.put("email_verified", null);
    idp.extraClaims.put("sub", "unknown-subject");
    saveProvider("corp", oidcBody(false));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));
    // Falls through to the unknown sub, which has no account and JIT is off.
    assertEquals(ErrorCode.PROVISIONING_DENIED, ex.getErrorCode());
    assertEquals(0, directory.setRolesCalls);
    assertEquals(Set.of("Contributor"), directory.roles.get("victim@example.com"));
  }

  @Test
  void jitUserDoesNotStoreUnverifiedEmail() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "jit-user");
    idp.extraClaims.put("email", "jit-user@example.com");
    idp.extraClaims.put("email_verified", Boolean.FALSE);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("jit-user", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertFalse(directory.emails.containsKey("jit-user"));
  }

  @Test
  void configuredUsernameAndEmailClaimsWinOverDefaults() throws Exception {
    // #9241: upn/mail overrides take precedence over preferred_username/email at sign-in.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUsernameClaim("upn");
    body.setEmailClaim("mail");
    saveProvider("corp", body);
    idp.extraClaims.put("upn", "custom.user");
    idp.extraClaims.put("mail", "custom.user@example.com");

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("custom.user", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    // The verified mail claim is stored on the JIT account, not the default email claim.
    assertEquals("custom.user@example.com", directory.emails.get("custom.user"));
  }

  @Test
  void absentConfiguredUsernameClaimFallsThroughToPreferredUsername() throws Exception {
    // #9241: a configured username claim that the IdP did not assert does not break sign-in;
    // resolution falls through to the historical default chain.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUsernameClaim("upn");
    saveProvider("corp", body);
    idp.extraClaims.put("preferred_username", "fallback.user");

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("fallback.user", result.userName());
    assertEquals(List.of("Editor"), result.roles());
  }

  @Test
  void usernameClaimPointedAtEmailStillRequiresVerifiedEmail() throws Exception {
    // Codex P1 (#9241): usernameClaim=email must not bypass the verified-email safeguard —
    // an unverified email address must never select the default mock account (oidc-editor).
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUsernameClaim("email");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "bad name with spaces");
    idp.extraClaims.put("email", "victim@example.com");
    idp.extraClaims.put("email_verified", Boolean.FALSE);
    idp.extraClaims.put("groups", List.of("qa-editors"));
    directory.roles.put("victim@example.com", java.util.Set.of("Contributor"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    // Falls through to sub (the mock IdP subject), never the unverified email account.
    assertEquals("sub-123", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(Set.of("Contributor"), directory.roles.get("victim@example.com"));
  }

  // ------------------------------------------------------------------ UserInfo fallback (#9274)

  @Test
  void userInfoFallbackEnrichesClaimsMissingFromIdToken() throws Exception {
    // The ID token carries none of preferred_username/email/groups; UserInfo serves all three
    // (with email_verified=true) for the same subject.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", null);
    idp.extraClaims.put("email", null);
    idp.extraClaims.put("email_verified", null);
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("preferred_username", "userinfo-user");
    idp.userInfoClaims.put("email", "userinfo-user@example.com");
    idp.userInfoClaims.put("email_verified", Boolean.TRUE);
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("userinfo-user", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals("sub-123", result.subject());
    assertEquals("userinfo-user@example.com", directory.emails.get("userinfo-user"));
    assertEquals(1, idp.userInfoFetches.get());
    assertEquals("Bearer access-token", idp.lastUserInfoAuthorization);
  }

  @Test
  void userInfoFallbackUsesDiscoveredEndpointWhenNoneConfigured() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.advertiseUserInfoEndpoint = true;
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoFallbackNotCalledWhenIdTokenHasRequiredClaims() throws Exception {
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(0, idp.userInfoFetches.get(), "complete ID token must not call UserInfo");
    assertNull(idp.lastUserInfoAuthorization);
  }

  @Test
  void userInfoSubjectMismatchRejectsSignIn() throws Exception {
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-999");
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
    assertFalse(ex.getMessage().contains("access-token"), "access token must never leak");
    assertEquals(1, idp.userInfoFetches.get());
    assertTrue(directory.roles.isEmpty(), "mismatched UserInfo claims must never provision");
  }

  @Test
  void userInfoNon2xxDegradesToIdTokenClaims() throws Exception {
    // Email is missing (the trigger) but username/groups are complete, so a UserInfo 500 must
    // degrade to the ID-token claims alone and sign-in still succeeds without an email.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("email", null);
    idp.userInfoStatus = 500;

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(1, idp.userInfoFetches.get());
    assertFalse(directory.emails.containsKey("oidc-editor"));
  }

  @Test
  void userInfoStalledBodyDegradesToIdTokenClaims() throws Exception {
    // Headers arrive but the body stalls past the read deadline: same graceful degradation.
    service =
        new SsoOidcLoginService(
            configAdaptor,
            directory,
            SsoOidcLoginService.defaultHttpClient(),
            Duration.ofMillis(500));
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("email", null);
    idp.stallUserInfoBody = true;

    PSSsoLoginStart start = startWithMatchingNonce();
    long startNanos = System.nanoTime();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());
    long elapsedMillis = (System.nanoTime() - startNanos) / 1_000_000L;

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(1, idp.userInfoFetches.get());
    assertTrue(elapsedMillis < 5_000L, "stalled UserInfo read took too long: " + elapsedMillis);
  }

  @Test
  void userInfoIdTokenValuesWinOverUserInfoValues() throws Exception {
    // Only groups are missing; UserInfo also asserts a different username/email. The verified
    // ID token's values must win — UserInfo only fills what the ID token lacks.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("preferred_username", "userinfo-user");
    idp.userInfoClaims.put("email", "userinfo-user@example.com");
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals("oidc-editor@example.com", directory.emails.get("oidc-editor"));
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoEmailVerifiedForMatchingEmailMergesAndResolvesAccount() throws Exception {
    // The ID token asserts the email but not email_verified; UserInfo verifies that identical
    // address, so the verification flag merges and the verified-email resolution applies.
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    SsoIdpConfig body = oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", null);
    idp.extraClaims.put("email", "victim@example.com");
    idp.extraClaims.put("email_verified", null);
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("email", "victim@example.com");
    idp.userInfoClaims.put("email_verified", Boolean.TRUE);
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("victim@example.com", result.userName());
    assertEquals(List.of("Contributor", "Editor"), result.roles());
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoEmailVerifiedForDifferentEmailIsNotMerged() throws Exception {
    // Codex P1 regression (#9274): UserInfo verifies a DIFFERENT email than the ID token's.
    // Importing email_verified=true would falsely mark the retained unverified address as
    // verified and could select its existing account — sign-in must fall through to sub.
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    directory.roles.put("sub-123", new LinkedHashSet<>(List.of("Editor")));
    SsoIdpConfig body = oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", null);
    idp.extraClaims.put("email", "victim@example.com");
    idp.extraClaims.put("email_verified", null);
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("email", "other@example.com");
    idp.userInfoClaims.put("email_verified", Boolean.TRUE);
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("sub-123", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(Set.of("Contributor"), directory.roles.get("victim@example.com"));
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoEmailDoesNotInheritUnboundIdTokenVerification() throws Exception {
    // Codex P1 regression (#9274), mirror direction: the ID token asserts email_verified=true
    // but NO email; UserInfo supplies an explicitly unverified email. Filling that address must
    // not pair it with the ID token's unbound true flag — sign-in falls through to sub.
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    directory.roles.put("sub-123", new LinkedHashSet<>(List.of("Editor")));
    SsoIdpConfig body = oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", null);
    idp.extraClaims.put("email", null);
    idp.extraClaims.put("email_verified", Boolean.TRUE);
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("email", "victim@example.com");
    idp.userInfoClaims.put("email_verified", Boolean.FALSE);
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("sub-123", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(Set.of("Contributor"), directory.roles.get("victim@example.com"));
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoEmailMergesWhenUserInfoVerifiesItAndIdTokenFlagIsUnbound() throws Exception {
    // Same unbound ID-token flag, but UserInfo supplies the pair (address + verified=true):
    // the address merges consistently and verified-email resolution applies.
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    SsoIdpConfig body = oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", null);
    idp.extraClaims.put("email", null);
    idp.extraClaims.put("email_verified", Boolean.TRUE);
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("email", "victim@example.com");
    idp.userInfoClaims.put("email_verified", Boolean.TRUE);
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("victim@example.com", result.userName());
    assertEquals(List.of("Contributor", "Editor"), result.roles());
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoInvalidAccessTokenHeaderDegradesToIdTokenClaims() throws Exception {
    // Codex P2 regression (#9274): a header-invalid access token must degrade to the ID-token
    // claims instead of aborting an otherwise valid sign-in during request construction.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("email", null);
    idp.accessToken = "bad\ntoken";

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("oidc-editor", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(0, idp.userInfoFetches.get(), "invalid header value must never be sent");
  }

  @Test
  void userInfoStandardEmailDoesNotInheritVerificationWhenEmailClaimIsCustom() throws Exception {
    // Codex P1 regression (#9274 round 3): emailClaim=mail but usernameClaim=email, so username
    // resolution consumes the standard email claim. The ID token's unbound email_verified=true
    // must not verify a UserInfo standard email that UserInfo itself marks unverified.
    directory.roles.put("victim@example.com", new LinkedHashSet<>(List.of("Contributor")));
    directory.roles.put("sub-123", new LinkedHashSet<>(List.of("Editor")));
    SsoIdpConfig body = oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUsernameClaim("email");
    body.setEmailClaim("mail");
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", null);
    idp.extraClaims.put("email", null);
    idp.extraClaims.put("email_verified", Boolean.TRUE);
    idp.extraClaims.put("groups", null);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("email", "victim@example.com");
    idp.userInfoClaims.put("email_verified", Boolean.FALSE);
    idp.userInfoClaims.put("groups", List.of("qa-editors"));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("sub-123", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(Set.of("Contributor"), directory.roles.get("victim@example.com"));
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void userInfoFallbackFetchesMissingConfiguredUsernameDespiteFallbackName() throws Exception {
    // Codex P2 regression (#9274 round 3): usernameClaim=upn is absent from the ID token while
    // preferred_username (the fallback mock account) is present. The configured claim outranks
    // the fallback, so UserInfo must be fetched and its upn must select the account.
    SsoIdpConfig body = oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor"));
    body.setUsernameClaim("upn");
    body.setUserInfoEndpoint(idp.issuer + "/userinfo");
    saveProvider("corp", body);
    idp.userInfoClaims = new LinkedHashMap<>();
    idp.userInfoClaims.put("sub", "sub-123");
    idp.userInfoClaims.put("upn", "custom.user");

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("custom.user", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(1, idp.userInfoFetches.get());
  }

  @Test
  void stalledDiscoveryBodyReadTimesOut() throws Exception {
    // Regression (#8979 Erlang P2): response headers followed by a stalled body must fail at the
    // body-read deadline instead of pinning the caller thread (short test deadline injected).
    service =
        new SsoOidcLoginService(
            configAdaptor, directory, SsoOidcLoginService.defaultHttpClient(), Duration.ofMillis(500));
    saveProvider("corp", oidcBody(true));
    idp.stallDiscoveryBody = true;

    long startNanos = System.nanoTime();
    PSSsoLoginException ex = assertThrows(PSSsoLoginException.class, this::start);
    long elapsedMillis = (System.nanoTime() - startNanos) / 1_000_000L;

    assertEquals(ErrorCode.DISCOVERY_FAILED, ex.getErrorCode());
    assertTrue(elapsedMillis < 5_000L, "stalled discovery read took too long: " + elapsedMillis + "ms");
  }

  @Test
  void oversizedDiscoveryBodyIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true));
    idp.oversizedDiscoveryBody = true;

    PSSsoLoginException ex = assertThrows(PSSsoLoginException.class, this::start);
    assertEquals(ErrorCode.DISCOVERY_FAILED, ex.getErrorCode());
  }

  // ------------------------------------------------------------------ rejections

  @Test
  void expiredPendingStateIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true));
    PSSsoLoginStart start = start();
    PSSsoLoginState state = start.state();
    PSSsoLoginState stale =
        new PSSsoLoginState(
            state.providerId(),
            state.state(),
            state.nonce(),
            state.codeVerifier(),
            state.redirectUri(),
            state.postLoginRedirect(),
            state.locale(),
            System.currentTimeMillis() - 11L * 60L * 1000L);

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", stale));
    assertEquals(ErrorCode.INVALID_STATE, ex.getErrorCode());
  }

  @Test
  void providerMismatchStateIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true));
    PSSsoLoginStart start = start();
    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class, () -> service.completeLogin("other", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_STATE, ex.getErrorCode());
  }

  @Test
  void invalidNonceIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = start();
    idp.expectedNonce = "differentNonce0123456789ABCDEFGHIJ";

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_NONCE, ex.getErrorCode());
    assertFalse(directory.roles.containsKey("oidc-editor"));
  }

  @Test
  void invalidSignatureFromDifferentKeyWithSameKidIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.signWith = new RSAKeyGenerator(2048).keyID("kid-1").generate();

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_SIGNATURE, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty());
  }

  @Test
  void unknownSigningKidIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.signWith = new RSAKeyGenerator(2048).keyID("other-kid").generate();

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_SIGNATURE, ex.getErrorCode());
  }

  @Test
  void invalidIssuerIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.issuerClaimOverride = "http://127.0.0.1:9/evil";

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_ISSUER, ex.getErrorCode());
  }

  @Test
  void invalidAudienceIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.audienceClaim = "another-client";

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_AUDIENCE, ex.getErrorCode());
  }

  @Test
  void expiredIdTokenIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.expOffsetMillis = -10L * 60L * 1000L;

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.EXPIRED_TOKEN, ex.getErrorCode());
  }

  @Test
  void futureNotBeforeIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.nbfOffsetMillis = 10L * 60L * 1000L;

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.TOKEN_NOT_YET_VALID, ex.getErrorCode());
  }

  @Test
  void missingExpClaimIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.omitExpiration = true;

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.INVALID_TOKEN, ex.getErrorCode());
  }

  @Test
  void tokenEndpointRejectionMapsToInvalidCode() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "bad-code", start.state()));
    assertEquals(ErrorCode.INVALID_CODE, ex.getErrorCode());
  }

  @Test
  void nonceFromAnotherLoginIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart first = start();
    PSSsoLoginStart second = start();
    // IdP issues the second callback token carrying the first login's nonce.
    idp.expectedNonce = first.state().nonce();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-2", second.state()));
    assertEquals(ErrorCode.INVALID_NONCE, ex.getErrorCode());
  }

  @Test
  void unknownUserWithoutJitIsRejected() throws Exception {
    saveProvider("corp", oidcBody(false, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.PROVISIONING_DENIED, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty());
  }

  @Test
  void jitWithoutMappedRolesIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true));

    PSSsoLoginStart start = startWithMatchingNonce();
    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.NO_ROLES, ex.getErrorCode());
    assertTrue(directory.roles.isEmpty());
  }

  @Test
  void unusableClaimUserNameIsRejected() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.extraClaims = new LinkedHashMap<>();
    idp.extraClaims.put("preferred_username", "bad name");
    idp.extraClaims.put("email", "not-an-email");
    idp.extraClaims.put("sub", "bad/sub");

    PSSsoLoginException ex =
        assertThrows(PSSsoLoginException.class, () -> service.completeLogin("corp", "good-code-1", start.state()));
    assertEquals(ErrorCode.PROVISIONING_DENIED, ex.getErrorCode());
  }

  @Test
  void disabledMissingAndSamlProvidersAreRejected() throws Exception {
    SsoIdpConfig disabled = oidcBody(true);
    disabled.setEnabled(false);
    saveProvider("corp", disabled);
    assertEquals(ErrorCode.PROVIDER_DISABLED, assertThrows(PSSsoLoginException.class, this::start).getErrorCode());

    assertEquals(
        ErrorCode.PROVIDER_NOT_FOUND,
        assertThrows(PSSsoLoginException.class,
            () -> service.startLogin("missing", REDIRECT_URI, null, null)).getErrorCode());

    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setType(SsoProviderType.SAML);
    saml.setEnabled(true);
    saml.setEntityId("https://idp.example.com/saml");
    saml.setSsoServiceUrl("https://idp.example.com/saml/sso");
    saml.setIdpCertificate("MIIBcert");
    saveProvider("saml-idp", saml);
    assertEquals(
        ErrorCode.PROVIDER_UNSUPPORTED,
        assertThrows(PSSsoLoginException.class,
            () -> service.startLogin("saml-idp", REDIRECT_URI, null, null)).getErrorCode());
  }

  @Test
  void listsOnlyEnabledOidcProviders() {
    saveProvider("corp", oidcBody(true));
    SsoIdpConfig disabled = oidcBody(true);
    disabled.setDisplayName("Disabled OIDC");
    disabled.setEnabled(false);
    saveProvider("off", disabled);
    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setType(SsoProviderType.SAML);
    saml.setEnabled(true);
    saml.setEntityId("https://idp.example.com/saml");
    saml.setSsoServiceUrl("https://idp.example.com/saml/sso");
    saml.setIdpCertificate("MIIBcert");
    saveProvider("saml-idp", saml);

    List<PSSsoProviderSummary> providers = service.listEnabledOidcProviders();

    assertEquals(List.of(new PSSsoProviderSummary("corp", "Corp OIDC")), providers);
  }

  /** Display order (#9567): summaries carry the configured order and keep the sorted sequence. */
  @Test
  void providerSummariesCarryDisplayOrderInConfiguredSequence() {
    SsoIdpConfig second = oidcBody(true);
    second.setDisplayName("Second SSO");
    second.setDisplayOrder(20);
    saveProvider("aaa-second", second);

    SsoIdpConfig first = oidcBody(true);
    first.setDisplayName("First SSO");
    first.setDisplayOrder(10);
    saveProvider("zzz-first", first);

    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setType(SsoProviderType.SAML);
    saml.setEnabled(true);
    saml.setDisplayName("SAML SSO");
    saml.setDisplayOrder(15);
    saml.setEntityId("https://idp.example.com/saml");
    saml.setSsoServiceUrl("https://idp.example.com/saml/sso");
    saml.setIdpCertificate("MIIBcert");
    saveProvider("saml-idp", saml);

    assertEquals(
        List.of(
            new PSSsoProviderSummary("zzz-first", "First SSO", "OIDC", 10),
            new PSSsoProviderSummary("aaa-second", "Second SSO", "OIDC", 20)),
        service.listEnabledOidcProviders());
    assertEquals(
        List.of(
            new PSSsoProviderSummary("zzz-first", "First SSO", "OIDC", 10),
            new PSSsoProviderSummary("saml-idp", "SAML SSO", "SAML", 15),
            new PSSsoProviderSummary("aaa-second", "Second SSO", "OIDC", 20)),
        service.listEnabledProviders());
  }

  // ------------------------------------------------- JWKS cache / rotation (#9192)

  @Test
  void idTokenSidClaimIsExposedOnLoginResult() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    idp.extraClaims.put("sid", "idp-session-1");
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertEquals("idp-session-1", result.sessionId());
    assertEquals("sub-123", result.subject());
  }

  @Test
  void loginResultSessionIdIsNullWhenIdpOmitsSid() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();

    PSSsoLoginResult result = service.completeLogin("corp", "good-code-1", start.state());

    assertNull(result.sessionId());
  }

  @Test
  void signingKeyRotationForcesOneJwksRefreshAndSucceeds() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart firstStart = startWithMatchingNonce();
    PSSsoLoginResult first = service.completeLogin("corp", "good-code-1", firstStart.state());
    assertEquals("oidc-editor", first.userName());
    assertEquals(1, idp.jwksFetches.get());

    // IdP rotates its signing key to a new kid; the cached kid-1 set is still fresh.
    RSAKey rotated = new RSAKeyGenerator(2048).keyID("kid-2").generate();
    idp.publishedKey = rotated;
    idp.signWith = rotated;
    PSSsoLoginStart secondStart = startWithMatchingNonce();

    PSSsoLoginResult second = service.completeLogin("corp", "good-code-1", secondStart.state());

    assertEquals("oidc-editor", second.userName());
    assertEquals(
        2,
        idp.jwksFetches.get(),
        "rotated kid must trigger exactly one forced JWKS refresh");
  }

  @Test
  void jwksIsCachedAcrossLoginsWithinRefreshInterval() throws Exception {
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart firstStart = startWithMatchingNonce();
    service.completeLogin("corp", "good-code-1", firstStart.state());
    PSSsoLoginStart secondStart = startWithMatchingNonce();

    service.completeLogin("corp", "good-code-1", secondStart.state());

    assertEquals(1, idp.jwksFetches.get(), "second login must reuse the cached JWKS");
  }

  @Test
  void signatureFailureIsRecordedInJwksDiagnostics() throws Exception {
    SsoOidcJwksCache cache = new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher());
    service.setJwksCache(cache);
    saveProvider("corp", oidcBody(true, new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    PSSsoLoginStart start = startWithMatchingNonce();
    idp.signWith = new RSAKeyGenerator(2048).keyID("kid-1").generate();

    PSSsoLoginException ex =
        assertThrows(
            PSSsoLoginException.class,
            () -> service.completeLogin("corp", "good-code-1", start.state()));

    assertEquals(ErrorCode.INVALID_SIGNATURE, ex.getErrorCode());
    SsoOidcJwksCache.Diagnostics diag = cache.diagnostics(idp.issuer + "/jwks");
    assertNotNull(diag.lastSignatureError());
    assertEquals("ID token signature could not be verified", diag.lastSignatureError());
  }

  // ------------------------------------------------------------------ fakes

  private static final class FakeRoleDirectory implements SsoRoleDirectory {
    final List<String> allRoles = List.of("Admin", "Editor", "Contributor", "Default", "System");
    final Map<String, Set<String>> roles = new LinkedHashMap<>();
    final Map<String, String> emails = new LinkedHashMap<>();
    final Map<String, String> displayNames = new LinkedHashMap<>();
    int setRolesCalls;

    @Override
    public List<String> allRoles() {
      return allRoles;
    }

    @Override
    public List<String> rolesForUser(String userName) {
      Set<String> found = roles.get(userName);
      return found == null ? List.of() : new ArrayList<>(found);
    }

    @Override
    public void setUserRoles(String userName, Collection<String> newRoles) {
      setRolesCalls++;
      roles.put(userName, new LinkedHashSet<>(newRoles == null ? List.of() : newRoles));
    }

    @Override
    public void setUserEmail(String userName, String email) {
      emails.put(userName, email);
    }

    @Override
    public void setUserDisplayName(String userName, String displayName) {
      displayNames.put(userName, displayName);
    }
  }

  /** Minimal RFC-compliant-enough OIDC IdP for service tests (HTTP on 127.0.0.1). */
  private static final class MockIdp implements AutoCloseable {
    private static final Map<String, Object> DEFAULT_CLAIMS =
        Map.of(
            "preferred_username", "oidc-editor",
            "email", "oidc-editor@example.com",
            "email_verified", Boolean.TRUE,
            "groups", List.of("qa-editors"));

    private final HttpServer server;
    final RSAKey signingKey;
    final String issuer;
    final AtomicInteger jwksFetches = new AtomicInteger();

    volatile RSAKey publishedKey;
    volatile String expectedNonce = "";
    volatile RSAKey signWith;
    volatile String issuerClaimOverride;
    volatile String audienceClaim = CLIENT_ID;
    volatile long expOffsetMillis = 300_000L;
    volatile Long nbfOffsetMillis;
    volatile boolean omitExpiration;
    volatile Map<String, Object> extraClaims = new LinkedHashMap<>();
    volatile boolean discoveryIssuerMismatch;
    volatile boolean crossOriginAuthorizationEndpoint;
    volatile boolean discoveryFails;
    volatile boolean advertiseUserInfoEndpoint;
    volatile String accessToken = "access-token";
    volatile int userInfoStatus = 200;
    volatile boolean stallUserInfoBody;
    volatile Map<String, Object> userInfoClaims;
    final AtomicInteger userInfoFetches = new AtomicInteger();
    volatile String lastUserInfoAuthorization;
    volatile boolean stallDiscoveryBody;
    volatile boolean oversizedDiscoveryBody;
    volatile List<String> discoveryTokenAuthMethods;
    volatile boolean malformedDiscoveryTokenAuthMethods;
    volatile String acceptedTokenAuthMethod = "client_secret_post";
    volatile String expectedClientSecret = CLIENT_SECRET;
    final CountDownLatch releaseStalledBody = new CountDownLatch(1);

    volatile boolean sawPkceVerifier;
    volatile String lastCodeVerifier;
    volatile String lastClientSecret;
    volatile String lastAuthorizationHeader;
    volatile String lastRedirectUri;
    // private_key_jwt (#9361): the public half of the client assertion signing keypair the
    // mock IdP trusts, plus the last assertion it received and its verified claims.
    volatile java.security.PublicKey clientAssertionPublicKey;
    volatile String lastClientAssertion;
    volatile String lastClientAssertionType;
    volatile JWTClaimsSet lastClientAssertionClaims;
    volatile boolean lastClientAssertionSignatureValid;

    MockIdp() throws Exception {
      signingKey = new RSAKeyGenerator(2048).keyID("kid-1").generate();
      publishedKey = signingKey;
      signWith = signingKey;
      server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      issuer = "http://127.0.0.1:" + server.getAddress().getPort();
      server.createContext("/.well-known/openid-configuration", this::handleDiscovery);
      server.createContext(
          "/jwks",
          exchange -> {
            jwksFetches.incrementAndGet();
            respond(exchange, 200, jwksJson());
          });
      server.createContext("/token", this::handleToken);
      server.createContext("/userinfo", this::handleUserInfo);
      server.createContext("/authorize", exchange -> respond(exchange, 200, "{}"));
      server.start();
    }

    private String jwksJson() {
      RSAKey key = publishedKey != null ? publishedKey : signingKey;
      return new JWKSet(key.toPublicJWK()).toString();
    }

    private void handleDiscovery(HttpExchange exchange) throws IOException {
      if (stallDiscoveryBody) {
        byte[] partial = "{\"issuer\":".getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, 1024);
        try (OutputStream out = exchange.getResponseBody()) {
          out.write(partial);
          out.flush();
          try {
            releaseStalledBody.await(10, TimeUnit.SECONDS);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
        }
        return;
      }
      if (oversizedDiscoveryBody) {
        respond(exchange, 200, "x".repeat(300 * 1024));
        return;
      }
      if (discoveryFails) {
        respond(exchange, 500, "{}");
        return;
      }
      String declaredIssuer = discoveryIssuerMismatch ? issuer + "/other" : issuer;
      String authEndpoint =
          (crossOriginAuthorizationEndpoint
                  ? "http://localhost:" + server.getAddress().getPort()
                  : issuer)
              + "/authorize";
      StringBuilder json =
          new StringBuilder("{\"issuer\":\"")
              .append(declaredIssuer)
              .append("\",\"authorization_endpoint\":\"")
              .append(authEndpoint)
              .append("\",\"token_endpoint\":\"")
              .append(issuer)
              .append("/token\",\"jwks_uri\":\"")
              .append(issuer)
              .append("/jwks\"");
      if (advertiseUserInfoEndpoint) {
        json.append(",\"userinfo_endpoint\":\"").append(issuer).append("/userinfo\"");
      }
      if (malformedDiscoveryTokenAuthMethods) {
        json.append(",\"token_endpoint_auth_methods_supported\":\"client_secret_basic\"");
      } else if (discoveryTokenAuthMethods != null) {
        json.append(",\"token_endpoint_auth_methods_supported\":[");
        for (int i = 0; i < discoveryTokenAuthMethods.size(); i++) {
          if (i > 0) {
            json.append(',');
          }
          json.append('"').append(discoveryTokenAuthMethods.get(i)).append('"');
        }
        json.append(']');
      }
      json.append('}');
      respond(exchange, 200, json.toString());
    }

    private void handleToken(HttpExchange exchange) throws IOException {
      String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
      Map<String, String> params = parseForm(body);
      lastCodeVerifier = params.get("code_verifier");
      lastRedirectUri = params.get("redirect_uri");
      String authorization = exchange.getRequestHeaders().getFirst("Authorization");
      lastAuthorizationHeader = authorization;
      boolean clientAuthenticated;
      if ("private_key_jwt".equals(acceptedTokenAuthMethod)) {
        // Strict RFC 7523 endpoint (#9361): a signed assertion is required; any shared-secret
        // credential (body or header) is rejected.
        lastClientSecret = params.get("client_secret");
        lastClientAssertion = params.get("client_assertion");
        lastClientAssertionType = params.get("client_assertion_type");
        lastClientAssertionClaims = null;
        lastClientAssertionSignatureValid = false;
        clientAuthenticated = false;
        if (lastClientAssertion != null
            && authorization == null
            && lastClientSecret == null
            && CLIENT_ID.equals(params.get("client_id"))
            && "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
                .equals(lastClientAssertionType)
            && clientAssertionPublicKey != null) {
          try {
            SignedJWT assertion = SignedJWT.parse(lastClientAssertion);
            boolean signatureValid =
                clientAssertionPublicKey instanceof java.security.interfaces.RSAPublicKey rsa
                    ? assertion.verify(new RSASSAVerifier(rsa))
                    : assertion.verify(
                        new ECDSAVerifier(
                            (java.security.interfaces.ECPublicKey) clientAssertionPublicKey));
            lastClientAssertionSignatureValid = signatureValid;
            JWTClaimsSet claims = assertion.getJWTClaimsSet();
            lastClientAssertionClaims = claims;
            clientAuthenticated =
                signatureValid
                    && CLIENT_ID.equals(claims.getIssuer())
                    && CLIENT_ID.equals(claims.getSubject())
                    && claims.getAudience() != null
                    && claims.getAudience().contains(issuer + "/token")
                    && claims.getJWTID() != null
                    && !claims.getJWTID().isBlank()
                    && claims.getExpirationTime() != null
                    && claims.getIssueTime() != null;
          } catch (Exception e) {
            clientAuthenticated = false;
          }
        }
      } else if ("client_secret_basic".equals(acceptedTokenAuthMethod)) {
        // Strict basic-only endpoint: body client credentials are rejected.
        boolean hasBodyCredentials =
            params.containsKey("client_secret") || params.containsKey("client_id");
        clientAuthenticated = false;
        lastClientSecret = null;
        if (!hasBodyCredentials && authorization != null && authorization.startsWith("Basic ")) {
          String[] credentials = parseBasicCredentials(authorization.substring(6).trim());
          if (credentials != null
              && CLIENT_ID.equals(credentials[0])
              && expectedClientSecret.equals(credentials[1])) {
            clientAuthenticated = true;
            lastClientSecret = credentials[1];
          }
        }
      } else {
        lastClientSecret = params.get("client_secret");
        clientAuthenticated =
            authorization == null
                && CLIENT_ID.equals(params.get("client_id"))
                && expectedClientSecret.equals(params.get("client_secret"));
      }
      if (!clientAuthenticated) {
        respond(exchange, 401, "{\"error\":\"invalid_client\"}");
        return;
      }
      String code = params.get("code");
      boolean valid =
          "authorization_code".equals(params.get("grant_type"))
              && code != null
              && code.startsWith("good-code")
              && lastCodeVerifier != null
              && lastCodeVerifier.length() >= 43
              && lastRedirectUri != null
              && !lastRedirectUri.isBlank();
      if (!valid) {
        respond(exchange, 400, "{\"error\":\"invalid_grant\"}");
        return;
      }
      sawPkceVerifier = true;
      try {
        Map<String, Object> merged = new LinkedHashMap<>(DEFAULT_CLAIMS);
        if (extraClaims != null) {
          merged.putAll(extraClaims);
        }
        Object subOverride = merged.remove("sub");
        String subject = subOverride instanceof String s ? s : "sub-123";
        JWTClaimsSet.Builder claims =
            new JWTClaimsSet.Builder()
                .issuer(issuerClaimOverride != null ? issuerClaimOverride : issuer)
                .audience(audienceClaim)
                .subject(subject)
                .claim("nonce", expectedNonce)
                .issueTime(new java.util.Date());
        if (!omitExpiration) {
          claims.expirationTime(new java.util.Date(System.currentTimeMillis() + expOffsetMillis));
        }
        if (nbfOffsetMillis != null) {
          claims.notBeforeTime(new java.util.Date(System.currentTimeMillis() + nbfOffsetMillis));
        }
        for (Map.Entry<String, Object> e : merged.entrySet()) {
          // A null claim value in a test override means "claim absent" (e.g. no email_verified).
          if (e.getValue() != null) {
            claims.claim(e.getKey(), e.getValue());
          }
        }
        SignedJWT jwt =
            new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(signWith.getKeyID()).build(),
                claims.build());
        jwt.sign(new RSASSASigner(signWith));
        String idToken = jwt.serialize();
        String escapedAccessToken =
            accessToken
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
        respond(
            exchange,
            200,
            "{\"access_token\":\""
                + escapedAccessToken
                + "\",\"token_type\":\"Bearer\",\"expires_in\":300,"
                + "\"id_token\":\""
                + idToken
                + "\"}");
      } catch (Exception e) {
        respond(exchange, 500, "{\"error\":\"server_error\"}");
      }
    }

    private void handleUserInfo(HttpExchange exchange) throws IOException {
      userInfoFetches.incrementAndGet();
      lastUserInfoAuthorization = exchange.getRequestHeaders().getFirst("Authorization");
      if (!("Bearer " + accessToken).equals(lastUserInfoAuthorization)) {
        respond(exchange, 401, "{\"error\":\"invalid_token\"}");
        return;
      }
      if (userInfoStatus != 200) {
        respond(exchange, userInfoStatus, "{\"error\":\"server_error\"}");
        return;
      }
      if (stallUserInfoBody) {
        byte[] partial = "{\"sub\":".getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, 1024);
        try (OutputStream out = exchange.getResponseBody()) {
          out.write(partial);
          out.flush();
          try {
            releaseStalledBody.await(10, TimeUnit.SECONDS);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
        } catch (IOException e) {
          // Expected: the client read deadline closes the stream while this handler waits.
        }
        return;
      }
      respond(exchange, 200, userInfoJson());
    }

    private String userInfoJson() {
      Map<String, Object> claims = userInfoClaims;
      if (claims == null) {
        claims = new LinkedHashMap<>(Map.of("sub", "sub-123"));
      }
      StringBuilder json = new StringBuilder("{");
      boolean first = true;
      for (Map.Entry<String, Object> entry : claims.entrySet()) {
        if (entry.getValue() == null) {
          continue;
        }
        if (!first) {
          json.append(',');
        }
        first = false;
        json.append(jsonString(entry.getKey())).append(':');
        appendJsonValue(json, entry.getValue());
      }
      return json.append('}').toString();
    }

    private static void appendJsonValue(StringBuilder json, Object value) {
      if (value instanceof String text) {
        json.append(jsonString(text));
      } else if (value instanceof Boolean || value instanceof Number) {
        json.append(value);
      } else if (value instanceof Collection<?> items) {
        json.append('[');
        boolean first = true;
        for (Object item : items) {
          if (!first) {
            json.append(',');
          }
          first = false;
          appendJsonValue(json, item);
        }
        json.append(']');
      } else if (value == null) {
        json.append("null");
      } else {
        json.append(jsonString(String.valueOf(value)));
      }
    }

    private static String jsonString(String value) {
      StringBuilder out = new StringBuilder("\"");
      for (int i = 0; i < value.length(); i++) {
        char c = value.charAt(i);
        if (c == '"' || c == '\\') {
          out.append('\\');
        }
        out.append(c);
      }
      return out.append('"').toString();
    }

    private static String[] parseBasicCredentials(String encoded) {
      try {
        String decoded = new String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
        int colon = decoded.indexOf(':');
        if (colon < 0) {
          return null;
        }
        return new String[] {
          URLDecoder.decode(decoded.substring(0, colon), StandardCharsets.UTF_8),
          URLDecoder.decode(decoded.substring(colon + 1), StandardCharsets.UTF_8)
        };
      } catch (IllegalArgumentException e) {
        return null;
      }
    }

    private static Map<String, String> parseForm(String body) {
      Map<String, String> out = new LinkedHashMap<>();
      if (body == null || body.isEmpty()) {
        return out;
      }
      for (String pair : body.split("&")) {
        int eq = pair.indexOf('=');
        if (eq <= 0) {
          continue;
        }
        out.put(
            URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
            URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
      }
      return out;
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
      byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
      exchange.getResponseHeaders().set("Content-Type", "application/json");
      exchange.sendResponseHeaders(status, bytes.length);
      try (OutputStream out = exchange.getResponseBody()) {
        out.write(bytes);
      }
    }

    @Override
    public void close() {
      releaseStalledBody.countDown();
      server.stop(0);
    }
  }
}
