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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class AssetBulkUpdateCsvTest {

  @Test
  void parse_mapsImageReportRowWithQuotedFieldsAndEmbeddedNewline() {
    String csv =
        "\uFEFFCONTENTID,GUID,NAME,FOLDER PATH,FILENAME,PAGE NAMES,ALT TEXT,TITLE,LINK TITLE,BULK ACTION\r\n"
            + "101,1-101-100,banner.jpg,Assets/uploads,banner.jpg,\"Page A\r\nPage, \"\"B\"\"\",\"Old, alt\",Title,Link Title,UPDATE\r\n";

    List<AssetBulkUpdateCsv.Row> rows = AssetBulkUpdateCsv.parse(csv);

    assertEquals(1, rows.size());
    AssetBulkUpdateCsv.Row row = rows.get(0);
    assertEquals(2, row.recordNumber());
    assertEquals("1-101-100", row.guid());
    assertEquals("Old, alt", row.altText());
    assertEquals("Title", row.title());
    assertEquals("Link Title", row.linkTitle());
    assertEquals("UPDATE", row.action());
  }

  @Test
  void parse_skipsBlankRowsAndHandlesCrlfAndTrailingNewline() {
    String csv =
        "GUID,ALT TEXT,TITLE,BULK ACTION\r\n"
            + "\r\n"
            + "1-101-101,Alt A,Title A,UPDATE\r\n"
            + "1-101-102,Alt B,Title B,\r\n"
            + "\r\n";

    List<AssetBulkUpdateCsv.Row> rows = AssetBulkUpdateCsv.parse(csv);

    assertEquals(2, rows.size());
    assertEquals("1-101-101", rows.get(0).guid());
    assertEquals("1-101-102", rows.get(1).guid());
    assertEquals("", rows.get(1).action());
  }

  @Test
  void parse_fallsBackToContentIdAndLeavesAbsentColumnsNull() {
    String csv = "CONTENTID,ALT TEXT\n101,(ALT)";

    AssetBulkUpdateCsv.Row row = AssetBulkUpdateCsv.parse(csv).get(0);

    assertEquals("101", row.guid());
    assertEquals("(ALT)", row.altText());
    assertNull(row.title());
    assertNull(row.linkTitle());
    assertEquals("", row.action());
  }

  @Test
  void parse_acceptsSkipIgnoreAndNoopActions() {
    String csv =
        "GUID,ALT TEXT,BULK ACTION\n"
            + "1-101-1,a,SKIP\n"
            + "1-101-2,b,ignore\n"
            + "1-101-3,c,NOOP\n"
            + "1-101-4,d,update";

    List<AssetBulkUpdateCsv.Row> rows = AssetBulkUpdateCsv.parse(csv);

    assertEquals(4, rows.size());
    assertEquals("SKIP", rows.get(0).action());
    assertEquals("ignore", rows.get(1).action());
    assertEquals("NOOP", rows.get(2).action());
    assertEquals("update", rows.get(3).action());
  }

  @Test
  void parse_rejectsMissingGuidColumn() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> AssetBulkUpdateCsv.parse("ALT TEXT,TITLE\nfoo,bar"));

    assertTrue(ex.getMessage().contains("GUID"));
  }

  @Test
  void parse_rejectsMissingEditableColumns() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> AssetBulkUpdateCsv.parse("GUID,NAME\n1-101-1,asset"));

    assertTrue(ex.getMessage().contains("no editable columns"));
  }

  @Test
  void parse_rejectsUnsupportedBulkAction() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> AssetBulkUpdateCsv.parse("GUID,ALT TEXT,BULK ACTION\n1-101-1,a,DELETE"));

    assertTrue(ex.getMessage().contains("unsupported BULK ACTION"));
  }

  @Test
  void parse_rejectsUnterminatedQuote() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> AssetBulkUpdateCsv.parse("GUID,ALT TEXT\n1-101-1,\"unterminated"));

    assertTrue(ex.getMessage().contains("unterminated"));
  }

  @Test
  void parse_rejectsEmptyContentAndHeaderOnlyContent() {
    assertThrows(IllegalArgumentException.class, () -> AssetBulkUpdateCsv.parse(""));
    assertThrows(
        IllegalArgumentException.class, () -> AssetBulkUpdateCsv.parse("GUID,ALT TEXT\n"));
  }
}
