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
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only CMS Jetty config-domain discovery (#9236): {@code perc-ds.properties}/{@code
 * perc-ds.xml}, {@code installation.properties}, {@code perc-ssl.xml}, and {@code
 * start.d/{jvm,perc,shutdown}.ini} surface as {@code readOnly=true}, Admin-only catalog entries
 * with every secret masked (DB uid/pwd, keystore/truststore/key-manager passwords, shutdown key,
 * credential-bearing JVM system properties, and embedded JDBC credentials), writes/rollbacks are
 * rejected with 405 without touching disk, imports never apply changes to them, and XML is parsed
 * XXE-safely.
 */
@Tag("UnitTest")
class ConfigurationCatalogJettyReadOnlyDomainsTest {

  private static final String RAW_DB_UID = "cmdb-owner-secret-uid";
  private static final String RAW_DB_PWD = "cmdb-secret-pwd-value";
  private static final String RAW_EXT_USER = "ext-secret-user";
  private static final String RAW_EXT_PWD = "ext-secret-pwd";
  private static final String RAW_EXT_UID = "ext-secret-uid";
  private static final String RAW_KEYSTORE_PWD = "keystore-secret-pwd";
  private static final String RAW_KEYMANAGER_PWD = "keymanager-secret-pwd";
  private static final String RAW_TRUSTSTORE_PWD = "truststore-secret-pwd";
  private static final String RAW_SHUTDOWN_KEY = "shutdown-secret-key";
  private static final String RAW_JVM_KEYSTORE_PWD = "jvm-keystore-secret-pwd";
  private static final String RAW_API_KEY = "jvm-api-key-secret";
  private static final String RAW_API_KEY_SNAKE = "jvm-api-key-snake-secret";
  private static final String RAW_ORACLE_FRAGMENT = "oracle-fragment-secret";
  private static final String RAW_ORACLE_UID = "oracle-secret-uid";
  private static final String RAW_ORACLE_PWD = "oracle-secret-pwd";
  private static final String RAW_JVM_URL_PWD = "jvm-url-secret-pwd";
  private static final String RAW_JVM_PROXY_PWD = "jvm-proxy-secret-pwd";

  private static final List<String> RAW_SECRETS =
      List.of(
          RAW_DB_UID,
          RAW_DB_PWD,
          RAW_EXT_USER,
          RAW_EXT_PWD,
          RAW_EXT_UID,
          RAW_KEYSTORE_PWD,
          RAW_KEYMANAGER_PWD,
          RAW_TRUSTSTORE_PWD,
          RAW_SHUTDOWN_KEY,
          RAW_JVM_KEYSTORE_PWD,
          RAW_API_KEY,
          RAW_API_KEY_SNAKE,
          RAW_ORACLE_FRAGMENT,
          RAW_ORACLE_UID,
          RAW_ORACLE_PWD,
          RAW_JVM_URL_PWD,
          RAW_JVM_PROXY_PWD);

  private static final List<String> JETTY_SOURCES =
      List.of(
          ReadOnlyConfigDomains.SOURCE_PERC_DS_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_PERC_DS_XML,
          ReadOnlyConfigDomains.SOURCE_INSTALLATION_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_PERC_SSL_XML,
          ReadOnlyConfigDomains.SOURCE_JVM_INI,
          ReadOnlyConfigDomains.SOURCE_PERC_INI,
          ReadOnlyConfigDomains.SOURCE_SHUTDOWN_INI);

  private static final String PERC_DS_PROPERTIES =
      """
      # Percussion Datasource properties
      perc.ds.1.name=RhythmyxDS
      perc.ds.1.driver.name=h2
      perc.ds.1.driver.class=org.h2.Driver
      perc.ds.1.connectiontest=SELECT 1
      perc.ds.1.server=file:../../Repository/CMDB;DB_CLOSE_ON_EXIT=FALSE
      perc.ds.1.uid="""
          + RAW_DB_UID
          + "\nperc.ds.1.pwd="
          + RAW_DB_PWD
          + "\nperc.ds.1.pwd.encrypted=Y\n"
          + "perc.ds.1.connections.min=5\n"
          + "perc.ds.1.connections.max=20\n"
          + "perc.ds.1.idle.ms=600000\n"
          + "perc.ds.2.name=ExternalDS\n"
          + "perc.ds.2.driver.name=mysql\n"
          + "perc.ds.2.driver.class=com.mysql.cj.jdbc.Driver\n"
          + "perc.ds.2.server=jdbc:mysql://db.internal.example:3306/percmts?user="
          + RAW_EXT_USER
          + "&password="
          + RAW_EXT_PWD
          + "\n"
          + "perc.ds.2.uid="
          + RAW_EXT_UID
          + "\nperc.ds.2.pwd="
          + RAW_EXT_PWD
          + "\nperc.ds.2.connections.min=2\nperc.ds.2.connections.max=10\n"
          + "perc.ds.3.name=OracleDS\n"
          + "perc.ds.3.driver.name=oracle:thin\n"
          + "perc.ds.3.server=reporter/"
          + RAW_ORACLE_FRAGMENT
          + "@ora.internal.example:1521:CMDB\n"
          + "perc.ds.3.uid="
          + RAW_ORACLE_UID
          + "\nperc.ds.3.pwd="
          + RAW_ORACLE_PWD
          + "\n";

  private static final String PERC_DS_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <New id="perc.ds.1" class="org.eclipse.jetty.plus.jndi.Resource">
          <Arg></Arg>
          <Arg>java:jdbc/RhythmyxData</Arg>
          <Arg>
            <New class="com.zaxxer.hikari.HikariDataSource">
              <Arg>
                <New class="com.zaxxer.hikari.HikariConfig">
                  <Set name="poolName">
                    Hikari
                    <Property default="XmlDefaultDS" name="perc.ds.1.name" />
                    Pool
                  </Set>
                  <Set name="minimumIdle">
                    <Property default="5" name="perc.ds.1.connections.min" />
                  </Set>
                  <Set name="maximumPoolSize">
                    <Property default="20" name="perc.ds.1.connections.max" />
                  </Set>
                  <Set name="idleTimeout">
                    <Property default="600000" name="perc.ds.1.idle.ms" />
                  </Set>
                  <Set name="jdbcUrl">
                    <Property default="file:../../Repository/CMDB;DB_CLOSE_ON_EXIT=FALSE"
                        name="perc.ds.1.server" />
                  </Set>
                  <Set name="username">
                    <Property default="" name="perc.ds.1.uid" />
                  </Set>
                  <Set name="password">
                    <Property default="" name="perc.ds.1.pwd" />
                  </Set>
                  <Set name="encrypted">
                    <Property default="N" name="perc.ds.1.pwd.encrypted" />
                  </Set>
                </New>
              </Arg>
            </New>
          </Arg>
        </New>
      </Configure>
      """;

  private static final String INSTALLATION_PROPERTIES =
      "jetty.ssl.port=8443\n"
          + "jetty.http.port=9992\n"
          + "jetty.sslContext.keyStorePath=/opt/perc/etc/keystore.jks\n"
          + "jetty.sslContext.keyStorePassword="
          + RAW_KEYSTORE_PWD
          + "\n"
          + "jetty.sslContext.trustStorePath=/opt/perc/etc/truststore.jks\n"
          + "jetty.sslContext.keyManagerPassword="
          + RAW_KEYMANAGER_PWD
          + "\n"
          + "jetty.sslContext.trustStorePassword="
          + RAW_TRUSTSTORE_PWD
          + "\n"
          + "perc.ssl.protocols=TLSv1.2,TLSv1.3\n";

  private static final String PERC_SSL_XML =
      """
      <!DOCTYPE Configure PUBLIC "-//Jetty//Configure//EN"
                "http://www.eclipse.org/jetty/configure_9_3.dtd">
      <!-- Tweak SslContextFactory Includes / Excludes -->
      <Configure id="sslContextFactory"
        class="org.eclipse.jetty.util.ssl.SslContextFactory$Server">
        <!-- Mitigate SLOTH Attack -->
        <Set name="IncludeCipherSuites">
          <Array type="String">
            <Item>TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256</Item>
            <Item>TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384</Item>
            <Item>TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384</Item>
            <Item>TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256</Item>
          </Array>
        </Set>
        <Set name="IncludeProtocols">
          <Array type="String">
            <Item>TLSv1.2</Item>
            <Item>TLSv1.3</Item>
          </Array>
        </Set>
        <Set name="KeyStoreType">
          <Property name="jetty.sslContext.keystoreType" default="JKS" />
        </Set>
      </Configure>
      """;

  private static final String JVM_INI =
      """
      # ---------------------------------------
      # Module: jvm
      # ---------------------------------------
      --module=jvm
      ## If JVM args are included in an ini file then --exec is needed
      --exec
      -XX:+DisableAttachMechanism
      -XX:-UseBASE64Intrinsics
      -server
      -Xms512m
      -Xmx4096m
      -XX:+HeapDumpOnOutOfMemoryError
      -Dorg.eclipse.jetty.annotations.AnnotationParser.LEVEL=OFF
      -Dfile.encoding=UTF-8
      -Djava.library.path=../../bin
      -Drxdeploydir=@@rxdir@@
      -Dxml.catalog.files=@@rxdir@@/PercussionXMLCatalog.xml;@@rxdir@@/var/config/CustomXMLCatalog.xml
      -Djavax.net.ssl.keyStorePassword="""
          + RAW_JVM_KEYSTORE_PWD
          + "\n-Dservice.apiKey="
          + RAW_API_KEY
          + "\n-Dservice.api_key="
          + RAW_API_KEY_SNAKE
          + "\n-Dspring.datasource.url=jdbc:postgresql://db.example/cmdb?user=reporter&password="
          + RAW_JVM_URL_PWD
          + "\n-Dproxy.url=http://proxyuser:"
          + RAW_JVM_PROXY_PWD
          + "@proxy.example:8080\n";

  private static final String PERC_INI =
      """
      # ---------------------------------------
      # Module: perc
      # ---------------------------------------
      --module=perc

      jetty.httpConfig.sendServerVersion=false
      """;

  private static final String SHUTDOWN_INI =
      """
      # ---------------------------------------
      # Module: shutdown (GH-1486)
      # ---------------------------------------
      --module=shutdown

      jetty.shutdown.host=127.0.0.1
      jetty.shutdown.port=50011
      jetty.shutdown.key="""
          + RAW_SHUTDOWN_KEY
          + "\njetty.shutdown.exit=true\n";

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.JettyConfigFiles standardFiles() throws Exception {
    return ReadOnlyConfigDomains.JettyConfigFiles.of(
        write(ReadOnlyConfigDomains.SOURCE_PERC_DS_PROPERTIES, PERC_DS_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_PERC_DS_XML, PERC_DS_XML),
        write(ReadOnlyConfigDomains.SOURCE_INSTALLATION_PROPERTIES, INSTALLATION_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_PERC_SSL_XML, PERC_SSL_XML),
        write(ReadOnlyConfigDomains.SOURCE_JVM_INI, JVM_INI),
        write(ReadOnlyConfigDomains.SOURCE_PERC_INI, PERC_INI),
        write(ReadOnlyConfigDomains.SOURCE_SHUTDOWN_INI, SHUTDOWN_INI));
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin,
      ReadOnlyConfigDomains.Discovery discovery,
      Path auditLogPath) {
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
        Clock.fixed(Instant.parse("2026-12-26T00:00:00Z"), ZoneOffset.UTC),
        () -> discovery,
        () -> auditLogPath);
  }

  private static ConfigurationCatalogEntry byKey(
      List<ConfigurationCatalogEntry> entries, String key) {
    return entries.stream()
        .filter(e -> e.getKey().equals(key))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing entry " + key));
  }

  private static void assertNoFieldContains(Object target, String secret) {
    for (var field : target.getClass().getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object value = field.get(target);
        if (value instanceof String s) {
          assertFalse(
              s.contains(secret),
              "raw secret leaked via " + target.getClass().getSimpleName() + "." + field.getName() + ": " + s);
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  @Test
  void cmsJettyDatasourceTlsJvmAndShutdownConfigsAreDiscoveredReadOnlyAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(null, null, null, standardFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    // --- perc-ds.properties (wins over perc-ds.xml defaults for the same keys) ---
    ConfigurationCatalogEntry dsName = adaptor.findEntryByKey("perc.ds.1.name");
    assertNotNull(dsName);
    assertEquals("RhythmyxDS", dsName.getCurrentValue());
    assertEquals("Datasources", dsName.getCategory());
    assertEquals("perc-ds.properties", dsName.getSourceFile());
    assertTrue(dsName.getReadOnly());
    assertEquals("ADMIN", dsName.getVisibility());

    ConfigurationCatalogEntry dsServer = adaptor.findEntryByKey("perc.ds.1.server");
    assertEquals("file:../../Repository/CMDB", dsServer.getCurrentValue());
    ConfigurationCatalogEntry extServer = adaptor.findEntryByKey("perc.ds.2.server");
    assertEquals(
        "jdbc:mysql://db.internal.example:3306/percmts", extServer.getCurrentValue());
    ConfigurationCatalogEntry minConnections = adaptor.findEntryByKey("perc.ds.1.connections.min");
    assertEquals("5", minConnections.getCurrentValue());
    assertEquals("integer", minConnections.getDataType());

    ConfigurationCatalogEntry dsUid = adaptor.findEntryByKey("perc.ds.1.uid");
    assertEquals("********", dsUid.getCurrentValue());
    assertTrue(dsUid.getSecret());
    assertTrue(dsUid.getSecretConfigured());
    ConfigurationCatalogEntry dsPwd = adaptor.findEntryByKey("perc.ds.1.pwd");
    assertEquals("********", dsPwd.getCurrentValue());
    assertTrue(dsPwd.getSecret());
    assertTrue(dsPwd.getSecretConfigured());
    ConfigurationCatalogEntry encryptedFlag = adaptor.findEntryByKey("perc.ds.1.pwd.encrypted");
    assertEquals("Y", encryptedFlag.getCurrentValue());
    assertFalse(encryptedFlag.getSecret());
    ConfigurationCatalogEntry extPwd = adaptor.findEntryByKey("perc.ds.2.pwd");
    assertEquals("********", extPwd.getCurrentValue());
    assertTrue(extPwd.getSecret());
    ConfigurationCatalogEntry oracleServer = adaptor.findEntryByKey("perc.ds.3.server");
    assertEquals("ora.internal.example:1521:CMDB", oracleServer.getCurrentValue());
    assertFalse(oracleServer.getSecret());
    for (String key : List.of("perc.ds.3.uid", "perc.ds.3.pwd")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecret(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }

    // --- installation.properties (HTTP/TLS) ---
    ConfigurationCatalogEntry sslPort = adaptor.findEntryByKey("jetty.ssl.port");
    assertEquals("8443", sslPort.getCurrentValue());
    assertEquals("integer", sslPort.getDataType());
    assertEquals("HTTP/TLS", sslPort.getCategory());
    assertEquals("installation.properties", sslPort.getSourceFile());
    assertTrue(sslPort.getReadOnly());
    assertEquals("ADMIN", sslPort.getVisibility());

    ConfigurationCatalogEntry httpPort = adaptor.findEntryByKey("jetty.http.port");
    assertEquals("9992", httpPort.getCurrentValue());
    ConfigurationCatalogEntry keystorePath =
        adaptor.findEntryByKey("jetty.sslContext.keyStorePath");
    assertEquals("/opt/perc/etc/keystore.jks", keystorePath.getCurrentValue());
    assertFalse(keystorePath.getSecret());
    for (String key :
        List.of(
            "jetty.sslContext.keyStorePassword",
            "jetty.sslContext.keyManagerPassword",
            "jetty.sslContext.trustStorePassword")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecret(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }
    assertEquals(
        "TLSv1.2,TLSv1.3", adaptor.findEntryByKey("perc.ssl.protocols").getCurrentValue());

    // --- perc-ssl.xml (DTD-bearing shipped shape still parses) ---
    ConfigurationCatalogEntry protocols = adaptor.findEntryByKey("perc-ssl.includeProtocols");
    assertNotNull(protocols);
    assertEquals("TLSv1.2,TLSv1.3", protocols.getCurrentValue());
    assertEquals("list", protocols.getDataType());
    assertEquals("HTTP/TLS", protocols.getCategory());
    assertEquals("perc-ssl.xml", protocols.getSourceFile());
    assertTrue(protocols.getReadOnly());
    assertEquals("ADMIN", protocols.getVisibility());
    assertTrue(
        adaptor.findEntryByKey("perc-ssl.includeCipherSuites")
            .getCurrentValue()
            .contains("TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256"));
    ConfigurationCatalogEntry keystoreType =
        adaptor.findEntryByKey("jetty.sslContext.keystoreType");
    assertEquals("JKS", keystoreType.getCurrentValue());
    assertEquals("perc-ssl.xml", keystoreType.getSourceFile());

    // --- start.d/jvm.ini ---
    ConfigurationCatalogEntry xms = adaptor.findEntryByKey("jvm.xms");
    assertEquals("512m", xms.getCurrentValue());
    assertEquals("JVM", xms.getCategory());
    assertEquals("jvm.ini", xms.getSourceFile());
    assertTrue(xms.getReadOnly());
    assertEquals("ADMIN", xms.getVisibility());
    assertEquals("4096m", adaptor.findEntryByKey("jvm.xmx").getCurrentValue());
    assertEquals(
        "@@rxdir@@", adaptor.findEntryByKey("jvm.system.rxdeploydir").getCurrentValue());
    ConfigurationCatalogEntry jvmKeystorePwd =
        adaptor.findEntryByKey("jvm.system.javax.net.ssl.keyStorePassword");
    assertEquals("********", jvmKeystorePwd.getCurrentValue());
    assertTrue(jvmKeystorePwd.getSecret());
    assertTrue(jvmKeystorePwd.getSecretConfigured());
    ConfigurationCatalogEntry firstFlag = adaptor.findEntryByKey("jvm.flag.1");
    assertEquals("-XX:+DisableAttachMechanism", firstFlag.getCurrentValue());
    assertEquals("jvm.ini", firstFlag.getSourceFile());
    assertNull(adaptor.findEntryByKey("jvm.system.--module"));
    for (String key :
        List.of(
            "jvm.system.service.apiKey",
            "jvm.system.service.api_key",
            "jvm.system.spring.datasource.url",
            "jvm.system.proxy.url")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecret(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }

    // --- start.d/perc.ini ---
    ConfigurationCatalogEntry sendServerVersion =
        adaptor.findEntryByKey("jetty.httpConfig.sendServerVersion");
    assertEquals("false", sendServerVersion.getCurrentValue());
    assertEquals("boolean", sendServerVersion.getDataType());
    assertEquals("HTTP/TLS", sendServerVersion.getCategory());
    assertEquals("perc.ini", sendServerVersion.getSourceFile());

    // --- start.d/shutdown.ini ---
    ConfigurationCatalogEntry shutdownHost = adaptor.findEntryByKey("jetty.shutdown.host");
    assertEquals("127.0.0.1", shutdownHost.getCurrentValue());
    assertEquals("Shutdown", shutdownHost.getCategory());
    assertEquals("shutdown.ini", shutdownHost.getSourceFile());
    ConfigurationCatalogEntry shutdownPort = adaptor.findEntryByKey("jetty.shutdown.port");
    assertEquals("50011", shutdownPort.getCurrentValue());
    assertEquals("integer", shutdownPort.getDataType());
    ConfigurationCatalogEntry shutdownKey = adaptor.findEntryByKey("jetty.shutdown.key");
    assertEquals("********", shutdownKey.getCurrentValue());
    assertTrue(shutdownKey.getSecret());
    assertTrue(shutdownKey.getSecretConfigured());
    ConfigurationCatalogEntry shutdownExit = adaptor.findEntryByKey("jetty.shutdown.exit");
    assertEquals("true", shutdownExit.getCurrentValue());
    assertEquals("boolean", shutdownExit.getDataType());

    // Every CMS Jetty entry is read-only + Admin-only, and no raw secret appears in any field of
    // the list, a direct lookup, or the redacted export.
    List<ConfigurationCatalogEntry> all = adaptor.listEntries(null, null, null);
    for (ConfigurationCatalogEntry entry : all) {
      if (entry.getSourceFile() != null && JETTY_SOURCES.contains(entry.getSourceFile())) {
        assertTrue(entry.getReadOnly(), entry.getKey());
        assertEquals("ADMIN", entry.getVisibility(), entry.getKey());
      }
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(entry, secret);
      }
      assertFalse(
          entry.getCurrentValue() != null && entry.getCurrentValue().contains("password="));
    }
    for (ConfigurationCatalogEntry entry :
        adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(entry, secret);
      }
    }
    // Filters reach the new categories and source files.
    assertTrue(
        adaptor.listEntries(null, "HTTP/TLS", null).stream()
            .allMatch(e -> "HTTP/TLS".equals(e.getCategory())));
    assertFalse(adaptor.listEntries(null, "HTTP/TLS", null).isEmpty());
    assertFalse(adaptor.listEntries(null, "JVM", null).isEmpty());
    assertFalse(adaptor.listEntries(null, "Shutdown", null).isEmpty());
    assertTrue(
        adaptor.listEntries(null, null, "perc-ds.properties").stream()
            .allMatch(e -> "perc-ds.properties".equals(e.getSourceFile())));
    assertFalse(adaptor.listEntries(null, "Datasources", null).isEmpty());
  }

  /**
   * Erlang r3 (#9270) full sweep: the short credential names ({@code loginPw}/{@code loginId}/
   * {@code pw}/{@code user}/{@code username}/{@code userId}/{@code auth}/{@code passphrase}/
   * {@code authorization}/{@code credential}) must mask on every Jetty emission path —
   * perc-ds fields (properties and XML fallback share {@code addPercDsValues}), flat
   * installation.properties, perc/start.d ini files, JVM {@code -D} system properties and raw
   * JVM flags, and perc-ssl.xml {@code <Set>}/{@code <Property>} values — while credential-free
   * summaries ({@code perc.ds.<n>.server}), the {@code .encrypted} flag, heap sizes, and
   * look-alikes ({@code monkey}/{@code keyStorePath}/{@code authType}) stay visible.
   */
  @Test
  void sweptCredentialNamesMaskAcrossAllJettyEmissionPaths() throws Exception {
    String percDsProperties =
        "perc.ds.9.name=DS9\n"
            + "perc.ds.9.server=jdbc:mysql://dbhost.example:3306/appdb?loginPw=server-loginpw-secret&userId=svc\n"
            + "perc.ds.9.loginId=ds-loginid-secret\n"
            + "perc.ds.9.loginPw=ds-loginpw-secret\n"
            + "perc.ds.9.pw=ds-pw-secret\n"
            + "perc.ds.9.user=ds-user-secret\n"
            + "perc.ds.9.username=ds-username-secret\n"
            + "perc.ds.9.userId=ds-userid-secret\n"
            + "perc.ds.9.auth=ds-auth-secret\n"
            + "perc.ds.9.passphrase=ds-passphrase-secret\n"
            + "perc.ds.9.authorization=ds-authorization-secret\n"
            + "perc.ds.9.credential=ds-credential-secret\n"
            + "perc.ds.9.customNote=loginPw=bare-value-secret\n"
            + "perc.ds.9.monkey=visible-ds-monkey\n"
            + "perc.ds.9.keyStorePath=/visible/ds/keystore.jks\n"
            + "perc.ds.9.pwd.encrypted=N\n";
    String installationProperties =
        "jetty.sslContext.keyStorePath=/visible/install/keystore.jks\n"
            + "custom.loginPw=install-loginpw-secret\n"
            + "custom.userId=install-userid-secret\n"
            + "custom.pw=install-pw-secret\n"
            + "custom.auth=install-auth-secret\n"
            + "custom.authorization=install-authorization-secret\n"
            + "custom.authType=visible-install-authtype\n"
            + "custom.monkey=visible-install-monkey\n";
    String percIni =
        "custom.loginPw=percini-loginpw-secret\ncustom.monkey=visible-percini-monkey\n";
    String shutdownIni =
        "custom.user=shutdown-user-secret\ncustom.loginId=shutdown-loginid-secret\n";
    String jvmIni =
        "-Xms256m\n"
            + "-Dcustom.loginPw=jvm-loginpw-secret\n"
            + "-Dcustom.pw=jvm-pw-secret\n"
            + "-Dcustom.userId=jvm-userid-secret\n"
            + "-Dcustom.auth=jvm-auth-secret\n"
            + "-Dcustom.passphrase=jvm-passphrase-secret\n"
            + "-Dplain.monkey=visible-jvm-monkey\n"
            + "-plainAuthType=visible-jvm-authtype\n"
            + "-customLoginPw=jvm-flag-loginpw-secret\n";
    String percSslXml =
        "<?xml version=\"1.0\"?>\n"
            + "<Configure id=\"sslContextFactory\" class=\"org.example.SslContextFactory\">"
            + "<Set name=\"loginPw\">ssl-loginpw-secret</Set>"
            + "<Set name=\"keyStorePath\">/visible/ssl/keystore.jks</Set>"
            + "<Property name=\"custom.userId\" default=\"ssl-userid-secret\" />"
            + "<Property name=\"custom.monkey\" default=\"visible-ssl-monkey\" />"
            + "</Configure>\n";
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(
                write("perc-ds.properties", percDsProperties),
                null,
                write("installation.properties", installationProperties),
                write("perc-ssl.xml", percSslXml),
                write("jvm.ini", jvmIni),
                write("perc.ini", percIni),
                write("shutdown.ini", shutdownIni)));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    for (String key :
        List.of(
            "perc.ds.9.loginId",
            "perc.ds.9.loginPw",
            "perc.ds.9.pw",
            "perc.ds.9.user",
            "perc.ds.9.username",
            "perc.ds.9.userId",
            "perc.ds.9.auth",
            "perc.ds.9.passphrase",
            "perc.ds.9.authorization",
            "perc.ds.9.credential",
            "perc.ds.9.customNote",
            "custom.loginPw",
            "custom.userId",
            "custom.pw",
            "custom.auth",
            "custom.authorization",
            "jvm.system.custom.loginPw",
            "jvm.system.custom.pw",
            "jvm.system.custom.userId",
            "jvm.system.custom.auth",
            "jvm.system.custom.passphrase",
            "jvm.flag.2",
            "perc-ssl.loginPw",
            "custom.userId")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertTrue(entry.getSecret(), key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }
    // custom.loginPw/custom.userId above are the perc.ini and perc-ssl.xml entries (the
    // installation.properties spellings share the custom.* keys and lose first-wins to the
    // earlier-processed ini file); both spellings are credential names either way.
    for (String[] visible :
        new String[][] {
          {"perc.ds.9.name", "DS9"},
          {"perc.ds.9.server", "jdbc:mysql://dbhost.example:3306/appdb"},
          {"perc.ds.9.monkey", "visible-ds-monkey"},
          {"perc.ds.9.keyStorePath", "/visible/ds/keystore.jks"},
          {"perc.ds.9.pwd.encrypted", "N"},
          {"jetty.sslContext.keyStorePath", "/visible/install/keystore.jks"},
          {"custom.authType", "visible-install-authtype"},
          {"custom.monkey", "visible-install-monkey"},
          {"jvm.xms", "256m"},
          {"jvm.system.plain.monkey", "visible-jvm-monkey"},
          {"jvm.flag.1", "-plainAuthType=visible-jvm-authtype"},
          {"perc-ssl.keyStorePath", "/visible/ssl/keystore.jks"},
          {"custom.monkey", "visible-install-monkey"},
        }) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(visible[0]);
      assertNotNull(entry, visible[0]);
      assertFalse(entry.getSecret(), visible[0]);
      assertEquals(visible[1], entry.getCurrentValue(), visible[0]);
    }
    // perc.ini / shutdown.ini carry distinct custom.* keys processed after installation.
    assertEquals(
        "********", adaptor.findEntryByKey("custom.loginPw").getCurrentValue());
    assertNotNull(adaptor.findEntryByKey("custom.user"));
    assertTrue(adaptor.findEntryByKey("custom.user").getSecret());
    assertTrue(adaptor.findEntryByKey("custom.loginId").getSecret());
  }

  @Test
  void percDsXmlDefaultsAreDiscoveredWhenPropertiesFileIsAbsent() throws Exception {
    Path xmlOnly = write(ReadOnlyConfigDomains.SOURCE_PERC_DS_XML, PERC_DS_XML);
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(
                null, xmlOnly, null, null, null, null, null));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    ConfigurationCatalogEntry name = adaptor.findEntryByKey("perc.ds.1.name");
    assertEquals("XmlDefaultDS", name.getCurrentValue());
    assertEquals("perc-ds.xml", name.getSourceFile());
    assertTrue(name.getReadOnly());
    assertEquals(
        "file:../../Repository/CMDB",
        adaptor.findEntryByKey("perc.ds.1.server").getCurrentValue());
    ConfigurationCatalogEntry uid = adaptor.findEntryByKey("perc.ds.1.uid");
    assertTrue(uid.getSecret());
    assertFalse(uid.getSecretConfigured());
    assertNull(uid.getCurrentValue());
    assertTrue(adaptor.listEntries(null, null, "perc-ds.xml").stream()
        .allMatch(e -> "perc-ds.xml".equals(e.getSourceFile())));
  }

  @Test
  void nonAdminCallersNeverSeeCmsJettyEntriesAndCannotWrite() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(null, null, null, standardFiles());
    ConfigurationCatalogAdaptor designer =
        adaptor(false, discovery, tempDir.resolve("audit.jsonl"));

    for (String key :
        List.of(
            "perc.ds.1.pwd",
            "jetty.ssl.port",
            "jetty.sslContext.keyStorePassword",
            "jvm.xmx",
            "jetty.shutdown.key",
            "perc-ssl.includeProtocols")) {
      assertNull(designer.findEntryByKey(key), key);
      assertTrue(designer.listEntries(null, null, null).stream()
          .noneMatch(e -> e.getKey().equals(key)), key);
    }
    assertTrue(designer.listEntries(null, "HTTP/TLS", null).isEmpty());
    assertTrue(designer.listEntries(null, "Datasources", null).isEmpty());
    assertTrue(designer.listEntries(null, "JVM", null).isEmpty());
    assertTrue(designer.listEntries(null, "Shutdown", null).isEmpty());
    for (ConfigurationCatalogEntry entry : designer.listEntries(null, null, null)) {
      assertFalse(
          entry.getSourceFile() != null && JETTY_SOURCES.contains(entry.getSourceFile()),
          "non-Admin must not see " + entry.getKey());
    }
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> designer.updateValue("jetty.ssl.port", "9443"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void writesRollbacksAndImportsAgainstCmsJettyKeysAreRejectedWithoutTouchingDiskOrAudit()
      throws Exception {
    ReadOnlyConfigDomains.JettyConfigFiles files = standardFiles();
    Path auditLog = tempDir.resolve("catalog-audit.jsonl");
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(null, null, null, files);
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, auditLog);

    Map<Path, String> before = new java.util.LinkedHashMap<>();
    for (Path path :
        List.of(
            files.percDsProperties(),
            files.percDsXml(),
            files.installationProperties(),
            files.percSslXml(),
            files.jvmIni(),
            files.percIni(),
            files.shutdownIni())) {
      before.put(path, Files.readString(path));
    }

    for (String key :
        List.of(
            "perc.ds.1.pwd",
            "perc.ds.1.uid",
            "jetty.ssl.port",
            "jetty.sslContext.keyStorePassword",
            "jvm.xmx",
            "jvm.system.javax.net.ssl.keyStorePassword",
            "jetty.shutdown.key",
            "perc-ssl.includeProtocols",
            "jetty.httpConfig.sendServerVersion")) {
      WebApplicationException update =
          assertThrows(
              WebApplicationException.class, () -> adaptor.updateValue(key, "tampered"), key);
      assertEquals(405, update.getResponse().getStatus(), key);
      WebApplicationException rollback =
          assertThrows(WebApplicationException.class, () -> adaptor.rollback(key), key);
      assertEquals(405, rollback.getResponse().getStatus(), key);
      assertEquals(List.of(), adaptor.history(key), key);
    }

    // Import: restating a read-only value is UNCHANGED, a differing value is INVALID, and a
    // masked secret is SKIPPED_SECRET — and no row or result exposes a raw secret.
    ConfigurationCatalogEntry restated = new ConfigurationCatalogEntry();
    restated.setKey("jetty.ssl.port");
    restated.setCurrentValue("8443");
    ConfigurationCatalogEntry changed = new ConfigurationCatalogEntry();
    changed.setKey("jetty.http.port");
    changed.setCurrentValue("8080");
    ConfigurationCatalogEntry masked = new ConfigurationCatalogEntry();
    masked.setKey("perc.ds.1.pwd");
    masked.setCurrentValue("********");
    ConfigurationCatalogImportRequest dryRunRequest = new ConfigurationCatalogImportRequest();
    dryRunRequest.setSchemaVersion("1");
    dryRunRequest.setDryRun(true);
    dryRunRequest.setEntries(List.of(restated, changed, masked));
    ConfigurationCatalogImportResult result = adaptor.importEntries(dryRunRequest);
    assertEquals(3, result.getRows().size());
    assertEquals(
        "UNCHANGED",
        rowByKey(result, "jetty.ssl.port").getStatus());
    assertEquals("INVALID", rowByKey(result, "jetty.http.port").getStatus());
    assertEquals("SKIPPED_SECRET", rowByKey(result, "perc.ds.1.pwd").getStatus());
    for (ConfigurationCatalogImportRow row : result.getRows()) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(row, secret);
      }
    }

    // A non-dry-run apply carrying the INVALID change is rejected wholesale.
    dryRunRequest.setDryRun(false);
    IllegalArgumentException rejected =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(dryRunRequest));
    assertTrue(rejected.getMessage().contains("jetty.http.port"));

    // A restated-only apply changes nothing, creates no backup, and writes no audit record.
    ConfigurationCatalogImportRequest restatedOnly = new ConfigurationCatalogImportRequest();
    restatedOnly.setSchemaVersion("1");
    restatedOnly.setDryRun(false);
    restatedOnly.setEntries(List.of(restated));
    ConfigurationCatalogImportResult restatedResult = adaptor.importEntries(restatedOnly);
    assertEquals(0, restatedResult.getChangedCount());
    assertTrue(restatedResult.getBackupFileNames().isEmpty());

    for (Map.Entry<Path, String> entry : before.entrySet()) {
      assertEquals(
          entry.getValue(),
          Files.readString(entry.getKey()),
          entry.getKey().getFileName() + " must be untouched");
    }
    assertFalse(Files.exists(auditLog), "no audit row may be written for rejected read-only keys");
    try (Stream<Path> paths = Files.list(tempDir)) {
      assertTrue(
          paths.noneMatch(p -> p.getFileName().toString().contains(".bak.")),
          "no backups may be created for read-only keys");
    }
  }

  private static ConfigurationCatalogImportRow rowByKey(
      ConfigurationCatalogImportResult result, String key) {
    return result.getRows().stream()
        .filter(r -> key.equals(r.getKey()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing import row " + key));
  }

  @Test
  void repeatedHeapOptionsUseLastValueAndInlineHashCharactersArePreserved() throws Exception {
    String ini =
        """
        --module=jvm
        -Xms256m
        -Xmx512m
        -Xmx1024m
        -Xms384m
        -Dexample.url=https://example.test/#section
        -Dservice.apiKey="""
            + RAW_API_KEY
            + "\n"
            + "-Dservice.api_key="
            + RAW_API_KEY_SNAKE
            + "\n";
    Path jvm = write("jvm-override.ini", ini);
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(
                null, null, null, null, jvm, null, null));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));
    assertEquals("384m", adaptor.findEntryByKey("jvm.xms").getCurrentValue());
    assertEquals("1024m", adaptor.findEntryByKey("jvm.xmx").getCurrentValue());
    assertEquals(
        "https://example.test/#section",
        adaptor.findEntryByKey("jvm.system.example.url").getCurrentValue());
    assertEquals("********", adaptor.findEntryByKey("jvm.system.service.apiKey").getCurrentValue());
    assertEquals("********", adaptor.findEntryByKey("jvm.system.service.api_key").getCurrentValue());
    for (ConfigurationCatalogEntry entry : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(entry, RAW_API_KEY);
      assertNoFieldContains(entry, RAW_API_KEY_SNAKE);
    }
  }

  @Test
  void oracleServerFragmentsAndJdbcUrlsNeverLeakCredentials() {
    assertEquals(
        "ora.internal.example:1521:CMDB",
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "reporter/" + RAW_ORACLE_FRAGMENT + "@ora.internal.example:1521:CMDB"));
    assertEquals(
        "thin:@ora.internal.example:1521:CMDB",
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "thin:reporter/" + RAW_ORACLE_FRAGMENT + "@ora.internal.example:1521:CMDB"));
    assertEquals(
        "jdbc:oracle:thin:@ora.internal.example:1521:ORCL",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:oracle:thin:reporter/" + RAW_ORACLE_PWD + "@ora.internal.example:1521:ORCL"));
    String sanitized =
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "//" + RAW_DB_UID + ":" + RAW_DB_PWD + "@db.internal.example:3306/percmts");
    assertEquals("//db.internal.example:3306/percmts", sanitized);
    assertFalse(sanitized.contains(RAW_DB_UID));
    assertFalse(sanitized.contains(RAW_DB_PWD));
    // Delimiter/braced credential values must never leak partially.
    String bracedServer =
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "//db.internal.example:1433;password={first;second}");
    assertEquals("//db.internal.example:1433", bracedServer);
    assertFalse(bracedServer.contains("first"));
    assertFalse(bracedServer.contains("second"));
    String bracedJdbc =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:sqlserver://db.internal.example:1433;databaseName=percmts;password={first;second}");
    assertEquals("jdbc:sqlserver://db.internal.example:1433/percmts", bracedJdbc);
    assertFalse(bracedJdbc.contains("first"));
    assertFalse(bracedJdbc.contains("second"));
    // Quoted credentials containing @ must be stripped wholly (last @ delimits the host).
    String quotedOracleJdbc =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:oracle:thin:reporter/\"pass@word\"@db.example:1521:CMDB");
    assertEquals("jdbc:oracle:thin:@db.example:1521:CMDB", quotedOracleJdbc);
    assertFalse(quotedOracleJdbc.contains("pass"));
    assertFalse(quotedOracleJdbc.contains("word"));
    String quotedOracleServer =
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "reporter/\"pass@word\"@db.example:1521:CMDB");
    assertEquals("db.example:1521:CMDB", quotedOracleServer);
    assertFalse(quotedOracleServer.contains("pass"));
    String quotedThinServer =
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "thin:reporter/\"pass@word\"@db.example:1521:CMDB");
    assertEquals("thin:@db.example:1521:CMDB", quotedThinServer);
    String quotedMysql =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:mysql://user:\"p@ss\"@db.example:3306/percmts");
    assertEquals("jdbc:mysql://db.example:3306/percmts", quotedMysql);
    assertFalse(quotedMysql.contains("p@ss"));
    // An @ inside a query parameter is not userinfo and must not corrupt the host summary.
    assertEquals(
        "db.example/percmts",
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "db.example/percmts?email=a@b.example"));
    assertEquals(
        "jdbc:oracle:thin:@db.example:1521:CMDB",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:oracle:thin:@db.example:1521:CMDB?remarks=a@b"));
    // Quoted delimiters inside credentials must not split the userinfo early.
    String quotedSemiServer =
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "reporter/\"demo;pass\"@db.example:1521:CMDB");
    assertEquals("db.example:1521:CMDB", quotedSemiServer);
    assertFalse(quotedSemiServer.contains("demo"));
    assertFalse(quotedSemiServer.contains("pass"));
    String quotedSemiJdbc =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:oracle:thin:reporter/\"demo;pass\"@db.example:1521:CMDB");
    assertEquals("jdbc:oracle:thin:@db.example:1521:CMDB", quotedSemiJdbc);
    assertFalse(quotedSemiJdbc.contains("demo"));
    assertFalse(quotedSemiJdbc.contains("pass"));
    String quotedBoth =
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "reporter/\"demo;@pass\"@db.example:1521:CMDB");
    assertEquals("db.example:1521:CMDB", quotedBoth);
    String quotedAuthority =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:mysql://user:\"p;@ss\"@db.example:3306/percmts");
    assertEquals("jdbc:mysql://db.example:3306/percmts", quotedAuthority);
    // Unquoted semicolon inside userinfo must be stripped as userinfo, not split early.
    String semicolonUserinfo =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:mysql://alice:alpha;beta@db.example:3306/cms");
    assertEquals("jdbc:mysql://db.example:3306/cms", semicolonUserinfo);
    assertFalse(semicolonUserinfo.contains("alice"));
    assertFalse(semicolonUserinfo.contains("alpha"));
    String sqlserverBracedAt =
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:sqlserver://db.example:1433;databaseName=cmdb;password={p@ss}");
    assertEquals("jdbc:sqlserver://db.example:1433/cmdb", sqlserverBracedAt);
    assertFalse(sqlserverBracedAt.contains("p@ss"));
    assertFalse(sqlserverBracedAt.contains("ss"));
  }

  @Test
  void duplicateIniKeysUseLastValuePrecedence() throws Exception {
    Path shutdown =
        write(
            "shutdown-dup.ini",
            "--module=shutdown\njetty.shutdown.port=50011\njetty.shutdown.port=50123\n"
                + "jetty.shutdown.host=127.0.0.1\n");
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(
                null, null, null, null, null, null, shutdown));
    ConfigurationCatalogEntry port =
        adaptor(true, discovery, tempDir.resolve("audit.jsonl"))
            .findEntryByKey("jetty.shutdown.port");
    assertEquals("50123", port.getCurrentValue());
    assertEquals("integer", port.getDataType());
  }

  @Test
  void defaultsDirectoryIsDiscoveredWhenBaseHasNoOverride() throws Exception {
    Path base = tempDir.resolve("jetty").resolve("base");
    Path defaults = tempDir.resolve("jetty").resolve("defaults");
    Path baseEtc = Files.createDirectories(base.resolve("etc"));
    Path baseStartD = Files.createDirectories(base.resolve("start.d"));
    Path defaultsEtc = Files.createDirectories(defaults.resolve("etc"));
    Path defaultsStartD = Files.createDirectories(defaults.resolve("start.d"));
    Files.writeString(
        baseEtc.resolve(ReadOnlyConfigDomains.SOURCE_INSTALLATION_PROPERTIES),
        "jetty.http.port=9992\n");
    Files.writeString(
        defaultsEtc.resolve(ReadOnlyConfigDomains.SOURCE_PERC_SSL_XML), PERC_SSL_XML);
    Files.writeString(defaultsStartD.resolve(ReadOnlyConfigDomains.SOURCE_JVM_INI), JVM_INI);
    Files.writeString(defaultsStartD.resolve(ReadOnlyConfigDomains.SOURCE_SHUTDOWN_INI), SHUTDOWN_INI);
    // Partial start.d overrides: base restates only what it changes; defaults still apply.
    Files.writeString(baseStartD.resolve(ReadOnlyConfigDomains.SOURCE_JVM_INI), "-Xmx8192m\n");
    Files.writeString(
        baseStartD.resolve(ReadOnlyConfigDomains.SOURCE_SHUTDOWN_INI),
        "jetty.shutdown.port=50123\n");

    String previousBase = System.getProperty("jetty.base");
    String previousDefaults = System.getProperty("jetty_perc_defaults");
    try {
      System.setProperty("jetty.base", base.toString());
      System.setProperty("jetty_perc_defaults", defaults.toString());
      ReadOnlyConfigDomains.JettyConfigFiles files = ReadOnlyConfigDomains.jettyConfigFiles();
      assertEquals(
          baseEtc.resolve(ReadOnlyConfigDomains.SOURCE_INSTALLATION_PROPERTIES),
          files.installationProperties(),
          "base installation.properties wins");
      assertEquals(
          defaultsEtc.resolve(ReadOnlyConfigDomains.SOURCE_PERC_SSL_XML),
          files.percSslXml(),
          "defaults perc-ssl.xml is found when base has no override");
      assertEquals(
          defaultsStartD.resolve(ReadOnlyConfigDomains.SOURCE_JVM_INI),
          files.jvmIni(),
          "defaults jvm.ini is found");
      assertEquals(2, files.jvmIniSources().size(), "defaults + base jvm.ini both merged");

      ReadOnlyConfigDomains.Discovery discovery =
          ReadOnlyConfigDomains.discover(null, null, null, files);
      ConfigurationCatalogAdaptor adaptor =
          adaptor(true, discovery, tempDir.resolve("audit.jsonl"));
      assertEquals("9992", adaptor.findEntryByKey("jetty.http.port").getCurrentValue());
      assertEquals(
          "TLSv1.2,TLSv1.3",
          adaptor.findEntryByKey("perc-ssl.includeProtocols").getCurrentValue());
      // Partial base jvm.ini overrides -Xmx but inherits -Xms and default system properties.
      assertEquals("8192m", adaptor.findEntryByKey("jvm.xmx").getCurrentValue());
      assertEquals("512m", adaptor.findEntryByKey("jvm.xms").getCurrentValue());
      assertEquals(
          "@@rxdir@@", adaptor.findEntryByKey("jvm.system.rxdeploydir").getCurrentValue());
      // Partial base shutdown.ini overrides port but inherits host/key/exit.
      assertEquals(
          "50123", adaptor.findEntryByKey("jetty.shutdown.port").getCurrentValue());
      assertEquals(
          "127.0.0.1", adaptor.findEntryByKey("jetty.shutdown.host").getCurrentValue());
      assertEquals(
          "********", adaptor.findEntryByKey("jetty.shutdown.key").getCurrentValue());
      assertEquals("true", adaptor.findEntryByKey("jetty.shutdown.exit").getCurrentValue());
    } finally {
      restoreSystemProperty("jetty.base", previousBase);
      restoreSystemProperty("jetty_perc_defaults", previousDefaults);
    }
  }

  private static void restoreSystemProperty(String key, String value) {
    if (value == null) {
      System.clearProperty(key);
    } else {
      System.setProperty(key, value);
    }
  }

  @Test
  void explicitIniPropertyOverridesPercSslXmlDefault() throws Exception {
    Path ssl = write("perc-ssl-override.xml", PERC_SSL_XML);
    Path percIni = write("perc-ini-override.ini", "--module=perc\njetty.sslContext.keystoreType=PKCS12\n");

    ReadOnlyConfigDomains.Discovery withIni =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(
                null, null, null, ssl, null, percIni, null));
    ConfigurationCatalogEntry override =
        adaptor(true, withIni, tempDir.resolve("audit.jsonl"))
            .findEntryByKey("jetty.sslContext.keystoreType");
    assertEquals("PKCS12", override.getCurrentValue());
    assertEquals("perc.ini", override.getSourceFile());
    assertTrue(override.getReadOnly());

    ReadOnlyConfigDomains.Discovery xmlOnly =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(
                null, null, null, ssl, null, null, null));
    ConfigurationCatalogEntry defaultType =
        adaptor(true, xmlOnly, tempDir.resolve("audit.jsonl"))
            .findEntryByKey("jetty.sslContext.keystoreType");
    assertEquals("JKS", defaultType.getCurrentValue());
    assertEquals("perc-ssl.xml", defaultType.getSourceFile());
  }

  @Test
  void jettyBaseLayoutResolvesPortablePathsAndAbsentFilesAreOmitted() throws Exception {
    Path jettyBase = tempDir.resolve("jetty").resolve("base");
    Path etc = jettyBase.resolve("etc");
    Path startD = jettyBase.resolve("start.d");
    Files.createDirectories(etc);
    Files.createDirectories(startD);
    Files.writeString(etc.resolve(ReadOnlyConfigDomains.SOURCE_PERC_DS_PROPERTIES), PERC_DS_PROPERTIES);
    Files.writeString(
        etc.resolve(ReadOnlyConfigDomains.SOURCE_INSTALLATION_PROPERTIES), INSTALLATION_PROPERTIES);
    Files.writeString(startD.resolve(ReadOnlyConfigDomains.SOURCE_JVM_INI), JVM_INI);
    Files.writeString(startD.resolve(ReadOnlyConfigDomains.SOURCE_SHUTDOWN_INI), SHUTDOWN_INI);

    ReadOnlyConfigDomains.JettyConfigFiles files =
        ReadOnlyConfigDomains.JettyConfigFiles.under(jettyBase);
    assertEquals(startD.resolve("jvm.ini"), files.jvmIni());
    assertEquals(etc.resolve("perc-ds.xml"), files.percDsXml());

    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discover(null, null, null, files);
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));
    assertNotNull(adaptor.findEntryByKey("perc.ds.1.name"));
    assertNotNull(adaptor.findEntryByKey("jetty.ssl.port"));
    assertNotNull(adaptor.findEntryByKey("jvm.xmx"));
    assertNotNull(adaptor.findEntryByKey("jetty.shutdown.port"));
    assertTrue(adaptor.listEntries(null, null, "perc-ds.xml").isEmpty());
    assertTrue(adaptor.listEntries(null, null, "perc-ssl.xml").isEmpty());
    assertTrue(adaptor.listEntries(null, null, "perc.ini").isEmpty());

    // Completely absent jetty base yields an empty discovery (no exception).
    Path emptyBase = tempDir.resolve("empty").resolve("jetty").resolve("base");
    Files.createDirectories(emptyBase);
    assertTrue(
        ReadOnlyConfigDomains.discover(
                null, null, null, ReadOnlyConfigDomains.JettyConfigFiles.under(emptyBase))
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discover(
                null, null, null, ReadOnlyConfigDomains.JettyConfigFiles.none())
            .definitions()
            .isEmpty());
    assertEquals(
        ReadOnlyConfigDomains.Discovery.empty().definitions(),
        ReadOnlyConfigDomains.discover(null, null, null).definitions());
  }

  @Test
  void entityBearingAndMalformedJettyXmlContributesNoEntries() throws Exception {
    String xxeDsXml =
        """
        <?xml version="1.0"?>
        <!DOCTYPE Configure [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
        <Configure>
          <Property name="perc.ds.1.name" default="&xxe;"/>
        </Configure>
        """;
    String xxeSslXml =
        """
        <?xml version="1.0"?>
        <!DOCTYPE Configure [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
        <Configure>
          <Set name="IncludeProtocols"><Array><Item>&xxe;</Item></Array></Set>
        </Configure>
        """;
    Path badDs = write("perc-ds-xxe.xml", xxeDsXml);
    Path badSsl = write("perc-ssl-xxe.xml", xxeSslXml);
    Path broken = write("perc-ssl-broken.xml", "<Configure><Set name=\"IncludeProtocols\">");

    ReadOnlyConfigDomains.Discovery xxe =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(null, badDs, null, badSsl, null, null, null));
    assertTrue(xxe.definitions().isEmpty(), "entity-bearing Jetty XML must contribute no entries");
    for (ConfigurationCatalog.Definition definition : xxe.definitions()) {
      for (String secret : RAW_SECRETS) {
        assertFalse(definition.description().contains(secret));
      }
    }
    ReadOnlyConfigDomains.Discovery malformed =
        ReadOnlyConfigDomains.discover(
            null,
            null,
            null,
            ReadOnlyConfigDomains.JettyConfigFiles.of(null, null, null, broken, null, null, null));
    assertTrue(malformed.definitions().isEmpty());
  }
}
