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
package com.percussion.deployer.objectstore;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.system.utils.PSArchiveFiles;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Verifies archive type extra fields remain valid ZIP and round-trip on read (#8549). */
class PSArchiveArchiveTypeExtraTest {

  @TempDir Path tempDir;

  @Test
  void normalArchiveExtraFieldIsValidZipAndReadable() throws Exception {
    File archiveFile = tempDir.resolve("normal.ppkg").toFile();
    PSArchive archive = new PSArchive(archiveFile, PSArchiveInfoTest.getArchiveInfo(false));
    archive.close();

    byte[] extra = readArchiveInfoExtra(archiveFile);
    assertNotNull(extra);
    assertTrue(extra.length > 4);
    assertEquals("normal", PSArchiveFiles.decodeArchiveTypeExtra(extra));

    PSArchive reader = new PSArchive(archiveFile);
    try {
      assertFalse(reader.isSampleArchive());
      assertNotNull(reader.getArchiveInfo(false));
    } finally {
      reader.close();
    }
  }

  @Test
  void sampleArchiveTypeIsDetectedAndArchiveIsValidZip() throws Exception {
    File archiveFile = tempDir.resolve("sample.ppkg").toFile();
    PSArchiveInfo info = PSArchiveInfoTest.getArchiveInfo(false);
    PSExportDescriptor source = PSDescriptorTest.getExportDescriptor(true);
    java.util.List<PSDeployableElement> packages = new java.util.ArrayList<>();
    source.getPackages().forEachRemaining(packages::add);
    PSExportDescriptor sampleDescriptor =
        new PSExportDescriptor("sample", PSExportDescriptor.ARCHIVE_TYPE_SAMPLE);
    sampleDescriptor.setPackages(packages.iterator());
    PSArchiveDetail detail = new PSArchiveDetail(sampleDescriptor);
    for (PSDeployableElement element : packages) {
      detail.setDbmsInfoList(element, java.util.List.of(new PSDatasourceMap("RhythmyxData", "")));
    }
    info.setArchiveDetail(detail);
    PSArchive archive = new PSArchive(archiveFile, info);
    archive.close();

    assertEquals("sample", PSArchiveFiles.decodeArchiveTypeExtra(readArchiveInfoExtra(archiveFile)));
    PSArchive reader = new PSArchive(archiveFile);
    try {
      assertTrue(reader.isSampleArchive());
    } finally {
      reader.close();
    }
  }

  @Test
  void encodeDecodeHandlesNullEmptyAndLegacyRawExtra() {
    assertEquals(null, PSArchiveFiles.encodeArchiveTypeExtra(null));
    assertEquals(null, PSArchiveFiles.decodeArchiveTypeExtra(null));
    assertEquals(null, PSArchiveFiles.decodeArchiveTypeExtra(new byte[0]));
    assertEquals(
        "legacy", PSArchiveFiles.decodeArchiveTypeExtra("legacy".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  }

  private static byte[] readArchiveInfoExtra(File archiveFile) throws Exception {
    assertTrue(Files.isRegularFile(archiveFile.toPath()));
    try (ZipFile zip = new ZipFile(archiveFile)) {
      ZipEntry entry = zip.getEntry(PSArchive.ARCHIVE_INFO_PATH);
      assertNotNull(entry);
      return entry.getExtra();
    }
  }
}
