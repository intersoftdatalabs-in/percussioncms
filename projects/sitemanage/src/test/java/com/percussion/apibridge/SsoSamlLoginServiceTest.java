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

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpCertificate;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.rest.sso.SsoRoleSyncMode;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoSamlException;
import com.percussion.services.auth.sso.PSSsoSamlException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoSamlLoginResult;
import com.percussion.services.auth.sso.PSSsoSamlLoginStart;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import com.percussion.services.auth.sso.SsoSamlTestSupport.ResponseSpec;
import com.percussion.services.auth.sso.SsoSamlTestSupport.SignedResponse;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.Signature;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.Inflater;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/** SAML 2.0 SP metadata, AuthnRequest, assertion validation, replay/XXE protection, role mapping (#8980). */
@Tag("UnitTest")
class SsoSamlLoginServiceTest {

  private static final String BASE_URL = "https://cms.example.com/Rhythmyx";
  private static final String PROVIDER = "corp";
  private static final String IDP_ENTITY = "https://idp.example.com/saml";
  private static final String IDP_SSO = "https://idp.example.com/saml/sso";
  private static final String IDP_SLO = "https://idp.example.com/saml/slo";
  private static final String SP_ENTITY = BASE_URL + "/auth/saml/corp";
  private static final String ACS = SP_ENTITY + "/acs";
  private static final String REQUEST_ID = "_req1234567890abcdefghij";
  private static final String RELAY_STATE = "relayState0123456789abcdefghijklmno";
  private static final Instant NOW = Instant.parse("2026-12-24T15:00:00Z");

  private static final SsoIdpConfigAdaptor.SecretCipher FAKE_CIPHER =
      new SsoIdpConfigAdaptor.SecretCipher() {
        @Override
        public String encrypt(String plaintext) {
          return "ENCFAKE:"
              + java.util.Base64.getEncoder()
                  .encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
        }

        @Override
        public String decrypt(String ciphertext) {
          if (ciphertext == null || !ciphertext.startsWith("ENCFAKE:")) {
            return null;
          }
          return new String(
              java.util.Base64.getDecoder().decode(ciphertext.substring("ENCFAKE:".length())),
              StandardCharsets.UTF_8);
        }
      };

  @TempDir Path tempDir;

  private KeyMaterial key;
  private AtomicReference<Path> registryFile;
  private SsoIdpConfigAdaptor adaptor;
  private FakeRoleDirectory directory;
  private SsoSamlLoginService service;

  @BeforeEach
  void setUp() throws Exception {
    key = SsoSamlTestSupport.newKeyMaterial();
    registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    adaptor = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    adaptor.saveConfig(
        PROVIDER,
        samlBody(
            false,
            List.of(new ClaimRoleMapping("groups", "cms-editors", "editor"))));
    directory = new FakeRoleDirectory(List.of("Admin", "Editor", "Viewer"));
    service =
        new SsoSamlLoginService(
            adaptor, directory, Clock.fixed(NOW, ZoneOffset.UTC));
  }

  private SsoIdpConfig samlBody(boolean jit, List<ClaimRoleMapping> mappings) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.SAML);
    body.setEnabled(true);
    body.setEntityId(IDP_ENTITY);
    body.setSsoServiceUrl(IDP_SSO);
    body.setSloServiceUrl(IDP_SLO);
    body.setIdpCertificate(key.certificatePem());
    body.setJitProvisioningEnabled(jit);
    body.setClaimRoleMappings(mappings);
    return body;
  }

  private void configure(boolean jit, List<ClaimRoleMapping> mappings) {
    adaptor.saveConfig(PROVIDER, samlBody(jit, mappings));
  }

  private void configureAuthoritative(boolean jit, List<ClaimRoleMapping> mappings) {
    SsoIdpConfig body = samlBody(jit, mappings);
    body.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    adaptor.saveConfig(PROVIDER, body);
  }

  private void configureStable(
      boolean jit, List<ClaimRoleMapping> mappings, String stableAttribute) {
    SsoIdpConfig body = samlBody(jit, mappings);
    body.setStableAttribute(stableAttribute);
    adaptor.saveConfig(PROVIDER, body);
  }

  private void configureNameIdFormat(
      boolean jit, List<ClaimRoleMapping> mappings, String nameIdFormat) {
    SsoIdpConfig body = samlBody(jit, mappings);
    body.setNameIdFormat(nameIdFormat);
    adaptor.saveConfig(PROVIDER, body);
  }

  private static PSSsoSamlLoginState pending(long createdAt) {
    return new PSSsoSamlLoginState(
        PROVIDER, REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", createdAt);
  }

  private static ResponseSpec validSpec(String requestId) {
    ResponseSpec spec = new ResponseSpec();
    spec.issuer = IDP_ENTITY;
    spec.destination = ACS;
    spec.audience = SP_ENTITY;
    spec.recipient = ACS;
    spec.inResponseTo = requestId;
    spec.conditionsNotBefore = NOW.minusSeconds(60).toString();
    spec.conditionsNotOnOrAfter = NOW.plusSeconds(300).toString();
    spec.confirmationNotOnOrAfter = NOW.plusSeconds(300).toString();
    spec.nameId = "alice";
    spec.attributes.put("email", List.of("alice@example.com"));
    spec.attributes.put("displayName", List.of("Alice Example"));
    spec.attributes.put("groups", List.of("cms-editors"));
    return spec;
  }

  private SignedResponse sign(ResponseSpec spec) throws Exception {
    return SsoSamlTestSupport.signAssertion(spec, key);
  }

  private PSSsoSamlLoginResult complete(SignedResponse response) throws Exception {
    return service.completeLogin(PROVIDER, response.base64, pending(NOW.toEpochMilli()), BASE_URL);
  }

  private ErrorCode rejection(SignedResponse response) throws Exception {
    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER, response.base64, pending(NOW.toEpochMilli()), BASE_URL));
    return ex.getErrorCode();
  }

  @Test
  void metadataDocumentsEntityAcsSloAndSigningCertificate() throws Exception {
    SsoIdpConfig certBody = samlBody(false, List.of());
    certBody.setSigningCertificate(key.certificatePem());
    certBody.setSigningPrivateKey("sp-signing-private-key");
    adaptor.saveConfig("corp-cert", certBody);

    String xml = service.buildSpMetadata("corp-cert", BASE_URL + "/");
    Document doc = SsoSamlTestSupport.parseXml(xml);
    Element root = doc.getDocumentElement();
    assertEquals("EntityDescriptor", root.getLocalName());
    assertEquals(BASE_URL + "/auth/saml/corp-cert", root.getAttribute("entityID"));
    assertEquals(
        1, doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "SPSSODescriptor").getLength());
    Element acs =
        (Element)
            doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "AssertionConsumerService")
                .item(0);
    assertEquals(BASE_URL + "/auth/saml/corp-cert/acs", acs.getAttribute("Location"));
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST", acs.getAttribute("Binding"));
    assertEquals(2, doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "SingleLogoutService").getLength());
    Element slo =
        (Element)
            doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "SingleLogoutService")
                .item(0);
    assertEquals(BASE_URL + "/auth/saml/corp-cert/slo", slo.getAttribute("Location"));
    Element cert =
        (Element)
            doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "X509Certificate")
                .item(0);
    assertEquals(key.certificateBase64(), cert.getTextContent().trim());
    assertTrue(xml.contains("WantAssertionsSigned=\"true\""));

    SsoIdpConfigAdaptor nonAdmin =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);
    SsoIdpConfig seam = nonAdmin.findSamlConfigForLogin("corp-cert").orElseThrow();
    assertEquals("corp-cert", seam.getId());
    assertNull(seam.getSigningPrivateKey(), "login seam must never expose the signing key");
    assertEquals(Boolean.TRUE, seam.getSigningPrivateKeyConfigured());
  }

  @Test
  void metadataOmitsKeyDescriptorWhenNoSigningCertificateConfigured() throws Exception {
    String xml = service.buildSpMetadata(PROVIDER, BASE_URL);
    Document doc = SsoSamlTestSupport.parseXml(xml);
    assertEquals(
        0,
        doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "X509Certificate")
            .getLength());
    assertEquals(
        1,
        doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "AssertionConsumerService")
            .getLength());
  }

  // ------------------------------------------------ assertion NameID format preservation (#9354)

  @Test
  void completeLoginPreservesAssertionNameIdFormat() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_PERSISTENT;
    PSSsoSamlLoginResult result = complete(sign(spec));
    assertEquals("alice", result.subject());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, result.nameIdFormat());
  }

  @Test
  void completeLoginWithoutAssertionNameIdFormatLeavesItNull() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    PSSsoSamlLoginResult result = complete(sign(validSpec(REQUEST_ID)));
    assertEquals("alice", result.subject());
    assertNull(result.nameIdFormat(), "no Format attribute must stay null (logout falls back)");
  }

  // ------------------------------------------------ encrypted assertions (#9272)

  private KeyMaterial configureEncryptionProvider(String provider) throws Exception {
    KeyMaterial spEncryption = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body =
        samlBody(
            true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    body.setEncryptionCertificate(spEncryption.certificatePem());
    body.setEncryptionPrivateKey(spEncryption.privateKeyPkcs8Pem());
    adaptor.saveConfig(provider, body);
    return spEncryption;
  }

  private ResponseSpec validSpecFor(String provider) {
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.destination = BASE_URL + "/auth/saml/" + provider + "/acs";
    spec.recipient = spec.destination;
    spec.audience = BASE_URL + "/auth/saml/" + provider;
    return spec;
  }

  private PSSsoSamlLoginState pendingFor(String provider) {
    return new PSSsoSamlLoginState(
        provider, REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli());
  }

  @Test
  void encryptedAssertionRoundTripsWithGcmAndRsaOaep() throws Exception {
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc");
    SignedResponse signed = sign(validSpecFor("corp-enc"));
    SignedResponse encrypted = SsoSamlTestSupport.encryptAssertion(signed, spEncryption);
    assertTrue(encrypted.xml.contains("EncryptedAssertion"));
    assertFalse(encrypted.xml.contains("alice@example.com"), "assertion must be ciphertext");

    PSSsoSamlLoginResult result =
        service.completeLogin("corp-enc", encrypted.base64, pendingFor("corp-enc"), BASE_URL);
    assertEquals("alice", result.userName());
    assertEquals(List.of("Editor"), result.roles());
  }

  @Test
  void encryptedAssertionRoundTripsWithCbcAndRsaOaep() throws Exception {
    // CBC data encryption with XML-Enc 1.1 RSA-OAEP (explicit SHA-256 digest + mgf1sha256):
    // legacy rsa-oaep-mgf1p without an MGF element resolves to MGF1-SHA1 per spec and is
    // rejected by the allowlist (see encryptedAssertionOmittedOaepParametersResolveToSha1Defaults).
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-cbc");
    SignedResponse signed = sign(validSpecFor("corp-enc-cbc"));
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertion(
            signed,
            spEncryption,
            "http://www.w3.org/2001/04/xmlenc#aes256-cbc",
            "http://www.w3.org/2009/xmlenc11#rsa-oaep");

    PSSsoSamlLoginResult result =
        service.completeLogin("corp-enc-cbc", encrypted.base64, pendingFor("corp-enc-cbc"), BASE_URL);
    assertEquals("alice", result.userName());
  }

  @Test
  void encryptedAssertionWithSiblingEncryptedKeyRoundTrips() throws Exception {
    // Codex P2 (#9272): EncryptedKey beside EncryptedData (EncryptedElementType placement).
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-sibling");
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertionSiblingKey(
            sign(validSpecFor("corp-enc-sibling")), spEncryption);

    PSSsoSamlLoginResult result =
        service.completeLogin(
            "corp-enc-sibling", encrypted.base64, pendingFor("corp-enc-sibling"), BASE_URL);
    assertEquals("alice", result.userName());
  }

  @Test
  void encryptedAssertionWithOnlyResponseSignatureValidatesOverEncryptedForm() throws Exception {
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-resp");
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptUnsignedAssertionAndSignResponse(
            validSpecFor("corp-enc-resp"), key, spEncryption);

    PSSsoSamlLoginResult result =
        service.completeLogin("corp-enc-resp", encrypted.base64, pendingFor("corp-enc-resp"), BASE_URL);
    assertEquals("alice", result.userName());
  }

  @Test
  void encryptedAssertionRoundTripsWithCbcLegacyOaepExplicitParams() throws Exception {
    // #9376: AES-CBC + legacy rsa-oaep-mgf1p URI carrying explicit SHA-256 DigestMethod
    // and MGF elements (the legacy shape real IdPs emit) decrypts and validates; only the
    // omitted-parameter SHA-1-default form is rejected (see the omitted-parameters case).
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-legacy");
    SignedResponse signed = sign(validSpecFor("corp-enc-legacy"));
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertionLegacyOaepExplicitParams(signed, spEncryption);
    assertTrue(encrypted.xml.contains("http://www.w3.org/2001/04/xmlenc#aes256-cbc"));
    assertTrue(encrypted.xml.contains("http://www.w3.org/2001/04/xmlenc#rsa-oaep-mgf1p"));
    assertTrue(encrypted.xml.contains("mgf1sha256"), "explicit MGF must be present");

    PSSsoSamlLoginResult result =
        service.completeLogin(
            "corp-enc-legacy", encrypted.base64, pendingFor("corp-enc-legacy"), BASE_URL);
    assertEquals("alice", result.userName());
    assertEquals(List.of("Editor"), result.roles());
  }

  @Test
  void encryptedAssertionWithMultipleKeysFirstWrongKeyRoundTrips() throws Exception {
    // #9376 key-rollover advertisement: the session key is wrapped first to a superseded
    // SP key the server does not hold, then to the configured SP key. Trial unwrap must
    // skip the failing entry and sign in with the second.
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-rollover");
    KeyMaterial supersededSp = SsoSamlTestSupport.newKeyMaterial();
    SignedResponse signed = sign(validSpecFor("corp-enc-rollover"));
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertionWithMultipleKeys(
            signed, List.of(supersededSp, spEncryption));
    var encryptedDoc = SsoSamlTestSupport.parseXml(encrypted.xml);
    assertEquals(
        2,
        encryptedDoc
            .getElementsByTagNameNS("http://www.w3.org/2001/04/xmlenc#", "EncryptedKey")
            .getLength(),
        "fixture must carry two EncryptedKey entries");

    PSSsoSamlLoginResult result =
        service.completeLogin(
            "corp-enc-rollover", encrypted.base64, pendingFor("corp-enc-rollover"), BASE_URL);
    assertEquals("alice", result.userName());
    assertEquals(List.of("Editor"), result.roles());
  }

  @Test
  void encryptedAssertionWithWrongSpKeyIsRejected() throws Exception {
    configureEncryptionProvider("corp-enc");
    KeyMaterial otherSp = SsoSamlTestSupport.newKeyMaterial();
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertion(sign(validSpecFor("corp-enc")), otherSp);

    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc", encrypted.base64, pendingFor("corp-enc"), BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, ex.getErrorCode());
    assertTrue(ex.getMessage().contains("could not be decrypted"), ex.getMessage());
  }

  @Test
  void encryptedAssertionWithoutConfiguredEncryptionPairIsConfigError() throws Exception {
    KeyMaterial spEncryption = SsoSamlTestSupport.newKeyMaterial();
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertion(sign(validSpec(REQUEST_ID)), spEncryption);

    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER, encrypted.base64, pending(NOW.toEpochMilli()), BASE_URL));
    assertEquals(ErrorCode.CONFIG_ERROR, ex.getErrorCode());
  }

  @Test
  void encryptedAssertionDisallowedAlgorithmsAreRejectedClearly() throws Exception {
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-alg");
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertion(sign(validSpecFor("corp-enc-alg")), spEncryption);

    String weakData =
        encrypted.xml.replace(
            "http://www.w3.org/2009/xmlenc11#aes256-gcm",
            "http://www.w3.org/2001/04/xmlenc#tripledes-cbc");
    PSSsoSamlException dataEx =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc-alg",
                    SsoSamlTestSupport.base64(weakData),
                    pendingFor("corp-enc-alg"),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, dataEx.getErrorCode());
    assertTrue(dataEx.getMessage().contains("data algorithm is not allowed"), dataEx.getMessage());

    String weakTransport =
        encrypted.xml.replace(
            "http://www.w3.org/2009/xmlenc11#rsa-oaep",
            "http://www.w3.org/2001/04/xmlenc#rsa-1_5");
    PSSsoSamlException transportEx =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc-alg",
                    SsoSamlTestSupport.base64(weakTransport),
                    pendingFor("corp-enc-alg"),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, transportEx.getErrorCode());
    assertTrue(
        transportEx.getMessage().contains("key transport algorithm is not allowed"),
        transportEx.getMessage());
  }

  @Test
  void encryptedAssertionUnsupportedEncryptedDataTypeIsRejected() throws Exception {
    // Erlang BLOCK (#9272 follow-up): XML Encryption defines Type on EncryptedData. The
    // decryptor previously read it from the EncryptedAssertion wrapper, so the allowlist
    // never fired and an unsupported EncryptedData Type was accepted. A well-formed,
    // otherwise-valid encrypted assertion carrying an unsupported Type must be rejected
    // before decryption (on the old code this login succeeded).
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-type");
    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertion(sign(validSpecFor("corp-enc-type")), spEncryption);
    assertTrue(
        encrypted.xml.contains("Type=\"http://www.w3.org/2001/04/xmlenc#Element\""),
        "fixture must carry the EncryptedData Type to replace");

    String unsupportedType =
        encrypted.xml.replace(
            "Type=\"http://www.w3.org/2001/04/xmlenc#Element\"",
            "Type=\"http://www.w3.org/2001/04/xmlenc#UnsupportedType\"");
    assertFalse(
        unsupportedType.equals(encrypted.xml), "fixture Type replacement must apply");

    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc-type",
                    SsoSamlTestSupport.base64(unsupportedType),
                    pendingFor("corp-enc-type"),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, ex.getErrorCode());
    assertTrue(ex.getMessage().contains("type is not supported"), ex.getMessage());
  }

  @Test
  void encryptedAssertionOmittedOaepParametersResolveToSha1DefaultsAndAreRejected()
      throws Exception {
    // Codex round-2 (#9272): XML Encryption s5.5.2 defaults an omitted DigestMethod to SHA-1
    // and an omitted MGF to MGF1-SHA1 (fixed for rsa-oaep-mgf1p) — the allowlist rejects the
    // resolved SHA-1 parameters instead of substituting stronger ones the sender never used.
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-oaep-defaults");

    SignedResponse legacyNoMgf =
        SsoSamlTestSupport.encryptAssertion(
            sign(validSpecFor("corp-enc-oaep-defaults")),
            spEncryption,
            "http://www.w3.org/2001/04/xmlenc#aes256-cbc",
            "http://www.w3.org/2001/04/xmlenc#rsa-oaep-mgf1p");
    PSSsoSamlException mgfEx =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc-oaep-defaults",
                    legacyNoMgf.base64,
                    pendingFor("corp-enc-oaep-defaults"),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, mgfEx.getErrorCode());
    assertTrue(mgfEx.getMessage().contains("OAEP MGF algorithm is not allowed"), mgfEx.getMessage());

    SignedResponse encrypted =
        SsoSamlTestSupport.encryptAssertion(sign(validSpecFor("corp-enc-oaep-defaults")), spEncryption);
    String noDigest =
        encrypted.xml.replace(
            "<ds:DigestMethod Algorithm=\"http://www.w3.org/2001/04/xmlenc#sha256\"/>", "");
    assertFalse(noDigest.equals(encrypted.xml), "fixture must contain a DigestMethod to remove");
    PSSsoSamlException digestEx =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc-oaep-defaults",
                    SsoSamlTestSupport.base64(noDigest),
                    pendingFor("corp-enc-oaep-defaults"),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, digestEx.getErrorCode());
    assertTrue(
        digestEx.getMessage().contains("OAEP digest algorithm is not allowed"),
        digestEx.getMessage());
  }

  @Test
  void metadataPublishesEncryptionKeyDescriptorWhenConfigured() throws Exception {
    KeyMaterial spEncryption = configureEncryptionProvider("corp-enc-meta");
    String xml = service.buildSpMetadata("corp-enc-meta", BASE_URL);
    Document doc = SsoSamlTestSupport.parseXml(xml);
    var descriptors =
        doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "KeyDescriptor");
    assertEquals(1, descriptors.getLength());
    assertEquals("encryption", ((Element) descriptors.item(0)).getAttribute("use"));
    assertTrue(xml.contains(spEncryption.certificateBase64()));
    assertFalse(xml.contains("use=\"signing\""), "no signing pair configured on this provider");
  }

  // ------------------------------------------------ SAML protocol options & SP rollover (#9317)

  private static final String REQUIRED_CONTEXT =
      "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport";

  private static java.util.List<Element> keyDescriptors(Document doc) {
    java.util.List<Element> out = new ArrayList<>();
    var nodes =
        doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "KeyDescriptor");
    for (int i = 0; i < nodes.getLength(); i++) {
      out.add((Element) nodes.item(i));
    }
    return out;
  }

  private static String descriptorCertificate(Element descriptor) {
    return descriptor
        .getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "X509Certificate")
        .item(0)
        .getTextContent()
        .trim();
  }

  @Test
  void metadataPublishesStagedSecondaryKeyDescriptors() throws Exception {
    KeyMaterial stagedSigning = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial stagedEncryption = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = samlBody(false, List.of());
    body.setSigningCertificate(key.certificatePem());
    body.setSigningPrivateKey(key.privateKeyPkcs8Pem());
    body.setSecondarySigningCertificate(stagedSigning.certificatePem());
    body.setSecondarySigningPrivateKey(stagedSigning.privateKeyPkcs8Pem());
    body.setEncryptionCertificate(key.certificatePem());
    body.setEncryptionPrivateKey(key.privateKeyPkcs8Pem());
    body.setSecondaryEncryptionCertificate(stagedEncryption.certificatePem());
    body.setSecondaryEncryptionPrivateKey(stagedEncryption.privateKeyPkcs8Pem());
    adaptor.saveConfig("corp-rollover", body);

    String xml = service.buildSpMetadata("corp-rollover", BASE_URL);
    Document doc = SsoSamlTestSupport.parseXml(xml);
    java.util.List<Element> descriptors = keyDescriptors(doc);
    assertEquals(4, descriptors.size(), xml);
    assertEquals("signing", descriptors.get(0).getAttribute("use"));
    assertEquals(key.certificateBase64(), descriptorCertificate(descriptors.get(0)));
    assertEquals("signing", descriptors.get(1).getAttribute("use"));
    assertEquals(stagedSigning.certificateBase64(), descriptorCertificate(descriptors.get(1)));
    assertEquals("encryption", descriptors.get(2).getAttribute("use"));
    assertEquals(key.certificateBase64(), descriptorCertificate(descriptors.get(2)));
    assertEquals("encryption", descriptors.get(3).getAttribute("use"));
    assertEquals(stagedEncryption.certificateBase64(), descriptorCertificate(descriptors.get(3)));
    // Private key material is never published, and the login seam never returns it.
    assertFalse(xml.contains("PRIVATE KEY"), xml);
    SsoIdpConfig seam = adaptor.findSamlConfigForLogin("corp-rollover").orElseThrow();
    assertNull(seam.getSecondarySigningPrivateKey());
    assertNull(seam.getSecondaryEncryptionPrivateKey());
    assertEquals(Boolean.TRUE, seam.getSecondarySigningPrivateKeyConfigured());
    assertEquals(Boolean.TRUE, seam.getSecondaryEncryptionPrivateKeyConfigured());
    assertEquals(2, seam.effectiveSigningCertificates().size());
    assertEquals(2, seam.effectiveEncryptionCertificates().size());
  }

  @Test
  void metadataRejectsInvalidStagedSpCertificate() throws Exception {
    SsoIdpConfig body = samlBody(false, List.of());
    body.setSigningCertificate(key.certificatePem());
    body.setSigningPrivateKey(key.privateKeyPkcs8Pem());
    body.setSecondarySigningCertificate("not-a-certificate");
    body.setSecondarySigningPrivateKey("staged-signing-key");
    adaptor.saveConfig("corp-bad-staged", body);

    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class, () -> service.buildSpMetadata("corp-bad-staged", BASE_URL));
    assertEquals(ErrorCode.CONFIG_ERROR, ex.getErrorCode());
    assertTrue(ex.getMessage().contains("staged SP signing certificate"), ex.getMessage());
  }

  @Test
  void metadataAndAuthnRequestUseConfiguredNameIdFormat() throws Exception {
    SsoIdpConfig body = samlBody(false, List.of());
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT);
    adaptor.saveConfig("corp-nameid", body);

    String metadata = service.buildSpMetadata("corp-nameid", BASE_URL);
    assertTrue(
        metadata.contains(
            "<md:NameIDFormat>" + SsoIdpConfig.NAMEID_FORMAT_PERSISTENT + "</md:NameIDFormat>"),
        metadata);

    PSSsoSamlLoginStart start =
        service.startLogin("corp-nameid", BASE_URL, null, null, null);
    String requestXml = inflateRedirectRequest(start.redirectUrl());
    Document doc = SsoSamlTestSupport.parseXml(requestXml);
    Element policy =
        (Element)
            doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:protocol", "NameIDPolicy")
                .item(0);
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, policy.getAttribute("Format"));
    assertEquals("true", policy.getAttribute("AllowCreate"));
  }

  @Test
  void legacyStoredTransientAuthnRequestOmitsAllowCreate() throws Exception {
    // SAML 2.0 Errata E14 (§3.4.1.1): AllowCreate MUST NOT be used with the transient
    // format, so the emitted NameIDPolicy carries Format only — no AllowCreate attribute.
    // Transient without a stable attribute is rejected on save (#9354 round 3), so this
    // seeds a legacy stored entry (no stable attribute) by rewriting the
    // registry file directly and pins the protocol-correct legacy behavior.
    SsoIdpConfig body = samlBody(false, List.of());
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT);
    adaptor.saveConfig("corp-transient", body);
    String registry = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(registry.contains(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT), registry);
    Files.writeString(
        registryFile.get(),
        registry.replace(
            SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, SsoIdpConfig.NAMEID_FORMAT_TRANSIENT),
        StandardCharsets.UTF_8);

    PSSsoSamlLoginStart start = service.startLogin("corp-transient", BASE_URL, null, null, null);
    String requestXml = inflateRedirectRequest(start.redirectUrl());
    Document doc = SsoSamlTestSupport.parseXml(requestXml);
    Element policy =
        (Element)
            doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:protocol", "NameIDPolicy")
                .item(0);
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT, policy.getAttribute("Format"));
    assertFalse(policy.hasAttribute("AllowCreate"), requestXml);
    assertEquals("", policy.getAttribute("AllowCreate"));
  }

  @Test
  void transientWithStableAttributeSavesAndOmitsAllowCreate() throws Exception {
    // #9416: transient is now saveable (no registry rewrite) when a stable attribute is
    // configured; the emitted NameIDPolicy still omits AllowCreate (Errata E14), and the
    // SP metadata advertises the transient format.
    SsoIdpConfig body = samlBody(false, List.of());
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT);
    body.setStableAttribute("uid");
    assertEquals(
        SsoIdpConfig.NAMEID_FORMAT_TRANSIENT,
        adaptor.saveConfig("corp-transient-stable", body).getNameIdFormat());

    String metadata = service.buildSpMetadata("corp-transient-stable", BASE_URL);
    assertTrue(
        metadata.contains(
            "<md:NameIDFormat>" + SsoIdpConfig.NAMEID_FORMAT_TRANSIENT + "</md:NameIDFormat>"),
        metadata);

    PSSsoSamlLoginStart start =
        service.startLogin("corp-transient-stable", BASE_URL, null, null, null);
    String requestXml = inflateRedirectRequest(start.redirectUrl());
    Document doc = SsoSamlTestSupport.parseXml(requestXml);
    Element policy =
        (Element)
            doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:protocol", "NameIDPolicy")
                .item(0);
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT, policy.getAttribute("Format"));
    assertFalse(policy.hasAttribute("AllowCreate"), requestXml);
  }

  @Test
  void authnRequestCarriesForceAuthnAndRequestedAuthnContextOnlyWhenConfigured() throws Exception {
    // Historical defaults: no ForceAuthn attribute, no RequestedAuthnContext element.
    PSSsoSamlLoginStart defaults = service.startLogin(PROVIDER, BASE_URL, null, null, null);
    String defaultXml = inflateRedirectRequest(defaults.redirectUrl());
    Document defaultDoc = SsoSamlTestSupport.parseXml(defaultXml);
    assertEquals("", defaultDoc.getDocumentElement().getAttribute("ForceAuthn"));
    assertEquals(
        0,
        defaultDoc
            .getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:protocol", "RequestedAuthnContext")
            .getLength());

    SsoIdpConfig body = samlBody(false, List.of());
    body.setForceAuthn(true);
    body.setAuthnContextClassRef(REQUIRED_CONTEXT);
    adaptor.saveConfig("corp-force", body);
    PSSsoSamlLoginStart start = service.startLogin("corp-force", BASE_URL, null, null, null);
    String requestXml = inflateRedirectRequest(start.redirectUrl());
    Document doc = SsoSamlTestSupport.parseXml(requestXml);
    assertEquals("true", doc.getDocumentElement().getAttribute("ForceAuthn"));
    Element requested =
        (Element)
            doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:protocol", "RequestedAuthnContext")
                .item(0);
    assertEquals("exact", requested.getAttribute("Comparison"));
    assertEquals(REQUIRED_CONTEXT, requested.getTextContent().trim());
  }

  @Test
  void assertionAuthnContextMustMatchWhenRequired() throws Exception {
    SsoIdpConfig body =
        samlBody(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    body.setAuthnContextClassRef(REQUIRED_CONTEXT);
    adaptor.saveConfig("corp-context", body);

    // Mismatching context is rejected.
    ResponseSpec mismatch = validSpecFor("corp-context");
    mismatch.authnContextClassRefs = new ArrayList<>(List.of("urn:example:other-context"));
    SignedResponse mismatchSigned = sign(mismatch);
    PSSsoSamlException mismatchEx =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-context", mismatchSigned.base64, pendingFor("corp-context"), BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, mismatchEx.getErrorCode());

    // Missing AuthnStatement never satisfies a requirement.
    ResponseSpec missing = validSpecFor("corp-context");
    SignedResponse missingSigned = sign(missing);
    PSSsoSamlException missingEx =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-context", missingSigned.base64, pendingFor("corp-context"), BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, missingEx.getErrorCode());

    // The exact required context (even alongside an additional class ref) completes sign-in.
    ResponseSpec matching = validSpecFor("corp-context");
    matching.authnContextClassRefs =
        new ArrayList<>(List.of("urn:example:other-context", REQUIRED_CONTEXT));
    PSSsoSamlLoginResult result =
        service.completeLogin(
            "corp-context", sign(matching).base64, pendingFor("corp-context"), BASE_URL);
    assertEquals("alice", result.userName());
  }

  @Test
  void encryptedAssertionToStagedSecondaryKeyDecryptsDuringRollover() throws Exception {
    KeyMaterial primaryEncryption = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial stagedEncryption = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body =
        samlBody(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    body.setEncryptionCertificate(primaryEncryption.certificatePem());
    body.setEncryptionPrivateKey(primaryEncryption.privateKeyPkcs8Pem());
    body.setSecondaryEncryptionCertificate(stagedEncryption.certificatePem());
    body.setSecondaryEncryptionPrivateKey(stagedEncryption.privateKeyPkcs8Pem());
    adaptor.saveConfig("corp-enc-rollover", body);

    // The IdP encrypted to the staged certificate published during rollover.
    SignedResponse signed = sign(validSpecFor("corp-enc-rollover"));
    SignedResponse encrypted = SsoSamlTestSupport.encryptAssertion(signed, stagedEncryption);
    PSSsoSamlLoginResult result =
        service.completeLogin(
            "corp-enc-rollover", encrypted.base64, pendingFor("corp-enc-rollover"), BASE_URL);
    assertEquals("alice", result.userName());

    // A key that is neither primary nor staged still cannot decrypt.
    KeyMaterial unrelated = SsoSamlTestSupport.newKeyMaterial();
    SignedResponse wrongKeyEncrypted =
        SsoSamlTestSupport.encryptAssertion(sign(validSpecFor("corp-enc-rollover")), unrelated);
    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    "corp-enc-rollover",
                    wrongKeyEncrypted.base64,
                    pendingFor("corp-enc-rollover"),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_RESPONSE, ex.getErrorCode());
  }

  @Test
  void metadataRejectsUnknownOrNonSamlProviders() {
    assertThrows(
        PSSsoSamlException.class, () -> service.buildSpMetadata("missing", BASE_URL));
    SsoIdpConfig oidc = new SsoIdpConfig();
    oidc.setType(SsoProviderType.OIDC);
    oidc.setIssuer("https://idp.example.com");
    oidc.setClientId("cms");
    oidc.setClientSecret("secret");
    adaptor.saveConfig("oidc", oidc);
    PSSsoSamlException ex =
        assertThrows(PSSsoSamlException.class, () -> service.buildSpMetadata("oidc", BASE_URL));
    assertEquals(ErrorCode.PROVIDER_UNSUPPORTED, ex.getErrorCode());
  }

  @Test
  void startLoginRedirectBuildsSignedSafeAuthnRequestAndPendingState() throws Exception {
    PSSsoSamlLoginStart start =
        service.startLogin(PROVIDER, BASE_URL, "/cm/app/", "fr_fr", null);

    assertFalse(start.isPostBinding());
    assertNull(start.postHtml());
    assertTrue(start.redirectUrl().startsWith(IDP_SSO + "?"));
    assertTrue(start.redirectUrl().contains("SAMLRequest="));
    assertTrue(start.redirectUrl().contains("RelayState=" + start.state().relayState()));
    assertEquals(PROVIDER, start.state().providerId());
    assertEquals(NOW.toEpochMilli(), start.state().createdAtEpochMs());
    assertEquals("/cm/app/", start.state().postLoginRedirect());
    assertEquals("fr-fr", start.state().locale());
    assertTrue(start.state().requestId().startsWith("_"));
    assertTrue(start.state().relayState().length() >= 32);

    String requestXml = inflateRedirectRequest(start.redirectUrl());
    Document doc = SsoSamlTestSupport.parseXml(requestXml);
    Element authn = doc.getDocumentElement();
    assertEquals("AuthnRequest", authn.getLocalName());
    assertEquals(start.state().requestId(), authn.getAttribute("ID"));
    assertEquals("2.0", authn.getAttribute("Version"));
    assertEquals(IDP_SSO, authn.getAttribute("Destination"));
    assertEquals(ACS, authn.getAttribute("AssertionConsumerServiceURL"));
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
        authn.getAttribute("ProtocolBinding"));
    Element issuer =
        (Element) doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:assertion", "Issuer").item(0);
    assertEquals(SP_ENTITY, issuer.getTextContent().trim());
  }

  @Test
  void signedRedirectAuthnRequestVerifiesAtMockIdpAndCompletesRoundTrip() throws Exception {
    KeyMaterial spKey = SsoSamlTestSupport.newKeyMaterial();
    String provider = "corp-signed";
    SsoIdpConfig signedBody = samlBody(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    signedBody.setSigningCertificate(spKey.certificatePem());
    signedBody.setSigningPrivateKey(spKey.privateKeyPkcs8Pem());
    adaptor.saveConfig(provider, signedBody);

    PSSsoSamlLoginStart start = service.startLogin(provider, BASE_URL, "/cm/app/", "en-us", null);
    assertFalse(start.isPostBinding());
    String rawQuery = URI.create(start.redirectUrl()).getRawQuery();
    String sigAlg = queryParam(rawQuery, "SigAlg");
    String signature = queryParam(rawQuery, "Signature");
    assertEquals(SamlSpSigner.SIGALG_RSA_SHA256, sigAlg);
    int signatureMarker = rawQuery.indexOf("&Signature=");
    assertTrue(signatureMarker > 0);
    String signedInput = rawQuery.substring(0, signatureMarker);
    Signature verifier = Signature.getInstance("SHA256withRSA");
    verifier.initVerify(spKey.certificate.getPublicKey());
    verifier.update(signedInput.getBytes(StandardCharsets.US_ASCII));
    assertTrue(
        verifier.verify(Base64.getDecoder().decode(signature)),
        "SP redirect signature must verify with the configured SP certificate");

    String requestXml = inflateRedirectRequest(start.redirectUrl());
    Document doc = SsoSamlTestSupport.parseXml(requestXml);
    assertEquals(start.state().requestId(), doc.getDocumentElement().getAttribute("ID"));
    assertFalse(requestXml.contains("<ds:Signature"), "redirect binding signs the query, not the XML");

    // Mock IdP: verify the signed query, then issue a signed assertion bound to the request ID.
    ResponseSpec spec = validSpec(start.state().requestId());
    String acs = BASE_URL + "/auth/saml/" + provider + "/acs";
    spec.destination = acs;
    spec.recipient = acs;
    spec.audience = BASE_URL + "/auth/saml/" + provider;
    SignedResponse response = sign(spec);
    PSSsoSamlLoginState pendingState =
        new PSSsoSamlLoginState(
            provider,
            start.state().requestId(),
            start.state().relayState(),
            "/cm/app/",
            "en-us",
            NOW.toEpochMilli());
    PSSsoSamlLoginResult result =
        service.completeLogin(provider, response.base64, pendingState, BASE_URL);
    assertEquals("alice", result.userName());
  }

  @Test
  void signedPostAuthnRequestCarriesVerifiableEnvelopedXmlSignature() throws Exception {
    KeyMaterial spKey = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig signedBody = samlBody(false, List.of());
    signedBody.setSigningCertificate(spKey.certificatePem());
    signedBody.setSigningPrivateKey(spKey.privateKeyPkcs8Pem());
    adaptor.saveConfig("corp-signed-post", signedBody);

    PSSsoSamlLoginStart start =
        service.startLogin("corp-signed-post", BASE_URL, null, null, "POST");
    assertTrue(start.isPostBinding());
    String encoded = extractHiddenValue(start.postHtml(), "SAMLRequest");
    String xml = new String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
    Document doc = SsoSamlTestSupport.parseXml(xml);
    Element root = doc.getDocumentElement();
    assertEquals(start.state().requestId(), root.getAttribute("ID"));
    Element signature =
        (Element)
            doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature").item(0);
    assertTrue(signature != null, "POST AuthnRequest must be XML-signed");
    DOMValidateContext context =
        new DOMValidateContext(spKey.certificate.getPublicKey(), signature);
    context.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    context.setIdAttributeNS(root, null, "ID");
    XMLSignature xmlSignature =
        XMLSignatureFactory.getInstance("DOM").unmarshalXMLSignature(context);
    assertTrue(xmlSignature.validate(context));
  }

  @Test
  void unsignedStartLoginCarriesNoSignatureParameters() throws Exception {
    PSSsoSamlLoginStart start = service.startLogin(PROVIDER, BASE_URL, "/cm/app/", null, null);
    String rawQuery = URI.create(start.redirectUrl()).getRawQuery();
    assertNull(queryParam(rawQuery, "SigAlg"));
    assertNull(queryParam(rawQuery, "Signature"));
  }

  @Test
  void startLoginHonorsConfiguredBindingWhenRequestBindingBlank() throws Exception {
    // #9219 follow-up: a metadata-imported provider whose SSO Location is the POST endpoint
    // must start with the POST form by default; an explicit redirect request still wins.
    SsoIdpConfig body = samlBody(false, List.of());
    body.setSsoServiceBinding("post");
    adaptor.saveConfig("corp-postbind", body);

    PSSsoSamlLoginStart postStart =
        service.startLogin("corp-postbind", BASE_URL, null, null, null);
    assertTrue(postStart.isPostBinding());
    assertNull(postStart.redirectUrl());
    assertTrue(postStart.postHtml().contains("method=\"post\""));
    assertTrue(postStart.postHtml().contains("action=\"" + IDP_SSO + "\""));

    PSSsoSamlLoginStart redirectStart =
        service.startLogin("corp-postbind", BASE_URL, null, null, "redirect");
    assertFalse(redirectStart.isPostBinding());
    assertTrue(redirectStart.redirectUrl().startsWith(IDP_SSO + "?"));
  }

  @Test
  void startLoginRejectsUnusableSigningKeyPair() {
    SsoIdpConfig broken = samlBody(false, List.of());
    broken.setSigningCertificate(key.certificatePem());
    broken.setSigningPrivateKey("not-a-private-key");
    adaptor.saveConfig("corp-broken-signing", broken);

    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () -> service.startLogin("corp-broken-signing", BASE_URL, null, null, null));
    assertEquals(ErrorCode.CONFIG_ERROR, ex.getErrorCode());
  }

  @Test
  void metadataAdvertisesAuthnRequestsSignedOnlyWithSigningPair() throws Exception {
    Document unsignedDoc =
        SsoSamlTestSupport.parseXml(service.buildSpMetadata(PROVIDER, BASE_URL));
    Element unsignedDescriptor =
        (Element)
            unsignedDoc
                .getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "SPSSODescriptor")
                .item(0);
    assertEquals("false", unsignedDescriptor.getAttribute("AuthnRequestsSigned"));

    SsoIdpConfig signedBody = samlBody(false, List.of());
    signedBody.setSigningCertificate(key.certificatePem());
    signedBody.setSigningPrivateKey(key.privateKeyPkcs8Pem());
    adaptor.saveConfig("corp-signed-metadata", signedBody);
    Document signedDoc =
        SsoSamlTestSupport.parseXml(service.buildSpMetadata("corp-signed-metadata", BASE_URL));
    Element signedDescriptor =
        (Element)
            signedDoc
                .getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:metadata", "SPSSODescriptor")
                .item(0);
    assertEquals("true", signedDescriptor.getAttribute("AuthnRequestsSigned"));
  }

  @Test
  void startLoginPostBindingReturnsAutoPostingHtmlForm() throws Exception {
    PSSsoSamlLoginStart start =
        service.startLogin(PROVIDER, BASE_URL, null, null, "POST");

    assertTrue(start.isPostBinding());
    assertNull(start.redirectUrl());
    assertTrue(start.postHtml().contains("method=\"post\""));
    assertTrue(start.postHtml().contains("action=\"" + IDP_SSO + "\""));
    assertTrue(start.postHtml().contains("name=\"SAMLRequest\""));
    assertTrue(start.postHtml().contains("name=\"RelayState\""));
    assertTrue(start.postHtml().contains(start.state().relayState()));
    String encoded = extractHiddenValue(start.postHtml(), "SAMLRequest");
    String xml =
        new String(java.util.Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
    Document doc = SsoSamlTestSupport.parseXml(xml);
    assertEquals(start.state().requestId(), doc.getDocumentElement().getAttribute("ID"));
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
        doc.getDocumentElement().getAttribute("ProtocolBinding"));
  }

  @Test
  void startLoginPostFormEscapesSsoUrlQuerySeparators() throws Exception {
    // CodeQL java/xss (#2125/#2126, PR #9032 follow-up): the POST form action is built
    // with escapeXml, so a legal query-bearing IdP URL cannot break out of the
    // double-quoted attribute; the AuthnRequest Destination keeps the raw URL.
    String ssoUrl = "https://idp.example.com/saml/sso?tenant=a&region=eu";
    SsoIdpConfig body = samlBody(false, List.of());
    body.setSsoServiceUrl(ssoUrl);
    adaptor.saveConfig(PROVIDER, body);

    PSSsoSamlLoginStart start = service.startLogin(PROVIDER, BASE_URL, null, null, "POST");

    assertTrue(start.isPostBinding());
    assertTrue(
        start.postHtml().contains("action=\"https://idp.example.com/saml/sso?tenant=a&amp;region=eu\""),
        "form action must XML-escape the query separator, got: " + start.postHtml());
    assertFalse(start.postHtml().contains("tenant=a&region="));
    String encoded = extractHiddenValue(start.postHtml(), "SAMLRequest");
    String xml =
        new String(java.util.Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8);
    Document doc = SsoSamlTestSupport.parseXml(xml);
    assertEquals(ssoUrl, doc.getDocumentElement().getAttribute("Destination"));
  }

  @Test
  void metadataAndStartLoginRejectHostileBaseUrlAndProviderId() {
    // CodeQL java/xss (#2125/#2126): markup-bearing base URLs never reach the
    // servlet writers — endpoint derivation rejects them as CONFIG_ERROR and
    // the provider-id pattern rejects markup-bearing ids outright.
    String hostileBaseUrl = "https://cms.example.com/\"><script>alert(1)</script>";
    PSSsoSamlException metadataError =
        assertThrows(
            PSSsoSamlException.class, () -> service.buildSpMetadata(PROVIDER, hostileBaseUrl));
    assertEquals(ErrorCode.CONFIG_ERROR, metadataError.getErrorCode());
    PSSsoSamlException loginError =
        assertThrows(
            PSSsoSamlException.class,
            () -> service.startLogin(PROVIDER, hostileBaseUrl, null, null, "POST"));
    assertEquals(ErrorCode.CONFIG_ERROR, loginError.getErrorCode());
    PSSsoSamlException providerError =
        assertThrows(
            PSSsoSamlException.class,
            () -> service.buildSpMetadata("corp\"><script>alert(1)</script>", BASE_URL));
    assertEquals(ErrorCode.PROVIDER_NOT_FOUND, providerError.getErrorCode());
  }

  @Test
  void startLoginRejectsDisabledProviderAndUnknownBinding() throws Exception {
    configure(true, List.of());
    SsoIdpConfig body = samlBody(true, List.of());
    body.setEnabled(false);
    adaptor.saveConfig(PROVIDER, body);
    PSSsoSamlException disabled =
        assertThrows(
            PSSsoSamlException.class, () -> service.startLogin(PROVIDER, BASE_URL, null, null, null));
    assertEquals(ErrorCode.PROVIDER_DISABLED, disabled.getErrorCode());
    adaptor.saveConfig(PROVIDER, samlBody(true, List.of()));
    PSSsoSamlException binding =
        assertThrows(
            PSSsoSamlException.class,
            () -> service.startLogin(PROVIDER, BASE_URL, null, null, "soap"));
    assertEquals(ErrorCode.INVALID_BINDING, binding.getErrorCode());
  }

  @Test
  void validJitAssertionProvisionRolesEmailAndDisplayName() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "newuser";
    spec.attributes.put("email", List.of("newuser@example.com"));
    spec.attributes.put("displayName", List.of("New User"));
    spec.attributes.put("groups", List.of("other", "cms-editors"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("newuser", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals(List.of("Editor"), directory.rolesForUser("newuser"));
    assertEquals("newuser@example.com", directory.emails.get("newuser"));
    assertEquals("New User", directory.displayNames.get("newuser"));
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

  @Test
  void preProvisionedUserKeepsExistingRolesAndGainsMappedRoles() throws Exception {
    configure(false, List.of(new ClaimRoleMapping("groups", null, "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.attributes.put("groups", List.of("any-team"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals(List.of("Viewer", "Editor"), result.roles());
    assertEquals(List.of("Viewer", "Editor"), directory.rolesForUser("alice"));
    assertNull(directory.emails.get("alice"), "existing accounts keep their stored profile");
  }

  @Test
  void jitProvisioningEmitsSsoAuditEventWithoutAssertionData() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "newuser";
    spec.attributes.put("email", List.of("newuser@example.com"));
    spec.attributes.put("groups", List.of("other", "cms-editors"));

    complete(sign(spec));

    List<AuditRecord> jit = recordsWithCode("SSO-2007");
    assertEquals(1, jit.size());
    assertEquals("newuser", jit.get(0).target().orElseThrow());
    String detail = jit.get(0).attributes().get("detail");
    assertTrue(detail.contains("provider=corp"));
    assertTrue(detail.contains("source=saml"));
    assertTrue(detail.contains("Editor"));
    for (AuditRecord record : auditRepo.findAll()) {
      String text = record.formattedLine() + record.logMessage() + record.attributes();
      assertFalse(text.contains("newuser@example.com"), "claim values must never be audited");
      assertFalse(text.contains("MIICert"), "certificate material must never be audited");
    }
  }

  @Test
  void claimDrivenRoleSyncEmitsSsoAuditEvent() throws Exception {
    configure(false, List.of(new ClaimRoleMapping("groups", null, "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.attributes.put("groups", List.of("any-team"));

    complete(sign(spec));

    List<AuditRecord> synced = recordsWithCode("SSO-2008");
    assertEquals(1, synced.size());
    assertEquals("alice", synced.get(0).target().orElseThrow());
    String detail = synced.get(0).attributes().get("detail");
    assertTrue(detail.contains("source=saml"));
    assertTrue(detail.contains("added=[Editor]"), detail);
    assertTrue(detail.contains("removed=[]"), detail);
    assertTrue(recordsWithCode("SSO-2007").isEmpty(), "pre-provisioned user is not JIT");
  }


  @Test
  void authoritativeSyncRevokesMappedRoleButKeepsLocalAndAdminRoles() throws Exception {
    // #9316: Editor is SSO-managed and still asserted (kept); Viewer is SSO-managed and no
    // longer asserted (revoked); Admin (protected) survives even though it is not asserted.
    configureAuthoritative(
        false,
        List.of(
            new ClaimRoleMapping("groups", "cms-editors", "Editor"),
            new ClaimRoleMapping("groups", "cms-viewers", "Viewer")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Admin", "Editor", "Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.attributes.put("groups", List.of("cms-editors"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals(List.of("Admin", "Editor"), result.roles());
    assertEquals(List.of("Admin", "Editor"), directory.rolesForUser("alice"));
  }

  @Test
  void authoritativeSyncNeverRevokesProtectedAdminRole() throws Exception {
    // #9316 guardrail: Admin preserved even when mapped and no longer asserted by the IdP.
    configureAuthoritative(
        false, List.of(new ClaimRoleMapping("groups", "cms-admins", "Admin")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Admin")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.attributes.put("groups", List.of("someone-else"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals(List.of("Admin"), result.roles());
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void authoritativeSyncThatWouldLeaveAccountRolelessIsDeniedWithoutPersisting()
      throws Exception {
    // #9316 guardrail: removing every mapped group denies sign-in (NO_ROLES) and persists
    // nothing — the stored roles are left untouched rather than emptied.
    configureAuthoritative(
        false, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.attributes.put("groups", List.of("someone-else"));

    assertEquals(ErrorCode.NO_ROLES, rejection(sign(spec)));
    assertEquals(List.of("Editor"), directory.rolesForUser("alice"));
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void additiveSyncKeepsMappedRolesWhenIdpGroupRemoved() throws Exception {
    // #9316: ADDITIVE (default) is unchanged — a removed IdP group never revokes CMS roles.
    configure(false, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.attributes.put("groups", List.of("someone-else"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals(List.of("Editor"), result.roles());
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void linkedNameIdResolvesToLinkedUserAndExposesSubject() throws Exception {
    // #8981: a linked NameID subject resolves to its CMS user even when the NameID
    // itself is not a CMS user name (JIT off would otherwise reject it).
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link(PROVIDER, "SAML", "alice-idp-subject", "alice");
    configure(false, List.of(new ClaimRoleMapping("groups", null, "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice-idp-subject";

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals("alice-idp-subject", result.subject());
    assertEquals(List.of("Viewer", "Editor"), result.roles());
  }

  @Test
  void linkedOpaquePersistentNameIdResolvesToLinkedUser() throws Exception {
    // #9354: persistent NameIDs are opaque (Core §8.3.7) and commonly contain '=' padding
    // or '/' (e.g. base64). The bounded opaque subject must survive extractNameId and
    // resolve through the explicit account link to its CMS user — with JIT off, so only
    // the link (never the opaque NameID as a user name) can sign this user in.
    String opaqueSubject = "YWxp/Y2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link(PROVIDER, "SAML", opaqueSubject, "alice");
    configure(false, List.of(new ClaimRoleMapping("groups", null, "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = opaqueSubject;
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_PERSISTENT;

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals(opaqueSubject, result.subject());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, result.nameIdFormat());
    assertEquals(List.of("Viewer", "Editor"), result.roles());
  }

  @Test
  void unlinkedOpaquePersistentNameIdIsRejectedWithoutJitProvisioning() throws Exception {
    // #9354: with no account link, an opaque persistent subject is not a usable CMS user
    // name, so sign-in fails cleanly with INVALID_NAME_ID even when JIT provisioning is on
    // — no account may be provisioned under the opaque identifier.
    String opaqueSubject = "YWxpY2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = opaqueSubject;
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_PERSISTENT;

    assertEquals(ErrorCode.INVALID_NAME_ID, rejection(sign(spec)));
    assertEquals(0, directory.setRolesCalls);
    assertTrue(directory.rolesForUser(opaqueSubject).isEmpty());
  }

  @Test
  void linkingHandshakeResolvesOpaquePersistentSubjectToLinkingUser() throws Exception {
    // #9354: profile linking is how an opaque persistent subject first becomes linked —
    // the pending state carries the already-authenticated CMS user, so the validated
    // opaque subject resolves to that user (recorded as the link by the sign-in mapping)
    // instead of being rejected as an unusable NameID. JIT is off for the plain-login
    // path, proving the linking pending state — not provisioning — admits this sign-in.
    String opaqueSubject = "YWxpY2U=";
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    configure(false, List.of(new ClaimRoleMapping("groups", null, "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = opaqueSubject;
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_PERSISTENT;
    PSSsoSamlLoginState linkingPending =
        new PSSsoSamlLoginState(
            PROVIDER, REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli(), "alice");

    PSSsoSamlLoginResult result =
        service.completeLogin(PROVIDER, sign(spec).base64, linkingPending, BASE_URL);

    assertEquals("alice", result.userName());
    assertEquals(opaqueSubject, result.subject());
    assertEquals(opaqueSubject, result.linkSubject(), "no stable attribute: NameID is the selector");
    assertEquals(List.of("Viewer", "Editor"), result.roles());
    assertEquals("alice", links.resolveLinkedUserName(PROVIDER, opaqueSubject).orElseThrow());
  }

  // ------------------------------------------------ extended NameID formats (#9952)

  @Test
  void linkedKerberosNameIdResolvesByCanonicalRealmCase() throws Exception {
    // #9952: the link is stored under the canonical kerberos principal (realm
    // upper-cased); an assertion whose realm casing differs still resolves it, while the
    // raw asserted value stays the Single Logout subject.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link(PROVIDER, "SAML", "alice@EXAMPLE.COM", "alice");
    configureNameIdFormat(
        false,
        List.of(new ClaimRoleMapping("groups", null, "Editor")),
        SsoIdpConfig.NAMEID_FORMAT_KERBEROS);
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice@Example.Com";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_KERBEROS;

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals("alice@Example.Com", result.subject(), "raw NameID stays the SLO subject");
    assertEquals("alice@EXAMPLE.COM", result.linkSubject(), "canonical form is the link key");
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_KERBEROS, result.nameIdFormat());
  }

  @Test
  void linkedX509NameIdResolvesByCanonicalDn() throws Exception {
    // #9952: DN type casing and separator spacing differences canonicalize away, so the
    // link recorded under the canonical DN resolves a loosely-formatted assertion.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link(PROVIDER, "SAML", "CN=Alice Adams,OU=People,DC=example,DC=com", "alice");
    configureNameIdFormat(
        false,
        List.of(new ClaimRoleMapping("groups", null, "Editor")),
        SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME);
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "cn = Alice Adams , ou=People, dc=example, dc=com";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME;

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals(spec.nameId, result.subject(), "raw DN stays the SLO subject");
    assertEquals("CN=Alice Adams,OU=People,DC=example,DC=com", result.linkSubject());
  }

  @Test
  void linkedWindowsNameIdResolvesByCanonicalDomainCase() throws Exception {
    // #9952: the Windows domain canonicalizes to upper case for the link key.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link(PROVIDER, "SAML", "EXAMPLE\\alice", "alice");
    configureNameIdFormat(
        false,
        List.of(new ClaimRoleMapping("groups", null, "Editor")),
        SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME);
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "example\\alice";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME;

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals("example\\alice", result.subject(), "raw NameID stays the SLO subject");
    assertEquals("EXAMPLE\\alice", result.linkSubject(), "canonical form is the link key");
  }

  @Test
  void kerberosLinkingHandshakeRecordsCanonicalLinkSubject() throws Exception {
    // #9952: a kerberos principal with an instance is not a usable CMS user name, so
    // first sign-in goes through the profile-linking handshake; the recorded link uses
    // the canonical form (realm upper-cased), never the raw asserted casing.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    configureNameIdFormat(
        false,
        List.of(new ClaimRoleMapping("groups", null, "Editor")),
        SsoIdpConfig.NAMEID_FORMAT_KERBEROS);
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice/admin@example.com";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_KERBEROS;
    PSSsoSamlLoginState linkingPending =
        new PSSsoSamlLoginState(
            PROVIDER, REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli(), "alice");

    PSSsoSamlLoginResult result =
        service.completeLogin(PROVIDER, sign(spec).base64, linkingPending, BASE_URL);

    assertEquals("alice", result.userName());
    assertEquals("alice/admin@example.com", result.subject());
    assertEquals("alice/admin@EXAMPLE.COM", result.linkSubject());
    assertEquals(
        "alice", links.resolveLinkedUserName(PROVIDER, "alice/admin@EXAMPLE.COM").orElseThrow());
    assertTrue(links.resolveLinkedUserName(PROVIDER, "alice/admin@example.com").isEmpty());
  }

  @Test
  void malformedExtendedNameIdsAreRejectedWithoutProvisioning() throws Exception {
    // #9952: malformed values for the configured extended format fail closed with
    // INVALID_NAME_ID before any JIT provisioning, for all three formats.
    String[][] cases = {
      {SsoIdpConfig.NAMEID_FORMAT_KERBEROS, "alice-no-realm"},
      {SsoIdpConfig.NAMEID_FORMAT_KERBEROS, "alice@"},
      {SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME, "not-a-dn"},
      {SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME, "CN="},
      {SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME, "EXAMPLEalice"},
      {SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME, "EXAMPLE\\"},
    };
    for (String[] testCase : cases) {
      configureNameIdFormat(
          true,
          List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")),
          testCase[0]);
      ResponseSpec spec = validSpec(REQUEST_ID);
      spec.nameId = testCase[1];
      spec.nameIdFormat = testCase[0];
      assertEquals(
          ErrorCode.INVALID_NAME_ID,
          rejection(sign(spec)),
          testCase[0] + " value: " + testCase[1]);
    }
    assertEquals(0, directory.setRolesCalls, "malformed NameIDs must never provision a user");
  }

  @Test
  void unlinkedWindowsNameIdIsRejectedWithoutJitProvisioning() throws Exception {
    // #9952: a canonical DOMAIN/user value is a link key, not a CMS user name; without a
    // link (or stable attribute) sign-in fails closed and nothing is JIT-provisioned.
    configureNameIdFormat(
        true,
        List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")),
        SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME);
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "example\\alice";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME;

    assertEquals(ErrorCode.INVALID_NAME_ID, rejection(sign(spec)));
    assertEquals(0, directory.setRolesCalls);
    assertTrue(directory.rolesForUser("EXAMPLE\\alice").isEmpty());
  }

  @Test
  void nameIdSignInAutoLinksSubjectToResolvedUser() throws Exception {
    // #8981: NameID is the authenticated subject (email attributes never select a user),
    // so a successful subject sign-in records the link.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    configure(false, List.of(new ClaimRoleMapping("groups", null, "Editor")));
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));

    PSSsoSamlLoginResult result = complete(sign(validSpec(REQUEST_ID)));

    assertEquals("alice", result.userName());
    assertEquals("alice", result.subject());
    assertEquals("alice", links.resolveLinkedUserName(PROVIDER, "alice").orElseThrow());
  }

  // ------------------------------------------------ stable-attribute account selection (#9422)

  @Test
  void stableAttributeLinkedMatchSelectsLinkedUserIndependentOfNameId() throws Exception {
    // #9422: with a configured stable attribute, the account link is resolved under the
    // stable attribute value — never under the NameID. A link on the NameID must not select a
    // different account, and the NameID may be ephemeral/opaque.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    links.link(PROVIDER, "SAML", "alice-uid", "alice");
    links.link(PROVIDER, "SAML", "alice-ephemeral", "mallory");
    configureStable(false, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")), "uid");
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice-ephemeral";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_TRANSIENT;
    spec.attributes.put("uid", List.of("alice-uid"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("alice", result.userName());
    assertEquals(List.of("Viewer", "Editor"), result.roles());
    assertEquals("alice-ephemeral", result.subject(), "asserted NameID stays the SLO subject");
    assertEquals("alice-uid", result.linkSubject(), "stable value is the account-link selector");
    assertEquals("alice", links.resolveLinkedUserName(PROVIDER, "alice-uid").orElseThrow());
    assertTrue(directory.rolesForUser("mallory").isEmpty());
    assertTrue(directory.rolesForUser("alice-ephemeral").isEmpty());
  }

  @Test
  void stableAttributeMissingIsRejectedEvenWhenNameIdLooksValid() throws Exception {
    // #9422: the configured stable attribute must be asserted; a valid-looking NameID or an
    // email attribute never substitutes for it.
    configureStable(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")), "uid");
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice";
    spec.attributes.remove("uid");

    assertEquals(ErrorCode.INVALID_NAME_ID, rejection(sign(spec)));
    assertEquals(0, directory.setRolesCalls);
    assertTrue(directory.rolesForUser("alice").isEmpty());
  }

  @Test
  void stableAttributeMultipleDistinctValuesAreRejected() throws Exception {
    // #9422: ambiguous assertions fail closed instead of picking a value.
    configureStable(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")), "uid");
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice";
    spec.attributes.put("uid", List.of("alice", "bob"));

    assertEquals(ErrorCode.INVALID_NAME_ID, rejection(sign(spec)));
    assertEquals(0, directory.setRolesCalls);
    assertTrue(directory.rolesForUser("alice").isEmpty());
    assertTrue(directory.rolesForUser("bob").isEmpty());
  }

  @Test
  void stableAttributeNameMatchingIsExact() throws Exception {
    // #9422: SAML attribute names are case-sensitive; UID must not satisfy a configured uid.
    configureStable(false, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")), "uid");
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice";
    spec.attributes.remove("uid");
    spec.attributes.put("UID", List.of("alice"));

    assertEquals(ErrorCode.INVALID_NAME_ID, rejection(sign(spec)));
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void ephemeralNameIdNeverBecomesJitUserNameWithStableAttribute() throws Exception {
    // #9422: with a stable attribute configured, JIT names the new account from the stable
    // attribute value and auto-links that value — an ephemeral transient NameID is never
    // provisioned or recorded as a link subject.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    configureStable(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")), "uid");
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "_ephemeral-login-id";
    spec.nameIdFormat = SsoIdpConfig.NAMEID_FORMAT_TRANSIENT;
    spec.attributes.put("uid", List.of("newuser"));
    spec.attributes.put("email", List.of("newuser@example.com"));

    PSSsoSamlLoginResult result = complete(sign(spec));

    assertEquals("newuser", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    assertEquals("_ephemeral-login-id", result.subject());
    assertEquals("newuser", result.linkSubject());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT, result.nameIdFormat());
    assertEquals(List.of("Editor"), directory.rolesForUser("newuser"));
    assertTrue(directory.rolesForUser("_ephemeral-login-id").isEmpty());
    assertTrue(directory.emails.containsKey("newuser"));
    assertFalse(directory.emails.containsKey("_ephemeral-login-id"));
    assertEquals("newuser", links.resolveLinkedUserName(PROVIDER, "newuser").orElseThrow());
    assertTrue(links.resolveLinkedUserName(PROVIDER, "_ephemeral-login-id").isEmpty());
  }

  @Test
  void stableAttributeLinkHandshakeLinksStableValueNotNameId() throws Exception {
    // #9422: a profile linking handshake records the stable attribute value as the link
    // subject so subsequent logins resolve the linked CMS user independent of the NameID.
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    service.setAccountLinkService(links);
    configureStable(false, List.of(new ClaimRoleMapping("groups", null, "Editor")), "uid");
    directory.existingRoles.put("alice", new ArrayList<>(List.of("Viewer")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "ephemeral-link-id";
    spec.attributes.put("uid", List.of("alice-uid"));
    PSSsoSamlLoginState linkingPending =
        new PSSsoSamlLoginState(
            PROVIDER, REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli(), "alice");

    PSSsoSamlLoginResult result =
        service.completeLogin(PROVIDER, sign(spec).base64, linkingPending, BASE_URL);

    assertEquals("alice", result.userName());
    assertEquals(List.of("Viewer", "Editor"), result.roles());
    assertEquals("ephemeral-link-id", result.subject(), "asserted NameID stays the SLO subject");
    assertEquals(
        "alice-uid",
        result.linkSubject(),
        "servlet linking handshake must link by the stable selector, never the NameID");
    assertEquals("alice", links.resolveLinkedUserName(PROVIDER, "alice-uid").orElseThrow());
    assertTrue(links.resolveLinkedUserName(PROVIDER, "ephemeral-link-id").isEmpty());
  }

  @Test
  void storedEmailStableAttributeIsRefusedAtLogin() throws Exception {
    // #9422: defense in depth for a legacy/hand-edited registry entry naming an email
    // attribute — the login path fails closed instead of letting email select a user.
    configureStable(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")), "uid");
    String registry = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    Files.writeString(
        registryFile.get(),
        registry.replace("\"stableAttribute\":\"uid\"", "\"stableAttribute\":\"email\""),
        StandardCharsets.UTF_8);
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "alice";

    assertEquals(ErrorCode.CONFIG_ERROR, rejection(sign(spec)));
    assertEquals(0, directory.setRolesCalls);
    assertTrue(directory.rolesForUser("alice").isEmpty());
  }

  @Test
  void unknownUserWithoutJitIsRejectedAndNothingProvisioned() throws Exception {
    configure(false, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "unknown";

    assertEquals(ErrorCode.PROVISIONING_DENIED, rejection(sign(spec)));
    assertTrue(directory.rolesForUser("unknown").isEmpty());
    assertEquals(0, directory.setRolesCalls);
  }

  @Test
  void jitWithoutMappedRolesIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "no-match", "Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "newuser";

    assertEquals(ErrorCode.NO_ROLES, rejection(sign(spec)));
    assertTrue(directory.rolesForUser("newuser").isEmpty());
  }

  @Test
  void tamperedAssertionIsRejectedBySignatureVerification() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));
    String tampered = signed.xml.replace("alice@example.com", "mallory@example.com");
    SignedResponse changed = SsoSamlTestSupport.responseFromXml(tampered);

    assertEquals(ErrorCode.INVALID_SIGNATURE, rejection(changed));
  }

  @Test
  void stagedCertificateValidatesDuringRollover() throws Exception {
    // #9193: assertions signed by a staged (additional) certificate validate like the primary.
    KeyMaterial staged = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body =
        samlBody(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    body.setIdpCertificates(List.of(new SsoIdpCertificate(staged.certificatePem(), null)));
    adaptor.saveConfig("corp-rollover", body);

    PSSsoSamlLoginState state =
        new PSSsoSamlLoginState(
            "corp-rollover", REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli());
    ResponseSpec stagedSpec = validSpec(REQUEST_ID);
    stagedSpec.destination = BASE_URL + "/auth/saml/corp-rollover/acs";
    stagedSpec.audience = BASE_URL + "/auth/saml/corp-rollover";
    stagedSpec.recipient = BASE_URL + "/auth/saml/corp-rollover/acs";
    SignedResponse byStaged = SsoSamlTestSupport.signAssertion(stagedSpec, staged);
    assertEquals(
        "alice",
        service.completeLogin("corp-rollover", byStaged.base64, state, BASE_URL).userName());

    ResponseSpec primarySpec = validSpec(REQUEST_ID);
    primarySpec.destination = BASE_URL + "/auth/saml/corp-rollover/acs";
    primarySpec.audience = BASE_URL + "/auth/saml/corp-rollover";
    primarySpec.recipient = BASE_URL + "/auth/saml/corp-rollover/acs";
    SignedResponse byPrimary = SsoSamlTestSupport.signAssertion(primarySpec, key);
    assertEquals(
        "alice",
        service.completeLogin("corp-rollover", byPrimary.base64, state, BASE_URL).userName());
  }

  @Test
  void mixedKeyRolloverResponseValidatesEachSignatureIndependently() throws Exception {
    // #9219 follow-up: Assertion signed with the staged key and Response re-signed with the
    // primary key (and vice versa) must validate — each signature against the full trusted set,
    // with no shared-key requirement.
    KeyMaterial staged = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body =
        samlBody(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    body.setIdpCertificates(List.of(new SsoIdpCertificate(staged.certificatePem(), null)));
    adaptor.saveConfig("corp-rollover", body);

    PSSsoSamlLoginState state =
        new PSSsoSamlLoginState(
            "corp-rollover", REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli());

    ResponseSpec mixedSpec = validSpec(REQUEST_ID);
    mixedSpec.destination = BASE_URL + "/auth/saml/corp-rollover/acs";
    mixedSpec.audience = BASE_URL + "/auth/saml/corp-rollover";
    mixedSpec.recipient = BASE_URL + "/auth/saml/corp-rollover/acs";
    SignedResponse mixed =
        SsoSamlTestSupport.signAssertionAndResponse(mixedSpec, staged, key);
    assertEquals(
        "alice",
        service.completeLogin("corp-rollover", mixed.base64, state, BASE_URL).userName());

    ResponseSpec mixedSpec2 = validSpec(REQUEST_ID);
    mixedSpec2.destination = BASE_URL + "/auth/saml/corp-rollover/acs";
    mixedSpec2.audience = BASE_URL + "/auth/saml/corp-rollover";
    mixedSpec2.recipient = BASE_URL + "/auth/saml/corp-rollover/acs";
    SignedResponse mixedReverse =
        SsoSamlTestSupport.signAssertionAndResponse(mixedSpec2, key, staged);
    assertEquals(
        "alice",
        service.completeLogin("corp-rollover", mixedReverse.base64, state, BASE_URL).userName());
  }

  @Test
  void unknownCertificateIsRejectedDuringRollover() throws Exception {
    // #9193: a certificate outside the trusted effective set never validates.
    KeyMaterial staged = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial unknown = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body =
        samlBody(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    body.setIdpCertificates(List.of(new SsoIdpCertificate(staged.certificatePem(), null)));
    adaptor.saveConfig("corp-rollover", body);

    PSSsoSamlLoginState state =
        new PSSsoSamlLoginState(
            "corp-rollover", REQUEST_ID, RELAY_STATE, "/cm/app/", "en-us", NOW.toEpochMilli());
    ResponseSpec unknownSpec = validSpec(REQUEST_ID);
    unknownSpec.destination = BASE_URL + "/auth/saml/corp-rollover/acs";
    unknownSpec.audience = BASE_URL + "/auth/saml/corp-rollover";
    unknownSpec.recipient = BASE_URL + "/auth/saml/corp-rollover/acs";
    SignedResponse byUnknown = SsoSamlTestSupport.signAssertion(unknownSpec, unknown);
    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () -> service.completeLogin("corp-rollover", byUnknown.base64, state, BASE_URL));
    assertEquals(ErrorCode.INVALID_SIGNATURE, ex.getErrorCode());
  }

  @Test
  void unsignedAssertionIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse unsigned = SsoSamlTestSupport.unsignedResponse(validSpec(REQUEST_ID));

    assertEquals(ErrorCode.INVALID_SIGNATURE, rejection(unsigned));
  }

  @Test
  void duplicateAssertionsAreRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));
    Document doc = SsoSamlTestSupport.parseXml(signed.xml);
    Element response = doc.getDocumentElement();
    Element assertion =
        (Element) doc.getElementsByTagNameNS("urn:oasis:names:tc:SAML:2.0:assertion", "Assertion").item(0);
    response.appendChild(assertion.cloneNode(true));
    java.io.StringWriter writer = new java.io.StringWriter();
    TransformerFactory.newInstance()
        .newTransformer()
        .transform(new DOMSource(doc), new StreamResult(writer));
    SignedResponse duplicated = SsoSamlTestSupport.responseFromXml(writer.toString());

    assertEquals(ErrorCode.INVALID_RESPONSE, rejection(duplicated));
  }

  @Test
  void xxeDoctypeResponseIsRejectedBeforeParsing() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));
    String malicious =
        "<?xml version=\"1.0\"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>"
            + signed.xml.substring(signed.xml.indexOf("<samlp:Response"));
    SignedResponse charged = SsoSamlTestSupport.responseFromXml(malicious);

    assertEquals(ErrorCode.INVALID_RESPONSE, rejection(charged));
  }

  @Test
  void expiredAndNotYetValidAssertionsAreRejectedWithBoundedSkew() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec expiredSpec = validSpec(REQUEST_ID);
    expiredSpec.conditionsNotOnOrAfter = NOW.minusSeconds(300).toString();
    expiredSpec.confirmationNotOnOrAfter = NOW.minusSeconds(300).toString();
    assertEquals(ErrorCode.EXPIRED_ASSERTION, rejection(sign(expiredSpec)));

    ResponseSpec futureSpec = validSpec(REQUEST_ID);
    futureSpec.conditionsNotBefore = NOW.plusSeconds(300).toString();
    assertEquals(ErrorCode.NOT_YET_VALID, rejection(sign(futureSpec)));

    ResponseSpec insideSkew = validSpec(REQUEST_ID);
    insideSkew.conditionsNotOnOrAfter = NOW.minusSeconds(60).toString();
    insideSkew.confirmationNotOnOrAfter = NOW.minusSeconds(60).toString();
    assertEquals("alice", complete(sign(insideSkew)).userName());
  }

  @Test
  void wrongAudienceRecipientDestinationInResponseToAndIssuerAreRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec audience = validSpec(REQUEST_ID);
    audience.audience = "https://other.example.com/sp";
    assertEquals(ErrorCode.INVALID_AUDIENCE, rejection(sign(audience)));

    ResponseSpec recipient = validSpec(REQUEST_ID);
    recipient.recipient = "https://cms.example.com/Rhythmyx/auth/saml/corp/other";
    assertEquals(ErrorCode.INVALID_RECIPIENT, rejection(sign(recipient)));

    ResponseSpec destination = validSpec(REQUEST_ID);
    destination.destination = "https://cms.example.com/Rhythmyx/auth/saml/other/acs";
    assertEquals(ErrorCode.INVALID_DESTINATION, rejection(sign(destination)));

    ResponseSpec inResponseTo = validSpec(REQUEST_ID);
    inResponseTo.inResponseTo = "_reqOther0000000000000000000";
    assertEquals(ErrorCode.INVALID_IN_RESPONSE_TO, rejection(sign(inResponseTo)));

    ResponseSpec responseInResponseTo = validSpec(REQUEST_ID);
    responseInResponseTo.responseInResponseTo = "_reqOther0000000000000000000";
    assertEquals(ErrorCode.INVALID_IN_RESPONSE_TO, rejection(sign(responseInResponseTo)));

    ResponseSpec issuer = validSpec(REQUEST_ID);
    issuer.issuer = "https://evil.example.com/saml";
    assertEquals(ErrorCode.INVALID_ISSUER, rejection(sign(issuer)));
  }

  @Test
  void failedStatusIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec failed = validSpec(REQUEST_ID);
    failed.status = "urn:oasis:names:tc:SAML:2.0:status:AuthnFailed";
    assertEquals(ErrorCode.INVALID_RESPONSE, rejection(sign(failed)));
  }

  @Test
  void replayedAssertionIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));

    assertEquals("alice", complete(signed).userName());
    assertEquals(ErrorCode.REPLAY_DETECTED, rejection(signed));
  }

  private void configureAllowIdpInitiated(boolean jit, List<ClaimRoleMapping> mappings) {
    SsoIdpConfig body = samlBody(jit, mappings);
    body.setAllowIdpInitiated(true);
    adaptor.saveConfig(PROVIDER, body);
  }

  private PSSsoSamlLoginResult completeUnsolicited(SignedResponse response) throws Exception {
    return service.completeLogin(PROVIDER, response.base64, null, BASE_URL);
  }

  private ErrorCode unsolicitedRejection(SignedResponse response) throws Exception {
    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class, () -> completeUnsolicited(response));
    return ex.getErrorCode();
  }

  @Test
  void unsolicitedResponseIsRejectedByDefault() throws Exception {
    // Default posture (#9363): allowIdpInitiated absent/false — a null pending state never
    // completes, and the SP-initiated path still demands the exact InResponseTo correlation.
    ResponseSpec unsolicited = validSpec(null);
    assertEquals(ErrorCode.INVALID_STATE, unsolicitedRejection(sign(unsolicited)));

    ResponseSpec spEmptyCorrelation = validSpec(null);
    assertEquals(
        ErrorCode.INVALID_IN_RESPONSE_TO, rejection(sign(spEmptyCorrelation)));
  }

  @Test
  void idpInitiatedOptInAcceptsUnsolicitedAssertionAndMarksMode() throws Exception {
    configureAllowIdpInitiated(
        true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));

    // SP-initiated completion of the same provider stays marked SP-initiated.
    assertFalse(complete(sign(validSpec(REQUEST_ID))).idpInitiated());

    PSSsoSamlLoginResult result = completeUnsolicited(sign(validSpec(null)));
    assertEquals("alice", result.userName());
    assertEquals(List.of("Editor"), result.roles());
    // The mode flag (not a service-side audit) is the contract: the servlet stamps it on
    // the session identity and emits SSO-2011 only after the session completes (#9363).
    assertTrue(result.idpInitiated());
    assertTrue(recordsWithCode("SSO-2011").isEmpty(), "no login-mode audit before completion");
  }

  @Test
  void idpInitiatedRejectsNonEmptyInResponseToAtEitherLayer() throws Exception {
    configureAllowIdpInitiated(
        true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));

    // SubjectConfirmationData claims a request correlation that cannot be live.
    ResponseSpec confirmationCorrelation = validSpec(REQUEST_ID);
    assertEquals(
        ErrorCode.INVALID_IN_RESPONSE_TO, unsolicitedRejection(sign(confirmationCorrelation)));

    // Response-level InResponseTo is rejected even when the confirmation is unsolicited.
    ResponseSpec responseCorrelation = validSpec(null);
    responseCorrelation.responseInResponseTo = REQUEST_ID;
    assertEquals(
        ErrorCode.INVALID_IN_RESPONSE_TO, unsolicitedRejection(sign(responseCorrelation)));
  }

  @Test
  void idpInitiatedStillEnforcesSignatureIssuerAndReplay() throws Exception {
    configureAllowIdpInitiated(
        true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));

    ResponseSpec wrongIssuer = validSpec(null);
    wrongIssuer.issuer = "https://evil.example.com/saml";
    assertEquals(ErrorCode.INVALID_ISSUER, unsolicitedRejection(sign(wrongIssuer)));

    ResponseSpec wrongKey = validSpec(null);
    SignedResponse forged =
        SsoSamlTestSupport.signAssertion(wrongKey, SsoSamlTestSupport.newKeyMaterial());
    assertEquals(ErrorCode.INVALID_SIGNATURE, unsolicitedRejection(forged));

    SignedResponse valid = sign(validSpec(null));
    assertEquals("alice", completeUnsolicited(valid).userName());
    assertEquals(ErrorCode.REPLAY_DETECTED, unsolicitedRejection(valid));
  }

  @Test
  void assertionBeyondReplayRetentionLifetimeIsRejected() throws Exception {
    // #9363 Codex round 7: retention must cover the full accepted lifetime, so an
    // assertion valid beyond the bound is rejected outright in both modes.
    configureAllowIdpInitiated(
        true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec overLong = validSpec(null);
    overLong.conditionsNotOnOrAfter = NOW.plusSeconds(25L * 60L * 60L).toString();
    assertEquals(ErrorCode.INVALID_CONDITIONS, unsolicitedRejection(sign(overLong)));

    ResponseSpec overLongSp = validSpec(REQUEST_ID);
    overLongSp.confirmationNotOnOrAfter = NOW.plusSeconds(25L * 60L * 60L).toString();
    assertEquals(ErrorCode.INVALID_CONDITIONS, rejection(sign(overLongSp)));
  }

  @Test
  void replayStoreFailsClosedAtCapacityInsteadOfEvicting() {
    // #9363 Codex round 7 (store-backed since #9533): at capacity, a new ID is rejected rather
    // than evicting a live record (the replay record is the sole replay guard for unsolicited
    // assertions).
    IPSSsoStateStore store = new PSInMemorySsoStateStore();
    long now = NOW.toEpochMilli();
    long expiry = now + 60_000L;
    for (int i = 0; i < 10_000; i++) {
      assertTrue(store.insertAssertionIfAbsent("_assert-capacity-" + i, expiry, now));
    }
    assertFalse(store.insertAssertionIfAbsent("_assert-capacity-new", expiry, now));
    assertFalse(store.insertAssertionIfAbsent("_assert-capacity-0", expiry, now));
    // After expiry, records prune and new IDs are admitted again.
    assertTrue(store.insertAssertionIfAbsent("_assert-capacity-new", expiry + 120_000L, expiry + 1));
  }

  @Test
  void assertionAcceptedOnOneInstanceIsRejectedOnAnotherSharingTheStore() throws Exception {
    // #9533 cross-instance replay proof: two service instances (two cluster nodes) over one
    // shared state store. Instance A accepts the signed assertion; instance B must reject the
    // identical assertion as a replay even though B never saw it in its own JVM.
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    IPSSsoStateStore sharedStore = new PSInMemorySsoStateStore();
    SsoSamlLoginService nodeA =
        new SsoSamlLoginService(
            adaptor, directory, Clock.fixed(NOW, ZoneOffset.UTC), sharedStore);
    SsoSamlLoginService nodeB =
        new SsoSamlLoginService(
            adaptor, directory, Clock.fixed(NOW, ZoneOffset.UTC), sharedStore);
    SignedResponse signed = sign(validSpec(REQUEST_ID));
    PSSsoSamlLoginState pending = pending(NOW.toEpochMilli());

    assertNotNull(nodeA.completeLogin(PROVIDER, signed.base64, pending, BASE_URL));

    PSSsoSamlException replayed =
        assertThrows(
            PSSsoSamlException.class,
            () -> nodeB.completeLogin(PROVIDER, signed.base64, pending, BASE_URL));
    assertEquals(ErrorCode.REPLAY_DETECTED, replayed.getErrorCode());
  }

  @Test
  void assertionReplayStoreFailureFailsClosed() throws Exception {
    // #9533: when the shared store is unavailable the login must fail closed (typed config
    // error, no session mapping) rather than admit an assertion of unknown replay status.
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    IPSSsoStateStore failingStore =
        new PSInMemorySsoStateStore() {
          @Override
          public boolean insertAssertionIfAbsent(String assertionId, long expiryEpochMs, long nowMs) {
            throw new IllegalStateException("store unavailable");
          }
        };
    SsoSamlLoginService node =
        new SsoSamlLoginService(
            adaptor, directory, Clock.fixed(NOW, ZoneOffset.UTC), failingStore);
    SignedResponse signed = sign(validSpec(REQUEST_ID));

    PSSsoSamlException failure =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                node.completeLogin(
                    PROVIDER, signed.base64, pending(NOW.toEpochMilli()), BASE_URL));
    assertEquals(ErrorCode.CONFIG_ERROR, failure.getErrorCode());
  }

  @Test
  void expiredOrMismatchedPendingStateIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));

    PSSsoSamlException expired =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER,
                    signed.base64,
                    pending(NOW.toEpochMilli() - 11L * 60L * 1000L),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_STATE, expired.getErrorCode());

    PSSsoSamlException mismatch =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER,
                    signed.base64,
                    new PSSsoSamlLoginState(
                        "other", REQUEST_ID, RELAY_STATE, null, null, NOW.toEpochMilli()),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_STATE, mismatch.getErrorCode());
  }

  @Test
  void invalidNameIdIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.nameId = "bad name with spaces";

    assertEquals(ErrorCode.INVALID_NAME_ID, rejection(sign(spec)));
  }

  @Test
  void multipleAudienceRestrictionsRequireEveryRestrictionToMatch() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec conflicting = validSpec(REQUEST_ID);
    conflicting.audienceRestrictionGroups =
        List.of(List.of(SP_ENTITY), List.of("https://other.example.com/sp"));
    assertEquals(ErrorCode.INVALID_AUDIENCE, rejection(sign(conflicting)));

    ResponseSpec allMatch = validSpec(REQUEST_ID);
    allMatch.audienceRestrictionGroups =
        List.of(List.of("https://other.example.com/sp", SP_ENTITY), List.of(SP_ENTITY));
    assertEquals("alice", complete(sign(allMatch)).userName());
  }

  @Test
  void multipleBearerConfirmationsAcceptWhenOneAlternativeIsValid() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    spec.addBearerConfirmation(
        "https://cms.example.com/Rhythmyx/auth/saml/corp/other",
        REQUEST_ID,
        NOW.plusSeconds(300).toString());
    spec.addBearerConfirmation(ACS, REQUEST_ID, NOW.plusSeconds(300).toString());
    assertEquals("alice", complete(sign(spec)).userName());

    ResponseSpec noneValid = validSpec(REQUEST_ID);
    noneValid.addBearerConfirmation(
        "https://cms.example.com/Rhythmyx/auth/saml/corp/other",
        REQUEST_ID,
        NOW.plusSeconds(300).toString());
    assertEquals(ErrorCode.INVALID_RECIPIENT, rejection(sign(noneValid)));
  }

  @Test
  void claimMappingRequiresMatchingExternalValueWhenConfigured() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec noMatch = validSpec(REQUEST_ID);
    noMatch.nameId = "newuser";
    noMatch.attributes.put("groups", List.of("other-group"));
    assertEquals(ErrorCode.NO_ROLES, rejection(sign(noMatch)));
  }

  @Test
  void malformedPendingStateIdentifiersAreRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));

    PSSsoSamlException badRequestId =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER,
                    signed.base64,
                    new PSSsoSamlLoginState(
                        PROVIDER,
                        "not-a-request-id",
                        RELAY_STATE,
                        null,
                        null,
                        NOW.toEpochMilli()),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_STATE, badRequestId.getErrorCode());

    PSSsoSamlException badRelayState =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER,
                    signed.base64,
                    new PSSsoSamlLoginState(
                        PROVIDER, REQUEST_ID, "short", null, null, NOW.toEpochMilli()),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_STATE, badRelayState.getErrorCode());
  }

  @Test
  void disallowedSignatureDigestAndTransformAreRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    SignedResponse signed = sign(validSpec(REQUEST_ID));

    SignedResponse weakSignatureAlgorithm =
        SsoSamlTestSupport.responseFromXml(
            signed.xml.replace(
                "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
                "http://www.w3.org/2000/09/xmldsig#rsa-sha1"));
    SignedResponse weakDigestAlgorithm =
        SsoSamlTestSupport.responseFromXml(
            signed.xml.replace(
                "http://www.w3.org/2001/04/xmlenc#sha256",
                "http://www.w3.org/2000/09/xmldsig#sha1"));
    SignedResponse disallowedTransform =
        SsoSamlTestSupport.responseFromXml(
            signed.xml.replace(
                "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
                "http://www.w3.org/TR/1999/REC-xpath-19991116"));

    assertEquals(ErrorCode.INVALID_SIGNATURE, rejection(weakSignatureAlgorithm));
    assertEquals(ErrorCode.INVALID_SIGNATURE, rejection(weakDigestAlgorithm));
    assertEquals(ErrorCode.INVALID_SIGNATURE, rejection(disallowedTransform));
  }

  @Test
  void mismatchedAssertionReferenceUriIsRejected() throws Exception {
    configure(true, List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    ResponseSpec spec = validSpec(REQUEST_ID);
    SignedResponse signed = sign(spec);

    assertSignatureRejectionMessage(
        signed.xml.replace("URI=\"#" + spec.assertionId + "\"", "URI=\"#_otherAssertion\""),
        "SAML Assertion signature reference mismatch");
  }

  private void assertSignatureRejectionMessage(String xml, String expectedMessage)
      throws Exception {
    PSSsoSamlException ex =
        assertThrows(
            PSSsoSamlException.class,
            () ->
                service.completeLogin(
                    PROVIDER,
                    SsoSamlTestSupport.base64(xml),
                    pending(NOW.toEpochMilli()),
                    BASE_URL));
    assertEquals(ErrorCode.INVALID_SIGNATURE, ex.getErrorCode());
    assertEquals(expectedMessage, ex.getMessage());
  }

  private static String queryParam(String rawQuery, String name) {
    if (rawQuery == null) {
      return null;
    }
    for (String pair : rawQuery.split("&")) {
      int eq = pair.indexOf('=');
      if (eq > 0
          && name.equals(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8))) {
        return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
      }
    }
    return null;
  }

  private static String inflateRedirectRequest(String url) throws Exception {
    URI uri = URI.create(url);
    String query = uri.getRawQuery();
    if (query == null) {
      throw new AssertionError("Missing query string");
    }
    for (String pair : query.split("&")) {
      if (pair.startsWith("SAMLRequest=")) {
        String encoded = URLDecoder.decode(pair.substring("SAMLRequest=".length()), StandardCharsets.UTF_8);
        byte[] compressed = java.util.Base64.getDecoder().decode(encoded);
        Inflater inflater = new Inflater(true);
        try {
          inflater.setInput(compressed);
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          byte[] buffer = new byte[512];
          while (!inflater.finished()) {
            int count = inflater.inflate(buffer);
            if (count == 0 && inflater.needsInput()) {
              break;
            }
            out.write(buffer, 0, count);
          }
          return out.toString(StandardCharsets.UTF_8);
        } finally {
          inflater.end();
        }
      }
    }
    throw new AssertionError("Missing SAMLRequest");
  }

  private static String extractHiddenValue(String html, String name) {
    String marker = "name=\"" + name + "\" value=\"";
    int start = html.indexOf(marker);
    if (start < 0) {
      throw new AssertionError("Missing hidden field " + name);
    }
    start += marker.length();
    int end = html.indexOf('"', start);
    return html.substring(start, end);
  }

  private static final class FakeRoleDirectory implements SsoSamlRoleDirectory {
    private final List<String> allRoles;
    private final Map<String, List<String>> existingRoles = new LinkedHashMap<>();
    private final Map<String, String> emails = new LinkedHashMap<>();
    private final Map<String, String> displayNames = new LinkedHashMap<>();
    private int setRolesCalls;

    private FakeRoleDirectory(List<String> allRoles) {
      this.allRoles = new ArrayList<>(allRoles);
    }

    @Override
    public List<String> allRoles() {
      return new ArrayList<>(allRoles);
    }

    @Override
    public List<String> rolesForUser(String userName) {
      List<String> roles = existingRoles.get(userName);
      return roles == null ? List.of() : new ArrayList<>(roles);
    }

    @Override
    public void setUserRoles(String userName, Collection<String> roles) {
      setRolesCalls++;
      existingRoles.put(userName, new ArrayList<>(roles));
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
}
