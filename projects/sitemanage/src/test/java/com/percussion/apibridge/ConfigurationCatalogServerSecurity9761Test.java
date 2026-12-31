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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only discovery of the remaining Server/JVM-Jetty and Security/Auth domains (#9761): the CMS
 * Jetty module descriptors ({@code modules/*.mod}), {@code clientproxy.properties}, the {@code
 * config.xml} {@code PSXJavaPluginConfig} section, and the {@code rxconfig/secure} key files
 * surface as {@code readOnly=true}, Admin-only catalog entries; credential-bearing module {@code
 * [ini]}/{@code [exec]} values and the secure key material are masked, commented/template content
 * is not reported as live configuration, missing files degrade gracefully, and writes/rollbacks
 * are rejected without touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogServerSecurity9761Test {

  private static final String RAW_MOD_ini_PWD = "mod-ini-secret";
  private static final String RAW_EXEC_PWD = "exec-secret-value";
  private static final String RAW_INSTANCE_KEY = "instance-key-secret-material";
  private static final String RAW_LEGACY_KEY = "legacy-key-secret-material";

  private static final String PERC_MOD =
      """
      #
      # Percussion core module
      #

      [optional]
      https
      ext

      [depend]
      ee11-deploy
      http
      #compression-gzip
      ee11-plus

      [xml]
      etc/installation.properties
      etc/perc-ssl.xml

      [lib]
      lib/perc/**.jar
      lib/jdbc/**.jar

      [files]
      lib/
      basehome:etc/login.conf|etc/login.conf

      [ini]
      jetty.deploy.monitoredPath=${jetty.base}/webapps
      jetty_perc_defaults?=${jetty.base}/../defaults
      jetty.server.stopTimeout=10000
      jetty.server.dumpBeforeStart=true
      jetty.sslContext.keyStorePassword="""
          + RAW_MOD_ini_PWD
          + """
      # jetty.webapp.addProtectedClasses+=,org.xml.sax.
      """;

  private static final String JVM_MOD =
      """
      # JVM Configuration

      [exec]
      -XX:+UseStringDeduplication
      -Dexample.password="""
          + RAW_EXEC_PWD
          + "\n"
          + """
      -Xmx4096m

      [description]
      A noop module that creates an ini template useful for
      setting JVM arguments (eg -Xmx )

      [ini-template]
      --exec
      -server
      -Xms512m
      """;

  private static final String PERC_LOGGING_MOD =
      """
      #
      # Percussion Jetty Logging Module
      #

      [depend]
      perc-config
      resources

      [tags]
      logging

      [provides]
      logging|default
      logging-log4j2

      [lib]
      lib/perc-logging/**.jar

      [ini]
      jetty.webapp.addProtectedClasses+=,org.apache.logging.log4j.
      jetty.webapp.addProtectedClasses+=,org.slf4j.
      """;

  private static final String CLIENTPROXY_ACTIVE =
      """
      #
      # clientproxy.properties
      #
      proxyserver = 127.0.0.1
      proxyport = 3128
      """;

  private static final String CLIENTPROXY_SHIPPED_COMMENTED =
      """
      #
      # clientproxy.properties
      #
      # This file determines if the system will use a proxy server
      # when accessing external urls.  To enable proxy server support,
      # uncomment the entries below (remove the leading #) and set them to appropriate values
      #
      #proxyserver = 127.0.0.1
      #proxyport = 3128""";

  private static final String CONFIG_XML_JAVA_PLUGIN =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXServerConfiguration id="1">
        <PSXJavaPluginConfig>
          <PSXJavaPlugin browserkey="Any" downloadlocation="http://java.sun.com/update/1.5.0/jinstall-1_5_0-windows-i386.cab" />
          <PSXJavaPlugin browserkey="Any" downloadlocation="http://example.com/second.cab" />
        </PSXJavaPluginConfig>
      </PSXServerConfiguration>
      """;

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    if (path.getParent() != null) {
      Files.createDirectories(path.getParent());
    }
    Files.writeString(path, content);
    return path;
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
        Clock.fixed(Instant.parse("2026-12-31T00:00:00Z"), ZoneOffset.UTC),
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

  private static ReadOnlyConfigDomains.Discovery merge(
      ReadOnlyConfigDomains.Discovery... discoveries) {
    List<ConfigurationCatalog.Definition> definitions = new ArrayList<>();
    Map<String, String> rawValues = new LinkedHashMap<>();
    for (ReadOnlyConfigDomains.Discovery discovery : discoveries) {
      definitions.addAll(discovery.definitions());
      rawValues.putAll(discovery.rawValues());
    }
    return new ReadOnlyConfigDomains.Discovery(definitions, rawValues);
  }

  private ReadOnlyConfigDomains.Discovery jettyModulesDiscovery() throws Exception {
    return ReadOnlyConfigDomains.discoverJettyModules(
        ReadOnlyConfigDomains.JettyModuleConfigFiles.of(
            write(ReadOnlyConfigDomains.SOURCE_PERC_MOD, PERC_MOD),
            null,
            null,
            write(ReadOnlyConfigDomains.SOURCE_PERC_LOGGING_MOD, PERC_LOGGING_MOD),
            null,
            write(ReadOnlyConfigDomains.SOURCE_JVM_MOD, JVM_MOD),
            null));
  }

  private ReadOnlyConfigDomains.Discovery serverSecurityDiscovery() throws Exception {
    return ReadOnlyConfigDomains.discoverServerSecurity(
        ReadOnlyConfigDomains.ServerSecurityConfigFiles.of(
            write(ReadOnlyConfigDomains.SOURCE_CLIENTPROXY_PROPERTIES, CLIENTPROXY_ACTIVE),
            write(ReadOnlyConfigDomains.SOURCE_SECURE_KEY, RAW_INSTANCE_KEY + "\n"),
            write(ReadOnlyConfigDomains.SOURCE_SECURE_LEGACY_KEY, RAW_LEGACY_KEY)));
  }

  private ReadOnlyConfigDomains.Discovery javaPluginDiscovery() throws Exception {
    return ReadOnlyConfigDomains.discoverSystemConfig(
        ReadOnlyConfigDomains.SystemConfigFiles.of(
            null, null, null, null, null, write("config.xml", CONFIG_XML_JAVA_PLUGIN)));
  }

  @Test
  void jettyModuleDescriptorsAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true, jettyModulesDiscovery());

    // --- perc.mod [ini] (category Server; "?"/"+" markers stripped from property names) ---
    ConfigurationCatalogEntry stopTimeout =
        entry(adaptor, "jettyModule.perc.ini.jetty.server.stopTimeout");
    assertEquals("10000", stopTimeout.getCurrentValue());
    assertEquals("Server", stopTimeout.getCategory());
    assertEquals("perc.mod", stopTimeout.getSourceFile());
    assertEquals(
        "${jetty.base}/../defaults",
        entry(adaptor, "jettyModule.perc.ini.jetty_perc_defaults").getCurrentValue());
    assertEquals(
        "${jetty.base}/webapps",
        entry(adaptor, "jettyModule.perc.ini.jetty.deploy.monitoredPath").getCurrentValue());
    ConfigurationCatalogEntry modPwd =
        entry(adaptor, "jettyModule.perc.ini.jetty.sslContext.keyStorePassword");
    assertTrue(modPwd.getSecret());
    assertEquals("********", modPwd.getCurrentValue());
    // The commented addProtectedClasses line in perc.mod is not live configuration.
    assertNull(adaptor.findEntryByKey("jettyModule.perc.ini.jetty.webapp.addProtectedClasses"));

    // --- perc.mod list sections (one comma-joined entry each; comments excluded) ---
    assertEquals(
        "ee11-deploy,http,ee11-plus",
        entry(adaptor, "jettyModule.perc.depend").getCurrentValue());
    assertEquals("https,ext", entry(adaptor, "jettyModule.perc.optional").getCurrentValue());
    assertEquals(
        "etc/installation.properties,etc/perc-ssl.xml",
        entry(adaptor, "jettyModule.perc.xml").getCurrentValue());
    assertEquals(
        "lib/perc/**.jar,lib/jdbc/**.jar",
        entry(adaptor, "jettyModule.perc.lib").getCurrentValue());
    assertEquals(
        "lib/,basehome:etc/login.conf|etc/login.conf",
        entry(adaptor, "jettyModule.perc.files").getCurrentValue());
    assertEquals(
        "list", entry(adaptor, "jettyModule.perc.depend").getDataType());

    // --- perc-logging.mod [ini] append syntax: last value wins, "+" stripped ---
    ConfigurationCatalogEntry protectedClasses =
        entry(adaptor, "jettyModule.perc-logging.ini.jetty.webapp.addProtectedClasses");
    assertEquals(",org.slf4j.", protectedClasses.getCurrentValue());
    assertEquals("Logging", protectedClasses.getCategory());
    assertEquals("perc-logging.mod", protectedClasses.getSourceFile());
    assertEquals(
        "logging|default,logging-log4j2",
        entry(adaptor, "jettyModule.perc-logging.provides").getCurrentValue());

    // --- jvm.mod [exec] (category JVM; credential-bearing argument masked as a whole) ---
    assertEquals(
        "-XX:+UseStringDeduplication",
        entry(adaptor, "jettyModule.jvm.exec.0").getCurrentValue());
    ConfigurationCatalogEntry execPwd = entry(adaptor, "jettyModule.jvm.exec.1");
    assertTrue(execPwd.getSecret());
    assertEquals("********", execPwd.getCurrentValue());
    assertEquals("JVM", execPwd.getCategory());
    assertEquals("jvm.mod", execPwd.getSourceFile());
    assertEquals("-Xmx4096m", entry(adaptor, "jettyModule.jvm.exec.2").getCurrentValue());
    // [ini-template] examples and [description] prose are not live configuration.
    assertNull(adaptor.findEntryByKey("jettyModule.jvm.exec.3"));
    assertNull(adaptor.findEntryByKey("jettyModule.jvm.ini-template"));
    assertNull(adaptor.findEntryByKey("jettyModule.jvm.description"));

    // Every module entry is Admin read-only; no raw secret leaks via list or export.
    List<String> sources =
        List.of(
            ReadOnlyConfigDomains.SOURCE_PERC_MOD,
            ReadOnlyConfigDomains.SOURCE_PERC_LOGGING_MOD,
            ReadOnlyConfigDomains.SOURCE_JVM_MOD);
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        assertNoFieldContains(e, RAW_MOD_ini_PWD);
        assertNoFieldContains(e, RAW_EXEC_PWD);
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(e, RAW_MOD_ini_PWD);
      assertNoFieldContains(e, RAW_EXEC_PWD);
    }
  }

  @Test
  void clientProxyAndSecureKeyFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true, serverSecurityDiscovery());

    ConfigurationCatalogEntry proxyServer = entry(adaptor, "clientProxy.proxyserver");
    assertEquals("127.0.0.1", proxyServer.getCurrentValue());
    assertEquals("Outbound", proxyServer.getCategory());
    assertEquals("clientproxy.properties", proxyServer.getSourceFile());
    assertEquals("3128", entry(adaptor, "clientProxy.proxyport").getCurrentValue());

    ConfigurationCatalogEntry instanceKey = entry(adaptor, "secure.instanceKey");
    assertTrue(instanceKey.getSecret());
    assertEquals("********", instanceKey.getCurrentValue());
    assertEquals("Security", instanceKey.getCategory());
    assertEquals(".key", instanceKey.getSourceFile());
    ConfigurationCatalogEntry legacyKey = entry(adaptor, "secure.legacyKey");
    assertTrue(legacyKey.getSecret());
    assertEquals("********", legacyKey.getCurrentValue());
    assertEquals(".legacy-key", legacyKey.getSourceFile());

    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (List.of("clientproxy.properties", ".key", ".legacy-key")
          .contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        assertNoFieldContains(e, RAW_INSTANCE_KEY);
        assertNoFieldContains(e, RAW_LEGACY_KEY);
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(e, RAW_INSTANCE_KEY);
      assertNoFieldContains(e, RAW_LEGACY_KEY);
    }

    // The shipped all-commented clientproxy file contributes no entries.
    ReadOnlyConfigDomains.Discovery commented =
        ReadOnlyConfigDomains.discoverServerSecurity(
            ReadOnlyConfigDomains.ServerSecurityConfigFiles.of(
                write("clientproxy-commented.properties", CLIENTPROXY_SHIPPED_COMMENTED),
                null,
                null));
    assertTrue(commented.definitions().isEmpty(), "commented proxy entries are not enabled");

    // An oversized key file contributes no entry instead of loading unbounded content.
    ReadOnlyConfigDomains.Discovery oversized =
        ReadOnlyConfigDomains.discoverServerSecurity(
            ReadOnlyConfigDomains.ServerSecurityConfigFiles.of(
                null, write("oversized.key", "a".repeat(9000)), null));
    assertTrue(oversized.definitions().isEmpty(), "oversized key file is skipped");
  }

  @Test
  void javaPluginConfigSectionIsDiscoveredReadOnly() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(true, javaPluginDiscovery());

    ConfigurationCatalogEntry plugin =
        entry(adaptor, "psxJavaPluginConfig.Any.downloadlocation");
    assertEquals(
        "http://java.sun.com/update/1.5.0/jinstall-1_5_0-windows-i386.cab",
        plugin.getCurrentValue());
    assertEquals("Server", plugin.getCategory());
    assertEquals("config.xml", plugin.getSourceFile());
    assertTrue(plugin.getReadOnly());
    assertEquals("ADMIN", plugin.getVisibility());
    // The browserkey is the identity token, not a separate entry (JDBC driverName precedent);
    // the repeated "Any" plugin is disambiguated rather than colliding.
    assertNull(adaptor.findEntryByKey("psxJavaPluginConfig.Any.browserkey"));
    List<ConfigurationCatalogEntry> pluginEntries =
        adaptor.listEntries(null, null, "config.xml").stream()
            .filter(e -> e.getKey().startsWith("psxJavaPluginConfig."))
            .toList();
    assertEquals(2, pluginEntries.size());
  }

  @Test
  void combinedDomainsHideFromDesignerRejectWritesAndDegradeWhenMissing() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        merge(jettyModulesDiscovery(), serverSecurityDiscovery(), javaPluginDiscovery());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    List<String> sampleKeys =
        List.of(
            "jettyModule.perc.ini.jetty.server.stopTimeout",
            "jettyModule.jvm.exec.0",
            "clientProxy.proxyserver",
            "secure.instanceKey",
            "psxJavaPluginConfig.Any.downloadlocation");
    for (String key : sampleKeys) {
      assertNotNull(adaptor.findEntryByKey(key), key);
    }

    // Non-Admin callers never see the new domains.
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);
    for (String key : sampleKeys) {
      assertNull(designer.findEntryByKey(key), key);
    }

    // Writes and rollbacks against the new read-only keys return 405 and change nothing.
    for (String key : sampleKeys) {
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
    assertEquals(
        "10000",
        entry(adaptor, "jettyModule.perc.ini.jetty.server.stopTimeout").getCurrentValue());

    // Import: a differing read-only value is INVALID in the dry-run diff and never applied.
    ConfigurationCatalogImportRequest importRequest =
        new ConfigurationCatalogImportRequest("1", null, true, null);
    ConfigurationCatalogEntry tampered = new ConfigurationCatalogEntry();
    tampered.setKey("jettyModule.perc.ini.jetty.server.stopTimeout");
    tampered.setCurrentValue("9999");
    importRequest.setEntries(List.of(tampered));
    var importResult = adaptor.importEntries(importRequest);
    assertTrue(importResult.getDryRun());
    assertFalse(importResult.getApplied());
    assertEquals(1, importResult.getInvalidCount());
    assertEquals(0, importResult.getAppliedCount());
    assertTrue(
        importResult.getRows().get(0).getValidationError().contains("read-only"),
        importResult.getRows().get(0).getValidationError());

    // Every new file absent: empty discoveries, no exception.
    assertTrue(
        ReadOnlyConfigDomains.discoverJettyModules(
                ReadOnlyConfigDomains.JettyModuleConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverServerSecurity(
                ReadOnlyConfigDomains.ServerSecurityConfigFiles.none())
            .definitions()
            .isEmpty());
  }

  @Test
  void underResolvesDeployedLayoutsPortably() throws Exception {
    Path jettyBase = tempDir.resolve("jetty").resolve("defaults");
    Files.createDirectories(jettyBase.resolve("modules"));
    Files.writeString(jettyBase.resolve("modules").resolve("perc.mod"), PERC_MOD);

    Path installRoot = tempDir.resolve("install");
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("Server"));
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("secure"));
    Files.writeString(
        installRoot.resolve("rxconfig").resolve("Server").resolve("clientproxy.properties"),
        CLIENTPROXY_ACTIVE);
    Files.writeString(
        installRoot.resolve("rxconfig").resolve("secure").resolve(".key"), RAW_INSTANCE_KEY);

    ReadOnlyConfigDomains.Discovery modules =
        ReadOnlyConfigDomains.discoverJettyModules(
            ReadOnlyConfigDomains.JettyModuleConfigFiles.under(jettyBase));
    assertTrue(
        modules.definitions().stream()
            .anyMatch(d -> "jettyModule.perc.ini.jetty.server.stopTimeout".equals(d.key())));

    ReadOnlyConfigDomains.Discovery security =
        ReadOnlyConfigDomains.discoverServerSecurity(
            ReadOnlyConfigDomains.ServerSecurityConfigFiles.under(installRoot));
    assertTrue(
        security.definitions().stream().anyMatch(d -> "secure.instanceKey".equals(d.key())));
    assertTrue(
        security.definitions().stream().anyMatch(d -> "clientProxy.proxyport".equals(d.key())));
  }
}
