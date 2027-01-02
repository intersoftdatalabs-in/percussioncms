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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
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
import java.util.function.Supplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Promoted CMS {@code log4j2.xml} logger levels (#9836, child of #9029): root and named logger
 * levels are typed writable enum entries (Admin write, Designer read-only), writes rewrite only
 * the target logger's {@code level} attribute under the per-file lock with backup/audit/
 * rollback/history and the optimistic-concurrency token, invalid levels are rejected before any
 * file is touched, and appender paths in the same file stay read-only. Runs against
 * {@code @TempDir} fixtures with hermetic discovery of the temp {@code log4j2.xml}.
 */
@Tag("UnitTest")
class ConfigurationCatalogLog4j2WritableTest {

  private static final Instant BOOT = Instant.parse("2026-01-01T09:00:00Z");
  private static final String KEY = "log4j2.logger.com.percussion.level";
  private static final String ROOT_KEY = "log4j2.logger.root.level";
  private static final String INHERITED_KEY = "log4j2.logger.com.example.inherited.level";

  private static final String LOG4J2 =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <!-- keep-this-comment -->
      <Configuration status="warn">
        <Appenders>
          <RollingFile name="FILE" fileName="${logdir}/server.log"
              filePattern="${logdir}/server-%d{yyyy-MM-dd}-%i.log">
            <PatternLayout pattern="%d %-5p [%c] %m%n"/>
          </RollingFile>
        </Appenders>
        <Loggers>
          <AsyncRoot level="info" includeLocation="true" additivity="false">
            <AppenderRef ref="FILE"/>
          </AsyncRoot>
          <AsyncLogger name="com.percussion" level="info" additivity="false">
            <AppenderRef ref="FILE"/>
          </AsyncLogger>
          <Logger name="org.hibernate" level="error"/>
          <Logger name="com.example.inherited"/>
        </Loggers>
      </Configuration>
      """;

  @TempDir Path tempDir;

  private Path log4j2Path;
  private Path propsPath;
  private Path xmlPath;
  private Path sidecarPath;
  private Map<String, String> liveValues;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

  @BeforeEach
  void setUp() throws Exception {
    log4j2Path = tempDir.resolve("log4j2.xml");
    Files.writeString(log4j2Path, LOG4J2, StandardCharsets.UTF_8);
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(propsPath, "bindPort=9992\n", StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(xmlPath, "<PSXServerConfiguration/>\n", StandardCharsets.UTF_8);
    sidecarPath = tempDir.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME);
    liveValues = new HashMap<>();
    audits = new ArrayList<>();
  }

  private ConfigurationCatalogAdaptor adaptor(boolean admin) {
    return adaptor(admin, () -> ReadOnlyConfigDomains.discover(log4j2Path, null, null));
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, Supplier<ReadOnlyConfigDomains.Discovery> discoverySupplier) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> admin,
        key -> null,
        Map::of,
        () -> propsPath,
        () -> xmlPath,
        (key, value) -> {
          if (value == null) {
            liveValues.remove(key);
          } else {
            liveValues.put(key, value);
          }
        },
        audits::add,
        () -> "adminUser",
        Clock.fixed(BOOT, ZoneOffset.UTC),
        discoverySupplier,
        () -> sidecarPath,
        () -> BOOT,
        () -> "boot-1",
        () -> "node-a",
        () -> log4j2Path);
  }

  private String discoveredLevel(String key) {
    return ReadOnlyConfigDomains.discover(log4j2Path, null, null).rawValues().get(key);
  }

  private long backupCount() throws Exception {
    try (Stream<Path> stream = Files.list(tempDir)) {
      return stream.filter(p -> p.getFileName().toString().contains(".bak.")).count();
    }
  }

  @Test
  void loggerLevelsAreDiscoveredAsWritableEnumEntries() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    ConfigurationCatalogEntry entry = adaptor.findEntryByKey(KEY);
    assertNotNull(entry);
    assertFalse(entry.getReadOnly(), "CMS logger levels are writable since #9836");
    assertTrue(entry.getRestartRequired());
    assertEquals("INFO", entry.getCurrentValue());
    assertEquals(
        List.of("ALL", "DEBUG", "ERROR", "FATAL", "INFO", "OFF", "TRACE", "WARN"),
        entry.getAllowedValues());
    assertEquals(Boolean.FALSE, entry.getAllowEmpty());
    assertEquals("DEVELOPER", entry.getVisibility());
    assertEquals("log4j2.xml", entry.getSourceFile());

    ConfigurationCatalogEntry root = adaptor.findEntryByKey(ROOT_KEY);
    assertNotNull(root);
    assertFalse(root.getReadOnly());
    assertEquals("INFO", root.getCurrentValue());

    // Inherited loggers (no explicit level) retain a writable definition with a null current
    // value, so they can be given a level — and a reset logger can be rolled back / re-set —
    // without hand-editing the file. Appender paths in the same file stay read-only.
    ConfigurationCatalogEntry inherited = adaptor.findEntryByKey(INHERITED_KEY);
    assertNotNull(inherited);
    assertFalse(inherited.getReadOnly());
    assertNull(inherited.getCurrentValue());
    assertTrue(adaptor.findEntryByKey("log4j2.appender.FILE.fileName").getReadOnly());
  }

  @Test
  void levelConstraintsAndValidationArePatternBased() {
    ConfigurationCatalog.Definition definition =
        ReadOnlyConfigDomains.discover(log4j2Path, null, null).definitions().stream()
            .filter(d -> KEY.equals(d.key()))
            .findFirst()
            .orElseThrow();

    ConfigurationCatalog.Constraints constraints = ConfigurationCatalog.constraintsFor(definition);
    assertEquals(8, constraints.allowedValues().size());
    assertTrue(constraints.allowedValues().containsAll(
        List.of("OFF", "FATAL", "ERROR", "WARN", "INFO", "DEBUG", "TRACE", "ALL")));

    assertEquals("DEBUG", ConfigurationCatalog.validateAndNormalize(definition, "debug"));
    assertEquals("OFF", ConfigurationCatalog.validateAndNormalize(definition, " OFF "));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(definition, "VERBOSE"));
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalog.validateAndNormalize(definition, ""));

    // The pattern is CMS-only: DTS keys and appender keys never get the writable enum.
    assertTrue(ConfigurationCatalog.isCmsLog4j2LoggerLevelKey(KEY));
    assertFalse(ConfigurationCatalog.isCmsLog4j2LoggerLevelKey("dts.log4j2.caching.logger.root.level"));
    assertFalse(ConfigurationCatalog.isCmsLog4j2LoggerLevelKey("log4j2.appender.FILE.fileName"));
    assertFalse(ConfigurationCatalog.isCmsLog4j2LoggerLevelKey("log4j2.logger..level"));
  }

  @Test
  void validWriteUpdatesOnlyTargetLoggerWithBackupAuditAndPendingRestart() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    ConfigurationCatalogEntry updated = adaptor.updateValue(KEY, "DEBUG");

    assertEquals("DEBUG", updated.getCurrentValue());
    assertFalse(updated.getReadOnly());
    assertEquals("DEBUG", discoveredLevel(KEY));
    // Sibling loggers, the root level, appenders, and comments are untouched.
    assertEquals("INFO", discoveredLevel(ROOT_KEY));
    assertEquals("ERROR", discoveredLevel("log4j2.logger.org.hibernate.level"));
    String after = Files.readString(log4j2Path, StandardCharsets.UTF_8);
    assertTrue(after.contains("<!-- keep-this-comment -->"), "XML comments must be preserved");
    assertTrue(after.contains("${logdir}/server.log"), "appender configuration must be preserved");

    assertEquals(1, backupCount(), "the write must back up the prior log4j2.xml");
    assertEquals(1, audits.size());
    ConfigurationCatalogAdaptor.ConfigurationChangeAudit audit = audits.get(0);
    assertEquals(ConfigurationCatalogAdaptor.ACTION_UPDATE, audit.action());
    assertEquals(KEY, audit.key());
    assertEquals("log4j2.xml", audit.sourceFile());
    assertEquals("INFO", audit.oldValueMasked());
    assertEquals("DEBUG", audit.newValueMasked());
    assertTrue(audit.restartRequired());
    assertNotNull(audit.backupFileName());

    assertEquals("DEBUG", liveValues.get(KEY));
    assertTrue(
        adaptor.findEntryByKey(KEY).getPendingRestart(),
        "a restart-required logger edit must be flagged pending-restart");
  }

  @Test
  void rootLoggerWriteAndLowerCaseInputAreCanonicalized() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    adaptor.updateValue(ROOT_KEY, "warn");
    assertEquals("WARN", discoveredLevel(ROOT_KEY));
    assertEquals("INFO", discoveredLevel(KEY), "named loggers keep their own level");

    adaptor.updateValue(KEY, "trace");
    assertEquals("TRACE", discoveredLevel(KEY));
  }

  @Test
  void invalidLevelIsRejectedAndLeavesFileUntouched() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    byte[] before = Files.readAllBytes(log4j2Path);

    IllegalArgumentException invalid =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateValue(KEY, "VERBOSE"));
    assertTrue(invalid.getMessage().contains(KEY));
    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue(KEY, ""));
    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue(KEY, "DEBUGGING"));

    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(log4j2Path, StandardCharsets.UTF_8),
        "a rejected level must leave log4j2.xml byte-identical");
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }

  @Test
  void designerCanReadButCannotWrite() throws Exception {
    ConfigurationCatalogAdaptor designer = adaptor(false);

    ConfigurationCatalogEntry visible = designer.findEntryByKey(KEY);
    assertNotNull(visible, "DEVELOPER-visibility logger levels stay visible to Designers");
    assertFalse(designer.facets().getCanEdit());

    WebApplicationException denied =
        assertThrows(WebApplicationException.class, () -> designer.updateValue(KEY, "DEBUG"));
    assertEquals(403, denied.getResponse().getStatus());
    assertEquals("INFO", discoveredLevel(KEY));
    assertTrue(audits.isEmpty());
  }

  @Test
  void staleConcurrencyTokenIs409AndLeavesFileUntouched() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String staleToken = adaptor.findEntryByKey(KEY).getConcurrencyToken();
    assertNotNull(staleToken);

    adaptor.updateValue(KEY, "DEBUG", staleToken);
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateValue(KEY, "WARN", staleToken));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("DEBUG", discoveredLevel(KEY));
  }

  @Test
  void staleDiscoverySnapshotTokenIs409ForLoggerLevel() throws Exception {
    // Deterministic interleaving of the pre-lock race: the second admin's discovery snapshot
    // was taken at INFO (before the first admin's write landed), and both hold the INFO token.
    // The locked body must re-read the level from disk — trusting the stale snapshot would let
    // the second write silently overwrite DEBUG with no 409 and a wrong audit old-value.
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String staleToken = adaptor.findEntryByKey(KEY).getConcurrencyToken();
    assertNotNull(staleToken);
    ReadOnlyConfigDomains.Discovery staleDiscovery =
        ReadOnlyConfigDomains.discover(log4j2Path, null, null);

    adaptor.updateValue(KEY, "DEBUG", staleToken);
    int auditsBefore = audits.size();

    ConfigurationCatalogAdaptor staleSnapshotAdaptor = adaptor(true, () -> staleDiscovery);
    assertEquals(
        "INFO",
        staleSnapshotAdaptor.findEntryByKey(KEY).getCurrentValue(),
        "setup: the stale snapshot still reports the pre-write level");
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> staleSnapshotAdaptor.updateValue(KEY, "WARN", staleToken));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("DEBUG", discoveredLevel(KEY), "a stale-token write must not overwrite");
    assertEquals(auditsBefore, audits.size(), "a 409 must not audit a phantom change");
  }

  @Test
  void rollbackAndHistoryRestorePreviousLevel() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(KEY, "DEBUG");

    var history = adaptor.history(KEY);
    assertEquals(1, history.size());
    assertEquals("INFO", history.get(0).getBackupValue());
    assertEquals("DEBUG", history.get(0).getCurrentValue());
    assertTrue(history.get(0).getChanged());

    ConfigurationCatalogEntry restored = adaptor.rollback(KEY);
    assertEquals("INFO", restored.getCurrentValue());
    assertEquals("INFO", discoveredLevel(KEY));
    assertTrue(
        audits.stream()
            .anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_ROLLBACK.equals(a.action())));
  }

  @Test
  void resetRetainsDefinitionSoRollbackAndReSetStillWork() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(KEY, "DEBUG");

    adaptor.resetToDefault(KEY);

    // The explicit level is gone from the file (the logger inherits again) …
    assertNull(discoveredLevel(KEY), "after reset the logger has no explicit level");
    String after = Files.readString(log4j2Path, StandardCharsets.UTF_8);
    assertTrue(after.contains("com.percussion"), "the logger element itself stays in place");
    assertEquals("INFO", discoveredLevel(ROOT_KEY), "sibling levels are untouched by the reset");
    assertTrue(
        audits.stream().anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_RESET.equals(a.action())));
    // … but the writable definition is retained (unset), pending-restart included, so the
    // reset is not a one-way door: history and rollback stay reachable (never a 404).
    ConfigurationCatalogEntry retained = adaptor.findEntryByKey(KEY);
    assertNotNull(retained, "a reset logger level must remain discoverable");
    assertFalse(retained.getReadOnly());
    assertNull(retained.getCurrentValue());
    assertTrue(retained.getPendingRestart(), "pending-restart survives the reset");

    var history = adaptor.history(KEY);
    assertNotNull(history);
    assertTrue(
        history.stream()
            .anyMatch(
                h ->
                    "DEBUG".equals(h.getBackupValue())
                        && h.getCurrentValue() == null
                        && h.getChanged()),
        "history after reset must show the pre-reset level vs the unset current value: " + history);

    ConfigurationCatalogEntry restored = adaptor.rollback(KEY);
    assertEquals("DEBUG", restored.getCurrentValue(), "rollback must undo the reset");
    assertEquals("DEBUG", discoveredLevel(KEY));
    assertTrue(
        audits.stream()
            .anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_ROLLBACK.equals(a.action())));

    // Reset again, then re-set through the catalog — no hand-editing the file in between.
    adaptor.resetToDefault(KEY);
    assertNotNull(adaptor.findEntryByKey(KEY), "the definition is retained after a second reset");
    adaptor.updateValue(KEY, "WARN");
    assertEquals("WARN", discoveredLevel(KEY));
  }

  @Test
  void inheritedLoggerCanBeGivenAnExplicitLevelThroughCatalog() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    assertNull(adaptor.findEntryByKey(INHERITED_KEY).getCurrentValue());

    adaptor.updateValue(INHERITED_KEY, "DEBUG");

    assertEquals("DEBUG", discoveredLevel(INHERITED_KEY));
    assertEquals("INFO", discoveredLevel(KEY), "sibling loggers keep their own levels");
  }

  @Test
  void importApplyWritesLoggerLevel() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    ConfigurationCatalogEntry row = new ConfigurationCatalogEntry();
    row.setKey(KEY);
    row.setCurrentValue("DEBUG");
    ConfigurationCatalogImportRequest request = new ConfigurationCatalogImportRequest();
    request.setSchemaVersion("1");
    request.setDryRun(false);
    request.setEntries(List.of(row));

    ConfigurationCatalogImportResult result = adaptor.importEntries(request);

    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED, result.getRows().get(0).getStatus());
    assertEquals("DEBUG", discoveredLevel(KEY));
    assertEquals("INFO", discoveredLevel(ROOT_KEY));
    assertTrue(
        audits.stream().anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_IMPORT.equals(a.action())));
  }

  @Test
  void propertiesImportColonLoggerKeyStaleTokenIs409MatchingTokenApplies() throws Exception {
    // #9905 follow-up: a dynamic logger key containing ':' (here logger name
    // "com.example:extra") must round-trip through the properties import OCC check intact —
    // the old ?expectedTokens=<key>:<token> query form split at the first ':' and silently
    // skipped/misparsed this key. The body-JSON map keys the expectation by the exact key.
    Files.writeString(
        log4j2Path,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<Configuration><Loggers>"
            + "<Logger name=\"com.example:extra\" level=\"info\"/>"
            + "</Loggers></Configuration>\n",
        StandardCharsets.UTF_8);
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String key = "log4j2.logger.com.example:extra.level";
    // Properties escaping: the colon inside the key portion must be backslash-escaped.
    String text = "log4j2.logger.com.example\\:extra.level=debug\n";

    ConfigurationCatalogImportResult preview = adaptor.importProperties(text, Boolean.TRUE);
    assertEquals(ConfigurationCatalogImportRow.STATUS_CHANGED, preview.getRows().get(0).getStatus());
    String token = preview.getRows().get(0).getConcurrencyToken();
    assertNotNull(token, "colon-key preview row must carry a concurrency token (#9905)");

    WebApplicationException stale =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.importProperties(text, Boolean.FALSE, null, Map.of(key, "v1.stale-token")));
    assertEquals(409, stale.getResponse().getStatus());
    assertTrue(stale.getMessage().contains(key), stale.getMessage());
    assertEquals("INFO", discoveredLevel(key), "stale apply must not write");
    assertTrue(audits.isEmpty(), "stale apply must not audit");

    ConfigurationCatalogImportResult applied =
        adaptor.importProperties(text, Boolean.FALSE, null, Map.of(key, token));
    assertTrue(applied.getApplied(), "matching colon-key token must apply");
    assertEquals("DEBUG", discoveredLevel(key));
    assertTrue(
        audits.stream().anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_IMPORT.equals(a.action())));
  }
}
