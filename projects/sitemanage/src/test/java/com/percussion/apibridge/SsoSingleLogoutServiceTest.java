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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.sso.PSSsoSamlLogoutIdentity;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.Signature;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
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
  void logoutRequestXmlEscapesIdentityValues() {
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_id1", "2026-12-24T15:00:00Z", "https://idp.example.com/slo", "sp-entity",
            "a<b>&\"'", null);
    assertTrue(xml.contains("a&lt;b&gt;&amp;&quot;&apos;"), xml);
  }
}
