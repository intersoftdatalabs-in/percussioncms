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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogCsvParser;
import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogExportFormatter;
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
 * CSV configuration catalog import (#9907): an exported {@code format=csv} payload must produce
 * the same structured dry-run diff as the equivalent JSON import, apply through the identical
 * backup/atomic/audit/pending-restart pipeline, skip masked secret sentinels, surface unknown
 * keys as typed rows, reverse export formula-neutralization, reject malformed or oversized
 * payloads (400) before any write, and keep the fail-closed Admin check before parsing. Runs
 * against {@code @TempDir}, mirroring {@code ConfigurationCatalogPropertiesImportTest}.
 */
@Tag("UnitTest")
class ConfigurationCatalogCsvImportTest {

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
        Clock.fixed(Instant.parse("2026-12-25T10:15:30Z"), ZoneOffset.UTC),
        ReadOnlyConfigDomains.Discovery::empty);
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

  @Test
  void csvDryRunMatchesJsonDryRunAndNeverTouchesFiles() throws Exception {
    byte[] propsBefore = Files.readAllBytes(propsPath);
    byte[] xmlBefore = Files.readAllBytes(xmlPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    // Export-shaped: full header row, a quoted description carrying a comma, a quote pair, and an
    // embedded newline (ignored column — record boundaries must survive it).
    String text =
        String.join(",", ConfigurationCatalogExportFormatter.CSV_HEADERS)
            + "\r\n"
            + "bindPort,\"Port, the server binds\",\"say \"\"hi\"\"\nsecond line\",Server,"
            + "server.properties,integer,8080,9992,false,false,true,ADMIN,false,false,false\r\n"
            + "responseCloseDelay,Delay,Delay,Server,server.properties,integer,10,10,false,false,"
            + "false,ADMIN,false,false,false\r\n"
            + "requireHTTPS,HTTPS,Require HTTPS,Server,server.properties,boolean,maybe,false,"
            + "false,false,true,ADMIN,false,false,false\r\n"
            + "auth.mail.password,Password,Mail password,Mail,server.properties,string,********,,"
            + "true,true,false,ADMIN,false,false,false\r\n"
            + "no.such.key,Nope,Unknown,Server,server.properties,string,x,,false,false,false,"
            + "ADMIN,false,false,false\r\n";

    ConfigurationCatalogImportResult fromCsv = adaptor.importCsv(text, Boolean.TRUE);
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

    assertTrue(fromCsv.getDryRun());
    assertFalse(fromCsv.getApplied());
    assertEquals(fromJson.getChangedCount(), fromCsv.getChangedCount());
    assertEquals(fromJson.getUnchangedCount(), fromCsv.getUnchangedCount());
    assertEquals(fromJson.getInvalidCount(), fromCsv.getInvalidCount());
    assertEquals(fromJson.getSkippedCount(), fromCsv.getSkippedCount());
    assertEquals(1, fromCsv.getChangedCount());
    assertEquals(1, fromCsv.getUnchangedCount());
    assertEquals(2, fromCsv.getInvalidCount());
    assertEquals(1, fromCsv.getSkippedCount());
    assertEquals(List.of("bindPort"), fromCsv.getRestartRequiredKeys());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED, rowByKey(fromCsv, "bindPort").getStatus());
    assertEquals("8080", rowByKey(fromCsv, "bindPort").getProposedValue());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET,
        rowByKey(fromCsv, "auth.mail.password").getStatus());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_UNKNOWN_KEY,
        rowByKey(fromCsv, "no.such.key").getStatus());

    assertEquals(new String(propsBefore, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(new String(xmlBefore, StandardCharsets.UTF_8), Files.readString(xmlPath));
    assertEquals(0, backupCount(), "dry-run must not create backups");
    assertTrue(audits.isEmpty(), "dry-run must not audit changes");
  }

  @Test
  void exportedCsvRoundTripsIntoDryRun() throws Exception {
    // Build the export the way GET /export?format=csv does, then import it back as a dry-run:
    // every proposed value must equal the exported currentValue (secret masked).
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult roundTrip =
        adaptor.importCsv(exportShapedCsv("8080", "25"), Boolean.TRUE);

    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED, rowByKey(roundTrip, "bindPort").getStatus());
    assertEquals("8080", rowByKey(roundTrip, "bindPort").getProposedValue());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED,
        rowByKey(roundTrip, "responseCloseDelay").getStatus());
    assertEquals("25", rowByKey(roundTrip, "responseCloseDelay").getProposedValue());
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET,
        rowByKey(roundTrip, "auth.mail.password").getStatus());
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }

  private static String exportShapedCsv(String bindPort, String responseCloseDelay) {
    ConfigurationCatalogEntry port = new ConfigurationCatalogEntry();
    port.setKey("bindPort");
    port.setCurrentValue(bindPort);
    port.setSecret(false);
    ConfigurationCatalogEntry delay = new ConfigurationCatalogEntry();
    delay.setKey("responseCloseDelay");
    delay.setCurrentValue(responseCloseDelay);
    ConfigurationCatalogEntry secret = new ConfigurationCatalogEntry();
    secret.setKey("auth.mail.password");
    secret.setCurrentValue(OLD_SECRET);
    secret.setSecret(true);
    return ConfigurationCatalogExportFormatter.toCsv(List.of(port, delay, secret));
  }

  @Test
  void csvDryRunDefaultsTrueWhenFlagIsMissing() throws Exception {
    ConfigurationCatalogImportResult result =
        adaptor(() -> true).importCsv("key,currentValue\nbindPort,8080\n", null);

    assertTrue(result.getDryRun());
    assertFalse(result.getApplied());
    assertEquals(1, result.getChangedCount());
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals(0, backupCount());
  }

  @Test
  void csvApplyBacksUpAuditsMaskedMarksPendingRestartAndSkipsMaskedSecret() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String text =
        "key,currentValue\n"
            + "bindPort,8080\n"
            + "responseCloseDelay,25\n"
            + "auth.mail.password,********\n"
            // Formula-neutralized export form of the value "=Rhythmyx,2": the leading marker is
            // reversed on import and the quoted comma survives CSV parsing.
            + "requestRoot,\"'=Rhythmyx,2\"\n";

    ConfigurationCatalogImportResult result = adaptor.importCsv(text, Boolean.FALSE);

    assertFalse(result.getDryRun());
    assertTrue(result.getApplied());
    assertEquals(3, result.getChangedCount());
    assertEquals(3, result.getAppliedCount());
    assertEquals(1, result.getSkippedCount());
    assertEquals(2, result.getBackupFileNames().size(), "one backup per touched source file");
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals("25", persistedProp("responseCloseDelay"));
    assertEquals(OLD_SECRET, persistedProp("auth.mail.password"), "masked sentinel must not overwrite");
    assertTrue(Files.readString(xmlPath).contains("=Rhythmyx,2"));
    assertEquals("=Rhythmyx,2", xmlMap.get("requestRoot"), "formula marker reversed on import");

    assertTrue(adaptor.findEntryByKey("bindPort").getPendingRestart());
    assertFalse(adaptor.findEntryByKey("responseCloseDelay").getPendingRestart());
    assertEquals(3, audits.size());
    for (var audit : audits) {
      assertEquals("IMPORT", audit.action());
      assertFalse(audit.toString().contains(OLD_SECRET));
    }
  }

  @Test
  void csvApplyRejectsInvalidOrUnknownRowsWithoutTouchingAnyFile() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importCsv(
                    "key,currentValue\nbindPort,8080\nrequireHTTPS,maybe\n", Boolean.FALSE));
    assertTrue(invalid.getMessage().contains("requireHTTPS"));

    IllegalArgumentException unknown =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.importCsv(
                    "key,currentValue\nbindPort,8080\nno.such.key,x\n", Boolean.FALSE));
    assertTrue(unknown.getMessage().contains("no.such.key"));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount(), "rejected apply must not create backups");
    assertTrue(audits.isEmpty(), "rejected apply must not audit changes");
    assertEquals("9992", propsMap.get("bindPort"));
  }

  @Test
  void csvExplicitEmptySelectionAppliesNothingOnDryRunOrApply() throws Exception {
    // #9941: an explicit empty selection (List.of(), as decoded from ?selectedKeys=) is a
    // selection of nothing - distinguishable from null (legacy all-keys). Dry-run reports
    // zero selected/applied; a real apply writes nothing, backs up nothing, audits nothing.
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String text = "key,currentValue\nbindPort,8080\nresponseCloseDelay,25\n";

    ConfigurationCatalogImportResult dryRun =
        adaptor.importCsv(text, Boolean.TRUE, List.of());
    assertTrue(dryRun.getDryRun());
    assertEquals(0, dryRun.getSelectedCount());
    assertEquals(0, dryRun.getAppliedCount());
    assertEquals(2, dryRun.getExcludedCount());
    assertEquals(2, dryRun.getChangedCount(), "diff still reports the would-be changes");
    assertTrue(dryRun.getRestartRequiredKeys().isEmpty());
    assertTrue(
        dryRun.getRows().stream().allMatch(r -> Boolean.FALSE.equals(r.getSelected())));

    ConfigurationCatalogImportResult applied =
        adaptor.importCsv(text, Boolean.FALSE, List.of());
    assertEquals(0, applied.getSelectedCount());
    assertEquals(0, applied.getAppliedCount());
    assertEquals(2, applied.getExcludedCount());
    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals("9992", propsMap.get("bindPort"));
    assertEquals("10", propsMap.get("responseCloseDelay"));
    assertEquals(0, backupCount(), "explicit empty apply must not create backups");
    assertTrue(audits.isEmpty(), "explicit empty apply must not audit changes");
  }

  @Test
  void csvStaleExpectedTokenIs409WithoutWriteAndFreshTokenApplies() throws Exception {
    // #9907/#9905 follow-up: the 4-arg CSV overload rides expectedTokens onto the parsed request,
    // so the shared freshness check rejects a stale preview with 409 before any backup, write,
    // or audit — and a fresh preview token applies normally.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String text = "key,currentValue\nbindPort,8080\n";
    ConfigurationCatalogImportResult preview = adaptor.importCsv(text, Boolean.TRUE);
    String token = rowByKey(preview, "bindPort").getConcurrencyToken();
    assertNotNull(token, "dry-run preview row must carry the concurrency token (#9905)");
    assertTrue(token.startsWith("v1."), "token must be the opaque v1 form: " + token);

    propsMap.put("bindPort", "8081");
    byte[] before = Files.readAllBytes(propsPath);
    WebApplicationException stale =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.importCsv(text, Boolean.FALSE, null, Map.of("bindPort", token)));
    assertEquals(409, stale.getResponse().getStatus());
    assertTrue(stale.getMessage().contains("bindPort"), stale.getMessage());
    assertTrue(java.util.Arrays.equals(before, Files.readAllBytes(propsPath)));
    assertEquals(0, backupCount(), "stale apply must not back up or write");
    assertTrue(audits.isEmpty(), "stale apply must not audit");
    assertEquals("8081", propsMap.get("bindPort"));

    String freshToken =
        rowByKey(adaptor.importCsv(text, Boolean.TRUE), "bindPort").getConcurrencyToken();
    ConfigurationCatalogImportResult applied =
        adaptor.importCsv(text, Boolean.FALSE, null, Map.of("bindPort", freshToken));
    assertTrue(applied.getApplied());
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals(1, audits.size());
  }

  @Test
  void selectiveCsvApplyIgnoresUnselectedInvalidAndUnknownRows() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogImportResult result =
        adaptor.importCsv(
            "key,currentValue\nbindPort,8080\nrequireHTTPS,maybe\nno.such.key,x\n",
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
  }

  @Test
  void malformedCsvPayloadsAreRejectedBeforeAnyWrite() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    assertThrows(IllegalArgumentException.class, () -> adaptor.importCsv(null, true));
    assertThrows(IllegalArgumentException.class, () -> adaptor.importCsv("", true));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.importCsv("key,currentValue\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importCsv("bindPort,8080\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importCsv("key,currentValue\nbindPort,8080\nbindPort,9092\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importCsv("key,currentValue\nbindPort,8080\u0000\n", true));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importCsv("key,currentValue\nbindPort,\"8080\n", true));
    // #9941: a stray quote in an unquoted value is malformed CSV (strict RFC 4180), rejected
    // before any write instead of persisting as a value character downstream.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importCsv(
                "key,currentValue\nauth.mail.host,smtp.example.com\"\n", Boolean.FALSE));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.importCsv("key,currentValue\nbindPort,8080,extra\n", true));
    String oversized =
        "key,currentValue\nbindPort,8080\n" + "#".repeat(ConfigurationCatalogCsvParser.MAX_LENGTH);
    assertThrows(IllegalArgumentException.class, () -> adaptor.importCsv(oversized, true));

    // A quoted embedded line break is legal CSV structure (live-export parity, #9907): the
    // payload parses and the typed validator reports the row INVALID instead of a blanket 400.
    ConfigurationCatalogImportResult lfValue =
        adaptor.importCsv("key,currentValue\nbindPort,\"80\n80\"\n", Boolean.TRUE);
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_INVALID, rowByKey(lfValue, "bindPort").getStatus());

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
    assertEquals("9992", adaptor.findEntryByKey("bindPort").getCurrentValue());
  }

  @Test
  void nonAdminCsvImportIs403BeforeParsingAndWritesNothing() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);

    WebApplicationException validText =
        assertThrows(
            WebApplicationException.class,
            () -> denied.importCsv("key,currentValue\nbindPort,8080\n", Boolean.FALSE));
    assertEquals(403, validText.getResponse().getStatus());

    // Even malformed text (duplicate keys + NUL) is 403, never a 400 parsing oracle.
    WebApplicationException malformed =
        assertThrows(
            WebApplicationException.class,
            () ->
                denied.importCsv(
                    "key,currentValue\nbindPort,8080\u0000\nbindPort,9092\n", Boolean.FALSE));
    assertEquals(403, malformed.getResponse().getStatus());

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }
}
