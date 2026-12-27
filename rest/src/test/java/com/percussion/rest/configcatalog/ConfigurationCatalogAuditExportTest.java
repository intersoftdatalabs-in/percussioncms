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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * CSV/JSON rendering for the redacted audit-history export (#9269): RFC 4180 quoting plus
 * spreadsheet formula-injection neutralization, and strict {@code csv|json} format handling.
 */
@Tag("UnitTest")
public class ConfigurationCatalogAuditExportTest {

  @Test
  public void normalizeFormatDefaultsToJsonAndRejectsUnknown() {
    assertEquals("json", ConfigurationCatalogAuditExport.normalizeFormat(null));
    assertEquals("json", ConfigurationCatalogAuditExport.normalizeFormat("  "));
    assertEquals("json", ConfigurationCatalogAuditExport.normalizeFormat(" JSON "));
    assertEquals("csv", ConfigurationCatalogAuditExport.normalizeFormat("Csv"));
    assertThrows(
        IllegalArgumentException.class, () -> ConfigurationCatalogAuditExport.normalizeFormat("xml"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalogAuditExport.normalizeFormat("csv;drop"));
  }

  @Test
  public void csvQuotesCommasQuotesAndNewlines() {
    ConfigurationCatalogAuditEntry entry = entry();
    entry.setActor("al,ice \"root\"");
    entry.setKey("line1\nline2");
    String csv = ConfigurationCatalogAuditExport.toCsv(List.of(entry));
    String[] lines = csv.replace("\r\n", "\n").split("\n", -1);
    assertTrue(lines[0].startsWith("timestamp,key,action,actor,sourceFile"));
    assertTrue(csv.contains("\"al,ice \"\"root\"\"\""), csv);
    assertTrue(csv.contains("\"line1\nline2\""), csv);
  }

  @Test
  public void csvNeutralizesFormulaTriggers() {
    assertEquals("'=cmd|' /C calc'!A0", ConfigurationCatalogAuditExport.escapeCsvField("=cmd|' /C calc'!A0"));
    assertEquals("'+2+2", ConfigurationCatalogAuditExport.escapeCsvField("+2+2"));
    assertEquals("'-2+2", ConfigurationCatalogAuditExport.escapeCsvField("-2+2"));
    assertEquals("'@SUM(A1:A2)", ConfigurationCatalogAuditExport.escapeCsvField("@SUM(A1:A2)"));
    assertEquals("'\t=xml", ConfigurationCatalogAuditExport.escapeCsvField("\t=xml"));
    // Leading spaces do not hide a formula from spreadsheet parsers.
    assertEquals("'  =cmd", ConfigurationCatalogAuditExport.escapeCsvField("  =cmd"));
    // Quoting still applies after neutralization when the value needs it.
    assertEquals("\"'=a,b\"", ConfigurationCatalogAuditExport.escapeCsvField("=a,b"));
  }

  @Test
  public void csvLeavesPlainValuesByteIdentical() {
    assertEquals("adminUser", ConfigurationCatalogAuditExport.escapeCsvField("adminUser"));
    assertEquals("2026-01-01T00:00:00Z", ConfigurationCatalogAuditExport.escapeCsvField("2026-01-01T00:00:00Z"));
    assertEquals("9992", ConfigurationCatalogAuditExport.escapeCsvField("9992"));
    assertEquals("a=b", ConfigurationCatalogAuditExport.escapeCsvField("a=b"));
    assertEquals("", ConfigurationCatalogAuditExport.escapeCsvField(null));
    assertEquals("", ConfigurationCatalogAuditExport.escapeCsvField(""));
  }

  @Test
  public void csvAndJsonTolerateNullEntriesAndOmitNullJsonFields() {
    ConfigurationCatalogAuditEntry entry = entry();
    entry.setBackupFileName(null);
    entry.setRestartRequired(null);
    java.util.List<ConfigurationCatalogAuditEntry> withNull = new java.util.ArrayList<>();
    withNull.add(entry);
    withNull.add(null);
    String json = ConfigurationCatalogAuditExport.toJson(withNull);
    assertTrue(json.startsWith("[{") && json.endsWith("}]"), json);
    assertTrue(json.contains("\"timestamp\":\"2026-01-01T00:00:00Z\""), json);
    assertTrue(!json.contains("backupFileName"), json);
    assertTrue(!json.contains("restartRequired"), json);

    String csv = ConfigurationCatalogAuditExport.toCsv(withNull);
    assertTrue(csv.endsWith("\r\n"), csv);
  }

  @Test
  public void emptyExportShapes() {
    assertEquals("[]", ConfigurationCatalogAuditExport.toJson(List.of()));
    assertTrue(
        ConfigurationCatalogAuditExport.toCsv(List.of()).replace("\r\n", "\n").startsWith("timestamp,key,action"));
  }

  private static ConfigurationCatalogAuditEntry entry() {
    ConfigurationCatalogAuditEntry entry = new ConfigurationCatalogAuditEntry();
    entry.setKey("bindPort");
    entry.setAction(ConfigurationCatalogAuditEntry.ACTION_UPDATE);
    entry.setActor("adminUser");
    entry.setTimestamp("2026-01-01T00:00:00Z");
    entry.setSourceFile("server.properties");
    entry.setOldValueMasked("9992");
    entry.setNewValueMasked("8080");
    entry.setRestartRequired(true);
    entry.setBackupFileName("server.properties.bak.20260101000000000");
    return entry;
  }
}
