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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * CSV import parser (#9907): export-shaped round-trip text, RFC 4180 quoting (embedded commas,
 * doubled quotes, embedded newlines in ignored columns), header-name column resolution, formula
 * neutralization reversal, CRLF handling, and the malformed-payload rejections (missing header
 * columns, wrong field counts, unterminated quotes, duplicates, NUL/control injection, oversized,
 * empty). Error messages must never echo payload values.
 */
class ConfigurationCatalogCsvParserTest {

  private static Map<String, String> byKey(List<ConfigurationCatalogEntry> entries) {
    return entries.stream()
        .collect(
            Collectors.toMap(
                ConfigurationCatalogEntry::getKey, ConfigurationCatalogEntry::getCurrentValue));
  }

  private static List<String> keys(List<ConfigurationCatalogEntry> entries) {
    return entries.stream().map(ConfigurationCatalogEntry::getKey).toList();
  }

  @Test
  void parsesExportShapedCsvInFileOrderIgnoringNonValueColumns() {
    // Mirrors the #9558 format=csv rendering: full 15-column header, CRLF records, masked secret.
    String header = String.join(",", ConfigurationCatalogExportFormatter.CSV_HEADERS);
    String text =
        header
            + "\r\n"
            + "bindPort,Bind port,Port the server binds,Server,server.properties,integer,9992,9992,"
            + "false,false,true,ADMIN,false,false,false\r\n"
            + "auth.mail.password,Mail password,Smtp password,Mail,server.properties,string,********,"
            + ",true,true,false,ADMIN,false,false,false\r\n"
            + "communities_enabled,Communities,Enable communities,Server,server.properties,boolean,"
            + "no,false,false,false,false,ADMIN,false,false,false\r\n";
    List<ConfigurationCatalogEntry> entries = ConfigurationCatalogCsvParser.parse(text);

    assertEquals(List.of("bindPort", "auth.mail.password", "communities_enabled"), keys(entries));
    assertEquals("9992", byKey(entries).get("bindPort"));
    assertEquals("********", byKey(entries).get("auth.mail.password"));
    assertEquals("no", byKey(entries).get("communities_enabled"));
  }

  @Test
  void roundTripsThroughExportFormatter() {
    // The acceptance path: entries formatted by the exporter must parse back to the same
    // key/proposed-value pairs (secrets stay masked, formula-shaped values are un-neutralized).
    ConfigurationCatalogEntry port = new ConfigurationCatalogEntry();
    port.setKey("bindPort");
    port.setCurrentValue("=not-a-port");
    port.setSecret(false);
    ConfigurationCatalogEntry host = new ConfigurationCatalogEntry();
    host.setKey("auth.mail.host");
    host.setCurrentValue("smtp,example.com");
    ConfigurationCatalogEntry secret = new ConfigurationCatalogEntry();
    secret.setKey("auth.mail.password");
    secret.setCurrentValue("********");
    secret.setSecret(true);

    String csv = ConfigurationCatalogExportFormatter.toCsv(List.of(port, host, secret));
    Map<String, String> parsed = byKey(ConfigurationCatalogCsvParser.parse(csv));

    assertEquals("=not-a-port", parsed.get("bindPort"), "formula marker must be reversed");
    assertEquals("smtp,example.com", parsed.get("auth.mail.host"));
    assertEquals("********", parsed.get("auth.mail.password"));
  }

  @Test
  void resolvesColumnsByHeaderNameInAnyOrderCaseAndQuoting() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogCsvParser.parse(
                "\"CurrentValue\",junk,\"KEY\"\n"
                    + "\"8080\",\"ignored\",\"bindPort\"\n"
                    + "10,x,responseCloseDelay\n"));

    assertEquals("8080", parsed.get("bindPort"));
    assertEquals("10", parsed.get("responseCloseDelay"));
  }

  @Test
  void handlesQuotedCommasDoubledQuotesAndEmbeddedNewlinesInIgnoredColumns() {
    String text =
        "key,currentValue,description\n"
            + "auth.mail.host,\"smtp,example.com\",\"primary \"\"relay\"\" host\"\n"
            + "bindPort,8080,\"first line\nsecond line\"\n";
    Map<String, String> parsed = byKey(ConfigurationCatalogCsvParser.parse(text));

    assertEquals("smtp,example.com", parsed.get("auth.mail.host"));
    assertEquals("8080", parsed.get("bindPort"), "quoted embedded newline must not split the record");
  }

  @Test
  void stripsOnlyTheExportFormulaMarker() {
    assertEquals("=cmd", ConfigurationCatalogCsvParser.unNeutralizeFormula("'=cmd"));
    assertEquals(" =cmd", ConfigurationCatalogCsvParser.unNeutralizeFormula("' =cmd"));
    assertEquals("-5", ConfigurationCatalogCsvParser.unNeutralizeFormula("'-5"));
    assertEquals("@handle", ConfigurationCatalogCsvParser.unNeutralizeFormula("'@handle"));
    assertEquals("+1", ConfigurationCatalogCsvParser.unNeutralizeFormula("'+1"));
    // Not export-neutralized shapes stay verbatim.
    assertEquals("'quoted", ConfigurationCatalogCsvParser.unNeutralizeFormula("'quoted"));
    assertEquals("plain", ConfigurationCatalogCsvParser.unNeutralizeFormula("plain"));
    assertEquals("'", ConfigurationCatalogCsvParser.unNeutralizeFormula("'"));
    assertEquals("", ConfigurationCatalogCsvParser.unNeutralizeFormula(""));
  }

  @Test
  void acceptsLfCrLfAndLoneCrSeparatorsBlankLinesAndTrailingSeparator() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogCsvParser.parse(
                "key,currentValue\r\nbindPort,8080\rresponseCloseDelay,25\n\nrequireHTTPS,true\n"));

    assertEquals("8080", parsed.get("bindPort"));
    assertEquals("25", parsed.get("responseCloseDelay"));
    assertEquals("true", parsed.get("requireHTTPS"));
  }

  @Test
  void preservesValueWhitespaceAndEmptyValuesTrimsKeysAndStripsBom() {
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogCsvParser.parse(
                "\uFEFFkey,currentValue\n"
                    + " bindPort , 8080 \n"
                    + "communities_enabled,\n"));
    // Keys are trimmed; values are preserved verbatim (an operator's leading space is data).
    assertEquals(" 8080 ", parsed.get("bindPort"));
    assertEquals("", parsed.get("communities_enabled"));
  }

  @Test
  void toImportRequestCarriesSchemaDryRunAndSelectedKeys() {
    ConfigurationCatalogImportRequest request =
        ConfigurationCatalogCsvParser.toImportRequest(
            "key,currentValue\nbindPort,8080\n", Boolean.FALSE, List.of("bindPort"));

    assertEquals(ConfigurationCatalogExport.SCHEMA_VERSION, request.getSchemaVersion());
    assertFalse(request.isDryRunEnabled());
    assertEquals(List.of("bindPort"), request.getSelectedKeys());
    assertEquals("8080", request.getEntries().get(0).getCurrentValue());
    // The selective list is defensively copied.
    request.getSelectedKeys().add("mutated");
    ConfigurationCatalogImportRequest again =
        ConfigurationCatalogCsvParser.toImportRequest("key,currentValue\nbindPort,8080\n", null);
    assertEquals(null, again.getSelectedKeys());
    assertTrue(again.isDryRunEnabled(), "null dryRun keeps the safe preview default");
  }

  @Test
  void toImportRequestCarriesExpectedTokens() {
    // #9905 follow-up: the 4-arg overload carries the preview expectations verbatim
    // (defensively copied) so the adaptor freshness check can reject a stale apply with 409.
    java.util.Map<String, String> tokens = new java.util.LinkedHashMap<>();
    tokens.put("bindPort", "v1.dGVzdA");
    ConfigurationCatalogImportRequest request =
        ConfigurationCatalogCsvParser.toImportRequest(
            "key,currentValue\nbindPort,8080\n", Boolean.FALSE, List.of("bindPort"), tokens);

    assertEquals(tokens, request.getExpectedTokens());
    request.getExpectedTokens().put("bindPort", "mutated");
    assertEquals("v1.dGVzdA", tokens.get("bindPort"), "expectedTokens must be defensively copied");

    ConfigurationCatalogImportRequest legacy =
        ConfigurationCatalogCsvParser.toImportRequest(
            "key,currentValue\nbindPort,8080\n", Boolean.FALSE, List.of("bindPort"));
    assertEquals(null, legacy.getExpectedTokens(), "3-arg form keeps the unconditional legacy apply");
  }

  @Test
  void rejectsNullBlankAndHeaderOnlyPayloads() {
    assertThrows(IllegalArgumentException.class, () -> ConfigurationCatalogCsvParser.parse(null));
    assertThrows(IllegalArgumentException.class, () -> ConfigurationCatalogCsvParser.parse(""));
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalogCsvParser.parse("  \n\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue"));
  }

  @Test
  void rejectsMissingDuplicatedOrBlankHeaderColumns() {
    // No currentValue column.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,value\nbindPort,8080\n"));
    // No key column.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("name,currentValue\nbindPort,8080\n"));
    // Headerless data is not a CSV import payload.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("bindPort,8080\n"));
    // Repeated required column.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue,key\nbindPort,8080,x\n"));
    // Repeated any column / blank column name.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue,other,OTHER\nb,1,x,y\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue,\nbindPort,8080,x\n"));
  }

  @Test
  void rejectsWrongFieldCountsAndMissingKeys() {
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort,8080,extra\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue,description\nbindPort,8080\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\n,8080\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\n   ,8080\n"));
  }

  @Test
  void rejectsDuplicateKeysWithoutEchoingValues() {
    IllegalArgumentException error =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ConfigurationCatalogCsvParser.parse(
                    "key,currentValue\nbindPort,8080\nbindPort,9092\n"));
    assertTrue(error.getMessage().contains("bindPort"));
    assertFalse(error.getMessage().contains("8080"), "messages must not echo payload values");
    assertFalse(error.getMessage().contains("9092"));
  }

  @Test
  void rejectsMalformedQuoting() {
    // Unterminated quoted field.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort,\"8080\n"));
    // Junk after a closing quote.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort,\"8080\"x\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort,\"8080\" \n"));
  }

  @Test
  void rejectsDoubleQuotesInsideUnquotedFields() {
    // #9941 strict RFC 4180: a stray quote in unquoted content is malformed (400 upstream),
    // never a value character that can persist downstream.
    // Mid-field quote (Codex example shape).
    IllegalArgumentException midField =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ConfigurationCatalogCsvParser.parse(
                    "key,currentValue\nauth.mail.host,smtp\"example.com\n"));
    assertFalse(
        midField.getMessage().contains("smtp"), "messages must not echo payload values");
    // Trailing quote at end of an unquoted field.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            ConfigurationCatalogCsvParser.parse(
                "key,currentValue\nauth.mail.host,smtp.example.com\"\n"));
    // Quote after leading spaces: the field does not start with the quote, so it is not a
    // well-formed quoted field - still malformed, not a quoted value with decoration.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort, \"8080\"\n"));
    // Quote in an unquoted key as well as in ignored columns.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            ConfigurationCatalogCsvParser.parse("key,currentValue\nbind\"Port,8080\n"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            ConfigurationCatalogCsvParser.parse(
                "key,currentValue,description\nbindPort,8080,has \"quote\"\n"));
    // A field whose opening quote is never a well-formed quoted field (quote, then junk
    // before any closing quote then reopening) is rejected too.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort,\"8080\"x\"9092\"\n"));
  }

  @Test
  void wellFormedQuotedFieldsWithDoubledQuotesStillParse() {
    // #9941 regression guard for the strict unquoted-quote rejection: properly quoted fields
    // (including doubled-quote escapes and empty quoted values) keep working verbatim.
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogCsvParser.parse(
                "key,currentValue\n"
                    + "auth.mail.host,\"say \"\"hi\"\"\"\n"
                    + "bindPort,\"8080\"\n"
                    + "communities_enabled,\"\"\n"));
    assertEquals("say \"hi\"", parsed.get("auth.mail.host"));
    assertEquals("8080", parsed.get("bindPort"));
    assertEquals("", parsed.get("communities_enabled"));
  }

  @Test
  void rejectsNulInConsumedColumnsButParsesQuotedLineBreaksLikeJson() {
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\nbindPort,8080\u0000junk\n"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogCsvParser.parse("key,currentValue\nbind\u0000Port,8080\n"));
    // Quoted embedded line breaks are RFC 4180 structure, not injection: real exported values
    // carry them (multi-line function bodies), so the parser preserves them and the typed
    // downstream validators judge them per row — exactly the JSON path's behavior (#9907 live
    // round-trip over the full 3272-row export proved the strict alternative breaks parity).
    Map<String, String> parsed =
        byKey(
            ConfigurationCatalogCsvParser.parse(
                "key,currentValue\nbindPort,\"80\n80\"\nweird.key,\"line1\r\nline2\"\n"));
    assertEquals("80\n80", parsed.get("bindPort"));
    assertEquals("line1\r\nline2", parsed.get("weird.key"));
  }

  @Test
  void rejectsOversizedPayloads() {
    String oversized =
        "key,currentValue\nbindPort,8080\n" + "#".repeat(ConfigurationCatalogCsvParser.MAX_LENGTH);
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalogCsvParser.parse(oversized));
  }
}
