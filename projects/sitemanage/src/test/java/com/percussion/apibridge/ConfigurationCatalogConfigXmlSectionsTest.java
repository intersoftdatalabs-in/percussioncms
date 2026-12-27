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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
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
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * config.xml operational sections mapping (#9235): metadata for the PSXLogger, PSXServerCacheSettings,
 * PSXSearchConfig, auth/sandbox/ACL/applet flags; typed validation; and atomic XML read/write that
 * preserves unrelated elements, attributes, and comments.
 */
@Tag("UnitTest")
class ConfigurationCatalogConfigXmlSectionsTest {

  private static final String FIXTURE_XML =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
          + "<PSXServerConfiguration id=\"1\" installType=\"master\" serverType=\"Both\">\n"
          + "  <requestRoot>Rhythmyx</requestRoot>\n"
          + "  <defaultAppName>sys_welcome</defaultAppName>\n"
          + "  <PSXAcl id=\"1\">\n"
          + "    <PSXAclEntry id=\"1\" type=\"user\"><name>Default</name></PSXAclEntry>\n"
          + "    <multiMembershipBehavior>mergeMaximumAccess</multiMembershipBehavior>\n"
          + "  </PSXAcl>\n"
          + "  <AllowDetailedAuthErrorMsgs>yes</AllowDetailedAuthErrorMsgs>\n"
          + "  <Performance>\n"
          + "    <userSessionEnabled>yes</userSessionEnabled>\n"
          + "    <userSessionTimeout>1800</userSessionTimeout>\n"
          + "  </Performance>\n"
          + "  <!-- PSXLogger comment must survive writes -->\n"
          + "  <PSXLogger id=\"1\" logErrors=\"yes\" logAppStartStop=\"no\"\n"
          + "      logAppStatistics=\"no\" logBasicUserActivity=\"no\"\n"
          + "      logDetailedUserActivity=\"no\" />\n"
          + "  <PSXServerCacheSettings id=\"0\" enabled=\"yes\"\n"
          + "      maxMemory=\"104857600\" maxDiskSpace=\"1073741824\" maxPageSize=\"256000\"\n"
          + "      agingTime=\"-1\" />\n"
          + "  <DisableSandboxSecurity>y</DisableSandboxSecurity>\n"
          + "  <PSXSearchConfig adminMaster=\"yes\" maxSearchResult=\"-1\"\n"
          + "      fullTextSearchEnabled=\"yes\" traceEnabled=\"no\">\n"
          + "    <Properties>\n"
          + "      <Property name=\"indexRootDir\">sys_search/lucene</Property>\n"
          + "      <Property name=\"synonym_expansion\">no</Property>\n"
          + "      <Property name=\"index_on_startup\">yes</Property>\n"
          + "    </Properties>\n"
          + "    <ResultProcessingExits><Keep id=\"k1\" /></ResultProcessingExits>\n"
          + "    <Analyzers />\n"
          + "    <TextConverters />\n"
          + "  </PSXSearchConfig>\n"
          + "  <CxAppletOptions selectiveViewRefresh=\"yes\" />\n"
          + "</PSXServerConfiguration>\n";

  private static Document parse(String xml) throws Exception {
    return DocumentBuilderFactory.newInstance()
        .newDocumentBuilder()
        .parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
  }

  private static String serialize(Document doc) throws Exception {
    Transformer transformer = TransformerFactory.newInstance().newTransformer();
    transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    transformer.transform(new DOMSource(doc), new StreamResult(out));
    return out.toString(StandardCharsets.UTF_8);
  }

  private static ConfigurationCatalogEntry byKey(
      List<ConfigurationCatalogEntry> entries, String key) {
    return entries.stream()
        .filter(e -> e.getKey().equals(key))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing entry " + key));
  }

  @Test
  void operationalConfigXmlSectionsAreRegisteredWithAccurateMetadata() {
    List<ConfigurationCatalogEntry> all =
        new ConfigurationCatalogAdaptor(
                () -> true,
                () -> true,
                key -> null,
                () -> Map.of(),
                null,
                null,
                null,
                null,
                null,
                null)
            .listEntries(null, null, "config.xml");
    String[][] expected =
        {
          {"psxLogger.logErrors", "boolean", "yes", "Logging", "ADMIN", "true"},
          {"psxLogger.logAppStartStop", "boolean", "no", "Logging", "ADMIN", "true"},
          {"psxLogger.logAppStatistics", "boolean", "no", "Logging", "ADMIN", "true"},
          {"psxLogger.logBasicUserActivity", "boolean", "no", "Logging", "ADMIN", "true"},
          {"psxLogger.logDetailedUserActivity", "boolean", "no", "Logging", "ADMIN", "true"},
          {"psxServerCacheSettings.enabled", "boolean", "yes", "Cache", "ADMIN", "true"},
          {"psxServerCacheSettings.maxMemory", "long", "104857600", "Cache", "DEVELOPER", "true"},
          {"psxServerCacheSettings.maxDiskSpace", "long", "1073741824", "Cache", "DEVELOPER", "true"},
          {"psxServerCacheSettings.maxPageSize", "long", "256000", "Cache", "DEVELOPER", "true"},
          {"psxServerCacheSettings.agingTime", "long", "-1", "Cache", "DEVELOPER", "true"},
          {"psxSearchConfig.adminMaster", "boolean", "yes", "Search", "ADMIN", "true"},
          {"psxSearchConfig.traceEnabled", "boolean", "no", "Search", "DEVELOPER", "true"},
          {"psxSearchConfig.indexRootDir", "path", "sys_search/lucene", "Search", "ADMIN", "true"},
          {"psxSearchConfig.synonym_expansion", "boolean", "no", "Search", "DEVELOPER", "true"},
          {"psxSearchConfig.index_on_startup", "boolean", "yes", "Search", "ADMIN", "true"},
          {"allowDetailedAuthErrorMsgs", "boolean", "yes", "Security", "ADMIN", "true"},
          {"disableSandboxSecurity", "boolean", "y", "Security", "ADMIN", "true"},
          {"psxAcl.multiMembershipBehavior", "string", "mergeMaximumAccess", "Security", "ADMIN", "true"},
          {"cxAppletOptions.selectiveViewRefresh", "boolean", "yes", "Server", "DEVELOPER", "true"},
        };
    for (String[] row : expected) {
      ConfigurationCatalogEntry entry = byKey(all, row[0]);
      assertEquals("config.xml", entry.getSourceFile(), row[0] + " sourceFile");
      assertEquals(row[1], entry.getDataType(), row[0] + " dataType");
      assertEquals(row[2], entry.getDefaultValue(), row[0] + " defaultValue");
      assertEquals(row[3], entry.getCategory(), row[0] + " category");
      assertEquals(row[4], entry.getVisibility(), row[0] + " visibility");
      assertEquals(Boolean.parseBoolean(row[5]), entry.getRestartRequired(), row[0] + " restart");
      assertFalse(entry.getSecret(), row[0] + " must not be secret");
      assertNotNull(entry.getDisplayName(), row[0] + " displayName");
      assertNotNull(entry.getDescription(), row[0] + " description");
    }
    // Existing config.xml keys remain mapped and writable (non-read-only).
    assertEquals(Boolean.FALSE, byKey(all, "requestRoot").getReadOnly());
  }

  @Test
  void xmlBindingReadsEveryOperationalSectionValue() throws Exception {
    Map<String, String> values = ConfigurationCatalogXmlBinding.readAll(parse(FIXTURE_XML));
    assertEquals("yes", values.get("psxLogger.logErrors"));
    assertEquals("no", values.get("psxLogger.logAppStartStop"));
    assertEquals("yes", values.get("psxServerCacheSettings.enabled"));
    assertEquals("104857600", values.get("psxServerCacheSettings.maxMemory"));
    assertEquals("256000", values.get("psxServerCacheSettings.maxPageSize"));
    assertEquals("-1", values.get("psxServerCacheSettings.agingTime"));
    assertEquals("yes", values.get("psxSearchConfig.adminMaster"));
    assertEquals("no", values.get("psxSearchConfig.traceEnabled"));
    assertEquals("sys_search/lucene", values.get("psxSearchConfig.indexRootDir"));
    assertEquals("no", values.get("psxSearchConfig.synonym_expansion"));
    assertEquals("yes", values.get("psxSearchConfig.index_on_startup"));
    assertEquals("yes", values.get("allowDetailedAuthErrorMsgs"));
    assertEquals("y", values.get("disableSandboxSecurity"));
    assertEquals("mergeMaximumAccess", values.get("psxAcl.multiMembershipBehavior"));
    assertEquals("yes", values.get("cxAppletOptions.selectiveViewRefresh"));
    // Absent sections contribute nothing rather than throwing or inventing a value.
    Document minimal = parse("<PSXServerConfiguration id=\"1\" />");
    assertNull(ConfigurationCatalogXmlBinding.extract(minimal, "psxLogger.logErrors"));
    assertNull(ConfigurationCatalogXmlBinding.extract(minimal, "psxSearchConfig.indexRootDir"));
    assertNull(ConfigurationCatalogXmlBinding.extract(minimal, "unknown.key"));
  }

  @Test
  void xmlBindingWritesPreserveUnrelatedElementsAttributesAndComments() throws Exception {
    Document doc = parse(FIXTURE_XML);

    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxLogger.logErrors", "no"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxServerCacheSettings.agingTime", "60"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxSearchConfig.traceEnabled", "yes"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxSearchConfig.synonym_expansion", "yes"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxSearchConfig.index_on_startup", "no"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "allowDetailedAuthErrorMsgs", "no"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "disableSandboxSecurity", "n"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxAcl.multiMembershipBehavior", "useMinimumAccess"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "cxAppletOptions.selectiveViewRefresh", "no"));
    assertFalse(ConfigurationCatalogXmlBinding.apply(doc, "not.a.config.xml.key", "x"));

    String xml = serialize(doc);
    Document reread = parse(xml);
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(reread, "psxLogger.logErrors"));
    assertEquals("60", ConfigurationCatalogXmlBinding.extract(reread, "psxServerCacheSettings.agingTime"));
    assertEquals("yes", ConfigurationCatalogXmlBinding.extract(reread, "psxSearchConfig.traceEnabled"));
    assertEquals("yes", ConfigurationCatalogXmlBinding.extract(reread, "psxSearchConfig.synonym_expansion"));
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(reread, "psxSearchConfig.index_on_startup"));
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(reread, "allowDetailedAuthErrorMsgs"));
    assertEquals("n", ConfigurationCatalogXmlBinding.extract(reread, "disableSandboxSecurity"));
    assertEquals("useMinimumAccess", ConfigurationCatalogXmlBinding.extract(reread, "psxAcl.multiMembershipBehavior"));
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(reread, "cxAppletOptions.selectiveViewRefresh"));

    // Unrelated structure, attributes and comments survive the round trip.
    assertTrue(xml.contains("PSXLogger comment must survive writes"), "comment preserved");
    assertTrue(xml.contains("Keep"), "ResultProcessingExits child preserved");
    assertTrue(xml.contains("PSXAclEntry"), "ACL entries preserved");
    assertTrue(xml.contains("id=\"1\""), "PSXAcl id attribute preserved");
    assertTrue(xml.contains("<Analyzers"), "Analyzers element preserved");
    assertTrue(xml.contains("<TextConverters"), "TextConverters element preserved");
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(reread, "psxLogger.logBasicUserActivity"));
    assertEquals("sys_search/lucene", ConfigurationCatalogXmlBinding.extract(reread, "psxSearchConfig.indexRootDir"));
  }

  @Test
  void xmlBindingCreatesMissingSectionsAndPropertiesWhenWriting() throws Exception {
    Document doc = parse("<PSXServerConfiguration id=\"1\" serverType=\"Both\" />");

    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxLogger.logErrors", "yes"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxSearchConfig.indexRootDir", "custom/index"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "psxAcl.multiMembershipBehavior", "mergeMinimumAccess"));
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc, "cxAppletOptions.selectiveViewRefresh", "no"));

    Document reread = parse(serialize(doc));
    assertEquals("yes", ConfigurationCatalogXmlBinding.extract(reread, "psxLogger.logErrors"));
    assertEquals("custom/index", ConfigurationCatalogXmlBinding.extract(reread, "psxSearchConfig.indexRootDir"));
    assertEquals("mergeMinimumAccess", ConfigurationCatalogXmlBinding.extract(reread, "psxAcl.multiMembershipBehavior"));
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(reread, "cxAppletOptions.selectiveViewRefresh"));
    // Created sections carry the required scaffold so the CMS parser still accepts the file.
    assertEquals("1", reread.getElementsByTagName("PSXLogger").item(0).getAttributes().getNamedItem("id").getNodeValue());
    assertEquals("1", reread.getElementsByTagName("PSXAcl").item(0).getAttributes().getNamedItem("id").getNodeValue());

    Document doc2 = parse("<PSXServerConfiguration id=\"1\" />");
    assertTrue(ConfigurationCatalogXmlBinding.apply(doc2, "psxServerCacheSettings.maxMemory", "2048"));
    Document reread2 = parse(serialize(doc2));
    assertEquals("2048", ConfigurationCatalogXmlBinding.extract(reread2, "psxServerCacheSettings.maxMemory"));
    assertEquals("yes", ConfigurationCatalogXmlBinding.extract(reread2, "psxServerCacheSettings.enabled"));
    assertEquals("1073741824", ConfigurationCatalogXmlBinding.extract(reread2, "psxServerCacheSettings.maxDiskSpace"));
    assertEquals("256000", ConfigurationCatalogXmlBinding.extract(reread2, "psxServerCacheSettings.maxPageSize"));
    assertEquals("-1", ConfigurationCatalogXmlBinding.extract(reread2, "psxServerCacheSettings.agingTime"));
  }

  @Test
  void configXmlOperationalWritesValidateTypedValuesAndVocabularies() {
    ConfigurationCatalog.Definition cacheEnabled =
        ConfigurationCatalog.findByKey("psxServerCacheSettings.enabled");
    ConfigurationCatalog.Definition logErrors =
        ConfigurationCatalog.findByKey("psxLogger.logErrors");
    ConfigurationCatalog.Definition sandbox =
        ConfigurationCatalog.findByKey("disableSandboxSecurity");
    ConfigurationCatalog.Definition aging =
        ConfigurationCatalog.findByKey("psxServerCacheSettings.agingTime");
    ConfigurationCatalog.Definition pageSize =
        ConfigurationCatalog.findByKey("psxServerCacheSettings.maxPageSize");
    ConfigurationCatalog.Definition maxMemory =
        ConfigurationCatalog.findByKey("psxServerCacheSettings.maxMemory");
    ConfigurationCatalog.Definition acl =
        ConfigurationCatalog.findByKey("psxAcl.multiMembershipBehavior");

    // yes/no-only consumers reject true/false and normalize case.
    assertEquals("no", ConfigurationCatalog.validateAndNormalize(cacheEnabled, "NO"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(cacheEnabled, "true"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(logErrors, "false"));
    // AllowDetailedAuthErrorMsgs consumer checks the literal "yes".
    assertEquals("yes", ConfigurationCatalog.validateAndNormalize(
        ConfigurationCatalog.findByKey("allowDetailedAuthErrorMsgs"), "YES"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(
            ConfigurationCatalog.findByKey("allowDetailedAuthErrorMsgs"), "true"));
    // DisableSandboxSecurity uses the legacy y/n vocabulary only.
    assertEquals("n", ConfigurationCatalog.validateAndNormalize(sandbox, "N"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(sandbox, "yes"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(sandbox, "true"));
    // Search and cache integers enforce their documented bounds.
    assertEquals("-1", ConfigurationCatalog.validateAndNormalize(aging, "-1"));
    assertEquals("60", ConfigurationCatalog.validateAndNormalize(aging, "60"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(aging, "0"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(aging, "-2"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(pageSize, "0"));
    assertEquals("-1", ConfigurationCatalog.validateAndNormalize(maxMemory, "-1"));
    // Byte limits preserve the consumer's long range (e.g. 4 GiB cache) and reject overflow.
    assertEquals("4294967296", ConfigurationCatalog.validateAndNormalize(maxMemory, "4294967296"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(maxMemory, "-2"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(maxMemory, "99999999999999999999"));
    // Both storage tiers set to 0 is rejected by PSServerCacheSettings.fromXml.
    ConfigurationCatalog.validateCacheStoragePair(
        ConfigurationCatalog.CACHE_MAX_MEMORY_KEY, "0", Map.of(ConfigurationCatalog.CACHE_MAX_DISK_KEY, "1024"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateCacheStoragePair(
            ConfigurationCatalog.CACHE_MAX_MEMORY_KEY, "0", Map.of(ConfigurationCatalog.CACHE_MAX_DISK_KEY, "0")));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateCacheStoragePair(
            ConfigurationCatalog.CACHE_MAX_DISK_KEY, "0", Map.of(ConfigurationCatalog.CACHE_MAX_MEMORY_KEY, "0")));
    // Alternate zero spellings in an existing config.xml parse numerically as zero too.
    assertTrue(ConfigurationCatalog.isZeroCacheLimit("00"));
    assertTrue(ConfigurationCatalog.isZeroCacheLimit("-0"));
    assertTrue(ConfigurationCatalog.isZeroCacheLimit("+0"));
    assertFalse(ConfigurationCatalog.isZeroCacheLimit("not-a-number"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateCacheStoragePair(
            ConfigurationCatalog.CACHE_MAX_MEMORY_KEY, "0", Map.of(ConfigurationCatalog.CACHE_MAX_DISK_KEY, "00")));
    // ACL behavior is exact-case: a wrong-case value is rejected (consumer uses equals).
    assertEquals("mergeMaximumAccess",
        ConfigurationCatalog.validateAndNormalize(acl, "mergeMaximumAccess"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(acl, "MERGEMAXIMUMACCESS"));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(acl, "mergeDefaultAccess"));
    // Index root directory is a path (no line breaks, not blank).
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(
            ConfigurationCatalog.findByKey("psxSearchConfig.indexRootDir"), ""));
    assertThrows(IllegalArgumentException.class,
        () -> ConfigurationCatalog.validateAndNormalize(
            ConfigurationCatalog.findByKey("psxSearchConfig.indexRootDir"), "a\nb"));
  }

  @Test
  void adaptorWritesNewConfigXmlKeysWithBackupAuditAndRollback(@TempDir Path tempDir)
      throws Exception {
    Path xmlPath = tempDir.resolve("config.xml");
    Files.writeString(xmlPath, FIXTURE_XML, StandardCharsets.UTF_8);
    Map<String, String> xmlMap = new HashMap<>(ConfigurationCatalogXmlBinding.readAll(parse(FIXTURE_XML)));
    List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits = new ArrayList<>();
    Clock clock = Clock.fixed(Instant.parse("2026-12-26T12:00:00Z"), ZoneOffset.UTC);
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            key -> null,
            () -> xmlMap,
            null,
            () -> xmlPath,
            (key, value) -> {
              if (value == null) {
                xmlMap.remove(key);
              } else {
                xmlMap.put(key, value);
              }
            },
            audits::add,
            () -> "adminUser",
            clock);

    ConfigurationCatalogEntry logger = adaptor.updateValue("psxLogger.logErrors", "no");
    assertEquals("no", logger.getCurrentValue());
    assertTrue(logger.getPendingRestart(), "config.xml operational settings need a restart");
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxLogger.logErrors"));
    assertEquals(1, audits.size());
    assertEquals("UPDATE", audits.get(0).action());
    assertEquals("psxLogger.logErrors", audits.get(0).key());
    assertEquals("yes", audits.get(0).oldValueMasked());
    assertEquals("no", audits.get(0).newValueMasked());
    assertNotNull(audits.get(0).backupFileName());

    ConfigurationCatalogEntry search =
        adaptor.updateValue("psxSearchConfig.indexRootDir", "custom/index");
    assertEquals("custom/index", search.getCurrentValue());
    assertEquals("custom/index", ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxSearchConfig.indexRootDir"));
    // Sibling search property is untouched.
    assertEquals("yes", ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxSearchConfig.index_on_startup"));

    ConfigurationCatalogEntry rolled = adaptor.rollback("psxSearchConfig.indexRootDir");
    assertEquals("sys_search/lucene", rolled.getCurrentValue());
    assertEquals("sys_search/lucene", ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxSearchConfig.indexRootDir"));
    // File-level rollback restores the snapshot taken before the indexRootDir write, which
    // already contained the logger edit; the audit trail ends with ROLLBACK.
    assertEquals("no", ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxLogger.logErrors"));
    assertEquals("ROLLBACK", audits.get(audits.size() - 1).action());
    assertTrue(Files.readString(xmlPath, StandardCharsets.UTF_8).contains("PSXLogger comment must survive writes"));
  }

  @Test
  void invalidNewConfigXmlWriteRejectedBeforeAnyFileTouch(@TempDir Path tempDir) throws Exception {
    Path xmlPath = tempDir.resolve("config.xml");
    Files.writeString(xmlPath, FIXTURE_XML, StandardCharsets.UTF_8);
    byte[] before = Files.readAllBytes(xmlPath);
    Map<String, String> xmlMap = new HashMap<>(ConfigurationCatalogXmlBinding.readAll(parse(FIXTURE_XML)));
    List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits = new ArrayList<>();
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            key -> null,
            () -> xmlMap,
            null,
            () -> xmlPath,
            (key, value) -> xmlMap.put(key, value),
            audits::add,
            () -> "adminUser",
            Clock.systemUTC());

    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("psxServerCacheSettings.agingTime", "0"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("disableSandboxSecurity", "yes"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("psxAcl.multiMembershipBehavior", "bogus"));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(xmlPath, StandardCharsets.UTF_8));
    assertTrue(audits.isEmpty());
    assertTrue(Files.list(tempDir).noneMatch(p -> p.getFileName().toString().contains(".bak.")));
  }

  @Test
  void redactedExportImportRoundTripsNewConfigXmlEntries(@TempDir Path tempDir) throws Exception {
    Path xmlPath = tempDir.resolve("config.xml");
    Files.writeString(xmlPath, FIXTURE_XML, StandardCharsets.UTF_8);
    Path propsPath = tempDir.resolve("server.properties");
    Map<String, String> xmlMap =
        new HashMap<>(ConfigurationCatalogXmlBinding.readAll(parse(FIXTURE_XML)));
    List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits = new ArrayList<>();
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            key -> null,
            () -> xmlMap,
            () -> propsPath,
            () -> xmlPath,
            (key, value) -> xmlMap.put(key, value),
            audits::add,
            () -> "adminUser",
            Clock.fixed(Instant.parse("2026-12-26T12:00:00Z"), ZoneOffset.UTC));

    // Redacted export includes the new config.xml operational keys with their live values.
    ConfigurationCatalogExport exported = adaptor.exportEntries(null, null, "config.xml");
    assertEquals("yes", byKey(exported.getEntries(), "psxLogger.logErrors").getCurrentValue());
    assertEquals("104857600",
        byKey(exported.getEntries(), "psxServerCacheSettings.maxMemory").getCurrentValue());
    assertEquals("mergeMaximumAccess",
        byKey(exported.getEntries(), "psxAcl.multiMembershipBehavior").getCurrentValue());

    // Round-trip the full exported config.xml set, changing only one new key.
    List<ConfigurationCatalogEntry> proposed = new ArrayList<>();
    for (ConfigurationCatalogEntry entry : exported.getEntries()) {
      ConfigurationCatalogEntry clone = new ConfigurationCatalogEntry();
      clone.setKey(entry.getKey());
      clone.setCurrentValue(
          "psxLogger.logAppStartStop".equals(entry.getKey()) ? "yes" : entry.getCurrentValue());
      proposed.add(clone);
    }
    ConfigurationCatalogImportRequest dryRunRequest =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION, "2026-12-26T12:00:00Z", Boolean.TRUE,
            proposed);
    ConfigurationCatalogImportResult preview = adaptor.importEntries(dryRunRequest);
    assertTrue(preview.getDryRun());
    assertEquals(1, preview.getChangedCount());
    assertEquals(0, preview.getInvalidCount());
    assertEquals(0, preview.getSkippedCount());
    assertEquals(List.of("psxLogger.logAppStartStop"), preview.getRestartRequiredKeys());
    // Dry-run never touches the file.
    assertEquals("no",
        ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxLogger.logAppStartStop"));

    ConfigurationCatalogImportRequest applyRequest =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION, "2026-12-26T12:00:00Z", Boolean.FALSE,
            proposed);
    ConfigurationCatalogImportResult applied = adaptor.importEntries(applyRequest);
    assertTrue(applied.getApplied());
    assertEquals(1, applied.getAppliedCount());
    assertEquals("yes",
        ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxLogger.logAppStartStop"));
    assertTrue(adaptor.findEntryByKey("psxLogger.logAppStartStop").getPendingRestart());
    assertEquals("IMPORT", audits.get(audits.size() - 1).action());
    assertEquals("psxLogger.logAppStartStop", audits.get(audits.size() - 1).key());
  }

  @Test
  void cacheStorageLimitsCannotBothBeZeroOnWriteOrImport(@TempDir Path tempDir) throws Exception {
    Path xmlPath = tempDir.resolve("config.xml");
    Files.writeString(xmlPath, FIXTURE_XML, StandardCharsets.UTF_8);
    Map<String, String> xmlMap =
        new HashMap<>(ConfigurationCatalogXmlBinding.readAll(parse(FIXTURE_XML)));
    List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits = new ArrayList<>();
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            key -> null,
            () -> xmlMap,
            () -> tempDir.resolve("server.properties"),
            () -> xmlPath,
            (key, value) -> xmlMap.put(key, value),
            audits::add,
            () -> "adminUser",
            Clock.fixed(Instant.parse("2026-12-26T12:00:00Z"), ZoneOffset.UTC));

    // First tier can drop to 0 while the other is still non-zero.
    assertEquals("0", adaptor.updateValue("psxServerCacheSettings.maxMemory", "0").getCurrentValue());
    assertEquals("0", ConfigurationCatalogXmlBinding.extract(parseFile(xmlPath), "psxServerCacheSettings.maxMemory"));
    byte[] afterFirst = Files.readAllBytes(xmlPath);
    int auditsAfterFirst = audits.size();

    // Dropping the second tier to 0 would make the pair unparseable: rejected before any write.
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("psxServerCacheSettings.maxDiskSpace", "0"));
    assertEquals(new String(afterFirst, StandardCharsets.UTF_8), Files.readString(xmlPath, StandardCharsets.UTF_8));
    assertEquals(auditsAfterFirst, audits.size());

    // A combined import proposing both 0 is reported INVALID and blocked before apply.
    ConfigurationCatalogEntry memoryZero = new ConfigurationCatalogEntry();
    memoryZero.setKey("psxServerCacheSettings.maxMemory");
    memoryZero.setCurrentValue("0");
    ConfigurationCatalogEntry diskZero = new ConfigurationCatalogEntry();
    diskZero.setKey("psxServerCacheSettings.maxDiskSpace");
    diskZero.setCurrentValue("0");
    ConfigurationCatalogImportRequest request =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            "2026-12-26T12:00:00Z",
            Boolean.FALSE,
            List.of(memoryZero, diskZero));
    IllegalArgumentException rejected =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(request));
    assertTrue(rejected.getMessage().contains("psxServerCacheSettings.maxDiskSpace"));
    assertEquals(new String(afterFirst, StandardCharsets.UTF_8), Files.readString(xmlPath, StandardCharsets.UTF_8));
    assertEquals(auditsAfterFirst, audits.size());

    ConfigurationCatalogImportRequest dryRun =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            "2026-12-26T12:00:00Z",
            Boolean.TRUE,
            List.of(memoryZero, diskZero));
    ConfigurationCatalogImportResult preview = adaptor.importEntries(dryRun);
    assertEquals(1, preview.getInvalidCount());
    assertEquals(1, preview.getUnchangedCount());
    assertEquals(0, preview.getChangedCount());
  }

  private static Document parseFile(Path path) throws Exception {
    try (var in = Files.newInputStream(path)) {
      return DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(in);
    }
  }
}
