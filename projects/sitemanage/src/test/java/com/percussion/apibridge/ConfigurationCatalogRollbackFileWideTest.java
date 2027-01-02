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
import com.percussion.rest.configcatalog.ConfigurationCatalogRollbackDiff;
import com.percussion.rest.configcatalog.ConfigurationCatalogRollbackDiffRow;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * File-wide rollback correctness, masked diff preview, and per-file write serialization (#9702):
 * rollback restores the entire source file, so live refresh, pending-restart flagging, and
 * {@code ROLLBACK} audit records must cover every catalog key in that file whose value actually
 * changes — not only the requested key — and the diff preview must show those affected keys
 * (secrets masked) before any write. Runs entirely against {@code @TempDir} backing files.
 */
@Tag("UnitTest")
class ConfigurationCatalogRollbackFileWideTest {

  private static final String OLD_SECRET = "filewide-old-mail-secret-value";
  private static final String NEW_SECRET = "filewide-new-mail-secret-value";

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
    propsMap.put("requireHTTPS", "false");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
    xmlMap.put("userSessionTimeout", "1800");
    audits = new ArrayList<>();
  }

  private BiConsumer<String, String> liveUpdater() {
    return (key, value) -> {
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
    };
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        adminChecker,
        propsMap::get,
        () -> xmlMap,
        () -> propsPath,
        () -> xmlPath,
        liveUpdater(),
        audits::add,
        () -> "adminUser",
        Clock.systemUTC());
  }

  private String persistedProp(String key) throws Exception {
    return new PSProperties(propsPath.toString()).getProperty(key);
  }

  private long backupCount() throws Exception {
    try (Stream<Path> stream = Files.list(tempDir)) {
      return stream.filter(p -> p.getFileName().toString().contains(".bak.")).count();
    }
  }

  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> rollbackAudits() {
    return audits.stream().filter(a -> "ROLLBACK".equals(a.action())).toList();
  }

  /**
   * Update four keys after the first backup, then roll back to that first snapshot: every changed
   * key (requested, restart-required sibling, live-reload sibling, and secret sibling) must be
   * live-refreshed, pending-flagged when restart-required, and audit-logged masked.
   */
  @Test
  void fileWideRollbackRefreshesFlagsAndAuditsEveryChangedKey() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    String snapshotId = adaptor.history("bindPort").get(0).getBackupId();
    assertNotNull(snapshotId);
    adaptor.updateValue("requireHTTPS", "true");
    adaptor.updateValue("responseCloseDelay", "20");
    adaptor.updateValue("auth.mail.password", NEW_SECRET);
    int auditsBeforeRollback = audits.size();

    ConfigurationCatalogEntry rolled = adaptor.rollback("bindPort", snapshotId);

    assertEquals("9992", rolled.getCurrentValue());
    assertTrue(rolled.getPendingRestart(), "bindPort is restart-required");
    // Persisted file and live values revert for every changed key, not only bindPort.
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals("false", persistedProp("requireHTTPS"));
    assertEquals("10", persistedProp("responseCloseDelay"));
    assertEquals(OLD_SECRET, persistedProp("auth.mail.password"));
    assertEquals("9992", propsMap.get("bindPort"));
    assertEquals("false", propsMap.get("requireHTTPS"));
    assertEquals("10", propsMap.get("responseCloseDelay"));
    assertEquals(OLD_SECRET, propsMap.get("auth.mail.password"));
    // Restart-required siblings are pending-restart; the live-reload sibling is not.
    assertTrue(adaptor.findEntryByKey("requireHTTPS").getPendingRestart());
    assertFalse(adaptor.findEntryByKey("responseCloseDelay").getPendingRestart());

    List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> rollbacks = rollbackAudits();
    Set<String> rolledKeys = new LinkedHashSet<>();
    rollbacks.forEach(a -> rolledKeys.add(a.key()));
    assertEquals(
        Set.of("bindPort", "requireHTTPS", "responseCloseDelay", "auth.mail.password"),
        rolledKeys,
        "one ROLLBACK audit per actually-changed key in the file");
    assertEquals(auditsBeforeRollback + 4, audits.size());
    var secretAudit =
        rollbacks.stream()
            .filter(a -> "auth.mail.password".equals(a.key()))
            .findFirst()
            .orElseThrow(() -> new AssertionError("missing secret rollback audit"));
    assertEquals("********", secretAudit.oldValueMasked());
    assertEquals("********", secretAudit.newValueMasked());
    assertTrue(
        rollbacks.stream()
            .noneMatch(
                a ->
                    a.oldValueMasked().contains(NEW_SECRET)
                        || a.newValueMasked().contains(NEW_SECRET)
                        || a.oldValueMasked().contains(OLD_SECRET)
                        || a.newValueMasked().contains(OLD_SECRET)),
        "rollback audits must never carry a raw secret");
  }

  /** The preview lists exactly the keys a restore would revert, masked, and writes nothing. */
  @Test
  void rollbackDiffPreviewsMaskedAffectedKeysAndWritesNothing() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    String snapshotId = adaptor.history("bindPort").get(0).getBackupId();
    adaptor.updateValue("requireHTTPS", "true");
    adaptor.updateValue("auth.mail.password", NEW_SECRET);
    int auditsBeforeDiff = audits.size();

    ConfigurationCatalogRollbackDiff diff = adaptor.rollbackDiff("bindPort", snapshotId);

    assertNotNull(diff);
    assertEquals("bindPort", diff.getKey());
    assertEquals("server.properties", diff.getSourceFile());
    assertEquals(snapshotId, diff.getBackupId());
    assertEquals(3, diff.getChangedCount());
    assertEquals(2, diff.getSiblingChangedCount());
    Map<String, ConfigurationCatalogRollbackDiffRow> byKey = new HashMap<>();
    diff.getRows().forEach(r -> byKey.put(r.getKey(), r));
    assertEquals(Set.of("bindPort", "requireHTTPS", "auth.mail.password"), byKey.keySet());
    assertEquals("8080", byKey.get("bindPort").getCurrentValue());
    assertEquals("9992", byKey.get("bindPort").getBackupValue());
    assertTrue(byKey.get("bindPort").getRestartRequired());
    assertEquals("true", byKey.get("requireHTTPS").getCurrentValue());
    assertEquals("false", byKey.get("requireHTTPS").getBackupValue());
    var secretRow = byKey.get("auth.mail.password");
    assertTrue(secretRow.getSecret());
    assertEquals("********", secretRow.getCurrentValue());
    assertEquals("********", secretRow.getBackupValue());
    assertTrue(
        diff.getRows().stream()
            .noneMatch(
                r ->
                    (r.getCurrentValue() != null && r.getCurrentValue().contains(NEW_SECRET))
                        || (r.getBackupValue() != null
                            && r.getBackupValue().contains(OLD_SECRET))),
        "diff rows must never carry a raw secret");
    // Preview is read-only: file, live values, and audit trail are untouched.
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals(NEW_SECRET, propsMap.get("auth.mail.password"));
    assertEquals(auditsBeforeDiff, audits.size());
  }

  /** Latest-backup preview, no-change preview, and the 400/403/404/405/unknown-key gates. */
  @Test
  void rollbackDiffGatesAndNoChangePreview() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // No backup yet: latest preview is 404, unknown key is null, traversal is 400.
    WebApplicationException noBackup =
        assertThrows(WebApplicationException.class, () -> adaptor.rollbackDiff("bindPort", null));
    assertEquals(404, noBackup.getResponse().getStatus());
    assertNull(adaptor.rollbackDiff("no.such.key", null));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.rollbackDiff("bindPort", "../server.properties.bak.20200101000000000"));

    adaptor.updateValue("bindPort", "8080");
    ConfigurationCatalogRollbackDiff latest = adaptor.rollbackDiff("bindPort", null);
    assertEquals(1, latest.getChangedCount());
    assertEquals(0, latest.getSiblingChangedCount());
    assertEquals("bindPort", latest.getRows().get(0).getKey());

    // A snapshot identical to the live file previews zero affected keys (not an error).
    Files.writeString(
        tempDir.resolve("server.properties.bak.20250101000000000"),
        Files.readString(propsPath),
        StandardCharsets.UTF_8);
    ConfigurationCatalogRollbackDiff noChange =
        adaptor.rollbackDiff("bindPort", "server.properties.bak.20250101000000000");
    assertEquals(0, noChange.getChangedCount());
    assertTrue(noChange.getRows().isEmpty());

    // Unknown well-formed backup ID is 404; non-Admin is fail-closed 403 before any lookup.
    WebApplicationException unknownBackup =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.rollbackDiff("bindPort", "server.properties.bak.19990101000000000"));
    assertEquals(404, unknownBackup.getResponse().getStatus());
    WebApplicationException denied =
        assertThrows(
            WebApplicationException.class, () -> adaptor(() -> false).rollbackDiff("bindPort", null));
    assertEquals(403, denied.getResponse().getStatus());
    WebApplicationException deniedUnknown =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor(() -> false).rollbackDiff("no.such.key", null));
    assertEquals(403, deniedUnknown.getResponse().getStatus());
  }

  /** Read-only discovered keys reject the preview with 405, exactly like rollback itself. */
  @Test
  void rollbackDiffRejectsReadOnlyKeysWith405() {
    ConfigurationCatalog.Definition readOnly =
        new ConfigurationCatalog.Definition(
            "log4j2.logger.example.level",
            "Logger level: example",
            "Discovered logger level.",
            "Logging",
            "log4j2.xml",
            "string",
            "info",
            false,
            true,
            ConfigurationCatalog.VISIBILITY_DEVELOPER,
            true);
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            liveUpdater(),
            audits::add,
            () -> "adminUser",
            Clock.systemUTC(),
            () ->
                new ReadOnlyConfigDomains.Discovery(
                    List.of(readOnly), Map.of(readOnly.key(), "debug")));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.rollbackDiff(readOnly.key(), null));
    assertEquals(405, ex.getResponse().getStatus());
    assertTrue(audits.isEmpty());
  }

  /** Concurrent writes to the same source file never overlap inside the read-modify-write. */
  @Test
  void concurrentWritesToSameFileAreSerialized() throws Exception {
    AtomicInteger activeUpdaters = new AtomicInteger();
    AtomicInteger maxActiveUpdaters = new AtomicInteger();
    BiConsumer<String, String> trackingUpdater =
        (key, value) -> {
          int nowActive = activeUpdaters.incrementAndGet();
          maxActiveUpdaters.accumulateAndGet(nowActive, Math::max);
          try {
            Thread.sleep(25);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
          } finally {
            activeUpdaters.decrementAndGet();
          }
          propsMap.put(key, value);
        };
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            trackingUpdater,
            audits::add,
            () -> "adminUser",
            Clock.systemUTC());

    int writers = 8;
    ExecutorService pool = Executors.newFixedThreadPool(writers);
    try {
      CountDownLatch start = new CountDownLatch(1);
      List<Future<?>> futures = new ArrayList<>();
      for (int i = 0; i < writers; i++) {
        String value = String.valueOf(8000 + i);
        futures.add(
            pool.submit(
                () -> {
                  start.await();
                  adaptor.updateValue("bindPort", value);
                  return null;
                }));
      }
      start.countDown();
      for (Future<?> future : futures) {
        future.get(60, TimeUnit.SECONDS);
      }
    } finally {
      pool.shutdownNow();
    }

    assertEquals(
        1, maxActiveUpdaters.get(), "same-file writes must be serialized end-to-end (lock held)");
    assertEquals(writers, audits.size());
    String persisted = persistedProp("bindPort");
    assertTrue(
        audits.stream().anyMatch(a -> persisted.equals(a.newValueMasked())),
        "final persisted value must be one complete write, never an interleave");
    assertEquals(persisted, propsMap.get("bindPort"));
  }

  /** The lock is per-file, not global: a blocked config.xml write must not stall server.properties. */
  @Test
  void writesToDifferentFilesAreNotSerializedAgainstEachOther() throws Exception {
    CountDownLatch xmlUpdaterEntered = new CountDownLatch(1);
    CountDownLatch releaseXmlUpdater = new CountDownLatch(1);
    BiConsumer<String, String> blockingUpdater =
        (key, value) -> {
          if ("requestRoot".equals(key)) {
            xmlUpdaterEntered.countDown();
            try {
              if (!releaseXmlUpdater.await(30, TimeUnit.SECONDS)) {
                throw new IllegalStateException("timed out waiting to release the xml updater");
              }
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
              throw new IllegalStateException(e);
            }
            xmlMap.put(key, value);
          } else {
            propsMap.put(key, value);
          }
        };
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            blockingUpdater,
            audits::add,
            () -> "adminUser",
            Clock.systemUTC());

    ExecutorService pool = Executors.newSingleThreadExecutor();
    try {
      Future<?> xmlWrite =
          pool.submit(
              () -> {
                adaptor.updateValue("requestRoot", "Rhythmyx2");
                return null;
              });
      assertTrue(
          xmlUpdaterEntered.await(30, TimeUnit.SECONDS), "config.xml write should be in flight");
      // While config.xml is held mid-write, a server.properties write on this thread completes.
      assertEquals("8080", adaptor.updateValue("bindPort", "8080").getCurrentValue());
      releaseXmlUpdater.countDown();
      xmlWrite.get(30, TimeUnit.SECONDS);
    } finally {
      releaseXmlUpdater.countDown();
      pool.shutdownNow();
    }
    assertEquals("Rhythmyx2", xmlMap.get("requestRoot"));
    assertEquals("8080", persistedProp("bindPort"));
  }

  // --- Optimistic concurrency on rollback (#9905) ---

  @Test
  void staleRollbackExpectationIs409WithoutBackupWriteOrAudit() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    String snapshotId = adaptor.history("bindPort").get(0).getBackupId();
    assertNotNull(snapshotId);
    String token = adaptor.findEntryByKey("bindPort").getConcurrencyToken();
    assertNotNull(token);
    byte[] before = Files.readAllBytes(propsPath);
    long backupsBefore = backupCount();
    int auditsBefore = audits.size();

    WebApplicationException stale =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.rollback("bindPort", snapshotId, "v1.stale-token"));

    assertEquals(409, stale.getResponse().getStatus());
    assertTrue(stale.getMessage().contains("bindPort"), stale.getMessage());
    assertTrue(stale.getMessage().contains("8080"), stale.getMessage());
    assertTrue(java.util.Arrays.equals(before, Files.readAllBytes(propsPath)));
    assertEquals(backupsBefore, backupCount(), "stale rollback must not take a backup");
    assertEquals(auditsBefore, audits.size(), "stale rollback must not audit");
    assertEquals("8080", propsMap.get("bindPort"));

    // Fresh token succeeds and file-wide reverts to the snapshot value.
    ConfigurationCatalogEntry rolled = adaptor.rollback("bindPort", snapshotId, token);
    assertEquals("9992", rolled.getCurrentValue());
    assertEquals("9992", persistedProp("bindPort"));
    assertTrue(audits.size() > auditsBefore);

    // Omitted expectation keeps the legacy unconditional rollback.
    ConfigurationCatalogEntry legacy = adaptor.rollback("bindPort", snapshotId);
    assertEquals("9992", legacy.getCurrentValue());
  }
}
