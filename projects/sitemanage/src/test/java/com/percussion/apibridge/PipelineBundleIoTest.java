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

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Unit tests for {@link PipelinesAdaptor.DefaultApplicationBundleIo} against a temporary RxDir
 * (no object-store singleton, no server).
 */
@Tag("UnitTest")
class PipelineBundleIoTest {

  private static byte[] utf8(String text) {
    return text.getBytes(StandardCharsets.UTF_8);
  }

  private static PipelinesAdaptor.DefaultApplicationBundleIo ioFor(
      Path rxDir, Map<String, byte[]> listed) {
    PipelinesAdaptor.BundleObjectStore store =
        appName -> listed.keySet().stream().map(File::new).iterator();
    return new PipelinesAdaptor.DefaultApplicationBundleIo(() -> rxDir.toFile(), store);
  }

  @Test
  void stageThenReadRoundTrip(@TempDir Path rxDir) throws Exception {
    Map<String, byte[]> files = new LinkedHashMap<>();
    files.put("main.xsl", utf8("xsl"));
    files.put("css/site/main.css", utf8("css"));
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, files);

    assertFalse(io.directoryExists("pw_bundle"));
    PipelinesAdaptor.StagedBundleFiles staged = io.stageBundleFiles("pw_bundle", files);
    assertTrue(io.directoryExists("pw_bundle"));

    Map<String, byte[]> read = io.readBundleFiles("pw_bundle", "pw_bundle", null);
    assertEquals(2, read.size());
    assertArrayEquals(utf8("xsl"), read.get("main.xsl"));
    assertArrayEquals(utf8("css"), read.get("css/site/main.css"));

    staged.rollback();
    assertFalse(io.directoryExists("pw_bundle"), "rollback must prune the staged app dir");
  }

  @Test
  void stageRejectsEscapeAndDotRoot(@TempDir Path rxDir) {
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, Map.of());
    // A parent escape can never satisfy containment.
    assertThrows(
        IllegalArgumentException.class,
        () -> io.stageBundleFiles("..", Map.of("a.xsl", utf8("x"))));
    // A dot root would stage directly into RxDir.
    assertThrows(
        IllegalArgumentException.class,
        () -> io.stageBundleFiles(".", Map.of("a.xsl", utf8("x"))));
  }

  @Test
  void stageContainsDotDotThatNormalizesInside(@TempDir Path rxDir) throws Exception {
    // `sub/../evil` normalizes inside RxDir: containment holds, so staging proceeds
    // (the zip gate and adaptor still reject `..` segments on the API path).
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, Map.of());
    PipelinesAdaptor.StagedBundleFiles staged =
        io.stageBundleFiles("sub/../evil", Map.of("a.xsl", utf8("x")));
    try {
      assertTrue(Files.isRegularFile(rxDir.resolve("evil/a.xsl")));
      assertTrue(Files.notExists(rxDir.resolve("sub")));
    } finally {
      staged.rollback();
    }
    assertFalse(Files.exists(rxDir.resolve("evil")));
  }

  @Test
  void stageRejectsExistingDirectoryAndNeverOverwrites(@TempDir Path rxDir) throws Exception {
    Path appDir = rxDir.resolve("pw_bundle");
    Files.createDirectories(appDir);
    Path existing = appDir.resolve("main.xsl");
    Files.write(existing, utf8("original"));
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, Map.of());

    assertTrue(io.directoryExists("pw_bundle"));
    assertThrows(
        FileAlreadyExistsException.class,
        () -> io.stageBundleFiles("pw_bundle", Map.of("main.xsl", utf8("clobber"))));
    assertArrayEquals(utf8("original"), Files.readAllBytes(existing));
  }

  @Test
  void stageRollbackCleansPartialStagingOnMidStreamFailure(@TempDir Path rxDir) throws Exception {
    // The Io layer validates every entry independently (defense in depth beyond the zip
    // gate): the first file stages, the traversal entry throws, and rollback must remove
    // the staged file plus the created app dir.
    Map<String, byte[]> files = new LinkedHashMap<>();
    files.put("ok.xsl", utf8("ok"));
    files.put("../evil.xsl", utf8("evil"));
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, Map.of());

    assertThrows(IllegalArgumentException.class, () -> io.stageBundleFiles("pw_bundle", files));

    assertFalse(Files.exists(rxDir.resolve("pw_bundle")), "partial staging must be rolled back");
    assertTrue(Files.notExists(rxDir.resolve("evil.xsl")), "traversal entry must never land");
  }

  @Test
  void rollbackRemovesCreatedDirsOnly(@TempDir Path rxDir) throws Exception {
    Map<String, byte[]> files = new LinkedHashMap<>();
    files.put("sub/deep/file.xsl", utf8("nested"));
    files.put("top.xsl", utf8("top"));
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, files);

    PipelinesAdaptor.StagedBundleFiles staged = io.stageBundleFiles("pw_bundle", files);
    assertTrue(Files.isRegularFile(rxDir.resolve("pw_bundle/sub/deep/file.xsl")));
    staged.rollback();

    assertFalse(Files.exists(rxDir.resolve("pw_bundle")), "created app dir must be pruned");
    assertTrue(Files.isDirectory(rxDir), "pre-existing rxDir must survive rollback");
  }

  @Test
  void readSkipsMissingAppDir(@TempDir Path rxDir) throws Exception {
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, Map.of("ghost.xsl", utf8("x")));
    assertTrue(io.readBundleFiles("ghost", "ghost", null).isEmpty());
  }

  @Test
  void readRefusesServerRootDir(@TempDir Path rxDir) {
    PipelinesAdaptor.DefaultApplicationBundleIo io = ioFor(rxDir, Map.of());
    // A catalog root resolving to RxDir itself (legacy "." shape) must fail closed
    // instead of enumerating server configuration into a bundle.
    jakarta.ws.rs.WebApplicationException ex =
        assertThrows(
            jakarta.ws.rs.WebApplicationException.class,
            () -> io.readBundleFiles("srv", ".", null));
    assertEquals(400, ex.getResponse().getStatus());
  }
}
