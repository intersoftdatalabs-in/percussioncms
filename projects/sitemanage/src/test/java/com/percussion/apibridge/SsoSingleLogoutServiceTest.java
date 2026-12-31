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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import static org.junit.jupiter.api.Assertions.assertFalse;
import com.percussion.rest.sso.SsoIdpCertificate;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoBackChannelLogoutUnavailableException;
import com.percussion.services.auth.sso.PSSsoOidcLogoutToken;
import com.percussion.services.auth.sso.PSSsoLogoutStart;
import com.percussion.services.auth.sso.PSSsoSamlLogoutIdentity;
import com.percussion.services.auth.sso.PSSsoSamlLogoutResponse;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.Signature;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.Inflater;
import javax.xml.crypto.dsig.CanonicalizationMethod;
import javax.xml.crypto.dsig.DigestMethod;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMSignContext;
import javax.xml.crypto.dsig.spec.C14NMethodParameterSpec;
import javax.xml.crypto.dsig.spec.TransformParameterSpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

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
  private HttpServer jwksServer;
  private final AtomicReference<RSAKey> publishedKey = new AtomicReference<>();
  private final AtomicInteger jwksHits = new AtomicInteger();
  private String mockIssuer;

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
    if (jwksServer != null) {
      jwksServer.stop(0);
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

  private SsoIdpConfig samlBody(String sloServiceUrl) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.SAML);
    body.setDisplayName("corp");
    body.setEnabled(true);
    body.setEntityId("https://idp.example.com/saml");
    body.setSsoServiceUrl("https://idp.example.com/saml/sso");
    body.setSloServiceUrl(sloServiceUrl);
    body.setIdpCertificate("unused-for-slo");
    return body;
  }

  private void saveSaml(String id, String sloServiceUrl) {
    SsoIdpConfig body = samlBody(sloServiceUrl);
    body.setDisplayName(id);
    adaptor.saveConfig(id, body);
  }

  private void saveSamlWithIdpCertificate(String id, String sloServiceUrl, String idpCertificatePem) {
    SsoIdpConfig body = samlBody(sloServiceUrl);
    body.setDisplayName(id);
    body.setIdpCertificate(idpCertificatePem);
    adaptor.saveConfig(id, body);
  }

  private static String urlEncode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }

  private static String signIdpRedirectQuery(KeyMaterial idpKey, String baseQuery) throws Exception {
    String sigAlg = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
    String signedInput = baseQuery + "&SigAlg=" + urlEncode(sigAlg);
    Signature signer = Signature.getInstance("SHA256withRSA");
    signer.initSign(idpKey.privateKey);
    signer.update(signedInput.getBytes(StandardCharsets.US_ASCII));
    return signedInput
        + "&Signature="
        + urlEncode(Base64.getEncoder().encodeToString(signer.sign()));
  }

  private static String signLogoutRequestXml(String xml, String requestId, KeyMaterial idpKey)
      throws Exception {
    return signLogoutRequestXmlWithReference(xml, "#" + requestId, idpKey);
  }

  private static String signLogoutRequestXmlWithReference(
      String xml, String referenceUri, KeyMaterial idpKey) throws Exception {
    Document doc = SsoSamlTestSupport.parseXml(xml);
    Element root = doc.getDocumentElement();
    XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
    Reference reference =
        factory.newReference(
            referenceUri,
            factory.newDigestMethod(DigestMethod.SHA256, null),
            List.of(
                factory.newTransform(Transform.ENVELOPED, (TransformParameterSpec) null),
                factory.newTransform(
                    CanonicalizationMethod.EXCLUSIVE, (TransformParameterSpec) null)),
            null,
            null);
    SignedInfo signedInfo =
        factory.newSignedInfo(
            factory.newCanonicalizationMethod(
                CanonicalizationMethod.EXCLUSIVE, (C14NMethodParameterSpec) null),
            factory.newSignatureMethod("http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", null),
            List.of(reference));
    XMLSignature signature = factory.newXMLSignature(signedInfo, null);
    DOMSignContext signContext = new DOMSignContext(idpKey.privateKey, root);
    signContext.setDefaultNamespacePrefix("ds");
    signContext.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    signContext.setIdAttributeNS(root, null, "ID");
    signature.sign(signContext);
    return SsoSamlTestSupport.serialize(doc);
  }

  /**
   * Sign a reference to the {@code NameID} element ({@code #_otherId}) instead of the
   * {@code LogoutRequest} root — a valid signature over a non-root target.
   */
  private static String signLogoutRequestXmlOverNameId(String xml, KeyMaterial idpKey)
      throws Exception {
    Document doc = SsoSamlTestSupport.parseXml(xml);
    Element root = doc.getDocumentElement();
    Element nameId =
        (Element)
            root.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:assertion", "NameID")
                .item(0);
    nameId.setAttribute("ID", "_otherId");
    XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
    Reference reference =
        factory.newReference(
            "#_otherId",
            factory.newDigestMethod(DigestMethod.SHA256, null),
            List.of(
                factory.newTransform(Transform.ENVELOPED, (TransformParameterSpec) null),
                factory.newTransform(
                    CanonicalizationMethod.EXCLUSIVE, (TransformParameterSpec) null)),
            null,
            null);
    SignedInfo signedInfo =
        factory.newSignedInfo(
            factory.newCanonicalizationMethod(
                CanonicalizationMethod.EXCLUSIVE, (C14NMethodParameterSpec) null),
            factory.newSignatureMethod("http://www.w3.org/2001/04/xmldsig-more#rsa-sha256", null),
            List.of(reference));
    XMLSignature signature = factory.newXMLSignature(signedInfo, null);
    DOMSignContext signContext = new DOMSignContext(idpKey.privateKey, root);
    signContext.setDefaultNamespacePrefix("ds");
    signContext.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    signContext.setIdAttributeNS(nameId, null, "ID");
    signature.sign(signContext);
    return SsoSamlTestSupport.serialize(doc);
  }

  private static String buildLogoutXml(String nameId, String sessionIndex) {
    return SsoSingleLogoutService.buildSamlLogoutRequestXml(
        "_logout1234567890abcdefgh",
        "2026-12-25T00:00:00Z",
        "https://cms.example.com/Rhythmyx/auth/saml/corp/slo",
        "https://idp.example.com/saml",
        nameId,
        sessionIndex);
  }

  private static String signedRedirectQuery(KeyMaterial idpKey, String xml) throws Exception {
    String baseQuery =
        "SAMLRequest="
            + urlEncode(SsoSingleLogoutService.deflateAndBase64(xml))
            + "&RelayState=relay-state";
    return signIdpRedirectQuery(idpKey, baseQuery);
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
    assertNull(queryParam(redirect.get(), "SigAlg"));
    assertNull(queryParam(redirect.get(), "Signature"));
    String xml = inflateBase64(queryParam(redirect.get(), "SAMLRequest"));
    assertTrue(xml.contains("<samlp:LogoutRequest"), xml);
    assertTrue(xml.contains("Destination=\"https://idp.example.com/saml/slo\""), xml);
    assertTrue(xml.contains("<saml:Issuer>https://cms.example.com/Rhythmyx/auth/saml/corp</saml:Issuer>"), xml);
    assertTrue(xml.contains(">alice@idp</saml:NameID>"), xml);
    assertTrue(xml.contains("<samlp:SessionIndex>sess-9</samlp:SessionIndex>"), xml);
  }

  @Test
  void samlLogoutRequestEmitsPreservedAssertionNameIdFormat() throws Exception {
    // The sign-in format wins even when the (mutable) provider config now names a different
    // format: LogoutRequest must carry the format from the assertion (SAML 2.0 Core §3.7.1).
    SsoIdpConfig body = samlBody("https://idp.example.com/saml/slo");
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_EMAIL);
    adaptor.saveConfig("corp", body);

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity(
                "corp",
                "SAML",
                "alice@idp",
                "sess-9",
                null,
                "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent"),
            POST_LOGOUT);

    assertTrue(redirect.isPresent());
    String xml = inflateBase64(queryParam(redirect.get(), "SAMLRequest"));
    assertTrue(
        xml.contains(
            "<saml:NameID Format=\"urn:oasis:names:tc:SAML:2.0:nameid-format:persistent\">alice@idp</saml:NameID>"),
        xml);
    assertFalse(xml.contains("nameid-format:unspecified"), xml);
    assertFalse(xml.contains("nameid-format:emailAddress"), xml);
  }

  @Test
  void samlLogoutRequestUsesUnspecifiedWhenSessionFormatAbsent() throws Exception {
    // Erlang #9354: an omitted assertion Format means unspecified (SAML 2.0 Core §2.2.2), so a
    // session stamped before the format was preserved (null) must NOT inherit the provider's
    // currently configured format — config is mutable and may post-date sign-in.
    SsoIdpConfig body = samlBody("https://idp.example.com/saml/slo");
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT);
    adaptor.saveConfig("corp", body);
    String configured =
        inflateBase64(
            queryParam(
                service
                    .buildLogoutRedirect(
                        new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-9", null),
                        POST_LOGOUT)
                    .orElseThrow(),
                "SAMLRequest"));
    assertTrue(
        configured.contains("Format=\"urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified\""),
        configured);
    assertFalse(
        configured.contains("Format=\"urn:oasis:names:tc:SAML:2.0:nameid-format:persistent\""),
        configured);

    saveSaml("plain-corp", "https://idp.example.com/saml/slo");
    String plain =
        inflateBase64(
            queryParam(
                service
                    .buildLogoutRedirect(
                        new PSSsoSessionIdentity("plain-corp", "SAML", "alice@idp", "sess-9", null),
                        POST_LOGOUT)
                    .orElseThrow(),
                "SAMLRequest"));
    assertTrue(
        plain.contains("Format=\"urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified\""), plain);
  }

  @Test
  void samlPostBindingSloYieldsPostFormStartAndNoRedirect() throws Exception {
    // #9219 follow-up: the stored SLO Location belongs to the POST binding (POST/Redirect
    // Locations differ), so buildLogoutStart honors it with a POST form and the redirect-only
    // contract yields empty instead of a wrong-binding redirect.
    SsoIdpConfig body = samlBody("https://idp.example.com/saml/slo-post");
    body.setSloServiceBinding("post");
    adaptor.saveConfig("corp-postslo", body);
    PSSsoSessionIdentity identity =
        new PSSsoSessionIdentity("corp-postslo", "SAML", "alice@idp", "sess-9", null);

    Optional<PSSsoLogoutStart> start = service.buildLogoutStart(identity, POST_LOGOUT);

    assertTrue(start.isPresent());
    assertTrue(start.get().isPostBinding());
    assertNull(start.get().redirectUrl());
    String html = start.get().postHtml();
    assertTrue(html.contains("<form method=\"post\""), html);
    assertTrue(html.contains("action=\"https://idp.example.com/saml/slo-post\""), html);
    assertTrue(html.contains("name=\"RelayState\" value=\"" + POST_LOGOUT + "\""), html);
    var requestMatcher =
        java.util.regex.Pattern.compile("name=\"SAMLRequest\" value=\"([^\"]+)\"")
            .matcher(html);
    assertTrue(requestMatcher.find(), html);
    String xml =
        new String(
            Base64.getDecoder().decode(requestMatcher.group(1)), StandardCharsets.UTF_8);
    assertTrue(xml.startsWith("<?xml"), xml);
    assertTrue(xml.contains("<samlp:LogoutRequest"), xml);
    assertTrue(xml.contains("Destination=\"https://idp.example.com/saml/slo-post\""), xml);
    assertTrue(xml.contains(">alice@idp</saml:NameID>"), xml);

    assertTrue(service.buildLogoutRedirect(identity, POST_LOGOUT).isEmpty());
  }

  @Test
  void samlLogoutRequestSignedWhenSpSigningConfigured() throws Exception {
    KeyMaterial spKey = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = samlBody("https://idp.example.com/saml/slo");
    body.setSigningCertificate(spKey.certificatePem());
    body.setSigningPrivateKey(spKey.privateKeyPkcs8Pem());
    adaptor.saveConfig("corp-signed", body);

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp-signed", "SAML", "alice@idp", "sess-9", null),
            POST_LOGOUT);

    assertTrue(redirect.isPresent());
    String rawQuery = URI.create(redirect.get()).getRawQuery();
    assertEquals(SamlSpSigner.SIGALG_RSA_SHA256, queryParam(redirect.get(), "SigAlg"));
    String signature = queryParam(redirect.get(), "Signature");
    assertTrue(signature != null && !signature.isBlank());
    int marker = rawQuery.indexOf("&Signature=");
    assertTrue(marker > 0);
    String signedInput = rawQuery.substring(0, marker);
    Signature verifier = Signature.getInstance("SHA256withRSA");
    verifier.initVerify(spKey.certificate.getPublicKey());
    verifier.update(signedInput.getBytes(StandardCharsets.US_ASCII));
    assertTrue(verifier.verify(Base64.getDecoder().decode(signature)));
    String xml = inflateBase64(queryParam(redirect.get(), "SAMLRequest"));
    assertTrue(xml.contains(">alice@idp</saml:NameID>"), xml);
  }

  @Test
  void samlLogoutSigningFailureYieldsLocalLogoutOnly() {
    SsoIdpConfig body = samlBody("https://idp.example.com/saml/slo");
    body.setSigningCertificate("not-a-cert");
    body.setSigningPrivateKey("not-a-key");
    adaptor.saveConfig("corp-broken", body);

    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp-broken", "SAML", "alice@idp", "sess-9", null),
            POST_LOGOUT);
    assertTrue(redirect.isEmpty());
  }

  @Test
  void verifySamlLogoutRequestAcceptsValidSignedRedirectBinding() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String sloUrl = "https://cms.example.com/Rhythmyx/auth/saml/corp/slo";
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_logout1234567890abcdefgh",
            "2026-12-25T00:00:00Z",
            sloUrl,
            "https://idp.example.com/saml",
            "alice@idp",
            "sess-9");
    String baseQuery =
        "SAMLRequest="
            + urlEncode(SsoSingleLogoutService.deflateAndBase64(xml))
            + "&RelayState=relay-state";
    String signedQuery = signIdpRedirectQuery(idpKey, baseQuery);

    Optional<PSSsoSamlLogoutIdentity> identity =
        service.verifySamlLogoutRequest("corp", null, signedQuery, "https://cms.example.com/Rhythmyx");

    assertTrue(identity.isPresent());
    assertEquals("corp", identity.get().providerId());
    assertEquals("alice@idp", identity.get().nameId());
    assertEquals("sess-9", identity.get().sessionIndex());
  }

  @Test
  void verifySamlLogoutRequestPreservesNameIdFormat() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String sloUrl = "https://cms.example.com/Rhythmyx/auth/saml/corp/slo";
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_logout1234567890abcdefgh",
            "2026-12-25T00:00:00Z",
            sloUrl,
            "https://idp.example.com/saml",
            "alice@idp",
            "sess-9",
            "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent");
    String baseQuery =
        "SAMLRequest="
            + urlEncode(SsoSingleLogoutService.deflateAndBase64(xml))
            + "&RelayState=relay-state";
    String signedQuery = signIdpRedirectQuery(idpKey, baseQuery);

    Optional<PSSsoSamlLogoutIdentity> identity =
        service.verifySamlLogoutRequest("corp", null, signedQuery, "https://cms.example.com/Rhythmyx");

    assertTrue(identity.isPresent());
    assertEquals("alice@idp", identity.get().nameId());
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", identity.get().nameIdFormat());
  }

  @Test
  void verifySamlLogoutRequestRejectsUnsignedTamperedOrWrongKeyRequests() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial otherKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String sloUrl = "https://cms.example.com/Rhythmyx/auth/saml/corp/slo";
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_logout1234567890abcdefgh",
            "2026-12-25T00:00:00Z",
            sloUrl,
            "https://idp.example.com/saml",
            "alice@idp",
            "sess-9");
    String baseQuery =
        "SAMLRequest="
            + urlEncode(SsoSingleLogoutService.deflateAndBase64(xml))
            + "&RelayState=relay-state";
    String signedQuery = signIdpRedirectQuery(idpKey, baseQuery);
    String tampered = signedQuery.replace("RelayState=relay-state", "RelayState=other-state");

    assertTrue(
        service
            .verifySamlLogoutRequest("corp", null, baseQuery, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "unsigned redirect request must not verify");
    assertTrue(
        service
            .verifySamlLogoutRequest(
                "corp", null, signIdpRedirectQuery(otherKey, baseQuery), "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "signature from an unknown key must not verify");
    assertTrue(
        service
            .verifySamlLogoutRequest("corp", null, tampered, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "tampered signed query must not verify");
  }

  @Test
  void verifySamlLogoutRequestAcceptsSignedPostBindingXml() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String sloUrl = "https://cms.example.com/Rhythmyx/auth/saml/corp/slo";
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_logout1234567890abcdefgh",
            "2026-12-25T00:00:00Z",
            sloUrl,
            "https://idp.example.com/saml",
            "alice@idp",
            "sess-9");
    String signedXml = signLogoutRequestXml(xml, "_logout1234567890abcdefgh", idpKey);
    String base64 = Base64.getEncoder().encodeToString(signedXml.getBytes(StandardCharsets.UTF_8));

    Optional<PSSsoSamlLogoutIdentity> identity =
        service.verifySamlLogoutRequest("corp", base64, null, "https://cms.example.com/Rhythmyx");

    assertTrue(identity.isPresent());
    assertEquals("alice@idp", identity.get().nameId());
    assertEquals("sess-9", identity.get().sessionIndex());

    String unsignedBase64 =
        Base64.getEncoder().encodeToString(xml.getBytes(StandardCharsets.UTF_8));
    assertTrue(
        service
            .verifySamlLogoutRequest(
                "corp", unsignedBase64, null, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "unsigned POST LogoutRequest must not verify");
    String tamperedSigned =
        signedXml.replace(">alice@idp</saml:NameID>", ">bob@idp</saml:NameID>");
    String tamperedBase64 =
        Base64.getEncoder()
            .encodeToString(tamperedSigned.getBytes(StandardCharsets.UTF_8));
    assertTrue(
        service
            .verifySamlLogoutRequest(
                "corp", tamperedBase64, null, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "tampered signed LogoutRequest must not verify");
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
  void verifySamlLogoutRequestRejectsInvalidOrUnknownProvider() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String signedQuery = signedRedirectQuery(idpKey, buildLogoutXml("alice@idp", "sess-9"));

    assertTrue(
        service
            .verifySamlLogoutRequest("bad id!", null, signedQuery, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "malformed provider id must not verify");
    assertTrue(
        service
            .verifySamlLogoutRequest("missing", null, signedQuery, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "unknown provider must not verify");
  }

  @Test
  void verifySamlLogoutRequestRejectsRequestWithoutAnyIdentity() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String signedQuery = signedRedirectQuery(idpKey, buildLogoutXml(null, null));

    assertTrue(
        service
            .verifySamlLogoutRequest("corp", null, signedQuery, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "LogoutRequest with neither NameID nor SessionIndex must not verify");
  }

  @Test
  void verifySamlLogoutRequestAcceptsWholeDocumentPostSignature() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String signedXml =
        signLogoutRequestXmlWithReference(buildLogoutXml("alice@idp", "sess-9"), "", idpKey);
    String base64 = Base64.getEncoder().encodeToString(signedXml.getBytes(StandardCharsets.UTF_8));

    Optional<PSSsoSamlLogoutIdentity> identity =
        service.verifySamlLogoutRequest("corp", base64, null, "https://cms.example.com/Rhythmyx");

    assertTrue(identity.isPresent());
    assertEquals("alice@idp", identity.get().nameId());
    assertEquals("sess-9", identity.get().sessionIndex());
  }

  @Test
  void verifySamlLogoutRequestRejectsPostSignatureOverNonRootElement() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String signedXml = signLogoutRequestXmlOverNameId(buildLogoutXml("alice@idp", "sess-9"), idpKey);
    String base64 = Base64.getEncoder().encodeToString(signedXml.getBytes(StandardCharsets.UTF_8));

    assertTrue(
        service
            .verifySamlLogoutRequest("corp", base64, null, "https://cms.example.com/Rhythmyx")
            .isEmpty(),
        "signature over a non-root element must not verify");
  }

  @Test
  void logoutRequestXmlEmitsNameIdFormatAndEscapesIt() {
    String persistent =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_id1",
            "2026-12-24T15:00:00Z",
            "https://idp.example.com/slo",
            "sp-entity",
            "alice@idp",
            null,
            "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent");
    assertTrue(
        persistent.contains(
            "<saml:NameID Format=\"urn:oasis:names:tc:SAML:2.0:nameid-format:persistent\">"),
        persistent);

    String blankFormat =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_id1",
            "2026-12-24T15:00:00Z",
            "https://idp.example.com/slo",
            "sp-entity",
            "alice@idp",
            null,
            "  ");
    assertTrue(
        blankFormat.contains(
            "<saml:NameID Format=\"urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified\">"),
        blankFormat);

    // The format is asserted data: XML-breaking chars must be escaped, never break out.
    String hostile =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_id1",
            "2026-12-24T15:00:00Z",
            "https://idp.example.com/slo",
            "sp-entity",
            "alice@idp",
            null,
            "x\"&<break>");
    assertTrue(hostile.contains("Format=\"x&quot;&amp;&lt;break&gt;\""), hostile);
    assertFalse(hostile.contains("x\"&<break>"), hostile);
  }

  @Test
  void logoutRequestXmlEscapesIdentityValues() {
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_id1", "2026-12-24T15:00:00Z", "https://idp.example.com/slo", "sp-entity",
            "a<b>&\"'", null);
    assertTrue(xml.contains("a&lt;b&gt;&amp;&quot;&apos;"), xml);
  }

  // ------------------------------------------- OIDC back-channel logout (#9192)

  private static final String BACKCHANNEL_EVENT =
      "http://schemas.openid.net/event/backchannel-logout";

  private String startMockOidcIdp(RSAKey published) throws Exception {
    publishedKey.set(published);
    jwksServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    mockIssuer = "http://127.0.0.1:" + jwksServer.getAddress().getPort();
    jwksServer.createContext(
        "/jwks",
        exchange -> {
          jwksHits.incrementAndGet();
          byte[] body =
              new JWKSet(publishedKey.get().toPublicJWK())
                  .toString()
                  .getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
          }
        });
    jwksServer.createContext(
        "/.well-known/openid-configuration",
        exchange -> {
          String json =
              "{\"issuer\":\""
                  + mockIssuer
                  + "\",\"jwks_uri\":\""
                  + mockIssuer
                  + "/jwks\"}";
          byte[] body = json.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
          }
        });
    jwksServer.start();
    return mockIssuer;
  }

  private void saveBackChannelOidc(String id, boolean explicitJwksUri) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setDisplayName(id);
    body.setEnabled(true);
    body.setIssuer(mockIssuer);
    body.setClientId("cms");
    body.setClientSecret("secret");
    if (explicitJwksUri) {
      body.setJwksUri(mockIssuer + "/jwks");
    }
    adaptor.saveConfig(id, body);
  }

  private static String signLogoutToken(RSAKey key, JWTClaimsSet.Builder claims) throws Exception {
    SignedJWT jwt =
        new SignedJWT(
            new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(),
            claims.build());
    jwt.sign(new RSASSASigner(key));
    return jwt.serialize();
  }

  private JWTClaimsSet.Builder validLogoutClaims(String jti) {
    return new JWTClaimsSet.Builder()
        .issuer(mockIssuer)
        .audience("cms")
        .issueTime(new Date())
        .jwtID(jti)
        .claim("events", Map.of(BACKCHANNEL_EVENT, Map.of()))
        .claim("sub", "sub-1");
  }

  @Test
  void backChannelLogoutAcceptsValidSignedTokenWithSub() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    String token = signLogoutToken(key, validLogoutClaims("jti-1"));

    Optional<PSSsoOidcLogoutToken> verified =
        service.verifyOidcBackChannelLogout("corp", token);

    assertTrue(verified.isPresent());
    assertEquals("corp", verified.get().providerId());
    assertEquals("sub-1", verified.get().subject());
    assertNull(verified.get().sessionId());
  }

  @Test
  void backChannelLogoutAcceptsValidTokenWithSidOnly() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    JWTClaimsSet.Builder claims =
        validLogoutClaims("jti-sid")
            .claim("sub", null)
            .claim("sid", "idp-session-1");
    String token = signLogoutToken(key, claims);

    Optional<PSSsoOidcLogoutToken> verified =
        service.verifyOidcBackChannelLogout("corp", token);

    assertTrue(verified.isPresent());
    assertEquals("idp-session-1", verified.get().sessionId());
    assertNull(verified.get().subject());
  }

  @Test
  void backChannelLogoutUsesDiscoveryJwksUriWhenNoOverrideConfigured() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", false);
    String token = signLogoutToken(key, validLogoutClaims("jti-discovery"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", token).isPresent());
    assertEquals(1, jwksHits.get());
  }

  @Test
  void backChannelLogoutRejectsInvalidSignatureAndRecordsDiagnostic() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    SsoOidcJwksCache cache = new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher());
    service.setJwksCache(cache);
    RSAKey rogue = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    String token = signLogoutToken(rogue, validLogoutClaims("jti-badsig"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", token).isEmpty());
    assertTrue(
        cache.diagnostics(mockIssuer + "/jwks").lastSignatureError() != null,
        "signature failure must be recorded in JWKS diagnostics");
  }

  @Test
  void backChannelLogoutRejectsWrongIssuerAudienceAndMissingEvents() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);

    String wrongIssuer =
        signLogoutToken(
            key, validLogoutClaims("jti-iss").issuer("https://other-idp.example.com"));
    String wrongAudience =
        signLogoutToken(key, validLogoutClaims("jti-aud").audience("different-client"));
    String missingEvents =
        signLogoutToken(
            key,
            new JWTClaimsSet.Builder()
                .issuer(mockIssuer)
                .audience("cms")
                .issueTime(new Date())
                .jwtID("jti-noevents")
                .claim("sub", "sub-1"));
    String wrongEventMember =
        signLogoutToken(
            key,
            validLogoutClaims("jti-otherevent").claim("events", Map.of("urn:other:event", Map.of())));
    String nonObjectEvents =
        signLogoutToken(key, validLogoutClaims("jti-strevents").claim("events", "not-an-object"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", wrongIssuer).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", wrongAudience).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", missingEvents).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", wrongEventMember).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", nonObjectEvents).isEmpty());
  }

  @Test
  void backChannelLogoutRejectsReplayedJti() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    String token = signLogoutToken(key, validLogoutClaims("jti-replay"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", token).isPresent());
    assertTrue(
        service.verifyOidcBackChannelLogout("corp", token).isEmpty(),
        "a replayed jti must be rejected");
  }

  @Test
  void backChannelLogoutRejectsNonceMissingIdentityMissingJtiAndStaleIat() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);

    String withNonce =
        signLogoutToken(key, validLogoutClaims("jti-nonce").claim("nonce", "n-1"));
    String noIdentity =
        signLogoutToken(
            key,
            new JWTClaimsSet.Builder()
                .issuer(mockIssuer)
                .audience("cms")
                .issueTime(new Date())
                .jwtID("jti-noid")
                .claim("events", Map.of(BACKCHANNEL_EVENT, Map.of())));
    String noJti =
        signLogoutToken(
            key,
            new JWTClaimsSet.Builder()
                .issuer(mockIssuer)
                .audience("cms")
                .issueTime(new Date())
                .claim("events", Map.of(BACKCHANNEL_EVENT, Map.of()))
                .claim("sub", "sub-1"));
    String staleIat =
        signLogoutToken(
            key,
            validLogoutClaims("jti-stale")
                .issueTime(new Date(System.currentTimeMillis() - 16L * 60L * 1000L)));
    String futureIat =
        signLogoutToken(
            key,
            validLogoutClaims("jti-future")
                .issueTime(new Date(System.currentTimeMillis() + 5L * 60L * 1000L)));
    String missingIat =
        signLogoutToken(
            key,
            new JWTClaimsSet.Builder()
                .issuer(mockIssuer)
                .audience("cms")
                .jwtID("jti-noiat")
                .claim("events", Map.of(BACKCHANNEL_EVENT, Map.of()))
                .claim("sub", "sub-1"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", withNonce).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", noIdentity).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", noJti).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", staleIat).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", futureIat).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", missingIat).isEmpty());
  }

  @Test
  void backChannelLogoutRefreshesJwksOnSigningKeyRotation() throws Exception {
    RSAKey key1 = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key1);
    saveBackChannelOidc("corp", true);
    service.setJwksCache(new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher()));
    assertTrue(
        service
            .verifyOidcBackChannelLogout("corp", signLogoutToken(key1, validLogoutClaims("jti-1")))
            .isPresent());
    assertEquals(1, jwksHits.get());

    // IdP rotates its signing key to a new kid; the cached kid-1 set no longer verifies.
    RSAKey key2 = new RSAKeyGenerator(2048).keyID("kid-2").generate();
    publishedKey.set(key2);
    assertTrue(
        service
            .verifyOidcBackChannelLogout("corp", signLogoutToken(key2, validLogoutClaims("jti-2")))
            .isPresent(),
        "token signed with the rotated key must verify after one forced JWKS refresh");
    assertEquals(2, jwksHits.get());
  }

  @Test
  void backChannelLogoutRejectsUnknownDisabledAndNonOidcProps() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    // Disabled OIDC provider: config saved but not enabled.
    SsoIdpConfig disabled = new SsoIdpConfig();
    disabled.setType(SsoProviderType.OIDC);
    disabled.setEnabled(false);
    disabled.setIssuer(mockIssuer);
    disabled.setClientId("cms");
    disabled.setClientSecret("secret");
    disabled.setJwksUri(mockIssuer + "/jwks");
    adaptor.saveConfig("disabled", disabled);
    saveSaml("corp-saml", "https://idp.example.com/saml/slo");
    String token = signLogoutToken(key, validLogoutClaims("jti-provider"));

    assertTrue(service.verifyOidcBackChannelLogout("missing", token).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("disabled", token).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp-saml", token).isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", "not-a-jwt").isEmpty());
    assertTrue(service.verifyOidcBackChannelLogout("corp", "  ").isEmpty());
  }

  // ------------------------------------------------- OIDC front-channel logout (#9563)

  @Test
  void frontChannelLogoutAcceptsMatchingIssuerAndSid() {
    saveOidc("corp", "https://idp.example.com", null);

    Optional<PSSsoOidcLogoutToken> verified =
        service.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "sid-1");

    assertTrue(verified.isPresent());
    assertEquals("corp", verified.get().providerId());
    assertNull(verified.get().subject(), "front-channel notifications carry no sub");
    assertEquals("sid-1", verified.get().sessionId());
    // Trailing-slash normalization matches the back-channel issuer comparison.
    assertTrue(
        service
            .verifyOidcFrontChannelLogout("corp", "https://idp.example.com/", "sid-1")
            .isPresent());
  }

  @Test
  void frontChannelLogoutRejectsMismatchedUnknownDisabledAndNonOidc() {
    saveOidc("corp", "https://idp.example.com", null);
    SsoIdpConfig disabled = new SsoIdpConfig();
    disabled.setType(SsoProviderType.OIDC);
    disabled.setEnabled(false);
    disabled.setIssuer("https://idp.example.com");
    disabled.setClientId("cms");
    disabled.setClientSecret("secret");
    adaptor.saveConfig("disabled", disabled);
    saveSaml("corp-saml", "https://idp.example.com/saml/slo");

    assertTrue(
        service
            .verifyOidcFrontChannelLogout("corp", "https://evil.example.com", "sid-1")
            .isEmpty(),
        "mismatched iss must be rejected");
    assertTrue(
        service
            .verifyOidcFrontChannelLogout("corp", "https://idp.example.com.evil.com", "sid-1")
            .isEmpty(),
        "look-alike iss host must be rejected");
    assertTrue(service.verifyOidcFrontChannelLogout("missing", "https://idp.example.com", "sid-1").isEmpty());
    assertTrue(
        service
            .verifyOidcFrontChannelLogout("disabled", "https://idp.example.com", "sid-1")
            .isEmpty(),
        "disabled provider must be rejected");
    assertTrue(
        service
            .verifyOidcFrontChannelLogout("corp-saml", "https://idp.example.com", "sid-1")
            .isEmpty(),
        "non-OIDC provider must be rejected");
    assertTrue(service.verifyOidcFrontChannelLogout("corp", "  ", "sid-1").isEmpty());
    assertTrue(service.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "  ").isEmpty());
    assertTrue(service.verifyOidcFrontChannelLogout("corp", null, "sid-1").isEmpty());
    assertTrue(service.verifyOidcFrontChannelLogout("corp", "https://idp.example.com", null).isEmpty());
    assertTrue(
        service
            .verifyOidcFrontChannelLogout("corp", "https://idp.example.com", "x".repeat(257))
            .isEmpty(),
        "oversized sid must be rejected");
  }

  /** Mutable UTC clock for deterministic back-channel replay/issue-time checks. */
  private static final class MutableClock extends Clock {
    private Instant now;

    MutableClock(Instant start) {
      this.now = start;
    }

    void advance(Duration duration) {
      now = now.plus(duration);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return now;
    }
  }

  @Test
  void backChannelLogoutReplayGuardCoversFutureSkewedTokenAcceptanceWindow() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    Instant base = Instant.parse("2026-12-26T12:00:00Z");
    MutableClock clock = new MutableClock(base);
    SsoSingleLogoutService clocked =
        new SsoSingleLogoutService(adaptor, SsoSingleLogoutService.defaultHttpClient(), clock);
    clocked.setJwksCache(new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher()));
    // iat is 2 minutes in the future (allowed clock skew): accepted now, and still fresh until
    // base + 17 minutes (iat + 15 minutes max token age).
    String token =
        signLogoutToken(
            key,
            validLogoutClaims("jti-skew")
                .issueTime(new Date(base.toEpochMilli() + 2L * 60L * 1000L)));

    assertTrue(clocked.verifyOidcBackChannelLogout("corp", token).isPresent());
    clock.advance(Duration.ofSeconds(16L * 60L + 30L));
    assertTrue(
        clocked.verifyOidcBackChannelLogout("corp", token).isEmpty(),
        "replay guard must retain the jti for the full acceptance window including clock skew");
  }

  @Test
  void releaseReplayAllowsRetryOfSameValidTokenAfterFailedInvalidation() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    String token = signLogoutToken(key, validLogoutClaims("jti-retry"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", token).isPresent());
    assertTrue(service.verifyOidcBackChannelLogout("corp", token).isEmpty(), "replay rejected");
    service.releaseOidcBackChannelLogoutReplay("corp", token);
    assertTrue(
        service.verifyOidcBackChannelLogout("corp", token).isPresent(),
        "released jti must allow the IdP retry of the same valid token");
  }

  @Test
  void backChannelLogoutReplayRejectedAcrossInstancesSharingStateStore() throws Exception {
    // #9658 acceptance 1: two service instances over one shared store model two cluster nodes
    // (and a restart onto a fresh instance): a jti accepted on node A is a replay on node B.
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    String token = signLogoutToken(key, validLogoutClaims("jti-cluster"));

    IPSSsoStateStore sharedStore = new PSInMemorySsoStateStore();
    SsoSingleLogoutService nodeA =
        new SsoSingleLogoutService(
            adaptor,
            SsoSingleLogoutService.defaultHttpClient(),
            Clock.systemUTC(),
            SsoSingleLogoutService.DEFAULT_MAX_REPLAY_ENTRIES,
            sharedStore);
    SsoSingleLogoutService nodeB =
        new SsoSingleLogoutService(
            adaptor,
            SsoSingleLogoutService.defaultHttpClient(),
            Clock.systemUTC(),
            SsoSingleLogoutService.DEFAULT_MAX_REPLAY_ENTRIES,
            sharedStore);
    nodeA.setJwksCache(new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher()));
    nodeB.setJwksCache(new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher()));

    assertTrue(nodeA.verifyOidcBackChannelLogout("corp", token).isPresent());
    assertTrue(
        nodeB.verifyOidcBackChannelLogout("corp", token).isEmpty(),
        "jti accepted on node A must be rejected as a replay on node B");
    // Release from node B (failed invalidation) lets node A accept the redelivery.
    nodeB.releaseOidcBackChannelLogoutReplay("corp", token);
    assertTrue(nodeA.verifyOidcBackChannelLogout("corp", token).isPresent());
  }

  @Test
  void backChannelLogoutRejectsExpiredExpWhenPresent() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    String expired =
        signLogoutToken(
            key,
            validLogoutClaims("jti-expired")
                .expirationTime(new Date(System.currentTimeMillis() - 5L * 60_000L)));
    String stillValid =
        signLogoutToken(
            key,
            validLogoutClaims("jti-exp-ok")
                .expirationTime(new Date(System.currentTimeMillis() + 60_000L)));

    assertTrue(
        service.verifyOidcBackChannelLogout("corp", expired).isEmpty(),
        "an expired optional exp claim must reject the logout token");
    assertTrue(
        service.verifyOidcBackChannelLogout("corp", stillValid).isPresent(),
        "an unexpired exp claim is accepted");
  }

  @Test
  void backChannelLogoutReportsJwksAndDiscoveryUnavailableRetryably() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    SsoIdpConfig explicit = new SsoIdpConfig();
    explicit.setType(SsoProviderType.OIDC);
    explicit.setEnabled(true);
    explicit.setIssuer("http://127.0.0.1:1");
    explicit.setClientId("cms");
    explicit.setClientSecret("secret");
    explicit.setJwksUri("http://127.0.0.1:1/jwks");
    adaptor.saveConfig("down-jwks", explicit);
    SsoIdpConfig discovery = new SsoIdpConfig();
    discovery.setType(SsoProviderType.OIDC);
    discovery.setEnabled(true);
    discovery.setIssuer("http://127.0.0.1:1");
    discovery.setClientId("cms");
    discovery.setClientSecret("secret");
    adaptor.saveConfig("down-discovery", discovery);
    JWTClaimsSet.Builder claims =
        new JWTClaimsSet.Builder()
            .issuer("http://127.0.0.1:1")
            .audience("cms")
            .issueTime(new Date())
            .jwtID("jti-down")
            .claim("events", Map.of(BACKCHANNEL_EVENT, Map.of()))
            .claim("sub", "sub-1");
    String token = signLogoutToken(key, claims);

    assertThrows(
        PSSsoBackChannelLogoutUnavailableException.class,
        () -> service.verifyOidcBackChannelLogout("down-jwks", token));
    assertThrows(
        PSSsoBackChannelLogoutUnavailableException.class,
        () -> service.verifyOidcBackChannelLogout("down-discovery", token));
  }

  @Test
  void backChannelLogoutReportsRotationRefreshUnavailableRetryably() throws Exception {
    RSAKey key1 = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key1);
    saveBackChannelOidc("corp", true);
    AtomicInteger fetches = new AtomicInteger();
    SsoOidcJwksCache cache =
        new SsoOidcJwksCache(
            url -> {
              if (fetches.incrementAndGet() == 1) {
                return new JWKSet(key1.toPublicJWK()).toString();
              }
              throw new java.io.IOException("HTTP 503");
            },
            Duration.ofMinutes(5),
            Duration.ZERO,
            Clock.systemUTC());
    service.setJwksCache(cache);
    assertTrue(
        service
            .verifyOidcBackChannelLogout(
                "corp", signLogoutToken(key1, validLogoutClaims("jti-rot1")))
            .isPresent());

    RSAKey key2 = new RSAKeyGenerator(2048).keyID("kid-2").generate();
    assertThrows(
        PSSsoBackChannelLogoutUnavailableException.class,
        () ->
            service.verifyOidcBackChannelLogout(
                "corp", signLogoutToken(key2, validLogoutClaims("jti-rot2"))));
  }

  @Test
  void backChannelLogoutReplayCacheAtCapacityRejectsRetryablyWithoutEvicting() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    startMockOidcIdp(key);
    saveBackChannelOidc("corp", true);
    Instant base = Instant.parse("2026-12-26T12:00:00Z");
    MutableClock clock = new MutableClock(base);
    SsoSingleLogoutService capped =
        new SsoSingleLogoutService(
            adaptor, SsoSingleLogoutService.defaultHttpClient(), clock, 2);
    capped.setJwksCache(new SsoOidcJwksCache(SsoOidcJwksCache.defaultFetcher()));
    String token1 =
        signLogoutToken(
            key, validLogoutClaims("jti-1").issueTime(new Date(base.toEpochMilli())));
    String token2 =
        signLogoutToken(
            key, validLogoutClaims("jti-2").issueTime(new Date(base.toEpochMilli())));
    String token3 =
        signLogoutToken(
            key, validLogoutClaims("jti-3").issueTime(new Date(base.toEpochMilli())));

    assertTrue(capped.verifyOidcBackChannelLogout("corp", token1).isPresent());
    assertTrue(capped.verifyOidcBackChannelLogout("corp", token2).isPresent());
    assertThrows(
        PSSsoBackChannelLogoutUnavailableException.class,
        () -> capped.verifyOidcBackChannelLogout("corp", token3));
    assertTrue(
        capped.verifyOidcBackChannelLogout("corp", token1).isEmpty(),
        "existing unexpired replay records must be retained at capacity");
  }

  @Test
  void backChannelLogoutRejectsCrossOriginJwksUriWithoutFetching() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-9").generate();
    // Provider stored with an https issuer but a JWKS URI on a different origin.
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setEnabled(true);
    body.setIssuer("https://idp.example.com");
    body.setClientId("cms");
    body.setClientSecret("secret");
    body.setJwksUri("https://evil.example.com/jwks");
    adaptor.saveConfig("corp", body);
    String token =
        signLogoutToken(
            key,
            new JWTClaimsSet.Builder()
                .issuer("https://idp.example.com")
                .audience("cms")
                .issueTime(new Date())
                .jwtID("jti-cross-origin")
                .claim("events", Map.of(BACKCHANNEL_EVENT, Map.of()))
                .claim("sub", "sub-1"));

    assertTrue(service.verifyOidcBackChannelLogout("corp", token).isEmpty());
    assertEquals(0, jwksHits.get());
  }

  private static String buildLogoutResponseXml(
      String responseId, String inResponseTo, String statusValue) {
    StringBuilder sb = new StringBuilder();
    sb.append("<samlp:LogoutResponse xmlns:samlp=\"urn:oasis:names:tc:SAML:2.0:protocol\"");
    sb.append(" xmlns:saml=\"urn:oasis:names:tc:SAML:2.0:assertion\"");
    sb.append(" ID=\"").append(responseId).append("\" Version=\"2.0\"");
    sb.append(" IssueInstant=\"2026-12-25T00:00:00Z\"");
    sb.append(" Destination=\"https://cms.example.com/Rhythmyx/auth/saml/corp/slo\"");
    if (inResponseTo != null) {
      sb.append(" InResponseTo=\"").append(inResponseTo).append("\"");
    }
    sb.append("><saml:Issuer>https://idp.example.com/saml</saml:Issuer>");
    sb.append("<samlp:Status><samlp:StatusCode Value=\"").append(statusValue).append("\"/>");
    sb.append("</samlp:Status></samlp:LogoutResponse>");
    return sb.toString();
  }

  private String pendingRequestIdFromRedirect(String redirect) throws Exception {
    String xml = inflateBase64(queryParam(redirect, "SAMLRequest"));
    java.util.regex.Matcher matcher =
        java.util.regex.Pattern.compile("ID=\"([^\"]+)\"").matcher(xml);
    assertTrue(matcher.find(), "LogoutRequest ID not found in: " + xml);
    return matcher.group(1);
  }

  private String startSpLogout(KeyMaterial idpKey) throws Exception {
    Optional<String> redirect =
        service.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-9", null), POST_LOGOUT);
    assertTrue(redirect.isPresent());
    return pendingRequestIdFromRedirect(redirect.get());
  }

  @Test
  void verifySamlLogoutResponseAcceptsSignedPostResponseCorrelatedToPendingRequest() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String requestId = startSpLogout(idpKey);

    String xml =
        buildLogoutResponseXml("_logoutResp1", requestId, "urn:oasis:names:tc:SAML:2.0:status:Success");
    String signed = signLogoutRequestXml(xml, "_logoutResp1", idpKey);
    String base64 = Base64.getEncoder().encodeToString(signed.getBytes(StandardCharsets.UTF_8));

    Optional<PSSsoSamlLogoutResponse> verified =
        service.verifySamlLogoutResponse(
            "corp", base64, null, "https://cms.example.com/Rhythmyx");
    assertTrue(verified.isPresent());
    assertTrue(verified.get().success());
    assertTrue(verified.get().correlated());
    assertEquals(requestId, verified.get().inResponseTo());

    // Single-use correlation: replaying the same response must not verify again.
    assertTrue(
        service
            .verifySamlLogoutResponse("corp", base64, null, "https://cms.example.com/Rhythmyx")
            .isEmpty());
  }

  @Test
  void verifySamlLogoutResponseCorrelatesAcrossInstancesSharingStateStore() throws Exception {
    // #9658 acceptance 2: the LogoutRequest starts on node A, the signed LogoutResponse lands
    // on node B (separate service instance over the same shared store) and still correlates;
    // consumption is strictly single-use across both instances.
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());

    IPSSsoStateStore sharedStore = new PSInMemorySsoStateStore();
    SsoSingleLogoutService nodeA =
        new SsoSingleLogoutService(
            adaptor,
            SsoSingleLogoutService.defaultHttpClient(),
            Clock.systemUTC(),
            SsoSingleLogoutService.DEFAULT_MAX_REPLAY_ENTRIES,
            sharedStore);
    SsoSingleLogoutService nodeB =
        new SsoSingleLogoutService(
            adaptor,
            SsoSingleLogoutService.defaultHttpClient(),
            Clock.systemUTC(),
            SsoSingleLogoutService.DEFAULT_MAX_REPLAY_ENTRIES,
            sharedStore);

    Optional<String> redirect =
        nodeA.buildLogoutRedirect(
            new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-9", null), POST_LOGOUT);
    assertTrue(redirect.isPresent());
    String requestId = pendingRequestIdFromRedirect(redirect.get());

    String xml =
        buildLogoutResponseXml(
            "_logoutRespCluster", requestId, "urn:oasis:names:tc:SAML:2.0:status:Success");
    String signed = signLogoutRequestXml(xml, "_logoutRespCluster", idpKey);
    String base64 = Base64.getEncoder().encodeToString(signed.getBytes(StandardCharsets.UTF_8));

    Optional<PSSsoSamlLogoutResponse> verified =
        nodeB.verifySamlLogoutResponse(
            "corp", base64, null, "https://cms.example.com/Rhythmyx");
    assertTrue(verified.isPresent(), "LogoutResponse on node B must correlate to node A's request");
    assertTrue(verified.get().correlated());
    assertEquals(requestId, verified.get().inResponseTo());

    // Single-use across nodes: replaying the same response verifies on neither instance.
    assertTrue(
        nodeB
            .verifySamlLogoutResponse("corp", base64, null, "https://cms.example.com/Rhythmyx")
            .isEmpty());
    assertTrue(
        nodeA
            .verifySamlLogoutResponse("corp", base64, null, "https://cms.example.com/Rhythmyx")
            .isEmpty());
  }

  @Test
  void verifySamlLogoutResponseRejectsUnknownCorrelationUnsignedAndWrongKey() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial otherKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String requestId = startSpLogout(idpKey);
    String base = "https://cms.example.com/Rhythmyx";

    // Unknown InResponseTo (never issued by this SP) is rejected even with a valid signature.
    String unknownXml =
        buildLogoutResponseXml(
            "_logoutResp2", "_neverIssuedRequest12345", "urn:oasis:names:tc:SAML:2.0:status:Success");
    String unknownSigned = signLogoutRequestXml(unknownXml, "_logoutResp2", idpKey);
    assertTrue(
        service
            .verifySamlLogoutResponse(
                "corp",
                Base64.getEncoder().encodeToString(unknownSigned.getBytes(StandardCharsets.UTF_8)),
                null,
                base)
            .isEmpty());

    // Unsigned POST response is never trusted.
    String unsignedXml =
        buildLogoutResponseXml(
            "_logoutResp3", requestId, "urn:oasis:names:tc:SAML:2.0:status:Success");
    assertTrue(
        service
            .verifySamlLogoutResponse(
                "corp",
                Base64.getEncoder()
                    .encodeToString(unsignedXml.getBytes(StandardCharsets.UTF_8)),
                null,
                base)
            .isEmpty());

    // Signed by an unknown key is rejected.
    String wrongXml =
        buildLogoutResponseXml(
            "_logoutResp4", requestId, "urn:oasis:names:tc:SAML:2.0:status:Success");
    String wrongSigned = signLogoutRequestXml(wrongXml, "_logoutResp4", otherKey);
    assertTrue(
        service
            .verifySamlLogoutResponse(
                "corp",
                Base64.getEncoder().encodeToString(wrongSigned.getBytes(StandardCharsets.UTF_8)),
                null,
                base)
            .isEmpty());
  }

  @Test
  void verifySamlLogoutResponseAcceptsStagedCertificateAndReportsNonSuccess() throws Exception {
    KeyMaterial primary = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial staged = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = samlBody("https://idp.example.com/saml/slo");
    body.setDisplayName("corp");
    body.setIdpCertificate(primary.certificatePem());
    body.setIdpCertificates(List.of(new SsoIdpCertificate(staged.certificatePem(), null)));
    adaptor.saveConfig("corp", body);
    String requestId = startSpLogout(staged);
    String base = "https://cms.example.com/Rhythmyx";

    // Verified non-Success status is reported cleanly (present, success=false).
    String failureXml =
        buildLogoutResponseXml(
            "_logoutResp5", requestId, "urn:oasis:names:tc:SAML:2.0:status:Responder");
    String failureSigned = signLogoutRequestXml(failureXml, "_logoutResp5", staged);
    Optional<PSSsoSamlLogoutResponse> verified =
        service.verifySamlLogoutResponse(
            "corp",
            Base64.getEncoder().encodeToString(failureSigned.getBytes(StandardCharsets.UTF_8)),
            null,
            base);
    assertTrue(verified.isPresent(), "staged-certificate signature must verify during rollover");
    assertFalse(verified.get().success());
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:status:Responder", verified.get().statusCode());
  }

  @Test
  void verifySamlLogoutResponseAcceptsSignedRedirectBinding() throws Exception {
    KeyMaterial idpKey = SsoSamlTestSupport.newKeyMaterial();
    saveSamlWithIdpCertificate("corp", "https://idp.example.com/saml/slo", idpKey.certificatePem());
    String requestId = startSpLogout(idpKey);

    String xml =
        buildLogoutResponseXml("_logoutResp6", requestId, "urn:oasis:names:tc:SAML:2.0:status:Success");
    String baseQuery =
        "SAMLResponse="
            + urlEncode(SsoSingleLogoutService.deflateAndBase64(xml))
            + "&RelayState=relay-state";
    String signedQuery = signIdpRedirectQuery(idpKey, baseQuery);

    Optional<PSSsoSamlLogoutResponse> verified =
        service.verifySamlLogoutResponse(
            "corp", null, signedQuery, "https://cms.example.com/Rhythmyx");
    assertTrue(verified.isPresent());
    assertTrue(verified.get().success());
    assertTrue(verified.get().correlated());

    // The same redirect query without its signature is never trusted.
    assertTrue(
        service
            .verifySamlLogoutResponse(
                "corp", null, baseQuery, "https://cms.example.com/Rhythmyx")
            .isEmpty());
  }
}
