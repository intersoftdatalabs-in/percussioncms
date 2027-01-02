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

package com.percussion.rest.configcatalog;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Safe {@code .properties} parser for configuration catalog import (#9561, child of #9029).
 *
 * <p>Parses the text form emitted by a redacted {@code .properties} export (#9558) — {@code
 * key=value} lines with {@code #}/{@code !} comment lines and blank lines — into the same {@link
 * ConfigurationCatalogImportRequest} entries the JSON import accepts, so a properties payload
 * feeds the exact dry-run diff, schema validation, masked-secret skip, backup, audit, and rollback
 * pipeline as a JSON payload ({@link IConfigurationCatalogAdaptor#importEntries}). Unknown keys
 * and read-only keys are deliberately not rejected here: they become typed diff rows ({@code
 * UNKNOWN_KEY} / {@code INVALID}) downstream, exactly as on the JSON path.
 *
 * <p>Parsing follows {@code java.util.Properties} text semantics (separators {@code =}, {@code :},
 * or whitespace; backslash escapes including {@code \\uXXXX}; backslash line continuation) but is
 * hand-rolled to preserve entry order, reject duplicate keys, and keep error messages free of any
 * payload content (a rejected secret value must never be echoed). Malformed payloads fail with
 * {@link IllegalArgumentException} (mapped to HTTP 400 by the resource):
 *
 * <ul>
 *   <li>null/blank payloads, and payloads with no entries (comments/blank lines only);
 *   <li>payloads longer than {@link #MAX_LENGTH} characters;
 *   <li>a raw NUL character anywhere in the payload;
 *   <li>malformed {@code \\uXXXX} escapes;
 *   <li>duplicate keys;
 *   <li>keys or values containing CR/LF/NUL (or other C0 controls except tab/form-feed) after
 *       unescaping — catalog values can never legitimately contain line breaks (the write-side
 *       validators reject them on every path), so such a value is an injection attempt, not a
 *       schema-invalid value.
 * </ul>
 *
 * <p>Line endings ({@code LF}, {@code CRLF}, lone {@code CR}) are normalized before parsing; the
 * two-character escape sequences {@code \n} / {@code \r} in the text are unaffected by that
 * normalization and are rejected by the post-unescape check above.
 */
public final class ConfigurationCatalogPropertiesParser {

  /** Maximum accepted properties payload length in characters (1 MiB), mirrors the WebUI guard. */
  public static final int MAX_LENGTH = 1_048_576;

  private ConfigurationCatalogPropertiesParser() {}

  /**
   * Parse {@code text} and build the JSON-pipeline import request (current schema version, the
   * caller's {@code dryRun} flag passed through verbatim — {@code null} keeps the safe preview
   * default in {@link ConfigurationCatalogImportRequest#isDryRunEnabled()}).
   *
   * @param text the raw {@code .properties} payload
   * @param dryRun {@code true}/null for a preview-only diff, {@code false} to apply after review
   * @return the import request whose entries carry the parsed proposed values
   * @throws IllegalArgumentException on any malformed payload (see class Javadoc); messages never
   *     contain payload values
   */
  public static ConfigurationCatalogImportRequest toImportRequest(String text, Boolean dryRun) {
    return toImportRequest(text, dryRun, null);
  }

  /**
   * As {@link #toImportRequest(String, Boolean)} plus the selective-apply key filter (#9703):
   * {@code selectedKeys} is carried verbatim (defensively copied) onto the request — {@code
   * null} keeps the legacy all-or-nothing apply, a non-null list (possibly empty) applies only
   * those payload keys. Blank/duplicate/absent-from-payload validation stays downstream in the
   * adaptor, which owns the payload-key set.
   *
   * @param text the raw {@code .properties} payload
   * @param dryRun {@code true}/null for a preview-only diff, {@code false} to apply after review
   * @param selectedKeys optional explicit key selection; {@code null} = legacy all-or-nothing
   * @return the import request whose entries carry the parsed proposed values
   * @throws IllegalArgumentException on any malformed payload (see class Javadoc); messages never
   *     contain payload values
   */
  public static ConfigurationCatalogImportRequest toImportRequest(
      String text, Boolean dryRun, List<String> selectedKeys) {
    return toImportRequest(text, dryRun, selectedKeys, null);
  }

  /**
   * As {@link #toImportRequest(String, Boolean, List)} plus the optional per-key
   * optimistic-concurrency expectations (#9905): {@code expectedTokens} (key to preview
   * concurrency token) is carried verbatim (defensively copied) onto the request so an apply
   * rejects a stale preview with HTTP 409. {@code null} keeps the legacy unconditional apply.
   *
   * @param text the raw {@code .properties} payload
   * @param dryRun {@code true}/null for a preview-only diff, {@code false} to apply after review
   * @param selectedKeys optional explicit key selection; {@code null} = legacy all-or-nothing
   * @param expectedTokens optional per-key concurrency expectations; {@code null} = no check
   * @return the import request whose entries carry the parsed proposed values
   * @throws IllegalArgumentException on any malformed payload (see class Javadoc); messages never
   *     contain payload values
   */
  public static ConfigurationCatalogImportRequest toImportRequest(
      String text,
      Boolean dryRun,
      List<String> selectedKeys,
      java.util.Map<String, String> expectedTokens) {
    ConfigurationCatalogImportRequest request = new ConfigurationCatalogImportRequest();
    request.setSchemaVersion(ConfigurationCatalogExport.SCHEMA_VERSION);
    request.setDryRun(dryRun);
    request.setSelectedKeys(selectedKeys == null ? null : new ArrayList<>(selectedKeys));
    request.setExpectedTokens(
        expectedTokens == null ? null : new java.util.LinkedHashMap<>(expectedTokens));
    request.setEntries(parse(text));
    return request;
  }

  /**
   * Parse {@code text} into import entries (one per key, in file order; each entry's {@code
   * currentValue} is the proposed value, mirroring the JSON import DTO contract).
   *
   * @param text the raw {@code .properties} payload
   * @return the parsed entries, never empty
   * @throws IllegalArgumentException on any malformed payload (see class Javadoc)
   */
  public static List<ConfigurationCatalogEntry> parse(String text) {
    if (text == null) {
      throw new IllegalArgumentException("Properties import payload is required");
    }
    if (text.length() > MAX_LENGTH) {
      throw new IllegalArgumentException(
          "Properties import payload exceeds the maximum size of " + MAX_LENGTH + " characters");
    }
    if (text.indexOf('\0') >= 0) {
      throw new IllegalArgumentException("Properties import payload must not contain NUL");
    }
    String normalized = text.replace("\r\n", "\n").replace('\r', '\n');
    if (normalized.startsWith("\uFEFF")) {
      normalized = normalized.substring(1);
    }
    List<String> lines = splitLines(normalized);
    List<ConfigurationCatalogEntry> entries = new ArrayList<>();
    Set<String> seenKeys = new HashSet<>();
    int index = 0;
    while (index < lines.size()) {
      // Blank/comment lines are skipped BEFORE continuation joining (#9561 review): a comment
      // ending in a backslash must never swallow the following entry line into the comment.
      String first = stripLeadingWhitespace(lines.get(index));
      if (first.isEmpty() || first.charAt(0) == '#' || first.charAt(0) == '!') {
        index++;
        continue;
      }
      StringBuilder logical = new StringBuilder(lines.get(index++));
      // Backslash line continuation (Properties semantics): an odd number of trailing
      // backslashes joins the next physical line, whose leading whitespace is skipped.
      while (endsWithOddBackslashes(logical) && index < lines.size()) {
        logical.setLength(logical.length() - 1);
        logical.append(stripLeadingWhitespace(lines.get(index++)));
      }
      if (endsWithOddBackslashes(logical)) {
        // Continuation marker at end of payload (no following line): Properties.load drops it,
        // so a trailing single backslash at EOF must not leak into the value (#9561 review).
        logical.setLength(logical.length() - 1);
      }
      entries.add(parseEntry(stripLeadingWhitespace(logical.toString()), seenKeys));
    }
    if (entries.isEmpty()) {
      throw new IllegalArgumentException("Import payload must include entries");
    }
    return entries;
  }

  /** Split into physical lines on {@code \n} (line endings already normalized by the caller). */
  private static List<String> splitLines(String text) {
    List<String> lines = new ArrayList<>();
    int start = 0;
    for (int i = 0; i < text.length(); i++) {
      if (text.charAt(i) == '\n') {
        lines.add(text.substring(start, i));
        start = i + 1;
      }
    }
    lines.add(text.substring(start));
    return lines;
  }

  /** Parse one non-comment logical line into an import entry, rejecting duplicates and controls. */
  private static ConfigurationCatalogEntry parseEntry(String line, Set<String> seenKeys) {
    StringBuilder key = new StringBuilder();
    int pos = consumeKey(line, key);
    pos = skipSeparator(line, pos);
    String parsedKey = key.toString();
    String parsedValue = decodeValue(line, pos);
    if (parsedKey.isBlank()) {
      throw new IllegalArgumentException("Import entry is missing a key");
    }
    rejectControlChars(parsedKey);
    rejectControlChars(parsedValue);
    if (!seenKeys.add(parsedKey)) {
      throw new IllegalArgumentException(
          "Duplicate configuration key in import payload: '" + parsedKey + "'");
    }
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey(parsedKey);
    entry.setCurrentValue(parsedValue);
    return entry;
  }

  /**
   * Consume the key portion of {@code line} into {@code key}: characters up to the first
   * unescaped separator ({@code =}, {@code :}, or whitespace), decoding escapes. Returns the
   * index where the separator portion starts.
   */
  private static int consumeKey(String line, StringBuilder key) {
    int length = line.length();
    int pos = 0;
    boolean escaped = false;
    while (pos < length) {
      char c = line.charAt(pos);
      if (escaped) {
        pos = appendDecoded(key, line, pos - 1);
        escaped = false;
        continue;
      }
      if (c == '\\') {
        escaped = true;
        pos++;
        continue;
      }
      if (c == '=' || c == ':' || isPropertiesWhitespace(c)) {
        break;
      }
      key.append(c);
      pos++;
    }
    if (escaped) {
      // A lone trailing backslash in the key portion decodes to a literal backslash.
      key.append('\\');
    }
    return pos;
  }

  /**
   * Skip the separator portion starting at {@code pos} (whitespace, then at most one {@code =} or
   * {@code :}, then whitespace) and return the index where the value starts. Escaped leading
   * spaces in the value survive because the whitespace skip stops at the backslash and the value
   * decoder turns {@code "\ "} into a literal space.
   */
  private static int skipSeparator(String line, int pos) {
    int length = line.length();
    while (pos < length && isPropertiesWhitespace(line.charAt(pos))) {
      pos++;
    }
    if (pos < length && (line.charAt(pos) == '=' || line.charAt(pos) == ':')) {
      pos++;
      while (pos < length && isPropertiesWhitespace(line.charAt(pos))) {
        pos++;
      }
    }
    return pos;
  }

  /** Decode escapes in the value portion of {@code line} starting at {@code pos}. */
  private static String decodeValue(String line, int pos) {
    StringBuilder value = new StringBuilder();
    int length = line.length();
    while (pos < length) {
      char c = line.charAt(pos);
      if (c == '\\' && pos + 1 < length) {
        pos = appendDecoded(value, line, pos);
      } else {
        value.append(c);
        pos++;
      }
    }
    return value.toString();
  }

  /**
   * Decode the escape sequence starting at {@code line[start]} (a backslash) into {@code out} and
   * return the index just past the sequence. Supports the {@code Properties} escapes {@code \t},
   * {@code \r}, {@code \n}, {@code \f}, {@code \\}, and {@code \\uXXXX} (with repeated {@code u}
   * accepted, as in {@code Properties.load}); any other escaped character decodes to itself.
   * Malformed unicode escapes are rejected without echoing payload content.
   */
  private static int appendDecoded(StringBuilder out, String line, int start) {
    int pos = start + 1;
    if (pos >= line.length()) {
      out.append('\\');
      return pos;
    }
    char c = line.charAt(pos++);
    switch (c) {
      case 't':
        out.append('\t');
        break;
      case 'r':
        out.append('\r');
        break;
      case 'n':
        out.append('\n');
        break;
      case 'f':
        out.append('\f');
        break;
      case 'u':
        while (pos < line.length() && line.charAt(pos) == 'u') {
          pos++;
        }
        if (pos + 4 > line.length()) {
          throw new IllegalArgumentException(
              "Malformed \\uXXXX escape in properties import payload");
        }
        int codeUnit = 0;
        for (int i = 0; i < 4; i++) {
          int digit = Character.digit(line.charAt(pos++), 16);
          if (digit < 0) {
            throw new IllegalArgumentException(
                "Malformed \\uXXXX escape in properties import payload");
          }
          codeUnit = (codeUnit << 4) + digit;
        }
        out.append((char) codeUnit);
        break;
      default:
        out.append(c);
        break;
    }
    return pos;
  }

  /** Reject CR/LF/NUL and other C0 controls (except tab/form-feed) in a decoded key or value. */
  private static void rejectControlChars(String decoded) {
    for (int i = 0; i < decoded.length(); i++) {
      char c = decoded.charAt(i);
      if (c < 0x20 && c != '\t' && c != '\f') {
        throw new IllegalArgumentException(
            "Properties import payload contains a line-break or control character in a key or"
                + " value");
      }
    }
  }

  private static boolean endsWithOddBackslashes(CharSequence text) {
    int count = 0;
    for (int i = text.length() - 1; i >= 0 && text.charAt(i) == '\\'; i--) {
      count++;
    }
    return count % 2 == 1;
  }

  private static boolean isPropertiesWhitespace(char c) {
    return c == ' ' || c == '\t' || c == '\f';
  }

  private static String stripLeadingWhitespace(String line) {
    int pos = 0;
    while (pos < line.length() && isPropertiesWhitespace(line.charAt(pos))) {
      pos++;
    }
    return pos == 0 ? line : line.substring(pos);
  }
}
