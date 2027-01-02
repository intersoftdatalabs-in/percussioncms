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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogAuditPage;
import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Last-modified entry metadata and explicit clear-secret (#9797): entries surface {@code
 * lastModifiedAt}/{@code lastModifiedBy} from the durable audit history even when not pending
 * restart; blank/masked saves still keep a stored secret; only the explicit Admin clear-secret
 * action removes a nullable secret (masked {@code CLEAR_SECRET} audit); required/non-secret keys
 * and non-Admin callers are rejected with nothing written. Runs entirely against {@code @TempDir}.
 */
@Tag("UnitTest")
class ConfigurationCatalogLastModifiedClearSecretTest {

  private static final String OLD_SECRET = "old-mail-secret-value";
  private static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Path auditPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(
        propsPath,
        String.join(
            "\n",
            "# test fixture",
            "bindPort=9992",
            "allowedOrigins=https://old.example.com",
            "auth.mail.host=smtp.example.com",
            "auth.mail.password=" + OLD_SECRET,
            ""),
        StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx</requestRoot>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    auditPath = tempDir.resolve("configuration-catalog-audit.jsonl");
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("allowedOrigins", "https://old.example.com");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return adaptor(adminChecker, ReadOnlyConfigDomains.Discovery::empty);
  }

  private ConfigurationCatalogAdaptor adaptor(
      BooleanSupplier adminChecker, Supplier<ReadOnlyConfigDomains.Discovery> discovery) {
    // Null audit sink: the production default sink appends to the durable audit store at
    // auditPath, which is exactly what last-modified enrichment reads back.
    return new ConfigurationCatalogAdaptor(
        () -> true,
        adminChecker,
        propsMap::get,
        () -> xmlMap,
        () -> propsPath,
        () -> xmlPath,
        (key, value) -> {
          ConfigurationCatalog.Definition def = ConfigurationCatalog.findByKey(key);
          Map<String, String> target =
              def != null && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(def.sourceFile())
                  ? xmlMap
                  : propsMap;
          if (value == null) {
            target.remove(key);
          } else {
            target.put(key, value);
          }
        },
        null,
        () -> "adminUser",
        Clock.fixed(NOW, ZoneOffset.UTC),
        discovery,
        () -> auditPath);
  }

  private String persistedProp(String key) throws Exception {
    return new PSProperties(propsPath.toString()).getProperty(key);
  }

  private long backupCount() throws Exception {
    try (Stream<Path> stream = Files.list(tempDir)) {
      return stream.filter(p -> p.getFileName().toString().contains(".bak.")).count();
    }
  }

  private String auditText() throws Exception {
    return Files.isRegularFile(auditPath)
        ? Files.readString(auditPath, StandardCharsets.UTF_8)
        : "";
  }

  @Test
  void seededAuditHistoryStampsLastModifiedWhenNotPendingRestart() throws Exception {
    // A prior value change (UPDATE by alice) followed by a metadata-only pending-restart CLEAR
    // (by bob): last-modified must name alice's value change, and with no pending record the
    // entry is not pending restart — changedBy/changedAt stay null (the #9797 gap).
    Files.writeString(
        auditPath,
        "{\"key\":\"bindPort\",\"action\":\"UPDATE\",\"actor\":\"alice\","
            + "\"timestamp\":\"2025-12-01T08:30:00Z\",\"sourceFile\":\"server.properties\","
            + "\"oldValueMasked\":\"9992\",\"newValueMasked\":\"9993\","
            + "\"restartRequired\":true,\"backupFileName\":\"server.properties.bak.1\"}\n"
            + "{\"key\":\"bindPort\",\"action\":\"CLEAR\",\"actor\":\"bob\","
            + "\"timestamp\":\"2025-12-02T09:00:00Z\",\"sourceFile\":\"server.properties\"}\n",
        StandardCharsets.UTF_8);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry entry = adaptor.findEntryByKey("bindPort");

    assertNotNull(entry);
    assertFalse(entry.getPendingRestart());
    assertNull(entry.getChangedBy());
    assertNull(entry.getChangedAt());
    assertEquals("2025-12-01T08:30:00Z", entry.getLastModifiedAt());
    assertEquals("alice", entry.getLastModifiedBy());

    // List path stamps the same snapshot metadata without any pending record.
    List<ConfigurationCatalogEntry> listed = adaptor.listEntries("bindPort", null, null);
    assertEquals(1, listed.size());
    assertEquals("alice", listed.get(0).getLastModifiedBy());
    assertEquals("2025-12-01T08:30:00Z", listed.get(0).getLastModifiedAt());
  }

  @Test
  void liveWriteStampsLastModifiedOnReturnedAndListedEntries() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry updated =
        adaptor.updateValue("allowedOrigins", "https://new.example.com");

    assertEquals(NOW.toString(), updated.getLastModifiedAt());
    assertEquals("adminUser", updated.getLastModifiedBy());
    ConfigurationCatalogEntry listed =
        adaptor.listEntries(null, null, null).stream()
            .filter(e -> "allowedOrigins".equals(e.getKey()))
            .findFirst()
            .orElseThrow();
    assertEquals("adminUser", listed.getLastModifiedBy());
    assertEquals(NOW.toString(), listed.getLastModifiedAt());
  }

  @Test
  void neverEditedKeyHasNoLastModifiedMetadata() {
    ConfigurationCatalogEntry entry = adaptor(() -> true).findEntryByKey("auth.mail.host");

    assertNotNull(entry);
    assertNull(entry.getLastModifiedAt());
    assertNull(entry.getLastModifiedBy());
  }

  @Test
  void blankSaveStillKeepsStoredSecret() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry kept = adaptor.updateValue("auth.mail.password", "");

    assertTrue(kept.getSecretConfigured());
    assertEquals(OLD_SECRET, persistedProp("auth.mail.password"));
    assertFalse(auditText().contains("CLEAR_SECRET"), "blank keep must not audit a removal");
  }

  @Test
  void clearSecretRemovesNullableSecretBacksUpAndAuditsMasked() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry cleared = adaptor.clearSecret("auth.mail.password");

    assertNotNull(cleared);
    assertFalse(cleared.getSecretConfigured());
    assertNull(cleared.getCurrentValue());
    assertNull(persistedProp("auth.mail.password"), "key must be removed, never blank-written");
    assertFalse(propsMap.containsKey("auth.mail.password"));
    assertTrue(backupCount() >= 1, "clear must back up the prior file first");
    // Masked CLEAR_SECRET audit: ******** -> <unset>, and the raw secret never reaches the store.
    String audit = auditText();
    assertTrue(audit.contains("\"CLEAR_SECRET\""), audit);
    assertTrue(audit.contains("********"), audit);
    assertTrue(audit.contains("<unset>"), audit);
    assertFalse(audit.contains(OLD_SECRET), "audit store must never contain a raw secret");
    // The clear itself is the most recent change: last-modified names this actor/instant.
    assertEquals(NOW.toString(), cleared.getLastModifiedAt());
    assertEquals("adminUser", cleared.getLastModifiedBy());
    // And the audit filter accepts the new action.
    ConfigurationCatalogAuditPage page =
        adaptor.auditEntries(
            "auth.mail.password", null, null, "CLEAR_SECRET", null, null, 0, 10);
    assertEquals(1, page.getTotal());
    ConfigurationCatalogAuditEntry row = page.getEntries().get(0);
    assertEquals("CLEAR_SECRET", row.getAction());
    assertEquals("********", row.getOldValueMasked());
    assertEquals("<unset>", row.getNewValueMasked());
  }

  @Test
  void clearSecretRejectsNonSecretKeyWithoutWriting() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    byte[] before = Files.readAllBytes(propsPath);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.clearSecret("auth.mail.host"));

    assertTrue(ex.getMessage().contains("auth.mail.host"));
    assertEquals("smtp.example.com", persistedProp("auth.mail.host"));
    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertFalse(auditText().contains("CLEAR_SECRET"));
  }

  @Test
  void clearSecretRejectsRequiredSecretWithoutWriting() throws Exception {
    // A discovered writable definition for a required (allowEmpty=false) secret: an integer-typed
    // secret pin. Clearing must be refused (400 semantics) with the stored value untouched.
    ConfigurationCatalog.Definition requiredSecret =
        new ConfigurationCatalog.Definition(
            "custom.requiredSecretPin",
            "Required secret PIN",
            "Test-only required secret",
            "Security",
            ConfigurationCatalog.SOURCE_SERVER_PROPERTIES,
            "integer",
            "9999",
            true,
            false,
            ConfigurationCatalog.VISIBILITY_ADMIN,
            false);
    propsMap.put("custom.requiredSecretPin", "4242");
    ConfigurationCatalogAdaptor adaptor =
        adaptor(
            () -> true,
            () ->
                new ReadOnlyConfigDomains.Discovery(
                    List.of(requiredSecret), Map.of("custom.requiredSecretPin", "4242")));

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.clearSecret("custom.requiredSecretPin"));

    assertTrue(ex.getMessage().contains("custom.requiredSecretPin"), ex.getMessage());
    assertEquals("4242", propsMap.get("custom.requiredSecretPin"));
    assertFalse(auditText().contains("CLEAR_SECRET"));
  }

  @Test
  void clearSecretIsAdminOnlyFailClosedBeforeLookup() {
    ConfigurationCatalogAdaptor designer = adaptor(() -> false);

    WebApplicationException known =
        assertThrows(
            WebApplicationException.class, () -> designer.clearSecret("auth.mail.password"));
    assertEquals(403, known.getResponse().getStatus());
    // Unknown keys also get 403 (no existence oracle for non-Admins).
    WebApplicationException unknown =
        assertThrows(WebApplicationException.class, () -> designer.clearSecret("no.such.key"));
    assertEquals(403, unknown.getResponse().getStatus());
  }

  @Test
  void clearSecretUnknownKeyReturnsNullAndUnconfiguredIsNoOp() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    assertNull(adaptor.clearSecret("no.such.key"));

    propsMap.remove("auth.mail.password");
    Files.writeString(
        propsPath, "bindPort=9992\nauth.mail.host=smtp.example.com\n", StandardCharsets.UTF_8);
    long backupsBefore = backupCount();

    ConfigurationCatalogEntry entry = adaptor.clearSecret("auth.mail.password");

    assertNotNull(entry);
    assertFalse(entry.getSecretConfigured());
    assertEquals(backupsBefore, backupCount(), "no-op clear must not back up or write");
    assertFalse(auditText().contains("CLEAR_SECRET"), "no-op clear must not audit");
  }

  // --- Optimistic concurrency on clear-secret (#9905) ---

  @Test
  void staleClearSecretExpectationIs409AndMasksTheCurrentSecret() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String token = adaptor.findEntryByKey("auth.mail.password").getConcurrencyToken();
    assertNotNull(token);
    assertFalse(token.contains(OLD_SECRET), "token must never expose the raw secret");
    byte[] before = Files.readAllBytes(propsPath);
    long backupsBefore = backupCount();

    for (String staleExpectation : List.of("v1.stale-token", OLD_SECRET, "********")) {
      WebApplicationException stale =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.clearSecret("auth.mail.password", staleExpectation));
      assertEquals(409, stale.getResponse().getStatus());
      assertFalse(
          stale.getMessage().contains(OLD_SECRET), "409 message must mask the current secret");
      assertTrue(stale.getMessage().contains("********"), stale.getMessage());
    }

    assertTrue(java.util.Arrays.equals(before, Files.readAllBytes(propsPath)));
    assertEquals(backupsBefore, backupCount(), "stale clear must not back up or write");
    assertEquals(OLD_SECRET, propsMap.get("auth.mail.password"));
    assertFalse(auditText().contains("CLEAR_SECRET"), "stale clear must not audit");

    // Fresh token clears the secret and audits; omitted expectation stays legacy.
    ConfigurationCatalogEntry cleared = adaptor.clearSecret("auth.mail.password", token);
    assertFalse(cleared.getSecretConfigured());
    assertNull(persistedProp("auth.mail.password"));
    assertTrue(auditText().contains("CLEAR_SECRET"));
  }

  @Test
  void clearSecretWithoutExpectedValueKeepsLegacyUnconditionalBehavior() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry cleared = adaptor.clearSecret("auth.mail.password");

    assertFalse(cleared.getSecretConfigured());
    assertNull(persistedProp("auth.mail.password"));
    assertTrue(auditText().contains("CLEAR_SECRET"));
  }
}
