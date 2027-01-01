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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.readiness.PSSsoIdpConfigReadinessInput;
import com.percussion.services.auth.sso.IPSSsoIdpConfigStore;
import com.percussion.services.auth.sso.PSSsoIdpConfigSnapshot;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Database-delegate seam of {@link SsoIdpConfigAdaptor} (#9798): with a database-backed store
 * installed, provider reads/writes delegate to it (shared across nodes), the legacy JSON file is
 * never touched, secret rotation re-encrypts stored ciphertext, the legacy registry imports once
 * through the resolver, and the readiness snapshot projects storage mode without secrets. The
 * existing file-mode adaptor tests keep exercising the legacy seam.
 */
@Tag("UnitTest")
class SsoIdpConfigAdaptorDatabaseTest {

  @TempDir Path tempDir;

  private Path registryFile;
  private FakeStore fake;
  private SsoIdpConfigAdaptor adaptor;

  /** In-memory stand-in for {@code PSSsoIdpConfigDao} with the same marker/empty-table rules. */
  static class FakeStore implements IPSSsoIdpConfigStore {
    private final Map<String, String> rows = new LinkedHashMap<>();
    private boolean importRecorded;
    private long version;

    @Override
    public PSSsoIdpConfigSnapshot loadSnapshot() {
      return new PSSsoIdpConfigSnapshot(version, rows);
    }

    @Override
    public void saveProvider(String providerId, String providerJson) {
      rows.put(providerId, providerJson);
      version++;
    }

    @Override
    public boolean deleteProvider(String providerId) {
      boolean removed = rows.remove(providerId) != null;
      if (removed) {
        version++;
      }
      return removed;
    }

    @Override
    public boolean replaceProvidersIfVersion(
        long expectedVersion, Map<String, String> providers) {
      if (expectedVersion != version) {
        return false;
      }
      rows.clear();
      if (providers != null) {
        providers.forEach(rows::put);
      }
      version++;
      return true;
    }

    @Override
    public int providerCount() {
      return rows.size();
    }

    @Override
    public boolean isLegacyImportRecorded() {
      return importRecorded;
    }

    @Override
    public boolean importLegacyIfNeeded(Map<String, String> providers) {
      if (importRecorded) {
        return false;
      }
      Map<String, String> valid = new LinkedHashMap<>();
      if (providers != null) {
        for (Map.Entry<String, String> entry : providers.entrySet()) {
          if (entry.getKey() != null
              && !entry.getKey().isBlank()
              && entry.getKey().trim().length() <= MAX_PROVIDER_ID_LENGTH
              && entry.getValue() != null) {
            valid.putIfAbsent(entry.getKey().trim(), entry.getValue());
          }
        }
      }
      // Mirror PSSsoIdpConfigDao: the version counter is the pristine-vs-used witness, so a
      // registry that was populated and emptied again (version > 0, no rows) still must not be
      // imported into — the stale legacy file would resurrect deleted providers (#9825 review).
      if (!rows.isEmpty() || version > 0) {
        importRecorded = true;
        version++;
        return true;
      }
      if (valid.isEmpty()) {
        importRecorded = true;
        version++;
        return true;
      }
      valid.forEach(rows::putIfAbsent);
      importRecorded = true;
      version++;
      return true;
    }
  }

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

  /** Key-version cipher whose decrypt accepts any prefix (previous-key fallback model). */
  private static SsoIdpConfigAdaptor.SecretCipher rotatingCipher(String prefix) {
    return new SsoIdpConfigAdaptor.SecretCipher() {
      @Override
      public String encrypt(String plaintext) {
        return prefix
            + ":"
            + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
      }

      @Override
      public String decrypt(String ciphertext) {
        if (ciphertext == null) {
          return null;
        }
        int colon = ciphertext.indexOf(':');
        return new String(
            Base64.getDecoder().decode(ciphertext.substring(colon + 1)), StandardCharsets.UTF_8);
      }
    };
  }

  private SsoIdpConfigAdaptor dbAdaptor(IPSSsoIdpConfigStore store, SsoIdpConfigAdaptor.SecretCipher cipher) {
    return new SsoIdpConfigAdaptor(
        () -> registryFile,
        () -> true,
        cipher != null ? cipher : FAKE_CIPHER,
        SsoLiveIdpProbe.defaultFetcher(),
        () -> null,
        () -> store);
  }

  @BeforeEach
  void setUp() {
    registryFile = tempDir.resolve("idp-configs.json");
    fake = new FakeStore();
    adaptor = dbAdaptor(fake, FAKE_CIPHER);
  }

  @AfterEach
  void resetResolver() {
    SsoIdpConfigStoreResolver.resetForTest();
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

  @Test
  void delegatesToDatabaseStoreAndNeverTouchesTheRegistryFile() {
    assertTrue(adaptor.isDatabaseBacked());
    assertFalse(adaptor.isLegacyImportRecorded());

    adaptor.saveConfig("okta", oidcBody());
    assertFalse(Files.exists(registryFile), "database mode must not write the JSON registry");
    assertEquals(1, fake.providerCount());
    String stored = fake.loadSnapshot().providers().get("okta");
    assertNotNull(stored);
    assertTrue(stored.contains("ENCFAKE:"));
    assertFalse(stored.contains("plain-secret-value"));

    // A second adaptor over the same store sees the provider (another cluster node / restart).
    SsoIdpConfigAdaptor nodeB = dbAdaptor(fake, FAKE_CIPHER);
    assertNotNull(nodeB.getConfig("okta"));
    assertEquals("plain-secret-value", nodeB.decryptSecrets("okta").orElseThrow().clientSecret());
    assertEquals(1, nodeB.listConfigs().size());

    nodeB.deleteConfig("okta");
    assertNull(adaptor.getConfig("okta"));
    assertEquals(0, fake.providerCount());
    assertFalse(Files.exists(registryFile));
  }

  @Test
  void rotationReencryptsDatabaseRowsUnderNewKey() {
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

    SsoIdpConfigAdaptor before = dbAdaptor(fake, cipherV1);
    before.saveConfig("okta", oidcBody());
    assertTrue(fake.loadSnapshot().providers().get("okta").contains("ENC1:"));

    SsoIdpConfigAdaptor after = dbAdaptor(fake, cipherV2);
    after.rotateSecrets();

    String rotated = fake.loadSnapshot().providers().get("okta");
    assertFalse(rotated.contains("ENC1:"), "old-key ciphertext must not survive rotation");
    assertTrue(rotated.contains("ENC2:"));
    assertEquals(
        "plain-secret-value", after.decryptSecrets("okta").orElseThrow().clientSecret());
  }

  @Test
  void rotationRetriesOnVersionConflictReloadingFreshSnapshot() {
    // Regression (#9825 review): another cluster node saves a provider between the rotation
    // snapshot and its version-guarded write. The rotation must reload and re-derive from the
    // fresh snapshot — preserving (and rotating) the concurrent provider — instead of giving
    // up (orphaning secrets under the single previous key) or re-writing the stale snapshot.
    SsoIdpConfigAdaptor.SecretCipher cipherV1 = rotatingCipher("ENC1");
    SsoIdpConfigAdaptor.SecretCipher cipherV2 = rotatingCipher("ENC2");
    class ConflictOnceStore extends FakeStore {
      boolean armed;
      boolean injected;
      int replaceAttempts;

      @Override
      public boolean replaceProvidersIfVersion(
          long expectedVersion, Map<String, String> providers) {
        replaceAttempts++;
        if (armed && !injected) {
          injected = true;
          // Concurrent node (still on the old key) creates "adfs" and bumps the version.
          dbAdaptor(this, cipherV1).saveConfig("adfs", oidcBody());
          return false;
        }
        return super.replaceProvidersIfVersion(expectedVersion, providers);
      }
    }
    ConflictOnceStore store = new ConflictOnceStore();
    dbAdaptor(store, cipherV1).saveConfig("okta", oidcBody());
    store.armed = true;

    SsoIdpConfigAdaptor after = dbAdaptor(store, cipherV2);
    after.rotateSecrets();

    assertTrue(store.injected, "test must actually inject the concurrent write");
    assertTrue(store.replaceAttempts >= 3, "rotated write must have been retried after reload");
    assertEquals(2, store.providerCount());
    String okta = store.loadSnapshot().providers().get("okta");
    String adfs = store.loadSnapshot().providers().get("adfs");
    assertNotNull(okta);
    assertNotNull(adfs, "concurrent provider must survive the retried rotation write");
    assertFalse(okta.contains("ENC1:"));
    assertFalse(adfs.contains("ENC1:"), "concurrent provider secrets must rotate on retry");
    assertTrue(okta.contains("ENC2:"));
    assertTrue(adfs.contains("ENC2:"));
    assertEquals(
        "plain-secret-value", after.decryptSecrets("okta").orElseThrow().clientSecret());
    assertEquals(
        "plain-secret-value", after.decryptSecrets("adfs").orElseThrow().clientSecret());
  }

  @Test
  void rotationGivesUpAfterBoundedAttemptsWhenEveryWriteConflicts() {
    // Persistent contention must terminate (bounded retry) and surface the conflict to the
    // caller — whose log line is the only signal before the previous key is overwritten.
    SsoIdpConfigAdaptor.SecretCipher cipherV1 = rotatingCipher("ENC1");
    SsoIdpConfigAdaptor.SecretCipher cipherV2 = rotatingCipher("ENC2");
    class AlwaysConflictStore extends FakeStore {
      boolean armed;
      int replaceAttempts;

      @Override
      public boolean replaceProvidersIfVersion(
          long expectedVersion, Map<String, String> providers) {
        replaceAttempts++;
        return !armed && super.replaceProvidersIfVersion(expectedVersion, providers);
      }
    }
    AlwaysConflictStore store = new AlwaysConflictStore();
    dbAdaptor(store, cipherV1).saveConfig("okta", oidcBody());
    store.replaceAttempts = 0;
    store.armed = true;

    SsoIdpConfigAdaptor after = dbAdaptor(store, cipherV2);
    jakarta.ws.rs.WebApplicationException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            jakarta.ws.rs.WebApplicationException.class, after::rotateSecrets);
    assertEquals(409, ex.getResponse().getStatus());
    assertEquals(SsoIdpConfigAdaptor.MAX_SECRET_ROTATION_ATTEMPTS, store.replaceAttempts);
    assertTrue(
        store.loadSnapshot().providers().get("okta").contains("ENC1:"),
        "failed rotation must not partially rewrite stored secrets");
  }

  @Test
  void legacyImportAfterDatabaseOnlyCreateAndDeleteAllDoesNotResurrect() throws Exception {
    // Mirror of the DAO hermetic regression (#9825 review) at the adaptor/resolver seam: a
    // database-only provider created and deleted again leaves an empty table with no marker;
    // a stale legacy file import must record the marker without resurrecting anything.
    adaptor.saveConfig("okta", oidcBody());
    adaptor.deleteConfig("okta");
    assertEquals(0, fake.providerCount());
    assertFalse(fake.isLegacyImportRecorded());

    Files.writeString(
        registryFile,
        "{\"providers\":{"
            + "\"legacy-oidc\":{\"displayName\":\"Legacy OIDC\",\"type\":\"OIDC\","
            + "\"enabled\":true,\"issuer\":\"https://legacy.example.com\","
            + "\"clientId\":\"legacy-client\","
            + "\"encryptedClientSecret\":\"ENCFAKE:"
            + Base64.getEncoder().encodeToString("legacy-secret".getBytes(StandardCharsets.UTF_8))
            + "\"}}}",
        StandardCharsets.UTF_8);

    assertTrue(SsoIdpConfigStoreResolver.importLegacyOnce(fake, registryFile));
    assertTrue(fake.isLegacyImportRecorded());
    assertEquals(0, fake.providerCount());
    assertNull(adaptor.getConfig("legacy-oidc"));
  }

  @Test
  void legacyRegistryImportsThroughTheResolverExactlyOnce() throws Exception {
    Files.writeString(
        registryFile,
        "{\"providers\":{"
            + "\"legacy-oidc\":{\"displayName\":\"Legacy OIDC\",\"type\":\"OIDC\","
            + "\"enabled\":true,\"issuer\":\"https://legacy.example.com\","
            + "\"clientId\":\"legacy-client\","
            + "\"encryptedClientSecret\":\"ENCFAKE:"
            + Base64.getEncoder().encodeToString("legacy-secret".getBytes(StandardCharsets.UTF_8))
            + "\"},"
            + "\"../evil\":{\"type\":\"OIDC\"}}}",
        StandardCharsets.UTF_8);

    assertTrue(SsoIdpConfigStoreResolver.importLegacyOnce(fake, registryFile));
    assertTrue(fake.isLegacyImportRecorded());
    assertNotNull(adaptor.getConfig("legacy-oidc"));
    assertEquals(
        "legacy-secret", adaptor.decryptSecrets("legacy-oidc").orElseThrow().clientSecret());
    assertNull(fake.loadSnapshot().providers().get("../evil"));

    // Second attempt is a no-op: the marker short-circuits the resolver.
    assertFalse(SsoIdpConfigStoreResolver.importLegacyOnce(fake, registryFile));
    assertEquals(1, fake.providerCount());
  }

  @Test
  void storeOutageReadsEmptyButRefusesMutations() {
    IPSSsoIdpConfigStore outage =
        new SsoIdpConfigAdaptorDatabaseTest.FakeStore() {
          @Override
          public PSSsoIdpConfigSnapshot loadSnapshot() {
            throw new IllegalStateException("database unavailable");
          }
        };
    SsoIdpConfigAdaptor broken = dbAdaptor(outage, FAKE_CIPHER);

    // Read-only listing degrades to empty (logged), matching an unreadable file.
    assertTrue(broken.listConfigs().isEmpty());
    // Mutations refuse to overwrite the registry (HTTP 500), matching strict file read.
    jakarta.ws.rs.WebApplicationException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            jakarta.ws.rs.WebApplicationException.class,
            () -> broken.saveConfig("okta", oidcBody()));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  void concurrentModificationRejectsStaleWriteWithConflict() {
    FakeStore conflict =
        new FakeStore() {
          @Override
          public boolean replaceProvidersIfVersion(
              long expectedVersion, Map<String, String> providers) {
            return false;
          }
        };
    SsoIdpConfigAdaptor stale = dbAdaptor(conflict, FAKE_CIPHER);
    jakarta.ws.rs.WebApplicationException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            jakarta.ws.rs.WebApplicationException.class,
            () -> stale.saveConfig("okta", oidcBody()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void unimportedLegacyRegistryBlocksMutationsUntilImportSucceeds() throws Exception {
    // A malformed legacy registry fails the one-time import; mutations must stay blocked so an
    // administrator cannot populate the empty table and strand the old configurations.
    Files.writeString(registryFile, "{not-json", StandardCharsets.UTF_8);
    assertTrue(adaptor.isLegacyMigrationRequired());
    assertFalse(SsoIdpConfigStoreResolver.importLegacyOnce(fake, registryFile));
    jakarta.ws.rs.WebApplicationException blocked =
        org.junit.jupiter.api.Assertions.assertThrows(
            jakarta.ws.rs.WebApplicationException.class,
            () -> adaptor.saveConfig("okta", oidcBody()));
    assertEquals(500, blocked.getResponse().getStatus());
    assertEquals(0, fake.providerCount());

    // Once the registry is repaired and the import records its marker, mutations proceed.
    Files.writeString(
        registryFile,
        "{\"providers\":{\"legacy-oidc\":{\"displayName\":\"Legacy\",\"type\":\"OIDC\","
            + "\"enabled\":true,\"issuer\":\"https://legacy.example.com\","
            + "\"clientId\":\"c\",\"encryptedClientSecret\":\"ENCFAKE:"
            + Base64.getEncoder().encodeToString("legacy-secret".getBytes(StandardCharsets.UTF_8))
            + "\"}}}",
        StandardCharsets.UTF_8);
    assertTrue(SsoIdpConfigStoreResolver.importLegacyOnce(fake, registryFile));
    assertFalse(adaptor.isLegacyMigrationRequired());
    adaptor.saveConfig("okta", oidcBody());
    assertEquals(2, fake.providerCount());
  }

  @Test
  void readinessSnapshotProjectsStorageModeWithoutSecrets() {
    adaptor.saveConfig("okta", oidcBody());
    fake.importRecorded = true;

    PSSsoIdpConfigReadinessInput snapshot =
        AuthReadinessAdaptor.toSsoIdpConfigReadinessInput(adaptor);
    assertTrue(snapshot.databaseBacked());
    assertTrue(snapshot.legacyImportRecorded());
    assertEquals(1, snapshot.providerCount());

    SsoIdpConfigAdaptor fileAdaptor =
        new SsoIdpConfigAdaptor(
            () -> registryFile,
            () -> true,
            FAKE_CIPHER,
            SsoLiveIdpProbe.defaultFetcher(),
            () -> null,
            () -> null);
    fileAdaptor.saveConfig("file-provider", oidcBody());
    PSSsoIdpConfigReadinessInput fileSnapshot =
        AuthReadinessAdaptor.toSsoIdpConfigReadinessInput(fileAdaptor);
    assertFalse(fileAdaptor.isDatabaseBacked());
    assertFalse(fileSnapshot.databaseBacked());
    assertFalse(fileSnapshot.legacyImportRecorded());
    assertEquals(1, fileSnapshot.providerCount());

    assertNull(AuthReadinessAdaptor.toSsoIdpConfigReadinessInput(null));
  }
}
