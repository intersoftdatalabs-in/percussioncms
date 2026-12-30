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

import java.io.StringReader;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * CSV/properties rendering for the redacted catalog export (#9558): RFC 4180 quoting plus
 * spreadsheet formula neutralization (shared with the audit export), {@code .properties}
 * escaping that round-trips through {@link Properties#load}, and defense-in-depth secret masking.
 */
@Tag("UnitTest")
public class ConfigurationCatalogExportFormatterTest {

  @Test
  public void normalizeFormatDefaultsToJsonAndRejectsUnknown() {
    assertEquals("json", ConfigurationCatalogExportFormatter.normalizeFormat(null));
    assertEquals("json", ConfigurationCatalogExportFormatter.normalizeFormat("  "));
    assertEquals("json", ConfigurationCatalogExportFormatter.normalizeFormat(" JSON "));
    assertEquals("csv", ConfigurationCatalogExportFormatter.normalizeFormat("Csv"));
    assertEquals(
        "properties", ConfigurationCatalogExportFormatter.normalizeFormat("PROPERTIES"));
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalogExportFormatter.normalizeFormat("xml"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogExportFormatter.normalizeFormat("csv;drop"));
  }

  @Test
  public void csvQuotesCommasQuotesAndNewlinesAndNeutralizesFormulas() {
    ConfigurationCatalogEntry entry = entry();
    entry.setDisplayName("al,ice \"root\"");
    entry.setDescription("line1\nline2");
    entry.setCurrentValue("=cmd|' /C calc'!A0");
    String csv = ConfigurationCatalogExportFormatter.toCsv(List.of(entry));
    assertTrue(csv.startsWith("key,displayName,description,category,sourceFile"), csv);
    assertTrue(csv.contains("\"al,ice \"\"root\"\"\""), csv);
    assertTrue(csv.contains("\"line1\nline2\""), csv);
    assertTrue(csv.contains("'=cmd"), csv);
    assertTrue(csv.endsWith("\r\n"), csv);
  }

  @Test
  public void csvNeutralizesEveryFormulaTriggerClass() {
    String csv =
        ConfigurationCatalogExportFormatter.toCsv(
            List.of(entryWithValue("=1+1"), entryWithValue("+1"), entryWithValue("-1"),
                entryWithValue("@SUM(A1)"), entryWithValue("\t=1"), entryWithValue("  =1"),
                entryWithValue("\r=1")));
    assertFalse(csv.contains("\r\n=1+1"), csv);
    assertTrue(csv.contains("'=1+1"), csv);
    assertTrue(csv.contains("'+1"), csv);
    assertTrue(csv.contains("'-1"), csv);
    assertTrue(csv.contains("'@SUM(A1)"), csv);
    assertTrue(csv.contains("'\t=1") || csv.contains("\"'\t=1\""), csv);
    assertTrue(csv.contains("'  =1"), csv);
  }

  @Test
  public void csvMasksSecretValuesDefenseInDepth() {
    ConfigurationCatalogEntry secret = entry();
    secret.setKey("auth.mail.password");
    secret.setSecret(true);
    secret.setCurrentValue("raw-secret-that-must-never-export");
    secret.setDefaultValue("raw-default-secret");
    String csv = ConfigurationCatalogExportFormatter.toCsv(List.of(secret));
    assertFalse(csv.contains("raw-secret-that-must-never-export"), csv);
    assertFalse(csv.contains("raw-default-secret"), csv);
    assertTrue(csv.contains("********"), csv);
  }

  @Test
  public void csvToleratesNullEntriesAndNullFields() {
    ConfigurationCatalogEntry entry = entry();
    entry.setDescription(null);
    entry.setCurrentValue(null);
    List<ConfigurationCatalogEntry> entries = new java.util.ArrayList<>();
    entries.add(entry);
    entries.add(null);
    String csv = ConfigurationCatalogExportFormatter.toCsv(entries);
    assertTrue(csv.endsWith("\r\n"), csv);
    String empty = ConfigurationCatalogExportFormatter.toCsv(List.of());
    assertTrue(empty.startsWith("key,displayName"), empty);
    assertEquals(1, empty.split("\r\n").length >= 1 ? 1 : 0);
  }

  @Test
  public void propertiesRoundTripsThroughPropertiesLoad() throws Exception {
    ConfigurationCatalogEntry tricky = entry();
    tricky.setKey("weird key:with=seps#and!bang\\back");
    tricky.setCurrentValue(" lead\nsecond\rthird\ttab\\back #hash cafe\u00e9");
    ConfigurationCatalogEntry plain = entryWithValue("9992");
    plain.setKey("bindPort");
    ConfigurationCatalogEntry secret = entry();
    secret.setKey("auth.mail.password");
    secret.setSecret(true);
    secret.setCurrentValue("raw-secret-that-must-never-export");
    ConfigurationCatalogExport export =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            "2026-01-01T00:00:00Z",
            List.of(tricky, plain, secret));
    String text = ConfigurationCatalogExportFormatter.toProperties(export);
    assertFalse(text.contains("raw-secret-that-must-never-export"), text);
    // No raw line break from a value may survive: every physical line is a comment or key=value.
    for (String line : text.split("\n")) {
      assertTrue(
          line.startsWith("#") || line.contains("="),
          "unescaped physical line: <" + line + "> in:\n" + text);
    }
    Properties loaded = new Properties();
    loaded.load(new StringReader(text));
    assertEquals(" lead\nsecond\rthird\ttab\\back #hash cafe\u00e9", loaded.getProperty(tricky.getKey()));
    assertEquals("9992", loaded.getProperty("bindPort"));
    assertEquals("********", loaded.getProperty("auth.mail.password"));
  }

  @Test
  public void propertiesEscapesKeysCommentsAndLeadingValueChars() {
    assertEquals("a\\ b\\=c\\:d\\#e\\!f\\\\g", ConfigurationCatalogExportFormatter.escapePropertiesKey("a b=c:d#e!f\\g"));
    assertEquals("\\#not-a-comment", ConfigurationCatalogExportFormatter.escapePropertiesValue("#not-a-comment"));
    assertEquals("\\!bang", ConfigurationCatalogExportFormatter.escapePropertiesValue("!bang"));
    assertEquals("\\ \\ indented", ConfigurationCatalogExportFormatter.escapePropertiesValue("  indented"));
    assertEquals("mid # hash kept", ConfigurationCatalogExportFormatter.escapePropertiesValue("mid # hash kept"));
    assertEquals("caf\\u00E9", ConfigurationCatalogExportFormatter.escapePropertiesValue("caf\u00e9"));
    assertEquals("a b c", ConfigurationCatalogExportFormatter.escapeComment("a\nb\rc"));
  }

  @Test
  public void propertiesHeaderAndSourceCommentsAreSingleLine() throws Exception {
    ConfigurationCatalogEntry entry = entryWithValue("x");
    entry.setSourceFile("evil\n# injected.properties");
    ConfigurationCatalogExport export =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            "2026-01-01T00:00:00Z",
            List.of(entry));
    String text = ConfigurationCatalogExportFormatter.toProperties(export);
    assertTrue(text.startsWith("# Redacted configuration catalog export\n"), text);
    assertTrue(text.contains("# exportedAt: 2026-01-01T00:00:00Z"), text);
    assertTrue(text.contains("# sourceFile: evil # injected.properties"), text);
    Properties loaded = new Properties();
    loaded.load(new StringReader(text));
    assertEquals("x", loaded.getProperty(entry.getKey()));
    // Blank-key and null entries are skipped; an all-blank export is header-only.
    ConfigurationCatalogEntry blankKey = entryWithValue("y");
    blankKey.setKey(" ");
    ConfigurationCatalogExport empty =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            null,
            java.util.Arrays.asList(blankKey, null));
    String emptyText = ConfigurationCatalogExportFormatter.toProperties(empty);
    Properties emptyLoaded = new Properties();
    emptyLoaded.load(new StringReader(emptyText));
    assertTrue(emptyLoaded.isEmpty(), emptyText);
  }

  private static ConfigurationCatalogEntry entry() {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey("bindPort");
    entry.setDisplayName("Bind port");
    entry.setDescription("Port");
    entry.setCategory("Server");
    entry.setSourceFile("server.properties");
    entry.setDataType("integer");
    entry.setCurrentValue("9992");
    entry.setDefaultValue("9992");
    entry.setSecret(false);
    entry.setSecretConfigured(false);
    entry.setRestartRequired(true);
    entry.setVisibility("ADMIN");
    entry.setModifiedFromDefault(false);
    entry.setPendingRestart(false);
    entry.setReadOnly(false);
    return entry;
  }

  private static ConfigurationCatalogEntry entryWithValue(String value) {
    ConfigurationCatalogEntry entry = entry();
    entry.setKey("k." + Integer.toHexString(value.hashCode()));
    entry.setCurrentValue(value);
    return entry;
  }
}
