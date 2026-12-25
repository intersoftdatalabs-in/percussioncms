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
}
