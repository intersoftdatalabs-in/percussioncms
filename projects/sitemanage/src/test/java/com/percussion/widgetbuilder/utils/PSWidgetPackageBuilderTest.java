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

package com.percussion.widgetbuilder.utils;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collections;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Happy-path tests for {@link PSWidgetPackageBuilder}.
 *
 * <p>#8791 regression: reading a text entry through {@code PSTokenReplacingReader} in
 * try-with-resources closed the shared {@code ZipInputStream} (reader close cascades), so
 * iterating to the second entry failed with "Stream closed" and widget deployment could
 * never generate a package.
 */
class PSWidgetPackageBuilderTest {

  @TempDir Path tempDir;

  @Test
  void generatePackageReadsAllEntriesAfterTextEntry()
      throws IOException, PSWidgetPackageBuilderException {
    var tmpDir = Files.createDirectories(tempDir.resolve("tmp")).toFile();
    var tgtDir = Files.createDirectories(tempDir.resolve("tgt")).toFile();
    var srcZip = tempDir.resolve("template.zip").toFile();
    try (var zos = new ZipOutputStream(new FileOutputStream(srcZip))) {
      zos.putNextEntry(new ZipEntry("first.txt"));
      zos.write("alpha".getBytes(StandardCharsets.UTF_8));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("second.txt"));
      zos.write("beta".getBytes(StandardCharsets.UTF_8));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("icon.png"));
      zos.write(new byte[] {1, 2, 3});
      zos.closeEntry();
    }

    var builder = new PSWidgetPackageBuilder(srcZip, tmpDir);
    // No transformers: isolate the zip-stream handling under test.
    builder.setFileTransformers(Collections.emptyList());

    var spec =
        new PSWidgetPackageSpec(
            "test", "www.test.com", "Happy Path", "happy path test", "1.0.0", "8.2.0");
    spec.setWidgetHtml("<div>happy</div>");

    File pkg = builder.generatePackage(tgtDir, spec);

    assertTrue(pkg.isFile(), "generated package must exist");
    assertEquals("test.widget.happyPath.ppkg", pkg.getName());
    // createPackage writes entries in filesystem order: assert by name.
    var entries = new java.util.LinkedHashMap<String, byte[]>();
    try (var zin = new ZipInputStream(Files.newInputStream(pkg.toPath()))) {
      for (var entry = zin.getNextEntry(); entry != null; entry = zin.getNextEntry()) {
        entries.put(entry.getName(), zin.readAllBytes());
      }
    }
    assertEquals(3, entries.size(), "exactly the three template entries");
    assertEquals("alpha", new String(entries.get("first.txt"), StandardCharsets.UTF_8));
    assertEquals("beta", new String(entries.get("second.txt"), StandardCharsets.UTF_8));
    assertArrayEquals(new byte[] {1, 2, 3}, entries.get("icon.png"));
  }
}
