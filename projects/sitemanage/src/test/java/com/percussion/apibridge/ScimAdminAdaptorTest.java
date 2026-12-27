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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.scim.ScimAdminConfig;
import com.percussion.rest.scim.ScimTokenResult;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Admin SCIM configuration: Admin gate, hashed-only token storage, one-time plaintext issuance,
 * rotation invalidation, and revocation (#9124).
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

  @Test
  void nonAdminIsForbiddenForEveryOperation() {
    admin.set(false);
    assertEquals(
        403, assertThrows(WebApplicationException.class, adaptor::getConfig).getResponse().getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> adaptor.setEnabled(true))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, adaptor::generateToken).getResponse().getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, adaptor::revokeToken).getResponse().getStatus());
  }

  @Test
  void generateTokenStoresHashOnlyAndReturnsPlaintextOnce() throws Exception {
    ScimTokenResult issued = adaptor.generateToken();

    assertNotEquals(null, issued.getToken());
    assertTrue(store.tokenMatches(issued.getToken()));
    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains(issued.getToken()), "plaintext token must never reach disk");
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex(issued.getToken())));

    ScimAdminConfig config = adaptor.getConfig();
    assertTrue(config.isTokenConfigured());
    assertEquals(issued.getCreatedAt(), config.getTokenCreatedAt());
  }

  @Test
  void rotationInvalidatesPreviousTokenImmediately() {
    ScimTokenResult first = adaptor.generateToken();
    ScimTokenResult second = adaptor.generateToken();

    assertNotEquals(first.getToken(), second.getToken());
    assertFalse(store.tokenMatches(first.getToken()));
    assertTrue(store.tokenMatches(second.getToken()));
  }

  @Test
  void revokeClearsTokenAndDisablePersists() {
    ScimTokenResult issued = adaptor.generateToken();
    adaptor.revokeToken();

    assertFalse(store.tokenMatches(issued.getToken()));
    assertFalse(adaptor.getConfig().isTokenConfigured());
    assertNull(adaptor.getConfig().getTokenCreatedAt());

    ScimAdminConfig enabled = adaptor.setEnabled(true);
    assertTrue(enabled.isEnabled());
    assertTrue(store.load().enabled());

    ScimAdminConfig disabled = adaptor.setEnabled(false);
    assertFalse(disabled.isEnabled());
    assertFalse(store.load().enabled());
  }

  // -------------------------------------------------------------------------------------------
  // Expiry + dual-token overlap (#9239)
  // -------------------------------------------------------------------------------------------

  private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");

  private ScimAdminAdaptor clockedAdaptor(AtomicReference<Instant> clock) {
    return new ScimAdminAdaptor(registryFile::get, admin::get, clock::get);
  }

  @Test
  void legacyConfigFileWithoutExpiryFieldsLoadsCleanlyAndNeverExpires() throws Exception {
    String legacy =
        "{\"enabled\":true,\"tokenHash\":\""
            + ScimConfigStore.sha256Hex("legacy-token")
            + "\",\"tokenCreatedAt\":\"2025-01-01T00:00:00Z\"}";
    Files.writeString(registryFile.get(), legacy, StandardCharsets.UTF_8);

    ScimConfigStore.Config loaded = store.load();
    assertTrue(loaded.enabled());
    assertNull(loaded.tokenExpiresAt());
    assertNull(loaded.previousTokenHashHex());
    assertNull(loaded.previousTokenExpiresAt());
    // No expiry: the legacy token still authenticates arbitrarily far in the future.
    assertTrue(store.tokenMatches("legacy-token", T0.plus(Duration.ofDays(3650))));
    ScimAdminConfig wire = adaptor.getConfig();
    assertTrue(wire.isTokenConfigured());
    assertNull(wire.getTokenExpiresAt());
    assertFalse(wire.isPreviousTokenConfigured());
  }

  @Test
  void generatedTokenWithExpiryIsRejectedAtAndAfterExpiryBoundary() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);

    ScimTokenResult issued = timed.generateToken(1, null);
    assertEquals(T0.plus(Duration.ofDays(1)).toString(), issued.getExpiresAt());
    assertEquals(T0.plus(Duration.ofDays(1)).toString(), timed.getConfig().getTokenExpiresAt());

    assertTrue(store.tokenMatches(issued.getToken(), T0.plus(Duration.ofHours(23))));
    assertFalse(
        store.tokenMatches(issued.getToken(), T0.plus(Duration.ofDays(1))),
        "at the expiry instant the token must already be rejected (now < expiresAt)");
    assertFalse(store.tokenMatches(issued.getToken(), T0.plus(Duration.ofDays(2))));
  }

  @Test
  void overlapAcceptsBothTokensInsideGraceAndRejectsPreviousAfterGrace() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);
    ScimTokenResult first = timed.generateToken();

    Instant rotation = T0.plus(Duration.ofHours(1));
    clock.set(rotation);
    ScimTokenResult second = timed.generateToken(null, 60);
    assertEquals(rotation.plus(Duration.ofMinutes(60)).toString(), second.getPreviousTokenExpiresAt());
    assertTrue(timed.getConfig().isPreviousTokenConfigured());
    assertEquals(
        rotation.plus(Duration.ofMinutes(60)).toString(),
        timed.getConfig().getPreviousTokenExpiresAt());

    Instant insideGrace = rotation.plus(Duration.ofMinutes(59));
    assertTrue(store.tokenMatches(first.getToken(), insideGrace), "previous token valid in grace");
    assertTrue(store.tokenMatches(second.getToken(), insideGrace), "new token valid in grace");

    Instant atGraceEnd = rotation.plus(Duration.ofMinutes(60));
    assertFalse(store.tokenMatches(first.getToken(), atGraceEnd), "grace ends at the deadline");
    assertTrue(store.tokenMatches(second.getToken(), atGraceEnd));
  }

  @Test
  void revokePreviousTokenStopsPreviousImmediatelyButKeepsCurrent() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);
    ScimTokenResult first = timed.generateToken();
    ScimTokenResult second = timed.generateToken(null, 1440);
    assertTrue(store.tokenMatches(first.getToken(), T0));

    timed.revokePreviousToken();

    assertFalse(store.tokenMatches(first.getToken(), T0));
    assertTrue(store.tokenMatches(second.getToken(), T0));
    ScimAdminConfig config = timed.getConfig();
    assertTrue(config.isTokenConfigured());
    assertFalse(config.isPreviousTokenConfigured());
    assertNull(config.getPreviousTokenExpiresAt());
  }

  @Test
  void overlapGraceIsBoundedByPreviousTokensOwnExpiry() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);
    ScimTokenResult first = timed.generateToken(1, null);

    clock.set(T0.plus(Duration.ofHours(23)));
    ScimTokenResult second = timed.generateToken(null, 120);

    // Grace would end at T0+25h, but the previous token itself expires at T0+24h.
    assertEquals(T0.plus(Duration.ofDays(1)).toString(), second.getPreviousTokenExpiresAt());
    assertTrue(store.tokenMatches(first.getToken(), T0.plus(Duration.ofHours(23)).plus(Duration.ofMinutes(59))));
    assertFalse(store.tokenMatches(first.getToken(), T0.plus(Duration.ofDays(1))));
    assertTrue(store.tokenMatches(second.getToken(), T0.plus(Duration.ofDays(1))));
  }

  @Test
  void rotationWithoutOverlapStillInvalidatesPreviousImmediately() {
    ScimTokenResult first = adaptor.generateToken();
    ScimTokenResult second = adaptor.generateToken(null, 0);

    assertFalse(store.tokenMatches(first.getToken()));
    assertTrue(store.tokenMatches(second.getToken()));
    assertNull(second.getPreviousTokenExpiresAt());
  }

  @Test
  void previousTokenFlagTurnsInactiveAfterGraceDeadlinePasses() {
    AtomicReference<Instant> clock = new AtomicReference<>(T0);
    ScimAdminAdaptor timed = clockedAdaptor(clock);
    timed.generateToken();
    timed.generateToken(null, 60);
    assertTrue(timed.getConfig().isPreviousTokenConfigured());

    clock.set(T0.plus(Duration.ofMinutes(61)));
    ScimAdminConfig afterGrace = timed.getConfig();
    assertFalse(
        afterGrace.isPreviousTokenConfigured(),
        "an out-of-grace previous token must not be reported as configured");
    assertNull(afterGrace.getPreviousTokenExpiresAt());
    assertTrue(afterGrace.isTokenConfigured(), "the primary token is unaffected");
  }

  @Test
  void invalidExpiryAndOverlapParametersAreRejectedWith400() {
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.generateToken(0, null))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.generateToken(3651, null))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.generateToken(null, -1))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> adaptor.generateToken(null, ScimAdminAdaptor.MAX_OVERLAP_MINUTES + 1))
            .getResponse()
            .getStatus());
    assertFalse(adaptor.getConfig().isTokenConfigured(), "rejected generation must not persist");
  }

  @Test
  void nonAdminCannotGenerateWithParamsOrRevokePrevious() {
    admin.set(false);
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> adaptor.generateToken(1, 60))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, adaptor::revokePreviousToken)
            .getResponse()
            .getStatus());
  }

  @Test
  void overlapRotationNeverPersistsPlaintextTokens() throws Exception {
    ScimTokenResult first = adaptor.generateToken(30, null);
    ScimTokenResult second = adaptor.generateToken(30, 60);

    String fileText = Files.readString(registryFile.get(), StandardCharsets.UTF_8);
    assertFalse(fileText.contains(first.getToken()));
    assertFalse(fileText.contains(second.getToken()));
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex(first.getToken())));
    assertTrue(fileText.contains(ScimConfigStore.sha256Hex(second.getToken())));
    assertTrue(fileText.contains("tokenExpiresAt"));
    assertTrue(fileText.contains("previousTokenHash"));
    assertTrue(fileText.contains("previousTokenExpiresAt"));
  }
}
