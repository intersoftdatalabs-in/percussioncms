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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * {@code .properties} import parser (#9561): export-shaped round-trip text, {@code
 * java.util.Properties} escape/separator semantics, comment and blank-line handling, CRLF
 * normalization, and the malformed-payload rejections (NUL/control injection, duplicates,
 * malformed unicode escapes, oversized, empty). Error messages must never echo payload values.
 */
class ConfigurationCatalogPropertiesParserTest {

  private static Map<String, String> byKey(List<ConfigurationCatalogEntry> entries) {
    return entries.stream()
        .collect(Collectors.toMap(ConfigurationCatalogEntry::getKey, ConfigurationCatalogEntry::getCurrentValue));
  }

  private static List<String> keys(List<ConfigurationCatalogEntry> entries) {
    return entries.stream().map(ConfigurationCatalogEntry::getKey).toList();
  }

  @Test
  void parsesExportShapedTextInFileOrderIgnoringCommentsAndBlanks() {
    // Mirrors the #9558 .properties export rendering: comment header, per-source comments,
    // one key=value line per entry, masked secret sentinel.
    String text =
        "# Redacted configuration catalog export\n"
            + "# exportedAt: 2026-12-30T00\\u003a00\\u003a00Z\n"
            + "# sourceFile: server.properties\n"
            + "bindPort=9992\n"
            + "\n"
            + "   \n"
            + "! another comment style\n"
            + "auth.mail.password=********\n"
            + "communities_enabled=no\n";
    List<ConfigurationCatalogEntry> entries = ConfigurationCatalogPropertiesParser.parse(text);

    assertEquals(List.of("bindPort", "auth.mail.password", "communities_enabled"), keys(entries));
    assertEquals("9992", byKey(entries).get("bindPort"));
    assertEquals("********", byKey(entries).get("auth.mail.password"));
    assertEquals("no", byKey(entries).get("communities_enabled"));
  }

  @Test
  void supportsColonAndWhitespaceSeparatorsAndKeyOnlyLines() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogPropertiesParser.parse(
                "bindPort:8080\nresponseCloseDelay 25\ncommunities_enabled\n"));

    assertEquals("8080", parsed.get("bindPort"));
    assertEquals("25", parsed.get("responseCloseDelay"));
    assertEquals("", parsed.get("communities_enabled"));
  }

  @Test
  void decodesEscapesInKeysAndValues() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogPropertiesParser.parse(
                "auth.mail.host=smtp\\u002eexample.com\n"
                    + "display\\ name=va\\ lue\n"
                    + "leading=\\ spaced\n"
                    + "tabbed=a\\tb\n"
                    + "hash=\\#not-a-comment\n"));

    assertEquals("smtp.example.com", parsed.get("auth.mail.host"));
    assertEquals("va lue", parsed.get("display name"));
    assertEquals(" spaced", parsed.get("leading"));
    assertEquals("a\tb", parsed.get("tabbed"));
    assertEquals("#not-a-comment", parsed.get("hash"));
  }

  @Test
  void joinsBackslashContinuationsAndSkipsLeadingWhitespaceOnNextLine() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogPropertiesParser.parse(
                "auth.mail.host=smtp.\n" + "   example.com\n" + "bindPort=90\\\n92\n"));

    // No backslash at end of line 1: separate entries.
    assertEquals("smtp.", parsed.get("auth.mail.host"));
    // Continuation line is key-only whitespace text, parsed as its own entry downstream as an
    // unknown key; the joined bindPort value proves continuation decoding.
    assertEquals("9092", parsed.get("bindPort"));
  }

  @Test
  void trailingContinuationAtEofMatchesWithFinalNewline() {
    // #9561 review (codex round 2): a continuation backslash at end of payload (no final
    // newline) is dropped exactly as Properties.load does, instead of leaking into the value.
    String withoutNewline = "auth.mail.host=smtp.example.com\\";
    Map<String, String> parsedEof = byKey(ConfigurationCatalogPropertiesParser.parse(withoutNewline));
    Map<String, String> parsedNewline =
        byKey(ConfigurationCatalogPropertiesParser.parse(withoutNewline + "\n"));

    assertEquals("smtp.example.com", parsedEof.get("auth.mail.host"));
    assertEquals(parsedNewline, parsedEof);
  }

  @Test
  void commentEndingWithBackslashDoesNotSwallowNextEntry() {
    // #9561 review (codex P2): blank/comment lines are skipped before continuation joining, so
    // a trailing backslash on a comment line cannot swallow the following entry.
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogPropertiesParser.parse(
                "# a comment ending in a backslash \\\nbindPort=8080\n! another \\\nresponseCloseDelay=25\n"));

    assertEquals("8080", parsed.get("bindPort"));
    assertEquals("25", parsed.get("responseCloseDelay"));
  }

  @Test
  void normalizesCrlfAndLoneCrLineEndingsAndStripsBom() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogPropertiesParser.parse(
                "\uFEFFbindPort=8080\r\nresponseCloseDelay=25\rcommunities_enabled=yes\n"));

    assertEquals("8080", parsed.get("bindPort"));
    assertEquals("25", parsed.get("responseCloseDelay"));
    assertEquals("yes", parsed.get("communities_enabled"));
  }

  @Test
  void toImportRequestCarriesSchemaVersionDryRunAndEntries() {
    ConfigurationCatalogImportRequest request =
        ConfigurationCatalogPropertiesParser.toImportRequest("bindPort=8080\n", Boolean.FALSE);

    assertEquals(ConfigurationCatalogExport.SCHEMA_VERSION, request.getSchemaVersion());
    assertEquals(Boolean.FALSE, request.getDryRun());
    assertFalse(request.isDryRunEnabled());
    assertEquals(1, request.getEntries().size());
    assertEquals("bindPort", request.getEntries().get(0).getKey());
    assertEquals("8080", request.getEntries().get(0).getCurrentValue());

    // Null dryRun keeps the safe preview default of the JSON pipeline.
    ConfigurationCatalogImportRequest preview =
        ConfigurationCatalogPropertiesParser.toImportRequest("bindPort=8080\n", null);
    assertTrue(preview.isDryRunEnabled());
    // Legacy two-arg form carries no selective filter.
    assertEquals(null, preview.getSelectedKeys());
  }

  @Test
  void toImportRequestCarriesSelectedKeysVerbatimCopy() {
    // #9703: the properties pipeline carries the selective filter onto the JSON-pipeline
    // request (defensively copied so later caller mutation cannot widen the apply set).
    java.util.List<String> selected = new java.util.ArrayList<>(List.of("bindPort"));
    ConfigurationCatalogImportRequest request =
        ConfigurationCatalogPropertiesParser.toImportRequest(
            "bindPort=8080\nresponseCloseDelay=25\n", Boolean.FALSE, selected);
    selected.add("responseCloseDelay");

    assertEquals(List.of("bindPort"), request.getSelectedKeys());
    assertEquals(2, request.getEntries().size());
  }

  @Test
  void rejectsNullAndEntryLessPayloads() {
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalogPropertiesParser.parse(null));
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalogPropertiesParser.parse(""));
    IllegalArgumentException commentsOnly =
        assertThrows(
            IllegalArgumentException.class,
            () -> ConfigurationCatalogPropertiesParser.parse("# only a comment\n\n! another\n"));
    assertTrue(commentsOnly.getMessage().contains("entries"));
  }

  @Test
  void rejectsDuplicateKeys() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ConfigurationCatalogPropertiesParser.parse("bindPort=8080\nbindPort=9092\n"));
    assertTrue(ex.getMessage().contains("Duplicate"));
    assertTrue(ex.getMessage().contains("bindPort"));
    assertFalse(ex.getMessage().contains("8080"), "error must not echo payload values");
  }

  @Test
  void rejectsRawNulAndEscapedLineBreakInjection() {
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogPropertiesParser.parse("bindPort=8080\u0000junk\n"));
    // Escaped LF/CR in a value unescape to real line breaks: injection, rejected whole-payload.
    IllegalArgumentException escapedLf =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ConfigurationCatalogPropertiesParser.parse(
                    "auth.mail.password=line1\\nbindPort=1\n"));
    assertFalse(escapedLf.getMessage().contains("line1"), "error must not echo secret values");
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogPropertiesParser.parse("auth.mail.host=a\\rb\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogPropertiesParser.parse("auth.mail.host=a\\u0000b\n"));
    // Line break smuggled into the key via an escape is rejected the same way.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogPropertiesParser.parse("bind\\u000aport=8080\n"));
  }

  @Test
  void rejectsMalformedUnicodeEscapes() {
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogPropertiesParser.parse("auth.mail.host=smtp\\u00zz\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogPropertiesParser.parse("auth.mail.host=smtp\\u01\n"));
  }

  @Test
  void rejectsOversizedPayloads() {
    String oversized = "bindPort=8080\n" + "#".repeat(ConfigurationCatalogPropertiesParser.MAX_LENGTH);
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> ConfigurationCatalogPropertiesParser.parse(oversized));
    assertTrue(ex.getMessage().contains("maximum size"));
  }
}
