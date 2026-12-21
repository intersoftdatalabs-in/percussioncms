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

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Parser and row mapper for the CSV reports produced by the asset REST endpoints ({@code
 * /rest/assets/reports/*}) and posted back to the bulk-update endpoints.
 *
 * <p>Handles RFC 4180 quoting (embedded commas, escaped double quotes, embedded newlines), CRLF /
 * LF / CR row endings, and a UTF-8 byte-order mark on the header row. Fields are matched by header
 * label, so image and file report layouts share the same update path.
 */
final class AssetBulkUpdateCsv {

  static final String ACTION_UPDATE = "UPDATE";
  static final String ACTION_SKIP = "SKIP";
  static final String ACTION_IGNORE = "IGNORE";
  static final String ACTION_NOOP = "NOOP";

  private static final String GUID = "GUID";
  private static final String CONTENT_ID = "CONTENTID";
  private static final String ALT_TEXT = "ALT TEXT";
  private static final String TITLE = "TITLE";
  private static final String LINK_TITLE = "LINK TITLE";
  private static final String BULK_ACTION = "BULK ACTION";

  private AssetBulkUpdateCsv() {}

  /**
   * One data row projected onto the asset fields this adaptor can update. A {@code null} field
   * value means the corresponding report column was not present in the header.
   */
  record Row(
      int recordNumber,
      String guid,
      String altText,
      String title,
      String linkTitle,
      String action) {}

  /**
   * Parses the uploaded report CSV. Structural problems throw {@link IllegalArgumentException}
   * with a user-facing message (mapped to HTTP 400 by the adaptor).
   */
  static List<Row> parse(String content) {
    List<List<String>> records = parseRecords(content);
    if (records.isEmpty()) {
      throw new IllegalArgumentException("CSV upload is empty");
    }
    Map<String, Integer> columns = indexHeader(records.get(0));
    Integer guidCol = columns.containsKey(GUID) ? columns.get(GUID) : columns.get(CONTENT_ID);
    if (guidCol == null) {
      throw new IllegalArgumentException("CSV header is missing a GUID (or CONTENTID) column");
    }
    Integer altCol = columns.get(ALT_TEXT);
    Integer titleCol = columns.get(TITLE);
    Integer linkCol = columns.get(LINK_TITLE);
    if (altCol == null && titleCol == null && linkCol == null) {
      throw new IllegalArgumentException(
          "CSV header has no editable columns (expected ALT TEXT, TITLE, or LINK TITLE)");
    }
    Integer actionCol = columns.get(BULK_ACTION);
    List<Row> rows = new ArrayList<>();
    for (int i = 1; i < records.size(); i++) {
      List<String> cells = records.get(i);
      if (isBlankRecord(cells)) {
        continue;
      }
      int recordNumber = i + 1;
      String guid = cell(cells, guidCol).trim();
      if (guid.isEmpty()) {
        throw new IllegalArgumentException("Row " + recordNumber + ": missing asset GUID");
      }
      String action = actionCol == null ? "" : cell(cells, actionCol).trim();
      validateAction(recordNumber, action);
      rows.add(
          new Row(
              recordNumber,
              guid,
              optionalCell(cells, altCol),
              optionalCell(cells, titleCol),
              optionalCell(cells, linkCol),
              action));
    }
    if (rows.isEmpty()) {
      throw new IllegalArgumentException("CSV upload contains no data rows");
    }
    return rows;
  }

  private static void validateAction(int recordNumber, String action) {
    if (action.isEmpty()
        || ACTION_UPDATE.equalsIgnoreCase(action)
        || ACTION_SKIP.equalsIgnoreCase(action)
        || ACTION_IGNORE.equalsIgnoreCase(action)
        || ACTION_NOOP.equalsIgnoreCase(action)) {
      return;
    }
    throw new IllegalArgumentException(
        "Row " + recordNumber + ": unsupported BULK ACTION '" + action + "'");
  }

  private static Map<String, Integer> indexHeader(List<String> header) {
    Map<String, Integer> columns = new HashMap<>();
    for (int i = 0; i < header.size(); i++) {
      String name = normalizeHeader(header.get(i));
      if (!name.isEmpty()) {
        columns.putIfAbsent(name, i);
      }
    }
    return columns;
  }

  private static String normalizeHeader(String value) {
    if (value == null) {
      return "";
    }
    String normalized = value.trim().toUpperCase(Locale.ROOT);
    if (!normalized.isEmpty() && normalized.charAt(0) == '\uFEFF') {
      normalized = normalized.substring(1).trim();
    }
    return normalized;
  }

  private static boolean isBlankRecord(List<String> cells) {
    for (String cell : cells) {
      if (!cell.isBlank()) {
        return false;
      }
    }
    return true;
  }

  private static String cell(List<String> cells, int index) {
    return index < cells.size() ? cells.get(index) : "";
  }

  private static String optionalCell(List<String> cells, Integer index) {
    return index == null ? null : cell(cells, index);
  }

  private static List<List<String>> parseRecords(String content) {
    if (content == null || content.isEmpty()) {
      return new ArrayList<>();
    }
    String text = content.charAt(0) == '\uFEFF' ? content.substring(1) : content;
    CsvReaderState state = new CsvReaderState(text);
    while (state.hasNext()) {
      state.consume();
    }
    if (state.inQuotes) {
      throw new IllegalArgumentException("CSV upload has an unterminated quoted field");
    }
    state.finish();
    return state.records;
  }

  /** Small mutable state machine for RFC 4180 record parsing. */
  private static final class CsvReaderState {
    private final String text;
    private final List<List<String>> records = new ArrayList<>();
    private final StringBuilder field = new StringBuilder();
    private List<String> record = new ArrayList<>();
    private int index;
    private boolean inQuotes;
    private boolean fieldStarted;

    CsvReaderState(String text) {
      this.text = text;
    }

    boolean hasNext() {
      return index < text.length();
    }

    void consume() {
      char ch = text.charAt(index);
      if (inQuotes) {
        consumeQuoted(ch);
        return;
      }
      if (ch == '"') {
        if (field.length() == 0 && !fieldStarted) {
          inQuotes = true;
          fieldStarted = true;
          index++;
        } else {
          appendLiteral(ch);
        }
      } else if (ch == ',') {
        record.add(field.toString());
        field.setLength(0);
        fieldStarted = false;
        index++;
      } else if (ch == '\r' || ch == '\n') {
        endRecord(ch);
      } else {
        appendLiteral(ch);
      }
    }

    private void consumeQuoted(char ch) {
      if (ch == '"') {
        if (index + 1 < text.length() && text.charAt(index + 1) == '"') {
          field.append('"');
          index += 2;
        } else {
          inQuotes = false;
          index++;
        }
      } else {
        field.append(ch);
        index++;
      }
      fieldStarted = true;
    }

    private void endRecord(char ch) {
      record.add(field.toString());
      field.setLength(0);
      fieldStarted = false;
      records.add(record);
      record = new ArrayList<>();
      boolean crlf =
          ch == '\r' && index + 1 < text.length() && text.charAt(index + 1) == '\n';
      index += crlf ? 2 : 1;
    }

    private void appendLiteral(char ch) {
      field.append(ch);
      fieldStarted = true;
      index++;
    }

    void finish() {
      if (fieldStarted || field.length() > 0 || !record.isEmpty()) {
        record.add(field.toString());
        records.add(record);
      }
    }
  }
}
