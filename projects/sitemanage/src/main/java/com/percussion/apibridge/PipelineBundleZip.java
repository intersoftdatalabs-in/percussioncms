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

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import org.apache.commons.lang3.StringUtils;

/**
 * Classic pipeline application auxiliary-file bundle zip handling (parent #1690, issue #8192).
 *
 * <p>Bundle layout: {@code application.xml} (the {@code PSXApplication} design XML, UTF-8) plus
 * {@code files/}-prefixed entries whose remainder is the {@code /}-separated path of the
 * auxiliary file relative to the application's own root directory.
 *
 * <p>All entry names are validated fail-closed (zip-slip safe): absolute paths, drive letters,
 * {@code ..} / {@code .} segments, empty segments, backslashes, and NUL bytes are rejected, and
 * only {@code application.xml} and {@code files/} entries are accepted. Size caps bound memory
 * before bytes are materialized (zip-bomb defense). Portable: entry names always use {@code /}
 * (ZIP spec), never {@link java.io.File#separator}.
 */
final class PipelineBundleZip {

  /** Design-document entry of a pipeline bundle. */
  static final String DESIGN_ENTRY = "application.xml";

  /** Prefix for auxiliary-file entries (remainder is the app-root-relative path). */
  static final String FILES_PREFIX = "files/";

  /** Hard cap on entries per bundle (zip-bomb / catalog-abuse defense). */
  static final int MAX_ENTRIES = 500;

  /** Hard cap on total uncompressed bundle bytes. */
  static final long MAX_TOTAL_BYTES = 64L * 1024 * 1024;

  /** Hard cap on one uncompressed entry. */
  static final long MAX_ENTRY_BYTES = 16L * 1024 * 1024;

  /** Hard cap on the raw uploaded zip (bounds the copy before parsing). */
  static final long MAX_ZIP_BYTES = 128L * 1024 * 1024;

  private PipelineBundleZip() {
    // static utility only
  }

  /** Parsed bundle: design XML plus app-root-relative auxiliary files (zip order). */
  record ParsedBundle(String designXml, Map<String, byte[]> files) {}

  /**
   * Builds a bundle zip from design XML plus auxiliary files. File keys are validated with the
   * same zip-slip gate the import path enforces.
   *
   * @param designXml {@code PSXApplication} design XML, must be non-blank
   * @param files app-root-relative path ({@code /}-separated) to bytes, may be empty
   * @return zip archive bytes
   * @throws IllegalArgumentException when the design XML is blank or a file path is unsafe
   */
  static byte[] buildBundle(String designXml, Map<String, byte[]> files) {
    if (StringUtils.isBlank(designXml)) {
      throw new IllegalArgumentException("pipeline bundle design XML is required");
    }
    Map<String, byte[]> safe = files != null ? files : Map.of();
    // The design document counts toward the entry cap, mirroring parseBundle.
    if (safe.size() + 1 > MAX_ENTRIES) {
      throw new IllegalArgumentException(
          "pipeline bundle carries too many files (max " + MAX_ENTRIES + ")");
    }
    byte[] designBytes = designXml.getBytes(StandardCharsets.UTF_8);
    if (designBytes.length > MAX_ENTRY_BYTES) {
      throw new IllegalArgumentException(
          "pipeline bundle design document is too large (max " + MAX_ENTRY_BYTES + " bytes)");
    }
    long total = designBytes.length;
    if (total > MAX_TOTAL_BYTES) {
      throw new IllegalArgumentException(
          "pipeline bundle is too large (max " + MAX_TOTAL_BYTES + " bytes)");
    }
    List<Map.Entry<String, byte[]>> ordered = new ArrayList<>(safe.entrySet());
    ordered.sort(Map.Entry.comparingByKey());
    for (Map.Entry<String, byte[]> entry : ordered) {
      String rel = requireBundleRelativePath(entry.getKey());
      byte[] bytes = entry.getValue() != null ? entry.getValue() : new byte[0];
      if (bytes.length > MAX_ENTRY_BYTES) {
        throw new IllegalArgumentException(
            "pipeline bundle file is too large: " + rel + " (max " + MAX_ENTRY_BYTES + " bytes)");
      }
      total += bytes.length;
      if (total > MAX_TOTAL_BYTES) {
        throw new IllegalArgumentException(
            "pipeline bundle is too large (max " + MAX_TOTAL_BYTES + " bytes)");
      }
    }
    try (ByteArrayOutputStream out = new ByteArrayOutputStream();
        ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
      ZipEntry design = new ZipEntry(DESIGN_ENTRY);
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8192) —
      // ZIP entry names always use '/' per the ZIP specification (APPNOTE 4.4.17),
      // never the OS filesystem separator; byte-identical on all platforms by format.
      zip.putNextEntry(design);
      zip.write(designBytes);
      zip.closeEntry();
      for (Map.Entry<String, byte[]> entry : ordered) {
        String rel = requireBundleRelativePath(entry.getKey());
        byte[] bytes = entry.getValue() != null ? entry.getValue() : new byte[0];
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8192) —
        // ZIP entry-name construction per the ZIP specification, not a filesystem
        // path join; extraction re-validates every entry through the zip-slip gate.
        ZipEntry fileEntry = new ZipEntry(FILES_PREFIX + rel);
        zip.putNextEntry(fileEntry);
        zip.write(bytes);
        zip.closeEntry();
      }
      zip.finish();
      return out.toByteArray();
    } catch (IOException e) {
      throw new IllegalStateException("Failed to build pipeline bundle zip", e);
    }
  }

  /**
   * Parses and validates a bundle zip. Every entry name passes the zip-slip gate; unknown
   * top-level entries, duplicates, a missing design document, and size-cap breaches fail closed
   * with {@link IllegalArgumentException} (the resource maps these to 400).
   *
   * @param zipBytes raw uploaded zip bytes
   * @return parsed design XML plus auxiliary files (zip order)
   * @throws IllegalArgumentException when the bundle is not a valid, safe pipeline bundle
   */
  static ParsedBundle parseBundle(byte[] zipBytes) {
    if (zipBytes == null || zipBytes.length == 0) {
      throw new IllegalArgumentException("pipeline bundle zip is required");
    }
    if (zipBytes.length > MAX_ZIP_BYTES) {
      throw new IllegalArgumentException(
          "pipeline bundle zip is too large (max " + MAX_ZIP_BYTES + " bytes)");
    }
    String designXml = null;
    Map<String, byte[]> files = new LinkedHashMap<>();
    int entries = 0;
    long total = 0;
    try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
      ZipEntry entry;
      while ((entry = zip.getNextEntry()) != null) {
        entries++;
        if (entries > MAX_ENTRIES) {
          throw new IllegalArgumentException(
              "pipeline bundle carries too many entries (max " + MAX_ENTRIES + ")");
        }
        String name = entry.getName() != null ? entry.getName() : "";
        if (entry.isDirectory()) {
          // Directory entries are implied by file parents: validate the claimed layout,
          // then skip without filesystem effect. Standard zip tools emit nested
          // directory entries (for example `files/css/`); unknown top-level
          // directories fail closed like unknown file entries.
          if (FILES_PREFIX.equals(name)) {
            continue;
          }
          if (name.startsWith(FILES_PREFIX)) {
            String rel = name.substring(FILES_PREFIX.length());
            if (rel.endsWith("/")) {
              rel = rel.substring(0, rel.length() - 1);
            }
            requireBundleRelativePath(rel);
            continue;
          }
          throw new IllegalArgumentException(
              "pipeline bundle carries an unsupported entry: " + describeEntry(name));
        }
        if (DESIGN_ENTRY.equals(name)) {
          if (designXml != null) {
            throw new IllegalArgumentException(
                "pipeline bundle carries a duplicate design document");
          }
          byte[] bytes = readBounded(zip, name);
          total += bytes.length;
          checkTotal(total);
          designXml = new String(bytes, StandardCharsets.UTF_8);
          continue;
        }
        String rel = matchFilesEntry(name);
        if (rel == null) {
          throw new IllegalArgumentException(
              "pipeline bundle carries an unsupported entry: " + describeEntry(name));
        }
        if (files.containsKey(rel)) {
          throw new IllegalArgumentException("pipeline bundle carries a duplicate file: " + rel);
        }
        byte[] bytes = readBounded(zip, name);
        total += bytes.length;
        checkTotal(total);
        files.put(rel, bytes);
      }
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException("pipeline bundle is not a valid zip archive", e);
    }
    if (StringUtils.isBlank(designXml)) {
      throw new IllegalArgumentException("pipeline bundle is missing its design document");
    }
    return new ParsedBundle(designXml, files);
  }

  /**
   * Matches a {@code files/}-prefixed entry and validates the remainder. Returns the
   * app-root-relative path, or {@code null} when the entry is not a bundle file entry.
   *
   * @throws IllegalArgumentException when the entry claims the {@code files/} prefix with an
   *     unsafe remainder (zip-slip attempt)
   */
  private static String matchFilesEntry(String name) {
    if (!name.startsWith(FILES_PREFIX)) {
      return null;
    }
    String rel = name.substring(FILES_PREFIX.length());
    // An empty remainder ("files/" as a file entry) is unsupported, not traversal.
    if (rel.isEmpty()) {
      return null;
    }
    return requireBundleRelativePath(rel);
  }

  /**
   * Zip-slip gate for bundle paths: rejects NUL bytes, backslashes, absolute paths (leading
   * {@code /} or drive-letter), {@code .} / {@code ..} / empty segments. Accepts ordinary
   * filenames that merely contain a {@code ..} substring (for example {@code file..txt}).
   *
   * @param rel app-root-relative {@code /}-separated path
   * @return normalized {@code /}-joined path
   * @throws IllegalArgumentException when the path is unsafe
   */
  static String requireBundleRelativePath(String rel) {
    if (StringUtils.isBlank(rel)) {
      throw new IllegalArgumentException("pipeline bundle file path is required");
    }
    if (rel.indexOf('\0') >= 0) {
      throw new IllegalArgumentException(
          "pipeline bundle file path must not contain a NUL byte");
    }
    if (rel.indexOf('\\') >= 0) {
      throw new IllegalArgumentException(
          "pipeline bundle file path must not contain a backslash: " + describeEntry(rel));
    }
    if (rel.startsWith("/")) {
      throw new IllegalArgumentException(
          "pipeline bundle file path must not be absolute: " + describeEntry(rel));
    }
    if (rel.length() >= 2 && rel.charAt(1) == ':' && isAsciiLetter(rel.charAt(0))) {
      throw new IllegalArgumentException(
          "pipeline bundle file path must not be absolute: " + describeEntry(rel));
    }
    String[] segments = rel.split("/", -1);
    List<String> kept = new ArrayList<>(segments.length);
    for (String segment : segments) {
      if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
        throw new IllegalArgumentException(
            "pipeline bundle file path must not contain traversal: " + describeEntry(rel));
      }
      kept.add(segment);
    }
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8192) —
    // ZIP-spec entry-name normalization ('/' is the archive separator per APPNOTE),
    // not a filesystem path join; materialization re-validates under the app dir.
    return String.join("/", kept);
  }

  /** Bounded entry read: entries over {@link #MAX_ENTRY_BYTES} fail closed. */
  private static byte[] readBounded(ZipInputStream zip, String name) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buf = new byte[8192];
    long count = 0;
    int read;
    while ((read = zip.read(buf)) != -1) {
      count += read;
      if (count > MAX_ENTRY_BYTES) {
        throw new IllegalArgumentException(
            "pipeline bundle entry is too large: "
                + describeEntry(name)
                + " (max "
                + MAX_ENTRY_BYTES
                + " bytes)");
      }
      out.write(buf, 0, read);
    }
    return out.toByteArray();
  }

  private static void checkTotal(long total) {
    if (total > MAX_TOTAL_BYTES) {
      throw new IllegalArgumentException(
          "pipeline bundle is too large (max " + MAX_TOTAL_BYTES + " bytes)");
    }
  }

  private static boolean isAsciiLetter(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
  }

  /** Bounded entry description for 400 bodies (never echoes full untrusted bytes). */
  private static String describeEntry(String name) {
    String trimmed = name != null ? name : "";
    if (trimmed.length() > 80) {
      trimmed = trimmed.substring(0, 77) + "...";
    }
    return "'" + trimmed + "'";
  }
}
