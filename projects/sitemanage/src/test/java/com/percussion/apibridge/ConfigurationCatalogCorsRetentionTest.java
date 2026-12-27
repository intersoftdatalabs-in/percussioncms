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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
import com.percussion.util.PSProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * CORS cross-key validation and audit-retention lower bound (#9268): {@code allowCredentials}
 * must be false when {@code allowedOrigins} is or contains {@code *} (single-key update and import
 * batch), and {@code systemAuditLogRetentionDays} rejects negative integers while keeping 0 as the
 * documented disable value. Runs entirely against {@code @TempDir} backing files — never the real
 * rxconfig tree.
 */
@Tag("UnitTest")
class ConfigurationCatalogCorsRetentionTest {

  private static final String ORIGINS = ConfigurationCatalog.ALLOWED_ORIGINS_KEY;
  private static final String CREDENTIALS = ConfigurationCatalog.ALLOW_CREDENTIALS_KEY;
  private static final String RETENTION = "systemAuditLogRetentionDays";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    propsMap = new HashMap<>();
    writeProps(Map.of(ORIGINS, "*", CREDENTIALS, "false", RETENTION, "365"));
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx</requestRoot>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
    audits = new ArrayList<>();
  }

  private void writeProps(Map<String, String> values) throws IOException {
    propsMap.clear();
    propsMap.putAll(values);
    StringBuilder content = new StringBuilder();
    for (Map.Entry<String, String> entry : values.entrySet()) {
      content.append(entry.getKey()).append('=').append(entry.getValue()).append('\n');
    }
    Files.writeString(propsPath, content.toString(), StandardCharsets.UTF_8);
  }

  private ConfigurationCatalogAdaptor adaptor() {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> true,
        propsMap::get,
        () -> xmlMap,
        () -> propsPath,
        () -> xmlPath,
        (key, value) -> {
          if (value == null) {
            propsMap.remove(key);
          } else {
            propsMap.put(key, value);
          }
        },
        audits::add,
        () -> "adminUser",
        Clock.fixed(Instant.parse("2026-12-27T06:45:00Z"), ZoneOffset.UTC));
  }

  private String persistedProp(String key) throws Exception {
    return new PSProperties(propsPath.toString()).getProperty(key);
  }

  private static ConfigurationCatalogEntry importEntry(String key, String proposedValue) {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey(key);
    entry.setCurrentValue(proposedValue);
    return entry;
  }

  private static ConfigurationCatalogImportRequest request(
      Boolean dryRun, ConfigurationCatalogEntry... entries) {
    return new ConfigurationCatalogImportRequest(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        "2026-12-27T06:45:00Z",
        dryRun,
        List.of(entries));
  }

  private static ConfigurationCatalogImportRow rowByKey(
      ConfigurationCatalogImportResult result, String key) {
    return result.getRows().stream()
        .filter(row -> key.equals(row.getKey()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing import row for " + key));
  }

  @Test
  void retentionDaysCatalogMetadataDocumentsBoundAndValidates() {
    ConfigurationCatalog.Definition retention = ConfigurationCatalog.findByKey(RETENTION);
    assertNotNull(retention);
    assertEquals("integer", retention.dataType());
    assertEquals("365", retention.defaultValue());
    assertTrue(retention.description().contains("0 or greater"), retention.description());
    assertTrue(retention.description().contains("3650"), retention.description());

    assertEquals("0", ConfigurationCatalog.validateAndNormalize(retention, "0"));
    assertEquals("365", ConfigurationCatalog.validateAndNormalize(retention, "365"));
    assertEquals("3650", ConfigurationCatalog.validateAndNormalize(retention, "3650"));

    IllegalArgumentException negative =
        assertThrows(
            IllegalArgumentException.class,
            () -> ConfigurationCatalog.validateAndNormalize(retention, "-5"));
    assertTrue(negative.getMessage().contains("must be 0 or greater"), negative.getMessage());
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(retention, "-1"));
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(retention, "not-a-number"));
  }

  @Test
  void corsCredentialsVocabularyIsTrueFalseOnlyAndRejectsWildcardPair() {
    ConfigurationCatalog.Definition credentials = ConfigurationCatalog.findByKey(CREDENTIALS);
    ConfigurationCatalog.Definition origins = ConfigurationCatalog.findByKey(ORIGINS);
    assertNotNull(credentials);
    assertNotNull(origins);
    assertTrue(origins.description().contains("allowCredentials"), origins.description());
    assertTrue(credentials.description().contains("allowedOrigins"), credentials.description());

    // PSCorsFilter reads allowCredentials with Boolean.parseBoolean, so yes/no must be rejected.
    assertEquals("true", ConfigurationCatalog.validateAndNormalize(credentials, "TRUE"));
    assertEquals("false", ConfigurationCatalog.validateAndNormalize(credentials, "false"));
    IllegalArgumentException yes =
        assertThrows(
            IllegalArgumentException.class,
            () -> ConfigurationCatalog.validateAndNormalize(credentials, "yes"));
    assertTrue(yes.getMessage().contains("must be true or false"), yes.getMessage());
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(credentials, "no"));

    // Valid pairs succeed.
    assertDoesNotThrow(
        () -> ConfigurationCatalog.validateCorsCredentialsPair(CREDENTIALS, "false", Map.of(ORIGINS, "*")));
    assertDoesNotThrow(
        () ->
            ConfigurationCatalog.validateCorsCredentialsPair(
                CREDENTIALS, "true", Map.of(ORIGINS, "https://admin.example")));
    assertDoesNotThrow(
        () ->
            ConfigurationCatalog.validateCorsCredentialsPair(
                ORIGINS, "https://admin.example", Map.of(CREDENTIALS, "true")));
    // Absent credentials default to false, so a wildcard origins edit stays valid.
    assertDoesNotThrow(
        () -> ConfigurationCatalog.validateCorsCredentialsPair(ORIGINS, "*", Map.of()));
    // Unrelated keys are never inspected by the CORS guard.
    assertDoesNotThrow(
        () ->
            ConfigurationCatalog.validateCorsCredentialsPair(
                "bindPort", "8080", Map.of(ORIGINS, "*", CREDENTIALS, "true")));

    // Invalid pairs fail with a clear message naming both keys and the wildcard.
    IllegalArgumentException credWildcard =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ConfigurationCatalog.validateCorsCredentialsPair(
                    CREDENTIALS, "true", Map.of(ORIGINS, "*")));
    assertTrue(credWildcard.getMessage().contains("allowCredentials"), credWildcard.getMessage());
    assertTrue(credWildcard.getMessage().contains("allowedOrigins"), credWildcard.getMessage());
    assertTrue(credWildcard.getMessage().contains("*"), credWildcard.getMessage());
    // Absent origins default to the shipped wildcard, so credentials cannot be enabled blind.
    assertThrows(
        IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateCorsCredentialsPair(CREDENTIALS, "true", Map.of()));
    // Any comma-separated wildcard entry counts, even with surrounding whitespace.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            ConfigurationCatalog.validateCorsCredentialsPair(
                CREDENTIALS, "true", Map.of(ORIGINS, "https://admin.example, *")));
    IllegalArgumentException originsWildcard =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ConfigurationCatalog.validateCorsCredentialsPair(
                    ORIGINS, "*", Map.of(CREDENTIALS, "true")));
    assertTrue(
        originsWildcard.getMessage().contains("allowCredentials"), originsWildcard.getMessage());
    assertTrue(originsWildcard.getMessage().contains("allowedOrigins"), originsWildcard.getMessage());

    // Wildcard detection: only the '*' entry counts, never a subdomain origin pattern.
    assertTrue(ConfigurationCatalog.isWildcardAllowedOrigins("*"));
    assertTrue(ConfigurationCatalog.isWildcardAllowedOrigins(" * "));
    assertTrue(ConfigurationCatalog.isWildcardAllowedOrigins("https://admin.example, *"));
    assertFalse(ConfigurationCatalog.isWildcardAllowedOrigins("https://*.example.com"));
    assertFalse(ConfigurationCatalog.isWildcardAllowedOrigins("https://admin.example"));
    assertFalse(ConfigurationCatalog.isWildcardAllowedOrigins(""));
    assertFalse(ConfigurationCatalog.isWildcardAllowedOrigins(null));
  }

  @Test
  void singleKeyUpdateRejectsConflictingCorsPairAndNegativeRetentionBeforeAnyWrite()
      throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor();

    IllegalArgumentException conflict =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateValue(CREDENTIALS, "true"));
    assertTrue(conflict.getMessage().contains("allowCredentials"), conflict.getMessage());
    assertTrue(conflict.getMessage().contains("allowedOrigins"), conflict.getMessage());
    IllegalArgumentException retention =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateValue(RETENTION, "-5"));
    assertTrue(retention.getMessage().contains("must be 0 or greater"), retention.getMessage());
    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue(RETENTION, "-1"));

    assertArrayEquals(before, Files.readAllBytes(propsPath));
    assertTrue(audits.isEmpty(), "rejected writes must not be audited");
    assertEquals("false", propsMap.get(CREDENTIALS));
    assertEquals("365", propsMap.get(RETENTION));

    // 0 remains the documented "keep rows indefinitely" value.
    assertEquals("0", adaptor.updateValue(RETENTION, "0").getCurrentValue());
    assertEquals("0", persistedProp(RETENTION));

    // Explicit origins first, then credentials true: the valid pair succeeds.
    adaptor.updateValue(ORIGINS, "https://admin.example,https://ops.example");
    assertEquals("true", adaptor.updateValue(CREDENTIALS, "true").getCurrentValue());
    assertEquals("true", persistedProp(CREDENTIALS));
    assertEquals("https://admin.example,https://ops.example", persistedProp(ORIGINS));

    // Flipping origins back to the wildcard while credentials are true is rejected untouched.
    byte[] validPair = Files.readAllBytes(propsPath);
    int auditCountAfterValidPair = audits.size();
    IllegalArgumentException flip =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue(ORIGINS, "*"));
    assertTrue(flip.getMessage().contains("allowCredentials"), flip.getMessage());
    assertArrayEquals(validPair, Files.readAllBytes(propsPath));
    assertEquals(auditCountAfterValidPair, audits.size());
  }

  @Test
  void singleKeyUpdateTreatsAbsentAllowedOriginsAsWildcardDefault() throws Exception {
    writeProps(Map.of(CREDENTIALS, "false", RETENTION, "365"));
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor();

    IllegalArgumentException rejected =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateValue(CREDENTIALS, "true"));
    assertTrue(rejected.getMessage().contains("allowedOrigins"), rejected.getMessage());
    assertArrayEquals(before, Files.readAllBytes(propsPath));

    // With credentials absent (default false), setting origins to the wildcard stays valid.
    writeProps(Map.of(RETENTION, "365"));
    assertDoesNotThrow(() -> adaptor().updateValue(ORIGINS, "*"));
    assertEquals("*", persistedProp(ORIGINS));
  }

  @Test
  void importBatchRejectsConflictingCorsPairAndNegativeRetention() throws Exception {
    writeProps(Map.of(ORIGINS, "https://existing.example", CREDENTIALS, "false", RETENTION, "365"));
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor();
    ConfigurationCatalogImportRequest conflicting =
        request(
            Boolean.TRUE,
            importEntry(ORIGINS, "*"),
            importEntry(CREDENTIALS, "true"),
            importEntry(RETENTION, "-5"));

    ConfigurationCatalogImportResult preview = adaptor.importEntries(conflicting);
    assertEquals(3, preview.getInvalidCount());
    assertEquals(0, preview.getChangedCount());
    assertEquals(0, preview.getAppliedCount());
    ConfigurationCatalogImportRow originsRow = rowByKey(preview, ORIGINS);
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, originsRow.getStatus());
    assertTrue(originsRow.getValidationError().contains("allowCredentials"));
    ConfigurationCatalogImportRow credentialsRow = rowByKey(preview, CREDENTIALS);
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, credentialsRow.getStatus());
    assertTrue(credentialsRow.getValidationError().contains("allowedOrigins"));
    ConfigurationCatalogImportRow retentionRow = rowByKey(preview, RETENTION);
    assertEquals(ConfigurationCatalogImportRow.STATUS_INVALID, retentionRow.getStatus());
    assertTrue(retentionRow.getValidationError().contains("must be 0 or greater"));
    assertArrayEquals(before, Files.readAllBytes(propsPath));
    assertTrue(audits.isEmpty());

    ConfigurationCatalogImportRequest apply =
        new ConfigurationCatalogImportRequest(
            conflicting.getSchemaVersion(),
            conflicting.getExportedAt(),
            Boolean.FALSE,
            conflicting.getEntries());
    IllegalArgumentException rejected =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(apply));
    assertTrue(rejected.getMessage().contains(ORIGINS));
    assertTrue(rejected.getMessage().contains(CREDENTIALS));
    assertTrue(rejected.getMessage().contains(RETENTION));
    assertArrayEquals(before, Files.readAllBytes(propsPath));
    assertTrue(audits.isEmpty());
  }

  @Test
  void importSingleConflictingRowIsInvalidAgainstCurrentOrDefaultOrigins() throws Exception {
    // Current explicit origin: enabling credentials on its own is a valid import.
    writeProps(Map.of(ORIGINS, "https://existing.example", CREDENTIALS, "false", RETENTION, "365"));
    ConfigurationCatalogImportResult allowed =
        adaptor().importEntries(request(Boolean.TRUE, importEntry(CREDENTIALS, "true")));
    assertEquals(0, allowed.getInvalidCount());
    assertEquals(1, allowed.getChangedCount());

    // Current wildcard origin: the single credentials row is INVALID and blocks apply.
    writeProps(Map.of(ORIGINS, "*", CREDENTIALS, "false", RETENTION, "365"));
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor();
    ConfigurationCatalogImportResult blocked =
        adaptor.importEntries(request(Boolean.TRUE, importEntry(CREDENTIALS, "true")));
    assertEquals(1, blocked.getInvalidCount());
    assertEquals(0, blocked.getChangedCount());
    assertTrue(rowByKey(blocked, CREDENTIALS).getValidationError().contains("allowedOrigins"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            adaptor.importEntries(
                request(Boolean.FALSE, importEntry(CREDENTIALS, "true"))));
    assertArrayEquals(before, Files.readAllBytes(propsPath));
    assertTrue(audits.isEmpty());

    // Absent origins falls back to the shipped wildcard default: still INVALID.
    writeProps(Map.of(CREDENTIALS, "false", RETENTION, "365"));
    ConfigurationCatalogImportResult missingOrigins =
        adaptor().importEntries(request(Boolean.TRUE, importEntry(CREDENTIALS, "true")));
    assertEquals(1, missingOrigins.getInvalidCount());
    assertTrue(
        rowByKey(missingOrigins, CREDENTIALS).getValidationError().contains("allowedOrigins"));
  }

  @Test
  void importBatchAppliesValidCorsPair() throws Exception {
    writeProps(Map.of(ORIGINS, "https://existing.example", CREDENTIALS, "false", RETENTION, "365"));
    ConfigurationCatalogAdaptor adaptor = adaptor();
    ConfigurationCatalogImportRequest valid =
        request(
            Boolean.TRUE,
            importEntry(ORIGINS, "https://admin.example"),
            importEntry(CREDENTIALS, "true"),
            importEntry(RETENTION, "0"));

    ConfigurationCatalogImportResult preview = adaptor.importEntries(valid);
    assertEquals(0, preview.getInvalidCount());
    assertEquals(3, preview.getChangedCount());

    ConfigurationCatalogImportRequest apply =
        new ConfigurationCatalogImportRequest(
            valid.getSchemaVersion(),
            valid.getExportedAt(),
            Boolean.FALSE,
            valid.getEntries());
    ConfigurationCatalogImportResult applied = adaptor.importEntries(apply);
    assertEquals(3, applied.getAppliedCount());
    assertEquals(0, applied.getInvalidCount());
    assertEquals("https://admin.example", persistedProp(ORIGINS));
    assertEquals("true", persistedProp(CREDENTIALS));
    assertEquals("0", persistedProp(RETENTION));
    assertEquals(3, audits.size());
    assertTrue(
        audits.stream().allMatch(audit -> "IMPORT".equals(audit.action())),
        "accepted import rows must be audited as IMPORT");
  }
}
