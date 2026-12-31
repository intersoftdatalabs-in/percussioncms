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

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoIdpConfigBundle;
import com.percussion.rest.sso.SsoIdpConfigImportRequest;
import com.percussion.rest.sso.SsoIdpConfigImportResult;
import com.percussion.rest.sso.SsoIdpConfigImportRow;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import jakarta.ws.rs.WebApplicationException;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpSession;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * SSO IdP configuration bundle export/import (#9568, parent #8977): secret redaction on export,
 * secret preservation on update with redacted placeholders, dry-run non-mutation, atomic reject
 * of invalid applies, and validation via the existing save rules.
 */
@Tag("UnitTest")
class SsoIdpConfigAdaptorBundleTest {

  @TempDir Path tempDir;

  private AtomicReference<Path> registryFile;
  private SsoIdpConfigAdaptor adaptor;
  private final AtomicReference<Boolean> admin = new AtomicReference<>(Boolean.TRUE);

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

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

  @BeforeEach
  void setUp() {
    registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    adaptor = new SsoIdpConfigAdaptor(registryFile::get, admin::get, FAKE_CIPHER);
  }

  private static SsoIdpConfig oidcBody(String displayName) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setId("okta");
    body.setDisplayName(displayName);
    body.setType(SsoProviderType.OIDC);
    body.setIssuer("https://idp.example.com");
    body.setClientId("percussion-cms");
    body.setClientSecret("plain-secret-value");
    return body;
  }

  private static SsoIdpConfig samlBody() {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setId("corp-saml");
    body.setType(SsoProviderType.SAML);
    body.setEntityId("https://idp.example.com/saml");
    body.setSsoServiceUrl("https://idp.example.com/saml/sso");
    body.setIdpCertificate("MIICertIdp");
    body.setSigningCertificate("MIICertSp");
    body.setSigningPrivateKey("sp-signing-private-key-value");
    return body;
  }

  private static SsoIdpConfigImportRequest request(
      Boolean dryRun, SsoIdpConfig... providers) {
    SsoIdpConfigImportRequest req = new SsoIdpConfigImportRequest();
    req.setFormat(SsoIdpConfigBundle.FORMAT);
    req.setSchemaVersion(SsoIdpConfigBundle.SCHEMA_VERSION);
    req.setExportedAt("2026-12-31T00:00:00Z");
    req.setDryRun(dryRun);
    req.setProviders(new ArrayList<>(List.of(providers)));
    return req;
  }

  @Test
  void exportBundleEmitsRedactedPlaceholdersAndNeverSecretValues() throws Exception {
    adaptor.saveConfig("okta", oidcBody("Okta"));
    adaptor.saveConfig("corp-saml", samlBody());

    SsoIdpConfigBundle bundle = adaptor.exportBundle();

    assertEquals(SsoIdpConfigBundle.FORMAT, bundle.getFormat());
    assertEquals(SsoIdpConfigBundle.SCHEMA_VERSION, bundle.getSchemaVersion());
    assertNotNull(bundle.getExportedAt());
    assertEquals(2, bundle.getProviders().size());
    for (SsoIdpConfig provider : bundle.getProviders()) {
      assertNull(provider.getClientSecret(), "export DTO never carries a client secret");
      assertNull(provider.getSigningPrivateKey(), "export DTO never carries a private key");
    }

    String json = bundle.toRedactedJson();
    assertFalse(json.contains("plain-secret-value"), "plaintext client secret leaked to export");
    assertFalse(
        json.contains("sp-signing-private-key-value"), "private key leaked to export");
    assertFalse(json.contains("ENCFAKE:"), "ciphertext leaked to export");

    JsonNode root = MAPPER.readTree(json);
    assertEquals(SsoIdpConfigBundle.FORMAT, root.path("format").asString());
    assertEquals(SsoIdpConfigBundle.SCHEMA_VERSION, root.path("schemaVersion").asString());
    JsonNode providers = root.path("providers");
    assertEquals(2, providers.size());
    JsonNode okta = providers.get(0);
    assertEquals("corp-saml", okta.path("id").asString(), "providers are id-sorted");
    assertEquals(
        SsoIdpConfigBundle.REDACTED,
        okta.path("signingPrivateKey").asString(),
        "configured SP signing key must be a redacted placeholder");
    assertTrue(okta.path("signingPrivateKeyConfigured").asBoolean());
    assertFalse(okta.has("encryptionPrivateKey"), "unconfigured secret stays absent");
    JsonNode oidc = providers.get(1);
    assertEquals("okta", oidc.path("id").asString());
    assertEquals(SsoIdpConfigBundle.REDACTED, oidc.path("clientSecret").asString());
    assertTrue(oidc.path("clientSecretConfigured").asBoolean());
    assertFalse(oidc.has("signingPrivateKey"), "unconfigured secret stays absent");
  }

  @Test
  void exportBundleEmptyRegistryIsEmptyEnvelope() throws Exception {
    SsoIdpConfigBundle bundle = adaptor.exportBundle();
    assertTrue(bundle.getProviders().isEmpty());
    JsonNode root = MAPPER.readTree(bundle.toRedactedJson());
    assertTrue(root.path("providers").isArray());
    assertEquals(0, root.path("providers").size());
  }

  @Test
  void exportAndImportRequireAdmin() {
    admin.set(Boolean.FALSE);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.exportBundle());
    assertEquals(403, ex.getResponse().getStatus());
    WebApplicationException ex2 =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.importBundle(request(true, oidcBody("Okta"))));
    assertEquals(403, ex2.getResponse().getStatus());
  }

  @Test
  void dryRunReportsCreatesUpdatesAndErrorsWithoutMutatingRegistry() throws Exception {
    adaptor.saveConfig("okta", oidcBody("Original"));

    SsoIdpConfig update = oidcBody("Renamed");
    update.setClientSecret(SsoIdpConfigBundle.REDACTED);
    SsoIdpConfig create = new SsoIdpConfig();
    create.setId("new-idp");
    create.setType(SsoProviderType.OIDC);
    create.setIssuer("https://new.example.com");
    create.setClientId("cms");
    create.setClientSecret("new-secret");
    SsoIdpConfig invalid = new SsoIdpConfig();
    invalid.setId("broken");
    invalid.setType(SsoProviderType.OIDC);
    // Missing issuer/clientId and no secret: existing save rules reject it.
    SsoIdpConfigImportRequest req = request(true, update, create, invalid);

    SsoIdpConfigImportResult result = adaptor.importBundle(req);

    assertEquals(Boolean.TRUE, result.getDryRun());
    assertEquals(Boolean.FALSE, result.getApplied());
    assertEquals(1, result.getCreatedCount());
    assertEquals(1, result.getUpdatedCount());
    assertEquals(1, result.getErrorCount());
    assertEquals(0, result.getAppliedCount());
    assertEquals(3, result.getRows().size());
    assertEquals(SsoIdpConfigImportRow.ACTION_UPDATE, result.getRows().get(0).getAction());
    assertTrue(result.getRows().get(0).getSecretPreserved());
    assertEquals(SsoIdpConfigImportRow.ACTION_CREATE, result.getRows().get(1).getAction());
    assertEquals(SsoIdpConfigImportRow.ACTION_ERROR, result.getRows().get(2).getAction());
    assertNotNull(result.getRows().get(2).getError());
    assertEquals(Boolean.FALSE, result.getRows().get(0).getApplied());

    // Dry-run mutated nothing: displayName and secret are untouched, no new provider stored.
    SsoIdpConfig stored = adaptor.getConfig("okta");
    assertEquals("Original", stored.getDisplayName());
    assertNull(adaptor.getConfig("new-idp"));
    assertEquals(
        "plain-secret-value", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());
    assertFalse(
        Files.readString(registryFile.get(), StandardCharsets.UTF_8)
            .contains(SsoIdpConfigBundle.REDACTED));
  }

  @Test
  void applyPreservesStoredSecretWhenRedactedPlaceholderSupplied() throws Exception {
    adaptor.saveConfig("okta", oidcBody("Original"));
    String before = Files.readString(registryFile.get(), StandardCharsets.UTF_8);

    SsoIdpConfig update = oidcBody("Renamed");
    update.setClientSecret(SsoIdpConfigBundle.REDACTED);
    SsoIdpConfigImportResult result = adaptor.importBundle(request(false, update));

    assertEquals(Boolean.FALSE, result.getDryRun());
    assertEquals(Boolean.TRUE, result.getApplied());
    assertEquals(0, result.getErrorCount());
    assertEquals(0, result.getCreatedCount());
    assertEquals(1, result.getUpdatedCount());
    assertEquals(1, result.getAppliedCount());
    SsoIdpConfigImportRow row = result.getRows().get(0);
    assertEquals(SsoIdpConfigImportRow.ACTION_UPDATE, row.getAction());
    assertEquals(Boolean.TRUE, row.getSecretPreserved());
    assertEquals(Boolean.TRUE, row.getApplied());

    SsoIdpConfig stored = adaptor.getConfig("okta");
    assertEquals("Renamed", stored.getDisplayName());
    assertEquals(
        "plain-secret-value",
        adaptor.decryptSecrets("okta").orElseThrow().clientSecret(),
        "stored secret must be preserved, not replaced by the placeholder");
    String after = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(after.contains(SsoIdpConfigBundle.REDACTED));
    assertTrue(before.contains("ENCFAKE:"), "seeded ciphertext expected");
    // The stored ciphertext for the preset secret is unchanged (no re-encryption of placeholder).
    assertTrue(
        after.contains(
            "ENCFAKE:"
                + Base64.getEncoder()
                    .encodeToString("plain-secret-value".getBytes(StandardCharsets.UTF_8))));
  }

  @Test
  void applyPreservesSamlPrivateKeyWhenRedactedPlaceholderSupplied() {
    adaptor.saveConfig("corp-saml", samlBody());

    SsoIdpConfig update = samlBody();
    update.setSigningPrivateKey(SsoIdpConfigBundle.REDACTED);
    update.setEntityId("https://idp.example.com/saml-v2");
    SsoIdpConfigImportResult result = adaptor.importBundle(request(false, update));

    assertEquals(Boolean.TRUE, result.getApplied());
    assertEquals(1, result.getUpdatedCount());
    assertTrue(result.getRows().get(0).getSecretPreserved());
    SsoIdpConfig stored = adaptor.getConfig("corp-saml");
    assertEquals("https://idp.example.com/saml-v2", stored.getEntityId());
    assertEquals(
        "sp-signing-private-key-value",
        adaptor.decryptSecrets("corp-saml").orElseThrow().signingPrivateKey());
  }

  @Test
  void applyRejectsRedactedPlaceholderOnCreateFailClosed() {
    SsoIdpConfig create = oidcBody("New");
    create.setClientSecret(SsoIdpConfigBundle.REDACTED);
    SsoIdpConfigImportRequest req = request(false, create);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importBundle(req));
    assertTrue(ex.getMessage().contains("Import rejected"));
    assertNull(adaptor.getConfig("okta"), "nothing created from a redacted placeholder");
    assertFalse(Files.exists(registryFile.get()), "no registry file written");
  }

  @Test
  void applyRejectsWholeBundleAtomicallyWhenAnyEntryInvalid() {
    adaptor.saveConfig("okta", oidcBody("Original"));
    String before;
    try {
      before = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    } catch (Exception e) {
      throw new AssertionError(e);
    }

    SsoIdpConfig update = oidcBody("Renamed");
    update.setClientSecret(SsoIdpConfigBundle.REDACTED);
    SsoIdpConfig invalid = new SsoIdpConfig();
    invalid.setId("broken");
    invalid.setType(SsoProviderType.OIDC);
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.importBundle(request(false, update, invalid)));
    assertTrue(ex.getMessage().contains("Import rejected"));

    try {
      assertEquals("Original", adaptor.getConfig("okta").getDisplayName());
      assertEquals(before, Files.readString(registryFile.get(), StandardCharsets.UTF_8));
    } catch (Exception e) {
      throw new AssertionError(e);
    }
    assertNull(adaptor.getConfig("broken"));
  }

  @Test
  void applyEncryptsRealSecretsAndNeverStoresPlaintext() throws Exception {
    SsoIdpConfig create = oidcBody("New");
    create.setClientSecret("real-new-secret");
    SsoIdpConfigImportResult result = adaptor.importBundle(request(false, create));

    assertEquals(Boolean.TRUE, result.getApplied());
    assertEquals(1, result.getCreatedCount());
    assertEquals(1, result.getAppliedCount());
    assertEquals(
        "real-new-secret", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());
    String file = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(file.contains("real-new-secret"));
    assertTrue(file.contains("ENCFAKE:"));
  }

  @Test
  void applyUpdatesExistingWithNewSecretWhenSupplied() {
    adaptor.saveConfig("okta", oidcBody("Original"));
    SsoIdpConfig update = oidcBody("Rotated");
    update.setClientSecret("rotated-secret");
    SsoIdpConfigImportResult result = adaptor.importBundle(request(false, update));

    assertEquals(Boolean.TRUE, result.getApplied());
    assertFalse(
        Boolean.TRUE.equals(result.getRows().get(0).getSecretPreserved()),
        "a real secret is not a preserved placeholder");
    assertEquals(
        "rotated-secret", adaptor.decryptSecrets("okta").orElseThrow().clientSecret());
  }

  @Test
  void importRejectsUnsupportedFormatOrSchemaAndMissingProviders() {
    SsoIdpConfigImportRequest badFormat = request(true, oidcBody("Okta"));
    badFormat.setFormat("something-else");
    IllegalArgumentException ex1 =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importBundle(badFormat));
    assertTrue(ex1.getMessage().contains("format"));

    SsoIdpConfigImportRequest badVersion = request(true, oidcBody("Okta"));
    badVersion.setSchemaVersion("99");
    IllegalArgumentException ex2 =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importBundle(badVersion));
    assertTrue(ex2.getMessage().contains("schemaVersion"));

    SsoIdpConfigImportRequest missingProviders = request(true);
    missingProviders.setProviders(null);
    IllegalArgumentException ex3 =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importBundle(missingProviders));
    assertTrue(ex3.getMessage().contains("providers"));
  }

  @Test
  void importRejectsDuplicateIdsAndTypeChange() {
    adaptor.saveConfig("okta", oidcBody("Original"));

    SsoIdpConfig first = oidcBody("First");
    first.setClientSecret(SsoIdpConfigBundle.REDACTED);
    SsoIdpConfig second = oidcBody("Second");
    second.setClientSecret(SsoIdpConfigBundle.REDACTED);
    SsoIdpConfigImportResult duplicate =
        adaptor.importBundle(request(true, first, second));
    assertEquals(1, duplicate.getErrorCount());
    assertEquals(SsoIdpConfigImportRow.ACTION_ERROR, duplicate.getRows().get(1).getAction());
    assertTrue(duplicate.getRows().get(1).getError().contains("Duplicate"));

    SsoIdpConfig typeChange = samlBody();
    typeChange.setId("okta");
    SsoIdpConfigImportResult typeChangeResult =
        adaptor.importBundle(request(true, typeChange));
    assertEquals(1, typeChangeResult.getErrorCount());
    assertEquals(SsoIdpConfigImportRow.ACTION_ERROR, typeChangeResult.getRows().get(0).getAction());
    assertTrue(typeChangeResult.getRows().get(0).getError().contains("type cannot be changed"));
  }

  @Test
  void importRejectsInvalidProviderIdAndMissingType() {
    SsoIdpConfig badId = oidcBody("Bad");
    badId.setId("../evil");
    SsoIdpConfigImportResult badIdResult = adaptor.importBundle(request(true, badId));
    assertEquals(1, badIdResult.getErrorCount());
    assertEquals(SsoIdpConfigImportRow.ACTION_ERROR, badIdResult.getRows().get(0).getAction());

    SsoIdpConfig missingType = oidcBody("NoType");
    missingType.setType(null);
    SsoIdpConfigImportResult missingTypeResult = adaptor.importBundle(request(true, missingType));
    assertEquals(1, missingTypeResult.getErrorCount());
    assertTrue(missingTypeResult.getRows().get(0).getError().contains("type is required"));
  }

  @Test
  void importEmptyProviderListIsNoOp() {
    SsoIdpConfigImportResult dry =
        adaptor.importBundle(new SsoIdpConfigImportRequest(null, null, null, true, List.of()));
    assertEquals(Boolean.TRUE, dry.getDryRun());
    assertEquals(0, dry.getCreatedCount());
    assertEquals(0, dry.getErrorCount());

    SsoIdpConfigImportResult applied =
        adaptor.importBundle(new SsoIdpConfigImportRequest(null, null, null, false, List.of()));
    assertEquals(Boolean.TRUE, applied.getApplied());
    assertEquals(0, applied.getAppliedCount());
    assertFalse(Files.exists(registryFile.get()), "no registry write for an empty bundle");
  }

  /** Adaptor wired with a mock MFA service + fixed session for step-up tests (#9777). */
  private SsoIdpConfigAdaptor stepUpAdaptor(IPSMfaService mfaService, MockHttpSession session) {
    SsoIdpConfigAdaptor stepUp =
        new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    stepUp.setMfaService(mfaService);
    stepUp.setSessionSupplier(() -> session);
    return stepUp;
  }

  @Test
  void bundleApplyRequiresRecentStepUpWhenEnrolledButDryRunIsExempt() {
    // Enrolled admin without recent MFA: the read-only dry-run preview is NOT blocked...
    IPSMfaService gatedMfa = Mockito.mock(IPSMfaService.class);
    MockHttpSession gatedSession = new MockHttpSession();
    Mockito.doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(gatedMfa)
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(gatedSession));
    SsoIdpConfigAdaptor gated = stepUpAdaptor(gatedMfa, gatedSession);

    SsoIdpConfigImportResult preview = gated.importBundle(request(true, oidcBody("Okta")));
    assertEquals(Boolean.TRUE, preview.getDryRun());
    assertEquals(1, preview.getCreatedCount());
    Mockito.verify(gatedMfa, Mockito.never())
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(gatedSession));

    // ...but the apply is blocked before anything is written.
    assertThrows(
        PSStepUpRequiredException.class,
        () -> gated.importBundle(request(false, oidcBody("Okta"))));
    assertNull(adaptor.getConfig("okta"));

    // Satisfied step-up: the apply proceeds.
    IPSMfaService satisfiedMfa = Mockito.mock(IPSMfaService.class);
    MockHttpSession satisfiedSession = new MockHttpSession();
    SsoIdpConfigAdaptor satisfied = stepUpAdaptor(satisfiedMfa, satisfiedSession);
    SsoIdpConfigImportResult applied = satisfied.importBundle(request(false, oidcBody("Okta")));
    assertEquals(Boolean.TRUE, applied.getApplied());
    assertNotNull(adaptor.getConfig("okta"));
    Mockito.verify(satisfiedMfa, Mockito.times(1))
        .requireStepUpIfEnrolled(Mockito.anyString(), Mockito.eq(satisfiedSession));
  }

  @Test
  void importDefaultsToDryRunWhenFlagAbsent() {
    SsoIdpConfigImportRequest req = request(null, oidcBody("Okta"));
    assertTrue(req.isDryRunEnabled());
    SsoIdpConfigImportResult result = adaptor.importBundle(req);
    assertEquals(Boolean.TRUE, result.getDryRun());
    assertEquals(Boolean.FALSE, result.getApplied());
    assertNull(adaptor.getConfig("okta"));
  }
}
