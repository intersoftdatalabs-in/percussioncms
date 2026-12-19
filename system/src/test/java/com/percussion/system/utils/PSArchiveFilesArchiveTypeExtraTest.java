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
package com.percussion.system.utils;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Unit tests for ZIP-valid archive-type extra field encoding (#8549). */
class PSArchiveFilesArchiveTypeExtraTest {

  @TempDir Path tempDir;

  @Test
  void encodeArchiveTypeExtra_writesValidZipHeaderAndRoundTrips() throws Exception {
    byte[] extra = PSArchiveFiles.encodeArchiveTypeExtra("sample");
    assertEquals('X', extra[0]);
    assertEquals('P', extra[1]);
    assertEquals(6, extra[2]);
    assertEquals(0, extra[3]);
    assertArrayEquals("sample".getBytes(StandardCharsets.UTF_8), slice(extra));
    assertEquals("sample", PSArchiveFiles.decodeArchiveTypeExtra(extra));

    // JDK ZipFile validates the extra field structure on read
    File zipFile = tempDir.resolve("valid-extra.zip").toFile();
    try (ZipOutputStream out = new ZipOutputStream(new FileOutputStream(zipFile))) {
      ZipEntry entry = new ZipEntry("psx_archiveInfo.xml");
      entry.setExtra(extra);
      out.putNextEntry(entry);
      out.write("info".getBytes(StandardCharsets.UTF_8));
      out.closeEntry();
    }
    try (ZipFile zip = new ZipFile(zipFile)) {
      ZipEntry entry = zip.getEntry("psx_archiveInfo.xml");
      assertEquals("sample", PSArchiveFiles.decodeArchiveTypeExtra(entry.getExtra()));
    }
  }

  @Test
  void decodeArchiveTypeExtra_handlesNullEmptyMalformedAndLegacyRaw() {
    assertNull(PSArchiveFiles.encodeArchiveTypeExtra(null));
    assertNull(PSArchiveFiles.decodeArchiveTypeExtra(null));
    assertNull(PSArchiveFiles.decodeArchiveTypeExtra(new byte[0]));
    // Header id matches but declared size does not match payload length
    assertNull(PSArchiveFiles.decodeArchiveTypeExtra(new byte[] {'X', 'P', 9, 0, 1, 2}));
    assertEquals(
        "normal",
        PSArchiveFiles.decodeArchiveTypeExtra("normal".getBytes(StandardCharsets.UTF_8)));
  }

  @Test
  void decodeArchiveTypeExtra_findsRecordAmongOtherZipExtraFields() {
    byte[] ourRecord = PSArchiveFiles.encodeArchiveTypeExtra("sample");
    // Extended timestamp record (header id 0x5455, size 5) before our record
    byte[] timestamp = new byte[] {0x55, 0x54, 5, 0, 1, 2, 3, 4, 5};
    byte[] combined = new byte[timestamp.length + ourRecord.length];
    System.arraycopy(timestamp, 0, combined, 0, timestamp.length);
    System.arraycopy(ourRecord, 0, combined, timestamp.length, ourRecord.length);

    assertEquals("sample", PSArchiveFiles.decodeArchiveTypeExtra(combined));
    assertNull(PSArchiveFiles.decodeArchiveTypeExtra(timestamp));
  }

  @Test
  void encodeArchiveTypeExtra_rejectsOversizedPayload() {
    char[] huge = new char[0x10001];
    java.util.Arrays.fill(huge, 'a');
    org.junit.jupiter.api.Assertions.assertThrows(
        IllegalArgumentException.class,
        () -> PSArchiveFiles.encodeArchiveTypeExtra(new String(huge)));
  }

  private static byte[] slice(byte[] extra) {
    byte[] payload = new byte[extra.length - 4];
    System.arraycopy(extra, 4, payload, 0, payload.length);
    return payload;
  }
}
