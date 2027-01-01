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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.impl.PSSsoIdpConfigDao;
import com.percussion.services.auth.sso.IPSSsoIdpConfigStore;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import jakarta.persistence.EntityManagerFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.util.Base64;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Hermetic H2 proof of database-backed SSO IdP configuration persistence (#9798) through the real
 * adaptor and DAO: two adaptor instances over the same database model two cluster nodes. Provider
 * configuration (including encrypted client secrets and SP signing/encryption keys) saved on node
 * A resolves on node B and after a fresh adaptor ("restart"), deletes apply cluster-wide, secret
 * rotation re-encrypts the database rows, and the legacy {@code rxconfig/SsoIdp/idp-configs.json}
 * registry imports exactly once without overwriting database edits or resurrecting deleted
 * providers.
 */
@Tag("UnitTest")
class SsoIdpDbPersistenceHermeticTest extends PSHermeticH2SpringTestSupport {

  @TempDir Path tempDir;

  @BeforeEach
  void clearIdpTables() throws Exception {
    DataSource dataSource = bean(DataSource.class);
    try (Connection connection = dataSource.getConnection();
        Statement statement = connection.createStatement()) {
      statement.executeUpdate("DELETE FROM PSX_SSO_IDP_CONFIG");
      statement.executeUpdate("DELETE FROM PSX_SSO_IDP_CONFIG_IMPORT");
      // The state row is the pristine-vs-used witness for the legacy import guard, so a
      // pristine database simulation must clear it too (#9825 review).
      statement.executeUpdate("DELETE FROM PSX_SSO_IDP_CONFIG_STATE");
    }
  }

  @AfterEach
  void resetResolver() {
    SsoIdpConfigStoreResolver.resetForTest();
  }

  /** A fresh DAO over the shared H2 database models one cluster node. */
  private IPSSsoIdpConfigStore newNodeDao() {
    EntityManagerFactory emf = bean(EntityManagerFactory.class);
    PSSsoIdpConfigDao dao = new PSSsoIdpConfigDao();
    dao.setEntityManager(SharedEntityManagerCreator.createSharedEntityManager(emf));
    dao.setTransactionManager(bean(PlatformTransactionManager.class));
    return dao;
  }

  private static SsoIdpConfigAdaptor.SecretCipher fakeCipher() {
    return new SsoIdpConfigAdaptor.SecretCipher() {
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
  }

  private SsoIdpConfigAdaptor adaptorFor(IPSSsoIdpConfigStore store) {
    return new SsoIdpConfigAdaptor(
        () -> tempDir.resolve("idp-configs.json"),
        () -> true,
        fakeCipher(),
        SsoLiveIdpProbe.defaultFetcher(),
        () -> null,
        () -> store);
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

  private static SsoIdpConfig samlBody() {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.SAML);
    body.setEntityId("https://idp.example.com/saml");
    body.setSsoServiceUrl("https://idp.example.com/saml/sso");
    body.setIdpCertificate("MIICertIdp");
    body.setSigningCertificate("MIICertSp");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9798) — fake fixture key
    // proving database rows never contain plaintext key material.
    body.setSigningPrivateKey("sp-signing-key");
    body.setEncryptionCertificate("MIICertEnc");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9798) — fake fixture key
    // proving database rows never contain plaintext key material.
    body.setEncryptionPrivateKey("sp-encryption-key");
    return body;
  }

  @Test
  void providerSavedOnNodeAIsVisibleOnNodeBAndAfterRestart() {
    IPSSsoIdpConfigStore daoA = newNodeDao();
    SsoIdpConfigAdaptor nodeA = adaptorFor(daoA);
    SsoIdpConfigAdaptor nodeB = adaptorFor(newNodeDao());

    nodeA.saveConfig("okta", oidcBody());
    assertTrue(nodeA.isDatabaseBacked());
    assertNotNull(nodeB.getConfig("okta"));
    assertEquals(
        "plain-secret-value", nodeB.decryptSecrets("okta").orElseThrow().clientSecret());
    assertEquals(1, nodeB.listConfigs().size());

    // Stored row holds ciphertext only — never the plaintext secret.
    String stored = daoA.loadSnapshot().providers().get("okta");
    assertTrue(stored.contains("ENCFAKE:"));
    assertFalse(stored.contains("plain-secret-value"));

    SsoIdpConfig saml = samlBody();
    saml.setSecondarySigningCertificate("MIICertSp2");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9798) — fake fixture key.
    saml.setSecondarySigningPrivateKey("sp-secondary-signing-key");
    saml.setSecondaryEncryptionCertificate("MIICertEnc2");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9798) — fake fixture key.
    saml.setSecondaryEncryptionPrivateKey("sp-secondary-encryption-key");
    nodeA.saveConfig("adfs", saml);

    // Signing/encryption keys survive cross-node and after "restart" (fresh adaptor/DAO).
    SsoIdpConfigAdaptor restarted = adaptorFor(newNodeDao());
    SsoIdpConfigAdaptor.SsoSecrets secrets = restarted.decryptSecrets("adfs").orElseThrow();
    assertEquals("sp-signing-key", secrets.signingPrivateKey());
    assertEquals("sp-encryption-key", secrets.encryptionPrivateKey());
    assertEquals("sp-secondary-signing-key", secrets.secondarySigningPrivateKey());
    assertEquals("sp-secondary-encryption-key", secrets.secondaryEncryptionPrivateKey());
    assertNotNull(restarted.getConfig("adfs"));
    assertEquals(2, restarted.listConfigs().size());

    // Delete on node B is visible on node A and after restart.
    nodeB.deleteConfig("okta");
    assertNull(nodeA.getConfig("okta"));
    assertNull(adaptorFor(newNodeDao()).getConfig("okta"));
    assertEquals(1, daoA.providerCount());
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

    IPSSsoIdpConfigStore dao = newNodeDao();
    SsoIdpConfigAdaptor before =
        new SsoIdpConfigAdaptor(
            () -> tempDir.resolve("idp-configs.json"),
            () -> true,
            cipherV1,
            SsoLiveIdpProbe.defaultFetcher(),
            () -> null,
            () -> dao);
    before.saveConfig("okta", oidcBody());
    assertTrue(dao.loadSnapshot().providers().get("okta").contains("ENC1:"));

    SsoIdpConfigAdaptor after =
        new SsoIdpConfigAdaptor(
            () -> tempDir.resolve("idp-configs.json"),
            () -> true,
            cipherV2,
            SsoLiveIdpProbe.defaultFetcher(),
            () -> null,
            () -> newNodeDao());
    after.rotateSecrets();

    String rotated = dao.loadSnapshot().providers().get("okta");
    assertFalse(rotated.contains("ENC1:"), "old-key ciphertext must not survive rotation");
    assertTrue(rotated.contains("ENC2:"));
    assertEquals(
        "plain-secret-value", after.decryptSecrets("okta").orElseThrow().clientSecret());
  }

  @Test
  void legacyRegistryImportsOnceWithoutOverwritingDatabaseEdits() throws Exception {
    Path legacyFile = tempDir.resolve("idp-configs.json");
    Files.writeString(
        legacyFile,
        "{\"providers\":{"
            + "\"legacy-oidc\":{\"displayName\":\"Legacy OIDC\",\"type\":\"OIDC\","
            + "\"enabled\":true,\"issuer\":\"https://legacy.example.com\","
            + "\"clientId\":\"legacy-client\",\"encryptedClientSecret\":\"ENCFAKE:"
            + Base64.getEncoder().encodeToString(
                "legacy-secret".getBytes(StandardCharsets.UTF_8))
            + "\"}}}",
        StandardCharsets.UTF_8);

    IPSSsoIdpConfigStore dao = newNodeDao();
    assertTrue(SsoIdpConfigStoreResolver.importLegacyOnce(dao, legacyFile));
    assertTrue(dao.isLegacyImportRecorded());
    SsoIdpConfigAdaptor node = adaptorFor(dao);
    assertNotNull(node.getConfig("legacy-oidc"));
    assertEquals(
        "legacy-secret", node.decryptSecrets("legacy-oidc").orElseThrow().clientSecret());

    // Edit the imported provider in the database, then attempt a re-import: the edit survives.
    SsoIdpConfig edited = oidcBody();
    edited.setIssuer("https://edited.example.com");
    node.saveConfig("legacy-oidc", edited);
    assertFalse(SsoIdpConfigStoreResolver.importLegacyOnce(dao, legacyFile));
    assertEquals("https://edited.example.com", node.getConfig("legacy-oidc").getIssuer());

    // Delete the provider; a stale legacy file must never resurrect it.
    node.deleteConfig("legacy-oidc");
    assertFalse(SsoIdpConfigStoreResolver.importLegacyOnce(dao, legacyFile));
    assertNull(node.getConfig("legacy-oidc"));
    assertEquals(0, dao.providerCount());
  }
}
