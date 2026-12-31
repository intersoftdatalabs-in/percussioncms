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

package com.percussion.rest.sso;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Bundle envelope redaction and import-request defaults for {@code GET /sso/idp-configs/export}
 * and {@code POST /sso/idp-configs/import} (#9568, parent #8977).
 */
@Tag("UnitTest")
public class SsoIdpConfigBundleTest {

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private static SsoIdpConfig provider() {
    SsoIdpConfig cfg = new SsoIdpConfig();
    cfg.setId("okta");
    cfg.setType(SsoProviderType.OIDC);
    cfg.setIssuer("https://idp.example.com");
    cfg.setClientId("cms");
    cfg.setDisplayName("Okta");
    return cfg;
  }

  @Test
  public void toRedactedJsonNeverEmitsSecretValuesEvenWhenPopulatedInMemory() throws Exception {
    SsoIdpConfig cfg = provider();
    // A producer must never hand secrets to the bundle, but even if it does the serializer
    // drops them: write-only fields stay out and only the configured flag adds a placeholder.
    cfg.setClientSecret("should-never-serialize");
    cfg.setSigningPrivateKey("should-never-serialize-key");
    cfg.setEncryptionPrivateKey("should-never-serialize-enc");
    cfg.setSecondarySigningPrivateKey("should-never-serialize-2");
    cfg.setSecondaryEncryptionPrivateKey("should-never-serialize-2enc");
    cfg.setClientSecretConfigured(true);
    cfg.setSigningPrivateKeyConfigured(true);
    cfg.setEncryptionPrivateKeyConfigured(false);
    SsoIdpConfigBundle bundle =
        new SsoIdpConfigBundle(
            SsoIdpConfigBundle.FORMAT,
            SsoIdpConfigBundle.SCHEMA_VERSION,
            "2026-12-31T00:00:00Z",
            List.of(cfg));

    String json = bundle.toRedactedJson();

    assertFalse(json.contains("should-never-serialize"), "secret value leaked into export JSON");
    JsonNode root = MAPPER.readTree(json);
    JsonNode providerNode = root.path("providers").get(0);
    assertEquals(SsoIdpConfigBundle.REDACTED, providerNode.path("clientSecret").asString());
    assertEquals(SsoIdpConfigBundle.REDACTED, providerNode.path("signingPrivateKey").asString());
    assertFalse(
        providerNode.has("encryptionPrivateKey"),
        "unconfigured secrets must stay absent, not placeholdered");
    assertFalse(providerNode.has("secondarySigningPrivateKey"));
    assertFalse(providerNode.has("secondaryEncryptionPrivateKey"));
    assertTrue(providerNode.path("clientSecretConfigured").asBoolean());
    assertEquals("okta", providerNode.path("id").asString());
    assertEquals("https://idp.example.com", providerNode.path("issuer").asString());
  }

  @Test
  public void toRedactedJsonFillsMissingEnvelopeDefaults() throws Exception {
    SsoIdpConfigBundle bundle = new SsoIdpConfigBundle();
    bundle.setProviders(null);

    JsonNode root = MAPPER.readTree(bundle.toRedactedJson());

    assertEquals(SsoIdpConfigBundle.FORMAT, root.path("format").asString());
    assertEquals(SsoIdpConfigBundle.SCHEMA_VERSION, root.path("schemaVersion").asString());
    assertTrue(root.path("providers").isArray());
    assertEquals(0, root.path("providers").size());
  }

  @Test
  public void importRequestDryRunDefaultsTrue() {
    SsoIdpConfigImportRequest absent = new SsoIdpConfigImportRequest();
    assertTrue(absent.isDryRunEnabled());
    absent.setDryRun(Boolean.TRUE);
    assertTrue(absent.isDryRunEnabled());
    absent.setDryRun(Boolean.FALSE);
    assertFalse(absent.isDryRunEnabled());
  }

  @Test
  public void importResultNormalizesNullRows() {
    SsoIdpConfigImportResult result = new SsoIdpConfigImportResult();
    result.setRows(null);
    assertTrue(result.getRows().isEmpty());
    assertNull(result.getApplied());
  }

  @Test
  public void importRowActionConstantsAreStable() {
    assertEquals("CREATE", SsoIdpConfigImportRow.ACTION_CREATE);
    assertEquals("UPDATE", SsoIdpConfigImportRow.ACTION_UPDATE);
    assertEquals("ERROR", SsoIdpConfigImportRow.ACTION_ERROR);
  }
}
