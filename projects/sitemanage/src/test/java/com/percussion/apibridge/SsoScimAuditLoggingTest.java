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
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.rest.sso.SsoProviderType;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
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
  void scimAdminLifecycleEmitsEventsWithoutTokenMaterial() {
    AtomicReference<Path> scimRegistry = new AtomicReference<>(tempDir.resolve("scim.json"));
    AtomicBoolean admin = new AtomicBoolean(true);
    ScimAdminAdaptor scimAdmin = new ScimAdminAdaptor(scimRegistry::get, admin::get);

    scimAdmin.setEnabled(true);
    assertEquals(1, recordsWithCode("SCIM-3001").size());
    assertEquals("scim", recordsWithCode("SCIM-3001").get(0).target().orElseThrow());

    ScimTokenResult issued = scimAdmin.generateToken();
    List<AuditRecord> generated = recordsWithCode("SCIM-3003");
    assertEquals(1, generated.size());
    assertTrue(
        generated.get(0).attributes().get("detail").contains("tokenCreatedAt=" + issued.getCreatedAt()));

    scimAdmin.revokeToken();
    assertEquals(1, recordsWithCode("SCIM-3004").size());
    assertTrue(recordsWithCode("SCIM-3004").get(0).attributes().get("detail").contains("tokenPresent=true"));

    scimAdmin.setEnabled(false);
    assertEquals(1, recordsWithCode("SCIM-3002").size());

    assertNoRecordContains(issued.getToken());
    assertNoRecordContains(ScimConfigStore.sha256Hex(issued.getToken()));
    for (AuditRecord record : auditRepo.findAll()) {
      assertEquals(AuditModule.SCIM, record.code().module());
    }
  }

  @Test
  void scimPreviousTokenRevocationEmitsDedicatedRedactedEvent() {
    AtomicReference<Path> scimRegistry = new AtomicReference<>(tempDir.resolve("scim.json"));
    AtomicBoolean admin = new AtomicBoolean(true);
    ScimAdminAdaptor scimAdmin = new ScimAdminAdaptor(scimRegistry::get, admin::get);

    ScimTokenResult first = scimAdmin.generateToken();
    ScimTokenResult second = scimAdmin.generateToken(null, 60);

    // A non-admin attempt is rejected before any structured audit event is emitted (#9285).
    admin.set(false);
    assertThrows(WebApplicationException.class, scimAdmin::revokePreviousToken);
    assertTrue(recordsWithCode("SCIM-3005").isEmpty(), "forbidden attempt emits no event");

    admin.set(true);
    scimAdmin.revokePreviousToken();

    List<AuditRecord> revoked = recordsWithCode("SCIM-3005");
    assertEquals(1, revoked.size());
    assertEquals("scim", revoked.get(0).target().orElseThrow());
    assertEquals(AuditModule.SCIM, revoked.get(0).code().module());
    assertTrue(
        revoked.get(0).attributes().get("detail").contains("previousTokenPresent=true"));
    assertTrue(
        recordsWithCode("SCIM-3004").isEmpty(),
        "previous-token revocation must not be reported as full token revocation");

    // Repeating the admin action still audits it, now recording that no previous token remained.
    scimAdmin.revokePreviousToken();
    assertEquals(2, recordsWithCode("SCIM-3005").size());
    assertTrue(
        recordsWithCode("SCIM-3005").stream()
            .anyMatch(
                r -> r.attributes().get("detail").contains("previousTokenPresent=false")));

    assertNoRecordContains(first.getToken());
    assertNoRecordContains(second.getToken());
    assertNoRecordContains(ScimConfigStore.sha256Hex(first.getToken()));
    assertNoRecordContains(ScimConfigStore.sha256Hex(second.getToken()));
  }
}
