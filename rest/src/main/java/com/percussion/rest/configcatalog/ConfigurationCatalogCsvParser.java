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

package com.percussion.rest.configcatalog;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Safe RFC 4180 CSV parser for configuration catalog import (#9907, child of #9029).
 *
 * <p>Parses the table form emitted by a redacted CSV export ({@code GET /export?format=csv},
 * #9558) — a header row plus one record per entry — into the same {@link
 * ConfigurationCatalogImportRequest} entries the JSON and {@code .properties} imports accept, so a
 * CSV payload feeds the exact dry-run diff, schema validation, masked-secret skip, backup, audit,
 * and rollback pipeline as a JSON payload ({@link IConfigurationCatalogAdaptor#importEntries}).
 * Unknown keys and read-only keys are deliberately not rejected here: they become typed diff rows
 * ({@code UNKNOWN_KEY} / {@code INVALID}) downstream, exactly as on the JSON path. Typed value
 * validation (integer ranges, enums, cross-key rules) likewise stays downstream; this parser owns
 * CSV structure only.
 *
 * <p>Contract:
 *
 * <ul>
 *   <li>The first non-blank record is the header row. Column order is irrelevant: columns are
 *       resolved by (trimmed, case-insensitive) name and {@code key} plus {@code currentValue}
 *       are required exactly once each; additional columns (the remaining export columns, or
 *       future ones) are parsed — so quoted commas/newlines in e.g. a description cannot corrupt
 *       record boundaries — and then ignored. Blank or duplicate header names are malformed.
 *   <li>Every data record must carry exactly as many fields as the header row.
 *   <li>Quoting follows RFC 4180: a field starting with {@code "} is quoted, {@code ""} inside it
 *       is a literal quote, and embedded commas and line breaks stay inside the field. After a
 *       closing quote only a comma, a record separator, or end-of-payload may follow. An
 *       unterminated quoted field is malformed, and a {@code "} anywhere in an unquoted field
 *       (mid-field, trailing, or after leading spaces) is malformed - quotes are only legal as
 *       field delimiters or doubled inside a quoted field (#9941). Record separators are CRLF,
 *       LF, or lone CR outside quotes; a trailing separator creates no phantom record and blank
 *       lines are skipped.
 *   <li>Spreadsheet formula neutralization is reversed for the columns this parser consumes
 *       ({@code key} and {@code currentValue}): the CSV export prefixes a value whose first
 *       non-space character is {@code =}, {@code +}, {@code -}, {@code @}, a tab, or CR with a
 *       single-quote text marker ({@link ConfigurationCatalogAuditExport}); one leading marker
 *       on such a value is stripped so an exported value round-trips byte-for-byte. The inherent
 *       ambiguity of that marker (a hand-written value literally starting {@code '=...}) is the
 *       mirror of the export-side trade-off and is confined to formula-shaped values.
 *   <li>Keys are trimmed (catalog keys never carry surrounding whitespace); values are otherwise
 *       preserved verbatim. Error messages never echo payload content.
 * </ul>
 *
 * <p>Malformed payloads fail with {@link IllegalArgumentException} (mapped to HTTP 400 by the
 * resource):
 *
 * <ul>
 *   <li>null/blank payloads, payloads with no data records, and payloads whose first record is
 *       not a header row carrying {@code key} and {@code currentValue};
 *   <li>payloads longer than {@link #MAX_LENGTH} characters;
 *   <li>a raw NUL character anywhere in the payload;
 *   <li>unterminated quoted fields, quotes inside unquoted fields, characters after a closing
 *       quote, and records whose field
 *       count differs from the header row;
 *   <li>duplicate keys;
 *   <li>(NUL is the one hard character rejection: it can never appear in a catalog key or value
 *       on any path.) Line breaks inside quoted fields are legal RFC 4180 structure — real
 *       exported values can contain them (e.g. multi-line SQL function bodies in config.xml) —
 *       so, exactly as on the JSON path, a key/value carrying one is handed to the typed
 *       validators downstream, which report it per row (typically {@code INVALID}, or {@code
 *       UNCHANGED} when a read-only value is merely restated) instead of failing the whole
 *       payload. Quoting is what makes this safe: an embedded line break can never smuggle a
 *       new record or a new entry past the parser.
 * </ul>
 */
public final class ConfigurationCatalogCsvParser {

  /** Maximum accepted CSV payload length in characters (1 MiB), mirrors the properties guard. */
  public static final int MAX_LENGTH = 1_048_576;

  private static final String COLUMN_KEY = "key";
  private static final String COLUMN_CURRENT_VALUE = "currentvalue";

  private ConfigurationCatalogCsvParser() {}

  /**
   * Parse {@code text} and build the JSON-pipeline import request (current schema version, the
   * caller's {@code dryRun} flag passed through verbatim — {@code null} keeps the safe preview
   * default in {@link ConfigurationCatalogImportRequest#isDryRunEnabled()}).
   *
   * @param text the raw {@code text/csv} payload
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
   * {@code selectedKeys} is carried verbatim (defensively copied) onto the request — {@code null}
   * keeps the legacy all-or-nothing apply, a non-null list (possibly empty) applies only those
   * payload keys. Blank/duplicate/absent-from-payload validation stays downstream in the adaptor,
   * which owns the payload-key set.
   *
   * @param text the raw {@code text/csv} payload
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
   * optimistic-concurrency expectations (#9905 follow-up, mirroring the .properties parser):
   * {@code expectedTokens} (key to preview concurrency token) is carried verbatim (defensively
   * copied) onto the request so an apply rejects a stale preview with HTTP 409. {@code null}
   * keeps the legacy unconditional apply.
   *
   * @param text the raw {@code text/csv} payload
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
   * @param text the raw {@code text/csv} payload
   * @return the parsed entries, never empty
   * @throws IllegalArgumentException on any malformed payload (see class Javadoc)
   */
  public static List<ConfigurationCatalogEntry> parse(String text) {
    if (text == null) {
      throw new IllegalArgumentException("CSV import payload is required");
    }
    if (text.length() > MAX_LENGTH) {
      throw new IllegalArgumentException(
          "CSV import payload exceeds the maximum size of " + MAX_LENGTH + " characters");
    }
    if (text.indexOf('\0') >= 0) {
      throw new IllegalArgumentException("CSV import payload must not contain NUL");
    }
    String payload = text.startsWith("\uFEFF") ? text.substring(1) : text;
    List<List<String>> records = parseRecords(payload);
    if (records.isEmpty()) {
      throw new IllegalArgumentException("Import payload must include entries");
    }
    validateHeaderRow(records.get(0));
    int keyIndex = columnIndex(records.get(0), COLUMN_KEY);
    int valueIndex = columnIndex(records.get(0), COLUMN_CURRENT_VALUE);
    if (keyIndex < 0 || valueIndex < 0) {
      throw new IllegalArgumentException(
          "CSV import payload must start with a header row containing key and currentValue");
    }
    int fieldCount = records.get(0).size();
    List<ConfigurationCatalogEntry> entries = new ArrayList<>();
    Set<String> seenKeys = new HashSet<>();
    for (int r = 1; r < records.size(); r++) {
      List<String> record = records.get(r);
      if (record.size() != fieldCount) {
        throw new IllegalArgumentException(
            "CSV import record "
                + (r + 1)
                + " has "
                + record.size()
                + " field(s) but the header row has "
                + fieldCount);
      }
      entries.add(parseEntry(record, keyIndex, valueIndex, seenKeys, r + 1));
    }
    if (entries.isEmpty()) {
      throw new IllegalArgumentException("Import payload must include entries");
    }
    return entries;
  }

  /** Reject blank or duplicate (trimmed, case-insensitive) header names. */
  private static void validateHeaderRow(List<String> header) {
    Set<String> seen = new HashSet<>();
    for (String cell : header) {
      String name = cell.trim().toLowerCase(Locale.ROOT);
      if (name.isEmpty()) {
        throw new IllegalArgumentException("CSV import header row contains a blank column name");
      }
      if (!seen.add(name)) {
        throw new IllegalArgumentException(
            "CSV import header row repeats the '" + name + "' column");
      }
    }
  }

  /**
   * Resolve one required column by trimmed, case-insensitive header name; -1 when absent.
   * Duplicate header names are already rejected by {@link #validateHeaderRow} before this runs,
   * so the first match is the only match (agy review #9907).
   */
  private static int columnIndex(List<String> header, String column) {
    for (int i = 0; i < header.size(); i++) {
      if (column.equals(header.get(i).trim().toLowerCase(Locale.ROOT))) {
        return i;
      }
    }
    return -1;
  }

  /** Build one import entry from a data record, rejecting blanks, duplicates, and controls. */
  private static ConfigurationCatalogEntry parseEntry(
      List<String> record, int keyIndex, int valueIndex, Set<String> seenKeys, int recordNumber) {
    String parsedKey = unNeutralizeFormula(record.get(keyIndex)).trim();
    String parsedValue = unNeutralizeFormula(record.get(valueIndex));
    if (parsedKey.isEmpty()) {
      throw new IllegalArgumentException("CSV import record " + recordNumber + " is missing a key");
    }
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
   * Reverse the export-side formula neutralization ({@link
   * ConfigurationCatalogAuditExport#neutralizeFormula}): when the value starts with the {@code '}
   * text marker immediately followed by the span the export would have neutralized (optional
   * spaces, then {@code =}/{@code +}/{@code -}/{@code @}, or a leading tab/CR run), strip exactly
   * that one marker. Any other value — including one merely starting with a quote — is returned
   * verbatim.
   */
  static String unNeutralizeFormula(String value) {
    if (value == null || value.length() < 2 || value.charAt(0) != '\'') {
      return value;
    }
    int i = 1;
    while (i < value.length()) {
      char c = value.charAt(i);
      if (c == '\t' || c == '\r') {
        return value.substring(1);
      }
      if (c == ' ') {
        i++;
        continue;
      }
      if (c == '=' || c == '+' || c == '-' || c == '@') {
        return value.substring(1);
      }
      return value;
    }
    return value;
  }

  /**
   * Split the payload into records of fields per RFC 4180. Blank lines (a record holding a single
   * empty field as produced by an empty line) are skipped; a trailing record separator does not
   * produce a final empty record.
   */
  private static List<List<String>> parseRecords(String payload) {
    List<List<String>> records = new ArrayList<>();
    int[] pos = {0};
    int length = payload.length();
    while (pos[0] < length) {
      List<String> record = parseRecord(payload, pos);
      if (record.size() == 1 && record.get(0).isEmpty()) {
        continue;
      }
      records.add(record);
    }
    return records;
  }

  /** Parse one record starting at {@code pos}; advances {@code pos} past its separator. */
  private static List<String> parseRecord(String payload, int[] pos) {
    List<String> fields = new ArrayList<>();
    int length = payload.length();
    while (true) {
      fields.add(parseField(payload, pos));
      if (pos[0] >= length) {
        return fields;
      }
      char c = payload.charAt(pos[0]);
      if (c == ',') {
        pos[0]++;
        if (pos[0] >= length) {
          // Trailing comma at end of payload: a final empty field, no separator after it.
          fields.add("");
          return fields;
        }
        continue;
      }
      if (c == '\r' || c == '\n') {
        consumeRecordSeparator(payload, pos);
        return fields;
      }
      // parseField stops only at a comma, a separator, or end-of-payload (quoted fields reject
      // anything else themselves), so this is unreachable defensive coding.
      throw new IllegalArgumentException("Malformed CSV import payload");
    }
  }

  /** Parse one field starting at {@code pos}; stops at a comma, record separator, or EOF. */
  private static String parseField(String payload, int[] pos) {
    int length = payload.length();
    if (pos[0] < length && payload.charAt(pos[0]) == '"') {
      return parseQuotedField(payload, pos);
    }
    StringBuilder field = new StringBuilder();
    while (pos[0] < length) {
      char c = payload.charAt(pos[0]);
      if (c == ',' || c == '\r' || c == '\n') {
        break;
      }
      // Strict RFC 4180 (#9941): a quote is legal only as the opening delimiter of a quoted
      // field or doubled inside one. A stray quote in unquoted content (mid-field, trailing,
      // or after leading spaces) is malformed - reject it payload-free like other bad quoting
      // instead of letting it persist downstream as a value character.
      if (c == '"') {
        throw new IllegalArgumentException(
            "Malformed CSV import payload: double quote in unquoted field");
      }
      field.append(c);
      pos[0]++;
    }
    return field.toString();
  }

  /** Parse a quoted field ({@code ""} is an escaped quote); strict about what may follow it. */
  private static String parseQuotedField(String payload, int[] pos) {
    int length = payload.length();
    pos[0]++; // opening quote
    StringBuilder field = new StringBuilder();
    while (true) {
      if (pos[0] >= length) {
        throw new IllegalArgumentException("Unterminated quoted field in CSV import payload");
      }
      char c = payload.charAt(pos[0]);
      if (c == '"') {
        if (pos[0] + 1 < length && payload.charAt(pos[0] + 1) == '"') {
          field.append('"');
          pos[0] += 2;
          continue;
        }
        pos[0]++; // closing quote
        break;
      }
      field.append(c);
      pos[0]++;
    }
    if (pos[0] < length) {
      char next = payload.charAt(pos[0]);
      if (next != ',' && next != '\r' && next != '\n') {
        throw new IllegalArgumentException(
            "Malformed quoted field in CSV import payload: unexpected character after closing"
                + " quote");
      }
    }
    return field.toString();
  }

  /** Consume one record separator (CRLF counts as one) at {@code pos}. */
  private static void consumeRecordSeparator(String payload, int[] pos) {
    if (payload.charAt(pos[0]) == '\r'
        && pos[0] + 1 < payload.length()
        && payload.charAt(pos[0] + 1) == '\n') {
      pos[0] += 2;
    } else {
      pos[0]++;
    }
  }
}
