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

import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRequest;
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
 * Promoted {@code startupProcessManager.properties} keys (#9906, child of #9029): the process
 * lists and boolean flags are typed writable entries (Admin write, Designer-invisible) whose
 * consumers are the startup processes themselves — {@code PSTouchFiles} et al. enable only on
 * literal {@code true}, {@code RXFIX} selects fixes by simple class name, and {@code DISABLED}
 * suppresses them (DISABLED wins, {@code PSRxFixStartupProcess}). Writes rewrite only the target
 * raw property under the per-file lock with backup/audit/rollback/history/reset/import and the
 * optimistic-concurrency token; invalid booleans, blank entries, and dotted fully-qualified list
 * names (which the simple-name consumer matching could never select) are rejected before any
 * file is touched. {@code audit-log.properties} deliberately stays read-only here: it has no
 * runtime consumer in the current product, so its knobs are not presented as editable (#9906
 * Codex P2-1). Runs against {@code @TempDir} fixtures with hermetic discovery.
 */
@Tag("UnitTest")
class ConfigurationCatalogStartupProcessWritableTest {

  private static final Instant BOOT = Instant.parse("2026-01-01T09:00:00Z");
  private static final String GENERATE_LOG_KEY = "auditLog.generateLog";
  private static final String LOGIN_KEY = "auditLog.login";
  private static final String DISABLED_KEY = "startupProcessManager.DISABLED";
  private static final String RXFIX_KEY = "startupProcessManager.RXFIX";
  private static final String TOUCH_FILES_KEY = "startupProcessManager.PSTouchFiles";
  private static final String ROTATE_KEY = "startupProcessManager.PSRotateSecureKey";

  private static final String AUDIT_LOG =
      """
      generateLog=true
      filePath=C:/DevEnv/log
      fileName=audit_event
      filePattern=yyyy-MM-dd
      extension=json
      initiator_type_uri=data/security/account/admin
      login=authenticate/login
      """;

  private static final String STARTUP_PROCESS_MANAGER =
      """
      DISABLED=PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks
      RXFIX=PSFixBrokenRelationships,PSFixNextNumberTable
      PSTouchFiles=false
      PSRemovePostEditionTasks=true
      PSImportCustCertificates=true
      PSRotateSecureKey=true
      """;

  @TempDir Path tempDir;

  private Path auditLogPath;
  private Path startupPath;
  private Path propsPath;
  private Path xmlPath;
  private Path sidecarPath;
  private Map<String, String> liveValues;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

  @BeforeEach
  void setUp() throws Exception {
    auditLogPath = tempDir.resolve("audit-log.properties");
    Files.writeString(auditLogPath, AUDIT_LOG, StandardCharsets.UTF_8);
    startupPath = tempDir.resolve("startupProcessManager.properties");
    Files.writeString(startupPath, STARTUP_PROCESS_MANAGER, StandardCharsets.UTF_8);
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(propsPath, "bindPort=9992\n", StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(xmlPath, "<PSXServerConfiguration/>\n", StandardCharsets.UTF_8);
    sidecarPath = tempDir.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME);
    liveValues = new HashMap<>();
    audits = new ArrayList<>();
  }

  private Supplier<ReadOnlyConfigDomains.Discovery> discoverySupplier() {
    return () ->
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                auditLogPath, null, null, null, null, null, null, startupPath));
  }

  private ConfigurationCatalogAdaptor adaptor(boolean admin) {
    return adaptor(admin, discoverySupplier());
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, Supplier<ReadOnlyConfigDomains.Discovery> discoverySupplier) {
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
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
            () -> tempDir.resolve("log4j2.xml"));
    adaptor.setStartupProcessManagerPropertiesPath(() -> startupPath);
    return adaptor;
  }

  private String discoveredValue(String key) {
    return discoverySupplier().get().rawValues().get(key);
  }

  private long backupCount() throws Exception {
    try (Stream<Path> stream = Files.list(tempDir)) {
      return stream.filter(p -> p.getFileName().toString().contains(".bak.")).count();
    }
  }

  @Test
  void promotedKeysAreDiscoveredWritableTypedAndRestartRequired() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    ConfigurationCatalogEntry disabled = adaptor.findEntryByKey(DISABLED_KEY);
    assertNotNull(disabled);
    assertFalse(disabled.getReadOnly(), "DISABLED is writable since #9906");
    assertTrue(disabled.getRestartRequired());
    assertEquals("list", disabled.getDataType());
    assertEquals(Boolean.TRUE, disabled.getAllowEmpty());
    assertEquals("Diagnostics", disabled.getCategory());
    assertEquals("startupProcessManager.properties", disabled.getSourceFile());
    assertEquals("ADMIN", disabled.getVisibility());

    ConfigurationCatalogEntry rxfix = adaptor.findEntryByKey(RXFIX_KEY);
    assertNotNull(rxfix);
    assertFalse(rxfix.getReadOnly());
    assertEquals("list", rxfix.getDataType());

    for (String key :
        List.of(
            TOUCH_FILES_KEY,
            ROTATE_KEY,
            "startupProcessManager.PSRemovePostEditionTasks",
            "startupProcessManager.PSImportCustCertificates")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertFalse(entry.getReadOnly(), key);
      assertTrue(entry.getRestartRequired(), key);
      assertEquals("boolean", entry.getDataType(), key);
      assertEquals(List.of("true", "false"), entry.getAllowedValues(), key);
      assertEquals(Boolean.FALSE, entry.getAllowEmpty(), key);
      assertEquals("ADMIN", entry.getVisibility(), key);
    }
    assertEquals("false", adaptor.findEntryByKey(TOUCH_FILES_KEY).getCurrentValue());
    assertEquals("false", adaptor.findEntryByKey(TOUCH_FILES_KEY).getDefaultValue());

    // audit-log.properties has no runtime consumer: every key stays read-only (#9906 Codex P2-1).
    ConfigurationCatalogEntry generateLog = adaptor.findEntryByKey(GENERATE_LOG_KEY);
    assertNotNull(generateLog);
    assertTrue(generateLog.getReadOnly());
    assertTrue(adaptor.findEntryByKey(LOGIN_KEY).getReadOnly());
    assertTrue(adaptor.findEntryByKey("auditLog.initiator_type_uri").getReadOnly());
  }

  @Test
  void promotedConstraintMetadataMatchesValidation() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    for (String key : List.of(DISABLED_KEY, RXFIX_KEY, TOUCH_FILES_KEY, ROTATE_KEY)) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      ConfigurationCatalog.Definition definition =
          discoverySupplier().get().definitions().stream()
              .filter(d -> key.equals(d.key()))
              .findFirst()
              .orElseThrow();
      boolean acceptsEmpty;
      try {
        ConfigurationCatalog.validateAndNormalize(definition, "");
        acceptsEmpty = true;
      } catch (IllegalArgumentException e) {
        acceptsEmpty = false;
      }
      assertEquals(
          acceptsEmpty,
          entry.getAllowEmpty(),
          "allowEmpty metadata drifted from validation for key " + key);
      if (entry.getAllowedValues() != null) {
        for (String allowed : entry.getAllowedValues()) {
          ConfigurationCatalog.validateAndNormalize(definition, allowed);
        }
        assertThrows(
            IllegalArgumentException.class,
            () -> ConfigurationCatalog.validateAndNormalize(definition, "zz-not-allowed"),
            key);
      }
    }
  }

  @Test
  void validWritesUpdateStartupFileWithBackupAuditAndPendingRestart() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    adaptor.updateValue(TOUCH_FILES_KEY, "true");
    adaptor.updateValue(DISABLED_KEY, "PSFixAcls,PSFixBrokenRelationships");

    assertEquals("true", discoveredValue(TOUCH_FILES_KEY));
    assertEquals("PSFixAcls,PSFixBrokenRelationships", discoveredValue(DISABLED_KEY));

    // Raw property names land in startupProcessManager.properties (catalog prefix never leaks
    // into the file); the audit and server files are untouched.
    String startupAfter = Files.readString(startupPath, StandardCharsets.UTF_8);
    assertTrue(startupAfter.contains("PSTouchFiles=true"), startupAfter);
    assertTrue(startupAfter.contains("DISABLED=PSFixAcls,PSFixBrokenRelationships"), startupAfter);
    assertFalse(startupAfter.contains("startupProcessManager.PSTouchFiles"), startupAfter);
    assertEquals(AUDIT_LOG, Files.readString(auditLogPath, StandardCharsets.UTF_8));
    assertEquals("bindPort=9992\n", Files.readString(propsPath, StandardCharsets.UTF_8));

    assertTrue(backupCount() >= 1, "each write must back up its prior file");
    assertEquals(2, audits.size());
    assertTrue(
        audits.stream()
            .anyMatch(
                a ->
                    TOUCH_FILES_KEY.equals(a.key())
                        && "startupProcessManager.properties".equals(a.sourceFile())
                        && a.restartRequired()
                        && a.backupFileName() != null));
    assertTrue(
        audits.stream()
            .anyMatch(
                a ->
                    DISABLED_KEY.equals(a.key())
                        && "startupProcessManager.properties".equals(a.sourceFile())));
    assertTrue(
        adaptor.findEntryByKey(TOUCH_FILES_KEY).getPendingRestart(),
        "a restart-required promoted edit must be flagged pending-restart");
    assertTrue(adaptor.findEntryByKey(DISABLED_KEY).getPendingRestart());
  }

  @Test
  void invalidBooleanAndListValuesAreRejectedBeforeAnyWrite() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    byte[] startupBefore = Files.readAllBytes(startupPath);

    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(TOUCH_FILES_KEY, "yes"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(TOUCH_FILES_KEY, "tampered"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(ROTATE_KEY, "y"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(DISABLED_KEY, "not a class!"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(DISABLED_KEY, "PSFixAcls,bad-token"));
    // Fully-qualified names can never match the consumer's simple-name comparison (#9906
    // Codex P2-3): RXFIX/DISABLED accept simple class names only.
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(RXFIX_KEY, "com.percussion.rxfix.PSFixAcls"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(DISABLED_KEY, "com.percussion.PSFixAcls"));

    assertEquals(
        new String(startupBefore, StandardCharsets.UTF_8),
        Files.readString(startupPath, StandardCharsets.UTF_8),
        "rejected values must leave startupProcessManager.properties byte-identical");
    assertEquals(AUDIT_LOG, Files.readString(auditLogPath, StandardCharsets.UTF_8));
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }

  @Test
  void designerCannotSeeOrWritePromotedAdminKeys() throws Exception {
    ConfigurationCatalogAdaptor designer = adaptor(false);
    byte[] before = Files.readAllBytes(startupPath);

    assertEquals(null, designer.findEntryByKey(TOUCH_FILES_KEY));
    assertEquals(null, designer.findEntryByKey(DISABLED_KEY));
    WebApplicationException denied =
        assertThrows(
            WebApplicationException.class, () -> designer.updateValue(TOUCH_FILES_KEY, "true"));
    assertEquals(403, denied.getResponse().getStatus());
    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(startupPath, StandardCharsets.UTF_8));
    assertTrue(audits.isEmpty());
  }

  @Test
  void staleConcurrencyTokenIs409ForPromotedKeys() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String token = adaptor.findEntryByKey(TOUCH_FILES_KEY).getConcurrencyToken();
    assertNotNull(token);
    adaptor.updateValue(TOUCH_FILES_KEY, "true", token);
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateValue(TOUCH_FILES_KEY, "false", token));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("true", discoveredValue(TOUCH_FILES_KEY));
  }

  @Test
  void staleDiscoverySnapshotTokenIs409ForPromotedKeys() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String token = adaptor.findEntryByKey(TOUCH_FILES_KEY).getConcurrencyToken();
    assertNotNull(token);
    var staleDiscovery = discoverySupplier().get();
    adaptor.updateValue(TOUCH_FILES_KEY, "true", token);
    int auditsBefore = audits.size();

    ConfigurationCatalogAdaptor staleSnapshotAdaptor = adaptor(true, () -> staleDiscovery);
    assertEquals(
        "false", staleSnapshotAdaptor.findEntryByKey(TOUCH_FILES_KEY).getCurrentValue());
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> staleSnapshotAdaptor.updateValue(TOUCH_FILES_KEY, "false", token));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("true", discoveredValue(TOUCH_FILES_KEY));
    assertEquals(auditsBefore, audits.size(), "a 409 must not audit a phantom change");
  }

  @Test
  void rollbackAndHistoryRestorePreviousPromotedValues() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(TOUCH_FILES_KEY, "true");

    var history = adaptor.history(TOUCH_FILES_KEY);
    assertEquals(1, history.size());
    assertEquals("false", history.get(0).getBackupValue());
    assertEquals("true", history.get(0).getCurrentValue());
    assertTrue(history.get(0).getChanged());

    assertEquals("false", adaptor.rollback(TOUCH_FILES_KEY).getCurrentValue());
    assertEquals("false", discoveredValue(TOUCH_FILES_KEY));

    // File-wide rollback on the shared startup file: editing DISABLED then rolling it back
    // restores the prior list (and reverts any sibling edit made since that backup).
    adaptor.updateValue(DISABLED_KEY, "PSFixAcls");
    assertEquals("PSFixAcls", discoveredValue(DISABLED_KEY));
    adaptor.rollback(DISABLED_KEY);
    assertTrue(
        discoveredValue(DISABLED_KEY).contains("PSFixOrphanedManagedLinks"),
        "rollback restores the pre-edit DISABLED list");
    assertEquals("false", discoveredValue(TOUCH_FILES_KEY));
    assertTrue(
        audits.stream()
            .anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_ROLLBACK.equals(a.action())));
  }

  @Test
  void resetWritesShippedDefaultSingleAndBulkAndStaysRollbackable() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(TOUCH_FILES_KEY, "true");
    adaptor.updateValue(DISABLED_KEY, "PSFixAcls");

    adaptor.resetToDefault(TOUCH_FILES_KEY);
    assertEquals("false", discoveredValue(TOUCH_FILES_KEY));
    ConfigurationCatalogEntry retained = adaptor.findEntryByKey(TOUCH_FILES_KEY);
    assertNotNull(retained, "a reset promoted key must remain discoverable");
    assertFalse(retained.getReadOnly());
    assertTrue(
        audits.stream().anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_RESET.equals(a.action())));

    // Bulk reset writes the shipped default (buildReset raw-name path).
    ConfigurationCatalogBulkResetRequest bulkRequest = new ConfigurationCatalogBulkResetRequest();
    bulkRequest.setKeys(List.of(DISABLED_KEY));
    bulkRequest.setDryRun(false);
    adaptor.resetEntries(bulkRequest);
    assertEquals(
        ConfigurationCatalog.PROMOTED_PROPERTIES_DEFAULTS.get(DISABLED_KEY),
        discoveredValue(DISABLED_KEY));

    var history = adaptor.history(TOUCH_FILES_KEY);
    assertFalse(history.isEmpty(), "reset remains rollback-able through history");
  }

  @Test
  void missingPromotedKeyIsAbsentFromCatalog() throws Exception {
    // Absent startup flags/lists mean disabled/empty to the consumers, NOT the shipped
    // defaults (#9906 Codex r2): surfacing a retained definition with a default effective
    // value would misreport the key as unmodified and bulk reset would skip it. Absent
    // promoted keys therefore contribute no catalog entry, like every other absent file key.
    Files.writeString(
        startupPath,
        "PSTouchFiles=false\nPSImportCustCertificates=true\n",
        StandardCharsets.UTF_8);
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    assertEquals(null, adaptor.findEntryByKey(ROTATE_KEY));
    assertEquals(null, adaptor.findEntryByKey(DISABLED_KEY));
    assertEquals(null, adaptor.findEntryByKey(RXFIX_KEY));
    ConfigurationCatalogEntry touch = adaptor.findEntryByKey(TOUCH_FILES_KEY);
    assertNotNull(touch);
    assertFalse(touch.getReadOnly());
  }

  @Test
  void runtimeGeneratedEmptySegmentsRoundTripThroughImport() throws Exception {
    // After startup fixes execute, PSStartupProcessManager.removeStartupProcess blanks their
    // names in place, leaving RXFIX values like ",PSFixFormUrl" in the file the catalog
    // exports (#9906 Codex r3). Re-importing that export must normalize, not reject.
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(RXFIX_KEY, ",PSFixFormUrl,");
    assertEquals("PSFixFormUrl", discoveredValue(RXFIX_KEY));

    ConfigurationCatalogEntry row = new ConfigurationCatalogEntry();
    row.setKey(RXFIX_KEY);
    row.setCurrentValue(",PSFixNextNumberTable,,");
    ConfigurationCatalogImportRequest dryRun = new ConfigurationCatalogImportRequest();
    dryRun.setSchemaVersion("1");
    dryRun.setDryRun(true);
    dryRun.setEntries(List.of(row));
    ConfigurationCatalogImportResult result = adaptor.importEntries(dryRun);
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_CHANGED, result.getRows().get(0).getStatus());
  }

  @Test
  void startupListWritesAreNormalizedForTheConsumer() throws Exception {
    // Whitespace around commas is accepted at the API but must persist normalized: the
    // startup consumer splits on commas and compares simple names exactly (#9906 Codex r2).
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(DISABLED_KEY, "PSFixAcls , PSFixFormUrl");
    assertEquals("PSFixAcls,PSFixFormUrl", discoveredValue(DISABLED_KEY));
    assertTrue(
        Files.readString(startupPath, StandardCharsets.UTF_8)
            .contains("DISABLED=PSFixAcls,PSFixFormUrl"));
  }

  @Test
  void nonPromotedAndAuditKeysStayReadOnly405() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    for (String key : List.of(LOGIN_KEY, GENERATE_LOG_KEY)) {
      WebApplicationException update =
          assertThrows(WebApplicationException.class, () -> adaptor.updateValue(key, "tampered"), key);
      assertEquals(405, update.getResponse().getStatus(), key);
      WebApplicationException rollback =
          assertThrows(WebApplicationException.class, () -> adaptor.rollback(key), key);
      assertEquals(405, rollback.getResponse().getStatus(), key);
      WebApplicationException reset =
          assertThrows(WebApplicationException.class, () -> adaptor.resetToDefault(key), key);
      assertEquals(405, reset.getResponse().getStatus(), key);
      assertEquals(List.of(), adaptor.history(key), key);
    }
    assertEquals("authenticate/login", discoveredValue(LOGIN_KEY));
    assertEquals("true", discoveredValue(GENERATE_LOG_KEY));
  }

  @Test
  void importApplyWritesPromotedKeysAndDryRunRejectsQualifiedNames() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    ConfigurationCatalogEntry qualified = new ConfigurationCatalogEntry();
    qualified.setKey(RXFIX_KEY);
    qualified.setCurrentValue("com.percussion.rxfix.PSFixAcls");
    ConfigurationCatalogImportRequest dryRun = new ConfigurationCatalogImportRequest();
    dryRun.setSchemaVersion("1");
    dryRun.setDryRun(true);
    dryRun.setEntries(List.of(qualified));
    ConfigurationCatalogImportResult dryResult = adaptor.importEntries(dryRun);
    assertEquals(
        ConfigurationCatalogImportRow.STATUS_INVALID, dryResult.getRows().get(0).getStatus());
    assertEquals(
        "PSFixBrokenRelationships,PSFixNextNumberTable", discoveredValue(RXFIX_KEY));

    ConfigurationCatalogEntry touch = new ConfigurationCatalogEntry();
    touch.setKey(TOUCH_FILES_KEY);
    touch.setCurrentValue("true");
    ConfigurationCatalogEntry disabledRow = new ConfigurationCatalogEntry();
    disabledRow.setKey(DISABLED_KEY);
    disabledRow.setCurrentValue("PSFixAcls");
    ConfigurationCatalogImportRequest apply = new ConfigurationCatalogImportRequest();
    apply.setSchemaVersion("1");
    apply.setDryRun(false);
    apply.setEntries(List.of(touch, disabledRow));
    ConfigurationCatalogImportResult result = adaptor.importEntries(apply);
    assertEquals(2, result.getChangedCount());
    assertEquals("true", discoveredValue(TOUCH_FILES_KEY));
    assertEquals("PSFixAcls", discoveredValue(DISABLED_KEY));
    assertTrue(
        audits.stream()
            .anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_IMPORT.equals(a.action())));
  }
}
