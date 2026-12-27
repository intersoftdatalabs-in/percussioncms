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
import tools.jackson.core.JacksonException;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Formats masked {@link ConfigurationCatalogAuditEntry} lists for the redacted audit-history
 * download ({@code GET /configcatalog/audit/export}, #9269).
 *
 * <p>CSV is RFC 4180 (comma-separated, double-quote escaping, CRLF record separators) hardened
 * against spreadsheet formula injection: per the OWASP CSV-injection guidance, any field whose
 * first non-space character is {@code =}, {@code +}, {@code -}, {@code @}, a tab, or a carriage
 * return is prefixed with a single quote ({@code '}) <em>before</em> quoting, which spreadsheet
 * applications treat as a text marker — quoting alone does not stop a value such as {@code
 * =cmd|' /C calc'!A0} from executing on open. The trade-off (shared with the WebUI {@code
 * csvFormula} helper) is that plain leading-dash values such as {@code -5} export as text.
 *
 * <p>JSON is a root array of entry objects in the same field order as the CSV columns, with
 * {@code null} fields omitted and {@code restartRequired} emitted as a real boolean. Entries
 * arrive already secret-masked from the adaptor; this formatter never invents values.
 */
public final class ConfigurationCatalogAuditExport {

  /** CSV column header order (stable for consumers; mirrors {@link ConfigurationCatalogAuditEntry}). */
  public static final String[] CSV_HEADERS = {
    "timestamp",
    "key",
    "action",
    "actor",
    "sourceFile",
    "oldValueMasked",
    "newValueMasked",
    "restartRequired",
    "backupFileName"
  };

  private static final JsonMapper JSON =
      JsonMapper.builder().disable(SerializationFeature.WRAP_ROOT_VALUE).build();

  private ConfigurationCatalogAuditExport() {}

  /** Normalize the {@code format} query value to {@code csv} or {@code json}; blank defaults to json. */
  public static String normalizeFormat(String format) {
    if (format == null || format.isBlank()) {
      return "json";
    }
    String normalized = format.trim().toLowerCase(Locale.ROOT);
    if ("csv".equals(normalized) || "json".equals(normalized)) {
      return normalized;
    }
    throw new IllegalArgumentException("format must be csv or json");
  }

  /** Serialize entries as RFC 4180 CSV with a header row and formula-injection neutralization. */
  public static String toCsv(List<ConfigurationCatalogAuditEntry> entries) {
    Objects.requireNonNull(entries, "entries");
    StringBuilder sb = new StringBuilder(Math.max(256, entries.size() * 128));
    appendCsvRow(sb, CSV_HEADERS);
    for (ConfigurationCatalogAuditEntry entry : entries) {
      if (entry == null) {
        continue;
      }
      appendCsvRow(
          sb,
          new String[] {
            nullToEmpty(entry.getTimestamp()),
            nullToEmpty(entry.getKey()),
            nullToEmpty(entry.getAction()),
            nullToEmpty(entry.getActor()),
            nullToEmpty(entry.getSourceFile()),
            nullToEmpty(entry.getOldValueMasked()),
            nullToEmpty(entry.getNewValueMasked()),
            entry.getRestartRequired() == null ? "" : entry.getRestartRequired().toString(),
            nullToEmpty(entry.getBackupFileName())
          });
    }
    return sb.toString();
  }

  /** Serialize entries as a JSON array string with stable field order and nulls omitted. */
  public static String toJson(List<ConfigurationCatalogAuditEntry> entries) {
    Objects.requireNonNull(entries, "entries");
    ArrayNode array = JSON.createArrayNode();
    for (ConfigurationCatalogAuditEntry entry : entries) {
      if (entry == null) {
        continue;
      }
      ObjectNode node = JSON.createObjectNode();
      putIfPresent(node, "timestamp", entry.getTimestamp());
      putIfPresent(node, "key", entry.getKey());
      putIfPresent(node, "action", entry.getAction());
      putIfPresent(node, "actor", entry.getActor());
      putIfPresent(node, "sourceFile", entry.getSourceFile());
      putIfPresent(node, "oldValueMasked", entry.getOldValueMasked());
      putIfPresent(node, "newValueMasked", entry.getNewValueMasked());
      if (entry.getRestartRequired() != null) {
        node.put("restartRequired", entry.getRestartRequired());
      }
      putIfPresent(node, "backupFileName", entry.getBackupFileName());
      array.add(node);
    }
    try {
      return JSON.writeValueAsString(array);
    } catch (JacksonException e) {
      throw new IllegalStateException("Failed to serialize audit history export as JSON", e);
    }
  }

  /**
   * Escape one CSV field: neutralize a leading spreadsheet-formula trigger with a {@code '}
   * text marker first, then apply RFC 4180 quoting when the value contains a comma, quote, or
   * line break.
   */
  static String escapeCsvField(String value) {
    if (value == null || value.isEmpty()) {
      return "";
    }
    String neutralized = neutralizeFormula(value);
    boolean needsQuotes =
        neutralized.indexOf(',') >= 0
            || neutralized.indexOf('"') >= 0
            || neutralized.indexOf('\n') >= 0
            || neutralized.indexOf('\r') >= 0;
    if (!needsQuotes) {
      return neutralized;
    }
    return "\"" + neutralized.replace("\"", "\"\"") + "\"";
  }

  /**
   * Prefix a single-quote text marker when the first non-space character can start a spreadsheet
   * formula or DDE command ({@code =}, {@code +}, {@code -}, {@code @}, tab, carriage return).
   * A tab/CR anywhere in the leading run counts, since spreadsheets trim leading whitespace
   * before evaluating the cell.
   */
  static String neutralizeFormula(String value) {
    int i = 0;
    while (i < value.length()) {
      char c = value.charAt(i);
      if (c == '\t' || c == '\r') {
        return "'" + value;
      }
      if (c == ' ') {
        i++;
        continue;
      }
      if (c == '=' || c == '+' || c == '-' || c == '@') {
        return "'" + value;
      }
      return value;
    }
    return value;
  }

  private static void appendCsvRow(StringBuilder sb, String[] fields) {
    for (int i = 0; i < fields.length; i++) {
      if (i > 0) {
        sb.append(',');
      }
      sb.append(escapeCsvField(fields[i]));
    }
    sb.append("\r\n");
  }

  private static void putIfPresent(ObjectNode node, String field, String value) {
    if (value != null) {
      node.put(field, value);
    }
  }

  private static String nullToEmpty(String s) {
    return s == null ? "" : s;
  }
}
