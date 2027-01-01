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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Persistent configuration change audit history (#9190): accepted updates, import applies, and
 * rollbacks append durable secret-masked records (never dry runs or rejected/no-op writes);
 * queries enforce Admin-only RBAC before any read, filter by key/actor/sourceFile/since/until,
 * paginate newest-first with server-clamped limits, and never leak raw secrets through the store
 * file or the returned page.
 */
@Tag("UnitTest")
class ConfigurationCatalogAuditHistoryTest {

  private static final String OLD_SECRET = "audit-old-mail-secret-value";
  private static final String NEW_SECRET = "audit-new-mail-secret-value";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Path auditPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;
  private MutableClock clock;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(
        propsPath,
        String.join(
            "\n",
            "# test fixture",
            "bindPort=9992",
            "responseCloseDelay=10",
            "requireHTTPS=false",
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
            + "<userSessionTimeout>1800</userSessionTimeout>"
            + "<PSXSearchConfig fullTextSearchEnabled=\"yes\" maxSearchResult=\"-1\"/>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    auditPath = tempDir.resolve("configuration-catalog-audit.jsonl");
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("responseCloseDelay", "10");
    propsMap.put("requireHTTPS", "false");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
    xmlMap.put("userSessionTimeout", "1800");
    clock = new MutableClock(Instant.parse("2026-02-01T00:00:00Z"));
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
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
        clock,
        null,
        () -> auditPath);
  }

  private ConfigurationCatalogAdaptor adaptor(
      BooleanSupplier adminChecker,
      String actor,
      Consumer<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> sink) {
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
        sink,
        () -> actor,
        clock,
        null,
        () -> auditPath);
  }

  private static ConfigurationCatalogEntry importEntry(String key, String value) {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey(key);
    entry.setCurrentValue(value);
    return entry;
  }

  private String persistedAuditText() throws Exception {
    return Files.readString(auditPath, StandardCharsets.UTF_8);
  }

  @Test
  void updateAppendsDurableMaskedAuditRecordAndQueryReturnsIt() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry updated = adaptor.updateValue("bindPort", "8080");

    assertEquals("8080", updated.getCurrentValue());
    assertTrue(Files.isRegularFile(auditPath), "accepted update must persist an audit record");
    String persisted = persistedAuditText();
    assertTrue(persisted.contains("\"key\":\"bindPort\""));
    assertTrue(persisted.contains("\"action\":\"UPDATE\""));
    assertTrue(persisted.contains("\"actor\":\"adminUser\""));
    assertTrue(persisted.contains("\"timestamp\":\"2026-02-01T00:00:00Z\""));
    assertTrue(persisted.contains("\"sourceFile\":\"server.properties\""));
    assertTrue(persisted.contains("\"oldValueMasked\":\"9992\""));
    assertTrue(persisted.contains("\"newValueMasked\":\"8080\""));
    assertTrue(persisted.contains("\"restartRequired\":true"));
    assertTrue(persisted.contains("server.properties.bak."));

    var page = adaptor.auditEntries("bindPort", null, null, null, null, null, 0, 50);
    assertEquals(1, page.getTotal());
    assertEquals(0, page.getOffset());
    assertEquals(50, page.getLimit());
    assertEquals(1, page.getEntries().size());
    var entry = page.getEntries().get(0);
    assertEquals("bindPort", entry.getKey());
    assertEquals("UPDATE", entry.getAction());
    assertEquals("adminUser", entry.getActor());
    assertEquals("2026-02-01T00:00:00Z", entry.getTimestamp());
    assertEquals("server.properties", entry.getSourceFile());
    assertEquals("9992", entry.getOldValueMasked());
    assertEquals("8080", entry.getNewValueMasked());
    assertEquals(Boolean.TRUE, entry.getRestartRequired());
    assertNotNull(entry.getBackupFileName());
    assertTrue(entry.getBackupFileName().startsWith("server.properties.bak."));
  }

  @Test
  void secretUpdatePersistsOnlyMaskedValues() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    adaptor.updateValue("auth.mail.password", NEW_SECRET);

    String persisted = persistedAuditText();
    assertFalse(persisted.contains(OLD_SECRET), "audit file must never carry a raw old secret");
    assertFalse(persisted.contains(NEW_SECRET), "audit file must never carry a raw new secret");
    assertTrue(persisted.contains("\"oldValueMasked\":\"********\""));
    assertTrue(persisted.contains("\"newValueMasked\":\"********\""));

    var page = adaptor.auditEntries("auth.mail.password", null, null, null, null, null, 0, 50);
    assertEquals(1, page.getTotal());
    var entry = page.getEntries().get(0);
    assertEquals("********", entry.getOldValueMasked());
    assertEquals("********", entry.getNewValueMasked());
    assertFalse(entry.toString().contains(OLD_SECRET));
    assertFalse(entry.toString().contains(NEW_SECRET));
  }

  @Test
  void importApplyAuditsEachChangedKeyWhileDryRunAddsNothing() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    List<ConfigurationCatalogEntry> entries =
        List.of(importEntry("bindPort", "8080"), importEntry("responseCloseDelay", "20"));

    adaptor.importEntries(
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION, null, Boolean.TRUE, entries));
    assertFalse(
        Files.exists(auditPath), "dry-run import must not persist audit records");
    assertEquals(
        0, adaptor.auditEntries(null, null, null, null, null, null, 0, 50).getTotal());

    clock.advanceSeconds(30);
    var applied =
        adaptor.importEntries(
            new ConfigurationCatalogImportRequest(
                ConfigurationCatalogExport.SCHEMA_VERSION, null, Boolean.FALSE, entries));
    assertEquals(2, applied.getAppliedCount());

    var byKey = adaptor.auditEntries("bindPort", null, null, null, null, null, 0, 50);
    assertEquals(1, byKey.getTotal());
    var bindPortAudit = byKey.getEntries().get(0);
    assertEquals("IMPORT", bindPortAudit.getAction());
    assertEquals("server.properties", bindPortAudit.getSourceFile());
    assertEquals("9992", bindPortAudit.getOldValueMasked());
    assertEquals("8080", bindPortAudit.getNewValueMasked());
    assertEquals("2026-02-01T00:00:30Z", bindPortAudit.getTimestamp());
    assertNotNull(bindPortAudit.getBackupFileName());

    var all = adaptor.auditEntries(null, null, null, null, null, null, 0, 50);
    assertEquals(2, all.getTotal());
    assertEquals(2, all.getEntries().size());
    assertTrue(all.getEntries().stream().allMatch(e -> "IMPORT".equals(e.getAction())));
  }

  @Test
  void rollbackAuditsMaskedRollbackEntryNewestFirst() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    clock.advanceSeconds(5);
    adaptor.rollback("bindPort");

    var page = adaptor.auditEntries("bindPort", null, null, null, null, null, 0, 50);
    assertEquals(2, page.getTotal());
    var newest = page.getEntries().get(0);
    assertEquals("ROLLBACK", newest.getAction());
    assertEquals("8080", newest.getOldValueMasked());
    assertEquals("9992", newest.getNewValueMasked());
    assertEquals("2026-02-01T00:00:05Z", newest.getTimestamp());
    var older = page.getEntries().get(1);
    assertEquals("UPDATE", older.getAction());
    assertEquals("9992", older.getOldValueMasked());
    assertEquals("8080", older.getNewValueMasked());
  }

  @Test
  void auditQueryFiltersPaginatesAndClamps() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true, "alice", null);
    adaptor.updateValue("bindPort", "8080"); // T1 alice bindPort UPDATE
    clock.advanceSeconds(10);
    ConfigurationCatalogAdaptor bob = adaptor(() -> true, "bob", null);
    bob.updateValue("responseCloseDelay", "20"); // T2 bob responseCloseDelay UPDATE
    clock.advanceSeconds(10);
    adaptor.updateValue("requireHTTPS", "true"); // T3 alice requireHTTPS UPDATE
    clock.advanceSeconds(10);
    // T4 (#9702): the latest backup predates only the requireHTTPS update, so the file-wide
    // rollback of bindPort audits requireHTTPS (the one key that actually changes back).
    bob.rollback("bindPort");

    var all = adaptor.auditEntries(null, null, null, null, null, null, 0, 50);
    assertEquals(4, all.getTotal());
    assertEquals(4, all.getEntries().size());
    assertEquals("ROLLBACK", all.getEntries().get(0).getAction());
    assertEquals("requireHTTPS", all.getEntries().get(1).getKey());
    assertEquals("responseCloseDelay", all.getEntries().get(2).getKey());
    assertEquals("bindPort", all.getEntries().get(3).getKey());

    // #9702: bindPort itself matches the snapshot (already 8080), so no ROLLBACK record is
    // written for it — the rollback record names requireHTTPS, the key that reverted.
    assertEquals("requireHTTPS", all.getEntries().get(0).getKey());
    var byKey = adaptor.auditEntries("bindPort", null, null, null, null, null, 0, 50);
    assertEquals(1, byKey.getTotal());
    assertEquals("UPDATE", byKey.getEntries().get(0).getAction());

    var byActor = adaptor.auditEntries(null, "ALICE", null, null, null, null, 0, 50);
    assertEquals(2, byActor.getTotal());
    assertTrue(byActor.getEntries().stream().allMatch(e -> "alice".equals(e.getActor())));

    var bySource = adaptor.auditEntries(null, null, "SERVER.PROPERTIES", null, null, null, 0, 50);
    assertEquals(4, bySource.getTotal());

    var window =
        adaptor.auditEntries(
            null, null, null, null, "2026-02-01T00:00:10Z", "2026-02-01T00:00:20Z", 0, 50);
    assertEquals(2, window.getTotal());
    assertEquals("requireHTTPS", window.getEntries().get(0).getKey());
    assertEquals("responseCloseDelay", window.getEntries().get(1).getKey());

    var sinceOnly =
        adaptor.auditEntries(null, null, null, null, "2026-02-01T00:00:20Z", null, 0, 50);
    assertEquals(2, sinceOnly.getTotal());

    var untilOnly =
        adaptor.auditEntries(null, null, null, null, null, "2026-02-01T00:00:10Z", 0, 50);
    assertEquals(2, untilOnly.getTotal());

    var firstPage = adaptor.auditEntries(null, null, null, null, null, null, 0, 2);
    assertEquals(4, firstPage.getTotal());
    assertEquals(0, firstPage.getOffset());
    assertEquals(2, firstPage.getLimit());
    assertEquals(2, firstPage.getEntries().size());
    assertEquals("ROLLBACK", firstPage.getEntries().get(0).getAction());

    var secondPage = adaptor.auditEntries(null, null, null, null, null, null, 2, 2);
    assertEquals(4, secondPage.getTotal());
    assertEquals(2, secondPage.getOffset());
    assertEquals(2, secondPage.getEntries().size());
    assertEquals("responseCloseDelay", secondPage.getEntries().get(0).getKey());

    var partial = adaptor.auditEntries(null, null, null, null, null, null, 3, 2);
    assertEquals(4, partial.getTotal());
    assertEquals(1, partial.getEntries().size());

    var beyond = adaptor.auditEntries(null, null, null, null, null, null, 10, 2);
    assertEquals(4, beyond.getTotal());
    assertEquals(0, beyond.getEntries().size());

    var clampedOffset = adaptor.auditEntries(null, null, null, null, null, null, -5, 0);
    assertEquals(0, clampedOffset.getOffset());
    assertEquals(50, clampedOffset.getLimit());
    assertEquals(4, clampedOffset.getEntries().size());

    var clampedLimit = adaptor.auditEntries(null, null, null, null, null, null, 0, 999);
    assertEquals(200, clampedLimit.getLimit());
    assertEquals(4, clampedLimit.getEntries().size());

    var unknownKey = adaptor.auditEntries("no.such.key", null, null, null, null, null, 0, 50);
    assertEquals(0, unknownKey.getTotal());
    assertTrue(unknownKey.getEntries().isEmpty());

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.auditEntries(null, null, null, null, "not-a-date", null, 0, 50));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.auditEntries(null, null, null, null, null, "not-a-date", 0, 50));
  }

  @Test
  void auditIsAdminOnlyBeforeAnyReadOrDateParsing() {
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);
    // RBAC runs before date validation or any store read: malformed bounds still yield 403.
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.auditEntries("bindPort", null, null, null, "not-a-date", null, 0, 50));
    assertEquals(403, ex.getResponse().getStatus());
    assertFalse(Files.exists(auditPath));
  }

  @Test
  void persistenceFailureDoesNotFailAcceptedWriteOrCreateRawAuditFile() throws Exception {
    Path blocker = tempDir.resolve("not-a-directory");
    Files.writeString(blocker, "file blocks directory creation", StandardCharsets.UTF_8);
    Path unusableAuditPath = blocker.resolve("audit.jsonl");
    List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> sinkAudits = new ArrayList<>();
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            (key, value) -> propsMap.put(key, value),
            sinkAudits::add,
            () -> "adminUser",
            clock,
            null,
            () -> unusableAuditPath);

    // With a custom sink the legacy behavior is unchanged; no default persistence occurs.
    ConfigurationCatalogEntry updated = adaptor.updateValue("bindPort", "8080");
    assertEquals("8080", updated.getCurrentValue());
    assertEquals(1, sinkAudits.size());
    assertFalse(Files.exists(unusableAuditPath));

    // With the default sink a persistence failure is logged, never failing the accepted write.
    ConfigurationCatalogAdaptor defaultSink =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            (key, value) -> propsMap.put(key, value),
            null,
            () -> "adminUser",
            clock,
            null,
            () -> unusableAuditPath);
    ConfigurationCatalogEntry saved = defaultSink.updateValue("bindPort", "8081");
    assertEquals("8081", saved.getCurrentValue());
    assertEquals("8081", new PSProperties(propsPath.toString()).getProperty("bindPort"));
    assertEquals(0, defaultSink.auditEntries(null, null, null, null, null, null, 0, 50).getTotal());
  }

  @Test
  void auditActionFilterMatchesCaseInsensitivelyAndRejectsUnknownValues() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080"); // UPDATE
    clock.advanceSeconds(10);
    adaptor.rollback("bindPort"); // ROLLBACK
    clock.advanceSeconds(10);
    adaptor.updateValue("bindPort", "8080"); // UPDATE again so the reset below is meaningful
    clock.advanceSeconds(10);
    adaptor.resetToDefault("bindPort"); // RESET (#9481): back to shipped default 9992

    var updates = adaptor.auditEntries(null, null, null, "UPDATE", null, null, 0, 50);
    assertEquals(2, updates.getTotal());
    assertTrue(updates.getEntries().stream().allMatch(e -> "UPDATE".equals(e.getAction())));

    var rollbacks = adaptor.auditEntries(null, null, null, "rollback", null, null, 0, 50);
    assertEquals(1, rollbacks.getTotal());
    assertEquals("ROLLBACK", rollbacks.getEntries().get(0).getAction());

    // #9481: RESET is an accepted audit action filter (case-insensitive), and the reset row
    // is the newest record with the default as its masked new value.
    var resets = adaptor.auditEntries(null, null, null, " reset ", null, null, 0, 50);
    assertEquals(1, resets.getTotal());
    assertEquals("RESET", resets.getEntries().get(0).getAction());
    assertEquals("8080", resets.getEntries().get(0).getOldValueMasked());
    assertEquals("9992", resets.getEntries().get(0).getNewValueMasked());
    var resetsExport =
        adaptor.exportAuditEntries(null, null, null, "RESET", null, null);
    assertEquals(1, resetsExport.size());

    var imports = adaptor.auditEntries(null, null, null, " Import ", null, null, 0, 50);
    assertEquals(0, imports.getTotal());

    var allActions = adaptor.auditEntries(null, null, null, "  ", null, null, 0, 50);
    assertEquals(4, allActions.getTotal());

    // Combined filters: action composes with key/actor instead of replacing them.
    var combined = adaptor.auditEntries("bindPort", "ADMINUSER", null, "update", null, null, 0, 50);
    assertEquals(2, combined.getTotal());
    var wrongActor = adaptor.auditEntries(null, "bob", null, "UPDATE", null, null, 0, 50);
    assertEquals(0, wrongActor.getTotal());

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.auditEntries(null, null, null, "DELETE", null, null, 0, 50));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.auditEntries(null, null, null, "UPDAT", null, null, 0, 50));
  }

  @Test
  void exportReturnsAllMatchingMaskedEntriesNewestFirst() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true, "alice", null);
    adaptor.updateValue("bindPort", "8080"); // UPDATE alice
    clock.advanceSeconds(10);
    adaptor.updateValue("auth.mail.password", NEW_SECRET); // UPDATE alice, secret
    clock.advanceSeconds(10);
    ConfigurationCatalogAdaptor bob = adaptor(() -> true, "bob", null);
    bob.rollback("bindPort"); // ROLLBACK bob

    var all = adaptor.exportAuditEntries(null, null, null, null, null, null);
    assertEquals(3, all.size());
    assertEquals("ROLLBACK", all.get(0).getAction());
    assertEquals("********", all.get(1).getOldValueMasked());
    assertEquals("********", all.get(1).getNewValueMasked());
    assertEquals("9992", all.get(2).getOldValueMasked());
    assertEquals("8080", all.get(2).getNewValueMasked());

    var updates = adaptor.exportAuditEntries(null, null, null, "update", null, null);
    assertEquals(2, updates.size());
    assertTrue(updates.stream().allMatch(e -> "UPDATE".equals(e.getAction())));
    for (var exported : updates) {
      assertFalse(exported.getOldValueMasked().contains(NEW_SECRET));
      assertFalse(exported.getNewValueMasked().contains(NEW_SECRET));
      assertFalse(exported.getOldValueMasked().contains(OLD_SECRET));
    }

    var bobsRollbacks = adaptor.exportAuditEntries(null, "BOB", null, "ROLLBACK", null, null);
    assertEquals(1, bobsRollbacks.size());
    assertEquals("bob", bobsRollbacks.get(0).getActor());

    var window =
        adaptor.exportAuditEntries(
            null, null, null, null, "2026-02-01T00:00:10Z", "2026-02-01T00:00:10Z");
    assertEquals(1, window.size());
    assertEquals("auth.mail.password", window.get(0).getKey());

    var none = adaptor.exportAuditEntries("no.such.key", null, null, null, null, null);
    assertTrue(none.isEmpty());

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.exportAuditEntries(null, null, null, "DELETE", null, null));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.exportAuditEntries(null, null, null, null, "not-a-date", null));
  }

  @Test
  void exportReMasksRawSecretValuesFromTamperedStoreLines() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("auth.mail.password", NEW_SECRET);
    // A store line written by a buggy/older build (or tampered with) carrying raw credentials
    // must never reach an export: secret catalog keys and credential-looking unknown keys are
    // re-masked, while non-secret values pass through.
    // Append order (not timestamp) defines newest-first order, so the secret line is last.
    String tampered =
        "{\"key\":\"some.apiKey\",\"action\":\"UPDATE\",\"actor\":\"mallory\","
            + "\"timestamp\":\"2026-02-01T00:30:00Z\",\"sourceFile\":\"server.properties\","
            + "\"oldValueMasked\":\"raw-api-key\",\"newValueMasked\":\"raw-api-key-2\","
            + "\"restartRequired\":false}\n"
            + "{\"key\":\"auth.mail.password\",\"action\":\"UPDATE\",\"actor\":\"mallory\","
            + "\"timestamp\":\"2026-02-01T01:00:00Z\",\"sourceFile\":\"server.properties\","
            + "\"oldValueMasked\":\"raw-old-cred\",\"newValueMasked\":\"raw-new-cred\","
            + "\"restartRequired\":true,\"backupFileName\":\"server.properties.bak.x\"}\n";
    Files.writeString(
        auditPath,
        tampered,
        StandardCharsets.UTF_8,
        java.nio.file.StandardOpenOption.APPEND);

    var exported = adaptor.exportAuditEntries(null, null, null, null, null, null);
    assertEquals(3, exported.size());
    // Newest first: the tampered secret line leads, fully re-masked.
    assertEquals("auth.mail.password", exported.get(0).getKey());
    assertEquals("********", exported.get(0).getOldValueMasked());
    assertEquals("********", exported.get(0).getNewValueMasked());
    // Credential-looking unknown key: heuristic re-mask applies too.
    assertEquals("some.apiKey", exported.get(1).getKey());
    assertEquals("********", exported.get(1).getOldValueMasked());
    assertEquals("********", exported.get(1).getNewValueMasked());
    for (var entry : exported) {
      assertFalse(entry.getOldValueMasked().contains("raw-"));
      assertFalse(entry.getNewValueMasked().contains("raw-"));
    }
  }

  @Test
  void exportAndActionFilterAreAdminOnlyBeforeValidation() {
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);
    // RBAC precedes action/date validation on both paths: bad values still yield 403, never 400.
    WebApplicationException exportEx =
        assertThrows(
            WebApplicationException.class,
            () -> denied.exportAuditEntries(null, null, null, "DELETE", "not-a-date", null));
    assertEquals(403, exportEx.getResponse().getStatus());
    WebApplicationException listEx =
        assertThrows(
            WebApplicationException.class,
            () -> denied.auditEntries(null, null, null, "DELETE", "not-a-date", null, 0, 50));
    assertEquals(403, listEx.getResponse().getStatus());
    assertFalse(Files.exists(auditPath));
  }

  @Test
  void auditStatsAreAdminOnlyAndReflectLiveRetentionKeys() {
    // Non-Admin: fail-closed 403 before any store read (no audit file appears).
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, denied::auditStats);
    assertEquals(403, ex.getResponse().getStatus());
    assertFalse(Files.exists(auditPath));

    // Admin with tightened live retention keys: two accepted updates retain only the newest
    // record and rotate the pruned one; stats report the effective limits and pruning.
    propsMap.put("configCatalog.audit.maxEntries", "1");
    // Age pruning stays off here: the store clock is real time while entry timestamps come
    // from the fake adaptor clock (age pruning is covered in the store test with an
    // injected clock); count-based rotation is what this test proves.
    propsMap.put("configCatalog.audit.maxAgeDays", "0");
    propsMap.put("configCatalog.audit.rotatedMaxEntries", "10");
    ConfigurationCatalogAdaptor admin = adaptor(() -> true);
    admin.updateValue("bindPort", "8080");
    clock.advanceSeconds(60);
    admin.updateValue("bindPort", "8888");

    var stats = admin.auditStats();
    assertEquals(1, stats.getRetainedCount());
    assertEquals(1, stats.getMaxEntries());
    assertEquals(0, stats.getMaxAgeDays());
    assertEquals(10, stats.getRotatedMaxEntries());
    assertEquals(1, stats.getRotatedCount());
    assertEquals(1, stats.getPrunedCount());
    assertTrue(stats.isPruningOccurred());
    assertEquals("2026-02-01T00:01:00Z", stats.getNewestTimestamp());
    assertEquals(stats.getNewestTimestamp(), stats.getOldestTimestamp());
  }

  @Test
  void auditStatsDefaultsWhenRetentionKeysAbsent() {
    var stats = adaptor(() -> true).auditStats();
    assertEquals(0, stats.getRetainedCount());
    assertEquals(2000, stats.getMaxEntries());
    assertEquals(0, stats.getMaxAgeDays());
    assertEquals(2000, stats.getRotatedMaxEntries());
    assertEquals(0, stats.getPrunedCount());
    assertFalse(stats.isPruningOccurred());
    assertEquals(null, stats.getOldestTimestamp());
    assertEquals(null, stats.getNewestTimestamp());
  }

  @Test
  void importChangingSeveralRetentionKeysAppliesFinalPolicyBeforeAuditing() throws Exception {
    // Regression (#9839 review): an import that lowers maxEntries in an earlier row and raises
    // rotatedMaxEntries in a later row must apply the FINAL policy to every audit append.
    // Under the old interleaved live+audit loop the first append pruned under the transient
    // policy (maxEntries=1, rotation still disabled) and permanently discarded history.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    clock.advanceSeconds(60);
    adaptor.updateValue("bindPort", "8888");
    clock.advanceSeconds(60);
    adaptor.updateValue("bindPort", "9992");
    // Steady state before the import: rotation disabled, three records retained.
    propsMap.put("configCatalog.audit.rotatedMaxEntries", "0");
    clock.advanceSeconds(60);

    var applied =
        adaptor.importEntries(
            new ConfigurationCatalogImportRequest(
                ConfigurationCatalogExport.SCHEMA_VERSION,
                null,
                Boolean.FALSE,
                List.of(
                    importEntry("configCatalog.audit.maxEntries", "1"),
                    importEntry("configCatalog.audit.rotatedMaxEntries", "10"))));
    assertEquals(2, applied.getAppliedCount());

    Path rotated = ConfigurationCatalogAuditStore.rotatedFile(auditPath);
    assertTrue(Files.isRegularFile(rotated), "pruned history must rotate under the final policy");
    String archived = Files.readString(rotated, StandardCharsets.UTF_8);
    assertTrue(
        archived.contains("\"key\":\"bindPort\""),
        "pre-import history must be archived, not discarded: " + archived);
    var stats = adaptor.auditStats();
    assertEquals(1, stats.getRetainedCount());
    assertEquals(1, stats.getMaxEntries());
    assertEquals(10, stats.getRotatedMaxEntries());
    assertTrue(stats.getPrunedCount() >= 3, "all displaced records must count as pruned");
    assertTrue(stats.isPruningOccurred());
  }

  /** Controllable UTC clock so audit timestamps and date-range filters are deterministic. */
  static final class MutableClock extends Clock {
    private Instant instant;

    MutableClock(Instant instant) {
      this.instant = instant;
    }

    void advanceSeconds(long seconds) {
      this.instant = this.instant.plusSeconds(seconds);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return instant;
    }
  }
}
