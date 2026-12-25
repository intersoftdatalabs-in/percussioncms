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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.Inflater;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Single Logout redirect building: OIDC end-session + SAML LogoutRequest (#8981). */
@Tag("UnitTest")
class SsoSingleLogoutServiceTest {

  private static final String POST_LOGOUT = "https://cms.example.com/Rhythmyx/logout";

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
  private SsoIdpConfigAdaptor adaptor;
  private SsoSingleLogoutService service;
  private HttpServer discoveryServer;

  @BeforeEach
  void setUp() {
    AtomicReference<Path> registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    adaptor = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    service = new SsoSingleLogoutService(adaptor);
  }

  @AfterEach
  void tearDown() {
    if (discoveryServer != null) {
      discoveryServer.stop(0);
    }
  }

  private void saveOidc(String id, String issuer, String endSessionEndpoint) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setDisplayName(id);
    body.setEnabled(true);
    body.setIssuer(issuer);
    body.setClientId("cms");
    body.setClientSecret("secret");
    body.setEndSessionEndpoint(endSessionEndpoint);
    adaptor.saveConfig(id, body);
  }

  private void saveSaml(String id, String sloServiceUrl) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.SAML);
    body.setDisplayName(id);
    body.setEnabled(true);
    body.setEntityId("https://idp.example.com/saml");
    body.setSsoServiceUrl("https://idp.example.com/saml/sso");
    body.setSloServiceUrl(sloServiceUrl);
    body.setIdpCertificate("unused-for-slo");
    adaptor.saveConfig(id, body);
  }

  private static String queryParam(String url, String name) {
    String query = URI.create(url).getRawQuery();
    assertTrue(query != null, "URL has no query: " + url);
    for (String pair : query.split("&")) {
      int eq = pair.indexOf('=');
      if (eq > 0 && name.equals(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8))) {
        return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
      }
    }
    return null;
  }

  private static String inflateBase64(String value) throws Exception {
    byte[] raw = Base64.getDecoder().decode(value);
    Inflater inflater = new Inflater(true);
    inflater.setInput(raw);
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buffer = new byte[512];
    while (!inflater.finished()) {
      int count = inflater.inflate(buffer);
      if (count == 0) {
        break;
      }
      out.write(buffer, 0, count);
    }
    inflater.end();
    return out.toString(StandardCharsets.UTF_8);
  }

  @Test
  void oidcConfiguredEndSessionBuildsHintAndPostLogoutParams() {
    saveOidc("corp", "https://idp.example.com", "https://idp.example.com/logout");

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "OIDC", "sub-1", null, "header.payload.sig"),
            POST_LOGOUT);

    assertTrue(redirect.isPresent());
    assertTrue(redirect.get().startsWith("https://idp.example.com/logout?"));
    assertEquals("header.payload.sig", queryParam(redirect.get(), "id_token_hint"));
    assertEquals(POST_LOGOUT, queryParam(redirect.get(), "post_logout_redirect_uri"));
  }

  @Test
  void oidcDiscoveryEndSessionIsUsedWhenNoOverrideConfigured() throws Exception {
    discoveryServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    String issuer = "http://127.0.0.1:" + discoveryServer.getAddress().getPort();
    discoveryServer.createContext(
        "/.well-known/openid-configuration",
        exchange -> {
          String json =
              "{\"issuer\":\""
                  + issuer
                  + "\",\"end_session_endpoint\":\""
                  + issuer
                  + "/end-session\"}";
          byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    discoveryServer.start();
    saveOidc("corp", issuer, null);

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "OIDC", "sub-1", null, null), POST_LOGOUT);

    assertTrue(redirect.isPresent(), "discovery end_session_endpoint must be used");
    assertTrue(redirect.get().startsWith(issuer + "/end-session?"));
    assertEquals(POST_LOGOUT, queryParam(redirect.get(), "post_logout_redirect_uri"));
  }

  @Test
  void unknownOrDisabledProviderYieldsNoRedirect() {
    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("missing", "OIDC", "sub-1", null, "tok"), POST_LOGOUT);
    assertTrue(redirect.isEmpty());
  }

  @Test
  void unsafePostLogoutUriYieldsNoRedirect() {
    saveOidc("corp", "https://idp.example.com", "https://idp.example.com/logout");

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "OIDC", "sub-1", null, "tok"),
            "https://evil.example.com/logout#frag");
    assertTrue(redirect.isEmpty());
  }

  @Test
  void samlLogoutRequestCarriesNameIdSessionIndexAndIssuer() throws Exception {
    saveSaml("corp", "https://idp.example.com/saml/slo");

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-9", null),
            POST_LOGOUT);

    assertTrue(redirect.isPresent());
    assertTrue(redirect.get().startsWith("https://idp.example.com/saml/slo?"));
    assertEquals(POST_LOGOUT, queryParam(redirect.get(), "RelayState"));
    String xml = inflateBase64(queryParam(redirect.get(), "SAMLRequest"));
    assertTrue(xml.contains("<samlp:LogoutRequest"), xml);
    assertTrue(xml.contains("Destination=\"https://idp.example.com/saml/slo\""), xml);
    assertTrue(xml.contains("<saml:Issuer>https://cms.example.com/Rhythmyx/auth/saml/corp</saml:Issuer>"), xml);
    assertTrue(xml.contains(">alice@idp</saml:NameID>"), xml);
    assertTrue(xml.contains("<samlp:SessionIndex>sess-9</samlp:SessionIndex>"), xml);
  }

  @Test
  void samlWithoutSubjectOrSessionIndexYieldsNoRedirect() {
    saveSaml("corp", "https://idp.example.com/saml/slo");

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "SAML", null, null, null), POST_LOGOUT);
    assertTrue(redirect.isEmpty());
  }

  @Test
  void logoutRequestXmlEscapesIdentityValues() {
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_id1", "2026-12-24T15:00:00Z", "https://idp.example.com/slo", "sp-entity",
            "a<b>&\"'", null);
    assertTrue(xml.contains("a&lt;b&gt;&amp;&quot;&apos;"), xml);
  }
}
