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

import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Formats masked {@link ConfigurationCatalogEntry} lists for the redacted catalog download ({@code
 * GET /configcatalog/export}, #9558).
 *
 * <p>CSV follows {@link ConfigurationCatalogAuditExport} (RFC 4180 with OWASP spreadsheet
 * formula-injection neutralization, reusing that class's escaping so both downloads share one
 * policy). The {@code .properties} rendering follows the {@code java.util.Properties} text format
 * (loadable by {@code Properties.load}): keys and values are backslash-escaped so separators,
 * comment markers, leading spaces, control characters, and line breaks in a value can never
 * inject a new property or comment line, and non-ASCII characters are emitted as {@code \\uXXXX}
 * escapes. Comment lines carry only the export instant and each entry's source file, likewise
 * escaped onto a single line.
 *
 * <p>Secret values are defense-in-depth re-masked here: an entry flagged {@code secret} emits
 * {@code ********} for any non-empty current/default value (entries arrive already masked from
 * the adaptor, so this is normally a no-op) and an empty cell/line for an unset secret. The JSON
 * rendering remains the envelope object serialized by the resource (see {@code
 * ConfigurationCatalogResource#exportEntries}).
 */
public final class ConfigurationCatalogExportFormatter {

  /** {@code format=json} — envelope object, the pre-#9558 default. */
  public static final String FORMAT_JSON = "json";

  /** {@code format=csv} — RFC 4180 table. */
  public static final String FORMAT_CSV = "csv";

  /** {@code format=properties} — Java {@code .properties} text. */
  public static final String FORMAT_PROPERTIES = "properties";

  /** CSV column header order (stable for consumers; mirrors the entry wire fields). */
  public static final String[] CSV_HEADERS = {
    "key",
    "displayName",
    "description",
    "category",
    "sourceFile",
    "dataType",
    "currentValue",
    "defaultValue",
    "secret",
    "secretConfigured",
    "restartRequired",
    "visibility",
    "modifiedFromDefault",
    "pendingRestart",
    "readOnly"
  };

  private ConfigurationCatalogExportFormatter() {}

  /** Normalize the {@code format} query value; blank/null defaults to json, else 400-bound. */
  public static String normalizeFormat(String format) {
    if (format == null || format.isBlank()) {
      return FORMAT_JSON;
    }
    String normalized = format.trim().toLowerCase(Locale.ROOT);
    if (FORMAT_JSON.equals(normalized)
        || FORMAT_CSV.equals(normalized)
        || FORMAT_PROPERTIES.equals(normalized)) {
      return normalized;
    }
    throw new IllegalArgumentException("format must be json, csv, or properties");
  }

  /** Serialize entries as RFC 4180 CSV with a header row and formula-injection neutralization. */
  public static String toCsv(List<ConfigurationCatalogEntry> entries) {
    Objects.requireNonNull(entries, "entries");
    StringBuilder sb = new StringBuilder(Math.max(256, entries.size() * 192));
    appendCsvRow(sb, CSV_HEADERS);
    for (ConfigurationCatalogEntry entry : entries) {
      if (entry == null) {
        continue;
      }
      appendCsvRow(
          sb,
          new String[] {
            nullToEmpty(entry.getKey()),
            nullToEmpty(entry.getDisplayName()),
            nullToEmpty(entry.getDescription()),
            nullToEmpty(entry.getCategory()),
            nullToEmpty(entry.getSourceFile()),
            nullToEmpty(entry.getDataType()),
            maskedValue(entry, entry.getCurrentValue()),
            maskedValue(entry, entry.getDefaultValue()),
            boolToString(entry.getSecret()),
            boolToString(entry.getSecretConfigured()),
            boolToString(entry.getRestartRequired()),
            nullToEmpty(entry.getVisibility()),
            boolToString(entry.getModifiedFromDefault()),
            boolToString(entry.getPendingRestart()),
            boolToString(entry.getReadOnly())
          });
    }
    return sb.toString();
  }

  /**
   * Serialize the export envelope as {@code .properties} text: a two-line redacted-export comment
   * header, then one {@code key=value} line per entry in envelope order, preceded by a comment
   * naming the entry's source file when present. Blank keys are skipped (a properties line needs
   * a key); a null current value renders as an empty value.
   */
  public static String toProperties(ConfigurationCatalogExport export) {
    Objects.requireNonNull(export, "export");
    List<ConfigurationCatalogEntry> entries =
        export.getEntries() == null ? List.of() : export.getEntries();
    StringBuilder sb = new StringBuilder(Math.max(256, entries.size() * 96));
    sb.append("# Redacted configuration catalog export\n");
    if (export.getExportedAt() != null && !export.getExportedAt().isBlank()) {
      sb.append("# exportedAt: ").append(escapeComment(export.getExportedAt())).append('\n');
    }
    String lastSourceFile = null;
    for (ConfigurationCatalogEntry entry : entries) {
      if (entry == null || entry.getKey() == null || entry.getKey().isBlank()) {
        continue;
      }
      String sourceFile = entry.getSourceFile();
      if (sourceFile != null && !sourceFile.isBlank() && !sourceFile.equals(lastSourceFile)) {
        sb.append("# sourceFile: ").append(escapeComment(sourceFile)).append('\n');
        lastSourceFile = sourceFile;
      }
      sb.append(escapePropertiesKey(entry.getKey()));
      sb.append('=');
      sb.append(escapePropertiesValue(maskedValue(entry, entry.getCurrentValue())));
      sb.append('\n');
    }
    // An all-blank export is header-only and still parses to an empty Properties.
    return sb.toString();
  }

  /**
   * Escape a properties key per {@code java.util.Properties.load} rules: backslash, space, {@code
   * =}, {@code :}, {@code #}, and {@code !} are escaped anywhere in the key; tab/newline/CR/FF
   * become their letter escapes; other control and non-ASCII characters become {@code \\uXXXX}.
   */
  static String escapePropertiesKey(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    StringBuilder sb = new StringBuilder(value.length() + 8);
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      switch (c) {
        case '\\':
          sb.append("\\\\");
          break;
        case ' ':
          sb.append("\\ ");
          break;
        case '=':
          sb.append("\\=");
          break;
        case ':':
          sb.append("\\:");
          break;
        case '#':
          sb.append("\\#");
          break;
        case '!':
          sb.append("\\!");
          break;
        case '\t':
          sb.append("\\t");
          break;
        case '\n':
          sb.append("\\n");
          break;
        case '\r':
          sb.append("\\r");
          break;
        case '\f':
          sb.append("\\f");
          break;
        default:
          appendUnicodeOrChar(sb, c);
      }
    }
    return sb.toString();
  }

  /**
   * Escape a properties value: backslash and control characters are escaped anywhere, leading
   * spaces (and a leading {@code #}/{@code !}) are escaped so the value cannot be trimmed into or
   * mistaken for a comment, and non-ASCII becomes {@code \\uXXXX}. Separators {@code =}/{@code :}
   * mid-value need no escape (the first unescaped {@code =} already ended the key).
   */
  static String escapePropertiesValue(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    StringBuilder sb = new StringBuilder(value.length() + 8);
    boolean leading = true;
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      switch (c) {
        case '\\':
          sb.append("\\\\");
          leading = false;
          break;
        case '\t':
          sb.append("\\t");
          leading = false;
          break;
        case '\n':
          sb.append("\\n");
          leading = false;
          break;
        case '\r':
          sb.append("\\r");
          leading = false;
          break;
        case '\f':
          sb.append("\\f");
          leading = false;
          break;
        case ' ':
          if (leading) {
            sb.append("\\ ");
          } else {
            sb.append(' ');
          }
          break;
        case '#':
        case '!':
          if (leading) {
            sb.append('\\');
          }
          sb.append(c);
          leading = false;
          break;
        default:
          appendUnicodeOrChar(sb, c);
          leading = false;
      }
    }
    return sb.toString();
  }

  /** Keep a comment value on one line: CR/LF flatten to spaces, backslash/non-ASCII escaped. */
  static String escapeComment(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    StringBuilder sb = new StringBuilder(value.length() + 8);
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c == '\n' || c == '\r') {
        sb.append(' ');
      } else if (c == '\\') {
        sb.append("\\\\");
      } else {
        appendUnicodeOrChar(sb, c);
      }
    }
    return sb.toString();
  }

  private static void appendUnicodeOrChar(StringBuilder sb, char c) {
    if (c < 0x20 || c > 0x7e) {
      sb.append("\\u");
      String hex = Integer.toHexString(c).toUpperCase(Locale.ROOT);
      for (int pad = hex.length(); pad < 4; pad++) {
        sb.append('0');
      }
      sb.append(hex);
    } else {
      sb.append(c);
    }
  }

  private static void appendCsvRow(StringBuilder sb, String[] fields) {
    for (int i = 0; i < fields.length; i++) {
      if (i > 0) {
        sb.append(',');
      }
      sb.append(ConfigurationCatalogAuditExport.escapeCsvField(fields[i]));
    }
    sb.append("\r\n");
  }

  /** Defense-in-depth re-masking: a flagged secret never emits a raw value (#9558). */
  private static String maskedValue(ConfigurationCatalogEntry entry, String value) {
    if (Boolean.TRUE.equals(entry.getSecret()) && value != null && !value.isEmpty()) {
      return ConfigurationCatalogEntry.MASKED_VALUE;
    }
    return nullToEmpty(value);
  }

  private static String boolToString(Boolean value) {
    return value == null ? "" : value.toString();
  }

  private static String nullToEmpty(String s) {
    return s == null ? "" : s;
  }
}
