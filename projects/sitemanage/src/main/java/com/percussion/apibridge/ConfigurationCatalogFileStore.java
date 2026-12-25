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
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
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
 */
final class ConfigurationCatalogFileStore {

  private static final Logger log = LogManager.getLogger(ConfigurationCatalogFileStore.class);

  private static final DateTimeFormatter BACKUP_STAMP =
      DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS").withZone(ZoneOffset.UTC);

  private ConfigurationCatalogFileStore() {}

  /** Copy the current file to a timestamped sibling backup; {@code null} when no file exists. */
  static Path backup(Path target, Clock clock) throws IOException {
    if (target == null || !Files.isRegularFile(target)) {
      return null;
    }
    Path parent = target.toAbsolutePath().getParent();
    String stamp = BACKUP_STAMP.format(Instant.now(clock));
    Path backup = parent.resolve(target.getFileName() + ".bak." + stamp);
    Files.copy(target, backup, StandardCopyOption.REPLACE_EXISTING);
    return backup;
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
    Path parent = target.toAbsolutePath().getParent();
    if (parent == null || !Files.isDirectory(parent)) {
      return null;
    }
    Pattern stamp = Pattern.compile(Pattern.quote(target.getFileName().toString()) + "\\.bak\\..+");
    List<Path> candidates = new ArrayList<>();
    try (DirectoryStream<Path> stream = Files.newDirectoryStream(parent)) {
      for (Path candidate : stream) {
        if (Files.isRegularFile(candidate)
            && stamp.matcher(candidate.getFileName().toString()).matches()) {
          candidates.add(candidate);
        }
      }
    }
    if (candidates.isEmpty()) {
      return null;
    }
    candidates.sort(Comparator.comparing(p -> p.getFileName().toString()));
    return candidates.get(candidates.size() - 1);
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
