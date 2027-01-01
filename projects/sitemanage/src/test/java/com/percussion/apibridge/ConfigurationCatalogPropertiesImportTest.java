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
 * {@code .properties} configuration catalog import (#9561): the text payload must produce the
 * same structured dry-run diff as the equivalent JSON import, apply through the identical
 * backup/atomic/audit/pending-restart pipeline, skip masked secret sentinels, surface unknown
 * and read-only keys as typed rows, reject malformed or oversized payloads (400) before any
 * write, and keep the fail-closed Admin check before parsing. Runs against {@code @TempDir}.
 */
@Tag("UnitTest")
class ConfigurationCatalogPropertiesImportTest {

  private static final String OLD_SECRET = "old-mail-secret-value";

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

  private ConfigurationCatalogAdaptor adaptor(
      BooleanSupplier adminChecker,
      java.util.function.Supplier<ReadOnlyConfigDomains.Discovery> discovery) {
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
        Clock.fixed(Instant.parse("2026-12-25T10:15:30Z"), ZoneOffset.UTC),
        discovery);
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return adaptor(adminChecker, ReadOnlyConfigDomains.Discovery::empty);
  }

  private static ConfigurationCatalogEntry importEntry(String key, String proposedValue) {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey(key);
    entry.setCurrentValue(proposedValue);
    return entry;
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

  private static final String DRY_RUN_TEXT =
      "# Redacted configuration catalog export\n"
          + "# exportedAt: 2026-12-24T00:00:00Z\n"
          + "# sourceFile: server.properties\n"
          + "bindPort=8080\n"
          + "responseCloseDelay=10\n"
          + "requireHTTPS=maybe\n"
          + "auth.mail.password=********\n"
          + "no.such.key=x\n";

  @Test
  void propertiesDryRunMatchesJsonDryRunAndNeverTouchesFiles() throws Exception {
    byte[] propsBefore = Files.readAllBytes(propsPath);
    byte[] xmlBefore = Files.readAllBytes(xmlPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogImportResult fromProperties =
        adaptor.importProperties(DRY_RUN_TEXT, Boolean.TRUE);
    // The equivalent JSON payload through the pre-existing pipeline must agree row for row.
    ConfigurationCatalogImportResult fromJson =
        adaptor.importEntries(
            new ConfigurationCatalogImportRequest(
                ConfigurationCatalogExport.SCHEMA_VERSION,
                "2026-12-24T00:00:00Z",
                Boolean.TRUE,
                List.of(
                    importEntry("bindPort", "8080"),
                    importEntry("responseCloseDelay", "10"),
                    importEntry("requireHTTPS", "maybe"),
                    importEntry("auth.mail.password", "********"),
                    importEntry("no.such.key", "x"))));

    assertTrue(fromProperties.getDryRun());
    assertFalse(fromProperties.getApplied());
    assertEquals(ConfigurationCatalogExport.SCHEMA_VERSION, fromProperties.getSchemaVersion());
    assertEquals(fromJson.getChangedCount(), fromProperties.getChangedCount());
    assertEquals(fromJson.getUnchangedCount(), fromProperties.getUnchangedCount());
    assertEquals(fromJson.getInvalidCount(), fromProperties.getInvalidCount());
    assertEquals(fromJson.getSkippedCount(), fromProperties.getSkippedCount());
    assertEquals(1, fromProperties.getChangedCount());
    assertEquals(1, fromProperties.getUnchangedCount());
    assertEquals(2, fromProperties.getInvalidCount());
    assertEquals(1, fromProperties.getSkippedCount());
    assertEquals(List.of("bindPort"), fromProperties.getRestartRequiredKeys());
    assertTrue(fromProperties.getBackupFileNames().isEmpty());

    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED, rowByKey(fromProperties, "bindPort").getStatus());
    assertEquals("9992", rowByKey(fromProperties, "bindPort").getCurrentValue());
    assertEquals("8080", rowByKey(fromProperties, "bindPort").getProposedValue());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_UNCHANGED,
        rowByKey(fromProperties, "responseCloseDelay").getStatus());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_INVALID,
        rowByKey(fromProperties, "requireHTTPS").getStatus());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET,
        rowByKey(fromProperties, "auth.mail.password").getStatus());
    assertEquals(
        ConfigurationCatalogEntry.MASKED_VALUE,
        rowByKey(fromProperties, "auth.mail.password").getProposedValue());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_UNKNOWN_KEY,
        rowByKey(fromProperties, "no.such.key").getStatus());

    assertEquals(new String(propsBefore, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(new String(xmlBefore, StandardCharsets.UTF_8), Files.readString(xmlPath));
    assertEquals(0, backupCount(), "dry-run must not create backups");
    assertTrue(audits.isEmpty(), "dry-run must not audit changes");
    assertEquals("9992", propsMap.get("bindPort"));
  }

  @Test
  void propertiesDryRunDefaultsTrueWhenFlagIsMissing() throws Exception {
    ConfigurationCatalogImportResult result =
        adaptor(() -> true).importProperties("bindPort=8080\n", null);

    assertTrue(result.getDryRun());
    assertFalse(result.getApplied());
    assertEquals(1, result.getChangedCount());
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals(0, backupCount());
  }

  @Test
  void propertiesApplyBacksUpAuditsMaskedMarksPendingRestartAndSkipsMaskedSecret() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String text =
        "# sourceFile: server.properties\n"
            + "bindPort=8080\n"
            + "responseCloseDelay=25\n"
            + "auth.mail.host=smtp2\\u002eexample.com\n"
            + "auth.mail.password=********\n"
            + "# sourceFile: config.xml\n"
            + "requestRoot=Rhythmyx2\n";

    ConfigurationCatalogImportResult result = adaptor.importProperties(text, Boolean.FALSE);

    assertFalse(result.getDryRun());
    assertTrue(result.getApplied());
    assertEquals(4, result.getChangedCount());
    assertEquals(4, result.getAppliedCount());
    assertEquals(1, result.getSkippedCount());
    assertEquals(2, result.getBackupFileNames().size(), "one backup per touched source file");
    for (String backup : result.getBackupFileNames()) {
      assertFalse(backup.contains("/") || backup.contains("\\"), "backup name only, no paths");
    }
    assertTrue(backupCount() >= 2);

    assertEquals("8080", persistedProp("bindPort"));
    assertEquals("25", persistedProp("responseCloseDelay"));
    assertEquals("smtp2.example.com", persistedProp("auth.mail.host"), "unicode escape decoded");
    assertEquals(OLD_SECRET, persistedProp("auth.mail.password"), "masked sentinel must not overwrite");
    assertTrue(Files.readString(xmlPath).contains("Rhythmyx2"));
    assertEquals("Rhythmyx2", xmlMap.get("requestRoot"));

    assertTrue(adaptor.findEntryByKey("bindPort").getPendingRestart());
    assertFalse(adaptor.findEntryByKey("responseCloseDelay").getPendingRestart());

    assertEquals(4, audits.size());
    for (var audit : audits) {
      assertEquals("IMPORT", audit.action());
      assertEquals("adminUser", audit.actor());
      assertNotNull(audit.backupFileName());
      assertFalse(audit.toString().contains(OLD_SECRET));
    }
    var bindAudit =
        audits.stream().filter(a -> "bindPort".equals(a.key())).findFirst().orElseThrow();
    assertEquals("9992", bindAudit.oldValueMasked());
    assertEquals("8080", bindAudit.newValueMasked());
  }

  @Test
  void propertiesApplyRejectsInvalidOrUnknownRowsWithoutTouchingAnyFile() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.importProperties("bindPort=8080\nrequireHTTPS=maybe\n", Boolean.FALSE));
    assertTrue(invalid.getMessage().contains("requireHTTPS"));

    IllegalArgumentException unknown =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.importProperties("bindPort=8080\nno.such.key=x\n", Boolean.FALSE));
    assertTrue(unknown.getMessage().contains("no.such.key"));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount(), "rejected apply must not create backups");
    assertTrue(audits.isEmpty(), "rejected apply must not audit changes");
    assertEquals("9992", propsMap.get("bindPort"));
  }

  @Test
  void selectivePropertiesApplyIgnoresUnselectedInvalidAndUnknownRows() throws Exception {
    // #9703: .properties selective apply mirrors the JSON path — the unselected INVALID and
    // UNKNOWN_KEY rows are reported but do not block applying the selected valid row.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importProperties(
            "bindPort=8080\nrequireHTTPS=maybe\nno.such.key=x\n",
            Boolean.FALSE,
            List.of("bindPort"));

    assertTrue(result.getApplied());
    assertEquals(1, result.getAppliedCount());
    assertEquals(2, result.getExcludedCount());
    assertEquals(1, result.getSelectedCount());
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals("false", propsMap.get("requireHTTPS"));
    assertEquals(1, audits.size());
    assertEquals("bindPort", audits.get(0).key());

    // Selecting the invalid row instead still blocks with nothing written.
    IllegalArgumentException blocked =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importProperties(
                    "bindPort=9092\nrequireHTTPS=maybe\n",
                    Boolean.FALSE,
                    List.of("requireHTTPS")));
    assertTrue(blocked.getMessage().contains("requireHTTPS"));
    assertEquals("8080", propsMap.get("bindPort"));
    assertEquals(1, audits.size());
  }

  @Test
  void loggerLevelKeyRestatedUnchangedDifferingValidChangedAndInvalidLevelInvalid()
      throws Exception {
    Path log4j2 = tempDir.resolve("log4j2.xml");
    Files.writeString(
        log4j2,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<Configuration><Loggers>"
            + "<Logger name=\"com.percussion\" level=\"info\"/>"
            + "</Loggers></Configuration>\n",
        StandardCharsets.UTF_8);
    ConfigurationCatalogAdaptor adaptor =
        adaptor(() -> true, () -> ReadOnlyConfigDomains.discover(log4j2, null, null));
    String key = "log4j2.logger.com.percussion.level";

    ConfigurationCatalogImportResult restated =
        adaptor.importProperties(key + "=info\n", Boolean.TRUE);
    assertEquals(ConfigurationCatalogImportRow.STATUS_UNCHANGED, rowByKey(restated, key).getStatus());

    // Promoted writable logger level (#9836): a differing valid level is a CHANGED row now.
    ConfigurationCatalogImportResult differing =
        adaptor.importProperties(key + "=debug\n", Boolean.TRUE);
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED, rowByKey(differing, key).getStatus());

    // An invalid level is rejected as INVALID and blocks the apply without writing anything.
    ConfigurationCatalogImportResult invalidLevel =
        adaptor.importProperties(key + "=verbose\n", Boolean.TRUE);
    ConfigurationCatalogImportRow row = rowByKey(invalidLevel, key);
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, row.getStatus());
    assertNotNull(row.getValidationError());
    assertTrue(row.getValidationError().contains("must be OFF"));

    IllegalArgumentException blocked =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.importProperties(key + "=verbose\n", Boolean.FALSE));
    assertTrue(blocked.getMessage().contains(key));
    assertTrue(audits.isEmpty());
  }

  @Test
  void malformedPropertiesPayloadsAreRejectedBeforeAnyWrite() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    assertThrows(IllegalArgumentException.class, () -> adaptor.importProperties(null, true));
    assertThrows(IllegalArgumentException.class, () -> adaptor.importProperties("", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importProperties("# only comments\n\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importProperties("bindPort=8080\nbindPort=9092\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importProperties("bindPort=8080\u0000\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importProperties("auth.mail.host=a\\nb\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importProperties("auth.mail.host=smtp\\u00zz\n", true));
    String oversized =
        "bindPort=8080\n" + "#".repeat(com.percussion.rest.configcatalog
            .ConfigurationCatalogPropertiesParser.MAX_LENGTH);
    assertThrows(IllegalArgumentException.class, () -> adaptor.importProperties(oversized, true));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
    // The live entry still reports the pre-import value, proving nothing was applied.
    assertEquals("9992", adaptor.findEntryByKey("bindPort").getCurrentValue());
  }

  @Test
  void nonAdminPropertiesImportIs403BeforeParsingAndWritesNothing() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);

    WebApplicationException validText =
        assertThrows(
            WebApplicationException.class,
            () -> denied.importProperties("bindPort=8080\n", Boolean.FALSE));
    assertEquals(403, validText.getResponse().getStatus());

    // Even malformed text (duplicate keys + NUL) is 403, never a 400 parsing oracle.
    WebApplicationException malformed =
        assertThrows(
            WebApplicationException.class,
            () -> denied.importProperties("bindPort=8080\u0000\nbindPort=9092\n", Boolean.FALSE));
    assertEquals(403, malformed.getResponse().getStatus());

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }
}
