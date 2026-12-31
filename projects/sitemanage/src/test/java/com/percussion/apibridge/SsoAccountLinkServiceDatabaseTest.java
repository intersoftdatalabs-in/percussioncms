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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.services.auth.readiness.PSSsoAccountLinkReadinessInput;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Database-delegate seam of {@link SsoAccountLinkService} (#9706): with a database-backed store
 * installed, link operations delegate to it (shared across nodes), structured audit still fires
 * exactly once per real mutation, the legacy JSON import parses through the resolver, and the
 * readiness snapshot projects storage mode without subjects. The single-arg file constructor
 * keeps the legacy JSON behavior asserted by {@link SsoAccountLinkServiceTest}.
 */
@Tag("UnitTest")
class SsoAccountLinkServiceDatabaseTest {

  @TempDir Path tempDir;

  private ConcurrentMemoryAuditLogRepository auditRepo;
  private Path registryFile;
  private FakeDatabaseStore fake;
  private SsoAccountLinkService service;

  /** In-memory stand-in for {@code PSSsoAccountLinkDao} with the same uniqueness semantics. */
  static final class FakeDatabaseStore implements IPSSsoAccountLinkService {
    private final Map<String, PSSsoLinkedIdentity> byKey = new LinkedHashMap<>();
    private boolean importRecorded;

    private static String key(String providerId, String subject) {
      return providerId.toLowerCase() + "\u0000" + subject;
    }

    @Override
    public Optional<PSSsoLinkedIdentity> findLink(String providerId, String subject) {
      return Optional.ofNullable(byKey.get(key(providerId.trim(), subject.trim())));
    }

    @Override
    public List<PSSsoLinkedIdentity> linksForUser(String userName) {
      return byKey
          .values()
          .stream()
          .filter(l -> l.userName().equalsIgnoreCase(userName.trim()))
          .toList();
    }

    @Override
    public PSSsoLinkedIdentity link(
        String providerId, String providerType, String subject, String userName) {
      String k = key(providerId, subject);
      PSSsoLinkedIdentity existing = byKey.get(k);
      if (existing != null) {
        if (!existing.userName().equalsIgnoreCase(userName)) {
          throw new IllegalStateException(ALREADY_LINKED_TO_OTHER);
        }
        return existing;
      }
      PSSsoLinkedIdentity created =
          new PSSsoLinkedIdentity(providerId, providerType, subject, userName, 1_700_000_000_000L);
      byKey.put(k, created);
      return created;
    }

    @Override
    public boolean unlink(String userName, String providerId, String subject) {
      PSSsoLinkedIdentity existing = byKey.get(key(providerId.trim(), subject.trim()));
      if (existing == null || !existing.userName().equalsIgnoreCase(userName.trim())) {
        return false;
      }
      byKey.remove(key(providerId.trim(), subject.trim()));
      return true;
    }

    @Override
    public boolean isDatabaseBacked() {
      return true;
    }

    @Override
    public int linkCount() {
      return byKey.size();
    }

    @Override
    public boolean isLegacyImportRecorded() {
      return importRecorded;
    }

    @Override
    public boolean importLegacyLinksIfNeeded(List<PSSsoLinkedIdentity> links) {
      if (importRecorded) {
        return false;
      }
      for (PSSsoLinkedIdentity link : links) {
        byKey.putIfAbsent(key(link.providerId(), link.subject()), link);
      }
      importRecorded = true;
      return true;
    }
  }

  @BeforeEach
  void setUp() {
    auditRepo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(auditRepo));
    registryFile = tempDir.resolve("account-links.json");
    fake = new FakeDatabaseStore();
    service = new SsoAccountLinkService(() -> registryFile, () -> fake);
  }

  @AfterEach
  void resetAuditHolder() {
    DefaultAuditLogService.Holder.resetToDefault();
    SsoAccountLinkStoreResolver.resetForTest();
  }

  private List<AuditRecord> recordsWithCode(String qualifiedCode) {
    return auditRepo.findAll().stream()
        .filter(r -> qualifiedCode.equals(r.code().qualifiedCode()))
        .toList();
  }

  @Test
  void delegatesToDatabaseStoreAndNeverTouchesTheRegistryFile() {
    assertTrue(service.isDatabaseBacked());
    assertFalse(service.isLegacyImportRecorded());

    PSSsoLinkedIdentity created = service.link("corp", "OIDC", "sub-1", "alice");
    assertEquals("alice", created.userName());
    assertEquals(List.of(created), service.linksForUser("alice"));
    assertEquals("alice", service.resolveLinkedUserName("CORP", "sub-1").orElseThrow());
    assertEquals(1, service.linkCount());
    assertFalse(Files.exists(registryFile), "database mode must not write the JSON registry");

    assertThrows(
        IllegalStateException.class, () -> service.link("corp", "OIDC", "sub-1", "mallory"));
    assertFalse(service.unlink("mallory", "corp", "sub-1"));
    assertTrue(service.unlink("alice", "corp", "sub-1"));
    assertEquals(0, service.linkCount());
  }

  @Test
  void auditFiresOncePerRealDatabaseMutation() {
    service.link("corp", "OIDC", "sub-sensitive-9706", "alice");
    assertEquals(1, recordsWithCode("SSO-2005").size());

    // Idempotent re-link: no mutation, no second event (file-mode parity).
    service.link("corp", "OIDC", "sub-sensitive-9706", "alice");
    assertEquals(1, recordsWithCode("SSO-2005").size());

    assertTrue(service.unlink("alice", "corp", "sub-sensitive-9706"));
    assertEquals(1, recordsWithCode("SSO-2006").size());
    assertFalse(service.unlink("alice", "corp", "sub-sensitive-9706"));
    assertEquals(1, recordsWithCode("SSO-2006").size());

    for (AuditRecord record : auditRepo.findAll()) {
      assertFalse(
          record.formattedLine().contains("sub-sensitive-9706"),
          "audit leaked the raw subject: " + record.formattedLine());
    }
  }

  @Test
  void legacyRegistryImportsThroughTheResolverExactlyOnce() throws Exception {
    Files.writeString(
        registryFile,
        "{\"links\":["
            + "{\"providerId\":\"corp\",\"providerType\":\"OIDC\",\"subject\":\"sub-legacy\","
            + "\"userName\":\"alice\",\"linkedAtEpochMs\":1700000000000},"
            + "{\"providerId\":\"corp\",\"providerType\":\"SAML\",\"subject\":\"bob@idp\","
            + "\"userName\":\"bob\",\"linkedAtEpochMs\":1700000001000}]}",
        StandardCharsets.UTF_8);

    assertTrue(SsoAccountLinkStoreResolver.importLegacyOnce(fake, registryFile));
    assertEquals("alice", fake.resolveLinkedUserName("corp", "sub-legacy").orElseThrow());
    assertEquals(
        1_700_000_000_000L, fake.findLink("corp", "sub-legacy").orElseThrow().linkedAtEpochMs());
    assertEquals("bob", fake.resolveLinkedUserName("corp", "bob@idp").orElseThrow());
    assertTrue(fake.isLegacyImportRecorded());

    // Second attempt is a no-op: the marker short-circuits the resolver.
    assertFalse(SsoAccountLinkStoreResolver.importLegacyOnce(fake, registryFile));
    assertEquals(2, fake.linkCount());
  }

  @Test
  void readinessSnapshotProjectsStorageModeWithoutSubjects() {
    service.link("corp", "OIDC", "sub-1", "alice");
    fake.importRecorded = true;

    PSSsoAccountLinkReadinessInput snapshot =
        AuthReadinessAdaptor.toSsoAccountLinkReadinessInput(service);
    assertTrue(snapshot.databaseBacked());
    assertTrue(snapshot.legacyImportRecorded());
    assertEquals(1, snapshot.linkCount());

    SsoAccountLinkService fileService = new SsoAccountLinkService(() -> registryFile);
    fileService.link("corp", "OIDC", "sub-file", "bob");
    PSSsoAccountLinkReadinessInput fileSnapshot =
        AuthReadinessAdaptor.toSsoAccountLinkReadinessInput(fileService);
    assertFalse(fileService.isDatabaseBacked());
    assertFalse(fileSnapshot.databaseBacked());
    assertFalse(fileSnapshot.legacyImportRecorded());
    assertEquals(1, fileSnapshot.linkCount());

    assertNull(AuthReadinessAdaptor.toSsoAccountLinkReadinessInput(null));
  }
}
