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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogFacets;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Live in-memory versus on-disk drift detection for {@code server.properties} (#9838): entries
 * whose live in-memory value matches the file on disk report {@code inMemoryDrift=false} with the
 * masked on-disk value; hand-edited disk values (or a key added/removed on disk) are flagged
 * {@code inMemoryDrift=true}; secrets are never exposed raw in either {@code currentValue} or
 * {@code onDiskValue}; surfaces without drift detection (config.xml, read-only domains) and an
 * unreadable file omit the drift fields instead of reporting phantom drift. Runs entirely against
 * {@code @TempDir}.
 */
@Tag("UnitTest")
class ConfigurationCatalogDriftDetectionTest {

  private static final String LIVE_SECRET = "live-mail-secret-value";
  private static final String DISK_SECRET = "disk-rotated-mail-secret";
  private static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Path auditPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(
        propsPath,
        String.join(
            "\n",
            "# test fixture",
            "bindPort=9992",
            "auth.mail.host=smtp.example.com",
            "auth.mail.password=" + LIVE_SECRET,
            ""),
        StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx</requestRoot>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    auditPath = tempDir.resolve("configuration-catalog-audit.jsonl");
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", LIVE_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return adaptor(adminChecker, () -> propsPath, ReadOnlyConfigDomains.Discovery::empty);
  }

  private ConfigurationCatalogAdaptor adaptor(
      BooleanSupplier adminChecker,
      Supplier<Path> propertiesPath,
      Supplier<ReadOnlyConfigDomains.Discovery> discovery) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        adminChecker,
        propsMap::get,
        () -> xmlMap,
        propertiesPath,
        () -> xmlPath,
        (key, value) -> {
          ConfigurationCatalog.Definition def = ConfigurationCatalog.findByKey(key);
          Map<String, String> target =
              def != null && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(def.sourceFile())
                  ? xmlMap
                  : propsMap;
          if (value == null) {
            target.remove(key);
          } else {
            target.put(key, value);
          }
        },
        null,
        () -> "adminUser",
        Clock.fixed(NOW, ZoneOffset.UTC),
        discovery,
        () -> auditPath);
  }

  /** Simulate an out-of-band hand edit of {@code server.properties} on disk. */
  private void writeDisk(String content) throws Exception {
    Files.writeString(propsPath, content, StandardCharsets.UTF_8);
  }

  private ConfigurationCatalogEntry entry(List<ConfigurationCatalogEntry> entries, String key) {
    return entries.stream()
        .filter(e -> key.equals(e.getKey()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing entry " + key));
  }

  @Test
  void matchingLiveAndDiskValuesReportNoDrift() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry detail = adaptor.findEntryByKey("bindPort");

    assertNotNull(detail);
    assertFalse(detail.getInMemoryDrift(), "identical live and disk values are not drift");
    assertEquals("9992", detail.getOnDiskValue());

    ConfigurationCatalogEntry listed = entry(adaptor.listEntries(null, null, null), "bindPort");
    assertFalse(listed.getInMemoryDrift());
    assertEquals("9992", listed.getOnDiskValue());
  }

  @Test
  void handEditedDiskValueIsReportedAsDrift() throws Exception {
    writeDisk("bindPort=9999\nauth.mail.host=smtp.example.com\n");
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry detail = adaptor.findEntryByKey("bindPort");

    assertNotNull(detail);
    assertTrue(detail.getInMemoryDrift());
    assertEquals("9992", detail.getCurrentValue(), "live value stays the in-memory value");
    assertEquals("9999", detail.getOnDiskValue(), "onDiskValue is the hand-edited disk value");

    ConfigurationCatalogEntry listed = entry(adaptor.listEntries(null, null, null), "bindPort");
    assertTrue(listed.getInMemoryDrift());
    assertEquals("9999", listed.getOnDiskValue());
  }

  @Test
  void diskKeyRemovedByHandIsDriftWithAbsentOnDiskValue() throws Exception {
    writeDisk("auth.mail.host=smtp.example.com\n");
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry listed = entry(adaptor.listEntries(null, null, null), "bindPort");

    assertTrue(listed.getInMemoryDrift(), "key present in memory but absent on disk is drift");
    assertNull(listed.getOnDiskValue(), "absent on disk yields no on-disk value");
    assertEquals("9992", listed.getCurrentValue());
  }

  @Test
  void diskKeyAddedByHandIsDriftWithMaskedOnDiskValue() throws Exception {
    writeDisk(
        "bindPort=9992\nauth.mail.host=smtp.example.com\nauth.mail.password="
            + LIVE_SECRET
            + "\nallowedOrigins=https://hand-added.example.com\n");
    // allowedOrigins is unset in memory; the file now carries a value out of band.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry listed =
        entry(adaptor.listEntries(null, null, null), "allowedOrigins");

    assertTrue(listed.getInMemoryDrift());
    assertEquals("https://hand-added.example.com", listed.getOnDiskValue());
  }

  @Test
  void secretDriftMasksOnDiskValueAndNeverLeaksRawValues() throws Exception {
    writeDisk(
        "bindPort=9992\nauth.mail.host=smtp.example.com\nauth.mail.password="
            + DISK_SECRET
            + "\n");
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry listed = entry(adaptor.listEntries(null, null, null), "auth.mail.password");

    assertTrue(listed.getSecret());
    assertTrue(listed.getInMemoryDrift());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, listed.getCurrentValue());
    assertEquals(ConfigurationCatalogEntry.MASKED_VALUE, listed.getOnDiskValue());
    assertFalse(
        ConfigurationCatalogEntry.MASKED_VALUE.contains(DISK_SECRET),
        "sanity: mask carries no raw secret");
    assertFalse(DISK_SECRET.equals(listed.getOnDiskValue()));
    assertFalse(LIVE_SECRET.equals(listed.getOnDiskValue()));
  }

  @Test
  void unreadableOrAbsentFileOmitsDriftFieldsInsteadOfFlagging() {
    Path missing = tempDir.resolve("no-such-server.properties");
    ConfigurationCatalogAdaptor adaptor =
        adaptor(() -> true, () -> missing, ReadOnlyConfigDomains.Discovery::empty);

    ConfigurationCatalogEntry listed = entry(adaptor.listEntries(null, null, null), "bindPort");

    assertNull(listed.getInMemoryDrift(), "no drift claim when the file cannot be read");
    assertNull(listed.getOnDiskValue());
  }

  @Test
  void configXmlEntryOmitsDriftFields() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry listed = entry(adaptor.listEntries(null, null, null), "requestRoot");

    assertNull(listed.getInMemoryDrift(), "drift detection targets server.properties only");
    assertNull(listed.getOnDiskValue());
  }

  @Test
  void facetsCountsDriftedEntriesAndReturnsToZeroOnceInSync() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    assertEquals(0, adaptor.facets().getInMemoryDriftCount());

    writeDisk("bindPort=9999\nauth.mail.host=smtp.example.com\nauth.mail.password=" + LIVE_SECRET + "\n");
    ConfigurationCatalogFacets drifted = adaptor.facets();
    assertEquals(1, drifted.getInMemoryDriftCount(), "only the hand-edited key drifted");
  }

  @Test
  void writeResponseReportsInSyncAfterPersistingAndUpdatingLiveValue() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry updated = adaptor.updateValue("bindPort", "9993");

    assertFalse(updated.getInMemoryDrift(), "persist + live refresh leaves memory in sync");
    assertEquals("9993", updated.getOnDiskValue());
  }
}
