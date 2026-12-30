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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Explicit SSO account-link store (#8981): verified-ownership links, conflicts, unlink. */
@Tag("UnitTest")
class SsoAccountLinkServiceTest {

  @TempDir Path tempDir;
  private Path registryFile;
  private SsoAccountLinkService service;

  @BeforeEach
  void setUp() {
    registryFile = tempDir.resolve("account-links.json");
    service = newService();
  }

  private SsoAccountLinkService newService() {
    return new SsoAccountLinkService(() -> registryFile);
  }

  @Test
  void linkIsFoundByProviderAndSubjectAndListedForUser() {
    PSSsoLinkedIdentity created = service.link("corp", "OIDC", "sub-123", "alice");

    assertEquals("corp", created.providerId());
    assertEquals("OIDC", created.providerType());
    assertEquals("sub-123", created.subject());
    assertEquals("alice", created.userName());
    assertTrue(created.linkedAtEpochMs() > 0);

    Optional<PSSsoLinkedIdentity> found = service.findLink("corp", "sub-123");
    assertTrue(found.isPresent());
    assertEquals("alice", found.get().userName());
    assertEquals("alice", service.resolveLinkedUserName("CORP", "sub-123").orElseThrow());
    assertEquals(List.of(created), service.linksForUser("alice"));
    assertTrue(service.linksForUser("bob").isEmpty());
    assertTrue(service.findLink("corp", "other-subject").isEmpty());
  }

  @Test
  void linksPersistAcrossServiceInstances() {
    service.link("corp", "SAML", "alice@idp", "alice");

    SsoAccountLinkService reloaded = newService();
    assertEquals("alice", reloaded.resolveLinkedUserName("corp", "alice@idp").orElseThrow());
    assertEquals(1, reloaded.linksForUser("alice").size());
  }

  @Test
  void relinkingSameTripleIsIdempotent() {
    PSSsoLinkedIdentity first = service.link("corp", "OIDC", "sub-1", "alice");
    PSSsoLinkedIdentity again = service.link("corp", "OIDC", "sub-1", "alice");

    assertEquals(first, again);
    assertEquals(1, service.linksForUser("alice").size());
  }

  @Test
  void subjectLinkedToAnotherUserCannotBeRelinked() {
    service.link("corp", "OIDC", "sub-1", "alice");

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> service.link("corp", "OIDC", "sub-1", "mallory"));
    assertTrue(ex.getMessage().contains("different CMS account"));
    // Original link is untouched.
    assertEquals("alice", service.resolveLinkedUserName("corp", "sub-1").orElseThrow());
    assertTrue(service.linksForUser("mallory").isEmpty());
  }

  @Test
  void unlinkOnlyRemovesTheOwnersLink() {
    service.link("corp", "OIDC", "sub-1", "alice");
    service.link("corp", "OIDC", "sub-2", "alice");

    assertFalse(service.unlink("mallory", "corp", "sub-1"));
    assertTrue(service.unlink("alice", "corp", "sub-1"));
    assertTrue(service.findLink("corp", "sub-1").isEmpty());
    assertEquals(1, service.linksForUser("alice").size());
    assertFalse(service.unlink("alice", "corp", "sub-1"));
  }

  @Test
  void adminUnlinkRequiresActorAndRemovesOnlyTheTargetLink() {
    service.link("corp", "OIDC", "sub-1", "alice");
    service.link("corp", "OIDC", "sub-2", "bob");

    assertThrows(
        IllegalArgumentException.class,
        () -> service.unlinkAsAdmin("  ", "alice", "corp", "sub-1"));
    assertFalse(service.unlinkAsAdmin("admin1", "alice", "corp", "sub-2"));
    assertTrue(service.unlinkAsAdmin("admin1", "alice", "corp", "sub-1"));
    assertTrue(service.findLink("corp", "sub-1").isEmpty());
    assertEquals("bob", service.resolveLinkedUserName("corp", "sub-2").orElseThrow());
  }

  @Test
  void invalidComponentsAreRejected() {
    assertThrows(IllegalArgumentException.class, () -> service.link("../evil", "OIDC", "s", "alice"));
    assertThrows(IllegalArgumentException.class, () -> service.link("corp", "LDAP", "s", "alice"));
    assertThrows(IllegalArgumentException.class, () -> service.link("corp", "OIDC", "  ", "alice"));
    assertThrows(IllegalArgumentException.class, () -> service.link("corp", "OIDC", "s", "bad name"));
    assertTrue(service.findLink("../evil", "s").isEmpty());
    assertTrue(service.linksForUser("bad name").isEmpty());
  }

  @Test
  void unreadableRegistryReadsEmptyButRefusesMutation() throws Exception {
    Files.writeString(registryFile, "{not json", StandardCharsets.UTF_8);

    assertTrue(service.findLink("corp", "sub-1").isEmpty());
    assertThrows(IllegalStateException.class, () -> service.link("corp", "OIDC", "sub-1", "alice"));
    // Registry content is left untouched (no silent overwrite from an empty snapshot).
    assertEquals("{not json", Files.readString(registryFile, StandardCharsets.UTF_8));
  }
}
