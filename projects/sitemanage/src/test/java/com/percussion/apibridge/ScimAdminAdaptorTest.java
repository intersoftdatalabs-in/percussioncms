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
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.scim.ScimAdminConfig;
import com.percussion.rest.scim.ScimDeactivatedUserList;
import com.percussion.rest.scim.ScimDeactivatedUserSummary;
import com.percussion.rest.scim.ScimScopes;
import com.percussion.rest.scim.ScimTokenCreateRequest;
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.rest.scim.ScimTokenSummary;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Admin SCIM configuration with named, scoped, independently revocable tokens (#9124, #9366):
 * Admin gate, hashed-only token storage, one-time plaintext issuance, per-token scopes and expiry,
 * legacy single-token config migration, and revocation semantics.
 */
@Tag("UnitTest")
class ScimAdminAdaptorTest {

  @TempDir Path tempDir;

  private AtomicReference<Path> registryFile;
  private AtomicBoolean admin;
  private ScimAdminAdaptor adaptor;
  private ScimConfigStore store;

  @BeforeEach
  void setUp() {
    registryFile = new AtomicReference<>(tempDir.resolve("scim-config.json"));
    admin = new AtomicBoolean(true);
    adaptor = new ScimAdminAdaptor(registryFile::get, admin::get);
    store = new ScimConfigStore(registryFile::get);
  }

  private static ScimTokenCreateRequest request(
      String name, List<String> scopes, Integer expiresInDays) {
    return new ScimTokenCreateRequest(name, scopes, expiresInDays);
  }

  @Test
  void nonAdminIsForbiddenForEveryOperation() {
    admin.set(false);
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, adaptor::getConfig).getResponse().getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> adaptor.setEnabled(true))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class,
                () -> adaptor.createToken(request("Okta", List.of(ScimScopes.USERS_READ), null)))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> adaptor.revokeToken("tok"))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, adaptor::listDeactivatedUsers)
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> adaptor.clearDeactivatedUser("alice"))
            .getResponse()
            .getStatus());
  }

  // -------------------------------------------------------------------------------------------
  // SCIM deactivated-user registry visibility and reactivation (#9660)
  // -------------------------------------------------------------------------------------------

  private ScimDeactivationStore deactivationStore() {
    return new ScimDeactivationStore(
        () -> tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME));
  }

  @Test
  void listsAndClearsDeactivatedUsersFromRegistry() throws Exception {
    ScimDeactivationStore deactivations = deactivationStore();
    deactivations.markDeactivated("Bob");
    deactivations.markDeactivated("Alice");

    com.percussion.rest.scim.ScimDeactivatedUserList listed = adaptor.listDeactivatedUsers();
    assertEquals(2, listed.getCount());
    assertEquals(
        List.of("alice", "bob"),
        listed.getUsers().stream().map(ScimDeactivatedUserSummary::getUserName).toList());

    adaptor.clearDeactivatedUser("ALICE");
    ScimDeactivatedUserList afterClear = adaptor.listDeactivatedUsers();
    assertEquals(1, afterClear.getCount());
    assertEquals("bob", afterClear.getUsers().get(0).getUserName());
    assertFalse(deactivations.isDeactivated("alice"), "cleared entry must leave the registry");
    assertTrue(deactivations.isDeactivated("bob"), "other entries must stay deactivated");
    String fileText =
        Files.readString(
            tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("alice"), fileText);
    assertTrue(fileText.contains("bob"), fileText);
  }

  @Test
  void clearingDeactivationRefreshesScimLastModifiedAndPreservesExternalId() {
    Instant before = Instant.parse("2026-01-01T00:00:00Z");
    Instant clearedAt = Instant.parse("2026-02-01T00:00:00Z");
    ScimResourceMetadataStore metadata =
        new ScimResourceMetadataStore(
            () -> tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME));
    metadata.recordUser("alice", "ext-9660", before);
    deactivationStore().markDeactivated("alice");
    ScimAdminAdaptor timed = new ScimAdminAdaptor(registryFile::get, admin::get, () -> clearedAt);

    timed.clearDeactivatedUser("alice");

    ScimResourceMetadataStore.Entry entry = metadata.snapshot().user("alice");
    assertNotNull(entry);
    assertEquals("ext-9660", entry.externalId());
    assertEquals(clearedAt, entry.lastModified());
    assertFalse(deactivationStore().isDeactivated("alice"));
  }

  @Test
  void clearingMissingBlankOrUnreadableDeactivationEntriesMapsStatuses() throws Exception {
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> adaptor.clearDeactivatedUser("alice"))
            .getResponse()
            .getStatus());
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> adaptor.clearDeactivatedUser("ghost"))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.clearDeactivatedUser("   "))
            .getResponse()
            .getStatus());

    Path registry = tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME);
    Files.writeString(registry, "{not json", StandardCharsets.UTF_8);
    assertTrue(adaptor.listDeactivatedUsers().getUsers().isEmpty(), "corrupt registry reads empty");
    assertEquals(
        500,
        assertThrows(WebApplicationException.class, () -> adaptor.clearDeactivatedUser("alice"))
            .getResponse()
            .getStatus());
    assertEquals("{not json", Files.readString(registry, StandardCharsets.UTF_8));
  }

  @Test
  void createTokenStoresHashOnlyAndReturnsPlaintextOnce() throws Exception {
    ScimTokenResult issued =
        adaptor.createToken(
            request("Okta provisioner", List.of(ScimScopes.USERS_WRITE, ScimScopes.USERS_READ), 30));

    assertNotNull(issued.getToken());
    assertNotNull(issued.getTokenId());
    assertEquals("Okta provisioner", issued.getName());
    assertEquals(List.of(ScimScopes.USERS_READ, ScimScopes.USERS_WRITE), issued.getScopes());
    assertNotNull(issued.getCreatedAt());
    assertNotNull(issued.getExpiresAt());
    assertEquals(1, store.load().tokens().size());

    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains(issued.getToken()), "plaintext token must never reach disk");
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex(issued.getToken())));

    ScimAdminConfig config = adaptor.getConfig();
    assertTrue(config.isTokenConfigured());
    assertEquals(1, config.getTokens().size());
    ScimTokenSummary summary = config.getTokens().get(0);
    assertEquals(issued.getTokenId(), summary.getId());
    assertEquals("Okta provisioner", summary.getName());
    assertEquals(List.of(ScimScopes.USERS_READ, ScimScopes.USERS_WRITE), summary.getScopes());
    assertEquals(issued.getCreatedAt(), summary.getCreatedAt());
    assertEquals(issued.getExpiresAt(), summary.getExpiresAt());
    assertNull(summary.getLastUsedAt());
  }

  @Test
  void namedTokensAreScopedAndIndependentlyRevocable() {
    ScimTokenResult auditor =
        adaptor.createToken(request("Directory auditor", List.of(ScimScopes.USERS_READ), null));
    ScimTokenResult connector =
        adaptor.createToken(
            request(
                "Okta connector",
                List.of(ScimScopes.USERS_WRITE, ScimScopes.GROUPS_WRITE, ScimScopes.BULK),
                null));
    assertNotEquals(auditor.getToken(), connector.getToken());

    ScimConfigStore.Token auditorToken = store.authenticate(auditor.getToken(), Instant.now());
    assertNotNull(auditorToken);
    assertEquals("Directory auditor", auditorToken.name());
    assertEquals(List.of(ScimScopes.USERS_READ), auditorToken.scopes());

    ScimConfigStore.Token connectorToken = store.authenticate(connector.getToken(), Instant.now());
    assertNotNull(connectorToken);
    assertEquals(List.of(ScimScopes.USERS_WRITE, ScimScopes.GROUPS_WRITE, ScimScopes.BULK), connectorToken.scopes());

    adaptor.revokeToken(auditor.getTokenId());
    assertNull(store.authenticate(auditor.getToken(), Instant.now()));
    assertNotNull(store.authenticate(connector.getToken(), Instant.now()));
    assertEquals(1, adaptor.getConfig().getTokens().size());
    assertEquals("Okta connector", adaptor.getConfig().getTokens().get(0).getName());

    // Revoking an already-removed / unknown id is a 404.
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> adaptor.revokeToken(auditor.getTokenId()))
            .getResponse()
            .getStatus());
  }

  @Test
  void duplicateNamesEmptyOrUnknownScopesAndBadExpiryAre400() {
    adaptor.createToken(request("Okta", List.of(ScimScopes.USERS_READ), null));

    List<ScimTokenCreateRequest> invalid =
        List.of(
            request("Okta", List.of(ScimScopes.USERS_READ), null),
            request("  ", List.of(ScimScopes.USERS_READ), null),
            request("x".repeat(ScimAdminAdaptor.MAX_NAME_LENGTH + 1), List.of(ScimScopes.USERS_READ), null),
            request("Empty scopes", List.of(), null),
            request("Null scopes", null, null),
            request("Unknown scope", List.of(ScimScopes.USERS_READ, "users:admin"), null),
            request("Zero expiry", List.of(ScimScopes.USERS_READ), 0),
            request("Too long expiry", List.of(ScimScopes.USERS_READ), 3651));
    for (ScimTokenCreateRequest bad : invalid) {
      assertEquals(
          400,
          assertThrows(WebApplicationException.class, () -> adaptor.createToken(bad))
              .getResponse()
              .getStatus(),
          "expected 400 for " + bad.getName() + " scopes=" + bad.getScopes());
    }
    assertThrows(
        WebApplicationException.class, () -> adaptor.createToken(null));
    assertEquals(1, adaptor.getConfig().getTokens().size(), "rejected creates must not persist");
  }

  @Test
  void scopesAreNormalizedDedupedAndStoredInCanonicalOrder() {
    ScimTokenResult issued =
        adaptor.createToken(
            request(
                "  Mixed case  ",
                List.of("GROUPS:read", "users:read", "Users:Read", "bulk"),
                null));

    assertEquals("Mixed case", issued.getName());
    assertEquals(
        List.of(ScimScopes.USERS_READ, ScimScopes.GROUPS_READ, ScimScopes.BULK),
        issued.getScopes());
  }

  @Test
  void revokeClearsAllTokensAndEnableDisablePersists() {
    ScimTokenResult first =
        adaptor.createToken(request("Okta", List.of(ScimScopes.USERS_READ), null));
    adaptor.revokeToken(first.getTokenId());

    assertFalse(store.tokenMatches(first.getToken()));
    assertFalse(adaptor.getConfig().isTokenConfigured());
    assertTrue(adaptor.getConfig().getTokens().isEmpty());

    adaptor.setEnabled(true);
    assertTrue(store.load().enabled());
    // Disabling preserves named tokens.
    ScimTokenResult second =
        adaptor.createToken(request("Entra", List.of(ScimScopes.GROUPS_READ), null));
    ScimAdminConfig disabled = adaptor.setEnabled(false);
    assertFalse(disabled.isEnabled());
    assertTrue(disabled.isTokenConfigured());
    assertEquals(1, disabled.getTokens().size());
    assertTrue(store.tokenMatches(second.getToken()), "disabling keeps stored tokens");

    // Revoking a token id is rejected on a blank id.
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.revokeToken(" "))
            .getResponse()
            .getStatus());
  }

  // -------------------------------------------------------------------------------------------
  // Expiry and last-used tracking
  // -------------------------------------------------------------------------------------------

  private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");

  private ScimAdminAdaptor clockedAdaptor(AtomicReference<Instant> clock) {
    return new ScimAdminAdaptor(registryFile::get, admin::get, clock::get);
  }

  @Test
  void legacySingleTokenConfigFileLoadsAsMigratedFullScopeToken() throws Exception {
    String legacy =
        "{\"enabled\":true,\"tokenHash\":\""
            + ScimConfigStore.sha256Hex("legacy-token")
            + "\",\"tokenCreatedAt\":\"2025-01-01T00:00:00Z\"}";
    Files.writeString(registryFile.get(), legacy, StandardCharsets.UTF_8);

    ScimConfigStore.Config loaded = store.load();
    assertTrue(loaded.enabled());
    assertEquals(1, loaded.tokens().size());
    ScimConfigStore.Token migrated = loaded.tokens().get(0);
    assertEquals(ScimConfigStore.LEGACY_TOKEN_ID, migrated.id());
    assertEquals(ScimConfigStore.LEGACY_TOKEN_NAME, migrated.name());
    assertEquals(ScimScopes.ALL, migrated.scopes());
    assertNull(migrated.expiresAt());
    // No expiry: the legacy token still authenticates arbitrarily far in the future.
    assertTrue(store.tokenMatches("legacy-token", T0.plus(Duration.ofDays(3650))));
    ScimAdminConfig wire = adaptor.getConfig();
    assertTrue(wire.isTokenConfigured());
    assertEquals(1, wire.getTokens().size());
    assertEquals(ScimConfigStore.LEGACY_TOKEN_ID, wire.getTokens().get(0).getId());
    assertNull(wire.getTokens().get(0).getExpiresAt());
  }

  @Test
  void legacyOverlapConfigStillAuthenticatesBothSlotsUntilPreviousExpires() throws Exception {
    String legacy =
        "{\"enabled\":true,\"tokenHash\":\""
            + ScimConfigStore.sha256Hex("new-token")
            + "\",\"tokenCreatedAt\":\"2025-01-01T00:00:00Z\","
            + "\"previousTokenHash\":\""
            + ScimConfigStore.sha256Hex("old-token")
            + "\",\"previousTokenExpiresAt\":\"2026-01-01T01:00:00Z\"}";
    Files.writeString(registryFile.get(), legacy, StandardCharsets.UTF_8);

    assertTrue(store.tokenMatches("new-token", T0));
    assertTrue(store.tokenMatches("old-token", T0.plus(Duration.ofMinutes(30))));
    assertFalse(store.tokenMatches("old-token", T0.plus(Duration.ofHours(1))));
    ScimAdminConfig config = adaptor.getConfig();
    assertEquals(2, config.getTokens().size());
    assertEquals(
        ScimConfigStore.LEGACY_PREVIOUS_TOKEN_ID, config.getTokens().get(1).getId());
    assertEquals("2026-01-01T01:00:00Z", config.getTokens().get(1).getExpiresAt());
  }

  @Test
  void legacyOverlapTokenWithoutExpiryIsNotMigrated() throws Exception {
    // Pre-#9366 authentication rejected a previous token without an explicit
    // previousTokenExpiresAt; migration must not upgrade it to a permanent full-scope token.
    String legacy =
        "{\"enabled\":true,\"tokenHash\":\""
            + ScimConfigStore.sha256Hex("new-token")
            + "\",\"tokenCreatedAt\":\"2025-01-01T00:00:00Z\","
            + "\"previousTokenHash\":\""
            + ScimConfigStore.sha256Hex("old-token")
            + "\"}";
    Files.writeString(registryFile.get(), legacy, StandardCharsets.UTF_8);

    ScimConfigStore.Config loaded = store.load();
    assertEquals(1, loaded.tokens().size());
    assertEquals(ScimConfigStore.LEGACY_TOKEN_ID, loaded.tokens().get(0).id());
    assertFalse(store.tokenMatches("old-token", T0));
    assertFalse(store.tokenMatches("old-token", T0.plus(Duration.ofDays(3650))));
    // The primary slot keeps its legacy no-expiry semantics.
    assertTrue(store.tokenMatches("new-token", T0.plus(Duration.ofDays(3650))));
    assertEquals(1, adaptor.getConfig().getTokens().size());

    // A blank previous expiry is rejected the same way via the legacy Config shape.
    ScimConfigStore.Config blankExpiry =
        new ScimConfigStore.Config(
            true,
            ScimConfigStore.sha256Hex("new-token"),
            "2025-01-01T00:00:00Z",
            null,
            ScimConfigStore.sha256Hex("old-token"),
            " ");
    assertEquals(1, blankExpiry.tokens().size());
    assertEquals(ScimConfigStore.LEGACY_TOKEN_ID, blankExpiry.tokens().get(0).id());
  }

  @Test
  void tokenWithExpiryIsRejectedAtAndAfterExpiryBoundary() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);

    ScimTokenResult issued =
        timed.createToken(request("Short lived", List.of(ScimScopes.USERS_READ), 1));
    assertEquals(T0.plus(Duration.ofDays(1)).toString(), issued.getExpiresAt());
    assertEquals(
        T0.plus(Duration.ofDays(1)).toString(),
        timed.getConfig().getTokens().get(0).getExpiresAt());

    assertTrue(store.tokenMatches(issued.getToken(), T0.plus(Duration.ofHours(23))));
    assertFalse(
        store.tokenMatches(issued.getToken(), T0.plus(Duration.ofDays(1))),
        "at the expiry instant the token must already be rejected (now < expiresAt)");
    assertFalse(store.tokenMatches(issued.getToken(), T0.plus(Duration.ofDays(2))));
  }

  @Test
  void lastUsedTimestampIsPersistedAndThrottled() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);
    ScimTokenResult issued =
        timed.createToken(request("Okta", List.of(ScimScopes.USERS_READ), null));

    Instant firstUse = T0.plus(Duration.ofMinutes(5));
    store.markUsed(issued.getTokenId(), firstUse);
    assertEquals(firstUse.toString(), timed.getConfig().getTokens().get(0).getLastUsedAt());

    // Within the throttle window the earlier last-used timestamp is kept.
    store.markUsed(issued.getTokenId(), firstUse.plus(Duration.ofSeconds(30)));
    assertEquals(firstUse.toString(), timed.getConfig().getTokens().get(0).getLastUsedAt());

    // Past the throttle window it advances.
    Instant laterUse = firstUse.plus(Duration.ofMinutes(2));
    store.markUsed(issued.getTokenId(), laterUse);
    assertEquals(laterUse.toString(), timed.getConfig().getTokens().get(0).getLastUsedAt());

    // Unknown/revoked ids are a no-op and never resurrect a token.
    store.markUsed("unknown-id", laterUse);
    timed.revokeToken(issued.getTokenId());
    store.markUsed(issued.getTokenId(), laterUse.plusSeconds(120));
    assertTrue(timed.getConfig().getTokens().isEmpty());
  }

  @Test
  void concurrentMarkUsedAndAdminMutationShareRegistryLock() throws Exception {
    ScimTokenResult base =
        adaptor.createToken(request("Base", List.of(ScimScopes.USERS_READ), null));
    // A second store instance models the provisioning adaptor's separate store on the same file.
    ScimConfigStore second = new ScimConfigStore(registryFile::get);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    CountDownLatch start = new CountDownLatch(1);
    try {
      Future<?> uses =
          pool.submit(
              () -> {
                start.await();
                for (int i = 0; i < 60; i++) {
                  store.markUsed(base.getTokenId(), T0.plusSeconds(i * 120L));
                }
                return null;
              });
      Future<?> creates =
          pool.submit(
              () -> {
                start.await();
                for (int i = 0; i < 20; i++) {
                  final int index = i;
                  second.update(
                      cfg -> {
                        List<ScimConfigStore.Token> tokens = new ArrayList<>(cfg.tokens());
                        tokens.add(
                            new ScimConfigStore.Token(
                                "concurrent-" + index,
                                "Concurrent " + index,
                                List.of(ScimScopes.USERS_READ),
                                ScimConfigStore.sha256Hex("concurrent-token-" + index),
                                T0.toString(),
                                null,
                                null));
                        return new ScimConfigStore.Config(cfg.enabled(), tokens);
                      });
                }
                return null;
              });
      start.countDown();
      uses.get(30, TimeUnit.SECONDS);
      creates.get(30, TimeUnit.SECONDS);
    } finally {
      pool.shutdownNow();
    }

    ScimAdminConfig config = adaptor.getConfig();
    assertEquals(21, config.getTokens().size(), "no concurrent admin token may be dropped");
    for (int i = 0; i < 20; i++) {
      final String id = "concurrent-" + i;
      assertTrue(
          config.getTokens().stream().anyMatch(t -> id.equals(t.getId())),
          "missing concurrent token " + id);
    }
    ScimTokenSummary baseSummary =
        config.getTokens().stream()
            .filter(t -> base.getTokenId().equals(t.getId()))
            .findFirst()
            .orElseThrow();
    assertEquals(T0.plusSeconds(59 * 120L).toString(), baseSummary.getLastUsedAt());
  }

  @Test
  void namedTokenCreationNeverPersistsPlaintextTokens() throws Exception {
    ScimTokenResult first =
        adaptor.createToken(request("Okta", List.of(ScimScopes.USERS_READ), 30));
    ScimTokenResult second =
        adaptor.createToken(request("Entra", List.of(ScimScopes.GROUPS_WRITE), 30));

    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains(first.getToken()));
    assertFalse(fileText.contains(second.getToken()));
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex(first.getToken())));
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex(second.getToken())));
    assertTrue(fileText.contains("\"tokens\""));
    assertTrue(fileText.contains("expiresAt"));
  }
}
