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
package com.percussion.process;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Tests the trusted-base overloads of {@link PSLocalCommandHandler} used by {@link
 * PSProcessDaemon} (#9371): absolute paths are accepted only when their canonical form stays
 * under the explicitly trusted base (the daemon's virtual root). The no-base overloads keep
 * rejecting absolute paths; that contract is covered by {@link
 * PSLocalCommandHandlerSecurityTest}.
 */
@DisplayName("PSLocalCommandHandler trusted-base validation (daemon file commands, #9371)")
class PSLocalCommandHandlerTrustedBaseTest {

  @TempDir Path trustedBase;

  private File underBase(String... child) {
    Path path = trustedBase;
    for (String segment : child) {
      path = path.resolve(segment);
    }
    return path.toFile();
  }

  @Test
  @DisplayName("doMakeDirectories accepts absolute path under the trusted base")
  void makeDirectoriesUnderBase() throws Exception {
    File dirs = underBase("a", "b", "c");
    PSLocalCommandHandler.doMakeDirectories(dirs, trustedBase.toFile());
    assertTrue(Files.isDirectory(dirs.toPath()));
  }

  @Test
  @DisplayName("doMakeDirectories rejects absolute path outside the trusted base")
  void makeDirectoriesOutsideBaseRejected(@TempDir Path outside) {
    File dirs = outside.resolve("evil").toFile();
    assertThrows(
        PSProcessException.class,
        () -> PSLocalCommandHandler.doMakeDirectories(dirs, trustedBase.toFile()));
    assertFalse(Files.exists(dirs.toPath()));
  }

  @Test
  @DisplayName("doMakeDirectories rejects .. escape from the trusted base")
  void makeDirectoriesDotDotEscapeRejected() {
    // sub/../.. climbs one level above the trusted base once canonicalized.
    File escaping =
        trustedBase.resolve("sub").resolve("..").resolve("..").resolve("escape").toFile();
    assertThrows(
        PSProcessException.class,
        () -> PSLocalCommandHandler.doMakeDirectories(escaping, trustedBase.toFile()));
  }

  @Test
  @DisplayName("doSaveTextFile/doGetTextFile round-trip under the trusted base")
  void saveAndGetUnderBase() throws Exception {
    File file = underBase("note.txt");
    PSLocalCommandHandler.doSaveTextFile(file, "trusted content", trustedBase.toFile());
    assertEquals("trusted content", PSLocalCommandHandler.doGetTextFile(file, trustedBase.toFile()));
  }

  @Test
  @DisplayName("doGetTextFile rejects absolute path outside the trusted base")
  void getOutsideBaseRejected(@TempDir Path outside) throws Exception {
    File secret = outside.resolve("secret.txt").toFile();
    Files.writeString(secret.toPath(), "secret");
    assertThrows(
        SecurityException.class,
        () -> PSLocalCommandHandler.doGetTextFile(secret, trustedBase.toFile()));
  }

  @Test
  @DisplayName("doSaveTextFile rejects absolute path outside the trusted base")
  void saveOutsideBaseRejected(@TempDir Path outside) {
    File file = outside.resolve("evil.txt").toFile();
    assertThrows(
        SecurityException.class,
        () -> PSLocalCommandHandler.doSaveTextFile(file, "evil", trustedBase.toFile()));
    assertFalse(Files.exists(file.toPath()));
  }

  @Test
  @DisplayName("doGetTextFile rejects symlink escape from the trusted base")
  void getSymlinkEscapeRejected(@TempDir Path outside) throws Exception {
    File secret = outside.resolve("secret.txt").toFile();
    Files.writeString(secret.toPath(), "secret");
    Path link = trustedBase.resolve("link.txt");
    try {
      Files.createSymbolicLink(link, secret.toPath());
    } catch (Exception e) {
      // Symlink creation needs privileges on some platforms (e.g. Windows); skip gracefully.
      Assumptions.abort("Cannot create symbolic link on this platform: " + e.getMessage());
    }
    assertThrows(
        SecurityException.class,
        () -> PSLocalCommandHandler.doGetTextFile(link.toFile(), trustedBase.toFile()));
  }

  @Test
  @DisplayName("doRemoveFileSystemObject removes under-base tree and rejects outside paths")
  void removeUnderBaseAndRejectOutside(@TempDir Path outside) throws Exception {
    File dirs = underBase("tree", "leaf");
    PSLocalCommandHandler.doMakeDirectories(dirs, trustedBase.toFile());
    File outsideFile = outside.resolve("keep.txt").toFile();
    Files.writeString(outsideFile.toPath(), "keep");

    assertThrows(
        PSProcessException.class,
        () ->
            PSLocalCommandHandler.doRemoveFileSystemObject(outsideFile, trustedBase.toFile()));
    assertTrue(Files.exists(outsideFile.toPath()));

    PSLocalCommandHandler.doRemoveFileSystemObject(underBase("tree"), trustedBase.toFile());
    assertFalse(Files.exists(underBase("tree").toPath()));
  }
}
