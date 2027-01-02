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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoClaimMappingPreviewRequest;
import com.percussion.rest.sso.SsoClaimMappingPreviewResult;
import com.percussion.rest.sso.SsoIdpCertificate;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoIdpConfigTestResult;
import com.percussion.rest.sso.SsoJwksDiagnostics;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.rest.sso.SsoOidcDiscoveryChange;
import com.percussion.rest.sso.SsoOidcDiscoveryRefreshResult;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.rest.sso.SsoRoleSyncMode;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.sso.SsoSamlTestSupport;
import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.WebApplicationException;
import org.mockito.Mockito;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpSession;

/**
 * JSON-registry SSO IdP configurations: Admin gate, per-type validation, encrypted-at-rest
 * secrets, write-only read DTOs, and corrupt-registry tolerance (#8978).
 */
@Tag("UnitTest")
class SsoIdpConfigAdaptorTest {

  @TempDir Path tempDir;

  private AtomicReference<Path> registryFile;
  private SsoIdpConfigAdaptor adaptor;

  /** Reversible fake cipher: ciphertext is visibly distinct from plaintext. */
  private static final SsoIdpConfigAdaptor.SecretCipher FAKE_CIPHER =
      new SsoIdpConfigAdaptor.SecretCipher() {
        @Override
        public String encrypt(String plaintext) {
          return "ENCFAKE:" + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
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

  @BeforeEach
  void setUp() {
    registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    adaptor = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
  }

  private static SsoIdpConfig oidcBody() {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setIssuer("https://idp.example.com");
    body.setClientId("percussion-cms");
    body.setClientSecret("plain-secret-value");
    body.setClaimRoleMappings(List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    return body;
  }

  private static SsoIdpConfig samlBody() {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.SAML);
    body.setEntityId("https://idp.example.com/saml");
    body.setSsoServiceUrl("https://idp.example.com/saml/sso");
    body.setIdpCertificate("MIICertIdp");
    return body;
  }

  /** Adaptor wired with a mock MFA service + fixed session for step-up tests (#9707). */
  private SsoIdpConfigAdaptor stepUpAdaptor(IPSMfaService mfaService, HttpSession session) {
    SsoIdpConfigAdaptor stepUp = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    stepUp.setMfaService(mfaService);
    stepUp.setSessionSupplier(() -> session);
    return stepUp;
  }

  @Test
  void saveDeleteAndImportRequireRecentStepUpWhenEnrolled() throws Exception {
    IPSMfaService mfaService = Mockito.mock(IPSMfaService.class);
    MockHttpSession session = new MockHttpSession();
    Mockito.doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfaService)
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(session));
    SsoIdpConfigAdaptor stepUp = stepUpAdaptor(mfaService, session);

    // Save is blocked before anything is persisted.
    assertThrows(
        PSStepUpRequiredException.class, () -> stepUp.saveConfig("okta", oidcBody()));
    assertTrue(adaptor.listConfigs().isEmpty());

    // Delete is blocked and the stored provider survives.
    adaptor.saveConfig("okta", oidcBody());
    assertThrows(PSStepUpRequiredException.class, () -> stepUp.deleteConfig("okta"));
    assertNotNull(adaptor.getConfig("okta"));

    // SAML metadata import is blocked the same way.
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    assertThrows(
        PSStepUpRequiredException.class,
        () -> stepUp.importSamlMetadata("adfs", metadataXml(key.certificateBase64())));
  }

  @Test
  void saveAndDeleteProceedWhenStepUpIsSatisfied() {
    IPSMfaService mfaService = Mockito.mock(IPSMfaService.class);
    MockHttpSession session = new MockHttpSession();
    SsoIdpConfigAdaptor stepUp = stepUpAdaptor(mfaService, session);

    stepUp.saveConfig("okta", oidcBody());
    stepUp.deleteConfig("okta");

    assertTrue(adaptor.listConfigs().isEmpty());
    Mockito.verify(mfaService, Mockito.times(2))
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(session));
  }

  @Test
  void discoveryAndMetadataRefreshRequireRecentStepUpWhenEnrolled() throws Exception {
    adaptor.saveConfig("okta", oidcBody());
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String xml = metadataXml(key.certificateBase64());
    AtomicInteger fetches = new AtomicInteger();
    SsoLiveIdpProbe.Fetcher fetcher =
        (url, accept) -> {
          fetches.incrementAndGet();
          String body = url.contains(".well-known") ? DISCOVERY_JSON : xml;
          return new SsoLiveIdpProbe.FetchOutcome(
              200, body.getBytes(StandardCharsets.UTF_8));
        };

    // Enrolled admin without recent MFA: both refreshes are blocked BEFORE any IdP fetch.
    IPSMfaService gatedMfa = Mockito.mock(IPSMfaService.class);
    MockHttpSession gatedSession = new MockHttpSession();
    Mockito.doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(gatedMfa)
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(gatedSession));
    SsoIdpConfigAdaptor gated =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER, fetcher);
    gated.setMfaService(gatedMfa);
    gated.setSessionSupplier(() -> gatedSession);

    assertThrows(
        PSStepUpRequiredException.class, () -> gated.refreshOidcDiscovery("okta"));
    assertThrows(
        PSStepUpRequiredException.class,
        () -> gated.refreshSamlMetadata("adfs", "https://idp.example.com/metadata.xml"));
    assertEquals(0, fetches.get(), "a step-up-blocked refresh must not contact the IdP");

    // Satisfied step-up (or unenrolled admin): both refreshes proceed and persist.
    IPSMfaService satisfiedMfa = Mockito.mock(IPSMfaService.class);
    MockHttpSession satisfiedSession = new MockHttpSession();
    SsoIdpConfigAdaptor satisfied =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER, fetcher);
    satisfied.setMfaService(satisfiedMfa);
    satisfied.setSessionSupplier(() -> satisfiedSession);

    assertNotNull(satisfied.refreshOidcDiscovery("okta"));
    assertNotNull(
        satisfied.refreshSamlMetadata("adfs", "https://idp.example.com/metadata.xml"));
    assertEquals(2, fetches.get());
    Mockito.verify(satisfiedMfa, Mockito.times(2))
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(satisfiedSession));
  }

  @Test
  void emptyRegistryListsNoProviders() {
    assertTrue(adaptor.listConfigs().isEmpty());
    assertNull(adaptor.getConfig("missing"));
    assertNull(adaptor.testConfig("missing"));
  }

  @Test
  void oidcSaveRoundTripPersistsAndRedactsSecret() throws Exception {
    SsoIdpConfig stored = adaptor.saveConfig("okta", oidcBody());

    assertEquals("okta", stored.getId());
    assertEquals("okta", stored.getDisplayName());
    assertEquals(SsoProviderType.OIDC, stored.getType());
    assertEquals(SsoLoginPolicy.HYBRID, stored.getPolicy());
    assertEquals(Boolean.TRUE, stored.getBreakGlassLocalAdminEnabled());
    assertEquals(Boolean.TRUE, stored.getClientSecretConfigured());
    assertNull(stored.getClientSecret(), "read DTO must never carry the secret");
    assertEquals("Editor", stored.getClaimRoleMappings().get(0).getRoleName());

    // Encrypted at rest: the registry file must not contain the plaintext secret.
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("plain-secret-value"), "plaintext secret leaked to disk");
    assertTrue(fileText.contains("ENCFAKE:"), "expected fake-cipher ciphertext in registry");

    // Internal decrypt round-trip (login flows #8979/#8980 use this, never REST).
    assertEquals("plain-secret-value", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());

    SsoIdpConfigAdaptor reloaded =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    assertEquals(1, reloaded.listConfigs().size());
    assertEquals("https://idp.example.com", reloaded.getConfig("okta").getIssuer());
  }

  @Test
  void secretWhitespaceIsPreservedExactly() throws Exception {
    // Client secrets are opaque: significant leading/trailing whitespace is part of
    // the credential and must round-trip byte-for-byte (Codex round-3 P2, #8978).
    SsoIdpConfig body = oidcBody();
    body.setClientSecret("  spaced-secret-value  ");
    adaptor.saveConfig("okta", body);

    assertEquals(
        "  spaced-secret-value  ", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("spaced-secret-value"), "plaintext secret leaked to disk");
  }

  @Test
  void oidcUpdateWithBlankSecretKeepsStoredSecret() {
    adaptor.saveConfig("okta", oidcBody());

    SsoIdpConfig update = oidcBody();
    update.setClientSecret(null);
    update.setDisplayName("Okta Prod");
    SsoIdpConfig stored = adaptor.saveConfig("okta", update);

    assertEquals(Boolean.TRUE, stored.getClientSecretConfigured());
    assertEquals("plain-secret-value", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());
    assertEquals("Okta Prod", stored.getDisplayName());
  }

  @Test
  void oidcUpdateWithNewSecretReplacesStoredSecretAndHonoursExplicitSettings() {
    adaptor.saveConfig("okta", oidcBody());

    SsoIdpConfig update = oidcBody();
    update.setClientSecret("rotated-secret-value");
    update.setPolicy(SsoLoginPolicy.SSO_ONLY);
    update.setBreakGlassLocalAdminEnabled(false);
    update.setJitProvisioningEnabled(true);
    SsoIdpConfig stored = adaptor.saveConfig("okta", update);

    assertEquals("rotated-secret-value", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());
    assertEquals(SsoLoginPolicy.SSO_ONLY, stored.getPolicy());
    assertEquals(Boolean.FALSE, stored.getBreakGlassLocalAdminEnabled());
    assertEquals(Boolean.TRUE, stored.getJitProvisioningEnabled());
    assertEquals(Boolean.TRUE, stored.getClientSecretConfigured());
  }

  @Test
  void samlUpdateWithBlankSigningKeyKeepsStoredKeyAndNewKeyReplacesIt() {
    SsoIdpConfig create = samlBody();
    create.setSigningCertificate("MIICertSp");
    create.setSigningPrivateKey("signing-key-v1");
    adaptor.saveConfig("adfs", create);

    SsoIdpConfig blankKeyUpdate = samlBody();
    blankKeyUpdate.setSigningCertificate("MIICertSp");
    blankKeyUpdate.setSigningPrivateKey(" ");
    SsoIdpConfig kept = adaptor.saveConfig("adfs", blankKeyUpdate);
    assertEquals(Boolean.TRUE, kept.getSigningPrivateKeyConfigured());
    assertEquals("signing-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());

    SsoIdpConfig newKeyUpdate = samlBody();
    newKeyUpdate.setSigningCertificate("MIICertSp");
    newKeyUpdate.setSigningPrivateKey("signing-key-v2");
    adaptor.saveConfig("adfs", newKeyUpdate);
    assertEquals("signing-key-v2", adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());
  }

  @Test
  void oidcCreateWithoutSecretRejected() {
    SsoIdpConfig body = oidcBody();
    body.setClientSecret(" ");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", body));
    assertTrue(ex.getMessage().contains("clientSecret"));
    assertTrue(adaptor.listConfigs().isEmpty(), "rejected save must not persist");
  }

  @Test
  void oidcMissingIssuerAndClientIdRejected() {
    SsoIdpConfig noIssuer = oidcBody();
    noIssuer.setIssuer(null);
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("a", noIssuer));

    SsoIdpConfig noClient = oidcBody();
    noClient.setClientId("");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("a", noClient));
  }

  @Test
  void nonHttpsNonLocalhostUrlRejectedLocalhostAllowed() {
    SsoIdpConfig insecure = oidcBody();
    insecure.setIssuer("http://idp.example.com");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", insecure));

    SsoIdpConfig userinfo = oidcBody();
    userinfo.setIssuer("https://user:pass@idp.example.com");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", userinfo));

    SsoIdpConfig localMock = oidcBody();
    localMock.setIssuer("http://localhost:8180");
    assertEquals("http://localhost:8180", adaptor.saveConfig("mock", localMock).getIssuer());
  }

  @Test
  void staleOtherProtocolFieldsIgnoredForSelectedProtocol() {
    // Erlang P2 (#8978): stale hidden fields for the other protocol (e.g. an OIDC issuer
    // typed before switching the create form to SAML) must not reject a valid
    // single-protocol save, and must not be stored.
    SsoIdpConfig saml = samlBody();
    saml.setIssuer("http://idp.example.com");
    saml.setAuthorizationEndpoint("not a url");
    saml.setClientId("stale-client");
    saml.setClientSecret("stale-secret");
    SsoIdpConfig storedSaml = adaptor.saveConfig("adfs", saml);

    assertEquals(SsoProviderType.SAML, storedSaml.getType());
    assertNull(storedSaml.getIssuer());
    assertNull(storedSaml.getClientId());
    assertNull(storedSaml.getAuthorizationEndpoint());
    assertEquals(Boolean.FALSE, storedSaml.getClientSecretConfigured());
    assertEquals(Boolean.TRUE, adaptor.testConfig("adfs").getValid());

    // Symmetric: a valid OIDC save carrying stale invalid SAML fields also succeeds.
    // (The SP signing pair is NOT stale for OIDC anymore: since #9361 it backs
    // private_key_jwt, so it is deliberately excluded from this stale-field set.)
    SsoIdpConfig oidc = oidcBody();
    oidc.setEntityId("stale-entity");
    oidc.setSsoServiceUrl("http://idp.example.com/sso");
    oidc.setSloServiceUrl("not-a-url");
    SsoIdpConfig storedOidc = adaptor.saveConfig("okta", oidc);

    assertEquals(SsoProviderType.OIDC, storedOidc.getType());
    assertNull(storedOidc.getEntityId());
    assertNull(storedOidc.getSsoServiceUrl());
    assertNull(storedOidc.getSloServiceUrl());
    assertNull(storedOidc.getSigningCertificate());
    assertEquals(Boolean.TRUE, storedOidc.getClientSecretConfigured());
    assertEquals(Boolean.FALSE, storedOidc.getSigningPrivateKeyConfigured());
    assertEquals(Boolean.TRUE, adaptor.testConfig("okta").getValid());
  }

  @Test
  void samlSaveRequiresEntitySsoUrlAndCertificate() {
    SsoIdpConfig stored = adaptor.saveConfig("adfs", samlBody());
    assertEquals(SsoProviderType.SAML, stored.getType());
    assertEquals(Boolean.FALSE, stored.getSigningPrivateKeyConfigured());

    SsoIdpConfig noCert = samlBody();
    noCert.setIdpCertificate(null);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("other", noCert));
    assertTrue(ex.getMessage().contains("idpCertificate"));
  }

  @Test
  void samlSigningPairMustBeSuppliedTogetherAndKeyIsEncrypted() throws Exception {
    SsoIdpConfig halfPair = samlBody();
    halfPair.setSigningCertificate("MIICertSp");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", halfPair));

    SsoIdpConfig full = samlBody();
    full.setSigningCertificate("MIICertSp");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#8978) — fake
    // fixture PEM proving the stored file never contains plaintext key material.
    full.setSigningPrivateKey("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", full);
    assertEquals(Boolean.TRUE, stored.getSigningPrivateKeyConfigured());
    assertNull(stored.getSigningPrivateKey());

    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("BEGIN PRIVATE KEY"), "private key leaked to disk");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#8978) — expected
    // value of the same fake fixture key asserted above.
    String expectedKey = "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----";
    assertEquals(
        expectedKey, adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());
  }

  // ------------------------------------------------ SP encryption keypair (#9272)

  @Test
  void samlEncryptionPairRoundTripEncryptedAtRestBlankKeepsAndNewKeyReplaces() throws Exception {
    SsoIdpConfig create = samlBody();
    create.setEncryptionCertificate("MIICertEnc");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9272) — fake fixture key
    // proving the stored file never contains plaintext encryption-key material.
    create.setEncryptionPrivateKey("encryption-key-v1");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", create);
    assertEquals("MIICertEnc", stored.getEncryptionCertificate());
    assertEquals(Boolean.TRUE, stored.getEncryptionPrivateKeyConfigured());
    assertNull(
        stored.getEncryptionPrivateKey(), "read DTO must never carry the encryption key");
    assertFalse(stored.getClearEncryptionKeypair() == Boolean.TRUE);
    assertEquals(
        "encryption-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("encryption-key-v1"), "encryption key leaked to disk");

    SsoIdpConfig blankUpdate = samlBody();
    blankUpdate.setEncryptionCertificate("MIICertEnc");
    blankUpdate.setEncryptionPrivateKey(" ");
    adaptor.saveConfig("adfs", blankUpdate);
    assertEquals(
        "encryption-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());

    SsoIdpConfig newKeyUpdate = samlBody();
    newKeyUpdate.setEncryptionCertificate("MIICertEnc2");
    newKeyUpdate.setEncryptionPrivateKey("encryption-key-v2");
    SsoIdpConfig rotated = adaptor.saveConfig("adfs", newKeyUpdate);
    assertEquals("MIICertEnc2", rotated.getEncryptionCertificate());
    assertEquals(
        "encryption-key-v2", adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());
  }

  @Test
  void samlEncryptionHalfPairRejected() {
    SsoIdpConfig certOnly = samlBody();
    certOnly.setEncryptionCertificate("MIICertEnc");
    IllegalArgumentException certEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", certOnly));
    assertTrue(certEx.getMessage().contains("encryptionCertificate"), certEx.getMessage());

    SsoIdpConfig keyOnly = samlBody();
    keyOnly.setEncryptionPrivateKey("encryption-key-v1");
    IllegalArgumentException keyEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs2", keyOnly));
    assertTrue(keyEx.getMessage().contains("encryptionCertificate"), keyEx.getMessage());
    assertTrue(adaptor.listConfigs().isEmpty(), "rejected saves must not persist");
  }

  @Test
  void clearEncryptionKeypairRemovesBothHalvesAndKeepsSigningPair() {
    SsoIdpConfig create = samlBody();
    create.setSigningCertificate("MIICertSp");
    create.setSigningPrivateKey("signing-key-v1");
    create.setEncryptionCertificate("MIICertEnc");
    create.setEncryptionPrivateKey("encryption-key-v1");
    adaptor.saveConfig("adfs", create);

    SsoIdpConfig clear = samlBody();
    clear.setSigningCertificate("MIICertSp");
    clear.setSigningPrivateKey(" ");
    clear.setClearEncryptionKeypair(true);
    SsoIdpConfig stored = adaptor.saveConfig("adfs", clear);
    assertNull(stored.getEncryptionCertificate());
    assertEquals(Boolean.FALSE, stored.getEncryptionPrivateKeyConfigured());
    assertNull(adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());
    assertEquals(
        "signing-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());
    assertTrue(adaptor.testConfig("adfs").getValid());
  }

  @Test
  void clearEncryptionKeypairCombinedWithNewMaterialRejected() {
    SsoIdpConfig create = samlBody();
    create.setEncryptionCertificate("MIICertEnc");
    create.setEncryptionPrivateKey("encryption-key-v1");
    adaptor.saveConfig("adfs", create);

    SsoIdpConfig conflict = samlBody();
    conflict.setEncryptionCertificate("MIICertEnc");
    conflict.setEncryptionPrivateKey("encryption-key-v2");
    conflict.setClearEncryptionKeypair(true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", conflict));
    assertTrue(ex.getMessage().contains("clearEncryptionKeypair"), ex.getMessage());
    assertEquals(
        "encryption-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());
  }

  @Test
  void clearSigningKeypairRemovesBothHalvesAndKeepsEncryptionAndSecondaryPairs() {
    SsoIdpConfig create = samlBody();
    create.setSigningCertificate("MIICertSp");
    create.setSigningPrivateKey("signing-key-v1");
    create.setEncryptionCertificate("MIICertEnc");
    create.setEncryptionPrivateKey("encryption-key-v1");
    create.setSecondarySigningCertificate("MIICertSp2");
    create.setSecondarySigningPrivateKey("secondary-signing-key-v1");
    adaptor.saveConfig("adfs", create);

    SsoIdpConfig clear = samlBody();
    clear.setEncryptionCertificate("MIICertEnc");
    clear.setSecondarySigningCertificate("MIICertSp2");
    clear.setClearSigningKeypair(true);
    SsoIdpConfig stored = adaptor.saveConfig("adfs", clear);
    assertNull(stored.getSigningCertificate());
    assertEquals(Boolean.FALSE, stored.getSigningPrivateKeyConfigured());
    assertNull(stored.getClearSigningKeypair(), "clear instruction is write-only, never echoed");
    assertNull(adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());
    assertEquals(
        "encryption-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());
    assertEquals(
        "secondary-signing-key-v1",
        adaptor.decryptSecrets("adfs").orElseThrow().secondarySigningPrivateKey());
    assertTrue(adaptor.testConfig("adfs").getValid());
  }

  @Test
  void clearSigningKeypairCombinedWithNewMaterialRejected() {
    SsoIdpConfig create = samlBody();
    create.setSigningCertificate("MIICertSp");
    create.setSigningPrivateKey("signing-key-v1");
    adaptor.saveConfig("adfs", create);

    SsoIdpConfig conflict = samlBody();
    conflict.setSigningCertificate("MIICertSp");
    conflict.setSigningPrivateKey("signing-key-v2");
    conflict.setClearSigningKeypair(true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", conflict));
    assertTrue(ex.getMessage().contains("clearSigningKeypair"), ex.getMessage());
    assertEquals(
        "signing-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());
  }

  @Test
  void oidcClearSigningKeypairRejectedForPrivateKeyJwtAndHonoredWithClientSecret()
      throws Exception {
    // #9485: the primary pair is shared, so the clear is honored for OIDC too — but candidate
    // validation rejects a clear that would strand a private_key_jwt provider without a pair.
    var material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = oidcBody();
    create.setClientSecret(null);
    create.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    create.setSigningCertificate(material.certificatePem());
    create.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    adaptor.saveConfig("okta", create);

    SsoIdpConfig stranded = oidcBody();
    stranded.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    stranded.setClearSigningKeypair(true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", stranded));
    assertTrue(ex.getMessage().contains("private_key_jwt"), ex.getMessage());
    assertEquals(
        material.privateKeyPkcs8Pem(),
        adaptor.decryptSecrets("okta").orElseThrow().signingPrivateKey());

    // With a client secret in place (auto method), the same clear removes the pair cleanly.
    SsoIdpConfig clear = oidcBody();
    clear.setClearSigningKeypair(true);
    SsoIdpConfig stored = adaptor.saveConfig("okta", clear);
    assertNull(stored.getSigningCertificate());
    assertEquals(Boolean.FALSE, stored.getSigningPrivateKeyConfigured());
    assertNull(adaptor.decryptSecrets("okta").orElseThrow().signingPrivateKey());
    assertEquals(Boolean.TRUE, stored.getClientSecretConfigured());
    assertTrue(adaptor.testConfig("okta").getValid());
  }

  // ------------------------------------------------ SP JWKS / certificate publication (#9512)

  @Test
  void spJwksAndPemPublishFromSavedOidcSigningCertificateOnly() throws Exception {
    var material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = oidcBody();
    create.setClientSecret(null);
    create.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    create.setSigningCertificate(material.certificatePem());
    create.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    adaptor.saveConfig("okta", create);

    String jwks = adaptor.getSpJwks("okta");
    assertNotNull(jwks);
    assertTrue(jwks.contains("\"kty\":\"RSA\""), jwks);
    assertTrue(jwks.contains("\"kid\""), jwks);
    // The write-only private key must never appear in the published document.
    assertFalse(jwks.contains(material.privateKeyPkcs8Pem()));
    assertFalse(jwks.contains("\"d\""), jwks);

    String pem = adaptor.getSpSigningCertificatePem("okta");
    assertNotNull(pem);
    assertTrue(pem.startsWith("-----BEGIN CERTIFICATE-----\n"), pem);
    assertTrue(pem.endsWith("-----END CERTIFICATE-----\n"), pem);
    assertFalse(pem.contains(material.privateKeyPkcs8Pem()));
    // The PEM round-trips to the stored certificate.
    assertEquals(
        SsoSpJwksPublisher.buildCertificatePem(material.certificatePem()),
        SsoSpJwksPublisher.buildCertificatePem(pem));
  }

  @Test
  void spPublicationPublishesStagedSecondaryForOidcRollover() throws Exception {
    // #9659: a staged OIDC secondary signing pair round-trips encrypted, publishes as a second
    // JWKS key with a distinct kid, and downloads as its own PEM via the role-selected variant.
    var primary = SsoSamlTestSupport.newKeyMaterial();
    var secondary = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = oidcBody();
    create.setClientSecret(null);
    create.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    create.setSigningCertificate(primary.certificatePem());
    create.setSigningPrivateKey(primary.privateKeyPkcs8Pem());
    create.setSecondarySigningCertificate(secondary.certificatePem());
    create.setSecondarySigningPrivateKey(secondary.privateKeyPkcs8Pem());
    SsoIdpConfig stored = adaptor.saveConfig("okta", create);

    assertEquals(secondary.certificatePem(), stored.getSecondarySigningCertificate());
    assertEquals(Boolean.TRUE, stored.getSecondarySigningPrivateKeyConfigured());
    assertNull(stored.getSecondarySigningPrivateKey(), "secondary key stays write-only on read");
    assertEquals(
        secondary.privateKeyPkcs8Pem(),
        adaptor.decryptSecrets("okta").orElseThrow().secondarySigningPrivateKey());
    assertTrue(adaptor.testConfig("okta").getValid());

    String jwks = adaptor.getSpJwks("okta");
    assertNotNull(jwks);
    assertEquals(
        SsoSpJwksPublisher.buildJwksJson(primary.certificatePem(), secondary.certificatePem()),
        jwks);
    assertEquals(2, jwks.split("\"kid\"", -1).length - 1, "two published kids expected: " + jwks);
    assertFalse(jwks.contains(secondary.privateKeyPkcs8Pem()));
    assertFalse(jwks.contains("\"d\""), jwks);

    assertEquals(
        SsoSpJwksPublisher.buildCertificatePem(primary.certificatePem()),
        adaptor.getSpSigningCertificatePem("okta"));
    assertEquals(
        SsoSpJwksPublisher.buildCertificatePem(primary.certificatePem()),
        adaptor.getSpSigningCertificatePem("okta", false));
    assertEquals(
        SsoSpJwksPublisher.buildCertificatePem(secondary.certificatePem()),
        adaptor.getSpSigningCertificatePem("okta", true));
  }

  @Test
  void spPublicationSecondaryAbsentIsCleanErrorAndMissingIsNull() throws Exception {
    var primary = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = oidcBody();
    create.setClientSecret(null);
    create.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    create.setSigningCertificate(primary.certificatePem());
    create.setSigningPrivateKey(primary.privateKeyPkcs8Pem());
    adaptor.saveConfig("okta", create);
    adaptor.saveConfig("adfs", samlBody());

    IllegalArgumentException absent =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.getSpSigningCertificatePem("okta", true));
    assertTrue(absent.getMessage().contains("secondary"), absent.getMessage());
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.getSpSigningCertificatePem("adfs", true));
    assertNull(adaptor.getSpSigningCertificatePem("missing", true));
  }

  @Test
  void oidcSecondarySigningPairMustBeSuppliedTogether() throws Exception {
    var secondary = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig certOnly = oidcBody();
    certOnly.setSecondarySigningCertificate(secondary.certificatePem());
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", certOnly));
    assertTrue(ex.getMessage().contains("secondarySigningCertificate"), ex.getMessage());
    assertNull(adaptor.getConfig("okta"));

    SsoIdpConfig keyOnly = oidcBody();
    keyOnly.setSecondarySigningPrivateKey(secondary.privateKeyPkcs8Pem());
    IllegalArgumentException keyEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", keyOnly));
    assertTrue(
        keyEx.getMessage().contains("secondarySigningCertificate"), keyEx.getMessage());
  }

  @Test
  void spPublicationRejectsSamlMissingAndCertlessProviders() {
    adaptor.saveConfig("adfs", samlBody());
    adaptor.saveConfig("plain", oidcBody());

    IllegalArgumentException samlEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.getSpJwks("adfs"));
    assertTrue(samlEx.getMessage().contains("OIDC"), samlEx.getMessage());
    assertThrows(IllegalArgumentException.class, () -> adaptor.getSpSigningCertificatePem("adfs"));

    IllegalArgumentException certlessEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.getSpJwks("plain"));
    assertTrue(certlessEx.getMessage().contains("signing certificate"), certlessEx.getMessage());
    assertThrows(IllegalArgumentException.class, () -> adaptor.getSpSigningCertificatePem("plain"));

    assertNull(adaptor.getSpJwks("missing"));
    assertNull(adaptor.getSpSigningCertificatePem("missing"));
  }

  @Test
  void spPublicationRequiresAdmin() throws Exception {
    var material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = oidcBody();
    create.setSigningCertificate(material.certificatePem());
    create.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    adaptor.saveConfig("okta", create);

    SsoIdpConfigAdaptor nonAdmin =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);
    WebApplicationException jwksEx =
        assertThrows(WebApplicationException.class, () -> nonAdmin.getSpJwks("okta"));
    assertEquals(403, jwksEx.getResponse().getStatus());
    WebApplicationException pemEx =
        assertThrows(
            WebApplicationException.class, () -> nonAdmin.getSpSigningCertificatePem("okta"));
    assertEquals(403, pemEx.getResponse().getStatus());
  }

  // ------------------------------------------------ SP keypair promotion (#9799)

  @Test
  void promoteSigningKeypairSwapsOidcSecondaryIntoPrimaryAndClearsSecondary() throws Exception {
    var primary = SsoSamlTestSupport.newKeyMaterial();
    var secondary = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = oidcBody();
    create.setClientSecret(null);
    create.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    create.setSigningCertificate(primary.certificatePem());
    create.setSigningPrivateKey(primary.privateKeyPkcs8Pem());
    create.setSecondarySigningCertificate(secondary.certificatePem());
    create.setSecondarySigningPrivateKey(secondary.privateKeyPkcs8Pem());
    adaptor.saveConfig("okta", create);
    String beforeFile = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(beforeFile.contains(FAKE_CIPHER.encrypt(secondary.privateKeyPkcs8Pem())));
    assertFalse(beforeFile.contains(secondary.privateKeyPkcs8Pem()));

    SsoIdpConfig promoted = adaptor.promoteSigningKeypair("okta");

    // Returned DTO: promoted certificate in primary, secondary cleared, private keys write-only.
    assertEquals(secondary.certificatePem(), promoted.getSigningCertificate());
    assertEquals(Boolean.TRUE, promoted.getSigningPrivateKeyConfigured());
    assertNull(promoted.getSigningPrivateKey(), "read DTO must never carry the private key");
    assertNull(promoted.getSecondarySigningCertificate());
    assertEquals(Boolean.FALSE, promoted.getSecondarySigningPrivateKeyConfigured());
    assertNull(promoted.getSecondarySigningPrivateKey());

    // Stored ciphertext moved verbatim into the primary slot; secondary slot is gone.
    var secrets = adaptor.decryptSecrets("okta").orElseThrow();
    assertEquals(secondary.privateKeyPkcs8Pem(), secrets.signingPrivateKey());
    assertNull(secrets.secondarySigningPrivateKey());
    String afterFile = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(afterFile.contains(secondary.privateKeyPkcs8Pem()), "promoted key leaked to disk");
    // The ciphertext moved to the single primary slot (still stored once, encrypted).
    assertEquals(1, countOccurrences(afterFile, FAKE_CIPHER.encrypt(secondary.privateKeyPkcs8Pem())));

    // The promoted key is now the single published SP key; the secondary download is gone.
    String jwks = adaptor.getSpJwks("okta");
    assertEquals(1, jwks.split("\"kid\"", -1).length - 1, "one published kid expected: " + jwks);
    assertEquals(
        SsoSpJwksPublisher.buildCertificatePem(secondary.certificatePem()),
        adaptor.getSpSigningCertificatePem("okta"));
    IllegalArgumentException noSecondary =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.getSpSigningCertificatePem("okta", true));
    assertTrue(noSecondary.getMessage().contains("secondary"), noSecondary.getMessage());
    assertTrue(adaptor.testConfig("okta").getValid());

    // Promoting again with no staged pair is a 409 that leaves the promoted state untouched.
    WebApplicationException again =
        assertThrows(
            WebApplicationException.class, () -> adaptor.promoteSigningKeypair("okta"));
    assertEquals(409, again.getResponse().getStatus());
    assertEquals(secondary.privateKeyPkcs8Pem(), adaptor.decryptSecrets("okta").orElseThrow().signingPrivateKey());
  }

  @Test
  void promoteSigningKeypairForSamlKeepsEncryptionAndStagedEncryptionPairs() throws Exception {
    var primary = SsoSamlTestSupport.newKeyMaterial();
    var secondary = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig create = samlBody();
    create.setSigningCertificate(primary.certificatePem());
    create.setSigningPrivateKey(primary.privateKeyPkcs8Pem());
    create.setSecondarySigningCertificate(secondary.certificatePem());
    create.setSecondarySigningPrivateKey(secondary.privateKeyPkcs8Pem());
    create.setEncryptionCertificate("MIICertEncPrimary");
    create.setEncryptionPrivateKey("encryption-key-primary");
    create.setSecondaryEncryptionCertificate("MIICertEncSecondary");
    create.setSecondaryEncryptionPrivateKey("encryption-key-secondary");
    adaptor.saveConfig("adfs", create);

    SsoIdpConfig promoted = adaptor.promoteSigningKeypair("adfs");

    assertEquals(secondary.certificatePem(), promoted.getSigningCertificate());
    assertNull(promoted.getSecondarySigningCertificate());
    assertEquals("MIICertEncPrimary", promoted.getEncryptionCertificate());
    assertEquals("MIICertEncSecondary", promoted.getSecondaryEncryptionCertificate());
    assertEquals(Boolean.TRUE, promoted.getSecondaryEncryptionPrivateKeyConfigured());
    var secrets = adaptor.decryptSecrets("adfs").orElseThrow();
    assertEquals(secondary.privateKeyPkcs8Pem(), secrets.signingPrivateKey());
    assertNull(secrets.secondarySigningPrivateKey());
    assertEquals("encryption-key-primary", secrets.encryptionPrivateKey());
    assertEquals("encryption-key-secondary", secrets.secondaryEncryptionPrivateKey());
    assertTrue(adaptor.testConfig("adfs").getValid());
  }

  @Test
  void promoteEncryptionKeypairSwapsSamlSecondaryAndRejectsOidc() throws Exception {
    SsoIdpConfig saml = samlBody();
    saml.setSigningCertificate("MIICertSignPrimary");
    saml.setSigningPrivateKey("signing-key-primary");
    saml.setSecondarySigningCertificate("MIICertSignSecondary");
    saml.setSecondarySigningPrivateKey("signing-key-secondary");
    saml.setEncryptionCertificate("MIICertEncPrimary");
    saml.setEncryptionPrivateKey("encryption-key-primary");
    saml.setSecondaryEncryptionCertificate("MIICertEncSecondary");
    saml.setSecondaryEncryptionPrivateKey("encryption-key-secondary");
    adaptor.saveConfig("adfs", saml);

    SsoIdpConfig promoted = adaptor.promoteEncryptionKeypair("adfs");

    assertEquals("MIICertEncSecondary", promoted.getEncryptionCertificate());
    assertEquals(Boolean.TRUE, promoted.getEncryptionPrivateKeyConfigured());
    assertNull(promoted.getEncryptionPrivateKey());
    assertNull(promoted.getSecondaryEncryptionCertificate());
    assertEquals(Boolean.FALSE, promoted.getSecondaryEncryptionPrivateKeyConfigured());
    // The signing pair (primary and staged) is untouched.
    assertEquals("MIICertSignPrimary", promoted.getSigningCertificate());
    assertEquals("MIICertSignSecondary", promoted.getSecondarySigningCertificate());
    var secrets = adaptor.decryptSecrets("adfs").orElseThrow();
    assertEquals("encryption-key-secondary", secrets.encryptionPrivateKey());
    assertNull(secrets.secondaryEncryptionPrivateKey());
    assertEquals("signing-key-primary", secrets.signingPrivateKey());
    assertEquals("signing-key-secondary", secrets.secondarySigningPrivateKey());
    assertTrue(adaptor.testConfig("adfs").getValid());

    // Second promote with no staged encryption pair is a 409 and keeps the promoted state.
    WebApplicationException again =
        assertThrows(
            WebApplicationException.class, () -> adaptor.promoteEncryptionKeypair("adfs"));
    assertEquals(409, again.getResponse().getStatus());
    assertEquals("encryption-key-secondary", adaptor.decryptSecrets("adfs").orElseThrow().encryptionPrivateKey());

    // OIDC has no SP encryption keypair: clean 400, and its staged signing pair is untouched.
    SsoIdpConfig oidc = oidcBody();
    oidc.setSigningCertificate("MIICertSignPrimary");
    oidc.setSigningPrivateKey("signing-key-primary");
    oidc.setSecondarySigningCertificate("MIICertSignSecondary");
    oidc.setSecondarySigningPrivateKey("signing-key-secondary");
    adaptor.saveConfig("okta", oidc);
    IllegalArgumentException nonSaml =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.promoteEncryptionKeypair("okta"));
    assertTrue(nonSaml.getMessage().contains("SAML"), nonSaml.getMessage());
    assertEquals(
        "signing-key-secondary", adaptor.decryptSecrets("okta").orElseThrow().secondarySigningPrivateKey());
  }

  @Test
  void promoteKeypairWithoutStagedSecondaryIs409AndLeavesRegistryUnchanged() throws Exception {
    adaptor.saveConfig("adfs", samlBody());
    String before = Files.readString(registryFile.get(), StandardCharsets.UTF_8);

    WebApplicationException signing =
        assertThrows(WebApplicationException.class, () -> adaptor.promoteSigningKeypair("adfs"));
    WebApplicationException encryption =
        assertThrows(WebApplicationException.class, () -> adaptor.promoteEncryptionKeypair("adfs"));
    assertEquals(409, signing.getResponse().getStatus());
    assertEquals(409, encryption.getResponse().getStatus());
    assertTrue(signing.getMessage().contains("No staged secondary SP signing keypair"));
    assertTrue(encryption.getMessage().contains("No staged secondary SP encryption keypair"));
    assertEquals(before, Files.readString(registryFile.get(), StandardCharsets.UTF_8));
  }

  @Test
  void promoteKeypairRequiresAdminStepUpValidIdAndExistingProvider() throws Exception {
    SsoIdpConfig create = oidcBody();
    create.setSecondarySigningCertificate("MIICertNext");
    create.setSecondarySigningPrivateKey("secondary-key-next");
    adaptor.saveConfig("okta", create);

    SsoIdpConfigAdaptor nonAdmin =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> nonAdmin.promoteSigningKeypair("okta"))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> nonAdmin.promoteEncryptionKeypair("okta"))
            .getResponse()
            .getStatus());

    IPSMfaService mfaService = Mockito.mock(IPSMfaService.class);
    MockHttpSession session = new MockHttpSession();
    SsoIdpConfigAdaptor gated = stepUpAdaptor(mfaService, session);
    Mockito.doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfaService)
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(session));
    assertThrows(PSStepUpRequiredException.class, () -> gated.promoteSigningKeypair("okta"));
    assertThrows(PSStepUpRequiredException.class, () -> gated.promoteEncryptionKeypair("okta"));
    Mockito.verify(mfaService, Mockito.times(2))
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(session));
    // Denied step-up leaves the stored pair untouched (nothing promoted, nothing cleared).
    assertEquals(
        "secondary-key-next", adaptor.decryptSecrets("okta").orElseThrow().secondarySigningPrivateKey());
    assertNull(adaptor.decryptSecrets("okta").orElseThrow().signingPrivateKey());

    IllegalArgumentException invalidId =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.promoteSigningKeypair("../evil"));
    assertTrue(invalidId.getMessage().contains("Invalid identity provider id"));
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> adaptor.promoteSigningKeypair("missing"))
            .getResponse()
            .getStatus());
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> adaptor.promoteEncryptionKeypair("missing"))
            .getResponse()
            .getStatus());
  }

  private static int countOccurrences(String haystack, String needle) {
    int count = 0;
    int idx = haystack.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = haystack.indexOf(needle, idx + needle.length());
    }
    return count;
  }

  // ------------------------------------------------ SAML protocol options & staged pairs (#9317)

  @Test
  void samlProtocolOptionsRoundTripAndDefaultCleanly() {
    SsoIdpConfig body = samlBody();
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT);
    body.setForceAuthn(true);
    body.setAllowIdpInitiated(true);
    body.setAuthnContextClassRef(
        "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", body);
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, stored.getNameIdFormat());
    assertEquals(Boolean.TRUE, stored.getForceAuthn());
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
        stored.getAuthnContextClassRef());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, stored.effectiveNameIdFormat());
    assertTrue(stored.effectiveForceAuthn());
    assertEquals(Boolean.TRUE, stored.getAllowIdpInitiated());
    assertTrue(stored.effectiveAllowIdpInitiated());

    // A plain save (existing configs) defaults to the historical posture.
    SsoIdpConfig plain = adaptor.saveConfig("plain", samlBody());
    assertNull(plain.getNameIdFormat());
    assertEquals(Boolean.FALSE, plain.getForceAuthn());
    assertNull(plain.getAuthnContextClassRef());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_UNSPECIFIED, plain.effectiveNameIdFormat());
    assertFalse(plain.effectiveForceAuthn());
    assertEquals(Boolean.FALSE, plain.getAllowIdpInitiated());
    assertFalse(plain.effectiveAllowIdpInitiated());
    assertNull(plain.effectiveAuthnContextClassRef());
  }

  @Test
  void allowIdpInitiatedIsThreeStateOnUpdate() {
    // #9363: omitted (null) keeps the stored opt-in so legacy clients cannot silently
    // change it; an explicit false disables it again (fail-closed).
    SsoIdpConfig optedIn = samlBody();
    optedIn.setAllowIdpInitiated(true);
    assertTrue(adaptor.saveConfig("adfs", optedIn).effectiveAllowIdpInitiated());

    SsoIdpConfig omitted = samlBody();
    omitted.setAllowIdpInitiated(null);
    assertTrue(adaptor.saveConfig("adfs", omitted).effectiveAllowIdpInitiated());

    SsoIdpConfig optedOut = samlBody();
    optedOut.setAllowIdpInitiated(false);
    assertFalse(adaptor.saveConfig("adfs", optedOut).effectiveAllowIdpInitiated());
  }

  @Test
  void samlProtocolOptionsRejectInvalidValues() {
    SsoIdpConfig badFormat = samlBody();
    badFormat.setNameIdFormat("urn:example:not-a-nameid-format");
    IllegalArgumentException formatEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", badFormat));
    assertTrue(formatEx.getMessage().contains("nameIdFormat"), formatEx.getMessage());

    SsoIdpConfig noScheme = samlBody();
    noScheme.setAuthnContextClassRef("PasswordProtectedTransport");
    IllegalArgumentException contextEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", noScheme));
    assertTrue(contextEx.getMessage().contains("authnContextClassRef"), contextEx.getMessage());

    SsoIdpConfig spaced = samlBody();
    spaced.setAuthnContextClassRef("urn:example:has space");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs2", spaced));
    assertTrue(adaptor.listConfigs().isEmpty(), "rejected saves must not persist");
  }

  @Test
  void samlNameIdFormatAllowlistAcceptsOnlyConsumableFormats() {
    // Consumable standard URNs pinned literally (#9354; extended formats added by #9952):
    // the formats the assertion parser can consume, matching the admin UI options.
    // Persistent values may be opaque (unlinked opaque subjects are rejected at sign-in;
    // linked ones resolve through account linking — see SsoSamlLoginServiceTest round-4
    // tests), and the extended formats canonicalize to account-link keys at sign-in
    // (SsoSamlNameIdCanonicalizerTest).
    String[] consumable = {
      "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified",
      "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
      "urn:oasis:names:tc:SAML:2.0:nameid-format:kerberos",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:X509SubjectName",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:WindowsDomainQualifiedName",
    };
    for (int i = 0; i < consumable.length; i++) {
      SsoIdpConfig body = samlBody();
      body.setNameIdFormat(consumable[i]);
      assertEquals(
          consumable[i], adaptor.saveConfig("fmt" + i, body).getNameIdFormat(), consumable[i]);
    }

    // Transient without a stable attribute must be rejected on save with a clear 400
    // (#9354 round 3, #9416): its identifiers are ephemeral per login, but sign-in uses
    // the NameID itself as the CMS username/account-link key, so a returning user would
    // be denied (JIT off) or freshly JIT-provisioned per login (JIT on).
    SsoIdpConfig transientBody = samlBody();
    transientBody.setNameIdFormat("urn:oasis:names:tc:SAML:2.0:nameid-format:transient");
    IllegalArgumentException transientEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.saveConfig("badfmt-transient", transientBody));
    assertTrue(transientEx.getMessage().contains("nameIdFormat"), transientEx.getMessage());
    assertTrue(transientEx.getMessage().contains("transient"), transientEx.getMessage());
    assertTrue(transientEx.getMessage().contains("ephemeral"), transientEx.getMessage());
    assertTrue(transientEx.getMessage().contains("stableAttribute"), transientEx.getMessage());
    assertNull(adaptor.getConfig("badfmt-transient"), "rejected saves must not persist");

    // Transient WITH a stable attribute saves (#9416, after #9422): account selection
    // resolves the stable attribute before any NameID mapping, so the ephemeral NameID
    // never becomes a CMS user name or link key.
    SsoIdpConfig transientStableBody = samlBody();
    transientStableBody.setNameIdFormat("urn:oasis:names:tc:SAML:2.0:nameid-format:transient");
    transientStableBody.setStableAttribute("uid");
    SsoIdpConfig transientSaved = adaptor.saveConfig("corp-transient", transientStableBody);
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
        transientSaved.getNameIdFormat());
    assertEquals("uid", transientSaved.getStableAttribute());
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
        adaptor.getConfig("corp-transient").getNameIdFormat());

    // An email stable attribute cannot satisfy the gate (#9422): save rejects it as an
    // email selector before the transient combination is ever accepted.
    SsoIdpConfig transientEmailBody = samlBody();
    transientEmailBody.setNameIdFormat("urn:oasis:names:tc:SAML:2.0:nameid-format:transient");
    transientEmailBody.setStableAttribute("email");
    IllegalArgumentException emailEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.saveConfig("badfmt-transient-email", transientEmailBody));
    assertTrue(emailEx.getMessage().contains("stableAttribute"), emailEx.getMessage());
    assertNull(
        adaptor.getConfig("badfmt-transient-email"), "rejected saves must not persist");

    // The one remaining standard-but-unconsumable format must still be rejected on save
    // (#9354 round 2): a conforming IdP response for encrypted carries EncryptedID (only
    // EncryptedAssertion decryption exists). Kerberos (name/instance@REALM),
    // X509SubjectName (DN values), and WindowsDomainQualifiedName (DOMAIN-backslash-user)
    // became consumable in #9952 (asserted in the consumable list above) once their
    // format-specific subject semantics were defined by
    // SsoSamlNameIdCanonicalizer; their correct standard URN spellings stay pinned there:
    // encrypted/kerberos/transient are SAML 2.0 formats, X509/Windows keep SAML 1.1 URNs
    // with X/W casing.
    String[] unsupportedStandard = {
      "urn:oasis:names:tc:SAML:2.0:nameid-format:encrypted",
    };
    for (String bad : unsupportedStandard) {
      SsoIdpConfig body = samlBody();
      body.setNameIdFormat(bad);
      IllegalArgumentException ex =
          assertThrows(
              IllegalArgumentException.class, () -> adaptor.saveConfig("badfmt", body), bad);
      assertTrue(ex.getMessage().contains("nameIdFormat"), bad + " -> " + ex.getMessage());
    }
    assertNull(adaptor.getConfig("badfmt"), "rejected saves must not persist");

    // The non-standard variants the pre-round-1 allowlist wrongly accepted must also be
    // rejected.
    String[] nonStandard = {
      "urn:oasis:names:tc:SAML:1.1:nameid-format:encrypted",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:kerberos",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:x509SubjectName",
      "urn:oasis:names:tc:SAML:1.1:nameid-format:windowsDomainQualifiedName",
    };
    for (String bad : nonStandard) {
      SsoIdpConfig body = samlBody();
      body.setNameIdFormat(bad);
      IllegalArgumentException ex =
          assertThrows(
              IllegalArgumentException.class, () -> adaptor.saveConfig("badfmt", body), bad);
      assertTrue(ex.getMessage().contains("nameIdFormat"), bad + " -> " + ex.getMessage());
    }
    assertNull(adaptor.getConfig("badfmt"), "rejected saves must not persist");
  }

  @Test
  void testConfigFlagsStoredUnsupportedNameIdFormat() throws Exception {
    // A legacy/hand-edited registry entry carrying a format the parser cannot consume
    // (#9354 round 2) must be flagged by testConfig instead of reported complete.
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy-encrypted\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:encrypted\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("legacy-encrypted");
    assertEquals(Boolean.FALSE, result.getValid());
    assertTrue(
        result.getMessages().stream().anyMatch(m -> m.contains("nameIdFormat")),
        String.valueOf(result.getMessages()));
  }

  @Test
  void testConfigAcceptsStoredExtendedNameIdFormats() throws Exception {
    // #9952: a stored kerberos-format provider is consumable (canonicalization in
    // SsoSamlLoginService), so testConfig reports complete instead of flagging the format.
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy-kerberos\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:kerberos\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("legacy-kerberos");
    assertEquals(Boolean.TRUE, result.getValid(), String.valueOf(result.getMessages()));
    assertTrue(
        result.getMessages().stream().noneMatch(m -> m.contains("nameIdFormat")),
        String.valueOf(result.getMessages()));
  }

  @Test
  void testConfigFlagsStoredTransientNameIdFormat() throws Exception {
    // A legacy/hand-edited registry entry carrying transient with NO stable attribute
    // (#9354 round 3, #9416) must be flagged by testConfig with the ephemeral-identity
    // reason instead of reported complete: NameID is the username/link key, so ephemeral
    // IDs break returning users until a stable attribute selects the account.
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy-transient\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:transient\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("legacy-transient");
    assertEquals(Boolean.FALSE, result.getValid());
    assertTrue(
        result.getMessages().stream()
            .anyMatch(
                m ->
                    m.contains("nameIdFormat")
                        && m.contains("transient")
                        && m.contains("stableAttribute")),
        String.valueOf(result.getMessages()));
  }

  @Test
  void testConfigAcceptsStoredTransientWithStableAttribute() throws Exception {
    // #9416: transient is a supported format when a usable stable attribute is stored —
    // account selection resolves that attribute (#9422), so testConfig reports complete.
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"corp-transient\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"stableAttribute\":\"uid\","
            + "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:transient\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("corp-transient");
    assertEquals(Boolean.TRUE, result.getValid(), String.valueOf(result.getMessages()));
    assertTrue(
        result.getMessages().stream().noneMatch(m -> m.contains("nameIdFormat")),
        String.valueOf(result.getMessages()));
  }

  @Test
  void testConfigFlagsStoredTransientWithEmailStableAttribute() throws Exception {
    // #9416/#9422: an email stable attribute is not usable, so it cannot satisfy the
    // transient gate — testConfig flags both the email selector and the transient format.
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy-transient-email\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"stableAttribute\":\"email\","
            + "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:transient\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("legacy-transient-email");
    assertEquals(Boolean.FALSE, result.getValid());
    assertTrue(
        result.getMessages().stream()
            .anyMatch(m -> m.contains("nameIdFormat") && m.contains("transient")),
        String.valueOf(result.getMessages()));
    assertTrue(
        result.getMessages().stream()
            .anyMatch(m -> m.contains("stableAttribute") && m.contains("email attribute")),
        String.valueOf(result.getMessages()));
  }

  @Test
  void secondaryPairsRoundTripEncryptedBlankKeepsAndClearRemoves() throws Exception {
    SsoIdpConfig create = samlBody();
    create.setSigningCertificate("MIICertSp");
    create.setSigningPrivateKey("signing-key-v1");
    create.setSecondarySigningCertificate("MIICertSp2");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9317) — fake fixture key
    // proving the stored file never contains plaintext staged-key material.
    create.setSecondarySigningPrivateKey("secondary-signing-key-v1");
    create.setEncryptionCertificate("MIICertEnc");
    create.setEncryptionPrivateKey("encryption-key-v1");
    create.setSecondaryEncryptionCertificate("MIICertEnc2");
    create.setSecondaryEncryptionPrivateKey("secondary-encryption-key-v1");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", create);
    assertEquals("MIICertSp2", stored.getSecondarySigningCertificate());
    assertEquals(Boolean.TRUE, stored.getSecondarySigningPrivateKeyConfigured());
    assertNull(stored.getSecondarySigningPrivateKey(), "read DTO must never carry the staged key");
    assertEquals("MIICertEnc2", stored.getSecondaryEncryptionCertificate());
    assertEquals(Boolean.TRUE, stored.getSecondaryEncryptionPrivateKeyConfigured());
    assertNull(stored.getSecondaryEncryptionPrivateKey());
    assertEquals(
        "secondary-signing-key-v1",
        adaptor.decryptSecrets("adfs").orElseThrow().secondarySigningPrivateKey());
    assertEquals(
        "secondary-encryption-key-v1",
        adaptor.decryptSecrets("adfs").orElseThrow().secondaryEncryptionPrivateKey());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("secondary-signing-key-v1"), "staged signing key leaked to disk");
    assertFalse(
        fileText.contains("secondary-encryption-key-v1"), "staged encryption key leaked to disk");

    // Blank staged keys on update keep the stored ciphertexts (certificates round-trip).
    SsoIdpConfig blankUpdate = samlBody();
    blankUpdate.setSigningCertificate("MIICertSp");
    blankUpdate.setSecondarySigningCertificate("MIICertSp2");
    blankUpdate.setEncryptionCertificate("MIICertEnc");
    blankUpdate.setSecondaryEncryptionCertificate("MIICertEnc2");
    adaptor.saveConfig("adfs", blankUpdate);
    assertEquals(
        "secondary-signing-key-v1",
        adaptor.decryptSecrets("adfs").orElseThrow().secondarySigningPrivateKey());
    assertEquals(
        "secondary-encryption-key-v1",
        adaptor.decryptSecrets("adfs").orElseThrow().secondaryEncryptionPrivateKey());

    // Explicit clears remove each staged pair and leave the primary pairs untouched.
    SsoIdpConfig clear = samlBody();
    clear.setSigningCertificate("MIICertSp");
    clear.setEncryptionCertificate("MIICertEnc");
    clear.setClearSecondarySigningKeypair(true);
    clear.setClearSecondaryEncryptionKeypair(true);
    SsoIdpConfig cleared = adaptor.saveConfig("adfs", clear);
    assertNull(cleared.getSecondarySigningCertificate());
    assertEquals(Boolean.FALSE, cleared.getSecondarySigningPrivateKeyConfigured());
    assertNull(cleared.getSecondaryEncryptionCertificate());
    assertEquals(Boolean.FALSE, cleared.getSecondaryEncryptionPrivateKeyConfigured());
    assertNull(adaptor.decryptSecrets("adfs").orElseThrow().secondarySigningPrivateKey());
    assertNull(adaptor.decryptSecrets("adfs").orElseThrow().secondaryEncryptionPrivateKey());
    assertEquals(
        "signing-key-v1", adaptor.decryptSecrets("adfs").orElseThrow().signingPrivateKey());
    assertTrue(adaptor.testConfig("adfs").getValid());
  }

  @Test
  void secondaryHalfPairsAndClearConflictsRejected() {
    SsoIdpConfig certOnly = samlBody();
    certOnly.setSecondarySigningCertificate("MIICertSp2");
    IllegalArgumentException signingEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", certOnly));
    assertTrue(
        signingEx.getMessage().contains("secondarySigningCertificate"), signingEx.getMessage());

    SsoIdpConfig keyOnly = samlBody();
    keyOnly.setSecondaryEncryptionPrivateKey("secondary-encryption-key-v1");
    IllegalArgumentException encryptionEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs2", keyOnly));
    assertTrue(
        encryptionEx.getMessage().contains("secondaryEncryptionCertificate"),
        encryptionEx.getMessage());

    SsoIdpConfig conflict = samlBody();
    conflict.setSecondarySigningCertificate("MIICertSp2");
    conflict.setSecondarySigningPrivateKey("secondary-signing-key-v1");
    conflict.setClearSecondarySigningKeypair(true);
    IllegalArgumentException clearEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs3", conflict));
    assertTrue(
        clearEx.getMessage().contains("clearSecondarySigningKeypair"), clearEx.getMessage());
    assertTrue(adaptor.listConfigs().isEmpty(), "rejected saves must not persist");
  }

  @Test
  void oidcSaveDropsSamlProtocolOptionsButKeepsSecondarySigningPair() {
    // #9659: the staged secondary signing pair is shared (SP JWKS rollover publication), so an
    // OIDC save keeps it — while SAML protocol options and the secondary encryption pair (which
    // has no OIDC use) are still dropped for OIDC.
    SsoIdpConfig oidc = oidcBody();
    oidc.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT);
    oidc.setForceAuthn(true);
    oidc.setAllowIdpInitiated(true);
    oidc.setAuthnContextClassRef("urn:example:context");
    oidc.setSecondarySigningCertificate("stale-cert");
    oidc.setSecondarySigningPrivateKey("stale-signing-key");
    oidc.setSecondaryEncryptionCertificate("stale-enc-cert");
    oidc.setSecondaryEncryptionPrivateKey("stale-enc-key");
    oidc.setClearSecondaryEncryptionKeypair(true);
    SsoIdpConfig stored = adaptor.saveConfig("okta", oidc);
    assertNull(stored.getNameIdFormat());
    assertEquals(Boolean.FALSE, stored.getForceAuthn());
    assertEquals(Boolean.FALSE, stored.getAllowIdpInitiated());
    assertFalse(stored.effectiveAllowIdpInitiated());
    assertNull(stored.getAuthnContextClassRef());
    assertEquals("stale-cert", stored.getSecondarySigningCertificate());
    assertEquals(Boolean.TRUE, stored.getSecondarySigningPrivateKeyConfigured());
    assertEquals(
        "stale-signing-key",
        adaptor.decryptSecrets("okta").orElseThrow().secondarySigningPrivateKey());
    assertNull(stored.getSecondaryEncryptionCertificate());
    assertEquals(Boolean.FALSE, stored.getSecondaryEncryptionPrivateKeyConfigured());
    assertNull(adaptor.decryptSecrets("okta").orElseThrow().secondaryEncryptionPrivateKey());
    assertTrue(adaptor.testConfig("okta").getValid());
  }

  @Test
  void legacyRegistryWithoutSamlProtocolOptionsReadsDefaults() throws Exception {
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICert\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfig legacy = adaptor.getConfig("legacy");
    assertNull(legacy.getNameIdFormat());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_UNSPECIFIED, legacy.effectiveNameIdFormat());
    assertEquals(Boolean.FALSE, legacy.getForceAuthn());
    assertEquals(Boolean.FALSE, legacy.getAllowIdpInitiated());
    assertFalse(legacy.effectiveAllowIdpInitiated());
    assertNull(legacy.effectiveAuthnContextClassRef());
    assertNull(legacy.getSecondarySigningCertificate());
    assertEquals(Boolean.FALSE, legacy.getSecondaryEncryptionPrivateKeyConfigured());
    assertTrue(legacy.effectiveSigningCertificates().isEmpty());
    assertTrue(legacy.effectiveEncryptionCertificates().isEmpty());
  }

  @Test
  void rotationReencryptsSecondarySecretsUnderNewKey() throws Exception {
    java.util.function.Function<String, String> decode =
        ct -> {
          int colon = ct.indexOf(':');
          return new String(
              Base64.getDecoder().decode(ct.substring(colon + 1)), StandardCharsets.UTF_8);
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV1 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC1:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV2 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC2:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };

    SsoIdpConfigAdaptor before =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV1);
    SsoIdpConfig create = samlBody();
    create.setSecondarySigningCertificate("MIICertSp2");
    create.setSecondarySigningPrivateKey("secondary-signing-key-v1");
    create.setSecondaryEncryptionCertificate("MIICertEnc2");
    create.setSecondaryEncryptionPrivateKey("secondary-encryption-key-v1");
    before.saveConfig("adfs", create);
    assertTrue(Files.readString(registryFile.get(), StandardCharsets.UTF_8).contains("ENC1:"));

    SsoIdpConfigAdaptor after =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV2);
    after.rotateSecrets();

    String rotated = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(rotated.contains("ENC1:"), "old-key staged ciphertext must not survive rotation");
    assertEquals(
        "secondary-signing-key-v1",
        after.decryptSecrets("adfs").orElseThrow().secondarySigningPrivateKey());
    assertEquals(
        "secondary-encryption-key-v1",
        after.decryptSecrets("adfs").orElseThrow().secondaryEncryptionPrivateKey());
  }

  @Test
  void oidcSaveDropsStaleEncryptionPair() {
    SsoIdpConfig oidc = oidcBody();
    oidc.setEncryptionCertificate("stale-cert");
    oidc.setEncryptionPrivateKey("stale-encryption-key");
    oidc.setClearEncryptionKeypair(true);
    SsoIdpConfig stored = adaptor.saveConfig("okta", oidc);
    assertNull(stored.getEncryptionCertificate());
    assertEquals(Boolean.FALSE, stored.getEncryptionPrivateKeyConfigured());
    assertNull(adaptor.decryptSecrets("okta").orElseThrow().encryptionPrivateKey());
    assertTrue(adaptor.testConfig("okta").getValid());
  }

  @Test
  void typeChangeOnExistingIdRejected() {
    adaptor.saveConfig("provider", oidcBody());
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("provider", samlBody()));
  }

  @Test
  void blankOrUnsafeIdAndIdMismatchRejected() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("  ", oidcBody()));
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("../evil", oidcBody()));

    SsoIdpConfig mismatched = oidcBody();
    mismatched.setId("other");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", mismatched));
  }

  @Test
  void duplicateAndIncompleteClaimMappingsRejected() {
    SsoIdpConfig dup = oidcBody();
    dup.setClaimRoleMappings(
        List.of(
            new ClaimRoleMapping("groups", "editors", "Editor"),
            new ClaimRoleMapping("groups", "editors", "Admin")));
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", dup));

    SsoIdpConfig incomplete = oidcBody();
    incomplete.setClaimRoleMappings(List.of(new ClaimRoleMapping("groups", null, " ")));
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", incomplete));
  }

  @Test
  void deleteRemovesOnlyNamedProviderAndUnknownIs404Untouched() {
    adaptor.saveConfig("alpha", oidcBody());
    adaptor.saveConfig("beta", oidcBody());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteConfig("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals(2, adaptor.listConfigs().size());

    adaptor.deleteConfig("alpha");
    assertNull(adaptor.getConfig("alpha"));
    assertEquals(1, adaptor.listConfigs().size());
  }

  @Test
  void testConfigReportsCompleteStoredConfig() {
    adaptor.saveConfig("okta", oidcBody());
    SsoIdpConfigTestResult ok = adaptor.testConfig("okta");
    assertEquals(Boolean.TRUE, ok.getValid());
    assertEquals("okta", ok.getId());
    assertTrue(ok.getMessages().stream().anyMatch(m -> m.contains("complete")));
  }

  @Test
  void liveTestProbesStoredOidcDiscoveryAndReportsLiveFlag() {
    java.util.concurrent.atomic.AtomicReference<String> requestedUrl =
        new java.util.concurrent.atomic.AtomicReference<>();
    SsoIdpConfigAdaptor liveAdaptor =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              requestedUrl.set(url);
              return new SsoLiveIdpProbe.FetchOutcome(
                  200,
                  "{\"issuer\":\"https://idp.example.com\"}"
                      .getBytes(StandardCharsets.UTF_8));
            });
    liveAdaptor.saveConfig("okta", oidcBody());

    SsoIdpConfigTestResult live = liveAdaptor.testConfig("okta", true);

    assertEquals(Boolean.TRUE, live.getValid());
    assertEquals(Boolean.TRUE, live.getLive());
    assertEquals(
        "https://idp.example.com/.well-known/openid-configuration", requestedUrl.get());
    assertTrue(live.getMessages().stream().anyMatch(m -> m.contains("Live check:")));
    // The plain local test must never fetch and never claim live mode.
    assertEquals(Boolean.FALSE, liveAdaptor.testConfig("okta").getLive());
  }

  @Test
  void liveTestRejectsRedirectingIdpAndShortCircuitsInvalidConfig() throws Exception {
    SsoIdpConfigAdaptor redirectAdaptor =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> new SsoLiveIdpProbe.FetchOutcome(302, new byte[0]));
    redirectAdaptor.saveConfig("adfs", samlBody());

    SsoIdpConfigTestResult live = redirectAdaptor.testConfig("adfs", true);
    assertEquals(Boolean.FALSE, live.getValid());
    assertEquals(Boolean.TRUE, live.getLive());
    assertTrue(live.getMessages().stream().anyMatch(m -> m.contains("redirect")));

    // Locally invalid stored config: live mode must not touch the network at all.
    java.util.concurrent.atomic.AtomicInteger fetches = new java.util.concurrent.atomic.AtomicInteger();
    SsoIdpConfigAdaptor countingAdaptor =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              fetches.incrementAndGet();
              return new SsoLiveIdpProbe.FetchOutcome(200, new byte[0]);
            });
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(), "{\"providers\":{\"broken\":{\"type\":\"OIDC\",\"enabled\":true}}}");

    SsoIdpConfigTestResult broken = countingAdaptor.testConfig("broken", true);
    assertEquals(Boolean.FALSE, broken.getValid());
    assertEquals(0, fetches.get());
  }

  @Test
  void seededInvalidRegistryIsFlaggedByTestWithoutThrowing() throws Exception {
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"broken\":{\"type\":\"OIDC\",\"enabled\":true}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("broken");
    assertEquals(Boolean.FALSE, result.getValid());
    assertTrue(result.getMessages().stream().anyMatch(m -> m.contains("issuer")));
    assertTrue(result.getMessages().stream().anyMatch(m -> m.contains("clientSecret")));
  }

  @Test
  void corruptRegistryReadsAsEmpty() throws Exception {
    Files.writeString(registryFile.get(), "not-json{{{", StandardCharsets.UTF_8);
    assertTrue(adaptor.listConfigs().isEmpty());
  }

  @Test
  void corruptRegistryRefusesMutationsWithoutOverwriting() throws Exception {
    // Codex round-4 P2 (#8978): a malformed existing registry must never be replaced
    // from an empty snapshot — that would destroy all providers and secrets.
    String corrupt = "not-json{{{";
    Files.writeString(registryFile.get(), corrupt, StandardCharsets.UTF_8);

    WebApplicationException saveEx =
        assertThrows(WebApplicationException.class, () -> adaptor.saveConfig("okta", oidcBody()));
    assertEquals(500, saveEx.getResponse().getStatus());

    WebApplicationException deleteEx =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteConfig("okta"));
    assertEquals(500, deleteEx.getResponse().getStatus());

    assertEquals(corrupt, Files.readString(registryFile.get(), StandardCharsets.UTF_8));
  }

  @Test
  void ipv6LoopbackHttpIssuerAccepted() {
    // Codex round-4 P2 (#8978): URI.getHost() retains IPv6 brackets ("[::1]").
    SsoIdpConfig body = oidcBody();
    body.setIssuer("http://[::1]:8180");
    assertEquals("http://[::1]:8180", adaptor.saveConfig("mock6", body).getIssuer());
  }

  @Test
  void oidcTokenEndpointAuthMethodDefaultsToAutoAndPersistsExplicitOverride() throws Exception {
    // #9056: an absent override reads back as auto; an explicit basic override is
    // normalized (trim/lowercase) and persisted to the registry file.
    assertEquals(
        SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO,
        adaptor.saveConfig("okta", oidcBody()).getTokenEndpointAuthMethod());

    SsoIdpConfig body = oidcBody();
    body.setTokenEndpointAuthMethod(" Client_Secret_Basic ");
    SsoIdpConfig saved = adaptor.saveConfig("okta", body);
    assertEquals(
        SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC, saved.getTokenEndpointAuthMethod());
    assertEquals(
        SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC,
        adaptor.getConfig("okta").getTokenEndpointAuthMethod());
    assertTrue(
        Files.readString(registryFile.get(), StandardCharsets.UTF_8)
            .contains("\"client_secret_basic\""));
  }

  @Test
  void invalidTokenEndpointAuthMethodRejectedOnSave() {
    SsoIdpConfig body = oidcBody();
    body.setTokenEndpointAuthMethod("bearer");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", body));
    assertNull(adaptor.getConfig("okta"), "rejected save must not persist a provider");
  }

  @Test
  void privateKeyJwtSavesWithSigningPairAndNoClientSecret() throws Exception {
    // RFC 7523 (#9361): the SP signing keypair replaces the shared secret entirely.
    var material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody();
    body.setClientSecret(null);
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    body.setSigningCertificate(material.certificatePem());
    body.setSigningPrivateKey(material.privateKeyPkcs8Pem());

    SsoIdpConfig saved = adaptor.saveConfig("okta", body);

    assertEquals(
        SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT, saved.getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, saved.getClientSecretConfigured());
    assertEquals(Boolean.TRUE, saved.getSigningPrivateKeyConfigured());
    assertEquals(material.certificatePem(), saved.getSigningCertificate());
    assertNull(saved.getSigningPrivateKey(), "read DTO must never carry the private key");

    // Encrypted at rest via the cipher seam; the plaintext key never reaches the registry.
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(
        fileText.contains(material.privateKeyPkcs8Base64()),
        "plaintext signing key leaked to disk");
    assertEquals(
        material.privateKeyPkcs8Pem(),
        adaptor.decryptSecrets("okta").orElseThrow().signingPrivateKey());

    // Blank-key update keeps the stored key (write-only standing rule).
    SsoIdpConfig edit = adaptor.getConfig("okta");
    edit.setDisplayName("Renamed");
    adaptor.saveConfig("okta", edit);
    assertEquals(
        material.privateKeyPkcs8Pem(),
        adaptor.decryptSecrets("okta").orElseThrow().signingPrivateKey());
    assertEquals(
        SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT,
        adaptor.getConfig("okta").getTokenEndpointAuthMethod());
  }

  @Test
  void privateKeyJwtRejectedWithoutCompleteSigningPairOnSave() throws Exception {
    // No pair at all.
    SsoIdpConfig noPair = oidcBody();
    noPair.setClientSecret(null);
    noPair.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", noPair));
    assertNull(adaptor.getConfig("okta"), "rejected save must not persist a provider");

    // Certificate without its key is a half-pair.
    var material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig halfPair = oidcBody();
    halfPair.setClientSecret(null);
    halfPair.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);
    halfPair.setSigningCertificate(material.certificatePem());
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("okta", halfPair));
    assertNull(adaptor.getConfig("okta"), "rejected save must not persist a provider");
  }

  @Test
  void samlSaveDropsOidcTokenEndpointAuthMethod() {
    SsoIdpConfig body = samlBody();
    body.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC);
    assertNull(adaptor.saveConfig("adfs", body).getTokenEndpointAuthMethod());
  }

  @Test
  void legacyRegistryWithoutTokenEndpointAuthMethodReadsAsAuto() throws Exception {
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy\":{\"type\":\"OIDC\",\"enabled\":true,"
            + "\"issuer\":\"https://idp.example.com\",\"clientId\":\"legacy-client\","
            + "\"encryptedClientSecret\":\"ENCFAKE:czNjcmV0\"}}}",
        StandardCharsets.UTF_8);

    assertEquals(
        SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO,
        adaptor.getConfig("legacy").getTokenEndpointAuthMethod());
  }

  @Test
  void concurrentSavesDoNotLoseUpdates() throws Exception {
    // Codex P2 (#8978): without transaction locking, concurrent saves read independent
    // snapshots and the last writer silently drops the others' providers.
    int threads = 4;
    int perThread = 15;
    java.util.concurrent.ExecutorService pool =
        java.util.concurrent.Executors.newFixedThreadPool(threads);
    java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
    java.util.List<java.util.concurrent.Future<?>> futures = new java.util.ArrayList<>();
    try {
      for (int t = 0; t < threads; t++) {
        final int threadIndex = t;
        futures.add(
            pool.submit(
                () -> {
                  start.await();
                  for (int i = 0; i < perThread; i++) {
                    adaptor.saveConfig("p" + threadIndex + "-" + i, oidcBody());
                  }
                  return null;
                }));
      }
      start.countDown();
      for (java.util.concurrent.Future<?> f : futures) {
        f.get();
      }
    } finally {
      pool.shutdownNow();
    }
    assertEquals(threads * perThread, adaptor.listConfigs().size());
  }

  @Test
  void nonAdminRejectedOnEveryMethod() {
    SsoIdpConfigAdaptor denied =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);

    assertEquals(
        403,
        assertThrows(WebApplicationException.class, denied::listConfigs)
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> denied.getConfig("okta"))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> denied.saveConfig("okta", oidcBody()))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> denied.deleteConfig("okta"))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> denied.testConfig("okta"))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> denied.refreshOidcDiscovery("okta"))
            .getResponse()
            .getStatus());
    assertTrue(adaptor.listConfigs().isEmpty(), "denied writes must not persist");
  }

  @Test
  void rotationReencryptsSecretsUnderNewKey() throws Exception {
    // Two-generation fake cipher (Codex round-5 P2, #8978): V1 encrypts with ENC1:,
    // V2 encrypts with ENC2: but still decrypts ENC1: (PSEncryptor old-key fallback).
    java.util.function.Function<String, String> decode =
        ct -> {
          int colon = ct.indexOf(':');
          return new String(
              Base64.getDecoder().decode(ct.substring(colon + 1)), StandardCharsets.UTF_8);
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV1 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC1:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV2 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC2:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };

    SsoIdpConfigAdaptor before =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV1);
    before.saveConfig("okta", oidcBody());
    assertTrue(
        Files.readString(registryFile.get(), StandardCharsets.UTF_8).contains("ENC1:"));

    SsoIdpConfigAdaptor after =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV2);
    after.rotateSecrets();

    String rotated = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(rotated.contains("ENC2:"), "secrets must be re-encrypted under the new key");
    assertFalse(rotated.contains("ENC1:"), "old-key ciphertext must not survive rotation");
    assertEquals(
        "plain-secret-value", after.decryptSecrets("okta").orElseThrow().clientSecret());
  }

  @Test
  void rotationListenerReencryptsAsynchronously() throws Exception {
    // Codex round-6 P1 (#8978): the listener runs on the PSEncryptor rotation thread,
    // which holds the PSEncryptor class monitor. It must return promptly (async
    // hand-off) instead of blocking on registryLock (lock-order inversion/deadlock),
    // while still re-encrypting shortly after.
    java.util.function.Function<String, String> decode =
        ct -> {
          int colon = ct.indexOf(':');
          return new String(
              Base64.getDecoder().decode(ct.substring(colon + 1)), StandardCharsets.UTF_8);
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV1 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC1:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV2 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC2:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };

    new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV1).saveConfig("okta", oidcBody());
    SsoIdpConfigAdaptor after =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV2);

    long started = System.nanoTime();
    after.onSecureKeyRotation(null);
    long elapsedMs = (System.nanoTime() - started) / 1_000_000;
    assertTrue(elapsedMs < 2000, "rotation listener must not block, took " + elapsedMs + "ms");

    long deadline = System.currentTimeMillis() + 10_000;
    String text = "";
    while (System.currentTimeMillis() < deadline) {
      text = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
      if (text.contains("ENC2:")) {
        break;
      }
      Thread.sleep(50);
    }
    assertTrue(text.contains("ENC2:"), "async rotation must re-encrypt stored secrets");
    assertFalse(text.contains("ENC1:"));
  }

  @Test
  void startupReconciliationMigratesOldKeySecrets() throws Exception {
    // Codex round-7 P2 (#8978): a rotation flag consumed during PSEncryptor.loadKey at
    // startup notifies before this listener registers. The post-registration reconcile
    // must migrate V1 ciphertexts under V2 before the old key is discarded.
    java.util.function.Function<String, String> decode =
        ct -> {
          int colon = ct.indexOf(':');
          return new String(
              Base64.getDecoder().decode(ct.substring(colon + 1)), StandardCharsets.UTF_8);
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV1 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC1:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };
    SsoIdpConfigAdaptor.SecretCipher cipherV2 =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            return "ENC2:"
                + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
          }

          @Override
          public String decrypt(String ciphertext) {
            return ciphertext == null ? null : decode.apply(ciphertext);
          }
        };

    new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV1).saveConfig("okta", oidcBody());
    SsoIdpConfigAdaptor restarted =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, cipherV2);
    restarted.reconcileAfterRegistration();

    String text = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(text.contains("ENC2:"));
    assertFalse(text.contains("ENC1:"));
    assertEquals(
        "plain-secret-value", restarted.decryptSecrets("okta").orElseThrow().clientSecret());
  }

  @Test
  void encryptionFailureFailsClosedWithoutPersistingPlaintext() throws Exception {
    SsoIdpConfigAdaptor.SecretCipher broken =
        new SsoIdpConfigAdaptor.SecretCipher() {
          @Override
          public String encrypt(String plaintext) {
            throw new IllegalStateException("no key");
          }

          @Override
          public String decrypt(String ciphertext) {
            return null;
          }
        };
    SsoIdpConfigAdaptor failing =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, broken);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> failing.saveConfig("okta", oidcBody()));
    assertEquals(500, ex.getResponse().getStatus());
    assertTrue(adaptor.listConfigs().isEmpty());
    if (Files.isRegularFile(registryFile.get())) {
      assertFalse(
          Files.readString(registryFile.get(), StandardCharsets.UTF_8)
              .contains("plain-secret-value"));
    }
  }

  @Test
  void loginSeamsReadWithoutAdminRoleAndRedactSecrets() {
    SsoIdpConfig enabledOidc = oidcBody();
    enabledOidc.setEnabled(true);
    adaptor.saveConfig("okta", enabledOidc);
    SsoIdpConfig disabled = oidcBody();
    disabled.setEnabled(false);
    adaptor.saveConfig("disabled-idp", disabled);
    adaptor.saveConfig("saml-idp", samlBody());

    SsoIdpConfigAdaptor nonAdmin =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);

    SsoIdpConfig found = nonAdmin.findConfigForLogin("okta").orElseThrow();
    assertEquals("https://idp.example.com", found.getIssuer());
    assertNull(found.getClientSecret(), "login seam must never expose the client secret");
    assertEquals(Boolean.TRUE, found.getClientSecretConfigured());
    assertEquals(Boolean.TRUE, found.getEnabled());

    List<SsoIdpConfig> enabled = nonAdmin.listEnabledOidcProvidersForLogin();
    assertEquals(1, enabled.size());
    assertEquals("okta", enabled.get(0).getId());
    assertNull(enabled.get(0).getClientSecret());

    assertTrue(nonAdmin.findConfigForLogin("missing").isEmpty());
    assertThrows(IllegalArgumentException.class, () -> nonAdmin.findConfigForLogin("../escape"));

    // Admin-facing methods stay Admin-only (403).
    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, nonAdmin::listConfigs);
    assertEquals(403, forbidden.getResponse().getStatus());
  }

  private static List<String> idsOf(List<SsoIdpConfig> configs) {
    return configs.stream().map(SsoIdpConfig::getId).toList();
  }

  /**
   * Display ordering (#9567): configured {@code displayOrder} ascending first (ties by provider
   * id, case-insensitive), unordered providers after every ordered one — identically in the
   * Admin list and both login listings.
   */
  @Test
  void displayOrderSortsAdminAndLoginListsNullsLastTieBreakById() {
    SsoIdpConfig zeta = oidcBody();
    zeta.setEnabled(true);
    zeta.setDisplayOrder(2);
    adaptor.saveConfig("zeta", zeta);

    SsoIdpConfig beta = oidcBody();
    beta.setEnabled(true);
    beta.setDisplayOrder(1);
    adaptor.saveConfig("beta", beta);

    SsoIdpConfig alpha = oidcBody();
    alpha.setEnabled(true);
    alpha.setDisplayOrder(1);
    adaptor.saveConfig("alpha", alpha);

    // Unordered + enabled: after every ordered provider, ahead of "mid" by id tie-break.
    SsoIdpConfig aaaUnordered = oidcBody();
    aaaUnordered.setEnabled(true);
    adaptor.saveConfig("aaa-unordered", aaaUnordered);

    SsoIdpConfig mid = oidcBody();
    mid.setEnabled(true);
    adaptor.saveConfig("mid", mid);

    // SAML is offered by the both-protocol login listing but not the OIDC-only one.
    SsoIdpConfig samlFirst = samlBody();
    samlFirst.setEnabled(true);
    samlFirst.setDisplayOrder(0);
    adaptor.saveConfig("saml-first", samlFirst);

    // Disabled providers never reach the login listings, whatever their order.
    SsoIdpConfig disabledFirst = oidcBody();
    disabledFirst.setDisplayOrder(-5);
    adaptor.saveConfig("disabled-first", disabledFirst);

    assertEquals(
        List.of("disabled-first", "saml-first", "alpha", "beta", "zeta", "aaa-unordered", "mid"),
        idsOf(adaptor.listConfigs()),
        "Admin list: displayOrder ascending, nulls last, id tie-break");
    assertEquals(
        List.of("saml-first", "alpha", "beta", "zeta", "aaa-unordered", "mid"),
        idsOf(adaptor.listEnabledProvidersForLogin()),
        "login list (both protocols) follows the same order");
    assertEquals(
        List.of("alpha", "beta", "zeta", "aaa-unordered", "mid"),
        idsOf(adaptor.listEnabledOidcProvidersForLogin()),
        "OIDC-only login list follows the same order without the SAML provider");

    // The wire DTO carries the configured value (and null when unset).
    assertEquals(Integer.valueOf(1), adaptor.getConfig("alpha").getDisplayOrder());
    assertNull(adaptor.getConfig("mid").getDisplayOrder());
  }

  /** Display order (#9567) persists at rest for both protocols and reloads unchanged. */
  @Test
  void displayOrderPersistsRoundTripForBothProtocols() throws Exception {
    SsoIdpConfig oidc = oidcBody();
    oidc.setDisplayOrder(7);
    adaptor.saveConfig("okta", oidc);

    SsoIdpConfig saml = samlBody();
    saml.setDisplayOrder(-3);
    adaptor.saveConfig("adfs", saml);

    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(fileText.contains("\"displayOrder\":7"), fileText);
    assertTrue(fileText.contains("\"displayOrder\":-3"), fileText);

    SsoIdpConfigAdaptor reloaded =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    assertEquals(Integer.valueOf(7), reloaded.getConfig("okta").getDisplayOrder());
    assertEquals(Integer.valueOf(-3), reloaded.getConfig("adfs").getDisplayOrder());
  }

  /**
   * Display order (#9567) full-replace save semantics (mirrors {@code maxAge}): omitting the
   * field on save clears the stored order, and an explicit new value replaces it.
   */
  @Test
  void displayOrderOmittedOnSaveClearsAndExplicitValueReplaces() {
    SsoIdpConfig create = oidcBody();
    create.setDisplayOrder(5);
    adaptor.saveConfig("okta", create);
    assertEquals(Integer.valueOf(5), adaptor.getConfig("okta").getDisplayOrder());

    SsoIdpConfig omitted = oidcBody();
    omitted.setDisplayOrder(null);
    assertNull(adaptor.saveConfig("okta", omitted).getDisplayOrder());
    assertNull(adaptor.getConfig("okta").getDisplayOrder());

    SsoIdpConfig replaced = oidcBody();
    replaced.setDisplayOrder(9);
    assertEquals(Integer.valueOf(9), adaptor.saveConfig("okta", replaced).getDisplayOrder());
  }

  /**
   * Backward compatibility (#9567): a pre-existing registry document without any
   * {@code displayOrder} field reads as unordered (null) and keeps id-sorted order.
   */
  @Test
  void legacyRegistryWithoutDisplayOrderReadsUnorderedById() throws Exception {
    String legacy =
        "{\"providers\":{"
            + "\"zeta\":{\"displayName\":\"Zeta\",\"type\":\"OIDC\",\"enabled\":true,"
            + "\"policy\":\"HYBRID\",\"breakGlassLocalAdminEnabled\":true,"
            + "\"jitProvisioningEnabled\":false,\"roleSyncMode\":\"ADDITIVE\","
            + "\"issuer\":\"https://idp.example.com\",\"clientId\":\"cms\"},"
            + "\"alpha\":{\"displayName\":\"Alpha\",\"type\":\"OIDC\",\"enabled\":true,"
            + "\"policy\":\"HYBRID\",\"breakGlassLocalAdminEnabled\":true,"
            + "\"jitProvisioningEnabled\":false,\"roleSyncMode\":\"ADDITIVE\","
            + "\"issuer\":\"https://idp.example.com\",\"clientId\":\"cms\"}}}";
    Files.writeString(registryFile.get(), legacy, StandardCharsets.UTF_8);

    List<SsoIdpConfig> listed = adaptor.listConfigs();
    assertEquals(List.of("alpha", "zeta"), idsOf(listed));
    assertNull(listed.get(0).getDisplayOrder());
    assertNull(listed.get(1).getDisplayOrder());
  }

  // ------------------------------------------------- OIDC JWKS diagnostics (#9192)

  private static String jwksJson(RSAKey... keys) {
    JWKSet set =
        new JWKSet(
            java.util.Arrays.stream(keys).map(k -> (JWK) k.toPublicJWK()).toList());
    return set.toString();
  }

  @Test
  void jwksDiagnosticsRequiresAdminRejectsSamlAndUnknown() {
    SsoIdpConfig enabled = oidcBody();
    enabled.setEnabled(true);
    adaptor.saveConfig("okta", enabled);
    adaptor.saveConfig("adfs", samlBody());
    SsoIdpConfigAdaptor nonAdmin =
        new SsoIdpConfigAdaptor(registryFile::get, () -> false, FAKE_CIPHER);

    WebApplicationException readForbidden =
        assertThrows(
            WebApplicationException.class, () -> nonAdmin.getJwksDiagnostics("okta"));
    assertEquals(403, readForbidden.getResponse().getStatus());
    WebApplicationException refreshForbidden =
        assertThrows(WebApplicationException.class, () -> nonAdmin.refreshJwks("okta"));
    assertEquals(403, refreshForbidden.getResponse().getStatus());

    assertNull(adaptor.getJwksDiagnostics("missing"));
    assertNull(adaptor.refreshJwks("missing"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.getJwksDiagnostics("adfs"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.refreshJwks("adfs"));
  }

  @Test
  void jwksDiagnosticsReadsCacheAndRefreshCachesRotatedKey() throws Exception {
    RSAKey key1 = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    AtomicReference<RSAKey> published = new AtomicReference<>(key1);
    AtomicReference<String> requestedUrl = new AtomicReference<>();
    SsoIdpConfigAdaptor jwksAdaptor =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    jwksAdaptor.setJwksCache(
        new SsoOidcJwksCache(
            url -> {
              requestedUrl.set(url);
              return jwksJson(published.get());
            }));
    SsoIdpConfig body = oidcBody();
    body.setEnabled(true);
    body.setJwksUri("https://idp.example.com/jwks");
    jwksAdaptor.saveConfig("okta", body);

    SsoJwksDiagnostics before = jwksAdaptor.getJwksDiagnostics("okta");
    assertEquals(Boolean.FALSE, before.getCached());
    assertTrue(before.getKeyIds().isEmpty());
    assertNull(requestedUrl.get(), "diagnostics read must not contact the IdP");

    SsoJwksDiagnostics refreshed = jwksAdaptor.refreshJwks("okta");
    assertEquals(Boolean.TRUE, refreshed.getCached());
    assertEquals(List.of("kid-1"), refreshed.getKeyIds());
    assertEquals(1, refreshed.getKeyCount());
    assertNotNull(refreshed.getLastFetchAt());
    assertNotNull(refreshed.getNextRefreshAt());
    assertEquals(Boolean.TRUE, refreshed.getValid());
    assertEquals("https://idp.example.com/jwks", requestedUrl.get());
    assertFalse(
        refreshed.getMessages().stream().anyMatch(m -> m.contains("plain-secret-value")),
        "diagnostics must never include secret material");

    RSAKey key2 = new RSAKeyGenerator(2048).keyID("kid-2").generate();
    published.set(key2);
    SsoJwksDiagnostics rotated = jwksAdaptor.refreshJwks("okta");
    assertEquals(List.of("kid-2"), rotated.getKeyIds());
    assertNotNull(rotated.getLastRotationAt());
  }

  @Test
  void jwksRefreshFailureReportsSafeErrorAndUnsafeUriIsNotFetched() throws Exception {
    AtomicInteger fetches = new AtomicInteger();
    SsoIdpConfigAdaptor failing =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    failing.setJwksCache(
        new SsoOidcJwksCache(
            url -> {
              fetches.incrementAndGet();
              throw new IOException("HTTP 500");
            }));
    SsoIdpConfig body = oidcBody();
    body.setEnabled(true);
    body.setJwksUri("https://idp.example.com/jwks");
    failing.saveConfig("okta", body);

    SsoJwksDiagnostics failed = failing.refreshJwks("okta");
    assertEquals(Boolean.FALSE, failed.getValid());
    assertEquals("JWKS endpoint returned HTTP 500", failed.getLastError());
    assertTrue(failed.getMessages().stream().anyMatch(m -> m.contains("JWKS refresh failed")));
    assertTrue(
        failed.getMessages().stream().noneMatch(m -> m.contains("plain-secret-value")),
        "failure messages must never echo secrets");
    assertEquals(1, fetches.get());

    // Cross-origin JWKS URI: resolution rejects it and the fetcher is never called.
    SsoIdpConfig cross = oidcBody();
    cross.setEnabled(true);
    cross.setJwksUri("https://evil.example.com/jwks");
    failing.saveConfig("cross", cross);
    SsoJwksDiagnostics crossDiag = failing.refreshJwks("cross");
    assertEquals(Boolean.FALSE, crossDiag.getCached());
    assertNull(crossDiag.getJwksUri());
    assertEquals(1, fetches.get(), "unsafe JWKS URI must not be fetched");
  }

  @Test
  void jwksRefreshUsesDiscoveryJwksUriWhenNoOverrideConfigured() throws Exception {
    RSAKey key = new RSAKeyGenerator(2048).keyID("kid-1").generate();
    AtomicReference<String> discoveryUrl = new AtomicReference<>();
    AtomicInteger discoveryCalls = new AtomicInteger();
    AtomicReference<String> jwksUrl = new AtomicReference<>();
    SsoIdpConfigAdaptor discoveryAdaptor =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              discoveryUrl.set(url);
              discoveryCalls.incrementAndGet();
              return new SsoLiveIdpProbe.FetchOutcome(
                  200,
                  "{\"issuer\":\"https://idp.example.com\",\"jwks_uri\":\"https://idp.example.com/keys\"}"
                      .getBytes(StandardCharsets.UTF_8));
            });
    discoveryAdaptor.setJwksCache(
        new SsoOidcJwksCache(
            url -> {
              jwksUrl.set(url);
              return jwksJson(key);
            }));
    SsoIdpConfig body = oidcBody();
    body.setEnabled(true);
    discoveryAdaptor.saveConfig("okta", body);

    // Diagnostics read is cache-only: never runs discovery over the network (#9192 Codex P2).
    SsoJwksDiagnostics before = discoveryAdaptor.getJwksDiagnostics("okta");
    assertEquals(Boolean.FALSE, before.getCached());
    assertEquals(0, discoveryCalls.get(), "diagnostics read must not perform discovery");

    SsoJwksDiagnostics diagnostics = discoveryAdaptor.refreshJwks("okta");
    assertEquals("https://idp.example.com/.well-known/openid-configuration", discoveryUrl.get());
    assertEquals("https://idp.example.com/keys", jwksUrl.get());
    assertEquals(List.of("kid-1"), diagnostics.getKeyIds());
    assertEquals(Boolean.TRUE, diagnostics.getValid());
    assertEquals(1, discoveryCalls.get());

    // After resolution, diagnostics reuses the remembered URI without rediscovering.
    SsoJwksDiagnostics after = discoveryAdaptor.getJwksDiagnostics("okta");
    assertEquals(1, discoveryCalls.get(), "diagnostics must reuse the remembered JWKS URI");
    assertEquals(List.of("kid-1"), after.getKeyIds());
    assertEquals(Boolean.TRUE, after.getCached());
  }

  private static String metadataXml(String... certBase64) {
    StringBuilder keys = new StringBuilder();
    for (String cert : certBase64) {
      keys.append("<md:KeyDescriptor use=\"signing\"><ds:KeyInfo")
          .append(" xmlns:ds=\"http://www.w3.org/2000/09/xmldsig#\"><ds:X509Data>")
          .append("<ds:X509Certificate>").append(cert).append("</ds:X509Certificate>")
          .append("</ds:X509Data></ds:KeyInfo></md:KeyDescriptor>");
    }
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
        + "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\""
        + " entityID=\"https://idp.example.com/saml2\">"
        + "<md:IdPSSODescriptor protocolSupportEnumeration=\"urn:oasis:names:tc:SAML:2.0:protocol\">"
        + keys
        + "<md:SingleLogoutService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST\""
        + " Location=\"https://idp.example.com/saml2/slo\"/>"
        + "<md:SingleSignOnService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST\""
        + " Location=\"https://idp.example.com/saml2/sso\"/>"
        + "</md:IdPSSODescriptor></md:EntityDescriptor>";
  }

  @Test
  void additionalCertificatesRoundTripAndLegacyRegistryStillParses() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setIdpCertificates(
        List.of(new SsoIdpCertificate("MIICertStaged", null), new SsoIdpCertificate("MIICertStaged", null)));
    SsoIdpConfig stored = adaptor.saveConfig("adfs", body);

    assertEquals(1, stored.getIdpCertificates().size(), "duplicates must be deduplicated");
    assertEquals("MIICertStaged", stored.getIdpCertificates().get(0).getCertificate());
    assertEquals(List.of("MIICertIdp", "MIICertStaged"), stored.effectiveIdpCertificates());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(fileText.contains("\"idpCertificates\""), fileText);

    // Legacy registry entries written before #9193 carry no idpCertificates array.
    String legacy =
        "{\"providers\":{\"adfs\":{\"displayName\":\"adfs\",\"type\":\"SAML\","
            + "\"enabled\":true,\"policy\":\"HYBRID\",\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\",\"idpCertificate\":\"MIICertIdp\"}}}";
    var parsed = SsoIdpConfigAdaptor.parseRegistryText(legacy);
    assertEquals(List.of("MIICertIdp"), parsed.get("adfs").effectiveIdpCertificates());
  }

  @Test
  void metadataImportPopulatesEntityUrlsAndCertificates() throws Exception {
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    var staged = SsoSamlTestSupport.newKeyMaterial();

    SsoIdpConfig updated =
        adaptor.importSamlMetadata(
            "adfs", metadataXml(key.certificateBase64(), staged.certificateBase64()));

    assertEquals("https://idp.example.com/saml2", updated.getEntityId());
    assertEquals("https://idp.example.com/saml2/sso", updated.getSsoServiceUrl());
    assertEquals("post", updated.getSsoServiceBinding());
    assertEquals("https://idp.example.com/saml2/slo", updated.getSloServiceUrl());
    assertEquals("post", updated.getSloServiceBinding());
    assertEquals(key.certificateBase64(), updated.getIdpCertificate());
    assertEquals(1, updated.getIdpCertificates().size());
    assertEquals(staged.certificateBase64(), updated.getIdpCertificates().get(0).getCertificate());
    assertTrue(updated.getIdpCertificates().get(0).getNotAfter() != null);
    assertEquals(updated.getEntityId(), adaptor.getConfig("adfs").getEntityId());
  }

  @Test
  void metadataImportRecordsBindingOfSelectedEndpointWhenLocationsDiffer() throws Exception {
    // #9219 follow-up: POST and Redirect Locations differ per service. SSO selection prefers
    // POST, SLO selection prefers Redirect, and the binding of the stored Location is recorded
    // so sign-in/out uses that endpoint with its own binding instead of discarding it.
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\""
            + " entityID=\"https://idp.example.com/saml2\">"
            + "<md:IdPSSODescriptor protocolSupportEnumeration=\"urn:oasis:names:tc:SAML:2.0:protocol\">"
            + "<md:KeyDescriptor use=\"signing\"><ds:KeyInfo"
            + " xmlns:ds=\"http://www.w3.org/2000/09/xmldsig#\"><ds:X509Data>"
            + "<ds:X509Certificate>" + key.certificateBase64() + "</ds:X509Certificate>"
            + "</ds:X509Data></ds:KeyInfo></md:KeyDescriptor>"
            + "<md:SingleLogoutService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST\""
            + " Location=\"https://idp.example.com/saml2/slo-post\"/>"
            + "<md:SingleLogoutService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect\""
            + " Location=\"https://idp.example.com/saml2/slo-redirect\"/>"
            + "<md:SingleSignOnService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect\""
            + " Location=\"https://idp.example.com/saml2/sso-redirect\"/>"
            + "<md:SingleSignOnService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST\""
            + " Location=\"https://idp.example.com/saml2/sso-post\"/>"
            + "</md:IdPSSODescriptor></md:EntityDescriptor>";

    SsoIdpConfig updated = adaptor.importSamlMetadata("adfs", xml);

    assertEquals("https://idp.example.com/saml2/sso-post", updated.getSsoServiceUrl());
    assertEquals("post", updated.getSsoServiceBinding());
    assertEquals("https://idp.example.com/saml2/slo-redirect", updated.getSloServiceUrl());
    assertEquals("redirect", updated.getSloServiceBinding());
    // Bindings survive the registry round-trip (written JSON, read back).
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals("post", stored.getSsoServiceBinding());
    assertEquals("redirect", stored.getSloServiceBinding());
  }

  private static String metadataXmlWithServices(
      String certBase64, String sloElements, String ssoElements) {
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
        + "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\""
        + " entityID=\"https://idp.example.com/saml2\">"
        + "<md:IdPSSODescriptor protocolSupportEnumeration=\"urn:oasis:names:tc:SAML:2.0:protocol\">"
        + "<md:KeyDescriptor use=\"signing\"><ds:KeyInfo"
        + " xmlns:ds=\"http://www.w3.org/2000/09/xmldsig#\"><ds:X509Data>"
        + "<ds:X509Certificate>" + certBase64 + "</ds:X509Certificate>"
        + "</ds:X509Data></ds:KeyInfo></md:KeyDescriptor>"
        + sloElements
        + ssoElements
        + "</md:IdPSSODescriptor></md:EntityDescriptor>";
  }

  private static String serviceElement(String localName, String binding, String location) {
    return "<md:" + localName + " Binding=\"" + binding + "\" Location=\"" + location + "\"/>";
  }

  @Test
  void metadataImportRejectsSoapOnlySsoEndpoint() throws Exception {
    // #9219 round 2: the SP can only send HTTP-POST/HTTP-Redirect. A SOAP-only SSO endpoint
    // must be rejected at import instead of stored with a null binding and then used as
    // HTTP-Redirect; the previously stored provider stays untouched.
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String soapSso =
        serviceElement(
            "SingleSignOnService",
            "urn:oasis:names:tc:SAML:2.0:bindings:SOAP",
            "https://idp.example.com/saml2/sso-soap");

    IllegalArgumentException rejected =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importSamlMetadata(
                    "adfs", metadataXmlWithServices(key.certificateBase64(), "", soapSso)));
    assertTrue(rejected.getMessage().contains("SingleSignOnService"), rejected.getMessage());
    assertTrue(rejected.getMessage().contains("HTTP-POST"), rejected.getMessage());

    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals("https://idp.example.com/saml", stored.getEntityId());
    assertEquals("https://idp.example.com/saml/sso", stored.getSsoServiceUrl());
    assertNull(stored.getSsoServiceBinding());
  }

  @Test
  void metadataImportOmitsSoapOnlySloEndpoint() throws Exception {
    // #9219 round 2: SLO is optional. A SOAP-only SLO endpoint is omitted (local-only logout)
    // rather than stored with a null binding that login/logout would treat as HTTP-Redirect.
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String soapSlo =
        serviceElement(
            "SingleLogoutService",
            "urn:oasis:names:tc:SAML:2.0:bindings:SOAP",
            "https://idp.example.com/saml2/slo-soap");
    String postSso =
        serviceElement(
            "SingleSignOnService",
            "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
            "https://idp.example.com/saml2/sso-post");

    SsoIdpConfig updated =
        adaptor.importSamlMetadata(
            "adfs", metadataXmlWithServices(key.certificateBase64(), soapSlo, postSso));

    assertEquals("https://idp.example.com/saml2/sso-post", updated.getSsoServiceUrl());
    assertEquals("post", updated.getSsoServiceBinding());
    assertNull(updated.getSloServiceUrl());
    assertNull(updated.getSloServiceBinding());
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertNull(stored.getSloServiceUrl());
    assertNull(stored.getSloServiceBinding());
  }

  @Test
  void metadataImportSkipsUnsupportedBindingsAndKeepsSupportedPreference() throws Exception {
    // #9219 round 2: unsupported bindings listed first are skipped; POST/Redirect preference
    // for the supported endpoints is unchanged (SSO POST, SLO Redirect).
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String sloElements =
        serviceElement(
            "SingleLogoutService",
            "urn:oasis:names:tc:SAML:2.0:bindings:SOAP",
            "https://idp.example.com/saml2/slo-soap")
            + serviceElement(
                "SingleLogoutService",
                "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
                "https://idp.example.com/saml2/slo-post")
            + serviceElement(
                "SingleLogoutService",
                "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect",
                "https://idp.example.com/saml2/slo-redirect");
    String ssoElements =
        serviceElement(
            "SingleSignOnService",
            "urn:oasis:names:tc:SAML:2.0:bindings:SOAP",
            "https://idp.example.com/saml2/sso-soap")
            + serviceElement(
                "SingleSignOnService",
                "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect",
                "https://idp.example.com/saml2/sso-redirect")
            + serviceElement(
                "SingleSignOnService",
                "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
                "https://idp.example.com/saml2/sso-post");

    SsoIdpConfig updated =
        adaptor.importSamlMetadata(
            "adfs", metadataXmlWithServices(key.certificateBase64(), sloElements, ssoElements));

    assertEquals("https://idp.example.com/saml2/sso-post", updated.getSsoServiceUrl());
    assertEquals("post", updated.getSsoServiceBinding());
    assertEquals("https://idp.example.com/saml2/slo-redirect", updated.getSloServiceUrl());
    assertEquals("redirect", updated.getSloServiceBinding());
  }

  @Test
  void samlBindingFieldsNormalizeOnSaveAndRejectUnknownBindings() {
    SsoIdpConfig body = samlBody();
    body.setSloServiceUrl("https://idp.example.com/saml/slo");
    body.setSsoServiceBinding("urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST");
    body.setSloServiceBinding("REDIRECT");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", body);
    assertEquals("post", stored.getSsoServiceBinding());
    assertEquals("redirect", stored.getSloServiceBinding());

    SsoIdpConfig invalid = samlBody();
    invalid.setSsoServiceBinding("soap");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", invalid));
  }

  @Test
  void samlBindingWithoutUrlIsTreatedAsAbsentOnSave() {
    // #9219 round 3: clearing the optional SLO URL (stale binding still supplied) must be
    // accepted and drop the binding, so the endpoint can be removed through the UI/API.
    SsoIdpConfig body = samlBody();
    body.setSsoServiceBinding("post");
    body.setSloServiceBinding("post");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", body);
    assertEquals("post", stored.getSsoServiceBinding());
    assertNull(stored.getSloServiceUrl());
    assertNull(stored.getSloServiceBinding());
    assertEquals(Boolean.TRUE, adaptor.testConfig("adfs").getValid());

    // An unsupported binding value is still rejected, with or without its URL.
    SsoIdpConfig invalidWithoutUrl = samlBody();
    invalidWithoutUrl.setSloServiceBinding("soap");
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", invalidWithoutUrl));
    SsoIdpConfig invalidWithUrl = samlBody();
    invalidWithUrl.setSloServiceUrl("https://idp.example.com/saml/slo");
    invalidWithUrl.setSloServiceBinding("soap");
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", invalidWithUrl));

    // A blank (required) SSO URL is still rejected for the missing URL itself.
    SsoIdpConfig noSsoUrl = samlBody();
    noSsoUrl.setSsoServiceUrl(null);
    noSsoUrl.setSsoServiceBinding("post");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", noSsoUrl));
    assertTrue(ex.getMessage().contains("ssoServiceUrl"), ex.getMessage());
  }

  @Test
  void metadataImportRejectsXxeInvalidDocumentsAndWrongProviderType() throws Exception {
    adaptor.saveConfig("adfs", samlBody());
    adaptor.saveConfig("okta", oidcBody());
    var key = SsoSamlTestSupport.newKeyMaterial();

    String xxe =
        "<?xml version=\"1.0\"?><!DOCTYPE md:EntityDescriptor [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>"
            + metadataXml(key.certificateBase64());
    IllegalArgumentException xxeEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importSamlMetadata("adfs", xxe));
    assertTrue(xxeEx.getMessage().contains("XXE"), xxeEx.getMessage());

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importSamlMetadata("adfs", metadataXml("not-a-certificate")));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importSamlMetadata("okta", metadataXml(key.certificateBase64())));
    WebApplicationException missing =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.importSamlMetadata("missing", metadataXml(key.certificateBase64())));
    assertEquals(404, missing.getResponse().getStatus());
  }

  @Test
  void metadataRefreshFetchesAppliesAndRejectsUnsafeTargets() throws Exception {
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String xml = metadataXml(key.certificateBase64());
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) ->
                new SsoLiveIdpProbe.FetchOutcome(
                    200, xml.getBytes(StandardCharsets.UTF_8)));

    SsoIdpConfig updated = fetching.refreshSamlMetadata("adfs", "https://idp.example.com/metadata.xml");
    assertEquals("https://idp.example.com/saml2", updated.getEntityId());
    assertEquals(key.certificateBase64(), updated.getIdpCertificate());

    assertThrows(
        IllegalArgumentException.class,
        () -> fetching.refreshSamlMetadata("adfs", "http://idp.example.com/metadata.xml"));
    assertThrows(
        IllegalArgumentException.class,
        () -> fetching.refreshSamlMetadata("adfs", "https://user:pw@idp.example.com/metadata.xml"));

    SsoIdpConfigAdaptor redirecting =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> new SsoLiveIdpProbe.FetchOutcome(302, new byte[0]));
    WebApplicationException redirect =
        assertThrows(
            WebApplicationException.class,
            () -> redirecting.refreshSamlMetadata("adfs", "https://idp.example.com/metadata.xml"));
    assertEquals(502, redirect.getResponse().getStatus());
  }

  // ------------------------------------- persisted SAML metadata schedule (#9364)

  private SsoIdpConfigAdaptor fetchingAdaptor(String xml, AtomicInteger fetches) {
    return new SsoIdpConfigAdaptor(
        registryFile::get,
        () -> true,
        FAKE_CIPHER,
        (url, accept) -> {
          if (fetches != null) {
            fetches.incrementAndGet();
          }
          return new SsoLiveIdpProbe.FetchOutcome(200, xml.getBytes(StandardCharsets.UTF_8));
        });
  }

  @Test
  void samlMetadataSchedulePersistsRoundTripsAndClearsOnExplicitBlank() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(24);
    SsoIdpConfig stored = adaptor.saveConfig("adfs", body);

    assertEquals("https://idp.example.com/metadata.xml", stored.getMetadataUrl());
    assertEquals(24, stored.getMetadataRefreshIntervalHours());
    assertNull(stored.getMetadataLastRefreshedAt());
    assertNull(stored.getMetadataLastRefreshError());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(
        fileText.contains("\"metadataUrl\":\"https://idp.example.com/metadata.xml\""), fileText);
    assertTrue(fileText.contains("\"metadataRefreshIntervalHours\":24"), fileText);

    // A legacy save omitting the schedule (nulls) keeps the stored values.
    SsoIdpConfig afterLegacySave = adaptor.saveConfig("adfs", samlBody());
    assertEquals("https://idp.example.com/metadata.xml", afterLegacySave.getMetadataUrl());
    assertEquals(24, afterLegacySave.getMetadataRefreshIntervalHours());

    // An explicit blank URL + interval 0 clears the schedule (manual-only).
    SsoIdpConfig cleared = samlBody();
    cleared.setMetadataUrl("");
    cleared.setMetadataRefreshIntervalHours(0);
    SsoIdpConfig afterClear = adaptor.saveConfig("adfs", cleared);
    assertNull(afterClear.getMetadataUrl());
    assertEquals(0, afterClear.getMetadataRefreshIntervalHours());
  }

  @Test
  void samlMetadataScheduleRejectsOutOfRangeIntervalAndUnsafeUrls() {
    SsoIdpConfig tooLong = samlBody();
    tooLong.setMetadataRefreshIntervalHours(721);
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", tooLong));

    SsoIdpConfig negative = samlBody();
    negative.setMetadataRefreshIntervalHours(-1);
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", negative));

    SsoIdpConfig http = samlBody();
    http.setMetadataUrl("http://idp.example.com/metadata.xml");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", http));

    SsoIdpConfig credentials = samlBody();
    credentials.setMetadataUrl("https://user:pw@idp.example.com/metadata.xml");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("adfs", credentials));

    // Loopback http (mock IdPs) and the 720h bound stay accepted.
    SsoIdpConfig loopback = samlBody();
    loopback.setMetadataUrl("http://localhost:18080/metadata.xml");
    loopback.setMetadataRefreshIntervalHours(720);
    assertEquals(
        720, adaptor.saveConfig("adfs", loopback).getMetadataRefreshIntervalHours());
  }

  @Test
  void oidcSaveDropsMetadataScheduleAndSaveIgnoresLastRefreshResult() {
    SsoIdpConfig oidc = oidcBody();
    oidc.setMetadataUrl("https://idp.example.com/metadata.xml");
    oidc.setMetadataRefreshIntervalHours(24);
    SsoIdpConfig storedOidc = adaptor.saveConfig("okta", oidc);
    assertNull(storedOidc.getMetadataUrl());
    assertNull(storedOidc.getMetadataRefreshIntervalHours());

    // The last-refresh result fields are server-maintained: body values never overwrite them.
    SsoIdpConfig saml = samlBody();
    saml.setMetadataLastRefreshedAt("bogus");
    saml.setMetadataLastRefreshError("bogus");
    SsoIdpConfig storedSaml = adaptor.saveConfig("adfs", saml);
    assertNull(storedSaml.getMetadataLastRefreshedAt());
    assertNull(storedSaml.getMetadataLastRefreshError());
  }

  @Test
  void metadataRefreshPersistsUrlStampsSuccessAndReusesStoredUrl() throws Exception {
    adaptor.saveConfig("adfs", samlBody());
    var key = SsoSamlTestSupport.newKeyMaterial();
    String xml = metadataXml(key.certificateBase64());
    AtomicReference<String> fetchedUrl = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              fetchedUrl.set(url);
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, xml.getBytes(StandardCharsets.UTF_8));
            });

    Instant before = Instant.now();
    SsoIdpConfig updated =
        fetching.refreshSamlMetadata("adfs", "https://idp.example.com/metadata.xml");
    assertEquals("https://idp.example.com/metadata.xml", updated.getMetadataUrl());
    assertEquals(key.certificateBase64(), updated.getIdpCertificate());
    assertNull(updated.getMetadataLastRefreshError());
    Instant stamped = Instant.parse(updated.getMetadataLastRefreshedAt());
    assertFalse(stamped.isBefore(before), "success stamp must be at/after the refresh start");
    assertFalse(stamped.isAfter(Instant.now()), "success stamp must not be in the future");

    // Blank supplied URLs reuse the persisted URL (one-click refresh, #9364).
    fetching.refreshSamlMetadata("adfs", null);
    assertEquals("https://idp.example.com/metadata.xml", fetchedUrl.get());
    fetching.refreshSamlMetadata("adfs", "  ");
    assertEquals("https://idp.example.com/metadata.xml", fetchedUrl.get());
  }

  @Test
  void metadataRefreshFailureKeepsCertificatesAndRecordsSanitizedError() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    SsoIdpConfigAdaptor failing =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              throw new IOException("connect failed with user:pw@idp.example.com");
            });

    WebApplicationException failure =
        assertThrows(
            WebApplicationException.class,
            () -> failing.refreshSamlMetadata("adfs", "https://idp.example.com/other.xml"));
    assertEquals(502, failure.getResponse().getStatus());

    SsoIdpConfig stored = adaptor.getConfig("adfs");
    // Active certificates and identity are retained; the valid supplied URL is persisted so the
    // scheduled refresher can retry it, and the recorded error carries no credentials.
    assertEquals("https://idp.example.com/saml", stored.getEntityId());
    assertEquals("MIICertIdp", stored.getIdpCertificate());
    assertEquals("https://idp.example.com/other.xml", stored.getMetadataUrl());
    assertNull(stored.getMetadataLastRefreshedAt());
    assertNotNull(stored.getMetadataLastRefreshError());
    assertTrue(
        stored.getMetadataLastRefreshError().contains("idp.example.com"),
        stored.getMetadataLastRefreshError());
    assertFalse(stored.getMetadataLastRefreshError().contains("pw"));
    assertTrue(stored.getMetadataLastRefreshError().length() <= 256);
  }

  @Test
  void scheduledMetadataRefreshRotatesCertificatesWhenDueAndSkipsWhenFresh() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    var key = SsoSamlTestSupport.newKeyMaterial();
    AtomicInteger fetches = new AtomicInteger();
    SsoIdpConfigAdaptor fetching =
        fetchingAdaptor(metadataXml(key.certificateBase64()), fetches);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertEquals(1, fetching.refreshDueSamlMetadataProviders(now));
    SsoIdpConfig stored = fetching.getConfig("adfs");
    assertEquals(key.certificateBase64(), stored.getIdpCertificate());
    assertEquals(now.toString(), stored.getMetadataLastRefreshedAt());
    assertNull(stored.getMetadataLastRefreshError());

    assertEquals(0, fetching.refreshDueSamlMetadataProviders(now));
    assertEquals(0, fetching.refreshDueSamlMetadataProviders(now.plus(Duration.ofHours(23))));
    assertEquals(1, fetching.refreshDueSamlMetadataProviders(now.plus(Duration.ofHours(25))));
    assertEquals(2, fetches.get());
  }

  @Test
  void scheduledMetadataRefreshKeepsCertificatesOnTransientAndParseFailures() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(1);
    adaptor.saveConfig("adfs", body);
    Instant now = Instant.parse("2026-12-28T12:00:00Z");

    SsoIdpConfigAdaptor transientlyFailing =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              throw new IOException("connection refused");
            });
    assertEquals(1, transientlyFailing.refreshDueSamlMetadataProviders(now));
    SsoIdpConfig afterTransient = adaptor.getConfig("adfs");
    assertEquals("MIICertIdp", afterTransient.getIdpCertificate());
    assertNull(afterTransient.getMetadataLastRefreshedAt());
    assertNotNull(afterTransient.getMetadataLastRefreshError());

    // No success stamp was recorded, so the next tick retries (parse failure this time);
    // the stored error is the fixed sanitized string, never parser/document text.
    SsoIdpConfigAdaptor garbage = fetchingAdaptor("<not-metadata/>", null);
    assertEquals(1, garbage.refreshDueSamlMetadataProviders(now.plus(Duration.ofHours(1))));
    SsoIdpConfig afterParse = adaptor.getConfig("adfs");
    assertEquals("MIICertIdp", afterParse.getIdpCertificate());
    assertEquals("https://idp.example.com/saml", afterParse.getEntityId());
    assertEquals("Metadata document could not be parsed", afterParse.getMetadataLastRefreshError());
  }

  @Test
  void scheduledMetadataRefreshSkipsWhenUrlRepointedDuringFetch() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/old.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    var key = SsoSamlTestSupport.newKeyMaterial();
    String xml = metadataXml(key.certificateBase64());
    AtomicReference<SsoIdpConfigAdaptor> self = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              // An administrator repoints the provider at a new metadata URL mid-fetch.
              SsoIdpConfig repointed = samlBody();
              repointed.setMetadataUrl("https://idp.example.com/new.xml");
              repointed.setMetadataRefreshIntervalHours(24);
              self.get().saveConfig("adfs", repointed);
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, xml.getBytes(StandardCharsets.UTF_8));
            });
    self.set(fetching);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "a stale-URL fetch must not report applied");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals("https://idp.example.com/new.xml", stored.getMetadataUrl());
    assertEquals("MIICertIdp", stored.getIdpCertificate());
    assertNull(stored.getMetadataLastRefreshedAt());
  }

  @Test
  void scheduledMetadataRefreshFailureDoesNotOverwriteUrlRepointedDuringFetch() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/old.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    AtomicReference<SsoIdpConfigAdaptor> self = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              // An administrator repoints the provider at a new metadata URL mid-fetch,
              // then the in-flight fetch of the OLD url fails transiently.
              SsoIdpConfig repointed = samlBody();
              repointed.setMetadataUrl("https://idp.example.com/new.xml");
              repointed.setMetadataRefreshIntervalHours(24);
              self.get().saveConfig("adfs", repointed);
              throw new IOException("connection refused");
            });
    self.set(fetching);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "a stale-URL failure must not report applied");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals("https://idp.example.com/new.xml", stored.getMetadataUrl());
    assertEquals("MIICertIdp", stored.getIdpCertificate());
    assertNull(stored.getMetadataLastRefreshedAt());
    assertNull(
        stored.getMetadataLastRefreshError(),
        "the stale URL's failure must not be recorded against the repointed provider");
  }

  @Test
  void scheduledMetadataRefreshDoesNotOverwriteManualRefreshWithSameUrlDuringFetch()
      throws Exception {
    // Erlang P2 (#9444): the scheduled guard must not be URL-only — a manual refresh with the
    // SAME URL completing mid-fetch installs newer certificates, and the older in-flight
    // scheduled response must not roll them back or regress the success stamp.
    SsoIdpConfig body = samlBody();
    String url = "https://idp.example.com/metadata.xml";
    body.setMetadataUrl(url);
    body.setMetadataRefreshIntervalHours(1);
    adaptor.saveConfig("adfs", body);
    var staleKey = SsoSamlTestSupport.newKeyMaterial();
    var manualKey = SsoSamlTestSupport.newKeyMaterial();
    String staleXml = metadataXml(staleKey.certificateBase64());
    String manualXml = metadataXml(manualKey.certificateBase64());
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<SsoIdpConfig> manual = new AtomicReference<>();
    AtomicReference<SsoIdpConfigAdaptor> self = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (fetchUrl, accept) -> {
              int call = calls.incrementAndGet();
              if (call == 1) {
                // An administrator manually refreshes the same URL while the scheduled
                // fetch is in flight; the inner fetch (call 2) returns the newer metadata.
                manual.set(self.get().refreshSamlMetadata("adfs", url));
                return new SsoLiveIdpProbe.FetchOutcome(
                    200, staleXml.getBytes(StandardCharsets.UTF_8));
              }
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, (call == 2 ? manualXml : staleXml).getBytes(StandardCharsets.UTF_8));
            });
    self.set(fetching);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "a scheduled result superseded by a manual refresh must not report applied");
    assertNotNull(manual.get(), "the interleaved manual refresh must have completed");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals(manualKey.certificateBase64(), stored.getIdpCertificate());
    assertEquals(manual.get().getMetadataLastRefreshedAt(), stored.getMetadataLastRefreshedAt());
    assertNull(stored.getMetadataLastRefreshError());
    assertEquals(url, stored.getMetadataUrl());

    // Positive control: with nothing newer landing during the fetch, the next due scheduled
    // refresh still applies and stamps from its tick instant.
    Instant later =
        Instant.parse(manual.get().getMetadataLastRefreshedAt()).plus(Duration.ofHours(2));
    assertTrue(fetching.refreshSamlMetadataInBackground("adfs", later));
    SsoIdpConfig afterScheduled = adaptor.getConfig("adfs");
    assertEquals(staleKey.certificateBase64(), afterScheduled.getIdpCertificate());
    assertEquals(later.toString(), afterScheduled.getMetadataLastRefreshedAt());
  }

  @Test
  void scheduledMetadataRefreshFailureDoesNotOverwriteManualRefreshWithSameUrlDuringFetch()
      throws Exception {
    // The stale-failure twin: a scheduled fetch that fails after a same-URL manual refresh
    // succeeded must not record its error over the manual success.
    SsoIdpConfig body = samlBody();
    String url = "https://idp.example.com/metadata.xml";
    body.setMetadataUrl(url);
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    var manualKey = SsoSamlTestSupport.newKeyMaterial();
    String manualXml = metadataXml(manualKey.certificateBase64());
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<SsoIdpConfig> manual = new AtomicReference<>();
    AtomicReference<SsoIdpConfigAdaptor> self = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (fetchUrl, accept) -> {
              if (calls.incrementAndGet() == 1) {
                manual.set(self.get().refreshSamlMetadata("adfs", url));
                throw new IOException("connection refused");
              }
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, manualXml.getBytes(StandardCharsets.UTF_8));
            });
    self.set(fetching);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "a scheduled failure superseded by a manual refresh must not report applied");
    assertNotNull(manual.get(), "the interleaved manual refresh must have completed");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals(manualKey.certificateBase64(), stored.getIdpCertificate());
    assertEquals(manual.get().getMetadataLastRefreshedAt(), stored.getMetadataLastRefreshedAt());
    assertNull(
        stored.getMetadataLastRefreshError(),
        "the stale scheduled failure must not be recorded over the manual success");
  }

  @Test
  void scheduledMetadataRefreshDoesNotOverwriteMetadataImportDuringFetch() throws Exception {
    // A pasted-metadata import mid-fetch changes the certificates without touching the
    // refresh stamp, so a stamp-only guard would miss it; the full pre-fetch snapshot
    // must reject the stale scheduled result.
    SsoIdpConfig body = samlBody();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    var staleKey = SsoSamlTestSupport.newKeyMaterial();
    var importedKey = SsoSamlTestSupport.newKeyMaterial();
    String staleXml = metadataXml(staleKey.certificateBase64());
    AtomicReference<SsoIdpConfigAdaptor> self = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (fetchUrl, accept) -> {
              self.get().importSamlMetadata("adfs", metadataXml(importedKey.certificateBase64()));
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, staleXml.getBytes(StandardCharsets.UTF_8));
            });
    self.set(fetching);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "a scheduled result superseded by an import must not report applied");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals(importedKey.certificateBase64(), stored.getIdpCertificate());
    assertNull(stored.getMetadataLastRefreshedAt());
    assertNull(stored.getMetadataLastRefreshError());
  }

  /** Nonempty claim mappings for the #9444 snapshot-guard regressions (fresh instances per read). */
  private static List<ClaimRoleMapping> samlClaimMappings() {
    return List.of(
        new ClaimRoleMapping("groups", "cms-editors", "Editor"),
        new ClaimRoleMapping("groups", "cms-viewers", "Viewer"));
  }

  @Test
  void scheduledMetadataRefreshAppliesWithClaimRoleMappingsWhenUnchangedDuringFetch()
      throws Exception {
    // Erlang P1 (#9444): ClaimRoleMapping had no value equality and every registry read
    // constructs fresh instances, so the pre-fetch StoredIdp snapshot never equaled the stored
    // provider for nonempty mappings and a good scheduled refresh was silently discarded.
    SsoIdpConfig body = samlBody();
    body.setClaimRoleMappings(samlClaimMappings());
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    var key = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfigAdaptor fetching = fetchingAdaptor(metadataXml(key.certificateBase64()), null);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertTrue(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "an undisrupted scheduled refresh must apply even with nonempty claim mappings");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals(key.certificateBase64(), stored.getIdpCertificate());
    assertEquals(now.toString(), stored.getMetadataLastRefreshedAt());
    assertNull(stored.getMetadataLastRefreshError());
    assertEquals(samlClaimMappings(), stored.getClaimRoleMappings());
  }

  @Test
  void scheduledMetadataRefreshWithClaimRoleMappingsDiscardedWhenManualRotationDuringFetch()
      throws Exception {
    // The discard leg must survive the value-equality fix: a same-URL manual rotation landing
    // mid-fetch still supersedes the in-flight scheduled result (cert + stamp changed).
    SsoIdpConfig body = samlBody();
    body.setClaimRoleMappings(samlClaimMappings());
    String url = "https://idp.example.com/metadata.xml";
    body.setMetadataUrl(url);
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    var staleKey = SsoSamlTestSupport.newKeyMaterial();
    var manualKey = SsoSamlTestSupport.newKeyMaterial();
    String staleXml = metadataXml(staleKey.certificateBase64());
    String manualXml = metadataXml(manualKey.certificateBase64());
    AtomicInteger calls = new AtomicInteger();
    AtomicReference<SsoIdpConfig> manual = new AtomicReference<>();
    AtomicReference<SsoIdpConfigAdaptor> self = new AtomicReference<>();
    SsoIdpConfigAdaptor fetching =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (fetchUrl, accept) -> {
              if (calls.incrementAndGet() == 1) {
                manual.set(self.get().refreshSamlMetadata("adfs", url));
                return new SsoLiveIdpProbe.FetchOutcome(
                    200, staleXml.getBytes(StandardCharsets.UTF_8));
              }
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, manualXml.getBytes(StandardCharsets.UTF_8));
            });
    self.set(fetching);

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(
        fetching.refreshSamlMetadataInBackground("adfs", now),
        "the stale scheduled result must not overwrite the manual rotation");
    assertNotNull(manual.get(), "the interleaved manual refresh must have completed");
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals(manualKey.certificateBase64(), stored.getIdpCertificate());
    assertEquals(manual.get().getMetadataLastRefreshedAt(), stored.getMetadataLastRefreshedAt());
    assertNull(stored.getMetadataLastRefreshError());
    assertEquals(samlClaimMappings(), stored.getClaimRoleMappings());
  }

  @Test
  void scheduledMetadataRefreshFailurePersistedWithClaimRoleMappingsWhenUnchanged()
      throws Exception {
    // Failure twin of the P1: with nonempty mappings an unchanged scheduled failure was
    // discarded before (never persisted, never audited). Persisting the sanitized error proves
    // the record path ran — the same {@code record} flag gates the SSO-2010 audit emission in
    // {@code recordMetadataRefreshFailure}.
    SsoIdpConfig body = samlBody();
    body.setClaimRoleMappings(samlClaimMappings());
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    body.setMetadataRefreshIntervalHours(24);
    adaptor.saveConfig("adfs", body);
    SsoIdpConfigAdaptor failing =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            (url, accept) -> {
              throw new IOException("connection refused");
            });

    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(failing.refreshSamlMetadataInBackground("adfs", now));
    SsoIdpConfig stored = adaptor.getConfig("adfs");
    assertEquals("MIICertIdp", stored.getIdpCertificate());
    assertNull(stored.getMetadataLastRefreshedAt());
    assertNotNull(
        stored.getMetadataLastRefreshError(),
        "an unchanged scheduled failure must be persisted (and audited via the same record gate)");
    assertEquals(samlClaimMappings(), stored.getClaimRoleMappings());
  }

  @Test
  void metadataRefreshDueLogicSkipsManualOnlyUnsafeOidcAndFreshProviders() {
    String text =
        "{\"providers\":{"
            + "\"manual\":{\"type\":\"SAML\",\"metadataUrl\":\"https://idp.example.com/m.xml\","
            + "\"metadataRefreshIntervalHours\":0},"
            + "\"unsafe\":{\"type\":\"SAML\",\"metadataUrl\":\"http://idp.example.com/m.xml\","
            + "\"metadataRefreshIntervalHours\":24},"
            + "\"due\":{\"type\":\"SAML\",\"metadataUrl\":\"https://idp.example.com/m.xml\","
            + "\"metadataRefreshIntervalHours\":24,"
            + "\"metadataLastRefreshedAt\":\"2026-12-26T12:00:00Z\"},"
            + "\"fresh\":{\"type\":\"SAML\",\"metadataUrl\":\"https://idp.example.com/m.xml\","
            + "\"metadataRefreshIntervalHours\":24,"
            + "\"metadataLastRefreshedAt\":\"2026-12-28T11:00:00Z\"},"
            + "\"never\":{\"type\":\"SAML\",\"metadataUrl\":\"https://idp.example.com/m.xml\","
            + "\"metadataRefreshIntervalHours\":24},"
            + "\"okta\":{\"type\":\"OIDC\",\"metadataUrl\":\"https://idp.example.com/m.xml\","
            + "\"metadataRefreshIntervalHours\":24}}}";
    var parsed = SsoIdpConfigAdaptor.parseRegistryText(text);
    Instant now = Instant.parse("2026-12-28T12:00:00Z");
    assertFalse(SsoIdpConfigAdaptor.isMetadataRefreshDue(parsed.get("manual"), now));
    assertFalse(SsoIdpConfigAdaptor.isMetadataRefreshDue(parsed.get("unsafe"), now));
    assertTrue(SsoIdpConfigAdaptor.isMetadataRefreshDue(parsed.get("due"), now));
    assertFalse(SsoIdpConfigAdaptor.isMetadataRefreshDue(parsed.get("fresh"), now));
    assertTrue(SsoIdpConfigAdaptor.isMetadataRefreshDue(parsed.get("never"), now));
    assertFalse(SsoIdpConfigAdaptor.isMetadataRefreshDue(parsed.get("okta"), now));
    assertFalse(SsoIdpConfigAdaptor.isMetadataRefreshDue(null, now));
  }

  @Test
  void metadataRefreshErrorSanitizationCapsLengthAndStripsControls() {
    assertEquals("Metadata refresh failed", SsoIdpConfigAdaptor.sanitizeMetadataRefreshError(null));
    assertEquals("Metadata refresh failed", SsoIdpConfigAdaptor.sanitizeMetadataRefreshError("  "));
    String sanitized = SsoIdpConfigAdaptor.sanitizeMetadataRefreshError("a\nb\tc");
    assertFalse(sanitized.contains("\n"));
    assertFalse(sanitized.contains("\t"));
    assertTrue(
        SsoIdpConfigAdaptor.sanitizeMetadataRefreshError("x".repeat(500)).length() <= 256);
  }

  // ------------------------------------------------- claim overrides + dry-run preview (#9241)

  /** Adaptor whose preview canonicalizes roles against a fixed defined-role set. */
  private SsoIdpConfigAdaptor previewAdaptor() {
    return new SsoIdpConfigAdaptor(
        registryFile::get,
        () -> true,
        FAKE_CIPHER,
        SsoLiveIdpProbe.defaultFetcher(),
        () -> List.of("Admin", "Editor", "Contributor"));
  }

  private static SsoClaimMappingPreviewRequest previewRequest(java.util.Map<String, Object> claims) {
    SsoClaimMappingPreviewRequest request = new SsoClaimMappingPreviewRequest();
    request.setClaimsJson(
        claims == null
            ? null
            : tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(claims));
    return request;
  }

  @Test
  void claimOverridesPersistForOidcAndAreDroppedForSaml() throws Exception {
    SsoIdpConfig body = oidcBody();
    body.setUsernameClaim(" upn ");
    body.setEmailClaim("mail");
    body.setGroupsClaim("memberOf");
    SsoIdpConfig stored = adaptor.saveConfig("okta", body);

    assertEquals("upn", stored.getUsernameClaim());
    assertEquals("mail", stored.getEmailClaim());
    assertEquals("memberOf", stored.getGroupsClaim());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(fileText.contains("\"usernameClaim\":\"upn\""), fileText);

    SsoIdpConfigAdaptor reloaded =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    assertEquals("upn", reloaded.getConfig("okta").getUsernameClaim());
    assertEquals("mail", reloaded.getConfig("okta").getEmailClaim());
    assertEquals("memberOf", reloaded.getConfig("okta").getGroupsClaim());

    // SAML is not an OIDC-claims protocol: overrides typed for it are dropped on save.
    SsoIdpConfig saml = samlBody();
    saml.setUsernameClaim("upn");
    assertNull(adaptor.saveConfig("adfs", saml).getUsernameClaim());

    // Claim names are single tokens.
    SsoIdpConfig bad = oidcBody();
    bad.setUsernameClaim("has space");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad", bad));
  }

  @Test
  void policyControlsPersistForOidcAndAreDroppedForSaml() throws Exception {
    SsoIdpConfig body = oidcBody();
    body.setPrompt(" Login  consent ");
    body.setAcrValues(List.of("phr", " phr ", "urn:mace:incommon:iap:silver"));
    body.setMaxAge(300);
    body.setRequiredAcrValues(List.of("phr"));
    SsoIdpConfig stored = adaptor.saveConfig("okta", body);

    assertEquals("login consent", stored.getPrompt());
    assertEquals(List.of("phr", "urn:mace:incommon:iap:silver"), stored.getAcrValues());
    assertEquals(Integer.valueOf(300), stored.getMaxAge());
    assertEquals(List.of("phr"), stored.getRequiredAcrValues());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(fileText.contains("\"prompt\":\"login consent\""), fileText);
    assertTrue(fileText.contains("\"maxAge\":300"), fileText);

    SsoIdpConfigAdaptor reloaded =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    assertEquals("login consent", reloaded.getConfig("okta").getPrompt());
    assertEquals(List.of("phr"), reloaded.getConfig("okta").getRequiredAcrValues());

    // SAML is not an OIDC protocol: policy controls typed for it are dropped on save.
    SsoIdpConfig saml = samlBody();
    saml.setPrompt("login");
    saml.setMaxAge(60);
    SsoIdpConfig storedSaml = adaptor.saveConfig("adfs", saml);
    assertNull(storedSaml.getPrompt());
    assertNull(storedSaml.getMaxAge());
    assertTrue(storedSaml.getAcrValues().isEmpty());
    assertTrue(storedSaml.getRequiredAcrValues().isEmpty());
  }

  @Test
  void invalidPolicyControlsRejectedOnSave() {
    SsoIdpConfig badPrompt = oidcBody();
    badPrompt.setPrompt("bogus");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad1", badPrompt));

    SsoIdpConfig combinedNone = oidcBody();
    combinedNone.setPrompt("none login");
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad2", combinedNone));

    SsoIdpConfig spacedAcr = oidcBody();
    spacedAcr.setAcrValues(List.of("phr mfa"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad3", spacedAcr));

    SsoIdpConfig negativeMaxAge = oidcBody();
    negativeMaxAge.setMaxAge(-1);
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad4", negativeMaxAge));

    SsoIdpConfig hugeMaxAge = oidcBody();
    hugeMaxAge.setMaxAge(604801);
    assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad5", hugeMaxAge));
  }

  @Test
  void previewWithBlankOverridesPreservesDefaultResolution() throws Exception {
    adaptor.saveConfig("okta", oidcBody());
    SsoClaimMappingPreviewResult result =
        previewAdaptor()
            .previewClaimMapping(
                "okta",
                previewRequest(
                    java.util.Map.of(
                        "preferred_username", "preview.user",
                        "email", "preview.user@example.com",
                        "email_verified", Boolean.TRUE,
                        "groups", List.of("cms-editors"))));

    assertEquals("okta", result.getId());
    assertEquals("preview.user", result.getResolvedUserName());
    assertEquals("preferred_username", result.getUserNameSource());
    assertEquals("preview.user@example.com", result.getResolvedEmail());
    assertEquals(Boolean.TRUE, result.getEmailVerified());
    assertEquals("preferred_username", result.getEffectiveUsernameClaim());
    assertEquals("email", result.getEffectiveEmailClaim());
    assertEquals("groups", result.getEffectiveGroupsClaim());
    assertEquals(List.of("cms-editors"), result.getGroupValues());
    assertEquals(List.of("Editor"), result.getMatchedRoles());
    assertTrue(result.getUnmatchedRoles().isEmpty(), result.getUnmatchedRoles().toString());
    assertTrue(result.getMappings().get(0).getMatched());
    assertTrue(
        result.getMessages().stream().anyMatch(m -> m.contains("Dry-run preview only")),
        result.getMessages().toString());
  }

  @Test
  void previewUsesStoredClaimOverrides() {
    SsoIdpConfig body = oidcBody();
    body.setClaimRoleMappings(List.of(new ClaimRoleMapping("memberOf", "cms-editors", "Editor")));
    body.setUsernameClaim("upn");
    body.setEmailClaim("mail");
    body.setGroupsClaim("memberOf");
    adaptor.saveConfig("okta", body);

    SsoClaimMappingPreviewResult result =
        previewAdaptor()
            .previewClaimMapping(
                "okta",
                previewRequest(
                    java.util.Map.of(
                        "upn", "custom.user",
                        "preferred_username", "fallback.user",
                        "mail", "custom.user@example.com",
                        "email", "fallback.user@example.com",
                        "email_verified", Boolean.TRUE,
                        "memberOf", List.of("cms-editors"))));

    assertEquals("custom.user", result.getResolvedUserName());
    assertEquals("usernameClaim", result.getUserNameSource());
    assertEquals("custom.user@example.com", result.getResolvedEmail());
    assertEquals("upn", result.getEffectiveUsernameClaim());
    assertEquals("mail", result.getEffectiveEmailClaim());
    assertEquals("memberOf", result.getEffectiveGroupsClaim());
    assertEquals(List.of("cms-editors"), result.getGroupValues());
    assertEquals(List.of("Editor"), result.getMatchedRoles());
  }

  @Test
  void previewUnverifiedEmailFailsClosedToSub() {
    adaptor.saveConfig("okta", oidcBody());

    SsoClaimMappingPreviewResult result =
        previewAdaptor()
            .previewClaimMapping(
                "okta",
                previewRequest(
                    java.util.Map.of(
                        "email", "preview.user@example.com",
                        "email_verified", Boolean.FALSE,
                        "sub", "subject-123",
                        "groups", List.of("other-group"))));

    assertEquals("subject-123", result.getResolvedUserName());
    assertEquals("sub", result.getUserNameSource());
    assertNull(result.getResolvedEmail());
    assertEquals(Boolean.FALSE, result.getEmailVerified());
    assertTrue(result.getMatchedRoles().isEmpty(), result.getMatchedRoles().toString());
    assertEquals(List.of("Editor"), result.getUnmatchedRoles());
    assertEquals("VALUE_MISMATCH", result.getMappings().get(0).getReasonCode());
    assertTrue(
        result.getMappings().get(0).getReason().contains("cms-editors"),
        result.getMappings().get(0).getReason());
  }

  @Test
  void previewUsernameClaimPointedAtEmailKeepsVerifiedGuard() {
    // Codex P1 (#9241): usernameClaim=email must not bypass the email_verified safeguard.
    SsoIdpConfig body = oidcBody();
    body.setUsernameClaim("email");
    adaptor.saveConfig("okta", body);

    SsoClaimMappingPreviewResult unverified =
        previewAdaptor()
            .previewClaimMapping(
                "okta",
                previewRequest(
                    java.util.Map.of(
                        "email", "admin@example.com",
                        "email_verified", Boolean.FALSE,
                        "sub", "subject-123")));
    assertEquals("subject-123", unverified.getResolvedUserName());
    assertEquals("sub", unverified.getUserNameSource());
    assertNull(unverified.getResolvedEmail());

    SsoClaimMappingPreviewResult verified =
        previewAdaptor()
            .previewClaimMapping(
                "okta",
                previewRequest(
                    java.util.Map.of(
                        "email", "admin@example.com",
                        "email_verified", Boolean.TRUE,
                        "sub", "subject-123")));
    assertEquals("admin@example.com", verified.getResolvedUserName());
    assertEquals("verifiedEmail", verified.getUserNameSource());
  }

  @Test
  void previewBlankRequestOverrideRestoresDefaultsAndRequestMappingsReplaceStored() {
    SsoIdpConfig body = oidcBody();
    body.setUsernameClaim("upn");
    adaptor.saveConfig("okta", body);

    SsoClaimMappingPreviewRequest request =
        previewRequest(
            java.util.Map.of(
                "upn", "custom.user",
                "preferred_username", "default.user",
                "groups", List.of("cms-editors"),
                "roles", List.of("cms-editors")));
    // Explicit blank: defaults for this preview, ignoring the stored upn override.
    request.setUsernameClaim("");
    request.setClaimRoleMappingsJson(
        "[{\"sourceClaim\":\"groups\",\"externalValue\":\"cms-editors\",\"roleName\":\"GhostRole\"},"
            + "{\"sourceClaim\":\"roles\",\"externalValue\":\"cms-editors\",\"roleName\":\"editor\"}]");

    SsoClaimMappingPreviewResult result = previewAdaptor().previewClaimMapping("okta", request);

    assertEquals("default.user", result.getResolvedUserName());
    assertEquals("preferred_username", result.getUserNameSource());
    // Canonicalization: GhostRole is not a defined role; editor canonicalizes to Editor.
    assertEquals(List.of("Editor"), result.getMatchedRoles());
    assertEquals(List.of("GhostRole"), result.getUnmatchedRoles());
    assertEquals(Boolean.TRUE, result.getRolesCanonicalized());
    assertEquals("UNKNOWN_ROLE", result.getMappings().get(0).getReasonCode());
    assertTrue(
        result.getMappings().get(0).getReason().contains("not a defined role"),
        result.getMappings().get(0).getReason());
  }

  @Test
  void previewMutatesNothingAndValidatesInputs() throws Exception {
    adaptor.saveConfig("okta", oidcBody());
    adaptor.saveConfig("adfs", samlBody());
    String registryBefore = Files.readString(registryFile.get(), StandardCharsets.UTF_8);

    SsoIdpConfigAdaptor previewing = previewAdaptor();
    previewing.previewClaimMapping(
        "okta", previewRequest(java.util.Map.of("preferred_username", "preview.user")));

    assertEquals(registryBefore, Files.readString(registryFile.get(), StandardCharsets.UTF_8));
    assertNull(previewing.previewClaimMapping("missing", previewRequest(java.util.Map.of())));
    // SAML providers need sample attributes JSON (an OIDC-style claims body is rejected).
    IllegalArgumentException samlNoAttrs =
        assertThrows(
            IllegalArgumentException.class,
            () -> previewing.previewClaimMapping("adfs", previewRequest(java.util.Map.of())));
    assertTrue(samlNoAttrs.getMessage().contains("samlAttributesJson"), samlNoAttrs.getMessage());
    assertThrows(
        IllegalArgumentException.class,
        () -> previewing.previewClaimMapping("okta", previewRequest(null)));
    assertThrows(
        IllegalArgumentException.class, () -> previewing.previewClaimMapping("okta", null));
    assertThrows(
        IllegalArgumentException.class, () -> previewing.previewClaimMapping("adfs", null));

    SsoIdpConfigAdaptor denied =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> false,
            FAKE_CIPHER,
            SsoLiveIdpProbe.defaultFetcher(),
            () -> List.of("Editor"));
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () -> denied.previewClaimMapping("okta", previewRequest(java.util.Map.of())));
    assertEquals(403, forbidden.getResponse().getStatus());
  }

  // ---------------------------------------- SAML claim-mapping dry-run preview (#9564)

  private static SsoClaimMappingPreviewRequest samlPreviewRequest(
      java.util.Map<String, Object> attributes, String nameId) {
    SsoClaimMappingPreviewRequest request = new SsoClaimMappingPreviewRequest();
    request.setSamlAttributesJson(
        attributes == null
            ? null
            : tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(attributes));
    request.setNameId(nameId);
    return request;
  }

  @Test
  void previewSamlUsesNameIdFallbackAndResolvesProfileAndRoleMappings() throws Exception {
    SsoIdpConfig body = samlBody();
    body.setClaimRoleMappings(
        List.of(
            new ClaimRoleMapping("groups", "cms-editors", "Editor"),
            new ClaimRoleMapping("roles", "cms-admins", "Admin")));
    adaptor.saveConfig("adfs", body);
    String registryBefore = Files.readString(registryFile.get(), StandardCharsets.UTF_8);

    SsoClaimMappingPreviewResult result =
        previewAdaptor()
            .previewClaimMapping(
                "adfs",
                samlPreviewRequest(
                    java.util.Map.of(
                        "email", "jdoe@example.com",
                        "displayName", "Jane Doe",
                        "groups", List.of("other", "cms-editors"),
                        "roles", List.of("cms-admins")),
                    "jdoe"));

    assertEquals("adfs", result.getId());
    assertEquals(SsoProviderType.SAML, result.getType());
    assertEquals("jdoe", result.getResolvedUserName());
    assertEquals("nameId", result.getUserNameSource());
    assertNull(result.getEffectiveStableAttribute());
    assertEquals("jdoe@example.com", result.getResolvedEmail());
    assertEquals("Jane Doe", result.getResolvedDisplayName());
    assertNull(result.getEmailVerified());
    assertEquals(List.of("Editor", "Admin"), result.getMatchedRoles());
    assertTrue(result.getUnmatchedRoles().isEmpty(), result.getUnmatchedRoles().toString());
    assertEquals(2, result.getMappings().size());
    assertTrue(result.getMappings().get(0).getMatched());
    assertEquals(
        List.of("other", "cms-editors"), result.getMappings().get(0).getClaimValues());
    assertEquals(Boolean.TRUE, result.getRolesCanonicalized());
    assertTrue(
        result.getMessages().stream().anyMatch(m -> m.contains("Dry-run preview only")),
        result.getMessages().toString());
    // Strictly read-only: preview never mutates the registry.
    assertEquals(registryBefore, Files.readString(registryFile.get(), StandardCharsets.UTF_8));
  }

  @Test
  void previewSamlStableAttributeWinsOverNameIdAndRejectsAmbiguousValues() {
    SsoIdpConfig body = samlBody();
    body.setStableAttribute("uid");
    body.setClaimRoleMappings(List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    adaptor.saveConfig("adfs", body);

    SsoClaimMappingPreviewResult selected =
        previewAdaptor()
            .previewClaimMapping(
                "adfs",
                samlPreviewRequest(
                    java.util.Map.of("uid", List.of("jdoe"), "groups", List.of("cms-editors")),
                    "opaque-NameID-123"));
    assertEquals("jdoe", selected.getResolvedUserName());
    assertEquals("stableAttribute", selected.getUserNameSource());
    assertEquals("uid", selected.getEffectiveStableAttribute());
    assertEquals(List.of("Editor"), selected.getMatchedRoles());

    SsoClaimMappingPreviewResult ambiguous =
        previewAdaptor()
            .previewClaimMapping(
                "adfs",
                samlPreviewRequest(
                    java.util.Map.of("uid", List.of("one", "two"), "groups", List.of("cms-editors")),
                    "opaque-NameID-123"));
    assertNull(ambiguous.getResolvedUserName());
    assertEquals("uid", ambiguous.getEffectiveStableAttribute());
    assertTrue(
        ambiguous.getMessages().stream().anyMatch(m -> m.contains("missing or ambiguous")),
        ambiguous.getMessages().toString());
    // Mapping evaluation still reports the matched role even when account selection failed.
    assertEquals(List.of("Editor"), ambiguous.getMatchedRoles());

    // Unsaved editor edits: a blank stableAttribute override restores NameID for this preview.
    SsoClaimMappingPreviewRequest cleared = samlPreviewRequest(
        java.util.Map.of("uid", List.of("jdoe"), "groups", List.of("cms-editors")), "jdoe");
    cleared.setStableAttribute("");
    SsoClaimMappingPreviewResult fromNameId = previewAdaptor().previewClaimMapping("adfs", cleared);
    assertEquals("jdoe", fromNameId.getResolvedUserName());
    assertEquals("nameId", fromNameId.getUserNameSource());
    assertNull(fromNameId.getEffectiveStableAttribute());

    // A stableAttribute override sends a different attribute for this preview only.
    SsoClaimMappingPreviewRequest override = samlPreviewRequest(
        java.util.Map.of("employeeNumber", List.of("jdoe"), "groups", List.of("cms-editors")),
        "ignored");
    override.setStableAttribute("employeeNumber");
    SsoClaimMappingPreviewResult overridden =
        previewAdaptor().previewClaimMapping("adfs", override);
    assertEquals("jdoe", overridden.getResolvedUserName());
    assertEquals("employeeNumber", overridden.getEffectiveStableAttribute());
  }

  @Test
  void previewSamlReportsOpaqueSelectorUnknownRoleAndMissingRoleDirectory() {
    SsoIdpConfig body = samlBody();
    body.setClaimRoleMappings(List.of(new ClaimRoleMapping("groups", "cms-editors", "editor")));
    adaptor.saveConfig("adfs", body);

    SsoClaimMappingPreviewResult opaque =
        previewAdaptor()
            .previewClaimMapping(
                "adfs",
                samlPreviewRequest(
                    java.util.Map.of("groups", List.of("cms-editors")), "opaque=name/id"));
    assertNull(opaque.getResolvedUserName());
    assertTrue(
        opaque.getMessages().stream().anyMatch(m -> m.contains("not usable as a CMS user")),
        opaque.getMessages().toString());

    SsoClaimMappingPreviewRequest unknownRole =
        samlPreviewRequest(java.util.Map.of("groups", List.of("cms-editors")), "jdoe");
    unknownRole.setClaimRoleMappingsJson(
        "[{\"sourceClaim\":\"groups\",\"externalValue\":\"cms-editors\",\"roleName\":\"GhostRole\"}]");
    SsoClaimMappingPreviewResult unknown = previewAdaptor().previewClaimMapping("adfs", unknownRole);
    assertTrue(unknown.getMatchedRoles().isEmpty(), unknown.getMatchedRoles().toString());
    assertEquals(List.of("GhostRole"), unknown.getUnmatchedRoles());
    assertEquals("UNKNOWN_ROLE", unknown.getMappings().get(0).getReasonCode());

    SsoIdpConfigAdaptor noDirectory =
        new SsoIdpConfigAdaptor(
            registryFile::get,
            () -> true,
            FAKE_CIPHER,
            SsoLiveIdpProbe.defaultFetcher(),
            () -> {
              throw new IllegalStateException("role directory offline");
            });
    SsoClaimMappingPreviewResult unavailable =
        noDirectory.previewClaimMapping(
            "adfs", samlPreviewRequest(java.util.Map.of("groups", List.of("cms-editors")), "jdoe"));
    assertEquals(Boolean.FALSE, unavailable.getRolesCanonicalized());
    assertEquals(List.of("editor"), unavailable.getMatchedRoles());
    assertTrue(
        unavailable.getMessages().stream().anyMatch(m -> m.contains("role directory is unavailable")),
        unavailable.getMessages().toString());
  }

  @Test
  void previewSamlCanonicalizesExtendedNameIdAndFlagsMalformedSample() {
    // #9952: the dry-run preview uses the same canonicalization as sign-in, so the
    // resolved user name is the account-link key sign-in would compute.
    SsoIdpConfig body = samlBody();
    body.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_KERBEROS);
    body.setClaimRoleMappings(List.of(new ClaimRoleMapping("groups", "cms-editors", "Editor")));
    adaptor.saveConfig("adfs", body);

    SsoClaimMappingPreviewResult valid =
        previewAdaptor()
            .previewClaimMapping(
                "adfs",
                samlPreviewRequest(
                    java.util.Map.of("groups", List.of("cms-editors")), "jdoe@Example.Com"));
    assertEquals("jdoe@EXAMPLE.COM", valid.getResolvedUserName());
    assertEquals("nameId", valid.getUserNameSource());

    SsoClaimMappingPreviewResult malformed =
        previewAdaptor()
            .previewClaimMapping(
                "adfs",
                samlPreviewRequest(
                    java.util.Map.of("groups", List.of("cms-editors")), "jdoe-no-realm"));
    assertNull(malformed.getResolvedUserName());
    assertTrue(
        malformed.getMessages().stream().anyMatch(m -> m.contains("not valid for the configured")),
        malformed.getMessages().toString());
  }

  @Test
  void previewSamlRejectsInvalidAttributesAndNameIdInputs() {
    adaptor.saveConfig("adfs", samlBody());

    IllegalArgumentException malformed =
        assertThrows(
            IllegalArgumentException.class,
            () -> {
              SsoClaimMappingPreviewRequest bad = new SsoClaimMappingPreviewRequest();
              bad.setSamlAttributesJson("{not json");
              previewAdaptor().previewClaimMapping("adfs", bad);
            });
    assertTrue(malformed.getMessage().contains("valid JSON object"), malformed.getMessage());

    IllegalArgumentException notObject =
        assertThrows(
            IllegalArgumentException.class,
            () -> {
              SsoClaimMappingPreviewRequest bad = new SsoClaimMappingPreviewRequest();
              bad.setSamlAttributesJson("[\"a\"]");
              previewAdaptor().previewClaimMapping("adfs", bad);
            });
    assertTrue(notObject.getMessage().contains("JSON object"), notObject.getMessage());

    IllegalArgumentException nonString =
        assertThrows(
            IllegalArgumentException.class,
            () -> {
              SsoClaimMappingPreviewRequest bad = new SsoClaimMappingPreviewRequest();
              bad.setSamlAttributesJson("{\"uid\":123}");
              previewAdaptor().previewClaimMapping("adfs", bad);
            });
    assertTrue(
        nonString.getMessage().contains("strings or arrays of strings"), nonString.getMessage());

    IllegalArgumentException nonStringElement =
        assertThrows(
            IllegalArgumentException.class,
            () -> {
              SsoClaimMappingPreviewRequest bad = new SsoClaimMappingPreviewRequest();
              bad.setSamlAttributesJson("{\"uid\":[\"ok\",7]}");
              previewAdaptor().previewClaimMapping("adfs", bad);
            });
    assertTrue(
        nonStringElement.getMessage().contains("strings or arrays of strings"),
        nonStringElement.getMessage());

    IllegalArgumentException badNameId =
        assertThrows(
            IllegalArgumentException.class,
            () -> {
              SsoClaimMappingPreviewRequest bad = new SsoClaimMappingPreviewRequest();
              bad.setSamlAttributesJson("{\"uid\":\"jdoe\"}");
              bad.setNameId("bad" + (char) 7 + "name");
              previewAdaptor().previewClaimMapping("adfs", bad);
            });
    assertTrue(badNameId.getMessage().contains("nameId"), badNameId.getMessage());

    // A sample with neither NameID nor attributes values resolves no user name but is not a 400.
    SsoClaimMappingPreviewResult empty =
        previewAdaptor()
            .previewClaimMapping(
                "adfs", samlPreviewRequest(java.util.Map.of(), null));
    assertNull(empty.getResolvedUserName());
    assertTrue(
        empty.getMessages().stream().anyMatch(m -> m.contains("No CMS user name could be resolved")),
        empty.getMessages().toString());
  }

  // ------------------------------- OIDC discovery auto-import / refresh (#9273)

  private static final String DISCOVERY_JSON =
      """
      {
        "issuer": "https://idp.example.com",
        "authorization_endpoint": "https://idp.example.com/oauth2/authorize",
        "token_endpoint": "https://idp.example.com/oauth2/token",
        "jwks_uri": "https://idp.example.com/oauth2/jwks",
        "userinfo_endpoint": "https://idp.example.com/oauth2/userinfo",
        "end_session_endpoint": "https://idp.example.com/oauth2/logout",
        "token_endpoint_auth_methods_supported": ["client_secret_basic", "client_secret_post"]
      }
      """;

  private SsoIdpConfigAdaptor adaptorWithFetcher(
      SsoLiveIdpProbe.Fetcher fetcher) {
    return new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER, fetcher);
  }

  private SsoIdpConfigAdaptor adaptorWithDiscoveryBody(
      String body, AtomicInteger fetches, int status) {
    return adaptorWithFetcher(
        (url, accept) -> {
          if (fetches != null) {
            fetches.incrementAndGet();
          }
          return new SsoLiveIdpProbe.FetchOutcome(
              status, body == null ? null : body.getBytes(StandardCharsets.UTF_8));
        });
  }

  @Test
  void oidcDiscoveryRefreshPopulatesEndpointsAndReportsChanges() {
    adaptor.saveConfig("okta", oidcBody());
    AtomicInteger fetches = new AtomicInteger();
    SsoIdpConfigAdaptor fetching = adaptorWithDiscoveryBody(DISCOVERY_JSON, fetches, 200);

    SsoOidcDiscoveryRefreshResult result = fetching.refreshOidcDiscovery("okta");

    assertEquals(Boolean.TRUE, result.getChanged());
    assertEquals(1, fetches.get());
    assertEquals("https://idp.example.com/oauth2/authorize", result.getConfig().getAuthorizationEndpoint());
    assertEquals("https://idp.example.com/oauth2/token", result.getConfig().getTokenEndpoint());
    assertEquals("https://idp.example.com/oauth2/jwks", result.getConfig().getJwksUri());
    assertEquals("https://idp.example.com/oauth2/userinfo", result.getConfig().getUserInfoEndpoint());
    assertEquals("https://idp.example.com/oauth2/logout", result.getConfig().getEndSessionEndpoint());
    assertEquals("client_secret_post", result.getConfig().getTokenEndpointAuthMethod());
    assertEquals(
        java.util.Set.of(
            "authorizationEndpoint",
            "tokenEndpoint",
            "jwksUri",
            "userInfoEndpoint",
            "endSessionEndpoint",
            "tokenEndpointAuthMethod"),
        result.getChanges().stream()
            .map(SsoOidcDiscoveryChange::getField)
            .collect(java.util.stream.Collectors.toSet()));
    SsoOidcDiscoveryChange authChange =
        result.getChanges().stream()
            .filter(c -> "authorizationEndpoint".equals(c.getField()))
            .findFirst()
            .orElseThrow();
    assertNull(authChange.getPreviousValue());
    assertEquals("https://idp.example.com/oauth2/authorize", authChange.getNewValue());
    assertFalse(result.getMessages().stream().anyMatch(m -> m.contains("plain-secret-value")));

    // Persisted and idempotent on a second refresh.
    SsoIdpConfig stored = adaptor.getConfig("okta");
    assertEquals("https://idp.example.com/oauth2/authorize", stored.getAuthorizationEndpoint());
    assertEquals("client_secret_post", stored.getTokenEndpointAuthMethod());

    SsoOidcDiscoveryRefreshResult second = fetching.refreshOidcDiscovery("okta");
    assertEquals(Boolean.FALSE, second.getChanged());
    assertTrue(second.getChanges().isEmpty());
    assertEquals(2, fetches.get());
  }

  @Test
  void oidcDiscoveryRefreshRejectsUnsafeIssuerAndCrossOriginEndpointWithoutFetching() throws Exception {
    adaptor.saveConfig("okta", oidcBody());
    AtomicInteger fetches = new AtomicInteger();
    SsoIdpConfigAdaptor fetching = adaptorWithDiscoveryBody(DISCOVERY_JSON, fetches, 200);

    // Unsafe stored issuer (plain http, non-loopback) is rejected before any fetch.
    Path file = registryFile.get();
    String safeRegistry = Files.readString(file, StandardCharsets.UTF_8);
    Files.writeString(
        file,
        safeRegistry.replace(
            "\"issuer\":\"https://idp.example.com\"", "\"issuer\":\"http://idp.example.com\""),
        StandardCharsets.UTF_8);
    assertThrows(IllegalArgumentException.class, () -> fetching.refreshOidcDiscovery("okta"));
    assertEquals(0, fetches.get(), "unsafe issuer must not be fetched");

    // Embedded credentials in the stored issuer are likewise rejected.
    Files.writeString(
        file,
        safeRegistry.replace(
            "\"issuer\":\"https://idp.example.com\"",
            "\"issuer\":\"https://user:pw@idp.example.com\""),
        StandardCharsets.UTF_8);
    assertThrows(IllegalArgumentException.class, () -> fetching.refreshOidcDiscovery("okta"));
    assertEquals(0, fetches.get());

    // Restore the safe issuer, then serve a cross-origin discovered endpoint: fail closed and
    // leave the stored endpoints untouched.
    Files.writeString(file, safeRegistry, StandardCharsets.UTF_8);
    String crossOrigin =
        DISCOVERY_JSON.replace(
            "\"authorization_endpoint\": \"https://idp.example.com/oauth2/authorize\"",
            "\"authorization_endpoint\": \"https://evil.example.com/oauth2/authorize\"");
    SsoIdpConfigAdaptor crossOriginFetching =
        adaptorWithDiscoveryBody(crossOrigin, fetches, 200);
    WebApplicationException crossOriginEx =
        assertThrows(
            WebApplicationException.class, () -> crossOriginFetching.refreshOidcDiscovery("okta"));
    assertEquals(502, crossOriginEx.getResponse().getStatus());
    assertEquals(1, fetches.get());
    assertNull(adaptor.getConfig("okta").getAuthorizationEndpoint());

    // Plain-http discovered endpoint is unsafe even on the same host.
    String plainHttpEndpoint =
        DISCOVERY_JSON.replace(
            "\"jwks_uri\": \"https://idp.example.com/oauth2/jwks\"",
            "\"jwks_uri\": \"http://idp.example.com/oauth2/jwks\"");
    WebApplicationException httpEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptorWithDiscoveryBody(plainHttpEndpoint, fetches, 200)
                .refreshOidcDiscovery("okta"));
    assertEquals(502, httpEx.getResponse().getStatus());
    assertNull(adaptor.getConfig("okta").getJwksUri());
  }

  @Test
  void oidcDiscoveryRefreshRejectsIssuerMismatchMalformedAndFailedFetches() {
    adaptor.saveConfig("okta", oidcBody());

    String mismatched =
        DISCOVERY_JSON.replace(
            "\"issuer\": \"https://idp.example.com\"",
            "\"issuer\": \"https://other.example.com\"");
    assertEquals(
        502,
        assertThrows(
                WebApplicationException.class,
                () -> adaptorWithDiscoveryBody(mismatched, null, 200).refreshOidcDiscovery("okta"))
            .getResponse()
            .getStatus());

    // Case-distinct issuer path is a different issuer (URL paths are case-sensitive).
    SsoIdpConfig team = oidcBody();
    team.setIssuer("https://idp.example.com/realms/Team");
    adaptor.saveConfig("team", team);
    String caseDistinctIssuer =
        DISCOVERY_JSON.replace(
            "\"issuer\": \"https://idp.example.com\"",
            "\"issuer\": \"https://idp.example.com/realms/team\"");
    assertEquals(
        502,
        assertThrows(
                WebApplicationException.class,
                () ->
                    adaptorWithDiscoveryBody(caseDistinctIssuer, null, 200)
                        .refreshOidcDiscovery("team"))
            .getResponse()
            .getStatus());
    assertNull(adaptor.getConfig("team").getAuthorizationEndpoint());

    assertEquals(
        502,
        assertThrows(
                WebApplicationException.class,
                () -> adaptorWithDiscoveryBody("not-json", null, 200).refreshOidcDiscovery("okta"))
            .getResponse()
            .getStatus());

    String missingJwks =
        DISCOVERY_JSON.replace(
            "\"jwks_uri\": \"https://idp.example.com/oauth2/jwks\",\n", "");
    assertEquals(
        502,
        assertThrows(
                WebApplicationException.class,
                () -> adaptorWithDiscoveryBody(missingJwks, null, 200).refreshOidcDiscovery("okta"))
            .getResponse()
            .getStatus());

    assertEquals(
        502,
        assertThrows(
                WebApplicationException.class,
                () -> adaptorWithDiscoveryBody(DISCOVERY_JSON, null, 302).refreshOidcDiscovery("okta"))
            .getResponse()
            .getStatus());

    SsoIdpConfigAdaptor unreachable =
        adaptorWithFetcher(
            (url, accept) -> {
              throw new IOException("connection refused");
            });
    WebApplicationException ioEx =
        assertThrows(
            WebApplicationException.class, () -> unreachable.refreshOidcDiscovery("okta"));
    assertEquals(502, ioEx.getResponse().getStatus());
    assertTrue(
        !ioEx.getMessage().contains("connection refused"),
        "fetch failure message must not echo exception text");

    // No stored endpoint was changed by any failed refresh.
    SsoIdpConfig stored = adaptor.getConfig("okta");
    assertNull(stored.getAuthorizationEndpoint());
    assertNull(stored.getTokenEndpoint());
    assertNull(stored.getJwksUri());
    assertEquals("auto", stored.getTokenEndpointAuthMethod());
  }

  @Test
  void oidcDiscoveryRefreshPreservesExplicitAuthMethodAndOptionalEndpoints() {
    SsoIdpConfig explicit = oidcBody();
    explicit.setTokenEndpointAuthMethod("client_secret_basic");
    explicit.setUserInfoEndpoint("https://idp.example.com/custom/userinfo");
    adaptor.saveConfig("okta", explicit);

    String withoutOptional =
        """
        {
          "issuer": "https://idp.example.com",
          "authorization_endpoint": "https://idp.example.com/oauth2/authorize",
          "token_endpoint": "https://idp.example.com/oauth2/token",
          "jwks_uri": "https://idp.example.com/oauth2/jwks",
          "token_endpoint_auth_methods_supported": ["client_secret_post"]
        }
        """;

    SsoOidcDiscoveryRefreshResult result =
        adaptorWithDiscoveryBody(withoutOptional, null, 200).refreshOidcDiscovery("okta");

    // Explicit basic override wins over discovery; auto is the only value replaced.
    assertEquals("client_secret_basic", result.getConfig().getTokenEndpointAuthMethod());
    assertTrue(
        result.getChanges().stream()
            .noneMatch(c -> "tokenEndpointAuthMethod".equals(c.getField())));
    // Absent optional endpoints keep the stored values.
    assertEquals(
        "https://idp.example.com/custom/userinfo", result.getConfig().getUserInfoEndpoint());
    assertTrue(
        result.getChanges().stream().noneMatch(c -> "userInfoEndpoint".equals(c.getField())));
    assertNull(result.getConfig().getEndSessionEndpoint());

    // Auto with a discovery document advertising no supported method keeps auto.
    adaptor.saveConfig("azure", oidcBody());
    String unsupported =
        """
        {
          "issuer": "https://idp.example.com",
          "authorization_endpoint": "https://idp.example.com/oauth2/authorize",
          "token_endpoint": "https://idp.example.com/oauth2/token",
          "jwks_uri": "https://idp.example.com/oauth2/jwks",
          "token_endpoint_auth_methods_supported": ["private_key_jwt"]
        }
        """;
    SsoOidcDiscoveryRefreshResult unsupportedResult =
        adaptorWithDiscoveryBody(unsupported, null, 200).refreshOidcDiscovery("azure");
    assertEquals("auto", unsupportedResult.getConfig().getTokenEndpointAuthMethod());
    assertTrue(
        unsupportedResult.getChanges().stream()
            .noneMatch(c -> "tokenEndpointAuthMethod".equals(c.getField())));
  }

  @Test
  void oidcDiscoveryRefreshSelectsPrivateKeyJwtWhenOnlyAdvertisedAndPairConfigured()
      throws Exception {
    // #9361: with a complete SP signing keypair stored, an IdP advertising only
    // private_key_jwt selects it from discovery (explicit=false, re-derived next refresh).
    var material = SsoSamlTestSupport.newKeyMaterial();
    SsoIdpConfig body = oidcBody();
    body.setClientSecret(null);
    body.setSigningCertificate(material.certificatePem());
    body.setSigningPrivateKey(material.privateKeyPkcs8Pem());
    adaptor.saveConfig("azure", body);

    String pkjwtOnly =
        """
        {
          "issuer": "https://idp.example.com",
          "authorization_endpoint": "https://idp.example.com/oauth2/authorize",
          "token_endpoint": "https://idp.example.com/oauth2/token",
          "jwks_uri": "https://idp.example.com/oauth2/jwks",
          "token_endpoint_auth_methods_supported": ["private_key_jwt"]
        }
        """;
    SsoOidcDiscoveryRefreshResult result =
        adaptorWithDiscoveryBody(pkjwtOnly, null, 200).refreshOidcDiscovery("azure");
    assertEquals("private_key_jwt", result.getConfig().getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, result.getConfig().getTokenEndpointAuthMethodExplicit());
    assertTrue(
        result.getChanges().stream()
            .anyMatch(c -> "tokenEndpointAuthMethod".equals(c.getField())));
  }

  @Test
  void oidcDiscoveryRefreshReDerivesDiscoveredAuthMethodWhenAdvertisedSetChanges() {
    adaptor.saveConfig("okta", oidcBody());
    AtomicReference<String> discovery = new AtomicReference<>(DISCOVERY_JSON);
    SsoIdpConfigAdaptor fetching =
        adaptorWithFetcher(
            (url, accept) ->
                new SsoLiveIdpProbe.FetchOutcome(
                    200, discovery.get().getBytes(StandardCharsets.UTF_8)));

    // AUTO + discovery advertising post+basic selects post (preferred), as a discovered value.
    SsoOidcDiscoveryRefreshResult first = fetching.refreshOidcDiscovery("okta");
    assertEquals("client_secret_post", first.getConfig().getTokenEndpointAuthMethod());
    assertTrue(
        first.getChanges().stream()
            .anyMatch(c -> "tokenEndpointAuthMethod".equals(c.getField())));
    assertTrue(
        first.getMessages().stream().anyMatch(m -> m.contains("selected from discovery")));
    assertFalse(
        first.getMessages().stream()
            .anyMatch(m -> m.contains("Explicit token endpoint auth method preserved")));
    assertEquals("client_secret_post", adaptor.getConfig("okta").getTokenEndpointAuthMethod());

    // The IdP drops client_secret_post: the next refresh must adapt to basic instead of
    // freezing the discovery-derived post as if it were administrator-explicit (#9273).
    discovery.set(
        DISCOVERY_JSON.replace(
            "[\"client_secret_basic\", \"client_secret_post\"]", "[\"client_secret_basic\"]"));
    SsoOidcDiscoveryRefreshResult second = fetching.refreshOidcDiscovery("okta");
    assertEquals("client_secret_basic", second.getConfig().getTokenEndpointAuthMethod());
    SsoOidcDiscoveryChange authChange =
        second.getChanges().stream()
            .filter(c -> "tokenEndpointAuthMethod".equals(c.getField()))
            .findFirst()
            .orElseThrow();
    assertEquals("client_secret_post", authChange.getPreviousValue());
    assertEquals("client_secret_basic", authChange.getNewValue());
    assertFalse(
        second.getMessages().stream()
            .anyMatch(m -> m.contains("Explicit token endpoint auth method preserved")));
    assertEquals("client_secret_basic", adaptor.getConfig("okta").getTokenEndpointAuthMethod());

    // Idempotent once adapted.
    SsoOidcDiscoveryRefreshResult third = fetching.refreshOidcDiscovery("okta");
    assertEquals(Boolean.FALSE, third.getChanged());
    assertEquals("client_secret_basic", third.getConfig().getTokenEndpointAuthMethod());
  }

  @Test
  void oidcDiscoveryRefreshPreservesGenuinelyExplicitAuthMethodWhenAdvertisedSetChanges()
      throws Exception {
    // A genuinely explicit post wins even when discovery becomes basic-only.
    SsoIdpConfig explicitPost = oidcBody();
    explicitPost.setTokenEndpointAuthMethod("client_secret_post");
    adaptor.saveConfig("okta", explicitPost);
    String basicOnly =
        DISCOVERY_JSON.replace(
            "[\"client_secret_basic\", \"client_secret_post\"]", "[\"client_secret_basic\"]");
    SsoOidcDiscoveryRefreshResult explicitResult =
        adaptorWithDiscoveryBody(basicOnly, null, 200).refreshOidcDiscovery("okta");
    assertEquals("client_secret_post", explicitResult.getConfig().getTokenEndpointAuthMethod());
    assertTrue(
        explicitResult.getChanges().stream()
            .noneMatch(c -> "tokenEndpointAuthMethod".equals(c.getField())));
    assertTrue(
        explicitResult.getMessages().stream()
            .anyMatch(
                m ->
                    m.contains(
                        "Explicit token endpoint auth method preserved: client_secret_post")));

    // A legacy registry entry (written before provenance was recorded, so no provenance
    // field) with an explicit basic value is still preserved: pre-provenance non-auto values
    // predate discovery persistence and must not be re-derived.
    SsoIdpConfig legacyExplicit = oidcBody();
    legacyExplicit.setTokenEndpointAuthMethod("client_secret_basic");
    adaptor.saveConfig("legacy", legacyExplicit);
    Path file = registryFile.get();
    String registry = Files.readString(file, StandardCharsets.UTF_8);
    String stripped =
        registry.replace("\"tokenEndpointAuthMethodExplicit\":true,", "");
    assertFalse(stripped.equals(registry), "provenance field must have been stripped");
    assertFalse(stripped.contains("\"tokenEndpointAuthMethodExplicit\":true"));
    Files.writeString(file, stripped, StandardCharsets.UTF_8);
    SsoOidcDiscoveryRefreshResult legacyResult =
        adaptorWithDiscoveryBody(DISCOVERY_JSON, null, 200).refreshOidcDiscovery("legacy");
    assertEquals("client_secret_basic", legacyResult.getConfig().getTokenEndpointAuthMethod());
    assertTrue(
        legacyResult.getChanges().stream()
            .noneMatch(c -> "tokenEndpointAuthMethod".equals(c.getField())));
    assertTrue(
        legacyResult.getMessages().stream()
            .anyMatch(
                m ->
                    m.contains(
                        "Explicit token endpoint auth method preserved: client_secret_basic")));
  }

  @Test
  void adminSaveRoundTripPreservesDiscoveryAuthMethodProvenance() throws Exception {
    adaptor.saveConfig("okta", oidcBody());
    AtomicReference<String> discovery = new AtomicReference<>(DISCOVERY_JSON);
    SsoIdpConfigAdaptor fetching =
        adaptorWithFetcher(
            (url, accept) ->
                new SsoLiveIdpProbe.FetchOutcome(
                    200, discovery.get().getBytes(StandardCharsets.UTF_8)));

    // Discovery selects client_secret_post and stores it as discovery-derived (explicit=false).
    SsoOidcDiscoveryRefreshResult refreshed = fetching.refreshOidcDiscovery("okta");
    assertEquals("client_secret_post", refreshed.getConfig().getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, refreshed.getConfig().getTokenEndpointAuthMethodExplicit());

    // Ordinary Admin UI save (#9332): the editor loads the wire DTO, changes only an unrelated
    // field (display name), and saves the form back with the auth method untouched.
    SsoIdpConfig wire = adaptor.getConfig("okta");
    assertEquals("client_secret_post", wire.getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, wire.getTokenEndpointAuthMethodExplicit());
    wire.setDisplayName("Renamed Okta");
    SsoIdpConfig saved = adaptor.saveConfig("okta", wire);
    assertEquals("client_secret_post", saved.getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, saved.getTokenEndpointAuthMethodExplicit());
    String registry = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(
        registry.contains("\"tokenEndpointAuthMethodExplicit\":false"), registry);
    assertFalse(registry.contains("\"tokenEndpointAuthMethodExplicit\":true"), registry);

    // The IdP later drops client_secret_post: refresh adapts instead of freezing post.
    discovery.set(
        DISCOVERY_JSON.replace(
            "[\"client_secret_basic\", \"client_secret_post\"]", "[\"client_secret_basic\"]"));
    SsoOidcDiscoveryRefreshResult adapted = fetching.refreshOidcDiscovery("okta");
    assertEquals("client_secret_basic", adapted.getConfig().getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, adapted.getConfig().getTokenEndpointAuthMethodExplicit());
    assertFalse(
        adapted.getMessages().stream()
            .anyMatch(m -> m.contains("Explicit token endpoint auth method preserved")));
  }

  @Test
  void explicitAuthMethodFlagOnWireRoundTripsAndLegacyClientsDefaultToExplicit() {
    adaptor.saveConfig("okta", oidcBody());

    // Operator selects an explicit basic override in the UI: explicit=true with basic.
    SsoIdpConfig wire = adaptor.getConfig("okta");
    wire.setTokenEndpointAuthMethod("client_secret_basic");
    wire.setTokenEndpointAuthMethodExplicit(true);
    SsoIdpConfig saved = adaptor.saveConfig("okta", wire);
    assertEquals("client_secret_basic", saved.getTokenEndpointAuthMethod());
    assertEquals(Boolean.TRUE, saved.getTokenEndpointAuthMethodExplicit());

    // The explicit override survives a discovery refresh advertising post only.
    String postOnly =
        DISCOVERY_JSON.replace(
            "[\"client_secret_basic\", \"client_secret_post\"]", "[\"client_secret_post\"]");
    SsoOidcDiscoveryRefreshResult kept =
        adaptorWithDiscoveryBody(postOnly, null, 200).refreshOidcDiscovery("okta");
    assertEquals("client_secret_basic", kept.getConfig().getTokenEndpointAuthMethod());
    assertTrue(
        kept.getMessages().stream()
            .anyMatch(
                m -> m.contains("Explicit token endpoint auth method preserved: client_secret_basic")));

    // Legacy client omitting the provenance flag: a non-auto value stays explicit.
    SsoIdpConfig legacy = oidcBody();
    legacy.setTokenEndpointAuthMethod("client_secret_post");
    SsoIdpConfig legacySaved = adaptor.saveConfig("legacy", legacy);
    assertEquals("client_secret_post", legacySaved.getTokenEndpointAuthMethod());
    assertEquals(Boolean.TRUE, legacySaved.getTokenEndpointAuthMethodExplicit());

    // Automatic is never explicit, even when a client sends explicit=true.
    SsoIdpConfig autoFlag = oidcBody();
    autoFlag.setTokenEndpointAuthMethod("auto");
    autoFlag.setTokenEndpointAuthMethodExplicit(true);
    SsoIdpConfig autoSaved = adaptor.saveConfig("auto-flag", autoFlag);
    assertEquals("auto", autoSaved.getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, autoSaved.getTokenEndpointAuthMethodExplicit());

    // Switching an explicit override back to Automatic clears the provenance.
    SsoIdpConfig demoted = adaptor.getConfig("okta");
    demoted.setTokenEndpointAuthMethod("auto");
    demoted.setTokenEndpointAuthMethodExplicit(false);
    SsoIdpConfig demotedSaved = adaptor.saveConfig("okta", demoted);
    assertEquals("auto", demotedSaved.getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, demotedSaved.getTokenEndpointAuthMethodExplicit());
  }

  @Test
  void oidcDiscoveryRefreshRejectsStoredIssuerChangedDuringFetch() throws Exception {
    SsoIdpConfig initial = oidcBody();
    initial.setIssuer("https://idp.example.com/realms/Team");
    adaptor.saveConfig("okta", initial);
    // Simulate a concurrent save changing the stored issuer while discovery is in flight:
    // the fetcher rewrites the registry to a case-distinct issuer path (URL paths are
    // case-sensitive) before returning the discovery document for the old issuer.
    AtomicInteger fetches = new AtomicInteger();
    String discoveryForTeam =
        DISCOVERY_JSON.replace(
            "\"issuer\": \"https://idp.example.com\"",
            "\"issuer\": \"https://idp.example.com/realms/Team\"");
    SsoIdpConfigAdaptor racing =
        adaptorWithFetcher(
            (url, accept) -> {
              fetches.incrementAndGet();
              try {
                Path file = registryFile.get();
                String current = Files.readString(file, StandardCharsets.UTF_8);
                Files.writeString(
                    file,
                    current.replace(
                        "\"issuer\":\"https://idp.example.com/realms/Team\"",
                        "\"issuer\":\"https://idp.example.com/realms/team\""),
                    StandardCharsets.UTF_8);
              } catch (IOException e) {
                throw new IllegalStateException(e);
              }
              return new SsoLiveIdpProbe.FetchOutcome(
                  200, discoveryForTeam.getBytes(StandardCharsets.UTF_8));
            });

    WebApplicationException conflict =
        assertThrows(WebApplicationException.class, () -> racing.refreshOidcDiscovery("okta"));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals(1, fetches.get(), "discovery fetch should have run");
    SsoIdpConfig stored = adaptor.getConfig("okta");
    assertEquals("https://idp.example.com/realms/team", stored.getIssuer());
    assertNull(stored.getAuthorizationEndpoint());
    assertNull(stored.getTokenEndpoint());
    assertNull(stored.getJwksUri());
  }

  @Test
  void oidcDiscoveryRefreshRejectsSamlAndMissingProviders() {
    adaptor.saveConfig("adfs", samlBody());
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.refreshOidcDiscovery("adfs"));
    assertTrue(ex.getMessage().contains("OIDC"), ex.getMessage());
    assertNull(adaptor.refreshOidcDiscovery("missing"));
  }
  @Test
  void roleSyncModeAuthoritativeRoundTripsForBothProtocols() throws Exception {
    // #9316: AUTHORITATIVE persists verbatim for OIDC and SAML and is written to the registry.
    SsoIdpConfig oidc = oidcBody();
    oidc.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    assertEquals(
        SsoRoleSyncMode.AUTHORITATIVE, adaptor.saveConfig("okta", oidc).getRoleSyncMode());

    SsoIdpConfig saml = samlBody();
    saml.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    assertEquals(
        SsoRoleSyncMode.AUTHORITATIVE, adaptor.saveConfig("adfs", saml).getRoleSyncMode());

    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertTrue(fileText.contains("\"roleSyncMode\":\"AUTHORITATIVE\""), fileText);

    SsoIdpConfigAdaptor reloaded =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    assertEquals(SsoRoleSyncMode.AUTHORITATIVE, reloaded.getConfig("okta").getRoleSyncMode());
    assertEquals(SsoRoleSyncMode.AUTHORITATIVE, reloaded.getConfig("adfs").getRoleSyncMode());
  }

  @Test
  void roleSyncModeDefaultsToAdditiveWhenAbsentAndForLegacyRegistry() throws Exception {
    // #9316: a save without the field means ADDITIVE (historical behavior), an unknown
    // stored value falls back to ADDITIVE, and pre-#9316 registry entries parse as ADDITIVE.
    assertEquals(SsoRoleSyncMode.ADDITIVE, adaptor.saveConfig("okta", oidcBody()).getRoleSyncMode());

    String legacy =
        "{\"providers\":{\"adfs\":{\"displayName\":\"adfs\",\"type\":\"SAML\","
            + "\"enabled\":true,\"policy\":\"HYBRID\",\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\",\"idpCertificate\":\"MIICertIdp\"}}}";
    assertEquals(
        SsoRoleSyncMode.ADDITIVE,
        SsoIdpConfigAdaptor.parseRegistryText(legacy).get("adfs").roleSyncMode());

    String unknown =
        "{\"providers\":{\"adfs\":{\"displayName\":\"adfs\",\"type\":\"SAML\","
            + "\"enabled\":true,\"roleSyncMode\":\"SOMETHING_ELSE\","
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\",\"idpCertificate\":\"MIICertIdp\"}}}";
    assertEquals(
        SsoRoleSyncMode.ADDITIVE,
        SsoIdpConfigAdaptor.parseRegistryText(unknown).get("adfs").roleSyncMode());
  }

  @Test
  void stableAttributeRoundTripsForSamlOnlyAndDefaultsBlank() throws Exception {
    // #9422: the configured stable account-selection attribute persists for SAML providers
    // and defaults to blank (historical NameID mapping). OIDC saves drop it as SAML-only.
    SsoIdpConfig saml = samlBody();
    saml.setStableAttribute("  uid  ");
    SsoIdpConfig stored = adaptor.saveConfig("adfs", saml);
    assertEquals("uid", stored.getStableAttribute());
    assertEquals("uid", stored.effectiveStableAttribute());

    SsoIdpConfigAdaptor reloaded =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    assertEquals("uid", reloaded.getConfig("adfs").getStableAttribute());
    assertEquals("uid", reloaded.getConfig("adfs").effectiveStableAttribute());

    // Omitted on update keeps the stored value so existing Admin UI saves (which do not send
    // the field yet) cannot silently clear it; an explicit blank clears it.
    assertEquals("uid", adaptor.saveConfig("adfs", samlBody()).getStableAttribute());
    SsoIdpConfig clear = samlBody();
    clear.setStableAttribute("");
    assertNull(adaptor.saveConfig("adfs", clear).getStableAttribute());
    assertNull(adaptor.getConfig("adfs").getStableAttribute());

    SsoIdpConfig plain = adaptor.saveConfig("plain", samlBody());
    assertNull(plain.getStableAttribute());
    assertNull(plain.effectiveStableAttribute());

    SsoIdpConfig oidc = oidcBody();
    oidc.setStableAttribute("uid");
    SsoIdpConfig savedOidc = adaptor.saveConfig("okta", oidc);
    assertNull(savedOidc.getStableAttribute(), "stableAttribute is SAML-only");
    assertNull(
        SsoIdpConfigAdaptor.parseRegistryText(
                Files.readString(registryFile.get(), StandardCharsets.UTF_8))
            .get("okta")
            .stableAttribute());
  }

  @Test
  void transientNameIdFormatFollowsEffectiveStableAttributeOnUpdate() {
    // #9416: the transient gate judges the effective post-save stable attribute, so the
    // #9422 three-state update semantics apply to the combination: an omitted stable
    // attribute keeps the stored selector (transient stays valid), while an explicit
    // blank clears it and a transient save in the same update is rejected.
    SsoIdpConfig create = samlBody();
    create.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT);
    create.setStableAttribute("uid");
    assertEquals(
        SsoIdpConfig.NAMEID_FORMAT_TRANSIENT,
        adaptor.saveConfig("corp", create).getNameIdFormat());

    SsoIdpConfig omitted = samlBody();
    omitted.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT);
    SsoIdpConfig kept = adaptor.saveConfig("corp", omitted);
    assertEquals("uid", kept.getStableAttribute(), "omitted stableAttribute keeps stored");
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT, kept.getNameIdFormat());

    SsoIdpConfig clearing = samlBody();
    clearing.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT);
    clearing.setStableAttribute("");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("corp", clearing));
    assertTrue(ex.getMessage().contains("stableAttribute"), ex.getMessage());
    SsoIdpConfig untouched = adaptor.getConfig("corp");
    assertEquals("uid", untouched.getStableAttribute(), "rejected save must not persist");
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_TRANSIENT, untouched.getNameIdFormat());

    // Clearing the stable attribute together with leaving transient is fine.
    SsoIdpConfig clearedWithPersistent = samlBody();
    clearedWithPersistent.setNameIdFormat(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT);
    clearedWithPersistent.setStableAttribute("");
    SsoIdpConfig cleared = adaptor.saveConfig("corp", clearedWithPersistent);
    assertNull(cleared.getStableAttribute());
    assertEquals(SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, cleared.getNameIdFormat());
  }

  @Test
  void stableAttributeRejectsEmailAttributesAndInvalidNames() {
    // #9422: email attributes never select a CMS user, so none of the standard email
    // attribute names (case-insensitive) can be configured as the stable attribute.
    String[] emailAttributes = {
      "email",
      "mail",
      "EMAIL",
      "urn:oid:0.9.2342.19200300.100.1.3",
      "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"
    };
    for (String email : emailAttributes) {
      SsoIdpConfig body = samlBody();
      body.setStableAttribute(email);
      IllegalArgumentException ex =
          assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad", body), email);
      assertTrue(ex.getMessage().contains("stableAttribute"), email + " -> " + ex.getMessage());
      assertTrue(ex.getMessage().contains("email attribute"), email + " -> " + ex.getMessage());
    }
    assertNull(adaptor.getConfig("bad"), "rejected saves must not persist");

    SsoIdpConfig spaced = samlBody();
    spaced.setStableAttribute("u id");
    IllegalArgumentException spacedEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad", spaced));
    assertTrue(spacedEx.getMessage().contains("stableAttribute"), spacedEx.getMessage());

    SsoIdpConfig overlong = samlBody();
    overlong.setStableAttribute("a".repeat(257));
    IllegalArgumentException longEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveConfig("bad", overlong));
    assertTrue(longEx.getMessage().contains("stableAttribute"), longEx.getMessage());
    assertNull(adaptor.getConfig("bad"), "rejected saves must not persist");
  }

  @Test
  void testConfigFlagsStoredEmailStableAttribute() throws Exception {
    // #9422: a legacy/hand-edited registry entry naming an email attribute as the stable
    // selector must be flagged by testConfig instead of reported complete.
    Files.createDirectories(registryFile.get().getParent());
    Files.writeString(
        registryFile.get(),
        "{\"providers\":{\"legacy-email-stable\":{\"type\":\"SAML\",\"enabled\":true,"
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"stableAttribute\":\"email\"}}}",
        StandardCharsets.UTF_8);

    SsoIdpConfigTestResult result = adaptor.testConfig("legacy-email-stable");
    assertEquals(Boolean.FALSE, result.getValid());
    assertTrue(
        result.getMessages().stream()
            .anyMatch(m -> m.contains("stableAttribute") && m.contains("email attribute")),
        String.valueOf(result.getMessages()));
  }

  @Test
  void metadataImportPreservesStableAttribute() throws Exception {
    // #9422: SAML metadata import rewrites metadata-derived fields only; the configured
    // stable account-selection attribute must survive the import untouched.
    SsoIdpConfig saml = samlBody();
    saml.setStableAttribute("employeeNumber");
    adaptor.saveConfig("adfs", saml);
    var key = SsoSamlTestSupport.newKeyMaterial();

    SsoIdpConfig updated =
        adaptor.importSamlMetadata(
            "adfs", metadataXml(key.certificateBase64(), key.certificateBase64()));

    assertEquals("employeeNumber", updated.getStableAttribute());
    assertEquals("employeeNumber", adaptor.getConfig("adfs").getStableAttribute());
  }

  @Test
  void metadataImportPreservesRoleSyncMode() throws Exception {
    // #9316: SAML metadata import/refresh rewrites metadata fields only; the stored role
    // sync mode must survive the import untouched.
    SsoIdpConfig saml = samlBody();
    saml.setRoleSyncMode(SsoRoleSyncMode.AUTHORITATIVE);
    adaptor.saveConfig("adfs", saml);
    var key = SsoSamlTestSupport.newKeyMaterial();

    SsoIdpConfig updated =
        adaptor.importSamlMetadata(
            "adfs", metadataXml(key.certificateBase64(), key.certificateBase64()));

    assertEquals(SsoRoleSyncMode.AUTHORITATIVE, updated.getRoleSyncMode());
    assertEquals(SsoRoleSyncMode.AUTHORITATIVE, adaptor.getConfig("adfs").getRoleSyncMode());
  }

}
