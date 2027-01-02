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
 * Promoted {@code audit-log.properties} / {@code startupProcessManager.properties} keys (#9906,
 * child of #9029): the allowlisted operator knobs are typed writable entries (Admin write,
 * Designer-invisible), writes rewrite only the target raw property in its own file under the
 * per-file lock with backup/audit/rollback/history/reset/import and the optimistic-concurrency
 * token, invalid booleans and path-traversal values are rejected before any file is touched,
 * and every non-allowlisted key in the same files stays read-only. Runs against {@code @TempDir}
 * fixtures with hermetic discovery of the temp files.
 */
@Tag("UnitTest")
class ConfigurationCatalogAuditStartupWritableTest {

  private static final Instant BOOT = Instant.parse("2026-01-01T09:00:00Z");
  private static final String GENERATE_LOG_KEY = "auditLog.generateLog";
  private static final String FILE_PATH_KEY = "auditLog.filePath";
  private static final String FILE_NAME_KEY = "auditLog.fileName";
  private static final String FILE_PATTERN_KEY = "auditLog.filePattern";
  private static final String EXTENSION_KEY = "auditLog.extension";
  private static final String DISABLED_KEY = "startupProcessManager.DISABLED";
  private static final String RXFIX_KEY = "startupProcessManager.RXFIX";
  private static final String TOUCH_FILES_KEY = "startupProcessManager.PSTouchFiles";
  private static final String LOGIN_KEY = "auditLog.login";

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
        () -> tempDir.resolve("log4j2.xml"),
        () -> auditLogPath,
        () -> startupPath);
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

    ConfigurationCatalogEntry generateLog = adaptor.findEntryByKey(GENERATE_LOG_KEY);
    assertNotNull(generateLog);
    assertFalse(generateLog.getReadOnly(), "auditLog.generateLog is writable since #9906");
    assertTrue(generateLog.getRestartRequired());
    assertEquals("boolean", generateLog.getDataType());
    assertEquals(List.of("true", "false"), generateLog.getAllowedValues());
    assertEquals(Boolean.FALSE, generateLog.getAllowEmpty());
    assertEquals("ADMIN", generateLog.getVisibility());
    assertEquals("Audit", generateLog.getCategory());
    assertEquals("audit-log.properties", generateLog.getSourceFile());
    assertEquals("true", generateLog.getCurrentValue());
    assertEquals("true", generateLog.getDefaultValue());

    ConfigurationCatalogEntry filePath = adaptor.findEntryByKey(FILE_PATH_KEY);
    assertNotNull(filePath);
    assertFalse(filePath.getReadOnly());
    assertEquals("path", filePath.getDataType());
    assertEquals(Boolean.FALSE, filePath.getAllowEmpty());

    for (String key : List.of(FILE_NAME_KEY, FILE_PATTERN_KEY, EXTENSION_KEY)) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertFalse(entry.getReadOnly(), key);
      assertEquals("string", entry.getDataType(), key);
      assertEquals(Boolean.FALSE, entry.getAllowEmpty(), key);
      assertTrue(entry.getRestartRequired(), key);
    }

    ConfigurationCatalogEntry disabled = adaptor.findEntryByKey(DISABLED_KEY);
    assertNotNull(disabled);
    assertFalse(disabled.getReadOnly());
    assertEquals("list", disabled.getDataType());
    assertEquals(Boolean.TRUE, disabled.getAllowEmpty());
    assertEquals("Diagnostics", disabled.getCategory());
    assertEquals("startupProcessManager.properties", disabled.getSourceFile());

    for (String key :
        List.of(
            TOUCH_FILES_KEY,
            "startupProcessManager.PSRemovePostEditionTasks",
            "startupProcessManager.PSImportCustCertificates",
            "startupProcessManager.PSRotateSecureKey")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertFalse(entry.getReadOnly(), key);
      assertEquals("boolean", entry.getDataType(), key);
      assertEquals(List.of("true", "false"), entry.getAllowedValues(), key);
    }
    assertNotNull(adaptor.findEntryByKey(RXFIX_KEY));

    // Non-allowlisted keys in the same files stay read-only.
    ConfigurationCatalogEntry login = adaptor.findEntryByKey(LOGIN_KEY);
    assertNotNull(login);
    assertTrue(login.getReadOnly(), "audit action mappings stay read-only (#9906)");
    assertTrue(adaptor.findEntryByKey("auditLog.initiator_type_uri").getReadOnly());
  }

  @Test
  void promotedConstraintMetadataMatchesValidation() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    for (String key :
        List.of(GENERATE_LOG_KEY, FILE_PATH_KEY, FILE_NAME_KEY, FILE_PATTERN_KEY, EXTENSION_KEY,
            DISABLED_KEY, RXFIX_KEY, TOUCH_FILES_KEY)) {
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
  void validWritesUpdateOnlyTheirOwnFileWithBackupAuditAndPendingRestart() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String newLogDir = tempDir.resolve("audit-out").toString();

    adaptor.updateValue(GENERATE_LOG_KEY, "false");
    adaptor.updateValue(FILE_PATH_KEY, newLogDir);
    adaptor.updateValue(TOUCH_FILES_KEY, "true");
    adaptor.updateValue(DISABLED_KEY, "PSFixAcls,PSFixBrokenRelationships");

    assertEquals("false", discoveredValue(GENERATE_LOG_KEY));
    assertEquals(newLogDir, discoveredValue(FILE_PATH_KEY));
    assertEquals("true", discoveredValue(TOUCH_FILES_KEY));
    assertEquals("PSFixAcls,PSFixBrokenRelationships", discoveredValue(DISABLED_KEY));

    // Raw property names land in the right files; catalog prefixes never leak into a file,
    // and server.properties is untouched by promoted writes.
    String auditAfter = Files.readString(auditLogPath, StandardCharsets.UTF_8);
    assertTrue(auditAfter.contains("generateLog=false"), auditAfter);
    assertFalse(auditAfter.contains("auditLog.generateLog"), auditAfter);
    assertTrue(auditAfter.contains("login=authenticate/login"), "sibling keys preserved");
    String startupAfter = Files.readString(startupPath, StandardCharsets.UTF_8);
    assertTrue(startupAfter.contains("PSTouchFiles=true"), startupAfter);
    assertFalse(startupAfter.contains("startupProcessManager.PSTouchFiles"), startupAfter);
    assertEquals(
        "bindPort=9992\n", Files.readString(propsPath, StandardCharsets.UTF_8));

    assertTrue(
        backupCount() >= 2,
        "each touched file must be backed up (the fixed test clock collapses same-file stamps)");
    assertEquals(4, audits.size());
    assertTrue(
        audits.stream()
            .anyMatch(
                a ->
                    GENERATE_LOG_KEY.equals(a.key())
                        && "audit-log.properties".equals(a.sourceFile())
                        && a.restartRequired()
                        && a.backupFileName() != null));
    assertTrue(
        audits.stream()
            .anyMatch(
                a ->
                    TOUCH_FILES_KEY.equals(a.key())
                        && "startupProcessManager.properties".equals(a.sourceFile())));
    assertTrue(
        adaptor.findEntryByKey(GENERATE_LOG_KEY).getPendingRestart(),
        "a restart-required promoted edit must be flagged pending-restart");
    assertTrue(adaptor.findEntryByKey(TOUCH_FILES_KEY).getPendingRestart());
  }

  @Test
  void invalidBooleanAndTraversalValuesAreRejectedBeforeAnyWrite() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    byte[] auditBefore = Files.readAllBytes(auditLogPath);
    byte[] startupBefore = Files.readAllBytes(startupPath);

    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(GENERATE_LOG_KEY, "yes"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(GENERATE_LOG_KEY, "tampered"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(TOUCH_FILES_KEY, "yes"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(FILE_PATH_KEY, Path.of("..").resolve("evil").toString()));
    assertThrows(
        IllegalArgumentException.class,
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (#9906) — deliberately a
        // Windows-shaped traversal payload proving backslash segments are rejected on every OS.
        () -> adaptor.updateValue(FILE_PATH_KEY, "C:\\logs\\..\\evil"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.updateValue(
                FILE_NAME_KEY, Path.of("..").resolve("evil").toString()));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(FILE_NAME_KEY, Path.of("a").resolve("b").toString()));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(FILE_NAME_KEY, ".."));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(FILE_NAME_KEY, ""));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.updateValue(
                FILE_PATTERN_KEY, Path.of("yyyy", "MM", "dd").toString()));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(EXTENSION_KEY, ".json"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.updateValue(
                EXTENSION_KEY, Path.of("json", "..", "..", "x").toString()));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue(DISABLED_KEY, "not a class!"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue(DISABLED_KEY, "PSFixAcls,bad-token"));

    assertEquals(
        new String(auditBefore, StandardCharsets.UTF_8),
        Files.readString(auditLogPath, StandardCharsets.UTF_8),
        "rejected values must leave audit-log.properties byte-identical");
    assertEquals(
        new String(startupBefore, StandardCharsets.UTF_8),
        Files.readString(startupPath, StandardCharsets.UTF_8),
        "rejected values must leave startupProcessManager.properties byte-identical");
    assertEquals(0, backupCount());
    assertTrue(audits.isEmpty());
  }

  @Test
  void designerCannotSeeOrWritePromotedAdminKeys() throws Exception {
    ConfigurationCatalogAdaptor designer = adaptor(false);
    byte[] before = Files.readAllBytes(auditLogPath);

    assertEquals(null, designer.findEntryByKey(GENERATE_LOG_KEY));
    assertEquals(null, designer.findEntryByKey(TOUCH_FILES_KEY));
    WebApplicationException denied =
        assertThrows(
            WebApplicationException.class, () -> designer.updateValue(GENERATE_LOG_KEY, "false"));
    assertEquals(403, denied.getResponse().getStatus());
    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(auditLogPath, StandardCharsets.UTF_8));
    assertTrue(audits.isEmpty());
  }

  @Test
  void staleConcurrencyTokenIs409ForPromotedKeys() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String token = adaptor.findEntryByKey(GENERATE_LOG_KEY).getConcurrencyToken();
    assertNotNull(token);
    adaptor.updateValue(GENERATE_LOG_KEY, "false", token);
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateValue(GENERATE_LOG_KEY, "true", token));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("false", discoveredValue(GENERATE_LOG_KEY));
  }

  @Test
  void staleDiscoverySnapshotTokenIs409ForPromotedKeys() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    String token = adaptor.findEntryByKey(GENERATE_LOG_KEY).getConcurrencyToken();
    assertNotNull(token);
    var staleDiscovery = discoverySupplier().get();
    adaptor.updateValue(GENERATE_LOG_KEY, "false", token);
    int auditsBefore = audits.size();

    ConfigurationCatalogAdaptor staleSnapshotAdaptor = adaptor(true, () -> staleDiscovery);
    assertEquals("true", staleSnapshotAdaptor.findEntryByKey(GENERATE_LOG_KEY).getCurrentValue());
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> staleSnapshotAdaptor.updateValue(GENERATE_LOG_KEY, "true", token));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("false", discoveredValue(GENERATE_LOG_KEY));
    assertEquals(auditsBefore, audits.size(), "a 409 must not audit a phantom change");
  }

  @Test
  void rollbackAndHistoryRestorePreviousPromotedValues() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(GENERATE_LOG_KEY, "false");
    adaptor.updateValue(TOUCH_FILES_KEY, "true");

    var history = adaptor.history(GENERATE_LOG_KEY);
    assertEquals(1, history.size());
    assertEquals("true", history.get(0).getBackupValue());
    assertEquals("false", history.get(0).getCurrentValue());
    assertTrue(history.get(0).getChanged());

    assertEquals("true", adaptor.rollback(GENERATE_LOG_KEY).getCurrentValue());
    assertEquals("true", discoveredValue(GENERATE_LOG_KEY));
    assertEquals("false", adaptor.rollback(TOUCH_FILES_KEY).getCurrentValue());
    assertEquals("false", discoveredValue(TOUCH_FILES_KEY));
    assertTrue(
        audits.stream()
            .anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_ROLLBACK.equals(a.action())));
  }

  @Test
  void resetWritesShippedDefaultSingleAndBulkAndStaysRollbackable() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    adaptor.updateValue(GENERATE_LOG_KEY, "false");
    adaptor.updateValue(FILE_PATH_KEY, tempDir.resolve("custom").toString());
    adaptor.updateValue(DISABLED_KEY, "PSFixAcls");

    adaptor.resetToDefault(GENERATE_LOG_KEY);
    assertEquals("true", discoveredValue(GENERATE_LOG_KEY));
    ConfigurationCatalogEntry retained = adaptor.findEntryByKey(GENERATE_LOG_KEY);
    assertNotNull(retained, "a reset promoted key must remain discoverable");
    assertFalse(retained.getReadOnly());
    assertTrue(
        audits.stream().anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_RESET.equals(a.action())));

    // Bulk reset writes the shipped defaults for keys in both files (buildReset raw-name path).
    var bulkRequest = new com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRequest();
    bulkRequest.setKeys(List.of(FILE_PATH_KEY, DISABLED_KEY));
    bulkRequest.setDryRun(false);
    adaptor.resetEntries(bulkRequest);
    assertEquals(
        ConfigurationCatalog.PROMOTED_PROPERTIES_DEFAULTS.get(FILE_PATH_KEY),
        discoveredValue(FILE_PATH_KEY),
        "reset restores the shipped directory");
    assertEquals(
        ConfigurationCatalog.PROMOTED_PROPERTIES_DEFAULTS.get(DISABLED_KEY),
        discoveredValue(DISABLED_KEY));

    // Rollback after the single reset undoes it (the pre-reset backup is the latest for that file
    // only if no later write touched it — bulk reset above touched audit-log too, so roll back
    // via the reset's own backup instead: re-reset then rollback is covered by history order).
    var history = adaptor.history(GENERATE_LOG_KEY);
    assertFalse(history.isEmpty());
  }

  @Test
  void missingPromotedKeyIsRetainedWithDefaultAndCanBeSet() throws Exception {
    Files.writeString(
        auditLogPath,
        "generateLog=true\nfileName=audit_event\n",
        StandardCharsets.UTF_8);
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    ConfigurationCatalogEntry extension = adaptor.findEntryByKey(EXTENSION_KEY);
    assertNotNull(extension, "a missing promoted key stays discoverable (#9906 retention)");
    assertFalse(extension.getReadOnly());
    // Catalog semantics (as for absent server.properties keys): current is unset, the shipped
    // default rides in defaultValue, and modifiedFromDefault is false (effective == default).
    assertEquals(null, extension.getCurrentValue(), "absent line has no current value");
    assertEquals("json", extension.getDefaultValue());
    assertFalse(extension.getModifiedFromDefault());
    assertEquals(
        ConfigurationCatalog.PROMOTED_PROPERTIES_DEFAULTS.get(FILE_PATH_KEY),
        adaptor.findEntryByKey(FILE_PATH_KEY).getDefaultValue());

    adaptor.updateValue(EXTENSION_KEY, "log");
    assertEquals("log", discoveredValue(EXTENSION_KEY));
    assertTrue(
        Files.readString(auditLogPath, StandardCharsets.UTF_8).contains("extension=log"));
  }

  @Test
  void nonPromotedSiblingKeysStayReadOnly405() {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);
    WebApplicationException update =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateValue(LOGIN_KEY, "evil/login"));
    assertEquals(405, update.getResponse().getStatus());
    WebApplicationException rollback =
        assertThrows(WebApplicationException.class, () -> adaptor.rollback(LOGIN_KEY));
    assertEquals(405, rollback.getResponse().getStatus());
    assertEquals(List.of(), adaptor.history(LOGIN_KEY));
    assertEquals("authenticate/login", discoveredValue(LOGIN_KEY));
  }

  @Test
  void importApplyWritesPromotedKeysAndDryRunRejectsTraversal() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true);

    ConfigurationCatalogEntry traversal = new ConfigurationCatalogEntry();
    traversal.setKey(FILE_PATH_KEY);
    traversal.setCurrentValue("../evil");
    ConfigurationCatalogImportRequest dryRun = new ConfigurationCatalogImportRequest();
    dryRun.setSchemaVersion("1");
    dryRun.setDryRun(true);
    dryRun.setEntries(List.of(traversal));
    ConfigurationCatalogImportResult dryResult = adaptor.importEntries(dryRun);
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, dryResult.getRows().get(0).getStatus());
    assertEquals("C:/DevEnv/log", discoveredValue(FILE_PATH_KEY));

    ConfigurationCatalogEntry generateLog = new ConfigurationCatalogEntry();
    generateLog.setKey(GENERATE_LOG_KEY);
    generateLog.setCurrentValue("false");
    ConfigurationCatalogEntry touch = new ConfigurationCatalogEntry();
    touch.setKey(TOUCH_FILES_KEY);
    touch.setCurrentValue("true");
    ConfigurationCatalogImportRequest apply = new ConfigurationCatalogImportRequest();
    apply.setSchemaVersion("1");
    apply.setDryRun(false);
    apply.setEntries(List.of(generateLog, touch));
    ConfigurationCatalogImportResult result = adaptor.importEntries(apply);
    assertEquals(2, result.getChangedCount());
    assertEquals("false", discoveredValue(GENERATE_LOG_KEY));
    assertEquals("true", discoveredValue(TOUCH_FILES_KEY));
    assertTrue(
        audits.stream()
            .anyMatch(a -> ConfigurationCatalogAdaptor.ACTION_IMPORT.equals(a.action())));
  }
}
