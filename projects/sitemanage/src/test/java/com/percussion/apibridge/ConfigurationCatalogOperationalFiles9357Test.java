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
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only discovery of the remaining operational {@code system/config} files (#9357):
 * {@code tika-config.xml}, {@code featureset.xml}, {@code stylesheetCleanupFilter.xml},
 * {@code I18n/sys_createTranslations.properties} and {@code ContentConnector/contentconnector.xml}
 * surface as {@code readOnly=true}, Admin-only catalog entries; XML is parsed XXE-safely,
 * credential-looking keys/values (content-connector user/password, password-named attributes)
 * are masked, missing files degrade gracefully, and writes/rollbacks are rejected without
 * touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogOperationalFiles9357Test {

  private static final String RAW_CONNECTOR_USER = "connector-user-secret";
  private static final String RAW_CONNECTOR_PWD = "connector-pwd-secret";
  private static final String RAW_CONNECTOR_LOGINPW = "connector-loginpw-secret";
  private static final String RAW_CONNECTOR_KEY = "connector-key-secret";
  private static final String RAW_TIKA_PWD = "tika-attr-secret";

  private static final String TIKA_CONFIG =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <properties>
        <service-loader loadErrorHandler="IGNORE" />
        <parsers>
          <parser class="org.apache.tika.parser.DefaultParser">
            <mime-exclude>image/jpeg</mime-exclude>
            <mime-exclude>application/pdf</mime-exclude>
            <mime-exclude>application/x-sqlite3</mime-exclude>
            <parser-exclude class="org.apache.tika.parser.jdbc.SQLite3Parser" />
            <parser-exclude class="org.apache.tika.parser.executable.ExecutableParser" password="@@TIKA_PWD@@" />
          </parser>
          <parser class="org.apache.tika.parser.AutoDetectParser">
            <mime>application/pdf</mime>
            <mime>application/msword</mime>
          </parser>
        </parsers>
      </properties>
      """
          .replace("@@TIKA_PWD@@", RAW_TIKA_PWD);

  private static final String FEATURESET =
      """
      <?xml version='1.0' encoding='UTF-8'?>
      <PSXFeatureSet>
        <PSXFeature Name="Trace">
          <PSXVersion Number="1" Introduced="20001201"></PSXVersion>
        </PSXFeature>
        <PSXFeature Name="ContentExplorer">
          <PSXVersion Number="1" Introduced="20030501"></PSXVersion>
          <PSXVersion Number="2" Introduced="20031101"></PSXVersion>
        </PSXFeature>
      </PSXFeatureSet>
      """;

  private static final String STYLESHEET_CLEANUP_FILTER =
      """
      <?xml version="1.0" encoding="UTF-8" ?>
      <stylesheetCleanupFilter>
        <allowedNamespace name="" declAllowed="true " declValue="*xhtml*">
          <allowedElement name="*" />
          <allowedAttribute name="*" />
        </allowedNamespace>
        <allowedNamespace name="xml" declAllowed="false ">
          <allowedAttribute name="lang" />
          <allowedAttribute name="space" />
        </allowedNamespace>
      </stylesheetCleanupFilter>
      """;

  private static final String SYS_CREATE_TRANSLATIONS =
      """
      //Relationship type to use to create translations. Must belong to rs_translation category
      sys_relationshiptype=Translation
      //List of locales to exclude for translation. Must be a comma or semi colon separated list like fr-fr;fr-ca
      sys_excludelocales=
      """;

  private static final String CONTENT_CONNECTOR =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXContentLoaderConfig>
        <Connection>
          <Properties>
            <PSXProperty name="Rhythmyx Server Protocol"><Value>http</Value></PSXProperty>
            <PSXProperty name="Port"><Value>9992</Value></PSXProperty>
            <PSXProperty name="password"><Value>"""
          + RAW_CONNECTOR_PWD
          + """
          </Value></PSXProperty>
            <PSXProperty name="loginPw"><Value>"""
          + RAW_CONNECTOR_LOGINPW
          + """
          </Value></PSXProperty>
            <PSXProperty name="key"><Value>"""
          + RAW_CONNECTOR_KEY
          + """
          </Value></PSXProperty>
          </Properties>
          <User>"""
          + RAW_CONNECTOR_USER
          + """
          </User>
          <Password encrypted="no">"""
          + RAW_CONNECTOR_PWD
          + """
          </Password>
        </Connection>
        <Selectors>
          <PSXContentSelectorDef name="File Selector for migration" class="com.percussion.loader.selector.PSFileSelector">
            <Properties>
              <PSXProperty name="Calculate checksum"><Value>no</Value></PSXProperty>
            </Properties>
          </PSXContentSelectorDef>
        </Selectors>
        <Loaders>
          <PSXLoaderDef name="Rhythmyx Loader" class="com.percussion.loader.PSContentLoader" />
        </Loaders>
      </PSXContentLoaderConfig>
      """;

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.SystemConfigFiles operationalFiles() throws Exception {
    return ReadOnlyConfigDomains.SystemConfigFiles.of(
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        write(ReadOnlyConfigDomains.SOURCE_TIKA_CONFIG, TIKA_CONFIG),
        write(ReadOnlyConfigDomains.SOURCE_FEATURESET, FEATURESET),
        write(ReadOnlyConfigDomains.SOURCE_STYLESHEET_CLEANUP_FILTER, STYLESHEET_CLEANUP_FILTER),
        write(ReadOnlyConfigDomains.SOURCE_SYS_CREATE_TRANSLATIONS, SYS_CREATE_TRANSLATIONS),
        write(ReadOnlyConfigDomains.SOURCE_CONTENT_CONNECTOR, CONTENT_CONNECTOR));
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, ReadOnlyConfigDomains.Discovery discovery) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> admin,
        k -> null,
        Map::of,
        null,
        null,
        null,
        null,
        () -> "tester",
        Clock.fixed(Instant.parse("2026-12-27T00:00:00Z"), ZoneOffset.UTC),
        () -> discovery,
        () -> tempDir.resolve("audit.jsonl"));
  }

  private static void assertNoFieldContains(Object target, String secret) {
    for (var field : target.getClass().getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object value = field.get(target);
        if (value instanceof String s) {
          assertFalse(
              s.contains(secret),
              "raw secret leaked via "
                  + target.getClass().getSimpleName()
                  + "."
                  + field.getName()
                  + ": "
                  + s);
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  private static ConfigurationCatalogEntry entry(
      ConfigurationCatalogAdaptor adaptor, String key) {
    ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
    assertNotNull(entry, key);
    return entry;
  }

  @Test
  void operationalFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(operationalFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);

    // --- tika-config.xml (category Search) ---
    assertEquals(
        "IGNORE", entry(adaptor, "tika.serviceLoader.loadErrorHandler").getCurrentValue());
    ConfigurationCatalogEntry tikaParser0 =
        entry(adaptor, "tika.parser.0.class");
    assertEquals("org.apache.tika.parser.DefaultParser", tikaParser0.getCurrentValue());
    assertEquals("Search", tikaParser0.getCategory());
    assertEquals("tika-config.xml", tikaParser0.getSourceFile());
    assertTrue(tikaParser0.getReadOnly());
    assertEquals("ADMIN", tikaParser0.getVisibility());
    assertEquals(
        "image/jpeg", entry(adaptor, "tika.parser.0.mimeExclude.0").getCurrentValue());
    assertEquals(
        "application/x-sqlite3",
        entry(adaptor, "tika.parser.0.mimeExclude.2").getCurrentValue());
    assertEquals(
        "org.apache.tika.parser.jdbc.SQLite3Parser",
        entry(adaptor, "tika.parser.0.parserExclude.0.class").getCurrentValue());
    ConfigurationCatalogEntry tikaPwd =
        entry(adaptor, "tika.parser.0.parserExclude.1.password");
    assertTrue(tikaPwd.getSecret());
    assertEquals("********", tikaPwd.getCurrentValue());
    assertEquals(
        "org.apache.tika.parser.AutoDetectParser",
        entry(adaptor, "tika.parser.1.class").getCurrentValue());
    assertEquals(
        "application/msword", entry(adaptor, "tika.parser.1.mime.1").getCurrentValue());

    // --- featureset.xml (category Server) ---
    assertEquals(
        "1", entry(adaptor, "featureset.Trace.version.1.number").getCurrentValue());
    assertEquals(
        "20001201", entry(adaptor, "featureset.Trace.version.1.introduced").getCurrentValue());
    ConfigurationCatalogEntry featureV2 =
        entry(adaptor, "featureset.ContentExplorer.version.2.introduced");
    assertEquals("20031101", featureV2.getCurrentValue());
    assertEquals("Server", featureV2.getCategory());
    assertEquals("featureset.xml", featureV2.getSourceFile());
    assertTrue(featureV2.getReadOnly());
    assertEquals("ADMIN", featureV2.getVisibility());

    // --- stylesheetCleanupFilter.xml (category Server) ---
    ConfigurationCatalogEntry defaultNs =
        entry(adaptor, "stylesheetCleanupFilter.allowedNamespace.0.name");
    assertEquals("", defaultNs.getCurrentValue());
    assertEquals("stylesheetCleanupFilter.xml", defaultNs.getSourceFile());
    assertEquals(
        "true",
        entry(adaptor, "stylesheetCleanupFilter.allowedNamespace.0.declAllowed")
            .getCurrentValue());
    assertEquals(
        "*xhtml*",
        entry(adaptor, "stylesheetCleanupFilter.allowedNamespace.0.declValue")
            .getCurrentValue());
    assertEquals(
        "*",
        entry(adaptor, "stylesheetCleanupFilter.allowedNamespace.0.allowedElement.0.name")
            .getCurrentValue());
    assertEquals(
        "lang",
        entry(adaptor, "stylesheetCleanupFilter.allowedNamespace.1.allowedAttribute.0.name")
            .getCurrentValue());
    assertEquals(
        "space",
        entry(adaptor, "stylesheetCleanupFilter.allowedNamespace.1.allowedAttribute.1.name")
            .getCurrentValue());

    // --- sys_createTranslations.properties (category Server; // comments are not settings) ---
    ConfigurationCatalogEntry relType =
        entry(adaptor, "createTranslations.sys_relationshiptype");
    assertEquals("Translation", relType.getCurrentValue());
    assertEquals("Translation relationship type", relType.getDisplayName());
    assertEquals("Server", relType.getCategory());
    assertEquals("sys_createTranslations.properties", relType.getSourceFile());
    assertEquals(
        "", entry(adaptor, "createTranslations.sys_excludelocales").getCurrentValue());
    assertTrue(
        adaptor.listEntries(null, null, null).stream()
            .noneMatch(e -> e.getKey().contains("//") || e.getKey().contains("Relationship")));

    // --- contentconnector.xml (category Import; User/Password masked) ---
    assertEquals(
        "9992",
        entry(adaptor, "contentConnector.Connection.Properties.Port.Value")
            .getCurrentValue());
    ConfigurationCatalogEntry connectorUser = entry(adaptor, "contentConnector.Connection.User");
    assertEquals("Import", connectorUser.getCategory());
    assertEquals("contentconnector.xml", connectorUser.getSourceFile());
    assertTrue(connectorUser.getReadOnly());
    assertEquals("ADMIN", connectorUser.getVisibility());
    assertTrue(connectorUser.getSecret());
    assertEquals("********", connectorUser.getCurrentValue());
    for (String key :
        List.of(
            "contentConnector.Connection.Password",
            "contentConnector.Connection.Properties.password.Value",
            // Codex P2 round 2: exact-token credential property names mask their nested Value.
            "contentConnector.Connection.Properties.loginPw.Value",
            "contentConnector.Connection.Properties.key.Value")) {
      ConfigurationCatalogEntry secretEntry = entry(adaptor, key);
      assertTrue(secretEntry.getSecret(), key);
      assertEquals("********", secretEntry.getCurrentValue(), key);
      assertTrue(secretEntry.getSecretConfigured(), key);
    }
    assertEquals(
        "no",
        entry(adaptor, "contentConnector.Connection.Password.encrypted").getCurrentValue());
    assertEquals(
        "com.percussion.loader.selector.PSFileSelector",
        entry(
                adaptor,
                "contentConnector.Selectors.File-Selector-for-migration.class")
            .getCurrentValue());
    assertEquals(
        "com.percussion.loader.PSContentLoader",
        entry(adaptor, "contentConnector.Loaders.Rhythmyx-Loader.class")
            .getCurrentValue());

    // No raw secret leaks into any listed or exported entry; every new entry is Admin read-only.
    List<String> sources =
        List.of(
            ReadOnlyConfigDomains.SOURCE_TIKA_CONFIG,
            ReadOnlyConfigDomains.SOURCE_FEATURESET,
            ReadOnlyConfigDomains.SOURCE_STYLESHEET_CLEANUP_FILTER,
            ReadOnlyConfigDomains.SOURCE_SYS_CREATE_TRANSLATIONS,
            ReadOnlyConfigDomains.SOURCE_CONTENT_CONNECTOR);
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        assertNoFieldContains(e, RAW_CONNECTOR_USER);
        assertNoFieldContains(e, RAW_CONNECTOR_PWD);
        assertNoFieldContains(e, RAW_CONNECTOR_LOGINPW);
        assertNoFieldContains(e, RAW_CONNECTOR_KEY);
        assertNoFieldContains(e, RAW_TIKA_PWD);
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(e, RAW_CONNECTOR_USER);
      assertNoFieldContains(e, RAW_CONNECTOR_PWD);
      assertNoFieldContains(e, RAW_CONNECTOR_LOGINPW);
      assertNoFieldContains(e, RAW_CONNECTOR_KEY);
      assertNoFieldContains(e, RAW_TIKA_PWD);
    }
    for (String source : sources) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, null, source);
      assertFalse(filtered.isEmpty(), source);
      assertTrue(
          filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
    }

    // Non-Admin callers never see the new domains.
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);
    for (String key :
        List.of(
            "tika.parser.0.class",
            "featureset.Trace.version.1.number",
            "stylesheetCleanupFilter.allowedNamespace.0.declValue",
            "createTranslations.sys_relationshiptype",
            "contentConnector.Connection.Password")) {
      assertNull(designer.findEntryByKey(key), key);
    }

    // Writes and rollbacks against the new read-only keys return 405.
    for (String key :
        List.of(
            "tika.parser.0.class",
            "featureset.Trace.version.1.number",
            "stylesheetCleanupFilter.allowedNamespace.0.declValue",
            "createTranslations.sys_relationshiptype",
            "contentConnector.Connection.Password")) {
      assertEquals(
          405,
          assertThrows(
                  WebApplicationException.class, () -> adaptor.updateValue(key, "tampered"), key)
              .getResponse()
              .getStatus(),
          key);
      assertEquals(
          405,
          assertThrows(WebApplicationException.class, () -> adaptor.rollback(key), key)
              .getResponse()
              .getStatus(),
          key);
    }
  }

  /**
   * Codex P2 (#9357): the runtime consumer {@code PSCreateTranslations} loads this file via
   * {@code Properties.load(InputStream)} (ISO-8859-1), so discovery must decode the same way —
   * a Latin-1 relationship name must surface identically, not fail UTF-8 decoding or mojibake.
   */
  @Test
  void createTranslationsDecodesIso8859_1LikeRuntimeConsumer() throws Exception {
    byte[] prefix = "sys_relationshiptype=Caf".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);
    byte[] suffix = "Type\n".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);
    byte[] content = new byte[prefix.length + 1 + suffix.length];
    System.arraycopy(prefix, 0, content, 0, prefix.length);
    content[prefix.length] = (byte) 0xE9; // 'é' in ISO-8859-1
    System.arraycopy(suffix, 0, content, prefix.length + 1, suffix.length);
    Path path = tempDir.resolve(ReadOnlyConfigDomains.SOURCE_SYS_CREATE_TRANSLATIONS);
    Files.write(path, content);
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null, null, null, null, null, null, null, null, null, null, null, path, null));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    assertEquals(
        "CaféType", entry(adaptor, "createTranslations.sys_relationshiptype").getCurrentValue());
  }

  @Test
  void xxeAndMalformedOperationalXmlContributeNoEntriesAndMissingFilesDegrade() throws Exception {
    String xxeXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE properties [
          <!ENTITY xxe SYSTEM "file:///etc/passwd">
        ]>
        <properties>
          <parsers>
            <parser class="&xxe;">
              <mime>application/pdf</mime>
            </parser>
          </parsers>
        </properties>
        """;
    ReadOnlyConfigDomains.Discovery xxeDiscovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                write(ReadOnlyConfigDomains.SOURCE_TIKA_CONFIG, xxeXml),
                null,
                null,
                null,
                write(
                    ReadOnlyConfigDomains.SOURCE_CONTENT_CONNECTOR,
                    "<PSXContentLoaderConfig><Connection>")));
    assertTrue(
        xxeDiscovery.definitions().stream()
            .noneMatch(d -> ReadOnlyConfigDomains.SOURCE_TIKA_CONFIG.equals(d.sourceFile())));
    assertTrue(
        xxeDiscovery.definitions().stream()
            .noneMatch(
                d -> ReadOnlyConfigDomains.SOURCE_CONTENT_CONNECTOR.equals(d.sourceFile())));

    // A bad XML file does not suppress valid sibling files.
    ReadOnlyConfigDomains.Discovery mixed =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                write("xxe-tika.xml", xxeXml),
                write(ReadOnlyConfigDomains.SOURCE_FEATURESET, FEATURESET),
                null,
                null,
                null));
    assertTrue(
        mixed.definitions().stream()
            .anyMatch(d -> "featureset.Trace.version.1.number".equals(d.key())));
    assertTrue(
        mixed.definitions().stream()
            .noneMatch(d -> ReadOnlyConfigDomains.SOURCE_TIKA_CONFIG.equals(d.sourceFile())));

    // Every new file absent: empty discovery, no exception.
    ReadOnlyConfigDomains.Discovery empty =
        ReadOnlyConfigDomains.discoverSystemConfig(ReadOnlyConfigDomains.SystemConfigFiles.none());
    assertTrue(empty.definitions().isEmpty());
    assertTrue(empty.rawValues().isEmpty());
  }
}
