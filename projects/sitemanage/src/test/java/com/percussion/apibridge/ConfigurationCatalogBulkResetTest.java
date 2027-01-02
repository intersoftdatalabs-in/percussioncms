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

import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRow;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Bulk reset-to-default (#9655, child of #9029): dry-run current-to-default preview, explicit
 * apply across source files, backup/RESET audit/pending-restart parity, Admin-only fail-closed
 * RBAC, unknown/read-only rejection without partial corruption, and combined cross-key CORS
 * validation. Runs against {@code @TempDir} fixtures with hermetic read-only discovery.
 */
@Tag("UnitTest")
class ConfigurationCatalogBulkResetTest {

  private static final String OLD_SECRET = "old-bulk-secret-value";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    writeProps(
        List.of(
            "bindPort=8080",
            "responseCloseDelay=25",
            "allowedOrigins=https://app.example.com",
            "allowCredentials=true",
            "auth.mail.password=" + OLD_SECRET));
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx2</requestRoot>"
            + "<userSessionTimeout>1800</userSessionTimeout>"
            + "<PSXSearchConfig fullTextSearchEnabled=\"yes\" maxSearchResult=\"-1\"/>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "8080");
    propsMap.put("responseCloseDelay", "25");
    propsMap.put("allowedOrigins", "https://app.example.com");
    propsMap.put("allowCredentials", "true");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx2");
    xmlMap.put("userSessionTimeout", "1800");
    audits = new ArrayList<>();
  }

  private void writeProps(List<String> lines) throws Exception {
    Files.writeString(
        propsPath, String.join("\n", lines) + "\n", StandardCharsets.UTF_8);
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return adaptor(adminChecker, () -> ReadOnlyConfigDomains.Discovery.empty());
  }

  private ConfigurationCatalogAdaptor adaptor(
      BooleanSupplier adminChecker,
      java.util.function.Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery) {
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
        Clock.systemUTC(),
        readOnlyDiscovery);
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
  void bulkResetDryRunPreviewsDiffsWithoutTouchingFiles9655() throws Exception {
    byte[] propsBefore = Files.readAllBytes(propsPath);
    byte[] xmlBefore = Files.readAllBytes(xmlPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // Null dryRun defaults to preview (true) — the safe default, mirroring import.
    ConfigurationCatalogBulkResetResult result =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(
                List.of(
                    "bindPort",
                    "responseCloseDelay",
                    "auth.mail.password",
                    "requestRoot",
                    "userSessionTimeout"),
                null));

    assertTrue(result.getDryRun());
    assertFalse(result.getApplied());
    assertEquals(5, result.getRequestedCount());
    assertEquals(4, result.getChangedCount());
    assertEquals(1, result.getUnchangedCount());
    assertEquals(0, result.getInvalidCount());
    assertEquals(0, result.getAppliedCount());
    assertTrue(result.getBackupFileNames().isEmpty());
    assertEquals(5, result.getRows().size());

    Map<String, ConfigurationCatalogBulkResetRow> rows =
        result.getRows().stream()
            .collect(Collectors.toMap(ConfigurationCatalogBulkResetRow::getKey, r -> r));
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_CHANGED, rows.get("bindPort").getStatus());
    assertEquals("8080", rows.get("bindPort").getCurrentValue());
    assertEquals("9992", rows.get("bindPort").getDefaultValue());
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_CHANGED,
        rows.get("responseCloseDelay").getStatus());
    assertEquals("25", rows.get("responseCloseDelay").getCurrentValue());
    assertEquals("10", rows.get("responseCloseDelay").getDefaultValue());
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_CHANGED,
        rows.get("auth.mail.password").getStatus());
    assertEquals("********", rows.get("auth.mail.password").getCurrentValue());
    assertNull(
        rows.get("auth.mail.password").getDefaultValue(),
        "blank shipped default masks to null (never the raw secret)");
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_CHANGED, rows.get("requestRoot").getStatus());
    assertEquals("Rhythmyx2", rows.get("requestRoot").getCurrentValue());
    assertEquals("Rhythmyx", rows.get("requestRoot").getDefaultValue());
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_UNCHANGED,
        rows.get("userSessionTimeout").getStatus());

    assertTrue(result.getRestartRequiredKeys().contains("bindPort"));
    assertTrue(result.getRestartRequiredKeys().contains("auth.mail.password"));
    assertTrue(result.getRestartRequiredKeys().contains("requestRoot"));
    assertFalse(result.getRestartRequiredKeys().contains("responseCloseDelay"));

    assertEquals(
        new String(propsBefore, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals(
        new String(xmlBefore, StandardCharsets.UTF_8),
        Files.readString(xmlPath, StandardCharsets.UTF_8));
    assertEquals(0, backupCount(), "dry-run must never create a backup");
    assertTrue(audits.isEmpty(), "dry-run must never audit a change");
    assertFalse(result.toString().contains(OLD_SECRET), "dry-run must never echo a raw secret");
  }

  @Test
  void bulkResetApplyResetsAcrossFilesBacksUpAuditsAndMarksPendingRestart9655()
      throws Exception {
    // enabledCiphers ships with no default (null): reset removes the key line entirely.
    writeProps(
        List.of(
            "bindPort=8080",
            "responseCloseDelay=25",
            "enabledCiphers=TLS_AES_256_GCM_SHA384",
            "allowedOrigins=https://app.example.com",
            "allowCredentials=true",
            "auth.mail.password=" + OLD_SECRET));
    propsMap.put("enabledCiphers", "TLS_AES_256_GCM_SHA384");
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogBulkResetResult result =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(
                List.of("bindPort", "responseCloseDelay", "enabledCiphers", "requestRoot"),
                false));

    assertFalse(result.getDryRun());
    assertTrue(result.getApplied());
    assertEquals(4, result.getRequestedCount());
    assertEquals(4, result.getChangedCount());
    assertEquals(0, result.getUnchangedCount());
    assertEquals(0, result.getInvalidCount());
    assertEquals(4, result.getAppliedCount());
    // One backup per touched source file: server.properties and config.xml.
    assertEquals(2, result.getBackupFileNames().size());
    assertTrue(result.getBackupFileNames().stream().anyMatch(n -> n.contains("server.properties")));
    assertTrue(result.getBackupFileNames().stream().anyMatch(n -> n.contains("config.xml")));
    assertEquals(Set.of("bindPort", "enabledCiphers", "requestRoot"),
        Set.copyOf(result.getRestartRequiredKeys()));

    assertEquals("9992", persistedProp("bindPort"));
    assertEquals("10", persistedProp("responseCloseDelay"));
    assertNull(persistedProp("enabledCiphers"));
    assertFalse(
        Files.readString(propsPath, StandardCharsets.UTF_8).contains("enabledCiphers"),
        "null-default reset must remove the key line");
    assertTrue(Files.readString(xmlPath, StandardCharsets.UTF_8).contains("<requestRoot>Rhythmyx</requestRoot>"));
    assertEquals("9992", propsMap.get("bindPort"));
    assertEquals("Rhythmyx", xmlMap.get("requestRoot"));

    assertEquals(4, audits.size());
    assertTrue(audits.stream().allMatch(a -> "RESET".equals(a.action())));
    assertTrue(audits.stream().allMatch(a -> "adminUser".equals(a.actor())));
    assertTrue(audits.stream().allMatch(a -> a.backupFileName() != null));
    assertEquals(Set.of("bindPort", "responseCloseDelay", "enabledCiphers", "requestRoot"),
        audits.stream().map(ConfigurationCatalogAdaptor.ConfigurationChangeAudit::key)
            .collect(Collectors.toSet()));
    var bindPortAudit =
        audits.stream().filter(a -> "bindPort".equals(a.key())).findFirst().orElseThrow();
    assertEquals("8080", bindPortAudit.oldValueMasked());
    assertEquals("9992", bindPortAudit.newValueMasked());
    assertTrue(bindPortAudit.restartRequired());
    var ciphersAudit =
        audits.stream().filter(a -> "enabledCiphers".equals(a.key())).findFirst().orElseThrow();
    assertEquals("TLS_AES_256_GCM_SHA384", ciphersAudit.oldValueMasked());
    assertEquals("<unset>", ciphersAudit.newValueMasked());

    assertTrue(adaptor.findEntryByKey("bindPort").getPendingRestart());
    assertTrue(adaptor.findEntryByKey("requestRoot").getPendingRestart());
    assertFalse(adaptor.findEntryByKey("responseCloseDelay").getPendingRestart());
  }

  @Test
  void bulkResetSecretValuesStayMaskedInRowsAndAudit9655() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogBulkResetResult result =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(List.of("auth.mail.password"), false));

    assertEquals(1, result.getAppliedCount());
    ConfigurationCatalogBulkResetRow row = result.getRows().get(0);
    assertEquals("********", row.getCurrentValue());
    assertNull(row.getDefaultValue());
    var audit = audits.get(0);
    assertEquals("RESET", audit.action());
    assertEquals("********", audit.oldValueMasked());
    assertEquals("<unset>", audit.newValueMasked());
    assertFalse(audit.toString().contains(OLD_SECRET));
    assertFalse(
        Files.readString(propsPath, StandardCharsets.UTF_8).contains(OLD_SECRET),
        "reset clears the stored secret from the backing file");
  }

  @Test
  void bulkResetNonAdminIs403BeforePayloadValidation9655() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);

    WebApplicationException nullBody =
        assertThrows(
            WebApplicationException.class, () -> denied.resetEntries(null));
    assertEquals(403, nullBody.getResponse().getStatus());

    WebApplicationException withKeys =
        assertThrows(
            WebApplicationException.class,
            () ->
                denied.resetEntries(
                    new ConfigurationCatalogBulkResetRequest(List.of("no.such.key"), false)));
    assertEquals(403, withKeys.getResponse().getStatus());
    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertTrue(audits.isEmpty());
  }

  @Test
  void bulkResetRejectsUnknownReadOnlyAndMissingKeysWithoutPartialCorruption9655()
      throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalog.Definition readOnlyDef =
        new ConfigurationCatalog.Definition(
            "ro.test.key",
            "Read-only test key",
            "Read-only discovery fixture",
            "Logging",
            "log4j2.xml",
            "string",
            "info",
            false,
            true,
            "DEVELOPER",
            true);
    ReadOnlyConfigDomains.Discovery discovery =
        new ReadOnlyConfigDomains.Discovery(List.of(readOnlyDef), Map.of("ro.test.key", "warn"));
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true, () -> discovery);

    ConfigurationCatalogBulkResetResult preview =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(
                List.of("bindPort", "no.such.key", "ro.test.key"), true));
    assertEquals(1, preview.getChangedCount());
    assertEquals(2, preview.getInvalidCount());
    Map<String, ConfigurationCatalogBulkResetRow> rows =
        preview.getRows().stream()
            .collect(Collectors.toMap(ConfigurationCatalogBulkResetRow::getKey, r -> r));
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_UNKNOWN_KEY, rows.get("no.such.key").getStatus());
    assertEquals(
        ConfigurationCatalogBulkResetRow.STATUS_READ_ONLY, rows.get("ro.test.key").getStatus());
    assertTrue(rows.get("ro.test.key").getValidationError().contains("read-only"));
    assertTrue(rows.get("no.such.key").getValidationError().contains("Unknown"));

    IllegalArgumentException rejected =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.resetEntries(
                    new ConfigurationCatalogBulkResetRequest(
                        List.of("bindPort", "no.such.key", "ro.test.key"), false)));
    assertTrue(rejected.getMessage().contains("no.such.key"));
    assertTrue(rejected.getMessage().contains("ro.test.key"));
    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8),
        "blocked apply must not partially reset the valid key");
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());

    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.resetEntries(
                new ConfigurationCatalogBulkResetRequest(List.of(), true)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.resetEntries(
                new ConfigurationCatalogBulkResetRequest(List.of(" "), true)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.resetEntries(
                new ConfigurationCatalogBulkResetRequest(
                    List.of("bindPort", "bindPort"), true)));
  }

  @Test
  void bulkResetCorsRuleEvaluatesCombinedPostResetState9655() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // Resetting only allowedOrigins restores "*" while allowCredentials stays true -> INVALID.
    ConfigurationCatalogBulkResetResult blockedPreview =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(List.of("allowedOrigins"), true));
    assertEquals(0, blockedPreview.getChangedCount());
    assertEquals(1, blockedPreview.getInvalidCount());
    ConfigurationCatalogBulkResetRow row = blockedPreview.getRows().get(0);
    assertEquals(ConfigurationCatalogBulkResetRow.STATUS_INVALID, row.getStatus());
    assertTrue(row.getValidationError().contains("allowedOrigins"));

    IllegalArgumentException rejected =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.resetEntries(
                    new ConfigurationCatalogBulkResetRequest(List.of("allowedOrigins"), false)));
    assertTrue(rejected.getMessage().contains("allowedOrigins"));
    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals("https://app.example.com", persistedProp("allowedOrigins"));
    assertEquals("true", persistedProp("allowCredentials"));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());

    // Resetting BOTH keys together yields "*" + "false" -> valid combined post-reset state.
    ConfigurationCatalogBulkResetResult applied =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(
                List.of("allowedOrigins", "allowCredentials"), false));
    assertTrue(applied.getApplied());
    assertEquals(2, applied.getAppliedCount());
    assertEquals(0, applied.getInvalidCount());
    assertEquals("*", persistedProp("allowedOrigins"));
    assertEquals("false", persistedProp("allowCredentials"));
    assertEquals(2, audits.size());
    assertTrue(audits.stream().allMatch(a -> "RESET".equals(a.action())));
  }

  @Test
  void bulkResetStagingFailureWritesNothing9655() throws Exception {
    byte[] propsBefore = Files.readAllBytes(propsPath);
    // Remove config.xml so the config.xml reset cannot be staged while server.properties is
    // still present: the whole batch must abort before writing either file.
    Files.delete(xmlPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    assertThrows(
        WebApplicationException.class,
        () ->
            adaptor.resetEntries(
                new ConfigurationCatalogBulkResetRequest(
                    List.of("bindPort", "requestRoot"), false)));
    assertEquals(
        new String(propsBefore, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }

  // --- Optimistic concurrency on bulk reset preview/apply (#9905) ---

  @Test
  void previewRowsCarryConcurrencyTokensAndStaleApplyIs409WithoutWrite() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogBulkResetResult preview =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.TRUE));
    String token = preview.getRows().get(0).getConcurrencyToken();
    assertNotNull(token, "dry-run preview row must carry the concurrency token (#9905)");
    assertTrue(token.startsWith("v1."), "token must be the opaque v1 form: " + token);
    assertNull(
        adaptor
            .resetEntries(
                new ConfigurationCatalogBulkResetRequest(List.of("no.such.key"), Boolean.TRUE))
            .getRows()
            .get(0)
            .getConcurrencyToken(),
        "unknown keys have no live value to token");

    // Another administrator changes the key between preview and apply: stale token -> 409 with
    // fresh masked details and nothing is written, backed up, or audit-logged.
    propsMap.put("bindPort", "8181");
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogBulkResetRequest stale =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.FALSE);
    stale.setExpectedTokens(Map.of("bindPort", token));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.resetEntries(stale));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("bindPort"), ex.getMessage());
    assertTrue(ex.getMessage().contains("8181"), ex.getMessage());
    assertTrue(java.util.Arrays.equals(before, Files.readAllBytes(propsPath)));
    assertEquals(0, backupCount(), "stale apply must not back up or write");
    assertTrue(audits.isEmpty(), "stale apply must not audit");
    assertEquals("8181", propsMap.get("bindPort"));

    // Fresh preview token from the latest live value succeeds and audits the reset.
    String freshToken =
        adaptor
            .resetEntries(
                new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.TRUE))
            .getRows()
            .get(0)
            .getConcurrencyToken();
    ConfigurationCatalogBulkResetRequest fresh =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.FALSE);
    fresh.setExpectedTokens(Map.of("bindPort", freshToken));
    ConfigurationCatalogBulkResetResult applied = adaptor.resetEntries(fresh);
    assertTrue(applied.getApplied());
    assertEquals(1, applied.getAppliedCount());
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals(1, audits.size());
  }

  @Test
  void bulkResetWithoutExpectedTokensKeepsLegacyUnconditionalBehavior() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogBulkResetResult applied =
        adaptor.resetEntries(
            new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.FALSE));

    assertTrue(applied.getApplied(), "omitted expectedTokens must stay unconditional");
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals(1, audits.size());
  }
}
