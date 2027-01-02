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

import com.percussion.rest.scim.ScimScopes;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * SCIM registry store mutators for in-place token metadata edits and secret rotation (#9910):
 * {@link ScimConfigStore.Token#withMetadata} keeps the secret hash/timestamps, {@link
 * ScimConfigStore.Token#withRotatedSecret} replaces the hash and resets creation/last-used, and
 * both compose atomically inside {@link ScimConfigStore#update}.
 */
@Tag("UnitTest")
class ScimConfigStoreTest {

  private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");

  @TempDir Path tempDir;

  private AtomicReference<Path> registryFile;
  private ScimConfigStore store;

  @BeforeEach
  void setUp() {
    registryFile = new AtomicReference<>(tempDir.resolve("scim-config.json"));
    store = new ScimConfigStore(registryFile::get);
  }

  private static ScimConfigStore.Token seedToken(String plaintext) {
    return new ScimConfigStore.Token(
        "tok1",
        "Okta connector",
        List.of(ScimScopes.USERS_READ),
        ScimConfigStore.sha256Hex(plaintext),
        T0.toString(),
        T0.plus(Duration.ofDays(30)).toString(),
        T0.plus(Duration.ofHours(2)).toString());
  }

  @Test
  void withMetadataUpdatesNameScopesAndExpiryWithoutTouchingSecret() {
    ScimConfigStore.Token original = seedToken("plaintext-9910-original");

    ScimConfigStore.Token edited =
        original.withMetadata(
            "Renamed connector",
            List.of(ScimScopes.USERS_READ, ScimScopes.GROUPS_READ),
            null);

    assertEquals("tok1", edited.id());
    assertEquals("Renamed connector", edited.name());
    assertEquals(
        List.of(ScimScopes.USERS_READ, ScimScopes.GROUPS_READ), edited.scopes());
    assertEquals(original.hashHex(), edited.hashHex(), "metadata edit must keep the secret hash");
    assertEquals(original.createdAt(), edited.createdAt());
    assertEquals(original.lastUsedAt(), edited.lastUsedAt());
    assertNull(edited.expiresAt(), "clear expiry is represented as null");
  }

  @Test
  void withRotatedSecretReplacesHashAndResetsCreationAndLastUsed() {
    ScimConfigStore.Token original = seedToken("plaintext-9910-original");
    String newHash = ScimConfigStore.sha256Hex("plaintext-9910-rotated");
    String rotatedAt = T0.plus(Duration.ofDays(5)).toString();

    ScimConfigStore.Token rotated =
        original.withRotatedSecret(newHash, rotatedAt, original.expiresAt());

    assertEquals(original.id(), rotated.id());
    assertEquals(original.name(), rotated.name());
    assertEquals(original.scopes(), rotated.scopes());
    assertEquals(original.expiresAt(), rotated.expiresAt());
    assertEquals(newHash, rotated.hashHex());
    assertEquals(rotatedAt, rotated.createdAt());
    assertNull(rotated.lastUsedAt(), "the freshly minted secret has never been used");
  }

  @Test
  void atomicUpdatePersistsMetadataEditWithoutRotatingTheSecret() throws Exception {
    store.save(
        new ScimConfigStore.Config(
            true, List.of(seedToken("plaintext-9910-original"))));

    ScimConfigStore.Config next =
        store.update(
            current -> {
              List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
              tokens.add(
                  new ScimConfigStore.Token(
                      "tok2",
                      "Directory auditor",
                      List.of(ScimScopes.USERS_READ),
                      ScimConfigStore.sha256Hex("plaintext-9910-second"),
                      T0.toString(),
                      null,
                      null));
              tokens.set(
                  0,
                  tokens.get(0)
                      .withMetadata(
                          "Okta connector renamed",
                          List.of(ScimScopes.USERS_READ, ScimScopes.BULK),
                          null));
              return new ScimConfigStore.Config(current.enabled(), tokens);
            });

    assertEquals(2, next.tokens().size());
    ScimConfigStore.Token updated = store.load().tokens().get(0);
    assertEquals("Okta connector renamed", updated.name());
    assertEquals(List.of(ScimScopes.USERS_READ, ScimScopes.BULK), updated.scopes());
    assertNull(updated.expiresAt());
    assertTrue(store.tokenMatches("plaintext-9910-original"), "old secret must still work");
    assertEquals(
        ScimConfigStore.sha256Hex("plaintext-9910-original"), updated.hashHex());
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("plaintext-9910-original"));
    assertTrue(fileText.contains("\"Okta connector renamed\""));
  }

  @Test
  void atomicUpdateRotationReplacesOldSecretAndPersistsOnlyNewHash() throws Exception {
    store.save(
        new ScimConfigStore.Config(
            true, List.of(seedToken("plaintext-9910-original"))));

    store.update(
        current -> {
          List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
          ScimConfigStore.Token existing = tokens.get(0);
          tokens.set(
              0,
              existing.withRotatedSecret(
                  ScimConfigStore.sha256Hex("plaintext-9910-rotated"),
                  T0.plus(Duration.ofDays(1)).toString(),
                  existing.expiresAt()));
          return new ScimConfigStore.Config(current.enabled(), tokens);
        });

    ScimConfigStore.Token rotated = store.load().tokens().get(0);
    assertEquals("tok1", rotated.id());
    assertEquals("Okta connector", rotated.name());
    assertEquals(
        ScimConfigStore.sha256Hex("plaintext-9910-rotated"), rotated.hashHex());
    assertFalse(
        store.tokenMatches("plaintext-9910-original", T0.plus(Duration.ofDays(2))),
        "the old secret must stop authenticating after an immediate rotation");
    assertTrue(
        store.tokenMatches("plaintext-9910-rotated", T0.plus(Duration.ofDays(2))));
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains("plaintext-9910-original"));
    assertFalse(fileText.contains("plaintext-9910-rotated"));
    assertFalse(
        fileText.contains(ScimConfigStore.sha256Hex("plaintext-9910-original")),
        "immediate rotation drops the old secret hash");
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex("plaintext-9910-rotated")));
  }

  @Test
  void overlapEntryKeepsOldSecretOnlyUntilGraceDeadline() {
    Instant rotatedAt = T0.plus(Duration.ofDays(1));
    Instant grace = rotatedAt.plus(Duration.ofMinutes(15));
    store.save(
        new ScimConfigStore.Config(
            true, List.of(seedToken("plaintext-9910-original"))));

    store.update(
        current -> {
          List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
          ScimConfigStore.Token existing = tokens.get(0);
          tokens.set(
              0,
              existing.withRotatedSecret(
                  ScimConfigStore.sha256Hex("plaintext-9910-rotated"),
                  rotatedAt.toString(),
                  existing.expiresAt()));
          tokens.add(
              new ScimConfigStore.Token(
                  "tok1" + ScimAdminAdaptor.PREVIOUS_TOKEN_SUFFIX.replace(" ", "-"),
                  existing.name() + ScimAdminAdaptor.PREVIOUS_TOKEN_SUFFIX,
                  existing.scopes(),
                  existing.hashHex(),
                  existing.createdAt(),
                  grace.toString(),
                  null));
          return new ScimConfigStore.Config(current.enabled(), tokens);
        });

    assertTrue(store.tokenMatches("plaintext-9910-rotated", rotatedAt));
    assertTrue(
        store.tokenMatches("plaintext-9910-original", rotatedAt.plus(Duration.ofMinutes(14))),
        "old secret stays valid inside the overlap grace");
    assertFalse(
        store.tokenMatches("plaintext-9910-original", grace),
        "old secret is rejected at the grace deadline");
    assertTrue(store.tokenMatches("plaintext-9910-rotated", grace));
    ScimConfigStore.Token previous = store.load().tokens().get(1);
    assertNotNull(previous.expiresAt());
    assertEquals(grace.toString(), previous.expiresAt());
  }

  @Test
  void rejectedMutationDoesNotPersistPartialChanges() throws Exception {
    store.save(
        new ScimConfigStore.Config(
            true, List.of(seedToken("plaintext-9910-original"))));
    String before = Files.readString(registryFile.get(), StandardCharsets.UTF_8);

    assertThrows(
        WebApplicationException.class,
        () ->
            store.update(
                current -> {
                  List<ScimConfigStore.Token> tokens = new ArrayList<>(current.tokens());
                  tokens.set(
                      0,
                      tokens.get(0)
                          .withMetadata("Changed then rejected", List.of(ScimScopes.BULK), null));
                  throw new WebApplicationException("conflict", 400);
                }));

    assertEquals(before, Files.readString(registryFile.get(), StandardCharsets.UTF_8));
    assertEquals("Okta connector", store.load().tokens().get(0).name());
    assertTrue(
        store.tokenMatches("plaintext-9910-original", T0.plus(Duration.ofDays(1))),
        "the seeded token keeps authenticating inside its original expiry");
  }
}
