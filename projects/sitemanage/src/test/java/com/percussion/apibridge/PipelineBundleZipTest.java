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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Unit tests for {@link PipelineBundleZip} (no object-store singleton). */
@Tag("UnitTest")
class PipelineBundleZipTest {

  private static final String DESIGN =
      "<PSXApplication id=\"9914\" version=\"2.0\">"
          + "<name>pw_bundle_probe</name>"
          + "<requestRoot>pw_bundle_probe</requestRoot>"
          + "</PSXApplication>";

  @Test
  void roundTrip_preservesDesignAndNestedFiles() {
    Map<String, byte[]> files = new LinkedHashMap<>();
    files.put("main.xsl", "xsl-bytes".getBytes(StandardCharsets.UTF_8));
    files.put("css/site/main.css", "css-bytes".getBytes(StandardCharsets.UTF_8));

    byte[] zip = PipelineBundleZip.buildBundle(DESIGN, files);
    assertTrue(zip.length > 4 && zip[0] == 'P' && zip[1] == 'K');

    PipelineBundleZip.ParsedBundle parsed = PipelineBundleZip.parseBundle(zip);
    assertEquals(DESIGN, parsed.designXml());
    assertEquals(2, parsed.files().size());
    assertArrayEquals("xsl-bytes".getBytes(StandardCharsets.UTF_8), parsed.files().get("main.xsl"));
    assertArrayEquals(
        "css-bytes".getBytes(StandardCharsets.UTF_8), parsed.files().get("css/site/main.css"));
  }

  @Test
  void roundTrip_designOnlyBundle() {
    PipelineBundleZip.ParsedBundle parsed =
        PipelineBundleZip.parseBundle(PipelineBundleZip.buildBundle(DESIGN, Map.of()));
    assertEquals(DESIGN, parsed.designXml());
    assertTrue(parsed.files().isEmpty());
  }

  @Test
  void build_rejectsBlankDesignAndUnsafePaths() {
    assertThrows(
        IllegalArgumentException.class, () -> PipelineBundleZip.buildBundle("  ", Map.of()));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PipelineBundleZip.buildBundle(
                DESIGN, Map.of("../evil.xsl", new byte[] {1})));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelineBundleZip.buildBundle(DESIGN, Map.of("/abs.xsl", new byte[] {1})));
  }

  @Test
  void requireBundleRelativePath_allowsDotDotSubstrings() {
    assertEquals("file..txt", PipelineBundleZip.requireBundleRelativePath("file..txt"));
    assertEquals(
        "sub/dir..name/file.xsl", PipelineBundleZip.requireBundleRelativePath("sub/dir..name/file.xsl"));
  }

  @Test
  void requireBundleRelativePath_rejectsTraversalAndAbsolute() {
    assertThrows(
        IllegalArgumentException.class, () -> PipelineBundleZip.requireBundleRelativePath("../x"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelineBundleZip.requireBundleRelativePath("sub/../../x"));
    assertThrows(
        IllegalArgumentException.class, () -> PipelineBundleZip.requireBundleRelativePath("/x"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelineBundleZip.requireBundleRelativePath("C:/x"));
    assertThrows(
        IllegalArgumentException.class, () -> PipelineBundleZip.requireBundleRelativePath("a\\b"));
    assertThrows(
        IllegalArgumentException.class, () -> PipelineBundleZip.requireBundleRelativePath("a//b"));
    assertThrows(
        IllegalArgumentException.class, () -> PipelineBundleZip.requireBundleRelativePath("a/./b"));
    assertThrows(IllegalArgumentException.class, () -> PipelineBundleZip.requireBundleRelativePath(""));
  }

  @Test
  void parse_rejectsNullEmptyAndGarbage() {
    assertThrows(IllegalArgumentException.class, () -> PipelineBundleZip.parseBundle(null));
    assertThrows(IllegalArgumentException.class, () -> PipelineBundleZip.parseBundle(new byte[0]));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelineBundleZip.parseBundle(new byte[] {1, 2, 3, 4}));
  }

  @Test
  void parse_rejectsMissingDesignDocument() throws Exception {
    byte[] zip;
    try (ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZipOutputStream zos = new ZipOutputStream(out)) {
      zos.putNextEntry(new ZipEntry("files/only.xsl"));
      zos.write(new byte[] {1});
      zos.closeEntry();
      zos.finish();
      zip = out.toByteArray();
    }
    assertThrows(IllegalArgumentException.class, () -> PipelineBundleZip.parseBundle(zip));
  }

  @Test
  void parse_singleFileEntryParsesCleanly() throws Exception {
    byte[] single;
    try (ByteArrayOutputStream first = new ByteArrayOutputStream();
        ZipOutputStream zos = new ZipOutputStream(first, StandardCharsets.UTF_8)) {
      zos.putNextEntry(new ZipEntry("application.xml"));
      zos.write(DESIGN.getBytes(StandardCharsets.UTF_8));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("files/a.xsl"));
      zos.write(new byte[] {1});
      zos.closeEntry();
      zos.finish();
      single = first.toByteArray();
    }
    // Sanity: the well-formed single-entry zip parses cleanly.
    PipelineBundleZip.ParsedBundle ok = PipelineBundleZip.parseBundle(single);
    assertEquals(1, ok.files().size());
  }

  @Test
  void parse_duplicateDesignDocumentIsRejectedWhenCraftedRaw() {
    // Hand-rolled minimal stored-entry zip carrying application.xml twice: local headers
    // (PK\x03\x04) + central directory (PK\x01\x02) + end record (PK\x05\x06), CRC32 of
    // the payloads filled in. Standard tools refuse to emit this; the parser must still
    // fail closed on it.
    byte[] first = "first".getBytes(StandardCharsets.UTF_8);
    byte[] second = "second".getBytes(StandardCharsets.UTF_8);
    byte[] name = "application.xml".getBytes(StandardCharsets.UTF_8);
    byte[] zip = rawZipWithDuplicateEntries(name, first, second);
    IllegalArgumentException dupDesign =
        assertThrows(IllegalArgumentException.class, () -> PipelineBundleZip.parseBundle(zip));
    assertTrue(dupDesign.getMessage().contains("duplicate"), dupDesign.getMessage());
  }

  /** Minimal raw zip with two stored entries sharing one name (CRC32 filled). */
  private static byte[] rawZipWithDuplicateEntries(byte[] name, byte[] first, byte[] second) {
    try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      java.util.zip.CRC32 crc = new java.util.zip.CRC32();
      int[] offsets = new int[2];
      byte[][] payloads = {first, second};
      for (int i = 0; i < 2; i++) {
        offsets[i] = out.size();
        crc.reset();
        crc.update(payloads[i]);
        writeLittleEndianInt(out, 0x04034B50);
        writeLittleEndianShort(out, 20);
        writeLittleEndianShort(out, 0);
        writeLittleEndianShort(out, 0);
        writeLittleEndianShort(out, 0);
        writeLittleEndianShort(out, 0);
        writeLittleEndianInt(out, (int) crc.getValue());
        writeLittleEndianInt(out, payloads[i].length);
        writeLittleEndianInt(out, payloads[i].length);
        writeLittleEndianShort(out, name.length);
        writeLittleEndianShort(out, 0);
        out.write(name);
        out.write(payloads[i]);
      }
      int centralStart = out.size();
      for (int i = 0; i < 2; i++) {
        crc.reset();
        crc.update(payloads[i]);
        writeLittleEndianInt(out, 0x02014B50);
        writeLittleEndianShort(out, 20);
        writeLittleEndianShort(out, 20);
        writeLittleEndianShort(out, 0);
        writeLittleEndianShort(out, 0);
        writeLittleEndianShort(out, 0);
        writeLittleEndianShort(out, 0);
        writeLittleEndianInt(out, (int) crc.getValue());
        writeLittleEndianInt(out, payloads[i].length);
        writeLittleEndianInt(out, payloads[i].length);
        writeLittleEndianShort(out, name.length);
        for (int f = 0; f < 6; f++) {
          writeLittleEndianShort(out, 0);
        }
        writeLittleEndianInt(out, 0);
        writeLittleEndianInt(out, offsets[i]);
        out.write(name);
      }
      int centralLen = out.size() - centralStart;
      writeLittleEndianInt(out, 0x06054B50);
      writeLittleEndianShort(out, 0);
      writeLittleEndianShort(out, 0);
      writeLittleEndianShort(out, 2);
      writeLittleEndianShort(out, 2);
      writeLittleEndianInt(out, centralLen);
      writeLittleEndianInt(out, centralStart);
      writeLittleEndianShort(out, 0);
      return out.toByteArray();
    } catch (Exception e) {
      throw new IllegalStateException("Failed to craft raw duplicate test zip", e);
    }
  }

  private static void writeLittleEndianShort(ByteArrayOutputStream out, int value) {
    out.write(value & 0xFF);
    out.write((value >>> 8) & 0xFF);
  }

  private static void writeLittleEndianInt(ByteArrayOutputStream out, int value) {
    out.write(value & 0xFF);
    out.write((value >>> 8) & 0xFF);
    out.write((value >>> 16) & 0xFF);
    out.write((value >>> 24) & 0xFF);
  }

  @Test
  void parse_rejectsTraversalAbsoluteAndUnknownEntries() {
    assertRejectsEntry("../evil.xsl");
    assertRejectsEntry("/etc/passwd");
    assertRejectsEntry("C:/evil.xsl");
    assertRejectsEntry("files/../../evil.xsl");
    assertRejectsEntry("files/");
    assertRejectsEntry("top-level.txt");
    assertRejectsEntry("application.xml/nested.xml");
  }

  private static void assertRejectsEntry(String entryName) {
    byte[] zip = rawZip(entryName, new byte[] {1});
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PipelineBundleZip.parseBundle(zip),
            "entry must be rejected: " + entryName);
    assertTrue(ex.getMessage() != null && !ex.getMessage().isEmpty());
  }

  private static byte[] rawZip(String entryName, byte[] content) {
    try (ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
      zos.putNextEntry(new ZipEntry(entryName));
      zos.write(content);
      zos.closeEntry();
      zos.finish();
      return out.toByteArray();
    } catch (Exception e) {
      throw new IllegalStateException("Failed to craft test zip", e);
    }
  }

  @Test
  void parse_acceptsNestedDirectoryEntries() throws Exception {
    // Standard zip tools emit explicit directory entries (names ending in '/'):
    // layout-valid ones are validated and skipped, never materialized.
    byte[] zip;
    try (ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
      zos.putNextEntry(new ZipEntry("application.xml"));
      zos.write(DESIGN.getBytes(StandardCharsets.UTF_8));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("files/"));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("files/css/"));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("files/css/site.css"));
      zos.write(new byte[] {1});
      zos.closeEntry();
      zos.finish();
      zip = out.toByteArray();
    }
    PipelineBundleZip.ParsedBundle parsed = PipelineBundleZip.parseBundle(zip);
    assertEquals(DESIGN, parsed.designXml());
    assertEquals(1, parsed.files().size());
    assertTrue(parsed.files().containsKey("css/site.css"), "nested file parsed");
  }

  @Test
  void parse_rejectsUnknownTopLevelDirectoryEntries() {
    assertRejectsDirEntry("other/");
    assertRejectsDirEntry("files/../../");
  }

  private static void assertRejectsDirEntry(String dirName) {
    byte[] zip;
    try (ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
      zos.putNextEntry(new ZipEntry("application.xml"));
      zos.write(DESIGN.getBytes(StandardCharsets.UTF_8));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry(dirName));
      zos.closeEntry();
      zos.finish();
      zip = out.toByteArray();
    } catch (Exception e) {
      throw new IllegalStateException("Failed to craft test zip", e);
    }
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PipelineBundleZip.parseBundle(zip),
            "directory entry must be rejected: " + dirName);
    assertTrue(ex.getMessage() != null && !ex.getMessage().isEmpty());
  }

  @Test
  void parse_enforcesPerEntryCap() {
    byte[] big = new byte[(int) (PipelineBundleZip.MAX_ENTRY_BYTES + 1)];
    byte[] zip;
    try (ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
      zos.putNextEntry(new ZipEntry("application.xml"));
      zos.write(DESIGN.getBytes(StandardCharsets.UTF_8));
      zos.closeEntry();
      zos.putNextEntry(new ZipEntry("files/big.bin"));
      zos.write(big);
      zos.closeEntry();
      zos.finish();
      zip = out.toByteArray();
    } catch (Exception e) {
      throw new IllegalStateException("Failed to craft oversized test zip", e);
    }
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> PipelineBundleZip.parseBundle(zip));
    assertTrue(ex.getMessage().contains("too large"), ex.getMessage());
  }
}
