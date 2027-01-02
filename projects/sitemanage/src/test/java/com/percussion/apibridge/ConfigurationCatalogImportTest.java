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

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Redacted configuration catalog import (#9120): dry-run diff/validation rows, apply gating on
 * invalid/unknown rows, masked-secret sentinel skip, timestamped backup + atomic multi-file apply,
 * masked audit rows, pending-restart recording, and fail-closed Admin RBAC. Runs entirely against
 * {@code @TempDir} backing files — never the real rxconfig tree.
 */
@Tag("UnitTest")
class ConfigurationCatalogImportTest {

  private static final String OLD_SECRET = "old-mail-secret-value";
  private static final String NEW_SECRET = "new-mail-secret-value";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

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
            "communities_enabled=no",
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
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("responseCloseDelay", "10");
    propsMap.put("communities_enabled", "no");
    propsMap.put("requireHTTPS", "false");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
    xmlMap.put("userSessionTimeout", "1800");
    audits = new ArrayList<>();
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
        audits::add,
        () -> "adminUser",
        Clock.fixed(Instant.parse("2026-12-25T10:15:30Z"), ZoneOffset.UTC));
  }

  private static ConfigurationCatalogEntry importEntry(String key, String proposedValue) {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey(key);
    entry.setCurrentValue(proposedValue);
    return entry;
  }

  private static ConfigurationCatalogImportRequest request(
      Boolean dryRun, ConfigurationCatalogEntry... entries) {
    return new ConfigurationCatalogImportRequest(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        "2026-12-24T00:00:00Z",
        dryRun,
        List.of(entries));
  }

  private static ConfigurationCatalogImportRequest selectiveRequest(
      Boolean dryRun, List<String> selectedKeys, ConfigurationCatalogEntry... entries) {
    return new ConfigurationCatalogImportRequest(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        "2026-12-24T00:00:00Z",
        dryRun,
        selectedKeys,
        List.of(entries));
  }

  private static ConfigurationCatalogImportRow rowByKey(
      ConfigurationCatalogImportResult result, String key) {
    return result.getRows().stream()
        .filter(r -> key.equals(r.getKey()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing row for " + key));
  }

  private String persistedProp(String key) throws Exception {
    return new PSProperties(propsPath.toString()).getProperty(key);
  }

  private long backupCount() throws Exception {
    try (Stream<Path> stream = Files.list(tempDir)) {
      return stream.filter(p -> p.getFileName().toString().contains(".bak.")).count();
    }
  }

  @Test
  void dryRunComputesTypedDiffRowsAndNeverTouchesFiles() throws Exception {
    byte[] propsBefore = Files.readAllBytes(propsPath);
    byte[] xmlBefore = Files.readAllBytes(xmlPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importEntries(
            request(
                Boolean.TRUE,
                importEntry("bindPort", "8080"),
                importEntry("responseCloseDelay", "10"),
                importEntry("requireHTTPS", "maybe"),
                importEntry("auth.mail.password", "********"),
                importEntry("no.such.key", "x")));

    assertTrue(result.getDryRun());
    assertFalse(result.getApplied());
    assertEquals(0, result.getAppliedCount());
    assertEquals(1, result.getChangedCount());
    assertEquals(1, result.getUnchangedCount());
    assertEquals(2, result.getInvalidCount());
    assertEquals(1, result.getSkippedCount());
    assertEquals(List.of("bindPort"), result.getRestartRequiredKeys());
    assertTrue(result.getBackupFileNames().isEmpty());

    ConfigurationCatalogImportRow changed = rowByKey(result, "bindPort");
    assertEquals(ConfigurationCatalogImportRow.STATUS_CHANGED, changed.getStatus());
    assertEquals("server.properties", changed.getSourceFile());
    assertEquals("9992", changed.getCurrentValue());
    assertEquals("8080", changed.getProposedValue());
    assertTrue(changed.getRestartRequired());
    assertNull(changed.getValidationError());

    ConfigurationCatalogImportRow unchanged = rowByKey(result, "responseCloseDelay");
    assertEquals(ConfigurationCatalogImportRow.STATUS_UNCHANGED, unchanged.getStatus());
    assertFalse(unchanged.getRestartRequired());

    ConfigurationCatalogImportRow invalid = rowByKey(result, "requireHTTPS");
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, invalid.getStatus());
    assertNotNull(invalid.getValidationError());
    assertTrue(invalid.getValidationError().contains("requireHTTPS"));

    ConfigurationCatalogImportRow secret = rowByKey(result, "auth.mail.password");
    assertEquals(ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET, secret.getStatus());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, secret.getCurrentValue());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, secret.getProposedValue());

    ConfigurationCatalogImportRow unknown = rowByKey(result, "no.such.key");
    assertEquals(ConfigurationCatalogImportRow.STATUS_UNKNOWN_KEY, unknown.getStatus());
    assertTrue(unknown.getValidationError().contains("no.such.key"));
    assertNull(unknown.getCurrentValue());

    assertEquals(new String(propsBefore, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(new String(xmlBefore, StandardCharsets.UTF_8), Files.readString(xmlPath));
    assertEquals(0, backupCount(), "dry-run must not create backups");
    assertTrue(audits.isEmpty(), "dry-run must not audit changes");
    assertEquals("9992", propsMap.get("bindPort"));
    assertFalse(adaptor.findEntryByKey("bindPort").getPendingRestart());
  }

  @Test
  void dryRunDefaultsTrueWhenFlagIsMissing() throws Exception {
    ConfigurationCatalogImportRequest noFlag =
        new ConfigurationCatalogImportRequest(
            null, null, null, List.of(importEntry("bindPort", "8080")));
    ConfigurationCatalogImportResult result = adaptor(() -> true).importEntries(noFlag);
    assertTrue(result.getDryRun());
    assertFalse(result.getApplied());
    assertEquals(1, result.getChangedCount());
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals(0, backupCount());
  }

  @Test
  void applyWritesAtomicallyBacksUpAuditsMaskedAndMarksPendingRestart() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importEntries(
            request(
                Boolean.FALSE,
                importEntry("bindPort", "8080"),
                importEntry("responseCloseDelay", "25"),
                importEntry("auth.mail.host", "smtp2.example.com"),
                importEntry("requestRoot", "Rhythmyx2"),
                importEntry("auth.mail.password", "********")));

    assertFalse(result.getDryRun());
    assertTrue(result.getApplied());
    assertEquals(4, result.getChangedCount());
    assertEquals(4, result.getAppliedCount());
    assertEquals(1, result.getSkippedCount());
    assertEquals(List.of("bindPort", "auth.mail.host", "requestRoot"), result.getRestartRequiredKeys());
    assertEquals(2, result.getBackupFileNames().size(), "one backup per touched source file");
    for (String backup : result.getBackupFileNames()) {
      assertFalse(backup.contains("/") || backup.contains("\\"), "backup name only, no paths");
    }
    assertTrue(backupCount() >= 2);

    assertEquals("8080", persistedProp("bindPort"));
    assertEquals("25", persistedProp("responseCloseDelay"));
    assertEquals("smtp2.example.com", persistedProp("auth.mail.host"));
    assertEquals(OLD_SECRET, persistedProp("auth.mail.password"), "masked sentinel must not overwrite");
    assertTrue(Files.readString(xmlPath).contains("Rhythmyx2"));
    assertEquals("8080", propsMap.get("bindPort"));
    assertEquals("Rhythmyx2", xmlMap.get("requestRoot"));

    assertTrue(adaptor.findEntryByKey("bindPort").getPendingRestart());
    assertTrue(adaptor.findEntryByKey("requestRoot").getPendingRestart());
    assertFalse(adaptor.findEntryByKey("responseCloseDelay").getPendingRestart());

    assertEquals(4, audits.size());
    for (var audit : audits) {
      assertEquals("IMPORT", audit.action());
      assertEquals("adminUser", audit.actor());
      assertNotNull(audit.backupFileName());
      assertNotNull(audit.timestamp());
      assertFalse(audit.toString().contains(OLD_SECRET));
      assertFalse(audit.toString().contains(NEW_SECRET));
    }
    var passwordAudit =
        audits.stream().filter(a -> "auth.mail.password".equals(a.key())).findFirst();
    assertTrue(passwordAudit.isEmpty(), "skipped secret must not produce an audit change row");
    var bindAudit = audits.stream().filter(a -> "bindPort".equals(a.key())).findFirst().orElseThrow();
    assertEquals("9992", bindAudit.oldValueMasked());
    assertEquals("8080", bindAudit.newValueMasked());
  }

  @Test
  void applyWithOnlyMaskedSecretSentinelsWritesNothing() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogImportResult result =
        adaptor(() -> true)
            .importEntries(
                request(
                    Boolean.FALSE,
                    importEntry("auth.mail.password", "********"),
                    importEntry("responseCloseDelay", "10")));

    assertTrue(result.getApplied());
    assertEquals(0, result.getAppliedCount());
    assertEquals(1, result.getSkippedCount());
    assertEquals(1, result.getUnchangedCount());
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(OLD_SECRET, persistedProp("auth.mail.password"));
  }

  @Test
  void secretRotationIsAcceptedButMaskedEverywhere() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importEntries(
            request(Boolean.FALSE, importEntry("auth.mail.password", NEW_SECRET)));

    assertEquals(1, result.getChangedCount());
    assertEquals(1, result.getAppliedCount());
    ConfigurationCatalogImportRow row = rowByKey(result, "auth.mail.password");
    assertEquals(ConfigurationCatalogImportRow.STATUS_CHANGED, row.getStatus());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, row.getCurrentValue());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, row.getProposedValue());
    assertFalse(result.toString().contains(NEW_SECRET));
    assertFalse(result.toString().contains(OLD_SECRET));

    assertEquals(NEW_SECRET, persistedProp("auth.mail.password"));
    assertEquals(1, audits.size());
    var audit = audits.get(0);
    assertEquals("********", audit.oldValueMasked());
    assertEquals("********", audit.newValueMasked());
    assertFalse(audit.toString().contains(NEW_SECRET));
    assertFalse(audit.toString().contains(OLD_SECRET));
  }

  @Test
  void invalidSecretValueIsMaskedInRow() {
    ConfigurationCatalogImportResult result =
        adaptor(() -> true)
            .importEntries(
                request(
                    Boolean.TRUE,
                    importEntry("auth.mail.password", "line1\nbindPort=1")));
    ConfigurationCatalogImportRow row = rowByKey(result, "auth.mail.password");
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, row.getStatus());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, row.getProposedValue());
    assertNotNull(row.getValidationError());
    assertFalse(result.toString().contains("line1"));
  }

  @Test
  void applyRejectsInvalidOrUnknownRowsWithoutTouchingAnyFile() throws Exception {
    byte[] propsBefore = Files.readAllBytes(propsPath);
    byte[] xmlBefore = Files.readAllBytes(xmlPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importEntries(
                    request(
                        Boolean.FALSE,
                        importEntry("bindPort", "8080"),
                        importEntry("requireHTTPS", "maybe"))));
    assertTrue(invalid.getMessage().contains("requireHTTPS"));
    assertFalse(invalid.getMessage().contains("8080"));

    IllegalArgumentException unknown =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importEntries(
                    request(
                        Boolean.FALSE,
                        importEntry("bindPort", "8080"),
                        importEntry("no.such.key", "x"))));
    assertTrue(unknown.getMessage().contains("no.such.key"));

    assertEquals(new String(propsBefore, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(new String(xmlBefore, StandardCharsets.UTF_8), Files.readString(xmlPath));
    assertEquals(0, backupCount(), "rejected apply must not create backups");
    assertTrue(audits.isEmpty(), "rejected apply must not audit changes");
    assertEquals("9992", propsMap.get("bindPort"));
  }

  @Test
  void selectiveApplyIgnoresUnselectedInvalidAndUnknownRows() throws Exception {
    // #9703: unselected INVALID/UNKNOWN_KEY rows are reported in the diff but neither block
    // nor are written; only the selected valid CHANGED row is applied and audited.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importEntries(
            selectiveRequest(
                Boolean.FALSE,
                List.of("bindPort"),
                importEntry("bindPort", "8080"),
                importEntry("requireHTTPS", "maybe"),
                importEntry("no.such.key", "x")));

    assertTrue(result.getApplied());
    assertEquals(1, result.getAppliedCount());
    assertEquals(1, result.getChangedCount());
    assertEquals(2, result.getInvalidCount(), "full-diff tally still reports every invalid row");
    assertEquals(2, result.getExcludedCount());
    assertEquals(1, result.getSelectedCount());
    assertEquals(List.of("bindPort"), result.getRestartRequiredKeys());
    assertTrue(rowByKey(result, "bindPort").getSelected());
    assertFalse(rowByKey(result, "requireHTTPS").getSelected());
    assertFalse(rowByKey(result, "no.such.key").getSelected());
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals("false", propsMap.get("requireHTTPS"), "unselected invalid row is never written");
    assertEquals(1, audits.size());
    assertEquals("bindPort", audits.get(0).key());
  }

  @Test
  void selectiveApplyStillBlocksOnSelectedInvalidRow() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importEntries(
                    selectiveRequest(
                        Boolean.FALSE,
                        List.of("requireHTTPS"),
                        importEntry("bindPort", "8080"),
                        importEntry("requireHTTPS", "maybe"))));
    assertTrue(ex.getMessage().contains("requireHTTPS"));
    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals("9992", propsMap.get("bindPort"), "nothing is written when a selected row blocks");
    assertTrue(audits.isEmpty());
    assertEquals(0, backupCount());
  }

  @Test
  void selectiveApplyWritesOnlySelectedKeysAndSkipsOtherChangedRows() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importEntries(
            selectiveRequest(
                Boolean.FALSE,
                List.of("responseCloseDelay"),
                importEntry("bindPort", "8080"),
                importEntry("responseCloseDelay", "25")));
    assertEquals(1, result.getAppliedCount());
    assertEquals(1, result.getExcludedCount());
    assertEquals("9992", propsMap.get("bindPort"), "unselected CHANGED row keeps its live value");
    assertEquals("25", persistedProp("responseCloseDelay"));
    assertEquals(1, audits.size());
    assertEquals("responseCloseDelay", audits.get(0).key());
  }

  @Test
  void selectiveCrossKeyCacheGuardUsesCombinedPostImportState() throws Exception {
    // #9703: maxMemory=0 + maxDiskSpace=0 together are INVALID legacy-wide; selecting only
    // maxMemory validates against current (default) maxDiskSpace, so it applies alone.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult legacy =
        adaptor.importEntries(
            request(
                Boolean.TRUE,
                importEntry("psxServerCacheSettings.maxMemory", "0"),
                importEntry("psxServerCacheSettings.maxDiskSpace", "0")));
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_INVALID,
        rowByKey(legacy, "psxServerCacheSettings.maxMemory").getStatus());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_INVALID,
        rowByKey(legacy, "psxServerCacheSettings.maxDiskSpace").getStatus());
    assertNull(rowByKey(legacy, "psxServerCacheSettings.maxMemory").getSelected());

    ConfigurationCatalogImportResult selective =
        adaptor.importEntries(
            selectiveRequest(
                Boolean.FALSE,
                List.of("psxServerCacheSettings.maxMemory"),
                importEntry("psxServerCacheSettings.maxMemory", "0"),
                importEntry("psxServerCacheSettings.maxDiskSpace", "0")));
    assertEquals(1, selective.getAppliedCount());
    ConfigurationCatalogImportRow memory = rowByKey(selective, "psxServerCacheSettings.maxMemory");
    assertEquals(ConfigurationCatalogImportRow.STATUS_CHANGED, memory.getStatus());
    assertTrue(memory.getSelected());
    ConfigurationCatalogImportRow disk = rowByKey(selective, "psxServerCacheSettings.maxDiskSpace");
    assertEquals(ConfigurationCatalogImportRow.STATUS_CHANGED, disk.getStatus());
    assertFalse(disk.getSelected());
    assertEquals("0", xmlMap.get("psxServerCacheSettings.maxMemory"));
    assertFalse(
        xmlMap.containsKey("psxServerCacheSettings.maxDiskSpace"),
        "unselected cache row is never written");
    assertEquals(1, audits.size());
    assertEquals("psxServerCacheSettings.maxMemory", audits.get(0).key());
  }

  @Test
  void selectiveFilterValidationRejectsBlankDuplicateAndAbsentKeys() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                selectiveRequest(
                    Boolean.TRUE, List.of(" "), importEntry("bindPort", "8080"))));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                selectiveRequest(
                    Boolean.TRUE,
                    List.of("bindPort", "bindPort"),
                    importEntry("bindPort", "8080"))));
    IllegalArgumentException absent =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importEntries(
                    selectiveRequest(
                        Boolean.TRUE,
                        List.of("responseCloseDelay"),
                        importEntry("bindPort", "8080"))));
    assertTrue(absent.getMessage().contains("responseCloseDelay"));
    assertTrue(audits.isEmpty());
  }

  @Test
  void selectiveEmptySelectionAppliesNothingSuccessfully() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importEntries(
            selectiveRequest(
                Boolean.FALSE, List.of(), importEntry("bindPort", "8080")));
    assertTrue(result.getApplied());
    assertEquals(0, result.getAppliedCount());
    assertEquals(1, result.getExcludedCount());
    assertEquals(0, result.getSelectedCount());
    assertEquals("9992", propsMap.get("bindPort"));
    assertTrue(audits.isEmpty());
    assertEquals(0, backupCount());
  }

  @Test
  void nonAdminImportIs403BeforePayloadParsingAndWritesNothing() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);

    WebApplicationException nullPayload =
        assertThrows(WebApplicationException.class, () -> denied.importEntries(null));
    assertEquals(403, nullPayload.getResponse().getStatus());

    WebApplicationException validPayload =
        assertThrows(
            WebApplicationException.class,
            () ->
                denied.importEntries(
                    request(Boolean.FALSE, importEntry("bindPort", "8080"))));
    assertEquals(403, validPayload.getResponse().getStatus());

    WebApplicationException malformedPayload =
        assertThrows(
            WebApplicationException.class,
            () -> denied.importEntries(new ConfigurationCatalogImportRequest("99", null, false, null)));
    assertEquals(403, malformedPayload.getResponse().getStatus());

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }

  @Test
  void malformedPayloadsAreRejectedAsIllegalArgument() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(null));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                new ConfigurationCatalogImportRequest("99", null, true, List.of())));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                new ConfigurationCatalogImportRequest(
                    ConfigurationCatalogExport.SCHEMA_VERSION, null, true, null)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                request(Boolean.TRUE, importEntry(" ", "x"))));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                request(
                    Boolean.TRUE,
                    importEntry("bindPort", "8080"),
                    importEntry("bindPort", "8081"))));
  }

  @Test
  void applyStagingFailureLeavesEveryFileUntouched() throws Exception {
    // Remove config.xml so staging the config.xml change fails before any write happens; the
    // server.properties change staged first must not be applied or backed up.
    Files.delete(xmlPath);
    byte[] propsBefore = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.importEntries(
                    request(
                        Boolean.FALSE,
                        importEntry("bindPort", "8080"),
                        importEntry("requestRoot", "Rhythmyx2"))));
    assertEquals(500, ex.getResponse().getStatus());
    assertEquals(new String(propsBefore, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
    assertEquals("9992", propsMap.get("bindPort"));
  }

  // --- Optimistic concurrency on import preview/apply (#9905) ---

  private static ConfigurationCatalogImportRequest withTokens(
      ConfigurationCatalogImportRequest request, Map<String, String> expectedTokens) {
    request.setExpectedTokens(expectedTokens);
    return request;
  }

  @Test
  void previewRowsCarryConcurrencyTokensAndStaleApplyIs409WithoutWrite() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult preview =
        adaptor.importEntries(request(Boolean.TRUE, importEntry("bindPort", "8080")));
    String token = rowByKey(preview, "bindPort").getConcurrencyToken();
    assertNotNull(token, "dry-run preview row must carry the concurrency token (#9905)");
    assertTrue(token.startsWith("v1."), "token must be the opaque v1 form: " + token);
    assertNull(
        rowByKey(
                adaptor.importEntries(request(Boolean.TRUE, importEntry("no.such.key", "x"))),
                "no.such.key")
            .getConcurrencyToken(),
        "unknown keys have no live value to token");

    // Another administrator changes the key between preview and apply: the stale preview token
    // is 409 with fresh masked details and nothing is written, backed up, or audit-logged.
    propsMap.put("bindPort", "8081");
    byte[] before = Files.readAllBytes(propsPath);
    WebApplicationException stale =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.importEntries(
                    withTokens(
                        request(Boolean.FALSE, importEntry("bindPort", "8080")),
                        Map.of("bindPort", token))));
    assertEquals(409, stale.getResponse().getStatus());
    assertTrue(stale.getMessage().contains("bindPort"), stale.getMessage());
    assertTrue(stale.getMessage().contains("8081"), stale.getMessage());
    assertTrue(java.util.Arrays.equals(before, Files.readAllBytes(propsPath)));
    assertEquals(0, backupCount(), "stale apply must not back up or write");
    assertTrue(audits.isEmpty(), "stale apply must not audit");
    assertEquals("8081", propsMap.get("bindPort"));

    // A fresh preview token from the latest live value succeeds and audits the import.
    String freshToken =
        rowByKey(
                adaptor.importEntries(request(Boolean.TRUE, importEntry("bindPort", "8080"))),
                "bindPort")
            .getConcurrencyToken();
    ConfigurationCatalogImportResult applied =
        adaptor.importEntries(
            withTokens(
                request(Boolean.FALSE, importEntry("bindPort", "8080")),
                Map.of("bindPort", freshToken)));
    assertTrue(applied.getApplied());
    assertEquals(1, applied.getAppliedCount());
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals(1, audits.size());
  }

  @Test
  void applyWithoutExpectedTokensKeepsLegacyUnconditionalBehavior() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogImportResult applied =
        adaptor.importEntries(request(Boolean.FALSE, importEntry("bindPort", "8080")));

    assertTrue(applied.getApplied(), "omitted expectedTokens must stay unconditional");
    assertEquals("8080", propsMap.get("bindPort"));
    assertEquals(1, audits.size());
  }

  @Test
  void selectiveApplyIgnoresStaleTokensForUnselectedRows() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult preview =
        adaptor.importEntries(
            selectiveRequest(
                Boolean.TRUE,
                List.of("bindPort"),
                importEntry("bindPort", "8080"),
                importEntry("responseCloseDelay", "25")));
    String bindPortToken = rowByKey(preview, "bindPort").getConcurrencyToken();
    assertNotNull(bindPortToken);

    // The unselected responseCloseDelay changed since the preview; its stale expectation must
    // not block the selected bindPort row.
    propsMap.put("responseCloseDelay", "30");
    Map<String, String> tokens = new HashMap<>();
    tokens.put("bindPort", bindPortToken);
    tokens.put("responseCloseDelay", "v1.stale-token");
    ConfigurationCatalogImportResult applied =
        adaptor.importEntries(
            withTokens(
                selectiveRequest(
                    Boolean.FALSE,
                    List.of("bindPort"),
                    importEntry("bindPort", "8080"),
                    importEntry("responseCloseDelay", "25")),
                tokens));

    assertTrue(applied.getApplied());
    assertEquals("8080", propsMap.get("bindPort"));
    assertEquals("30", propsMap.get("responseCloseDelay"));
    assertEquals(1, audits.size());
  }

  @Test
  void propertiesImportHonorsExpectedTokens() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String text = "bindPort=8080\n";
    ConfigurationCatalogImportResult preview = adaptor.importProperties(text, true);
    String token = rowByKey(preview, "bindPort").getConcurrencyToken();
    assertNotNull(token, "properties dry-run row must carry the concurrency token (#9905)");

    WebApplicationException stale =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.importProperties(
                    text, false, null, Map.of("bindPort", "v1.stale-token")));
    assertEquals(409, stale.getResponse().getStatus());
    assertEquals("9992", propsMap.get("bindPort"));
    assertTrue(audits.isEmpty());

    ConfigurationCatalogImportResult applied =
        adaptor.importProperties(text, false, null, Map.of("bindPort", token));
    assertTrue(applied.getApplied());
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals(1, audits.size());
  }
}
