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
import com.percussion.utils.io.PathUtils;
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
import java.util.stream.Stream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only DTS security, Catalina, logging, and Tomcat 11 domain discovery (#9271): the DTS
 * {@code conf/perc/perc-catalina.properties}, {@code perc-security.properties} and per-service
 * {@code *-log4j2.xml} files plus Tomcat 11 {@code catalina.properties}, {@code context.xml},
 * {@code server.xml}, and {@code log4j2-tomcat.xml} surface as {@code readOnly=true}, Admin-only
 * catalog entries. Keystore/truststore passphrases, credential-named properties/attributes, and
 * the Tomcat shutdown command are masked; XML is parsed XXE-safely; missing DTS directories
 * degrade gracefully; writes/rollbacks/imports are rejected without touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogDtsReadOnlyDomainsTest {

  // mkd-code-review[secrets.heuristic]: mock fixture credentials only — never real secrets
  private static final String RAW_KEYSTORE_PASS = "keystore-fixture-pass-value";
  private static final String RAW_TRUSTSTORE_PASS = "truststore-fixture-pass-value";
  private static final String RAW_SECURITY_TOKEN = "security-token-fixture-value";
  private static final String RAW_USERINFO = "svc-user:userinfo-fixture-secret";
  private static final String RAW_SERVER_PASSWORD = "connector-fixture-password-value";
  private static final String RAW_CERT_PASSWORD = "certificate-fixture-password-value";
  private static final String RAW_TOMCAT_SHUTDOWN = "SHUTDOWN-FIXTURE-SECRET";
  private static final String RAW_ENV_PASSWORD = "environment-fixture-password-value";

  private static final List<String> RAW_SECRETS =
      List.of(
          RAW_KEYSTORE_PASS,
          RAW_TRUSTSTORE_PASS,
          RAW_SECURITY_TOKEN,
          "userinfo-fixture-secret",
          RAW_SERVER_PASSWORD,
          RAW_CERT_PASSWORD,
          RAW_TOMCAT_SHUTDOWN,
          RAW_ENV_PASSWORD);

  private static final List<String> DTS_SOURCES =
      List.of(
          ReadOnlyConfigDomains.SOURCE_PERC_CATALINA_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_PERC_SECURITY_PROPERTIES,
          "caching-log4j2.xml",
          "comments-log4j2.xml",
          "feeds-log4j2.xml",
          "forms-log4j2.xml",
          "membership-log4j2.xml",
          "metadata-log4j2.xml",
          "polls-log4j2.xml",
          ReadOnlyConfigDomains.SOURCE_TOMCAT_CATALINA_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_TOMCAT_CONTEXT_XML,
          ReadOnlyConfigDomains.SOURCE_TOMCAT_SERVER_XML,
          ReadOnlyConfigDomains.SOURCE_LOG4J2_TOMCAT);

  private static final String PERC_CATALINA_PROPERTIES =
      """
      # HTTP fields
      http.port=9980
      http.address=0.0.0.0
      http.maxThreads=150
      http.connectionTimeout=20000

      # HTTPS fields
      https.SSLEnabled=true
      https.port=8443
      https.keystoreFile=conf/.keystore
      https.keystorePass="""
          + RAW_KEYSTORE_PASS
          + "\n"
          + """
      https.keystoreType=PKCS12
      https.keyAlias=tomcat
      https.truststorePass="""
          + RAW_TRUSTSTORE_PASS
          + "\n"
          + """
      https.clientAuth=false
      https.protocols=TLSv1.2,TLSv1.3
      https.ciphers=TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256
      shutdown.port=8005
      """;

  private static final String PERC_SECURITY_PROPERTIES =
      """
      encryption.type=ENC
      contentSecurityPolicy=default-src 'self'
      cspReportOnly=false
      xframeOptionsPolicy=SAMEORIGIN
      xssProtection=true
      accessControlAllowedOrigins=*
      hstsIncludeSubDomains=true
      hstsMaxAgeSeconds=31536000
      disableCSRFProtection=false
      referrerPolicy=strict-origin-when-cross-origin
      csrfCookieHttpOnly=false
      cacheControlMaxAgeValue=60
      cacheControlMaxAgeUnit=SECONDS
      securityApiToken="""
          + RAW_SECURITY_TOKEN
          + "\n"
          + "callbackUrl=https://"
          + RAW_USERINFO
          + "@delivery.example/cb\n";

  private static final String TOMCAT_CATALINA_PROPERTIES =
      "package.access=sun.,org.apache.catalina.,org.apache.coyote.\n"
          + "package.definition=sun.,java.,org.apache.catalina.,\\\n"
          + "org.apache.coyote.\n"
          + "common.loader=\"${catalina.base}/lib\",\"${catalina.home}/lib\"\n"
          + "tomcat.util.scan.StandardJarScanFilter.jarsToSkip=\\\n"
          + "tomcat-api.jar,\\\n"
          + "tomcat-util.jar\n"
          + "org.apache.tomcat.util.digester.PROPERTY_SOURCE="
          + "com.percussion.tomcat.PSTomcatPropertySource\n";

  private static final String TOMCAT_CONTEXT_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Context>
        <WatchedResource>WEB-INF/web.xml</WatchedResource>
        <WatchedResource>WEB-INF/tomcat-web.xml</WatchedResource>
        <WatchedResource>${catalina.base}/conf/web.xml</WatchedResource>
        <Environment name="db/password" type="java.lang.String"
          value="@@ENV_PASSWORD@@" />
        <Environment name="jdbc/visible" type="java.lang.String" value="visible-env-value" />
      </Context>
      """
          .replace("@@ENV_PASSWORD@@", RAW_ENV_PASSWORD);

  private static final String TOMCAT_SERVER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Server port="${shutdown.port}" shutdown="@@SHUTDOWN@@">
        <Listener className="org.apache.catalina.startup.VersionLoggerListener" />
        <Listener className="org.apache.catalina.core.JreMemoryLeakPreventionListener" />
        <GlobalNamingResources>
          <Resource name="UserDatabase" auth="Container"
            type="org.apache.catalina.UserDatabase"
            factory="org.apache.catalina.users.MemoryUserDatabaseFactory"
            pathname="conf/tomcat-users.xml" />
        </GlobalNamingResources>
        <Service name="Catalina">
          <Connector SSLEnabled="${http.SSLEnabled}" port="${http.port}" scheme="http" />
          <Connector SSLEnabled="${https.SSLEnabled}" port="${https.port}" scheme="https"
            password="@@SERVER_PASSWORD@@">
            <SSLHostConfig hostName="_default_"
              protocols="${https.sslEnabledProtocols}" ciphers="${https.ciphers}">
              <Certificate certificateKeystoreFile="${https.keystoreFile}"
                certificateKeystorePassword="@@CERT_PASSWORD@@"
                certificateKeystoreType="${https.keystoreType}" />
            </SSLHostConfig>
          </Connector>
          <Engine name="Catalina" defaultHost="localhost">
            <Realm className="org.apache.catalina.realm.LockOutRealm">
              <Realm className="org.apache.catalina.realm.UserDatabaseRealm"
                resourceName="UserDatabase">
                <CredentialHandler
                  className="org.apache.catalina.realm.MessageDigestCredentialHandler"
                  algorithm="SHA" />
              </Realm>
            </Realm>
            <Host name="localhost" appBase="webapps" unpackWARs="true" autoDeploy="true">
              <Valve className="org.apache.catalina.valves.AccessLogValve" directory="logs"
                prefix="localhost_access_log" suffix=".txt" pattern="%h %l" />
              <Valve className="org.apache.catalina.valves.ErrorReportValve"
                showReport="false" />
            </Host>
            <Valve className="com.percussion.tomcat.valves.PSSimpleRedirectorValve"
              targetHost="localhost" />
          </Engine>
        </Service>
      </Server>
      """
          .replace("@@SHUTDOWN@@", RAW_TOMCAT_SHUTDOWN)
          .replace("@@SERVER_PASSWORD@@", RAW_SERVER_PASSWORD)
          .replace("@@CERT_PASSWORD@@", RAW_CERT_PASSWORD);

  private static final String LOG4J2_TOMCAT =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <Configuration status="info">
        <Appenders>
          <Console name="CONSOLE" target="SYSTEM_OUT">
            <PatternLayout pattern="%d [%t] %-5p %c- %m%n" />
          </Console>
          <RollingFile name="CATALINA"
            fileName="${logdir}/catalina.log"
            filePattern="${logdir}/catalina.%d{yyyy-MM-dd}.log.gz">
            <PatternLayout pattern="%d [%t] %-5p %c- %m%n" />
          </RollingFile>
          <RollingFile name="app/one" fileName="logs/one.log" />
          <RollingFile name="app-one" fileName="logs/two.log" />
        </Appenders>
        <Loggers>
          <Root level="info">
            <AppenderRef ref="CATALINA" />
          </Root>
          <Logger name="org.apache.catalina.core.ContainerBase.[Catalina].[localhost]"
            level="info" additivity="false">
            <AppenderRef ref="LOCALHOST" />
          </Logger>
          <Logger name="a/b" level="info" />
          <Logger name="a-b" level="debug" />
        </Loggers>
      </Configuration>
      """;

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  private static String serviceLog4j2(String service, String rootLevel, String loggerLevel) {
    return """
        <?xml version="1.0" encoding="UTF-8"?>
        <Configuration status="error" name="@@SERVICE@@">
          <Appenders>
            <RollingRandomAccessFile name="RollingRandomAccessFile"
              fileName="${sys:catalina.base}/logs/@@SERVICE@@.log"
              filePattern="logs/$${date:yyyy-MM}/@@SERVICE@@-%d{MM-dd-yyyy}-%i.log.gz">
              <PatternLayout><Pattern>%d %msg%n</Pattern></PatternLayout>
            </RollingRandomAccessFile>
          </Appenders>
          <Loggers>
            <Root level="@@ROOT@@" includeLocation="true" additivity="false">
              <AppenderRef ref="RollingRandomAccessFile" />
            </Root>
            <Logger name="com.percussion.delivery.@@SERVICE@@" level="@@LOGGER@@"
              additivity="false">
              <AppenderRef ref="RollingRandomAccessFile" />
            </Logger>
          </Loggers>
        </Configuration>
        """
        .replace("@@SERVICE@@", service)
        .replace("@@ROOT@@", rootLevel)
        .replace("@@LOGGER@@", loggerLevel);
  }

  private static String serviceRootLevel(String service) {
    return "polls".equals(service) ? "info" : "error";
  }

  private ReadOnlyConfigDomains.DtsConfigFiles standardFiles() throws Exception {
    Path dtsRoot = Files.createDirectories(tempDir.resolve("Deployment").resolve("Server"));
    Path conf = Files.createDirectories(dtsRoot.resolve("conf"));
    Path confPerc = Files.createDirectories(conf.resolve("perc"));
    Path log4j2Conf = Files.createDirectories(dtsRoot.resolve("log4j2").resolve("conf"));
    Files.writeString(
        confPerc.resolve(ReadOnlyConfigDomains.SOURCE_PERC_CATALINA_PROPERTIES),
        PERC_CATALINA_PROPERTIES);
    Files.writeString(
        confPerc.resolve(ReadOnlyConfigDomains.SOURCE_PERC_SECURITY_PROPERTIES),
        PERC_SECURITY_PROPERTIES);
    for (String fileName : ReadOnlyConfigDomains.DTS_SERVICE_LOG4J2_FILES) {
      String service = fileName.substring(0, fileName.length() - "-log4j2.xml".length());
      Files.writeString(
          confPerc.resolve(fileName),
          serviceLog4j2(service, serviceRootLevel(service), "info"));
    }
    Files.writeString(
        conf.resolve(ReadOnlyConfigDomains.SOURCE_TOMCAT_CATALINA_PROPERTIES),
        TOMCAT_CATALINA_PROPERTIES);
    Files.writeString(
        conf.resolve(ReadOnlyConfigDomains.SOURCE_TOMCAT_CONTEXT_XML), TOMCAT_CONTEXT_XML);
    Files.writeString(
        conf.resolve(ReadOnlyConfigDomains.SOURCE_TOMCAT_SERVER_XML), TOMCAT_SERVER_XML);
    Files.writeString(log4j2Conf.resolve(ReadOnlyConfigDomains.SOURCE_LOG4J2_TOMCAT), LOG4J2_TOMCAT);
    return ReadOnlyConfigDomains.DtsConfigFiles.under(dtsRoot);
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, ReadOnlyConfigDomains.Discovery discovery, Path auditLogPath) {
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
        () -> auditLogPath);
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

  private static ConfigurationCatalogEntry entry(ConfigurationCatalogAdaptor adaptor, String key) {
    ConfigurationCatalogEntry value = adaptor.findEntryByKey(key);
    assertNotNull(value, key);
    return value;
  }

  @Test
  void dtsFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.DtsConfigFiles files = standardFiles();
    ReadOnlyConfigDomains.Discovery discovery = ReadOnlyConfigDomains.discoverDts(files);
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    // --- perc-catalina.properties ---
    ConfigurationCatalogEntry httpPort = entry(adaptor, "dts.catalina.http.port");
    assertEquals("9980", httpPort.getCurrentValue());
    assertEquals("integer", httpPort.getDataType());
    assertEquals("HTTP/TLS", httpPort.getCategory());
    assertEquals("perc-catalina.properties", httpPort.getSourceFile());
    assertTrue(httpPort.getReadOnly());
    assertEquals("ADMIN", httpPort.getVisibility());
    assertFalse(httpPort.getSecret());

    ConfigurationCatalogEntry httpsPort = entry(adaptor, "dts.catalina.https.port");
    assertEquals("8443", httpsPort.getCurrentValue());
    assertEquals("HTTP/TLS", httpsPort.getCategory());
    assertEquals(
        "conf/.keystore",
        entry(adaptor, "dts.catalina.https.keystoreFile").getCurrentValue());
    assertEquals("tomcat", entry(adaptor, "dts.catalina.https.keyAlias").getCurrentValue());
    assertEquals(
        "TLSv1.2,TLSv1.3", entry(adaptor, "dts.catalina.https.protocols").getCurrentValue());
    for (String secretKey :
        List.of("dts.catalina.https.keystorePass", "dts.catalina.https.truststorePass")) {
      ConfigurationCatalogEntry secret = entry(adaptor, secretKey);
      assertTrue(secret.getSecret(), secretKey);
      assertEquals("********", secret.getCurrentValue(), secretKey);
      assertTrue(secret.getSecretConfigured(), secretKey);
    }
    ConfigurationCatalogEntry shutdownPort = entry(adaptor, "dts.catalina.shutdown.port");
    assertEquals("8005", shutdownPort.getCurrentValue());
    assertEquals("Shutdown", shutdownPort.getCategory());

    // --- perc-security.properties ---
    ConfigurationCatalogEntry csp = entry(adaptor, "dts.security.contentSecurityPolicy");
    assertEquals("default-src 'self'", csp.getCurrentValue());
    assertEquals("Security", csp.getCategory());
    assertEquals("perc-security.properties", csp.getSourceFile());
    assertEquals("DTS Content Security Policy", csp.getDisplayName());
    assertTrue(csp.getReadOnly());
    assertEquals("ADMIN", csp.getVisibility());
    assertEquals("boolean", entry(adaptor, "dts.security.cspReportOnly").getDataType());
    assertEquals("SAMEORIGIN", entry(adaptor, "dts.security.xframeOptionsPolicy").getCurrentValue());
    ConfigurationCatalogEntry securityToken = entry(adaptor, "dts.security.securityApiToken");
    assertTrue(securityToken.getSecret());
    assertEquals("********", securityToken.getCurrentValue());
    assertTrue(securityToken.getSecretConfigured());
    ConfigurationCatalogEntry callbackUrl = entry(adaptor, "dts.security.callbackUrl");
    assertTrue(callbackUrl.getSecret());
    assertEquals("********", callbackUrl.getCurrentValue());

    // --- per-service *-log4j2.xml files ---
    for (String fileName : ReadOnlyConfigDomains.DTS_SERVICE_LOG4J2_FILES) {
      String service = fileName.substring(0, fileName.length() - "-log4j2.xml".length());
      ConfigurationCatalogEntry root =
          entry(adaptor, "dts.log4j2." + service + ".logger.root.level");
      assertEquals(serviceRootLevel(service), root.getCurrentValue(), fileName);
      assertEquals("Logging", root.getCategory(), fileName);
      assertEquals(fileName, root.getSourceFile(), fileName);
      assertEquals("ADMIN", root.getVisibility(), fileName);
      assertTrue(root.getReadOnly(), fileName);

      ConfigurationCatalogEntry appenderFile =
          entry(
              adaptor,
              "dts.log4j2." + service + ".appender.RollingRandomAccessFile.fileName");
      assertEquals("${sys:catalina.base}/logs/" + service + ".log", appenderFile.getCurrentValue());
      assertEquals(fileName, appenderFile.getSourceFile());
      ConfigurationCatalogEntry appenderPattern =
          entry(
              adaptor,
              "dts.log4j2." + service + ".appender.RollingRandomAccessFile.filePattern");
      assertEquals(
          "logs/$${date:yyyy-MM}/" + service + "-%d{MM-dd-yyyy}-%i.log.gz",
          appenderPattern.getCurrentValue());
      ConfigurationCatalogEntry logger =
          entry(
              adaptor,
              "dts.log4j2." + service + ".logger.com.percussion.delivery." + service + ".level");
      assertEquals("info", logger.getCurrentValue());
      assertEquals(fileName, logger.getSourceFile());
    }

    // --- Tomcat 11 catalina.properties ---
    ConfigurationCatalogEntry packageAccess =
        entry(adaptor, "dts.tomcat.catalina.package.access");
    assertEquals("sun.,org.apache.catalina.,org.apache.coyote.", packageAccess.getCurrentValue());
    assertEquals("Tomcat", packageAccess.getCategory());
    assertEquals("catalina.properties", packageAccess.getSourceFile());
    assertTrue(packageAccess.getReadOnly());
    assertEquals("ADMIN", packageAccess.getVisibility());
    assertEquals(
        "sun.,java.,org.apache.catalina.,org.apache.coyote.",
        entry(adaptor, "dts.tomcat.catalina.package.definition").getCurrentValue());
    assertTrue(
        entry(adaptor, "dts.tomcat.catalina.common.loader")
            .getCurrentValue()
            .contains("${catalina.base}/lib"));
    ConfigurationCatalogEntry jarsToSkip =
        entry(
            adaptor,
            "dts.tomcat.catalina.tomcat.util.scan.StandardJarScanFilter.jarsToSkip");
    assertTrue(jarsToSkip.getCurrentValue().contains("tomcat-api.jar"));
    assertTrue(jarsToSkip.getCurrentValue().contains("tomcat-util.jar"));
    assertEquals(
        "com.percussion.tomcat.PSTomcatPropertySource",
        entry(
                adaptor,
                "dts.tomcat.catalina.org.apache.tomcat.util.digester.PROPERTY_SOURCE")
            .getCurrentValue());

    // --- Tomcat 11 context.xml ---
    assertEquals(
        "WEB-INF/web.xml",
        entry(adaptor, "dts.tomcat.context.watchedResource.0").getCurrentValue());
    assertEquals(
        "${catalina.base}/conf/web.xml",
        entry(adaptor, "dts.tomcat.context.watchedResource.2").getCurrentValue());
    ConfigurationCatalogEntry watchedResource =
        entry(adaptor, "dts.tomcat.context.watchedResource.0");
    assertEquals("Tomcat", watchedResource.getCategory());
    assertEquals("context.xml", watchedResource.getSourceFile());
    assertEquals("ADMIN", watchedResource.getVisibility());
    assertTrue(watchedResource.getReadOnly());
    // Codex P1 (#9271): name/value elements classify by the declared Environment name.
    ConfigurationCatalogEntry envPassword =
        entry(adaptor, "dts.tomcat.context.environment.0.value");
    assertTrue(envPassword.getSecret());
    assertEquals("********", envPassword.getCurrentValue());
    assertTrue(envPassword.getSecretConfigured());
    ConfigurationCatalogEntry envVisible =
        entry(adaptor, "dts.tomcat.context.environment.1.value");
    assertFalse(envVisible.getSecret());
    assertEquals("visible-env-value", envVisible.getCurrentValue());
    assertEquals(
        "db/password", entry(adaptor, "dts.tomcat.context.environment.0.name").getCurrentValue());

    // --- Tomcat 11 server.xml ---
    assertEquals(
        "${shutdown.port}", entry(adaptor, "dts.tomcat.server.port").getCurrentValue());
    ConfigurationCatalogEntry shutdown = entry(adaptor, "dts.tomcat.server.shutdown");
    assertTrue(shutdown.getSecret());
    assertEquals("********", shutdown.getCurrentValue());
    assertTrue(shutdown.getSecretConfigured());
    assertEquals("Tomcat", shutdown.getCategory());
    assertEquals("server.xml", shutdown.getSourceFile());
    assertEquals(
        "org.apache.catalina.startup.VersionLoggerListener",
        entry(adaptor, "dts.tomcat.server.listener.0.className").getCurrentValue());
    assertEquals(
        "org.apache.catalina.core.JreMemoryLeakPreventionListener",
        entry(adaptor, "dts.tomcat.server.listener.1.className").getCurrentValue());
    ConfigurationCatalogEntry resourceAuth =
        entry(adaptor, "dts.tomcat.server.globalNamingResources.resource.auth");
    assertFalse(resourceAuth.getSecret(), "Tomcat Resource auth=Container is not a credential");
    assertEquals("Container", resourceAuth.getCurrentValue());
    assertEquals(
        "conf/tomcat-users.xml",
        entry(adaptor, "dts.tomcat.server.globalNamingResources.resource.pathname")
            .getCurrentValue());
    assertEquals("Catalina", entry(adaptor, "dts.tomcat.server.service.name").getCurrentValue());
    assertEquals(
        "${http.port}",
        entry(adaptor, "dts.tomcat.server.service.connector.0.port").getCurrentValue());
    assertEquals(
        "${https.port}",
        entry(adaptor, "dts.tomcat.server.service.connector.1.port").getCurrentValue());
    ConfigurationCatalogEntry connectorPassword =
        entry(adaptor, "dts.tomcat.server.service.connector.1.password");
    assertTrue(connectorPassword.getSecret());
    assertEquals("********", connectorPassword.getCurrentValue());
    ConfigurationCatalogEntry certPassword =
        entry(
            adaptor,
            "dts.tomcat.server.service.connector.1.sslHostConfig.certificate"
                + ".certificateKeystorePassword");
    assertTrue(certPassword.getSecret());
    assertEquals("********", certPassword.getCurrentValue());
    assertTrue(certPassword.getSecretConfigured());
    assertEquals(
        "${https.keystoreFile}",
        entry(
                adaptor,
                "dts.tomcat.server.service.connector.1.sslHostConfig.certificate"
                    + ".certificateKeystoreFile")
            .getCurrentValue());
    assertEquals(
        "org.apache.catalina.realm.LockOutRealm",
        entry(adaptor, "dts.tomcat.server.service.engine.realm.className").getCurrentValue());
    assertEquals(
        "UserDatabase",
        entry(
                adaptor,
                "dts.tomcat.server.service.engine.realm.realm.resourceName")
            .getCurrentValue());
    assertEquals(
        "SHA",
        entry(
                adaptor,
                "dts.tomcat.server.service.engine.realm.realm.credentialHandler.algorithm")
            .getCurrentValue());
    assertEquals(
        "localhost",
        entry(adaptor, "dts.tomcat.server.service.engine.host.name").getCurrentValue());
    assertEquals(
        "org.apache.catalina.valves.AccessLogValve",
        entry(adaptor, "dts.tomcat.server.service.engine.host.valve.0.className")
            .getCurrentValue());
    assertEquals(
        "org.apache.catalina.valves.ErrorReportValve",
        entry(adaptor, "dts.tomcat.server.service.engine.host.valve.1.className")
            .getCurrentValue());
    assertEquals(
        "com.percussion.tomcat.valves.PSSimpleRedirectorValve",
        entry(adaptor, "dts.tomcat.server.service.engine.valve.className").getCurrentValue());

    // --- log4j2-tomcat.xml ---
    ConfigurationCatalogEntry tomcatRoot =
        entry(adaptor, "dts.log4j2.tomcat.logger.root.level");
    assertEquals("info", tomcatRoot.getCurrentValue());
    assertEquals("Logging", tomcatRoot.getCategory());
    assertEquals("log4j2-tomcat.xml", tomcatRoot.getSourceFile());
    assertEquals("ADMIN", tomcatRoot.getVisibility());
    assertEquals(
        "${logdir}/catalina.log",
        entry(adaptor, "dts.log4j2.tomcat.appender.CATALINA.fileName").getCurrentValue());
    assertEquals(
        "${logdir}/catalina.%d{yyyy-MM-dd}.log.gz",
        entry(adaptor, "dts.log4j2.tomcat.appender.CATALINA.filePattern").getCurrentValue());
    ConfigurationCatalogEntry bracketLogger =
        entry(
            adaptor,
            "dts.log4j2.tomcat.logger.org.apache.catalina.core.ContainerBase"
                + ".[Catalina].[localhost].level");
    assertEquals("info", bracketLogger.getCurrentValue());
    assertEquals("log4j2-tomcat.xml", bracketLogger.getSourceFile());
    // Codex P2 (#9271): lossy tokenization must not collapse distinct logger/appender names.
    assertEquals(
        "info",
        entry(adaptor, "dts.log4j2.tomcat.logger.a/b.level").getCurrentValue());
    assertEquals(
        "debug",
        entry(adaptor, "dts.log4j2.tomcat.logger.a-b.level").getCurrentValue());
    assertEquals(
        "logs/one.log",
        entry(adaptor, "dts.log4j2.tomcat.appender.app/one.fileName").getCurrentValue());
    assertEquals(
        "logs/two.log",
        entry(adaptor, "dts.log4j2.tomcat.appender.app-one.fileName").getCurrentValue());

    // Every DTS entry is read-only + Admin-only and no field/export leaks a raw secret.
    List<ConfigurationCatalogEntry> dtsEntries = new ArrayList<>();
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (e.getSourceFile() != null && DTS_SOURCES.contains(e.getSourceFile())) {
        dtsEntries.add(e);
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
      }
    }
    assertFalse(dtsEntries.isEmpty());
    for (ConfigurationCatalogEntry e : dtsEntries) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(e, secret);
      }
      assertFalse(
          e.getCurrentValue() != null && e.getCurrentValue().contains("userinfo-fixture-secret"),
          e.getKey());
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(e, secret);
      }
    }

    // Category and source filters reach every DTS domain.
    for (String category : List.of("Security", "HTTP/TLS", "Shutdown", "Logging", "Tomcat")) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, category, null);
      assertFalse(filtered.isEmpty(), category);
      assertTrue(filtered.stream().allMatch(e -> category.equals(e.getCategory())), category);
    }
    for (String source : DTS_SOURCES) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, null, source);
      assertFalse(filtered.isEmpty(), source);
      assertTrue(filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
    }
  }

  private static List<Path> allPaths(ReadOnlyConfigDomains.DtsConfigFiles files) {
    List<Path> paths = new ArrayList<>();
    for (Path path :
        List.of(
            files.percCatalinaProperties(),
            files.percSecurityProperties(),
            files.catalinaProperties(),
            files.contextXml(),
            files.serverXml(),
            files.log4j2TomcatXml())) {
      if (path != null) {
        paths.add(path);
      }
    }
    paths.addAll(files.serviceLog4j2Files());
    return paths;
  }

  @Test
  void missingDtsDirectoriesDegradeGracefully() throws Exception {
    assertTrue(ReadOnlyConfigDomains.discoverDts(ReadOnlyConfigDomains.DtsConfigFiles.none())
        .definitions()
        .isEmpty());
    assertTrue(ReadOnlyConfigDomains.discoverDts(null).definitions().isEmpty());
    ReadOnlyConfigDomains.DtsConfigFiles absentLayout =
        ReadOnlyConfigDomains.DtsConfigFiles.under(
            tempDir.resolve("absent").resolve("Deployment").resolve("Server"));
    ReadOnlyConfigDomains.Discovery absentDiscovery = ReadOnlyConfigDomains.discoverDts(absentLayout);
    assertTrue(absentDiscovery.definitions().isEmpty());
    assertTrue(absentDiscovery.rawValues().isEmpty());

    ConfigurationCatalogAdaptor adaptor =
        adaptor(true, absentDiscovery, tempDir.resolve("audit.jsonl"));
    assertFalse(adaptor.listEntries(null, null, null).isEmpty());
    assertNotNull(adaptor.findEntryByKey("bindPort"));
    assertTrue(adaptor.listEntries(null, "Tomcat", null).isEmpty());

    // Only one optional file present: only its domain entries appear.
    Path onlySecurity = write("only-perc-security.properties", PERC_SECURITY_PROPERTIES);
    ReadOnlyConfigDomains.Discovery partial =
        ReadOnlyConfigDomains.discoverDts(
            ReadOnlyConfigDomains.DtsConfigFiles.of(
                null, onlySecurity, List.of(), null, null, null, null));
    assertFalse(partial.definitions().isEmpty());
    assertTrue(
        partial.definitions().stream()
            .allMatch(
                d -> ReadOnlyConfigDomains.SOURCE_PERC_SECURITY_PROPERTIES.equals(d.sourceFile())));
  }

  @Test
  void dtsConfigFilesUnderResolvesPortableLayoutAndPrefersProduction() throws Exception {
    Path dtsRoot = Path.of("Deployment").resolve("Server");
    ReadOnlyConfigDomains.DtsConfigFiles under = ReadOnlyConfigDomains.DtsConfigFiles.under(dtsRoot);
    assertEquals(
        dtsRoot.resolve("conf").resolve("perc").resolve("perc-catalina.properties"),
        under.percCatalinaProperties());
    assertEquals(
        dtsRoot.resolve("conf").resolve("perc").resolve("perc-security.properties"),
        under.percSecurityProperties());
    assertEquals(7, under.serviceLog4j2Files().size());
    assertEquals(
        dtsRoot.resolve("conf").resolve("perc").resolve("caching-log4j2.xml"),
        under.serviceLog4j2Files().get(0));
    assertEquals(
        dtsRoot.resolve("conf").resolve("catalina.properties"), under.catalinaProperties());
    assertEquals(dtsRoot.resolve("conf").resolve("context.xml"), under.contextXml());
    assertEquals(dtsRoot.resolve("conf").resolve("server.xml"), under.serverXml());
    assertEquals(
        dtsRoot.resolve("log4j2").resolve("conf").resolve("log4j2-tomcat.xml"),
        under.log4j2TomcatXml());

    Path rxRoot = Files.createDirectories(tempDir.resolve("rxroot"));
    Path prodConf =
        Files.createDirectories(rxRoot.resolve("Deployment").resolve("Server").resolve("conf"));
    Path prodPerc = Files.createDirectories(prodConf.resolve("perc"));
    Path stagingRoot =
        Files.createDirectories(rxRoot.resolve("Staging").resolve("Deployment").resolve("Server"));
    Path stagingConf = Files.createDirectories(stagingRoot.resolve("conf"));
    Path stagingPerc = Files.createDirectories(stagingConf.resolve("perc"));
    Path stagingLog4j2 =
        Files.createDirectories(stagingRoot.resolve("log4j2").resolve("conf"));

    Path prodServerXml = prodConf.resolve("server.xml");
    Files.writeString(prodServerXml, TOMCAT_SERVER_XML);
    Files.writeString(stagingConf.resolve("server.xml"), TOMCAT_SERVER_XML);
    Path prodSecurity = prodPerc.resolve("perc-security.properties");
    Files.writeString(prodSecurity, PERC_SECURITY_PROPERTIES);
    Files.writeString(stagingLog4j2.resolve("log4j2-tomcat.xml"), LOG4J2_TOMCAT);
    Path stagingPolls = stagingPerc.resolve("polls-log4j2.xml");
    Files.writeString(stagingPolls, serviceLog4j2("polls", "info", "info"));

    String previousRxDeployDir = System.getProperty("rxdeploydir");
    System.clearProperty("rxdeploydir");
    PathUtils.setThreadOnlyRxDir(rxRoot.toFile());
    try {
      ReadOnlyConfigDomains.DtsConfigFiles resolved = ReadOnlyConfigDomains.dtsConfigFiles();
      assertEquals(
          prodServerXml.normalize(),
          resolved.serverXml().normalize(),
          "production Deployment/Server wins over Staging/Deployment/Server");
      assertEquals(prodSecurity.normalize(), resolved.percSecurityProperties().normalize());
      assertNull(resolved.percCatalinaProperties());
      assertEquals(1, resolved.serviceLog4j2Files().size());
      assertEquals(stagingPolls.normalize(), resolved.serviceLog4j2Files().get(0).normalize());
      assertEquals(
          stagingLog4j2.resolve("log4j2-tomcat.xml").normalize(),
          resolved.log4j2TomcatXml().normalize());
    } finally {
      PathUtils.unsetThreadOnlyRxDir(rxRoot.toFile());
      if (previousRxDeployDir != null) {
        System.setProperty("rxdeploydir", previousRxDeployDir);
      }
    }
  }

  @Test
  void xxeAndMalformedDtsXmlAreRejected() throws Exception {
    String xxeServer =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE Server [ <!ENTITY xxe SYSTEM \"file:///etc/passwd\"> ]>\n"
            + "<Server port=\"&xxe;\" shutdown=\"SHRINK\"><Service name=\"&xxe;\" /></Server>\n";
    Path xxeServerPath = write("xxe-server.xml", xxeServer);
    ReadOnlyConfigDomains.Discovery xxeDiscovery =
        ReadOnlyConfigDomains.discoverDts(
            ReadOnlyConfigDomains.DtsConfigFiles.of(
                null, null, List.of(), null, null, xxeServerPath, null));
    assertTrue(xxeDiscovery.definitions().isEmpty());
    assertTrue(
        xxeDiscovery.definitions().stream().noneMatch(d -> d.key().contains("xxe")),
        "XXE entity must never be resolved into a catalog value");

    Path malformedContext = write("malformed-context.xml", "<Context><WatchedResource>");
    assertTrue(
        ReadOnlyConfigDomains.discoverDts(
                ReadOnlyConfigDomains.DtsConfigFiles.of(
                    null, null, List.of(), null, malformedContext, null, null))
            .definitions()
            .isEmpty());

    String xxeLog4j =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE Configuration [ <!ENTITY xxe SYSTEM \"file:///etc/passwd\"> ]>\n"
            + "<Configuration><Loggers><Root level=\"&xxe;\"/></Loggers></Configuration>\n";
    Path xxeLog4jPath = write("caching-log4j2.xml", xxeLog4j);
    assertTrue(
        ReadOnlyConfigDomains.discoverDts(
                ReadOnlyConfigDomains.DtsConfigFiles.of(
                    null, null, List.of(xxeLog4jPath), null, null, null, null))
            .definitions()
            .isEmpty());

    // A bad XML file does not suppress valid sibling property files.
    Path security = write("valid-perc-security.properties", PERC_SECURITY_PROPERTIES);
    ReadOnlyConfigDomains.Discovery mixed =
        ReadOnlyConfigDomains.discoverDts(
            ReadOnlyConfigDomains.DtsConfigFiles.of(
                null, security, List.of(xxeLog4jPath), null, malformedContext, xxeServerPath, null));
    assertTrue(mixed.definitions().stream().anyMatch(d -> d.key().equals("dts.security.xframeOptionsPolicy")));
    assertTrue(mixed.definitions().stream().noneMatch(d -> "server.xml".equals(d.sourceFile())));
    assertTrue(mixed.definitions().stream().noneMatch(d -> "context.xml".equals(d.sourceFile())));
    assertTrue(
        mixed.definitions().stream().noneMatch(d -> "caching-log4j2.xml".equals(d.sourceFile())));
  }

  @Test
  void nonAdminCallersNeverSeeDtsEntriesAndCannotWrite() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery = ReadOnlyConfigDomains.discoverDts(standardFiles());
    ConfigurationCatalogAdaptor designer =
        adaptor(false, discovery, tempDir.resolve("audit.jsonl"));

    for (String key :
        List.of(
            "dts.catalina.http.port",
            "dts.catalina.https.keystorePass",
            "dts.security.contentSecurityPolicy",
            "dts.log4j2.caching.logger.root.level",
            "dts.tomcat.catalina.package.access",
            "dts.tomcat.context.watchedResource.0",
            "dts.tomcat.server.port",
            "dts.tomcat.server.shutdown",
            "dts.log4j2.tomcat.logger.root.level")) {
      assertNull(designer.findEntryByKey(key), key);
      assertTrue(
          designer.listEntries(null, null, null).stream().noneMatch(e -> e.getKey().equals(key)),
          key);
    }
    for (String category : List.of("Tomcat", "Shutdown")) {
      assertTrue(designer.listEntries(null, category, null).isEmpty(), category);
    }
    for (ConfigurationCatalogEntry entry : designer.listEntries(null, null, null)) {
      assertFalse(
          entry.getSourceFile() != null && DTS_SOURCES.contains(entry.getSourceFile()),
          "non-Admin must not see " + entry.getKey());
    }
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> designer.updateValue("dts.tomcat.server.port", "8006"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void writesRollbacksAndImportsOnDtsKeysAreRejectedWithoutTouchingDiskOrAudit()
      throws Exception {
    ReadOnlyConfigDomains.DtsConfigFiles files = standardFiles();
    Path auditLog = tempDir.resolve("catalog-audit.jsonl");
    ReadOnlyConfigDomains.Discovery discovery = ReadOnlyConfigDomains.discoverDts(files);
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, auditLog);

    Map<Path, String> before = new LinkedHashMap<>();
    for (Path path : allPaths(files)) {
      before.put(path, Files.readString(path));
    }

    for (String key :
        List.of(
            "dts.catalina.http.port",
            "dts.catalina.https.keystorePass",
            "dts.catalina.shutdown.port",
            "dts.security.contentSecurityPolicy",
            "dts.log4j2.caching.logger.root.level",
            "dts.tomcat.catalina.package.access",
            "dts.tomcat.context.watchedResource.0",
            "dts.tomcat.server.shutdown",
            "dts.tomcat.server.service.connector.0.port",
            "dts.log4j2.tomcat.logger.root.level")) {
      WebApplicationException update =
          assertThrows(WebApplicationException.class, () -> adaptor.updateValue(key, "tampered"), key);
      assertEquals(405, update.getResponse().getStatus(), key);
      WebApplicationException rollback =
          assertThrows(WebApplicationException.class, () -> adaptor.rollback(key), key);
      assertEquals(405, rollback.getResponse().getStatus(), key);
      assertEquals(List.of(), adaptor.history(key), key);
    }

    ConfigurationCatalogEntry restated = new ConfigurationCatalogEntry();
    restated.setKey("dts.security.xframeOptionsPolicy");
    restated.setCurrentValue("SAMEORIGIN");
    ConfigurationCatalogEntry changed = new ConfigurationCatalogEntry();
    changed.setKey("dts.tomcat.server.port");
    changed.setCurrentValue("8006");
    ConfigurationCatalogEntry masked = new ConfigurationCatalogEntry();
    masked.setKey("dts.catalina.https.keystorePass");
    masked.setCurrentValue("********");

    ConfigurationCatalogImportRequest request = new ConfigurationCatalogImportRequest();
    request.setSchemaVersion("1");
    request.setDryRun(true);
    request.setEntries(List.of(restated, changed, masked));
    ConfigurationCatalogImportResult result = adaptor.importEntries(request);
    assertEquals(3, result.getRows().size());
    assertEquals("UNCHANGED", rowByKey(result, "dts.security.xframeOptionsPolicy").getStatus());
    assertEquals("INVALID", rowByKey(result, "dts.tomcat.server.port").getStatus());
    assertEquals("SKIPPED_SECRET", rowByKey(result, "dts.catalina.https.keystorePass").getStatus());
    for (ConfigurationCatalogImportRow row : result.getRows()) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(row, secret);
      }
    }

    request.setDryRun(false);
    IllegalArgumentException rejected =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(request));
    assertTrue(rejected.getMessage().contains("dts.tomcat.server.port"));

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
}
