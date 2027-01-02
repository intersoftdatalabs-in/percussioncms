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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.auditlog.AuditModule;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.rest.scim.ScimException;
import com.percussion.rest.scim.ScimScopes;
import com.percussion.rest.scim.ScimTokenCreateRequest;
import com.percussion.rest.scim.ScimTokenPrincipal;
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.rest.scim.ScimTokenRotateRequest;
import com.percussion.rest.scim.ScimTokenUpdateRequest;
import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.rest.sso.SsoProviderType;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Structured security audit logging for SSO configuration, account linking, and SCIM admin
 * mutations (#9238, parent #8977): every mutation emits a {@code PSSystemAuditLogger} event with
 * actor/target/redacted detail, and raw secrets, tokens, and subjects never appear in records.
 */
@Tag("UnitTest")
class SsoScimAuditLoggingTest {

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

  private ConcurrentMemoryAuditLogRepository auditRepo;
  private AtomicReference<Path> idpRegistry;
  private SsoIdpConfigAdaptor idpAdaptor;

  @BeforeEach
  void setUpAuditCapture() {
    auditRepo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(auditRepo));
    idpRegistry = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    idpAdaptor = new SsoIdpConfigAdaptor(idpRegistry::get, () -> true, FAKE_CIPHER);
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

  private static String recordText(AuditRecord record) {
    return record.formattedLine()
        + " "
        + record.userMessage()
        + " "
        + record.logMessage()
        + " "
        + record.attributes();
  }

  private void assertNoRecordContains(String needle) {
    for (AuditRecord record : auditRepo.findAll()) {
      assertFalse(
          recordText(record).contains(needle),
          "audit record leaked sensitive value: " + record.code().qualifiedCode());
    }
  }

  private static SsoIdpConfig oidcBody(String clientSecret) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setIssuer("https://idp.example.com");
    body.setClientId("percussion-cms");
    body.setClientSecret(clientSecret);
    body.setEnabled(true);
    body.setPolicy(SsoLoginPolicy.SSO_ONLY);
    body.setBreakGlassLocalAdminEnabled(false);
    body.setJitProvisioningEnabled(true);
    body.setClaimRoleMappings(List.of(new ClaimRoleMapping("groups", "qa-editors", "Editor")));
    return body;
  }

  @Test
  void ssoConfigCreateUpdateSecretRotationAndDeleteEmitRedactedEvents() {
    idpAdaptor.saveConfig("corp", oidcBody("plain-secret-value-9238"));

    List<AuditRecord> created = recordsWithCode("SSO-2001");
    assertEquals(1, created.size());
    assertEquals(AuditModule.SSO, created.get(0).code().module());
    assertEquals("corp", created.get(0).target().orElseThrow());
    assertTrue(created.get(0).attributes().get("detail").contains("type=OIDC"));
    assertTrue(created.get(0).attributes().get("detail").contains("policy=SSO_ONLY"));
    assertTrue(created.get(0).attributes().get("detail").contains("breakGlass=false"));
    assertTrue(created.get(0).attributes().get("detail").contains("secretChanged=true"));
    assertTrue(recordsWithCode("SSO-2004").isEmpty(), "initial secret set is not a rotation");

    // Rotation: a newly supplied secret on an existing provider.
    idpAdaptor.saveConfig("corp", oidcBody("rotated-secret-9238"));
    assertEquals(1, recordsWithCode("SSO-2002").size());
    List<AuditRecord> rotated = recordsWithCode("SSO-2004");
    assertEquals(1, rotated.size());
    assertEquals("corp", rotated.get(0).target().orElseThrow());
    assertTrue(rotated.get(0).attributes().get("detail").contains("secretChanged=true"));

    // Blank secret keeps the stored ciphertext: config update only, no rotation event.
    SsoIdpConfig keepSecret = oidcBody("");
    idpAdaptor.saveConfig("corp", keepSecret);
    assertEquals(2, recordsWithCode("SSO-2002").size());
    assertEquals(1, recordsWithCode("SSO-2004").size());

    idpAdaptor.deleteConfig("corp");
    List<AuditRecord> deleted = recordsWithCode("SSO-2003");
    assertEquals(1, deleted.size());
    assertEquals("corp", deleted.get(0).target().orElseThrow());
    assertTrue(deleted.get(0).attributes().get("detail").contains("type=OIDC"));

    assertNoRecordContains("plain-secret-value-9238");
    assertNoRecordContains("rotated-secret-9238");
  }

  @Test
  void keypairPromotionEmitsRedactedEventPerPromotedPair() {
    SsoIdpConfig oidc = oidcBody("plain-secret-value-9799");
    oidc.setSecondarySigningCertificate("MIICertNextSigning");
    // Placeholder fixture value: proves the audit record never carries staged or promoted
    // private-key material.
    oidc.setSecondarySigningPrivateKey("next-signing-key-9799");
    idpAdaptor.saveConfig("oidc-corp", oidc);

    idpAdaptor.promoteSigningKeypair("oidc-corp");

    List<AuditRecord> signing = recordsWithCode("SSO-2013");
    assertEquals(1, signing.size());
    assertEquals(AuditModule.SSO, signing.get(0).code().module());
    assertEquals("oidc-corp", signing.get(0).target().orElseThrow());
    String signingDetail = signing.get(0).attributes().get("detail");
    assertTrue(signingDetail.contains("type=OIDC"));
    assertTrue(signingDetail.contains("keypair=signing"));
    assertNoRecordContains("next-signing-key-9799");

    SsoIdpConfig saml = new SsoIdpConfig();
    saml.setType(SsoProviderType.SAML);
    saml.setEntityId("https://idp.example.com/saml");
    saml.setSsoServiceUrl("https://idp.example.com/saml/sso");
    saml.setIdpCertificate("MIICertIdp");
    saml.setSecondaryEncryptionCertificate("MIICertNextEncryption");
    // Placeholder fixture value: proves the audit record never carries staged or promoted
    // private-key material.
    saml.setSecondaryEncryptionPrivateKey("next-encryption-key-9799");
    idpAdaptor.saveConfig("saml-corp", saml);

    idpAdaptor.promoteEncryptionKeypair("saml-corp");

    List<AuditRecord> promotions = recordsWithCode("SSO-2013");
    assertEquals(2, promotions.size());
    // #9870: do not select by position. The repository snapshot order is not insertion order
    // (ConcurrentHashMap backing store), so the second SSO-2013 record is not reliably at
    // index 1. Assert the exact promoted-target set and select the SAML record by target.
    assertEquals(
        Set.of("oidc-corp", "saml-corp"),
        Set.copyOf(promotions.stream().map(r -> r.target().orElseThrow()).toList()));
    AuditRecord promoted =
        promotions.stream()
            .filter(r -> "saml-corp".equals(r.target().orElseThrow()))
            .findFirst()
            .orElseThrow();
    assertEquals("saml-corp", promoted.target().orElseThrow());
    String encryptionDetail = promoted.attributes().get("detail");
    assertTrue(encryptionDetail.contains("type=SAML"));
    assertTrue(encryptionDetail.contains("keypair=encryption"));
    assertNoRecordContains("next-encryption-key-9799");
  }

  @Test
  void accountLinkAndUnlinkEmitDigestOnlyEvents() {
    SsoAccountLinkService links =
        new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));

    links.link("corp", "OIDC", "sub-sensitive-9238", "alice");
    List<AuditRecord> linked = recordsWithCode("SSO-2005");
    assertEquals(1, linked.size());
    assertEquals("alice", linked.get(0).actor().orElseThrow());
    assertEquals("alice", linked.get(0).target().orElseThrow());
    String detail = linked.get(0).attributes().get("detail");
    assertTrue(detail.contains("provider=corp"));
    assertTrue(detail.contains("type=OIDC"));
    assertTrue(detail.contains("subjectDigest="));

    // Idempotent re-link mutates nothing and emits nothing.
    links.link("corp", "OIDC", "sub-sensitive-9238", "alice");
    assertEquals(1, recordsWithCode("SSO-2005").size());

    assertTrue(links.unlink("alice", "corp", "sub-sensitive-9238"));
    List<AuditRecord> unlinked = recordsWithCode("SSO-2006");
    assertEquals(1, unlinked.size());
    assertEquals("alice", unlinked.get(0).target().orElseThrow());

    // Second unlink removes nothing: no event.
    assertFalse(links.unlink("alice", "corp", "sub-sensitive-9238"));
    assertEquals(1, recordsWithCode("SSO-2006").size());

    assertNoRecordContains("sub-sensitive-9238");
  }

  @Test
  void scimAdminNamedTokenLifecycleEmitsEventsWithoutTokenMaterial() {
    AtomicReference<Path> scimRegistry = new AtomicReference<>(tempDir.resolve("scim.json"));
    AtomicBoolean admin = new AtomicBoolean(true);
    ScimAdminAdaptor scimAdmin = new ScimAdminAdaptor(scimRegistry::get, admin::get);

    scimAdmin.setEnabled(true);
    assertEquals(1, recordsWithCode("SCIM-3001").size());
    assertEquals("scim", recordsWithCode("SCIM-3001").get(0).target().orElseThrow());

    ScimTokenResult issued =
        scimAdmin.createToken(
            new ScimTokenCreateRequest("Okta connector", List.of(ScimScopes.USERS_READ), 30));
    List<AuditRecord> generated = recordsWithCode("SCIM-3003");
    assertEquals(1, generated.size());
    String createdDetail = generated.get(0).attributes().get("detail");
    assertTrue(createdDetail.contains("tokenId=" + issued.getTokenId()));
    assertTrue(createdDetail.contains("name=Okta connector"));
    assertTrue(createdDetail.contains("scopes=[users:read]"));
    assertTrue(createdDetail.contains("expiresAt=" + issued.getExpiresAt()));

    scimAdmin.revokeToken(issued.getTokenId());
    List<AuditRecord> revoked = recordsWithCode("SCIM-3004");
    assertEquals(1, revoked.size());
    String revokedDetail = revoked.get(0).attributes().get("detail");
    assertTrue(revokedDetail.contains("tokenId=" + issued.getTokenId()));
    assertTrue(revokedDetail.contains("name=Okta connector"));

    scimAdmin.setEnabled(false);
    assertEquals(1, recordsWithCode("SCIM-3002").size());

    assertNoRecordContains(issued.getToken());
    assertNoRecordContains(ScimConfigStore.sha256Hex(issued.getToken()));
    for (AuditRecord record : auditRepo.findAll()) {
      assertEquals(AuditModule.SCIM, record.code().module());
    }
  }

  @Test
  void scimTokenUpdateAndRotateEmitRedactedEvents() {
    AtomicReference<Path> scimRegistry = new AtomicReference<>(tempDir.resolve("scim-rotate.json"));
    AtomicBoolean admin = new AtomicBoolean(true);
    ScimAdminAdaptor scimAdmin = new ScimAdminAdaptor(scimRegistry::get, admin::get);

    ScimTokenResult issued =
        scimAdmin.createToken(
            new ScimTokenCreateRequest("Okta connector", List.of(ScimScopes.USERS_READ), 30));

    scimAdmin.updateToken(
        issued.getTokenId(),
        new ScimTokenUpdateRequest(
            "Okta connector renamed",
            List.of(ScimScopes.USERS_READ, ScimScopes.GROUPS_READ),
            10,
            null));
    List<AuditRecord> updated = recordsWithCode("SCIM-3007");
    assertEquals(1, updated.size());
    assertEquals(AuditModule.SCIM, updated.get(0).code().module());
    assertEquals("scim/token/" + issued.getTokenId(), updated.get(0).target().orElseThrow());
    String updateDetail = updated.get(0).attributes().get("detail");
    assertTrue(updateDetail.contains("tokenId=" + issued.getTokenId()));
    assertTrue(updateDetail.contains("name=Okta connector renamed"));
    assertTrue(updateDetail.contains("scopes=[users:read, groups:read]"));
    assertTrue(updateDetail.contains("expiresAt="));

    ScimTokenResult rotated =
        scimAdmin.rotateToken(issued.getTokenId(), new ScimTokenRotateRequest(15, null));
    List<AuditRecord> rotation = recordsWithCode("SCIM-3008");
    assertEquals(1, rotation.size());
    assertEquals(AuditModule.SCIM, rotation.get(0).code().module());
    assertEquals("scim/token/" + issued.getTokenId(), rotation.get(0).target().orElseThrow());
    String rotateDetail = rotation.get(0).attributes().get("detail");
    assertTrue(rotateDetail.contains("tokenId=" + issued.getTokenId()));
    assertTrue(rotateDetail.contains("name=Okta connector renamed"));
    assertTrue(rotateDetail.contains("overlapMinutes=15"));

    assertNoRecordContains(issued.getToken());
    assertNoRecordContains(rotated.getToken());
    assertNoRecordContains(ScimConfigStore.sha256Hex(issued.getToken()));
    assertNoRecordContains(ScimConfigStore.sha256Hex(rotated.getToken()));
  }

  @Test
  void scimDeactivatedUserReactivationEmitsAuditEvent() {
    AtomicReference<Path> scimRegistry = new AtomicReference<>(tempDir.resolve("scim.json"));
    AtomicBoolean admin = new AtomicBoolean(true);
    ScimAdminAdaptor scimAdmin = new ScimAdminAdaptor(scimRegistry::get, admin::get);
    ScimDeactivationStore deactivations =
        new ScimDeactivationStore(
            () -> tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME));
    deactivations.markDeactivated("Alice");

    // The Admin listing is read-only: it must not emit an audit event.
    assertEquals(1, scimAdmin.listDeactivatedUsers().getCount());
    assertTrue(recordsWithCode("SCIM-3104").isEmpty());

    scimAdmin.clearDeactivatedUser("ALICE");
    List<AuditRecord> cleared = recordsWithCode("SCIM-3104");
    assertEquals(1, cleared.size());
    assertEquals(AuditModule.SCIM, cleared.get(0).code().module());
    assertEquals("scim/deactivated-users/alice", cleared.get(0).target().orElseThrow());
    String detail = cleared.get(0).attributes().get("detail");
    assertTrue(detail.contains("userName=alice"));

    // Clearing an already-cleared entry fails 404 and emits nothing further.
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> scimAdmin.clearDeactivatedUser("alice"))
            .getResponse()
            .getStatus());
    assertEquals(1, recordsWithCode("SCIM-3104").size());
    assertTrue(scimAdmin.listDeactivatedUsers().getUsers().isEmpty());
  }

  @Test
  void scimScopeDenialEmitsRedactedAuditEvent() {
    AtomicReference<Path> scimRegistry = new AtomicReference<>(tempDir.resolve("scim-scope.json"));
    ScimProvisioningAdaptor scimProvisioning =
        new ScimProvisioningAdaptor(scimRegistry::get, null, null, null);

    ScimTokenPrincipal readOnly =
        new ScimTokenPrincipal("token-92f3", "Directory auditor", List.of(ScimScopes.USERS_READ));
    scimProvisioning.requireScope(readOnly, ScimScopes.USERS_READ);
    assertTrue(recordsWithCode("SCIM-3006").isEmpty(), "authorized scope emits no denial event");

    ScimException denied =
        assertThrows(
            ScimException.class,
            () -> scimProvisioning.requireScope(readOnly, ScimScopes.USERS_WRITE));
    assertEquals(403, denied.getHttpStatus());

    List<AuditRecord> events = recordsWithCode("SCIM-3006");
    assertEquals(1, events.size());
    assertEquals(AuditModule.SCIM, events.get(0).code().module());
    assertEquals("scim", events.get(0).actor().orElseThrow());
    assertEquals("scim/token/token-92f3", events.get(0).target().orElseThrow());
    String detail = events.get(0).attributes().get("detail");
    assertTrue(detail.contains("tokenId=token-92f3"));
    assertTrue(detail.contains("name=Directory auditor"));
    assertTrue(detail.contains("requiredScope=users:write"));
    assertNoRecordContains("Bearer");
  }
}
