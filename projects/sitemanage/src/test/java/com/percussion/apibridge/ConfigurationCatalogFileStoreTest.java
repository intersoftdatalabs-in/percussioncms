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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeFalse;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Managed backup history store (#9121): listing order, strict backup-ID validation (path
 * traversal rejected), timestamp parsing, and bounded retention pruning that never touches the
 * active config file. Runs entirely against {@code @TempDir}.
 */
@Tag("UnitTest")
class ConfigurationCatalogFileStoreTest {

  @TempDir Path tempDir;

  private Path target;

  @BeforeEach
  void setUp() throws Exception {
    target = tempDir.resolve("server.properties");
    Files.writeString(target, "bindPort=9992\n", StandardCharsets.UTF_8);
  }

  private Path writeBackup(String stamp, String content) throws Exception {
    Path backup = tempDir.resolve("server.properties.bak." + stamp);
    Files.writeString(backup, content, StandardCharsets.UTF_8);
    return backup;
  }

  @Test
  void listBackupsReturnsManagedBackupsNewestFirstAndIgnoresOtherFiles() throws Exception {
    writeBackup("20260101000000000", "bindPort=1111\n");
    writeBackup("20260103000000000", "bindPort=3333\n");
    writeBackup("20260102000000000", "bindPort=2222\n");
    // Non-managed neighbours must never appear in the history.
    Files.writeString(tempDir.resolve("other.properties.bak.20260104000000000"), "x=1\n");
    Files.writeString(tempDir.resolve("server.properties.tmp"), "bindPort=1\n");

    List<Path> backups = ConfigurationCatalogFileStore.listBackups(target);

    assertEquals(3, backups.size());
    assertEquals(
        "server.properties.bak.20260103000000000",
        backups.get(0).getFileName().toString());
    assertEquals(
        "server.properties.bak.20260101000000000",
        backups.get(2).getFileName().toString());
    assertEquals(backups.get(0), ConfigurationCatalogFileStore.latestBackup(target));
  }

  @Test
  void listBackupsWithoutDirectoryOrBackupsIsEmpty() throws Exception {
    assertTrue(ConfigurationCatalogFileStore.listBackups(target).isEmpty());
    assertTrue(
        ConfigurationCatalogFileStore
            .listBackups(tempDir.resolve("missing-dir").resolve("server.properties"))
            .isEmpty());
    assertNull(ConfigurationCatalogFileStore.latestBackup(target));
  }

  @Test
  void readBackupResolvesWellFormedIdInsideManagedDirectory() throws Exception {
    Path expected = writeBackup("20260101000000000", "bindPort=1111\n");

    Path resolved =
        ConfigurationCatalogFileStore.readBackup(
            target, "server.properties.bak.20260101000000000");

    assertEquals(expected, resolved);
    assertEquals(
        "bindPort=1111\n", Files.readString(resolved, StandardCharsets.UTF_8));
  }

  @Test
  void readBackupRejectsTraversalAndMalformedIds() throws Exception {
    writeBackup("20260101000000000", "bindPort=1111\n");
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9121, same
    // false-positive class as the CMS logical-path precedents in AGENTS.md) — these literals
    // are adversarial backup IDs under test, rejected before any filesystem resolution;
    // they are never used to build a path.
    List<String> invalidIds =
        List.of(
            "../server.properties.bak.20260101000000000",
            "..\\server.properties.bak.20260101000000000",
            File.separator + "tmp" + File.separator + "server.properties.bak.20260101000000000",
            "sub/server.properties.bak.20260101000000000",
            "server.properties.bak.",
            "server.properties.bak..20260101000000000",
            "other.properties.bak.20260101000000000",
            "server.properties",
            " server.properties.bak.20260101000000000",
            "");
    for (String invalidId : invalidIds) {
      assertThrows(
          IllegalArgumentException.class,
          () -> ConfigurationCatalogFileStore.readBackup(target, invalidId),
          "expected rejection for backupId: " + invalidId);
    }
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogFileStore.readBackup(target, null));
  }

  @Test
  void readBackupWellFormedButAbsentIsNoSuchFile() {
    assertThrows(
        NoSuchFileException.class,
        () ->
            ConfigurationCatalogFileStore.readBackup(
                target, "server.properties.bak.20260101000000000"));
  }

  @Test
  void backupTimestampParsesStampAsUtcInstant() throws Exception {
    Path backup = writeBackup("20260102030405006", "bindPort=1\n");

    Instant timestamp = ConfigurationCatalogFileStore.backupTimestamp(backup);

    assertEquals(Instant.parse("2026-01-02T03:04:05.006Z"), timestamp);
    assertEquals(
        Instant.parse("2026-01-02T03:04:05.006Z").toString(), timestamp.toString());
  }

  @Test
  void pruneBackupsBoundsRetentionAndNeverDeletesActiveFile() throws Exception {
    // Seed more backups than the retention bound, each with an increasing stamp.
    int seeded = ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE + 5;
    for (int i = 0; i < seeded; i++) {
      writeBackup(String.format("2026010100000%04d", i), "bindPort=" + i + "\n");
    }
    assertEquals(seeded, ConfigurationCatalogFileStore.listBackups(target).size());

    ConfigurationCatalogFileStore.pruneBackups(target);

    List<Path> remaining = ConfigurationCatalogFileStore.listBackups(target);
    assertEquals(ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE, remaining.size());
    // Newest survive, oldest are pruned.
    assertEquals(
        String.format("server.properties.bak.2026010100000%04d", seeded - 1),
        remaining.get(0).getFileName().toString());
    assertEquals(
        String.format(
            "server.properties.bak.2026010100000%04d",
            seeded - ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE),
        remaining.get(remaining.size() - 1).getFileName().toString());
    // The active config file is untouched by pruning.
    assertTrue(Files.isRegularFile(target));
    assertEquals("bindPort=9992\n", Files.readString(target, StandardCharsets.UTF_8));
  }

  @Test
  void backupPrunesAutomaticallyAfterCopy() throws Exception {
    int seeded = ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE + 2;
    for (int i = 0; i < seeded; i++) {
      writeBackup(String.format("2026010100000%04d", i), "bindPort=" + i + "\n");
    }
    Clock fixed = Clock.fixed(Instant.parse("2026-01-03T00:00:00Z"), ZoneOffset.UTC);

    Path created = ConfigurationCatalogFileStore.backup(target, fixed);

    assertEquals("server.properties.bak.20260103000000000", created.getFileName().toString());
    assertEquals(Files.readString(target, StandardCharsets.UTF_8), Files.readString(created));
    List<Path> remaining = ConfigurationCatalogFileStore.listBackups(target);
    assertEquals(ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE, remaining.size());
    assertEquals(created, remaining.get(0));
    assertFalse(remaining.stream().anyMatch(p -> p.equals(target)));
  }

  @Test
  void backupPreservesJustCreatedBackupWhenClockCorrectedBackwards() throws Exception {
    // Seed more future-stamped backups than the retention bound: the new backup's
    // stamp (clock fixed earlier, as after a backwards clock correction) sorts
    // oldest, so a plain newest-first prune would delete it immediately and
    // return a nonexistent path (#9121).
    int seeded = ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE + 5;
    for (int i = 0; i < seeded; i++) {
      writeBackup(String.format("2027010100000%04d", i), "bindPort=" + i + "\n");
    }
    Clock fixed = Clock.fixed(Instant.parse("2026-01-01T00:00:00Z"), ZoneOffset.UTC);

    Path created = ConfigurationCatalogFileStore.backup(target, fixed);

    assertEquals("server.properties.bak.20260101000000000", created.getFileName().toString());
    assertTrue(Files.isRegularFile(created));
    assertEquals("bindPort=9992\n", Files.readString(created, StandardCharsets.UTF_8));
    List<Path> remaining = ConfigurationCatalogFileStore.listBackups(target);
    assertTrue(remaining.contains(created));
    // Retention stays bounded at MAX total, including the preserved backup.
    assertEquals(ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE, remaining.size());
    assertTrue(Files.isRegularFile(target));
  }

  @Test
  void backupSucceedsWhenRetentionEnumerationFails() throws Exception {
    // A write+execute-only directory lets backup() copy the recovery snapshot but makes the
    // retention DirectoryStream listing fail (AccessDeniedException). Pruning must log and
    // skip, never abort the write that triggered it (#9121, Erlang/Codex [P2]). POSIX-only
    // scenario: on Windows (no posix view) and as root (permissions bypassed) the failure
    // cannot be staged, so the test is assumption-aborted there instead of faking it.
    assumeTrue(
        Files.getFileStore(tempDir).supportsFileAttributeView("posix"),
        "POSIX permissions unavailable on this platform");
    assumeFalse("root".equals(System.getProperty("user.name")), "root bypasses permissions");
    Path configDir = tempDir.resolve("cfg");
    Files.createDirectories(configDir);
    Path localTarget = configDir.resolve("server.properties");
    Files.writeString(localTarget, "bindPort=9992\n", StandardCharsets.UTF_8);
    Set<PosixFilePermission> writeExecuteOnly =
        EnumSet.of(PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE);
    Set<PosixFilePermission> ownerRwx =
        EnumSet.of(
            PosixFilePermission.OWNER_READ,
            PosixFilePermission.OWNER_WRITE,
            PosixFilePermission.OWNER_EXECUTE);
    Clock fixed = Clock.fixed(Instant.parse("2026-01-03T00:00:00Z"), ZoneOffset.UTC);
    try {
      Files.setPosixFilePermissions(configDir, writeExecuteOnly);
      Path created = ConfigurationCatalogFileStore.backup(localTarget, fixed);
      assertEquals("server.properties.bak.20260103000000000", created.getFileName().toString());
      assertTrue(Files.isRegularFile(created));
      assertEquals("bindPort=9992\n", Files.readString(created, StandardCharsets.UTF_8));
    } finally {
      Files.setPosixFilePermissions(configDir, ownerRwx);
    }
  }
}
