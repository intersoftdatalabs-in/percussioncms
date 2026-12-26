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

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Atomic file persistence for configuration catalog writes (#9062): every write first backs up the
 * prior file bytes ({@code <name>.bak.<timestamp>}), then replaces the target via a same-directory
 * temp file + atomic move, restoring the backup if the replace fails. Portable {@link Path} joins
 * only; the backup file name (never an absolute path) is what audit records carry.
 *
 * <p>Backup history (#9121): {@link #listBackups(Path)} enumerates the managed timestamped backups
 * of one source file (newest first), {@link #readBackup(Path, String)} resolves a caller-supplied
 * backup ID strictly inside the managed backup directory, and every {@link #backup(Path, Clock)}
 * prunes to {@link #MAX_BACKUPS_PER_SOURCE} backups per source file so accumulation is bounded.
 * Pruning only ever deletes files matching the managed {@code <name>.bak.*} pattern — the active
 * config file itself never matches that pattern and is never deleted.
 */
final class ConfigurationCatalogFileStore {

  private static final Logger log = LogManager.getLogger(ConfigurationCatalogFileStore.class);

  /** Maximum managed backups retained per source file (#9121); oldest are pruned on each backup. */
  static final int MAX_BACKUPS_PER_SOURCE = 20;

  private static final String BACKUP_INFIX = ".bak.";

  private static final DateTimeFormatter BACKUP_STAMP =
      DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS").withZone(ZoneOffset.UTC);

  private static final DateTimeFormatter BACKUP_STAMP_LOCAL =
      DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS");

  private ConfigurationCatalogFileStore() {}

  /**
   * Copy the current file to a timestamped sibling backup; {@code null} when no file exists.
   * After the copy, retention pruning (#9121) deletes the oldest managed backups beyond {@link
   * #MAX_BACKUPS_PER_SOURCE} so backup accumulation stays bounded per source file.
   */
  static Path backup(Path target, Clock clock) throws IOException {
    if (target == null || !Files.isRegularFile(target)) {
      return null;
    }
    Path parent = target.toAbsolutePath().getParent();
    String stamp = BACKUP_STAMP.format(Instant.now(clock));
    Path backup = parent.resolve(target.getFileName() + BACKUP_INFIX + stamp);
    Files.copy(target, backup, StandardCopyOption.REPLACE_EXISTING);
    // Exclude the just-created backup from pruning (#9121): if 20+ existing
    // backups sort after its stamp (server clock was ahead, then corrected
    // back), a plain newest-first prune would delete this recovery backup —
    // the caller's restore-on-failure snapshot — and return a nonexistent path.
    pruneBackups(target, backup);
    return backup;
  }

  /** All managed backups of {@code target} ({@code <name>.bak.*} siblings), newest first. */
  static List<Path> listBackups(Path target) throws IOException {
    if (target == null || target.getFileName() == null) {
      return List.of();
    }
    Path parent = target.toAbsolutePath().getParent();
    if (parent == null || !Files.isDirectory(parent)) {
      return List.of();
    }
    Pattern stamp =
        Pattern.compile(Pattern.quote(target.getFileName().toString()) + "\\.bak\\..+");
    List<Path> candidates = new ArrayList<>();
    try (DirectoryStream<Path> stream = Files.newDirectoryStream(parent)) {
      for (Path candidate : stream) {
        if (Files.isRegularFile(candidate)
            && stamp.matcher(candidate.getFileName().toString()).matches()) {
          candidates.add(candidate);
        }
      }
    }
    // Backup stamps are fixed-width UTC timestamps, so file-name order is chronological;
    // reverse it to surface the newest backup first (#9121 history order).
    candidates.sort(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed());
    return candidates;
  }

  /** Backup ID for a managed backup file: its plain file name, never a path (#9121). */
  static String backupId(Path backupPath) {
    return backupPath == null || backupPath.getFileName() == null
        ? null
        : backupPath.getFileName().toString();
  }

  /**
   * Creation instant of a managed backup, parsed from its {@code .bak.<stamp>} suffix (UTC).
   * Legacy/non-stamp suffixes fall back to the file modification time; {@code null} when neither
   * is available.
   */
  static Instant backupTimestamp(Path backupPath) {
    if (backupPath == null || backupPath.getFileName() == null) {
      return null;
    }
    String name = backupPath.getFileName().toString();
    int infix = name.indexOf(BACKUP_INFIX);
    if (infix >= 0) {
      String stamp = name.substring(infix + BACKUP_INFIX.length());
      try {
        return LocalDateTime.parse(stamp, BACKUP_STAMP_LOCAL).toInstant(ZoneOffset.UTC);
      } catch (DateTimeParseException ignored) {
        // Non-stamp suffix (legacy/manual copy): fall through to the modification time.
      }
    }
    try {
      return Files.getLastModifiedTime(backupPath).toInstant();
    } catch (IOException e) {
      return null;
    }
  }

  /**
   * Resolve one backup by ID strictly inside {@code target}'s directory (#9121). The ID must be a
   * plain managed file name ({@code <name>.bak.<stamp>}) — separators, parent references, absolute
   * paths, and unrelated file names are rejected with {@link IllegalArgumentException}; a
   * well-formed ID with no matching file raises {@link NoSuchFileException}.
   */
  static Path readBackup(Path target, String backupId) throws IOException {
    if (target == null || target.getFileName() == null) {
      throw new IllegalArgumentException("Invalid backupId '" + backupId + "'");
    }
    String id = backupId == null ? "" : backupId;
    String prefix = target.getFileName().toString() + BACKUP_INFIX;
    Path fileName = Path.of(id).getFileName();
    String stamp = id.length() > prefix.length() && id.startsWith(prefix)
        ? id.substring(prefix.length())
        : null;
    boolean valid =
        !id.isBlank()
            && !id.contains("/")
            && !id.contains("\\")
            && !id.contains("\0")
            && fileName != null
            && id.equals(fileName.toString())
            && stamp != null
            && stamp.matches("[A-Za-z0-9][A-Za-z0-9._-]*")
            && !stamp.contains("..")
            && !stamp.endsWith(".");
    if (!valid) {
      throw new IllegalArgumentException("Invalid backupId '" + backupId + "'");
    }
    Path parent = target.toAbsolutePath().getParent();
    if (parent == null) {
      throw new IllegalArgumentException("Invalid backupId '" + backupId + "'");
    }
    Path resolved = parent.resolve(id).normalize();
    if (resolved.getParent() == null || !resolved.getParent().equals(parent.normalize())) {
      throw new IllegalArgumentException("Invalid backupId '" + backupId + "'");
    }
    if (!Files.isRegularFile(resolved)) {
      throw new NoSuchFileException(id);
    }
    return resolved;
  }

  /**
   * Delete managed backups beyond {@link #MAX_BACKUPS_PER_SOURCE} per source file, oldest first
   * (#9121). Only {@code <name>.bak.*} siblings are ever considered, so the active config file
   * cannot be deleted. Enumeration and individual deletion failures are logged and skipped — a
   * prune failure must never fail the write that triggered it.
   */
  static void pruneBackups(Path target) throws IOException {
    pruneBackups(target, null);
  }

  /**
   * {@link #pruneBackups(Path)} variant that always retains {@code preserve} (when non-null) in
   * addition to the newest backups by name order, keeping retention bounded at {@link
   * #MAX_BACKUPS_PER_SOURCE} total. {@link #backup(Path, Clock)} passes its just-created backup so
   * pruning can never delete the recovery snapshot it is about to return, even when the new
   * backup's stamp sorts oldest because the server clock was corrected backwards (#9121).
   */
  private static void pruneBackups(Path target, Path preserve) {
    List<Path> backups;
    try {
      backups = listBackups(target);
    } catch (IOException | RuntimeException e) {
      // Retention enumeration is housekeeping, not part of the write contract (#9121):
      // when the backup directory cannot be listed (e.g. write-only permissions, or a
      // DirectoryIteratorException while streaming it), log and skip pruning instead of
      // propagating through backup() and aborting the save/import/rollback whose backup
      // was already copied. The just-created backup stays valid for restore-on-failure.
      log.warn(
          "Failed to enumerate configuration backups for retention pruning {}: {}",
          target == null || target.getFileName() == null ? target : target.getFileName(),
          e.getMessage());
      return;
    }
    if (backups.size() <= MAX_BACKUPS_PER_SOURCE) {
      return;
    }
    Path preserved = preserve == null ? null : preserve.toAbsolutePath().normalize();
    // Retention slots left for other backups once the preserved backup is counted.
    int otherLimit = preserved == null ? MAX_BACKUPS_PER_SOURCE : MAX_BACKUPS_PER_SOURCE - 1;
    int othersKept = 0;
    for (Path candidate : backups) {
      if (preserved != null && candidate.toAbsolutePath().normalize().equals(preserved)) {
        continue;
      }
      if (othersKept < otherLimit) {
        othersKept++;
        continue;
      }
      Path stale = candidate;
      try {
        if (Files.deleteIfExists(stale)) {
          log.debug("Pruned stale configuration backup {}", stale.getFileName());
        }
      } catch (IOException e) {
        log.warn(
            "Failed to prune stale configuration backup {}: {}",
            stale.getFileName(),
            e.getMessage());
      }
    }
  }

  /**
   * Replace {@code target} with {@code content} atomically (same-directory temp + move). On any
   * failure the pre-write {@code backup} (when given) is restored best-effort before rethrowing.
   */
  static void atomicWrite(Path target, byte[] content, Path backup) throws IOException {
    Path parent = target.toAbsolutePath().getParent();
    Files.createDirectories(parent);
    Path temp = null;
    try {
      temp = Files.createTempFile(parent, target.getFileName().toString(), ".tmp");
      Files.write(temp, content);
      moveReplacing(temp, target);
      temp = null;
    } catch (IOException | RuntimeException e) {
      if (backup != null) {
        try {
          byte[] prior = Files.readAllBytes(backup);
          Path restoreTemp = Files.createTempFile(parent, target.getFileName().toString(), ".tmp");
          try {
            Files.write(restoreTemp, prior);
            moveReplacing(restoreTemp, target);
          } finally {
            Files.deleteIfExists(restoreTemp);
          }
          log.warn(
              "Configuration write to {} failed; restored backup {}",
              target.getFileName(),
              backup.getFileName());
        } catch (IOException restoreFailure) {
          log.error(
              "Configuration write to {} failed and backup restore failed: {}",
              target.getFileName(),
              restoreFailure.getMessage());
          e.addSuppressed(restoreFailure);
        }
      }
      throw e;
    } finally {
      if (temp != null) {
        try {
          Files.deleteIfExists(temp);
        } catch (IOException ignored) {
          // Best-effort temp cleanup; the failure path above already reported the real error.
        }
      }
    }
  }

  /** Most recent {@code <name>.bak.*} sibling by backup-stamp name, or {@code null} if none. */
  static Path latestBackup(Path target) throws IOException {
    List<Path> backups = listBackups(target);
    return backups.isEmpty() ? null : backups.get(0);
  }

  static byte[] readAll(Path path) throws IOException {
    return Files.readAllBytes(path);
  }

  /** Serialize {@link com.percussion.util.PSProperties} (comment-preserving) to bytes. */
  static byte[] toBytes(com.percussion.util.PSProperties properties) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    try (OutputStream stream = out) {
      properties.store(stream, null);
    }
    return out.toByteArray();
  }

  private static void moveReplacing(Path temp, Path target) throws IOException {
    try {
      Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    } catch (AtomicMoveNotSupportedException e) {
      Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
    }
  }
}
