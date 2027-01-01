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
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only masked config domains (#9122): discovered {@code log4j2.xml} logger/appender entries
 * and {@code perc-datasources} definitions surface as {@code readOnly=true} catalog entries with
 * credentials strictly masked, XML parsing is XXE-safe (entity-bearing/malformed files contribute
 * no entries), and writes/rollbacks/import-changes against read-only keys are rejected without
 * touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogReadOnlyDomainsTest {

  private static final String RAW_PASSWORD = "s3cr3t-datasource-password";
  private static final String RAW_USERNAME = "perc-db-owner";

  private static final String LOG4J2 =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Configuration status="warn">
        <Appenders>
          <RollingFile name="FILE" fileName="${logdir}/server.log"
              filePattern="${logdir}/server-%d{yyyy-MM-dd}-%i.log">
            <PatternLayout pattern="%d %-5p [%c] %m%n"/>
          </RollingFile>
          <Console name="CONSOLE" target="SYSTEM_OUT"/>
        </Appenders>
        <Loggers>
          <AsyncRoot level="info" includeLocation="true" additivity="false">
            <AppenderRef ref="FILE"/>
          </AsyncRoot>
          <AsyncLogger name="com.percussion" level="info" additivity="false">
            <AppenderRef ref="FILE"/>
          </AsyncLogger>
          <Logger name="org.hibernate" level="error"/>
          <Logger name="com.example.inherited"/>
        </Loggers>
      </Configuration>
      """;

  private static final String DATASOURCE_PROPERTIES =
      """
      jdbcDriver=com.mysql.cj.jdbc.Driver
      jdbcUrl=jdbc:mysql://db.internal.example:3306/percmts?user="""
          + RAW_USERNAME
          + "&password="
          + RAW_PASSWORD
          + "&useSSL=true\n"
          + "db.username="
          + RAW_USERNAME
          + "\n"
          + "db.password="
          + RAW_PASSWORD
          + "\n"
          + "maximumPoolSize=25\n"
          + "datasource=percDataSource\n";

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  /** Admin adaptor whose read-only discovery seam reads the given temp files. */
  private ConfigurationCatalogAdaptor adaptor(Path log4j2, Path dsProps, Path dsXml) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> true,
        k -> null,
        Map::of,
        null,
        null,
        null,
        null,
        null,
        null,
        () -> ReadOnlyConfigDomains.discover(log4j2, dsProps, dsXml));
  }

  private static ConfigurationCatalogEntry byKey(
      List<ConfigurationCatalogEntry> entries, String key) {
    return entries.stream()
        .filter(e -> e.getKey().equals(key))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing entry " + key));
  }

  private static void assertNoFieldContains(ConfigurationCatalogEntry entry, String secret) {
    for (var field : ConfigurationCatalogEntry.class.getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object v = field.get(entry);
        if (v instanceof String s) {
          assertFalse(
              s.contains(secret), "raw secret leaked via field " + field.getName() + ": " + s);
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  @Test
  void log4j2LoggerLevelsAreWritableEnumAndAppenderPathsStayReadOnly() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(write("log4j2.xml", LOG4J2), null, null);

    // Promoted logger levels (#9836): writable typed enum entries, restart-required, with the
    // shipped mixed-case spellings canonicalized to the upper-case enum vocabulary.
    ConfigurationCatalogEntry root = adaptor.findEntryByKey("log4j2.logger.root.level");
    assertNotNull(root);
    assertEquals("INFO", root.getCurrentValue());
    assertFalse(root.getReadOnly());
    assertTrue(root.getRestartRequired());
    assertNotNull(root.getAllowedValues());
    assertTrue(
        root.getAllowedValues().containsAll(
            List.of("OFF", "FATAL", "ERROR", "WARN", "INFO", "DEBUG", "TRACE", "ALL")),
        "logger level entries must expose the full level enum: " + root.getAllowedValues());
    assertEquals("Logging", root.getCategory());
    assertEquals("log4j2.xml", root.getSourceFile());
    assertFalse(root.getSecret());

    ConfigurationCatalogEntry percussion =
        adaptor.findEntryByKey("log4j2.logger.com.percussion.level");
    assertEquals("INFO", percussion.getCurrentValue());
    assertFalse(percussion.getReadOnly());

    assertEquals(
        "ERROR", adaptor.findEntryByKey("log4j2.logger.org.hibernate.level").getCurrentValue());
    // A CMS logger without an explicit level inherits, but its writable definition is retained
    // with a null current value — so it (and any reset logger) stays settable/rollback-able
    // instead of vanishing from discovery. Read-only DTS/Tomcat loggers keep the old skip.
    ConfigurationCatalogEntry inherited =
        adaptor.findEntryByKey("log4j2.logger.com.example.inherited.level");
    assertNotNull(inherited);
    assertFalse(inherited.getReadOnly());
    assertNull(inherited.getCurrentValue());

    ConfigurationCatalogEntry fileName =
        adaptor.findEntryByKey("log4j2.appender.FILE.fileName");
    assertNotNull(fileName);
    assertEquals("${logdir}/server.log", fileName.getCurrentValue());
    assertTrue(fileName.getReadOnly());
    assertEquals(
        "${logdir}/server-%d{yyyy-MM-dd}-%i.log",
        adaptor.findEntryByKey("log4j2.appender.FILE.filePattern").getCurrentValue());
    // Console appender has no file path: no entry.
    assertNull(adaptor.findEntryByKey("log4j2.appender.CONSOLE.fileName"));

    // Category and sourceFile filters reach the discovered domain.
    List<ConfigurationCatalogEntry> logging = adaptor.listEntries(null, "Logging", null);
    assertTrue(logging.stream().allMatch(e -> "Logging".equals(e.getCategory())));
    // Logger levels are writable (#9836); appender paths in the same file stay read-only.
    assertTrue(logging.stream().filter(e -> e.getKey().startsWith("log4j2.logger."))
        .allMatch(e -> Boolean.FALSE.equals(e.getReadOnly())));
    assertTrue(logging.stream().filter(e -> e.getKey().startsWith("log4j2.appender."))
        .allMatch(e -> Boolean.TRUE.equals(e.getReadOnly())));
    List<ConfigurationCatalogEntry> ds = adaptor.listEntries(null, null, "log4j2.XML");
    assertFalse(ds.isEmpty());
    assertTrue(ds.stream().allMatch(e -> "log4j2.xml".equals(e.getSourceFile())));
  }

  @Test
  void datasourceMetadataIsDiscoveredWithCredentialsMaskedAndUrlSummarized() throws Exception {
    Path props = write("perc-datasources.properties", DATASOURCE_PROPERTIES);
    ConfigurationCatalogAdaptor adaptor = adaptor(null, props, null);

    ConfigurationCatalogEntry driver = adaptor.findEntryByKey("datasources.jdbcDriver");
    assertEquals("com.mysql.cj.jdbc.Driver", driver.getCurrentValue());
    assertEquals("Datasources", driver.getCategory());
    assertEquals("perc-datasources.properties", driver.getSourceFile());
    assertTrue(driver.getReadOnly());
    assertEquals("ADMIN", driver.getVisibility());

    ConfigurationCatalogEntry url = adaptor.findEntryByKey("datasources.jdbcUrl");
    assertEquals("jdbc:mysql://db.internal.example:3306/percmts", url.getCurrentValue());
    assertNoFieldContains(url, RAW_PASSWORD);
    assertNoFieldContains(url, RAW_USERNAME);

    ConfigurationCatalogEntry username = adaptor.findEntryByKey("datasources.username");
    assertTrue(username.getSecret());
    assertEquals("********", username.getCurrentValue());
    assertTrue(username.getSecretConfigured());
    assertNoFieldContains(username, RAW_USERNAME);

    ConfigurationCatalogEntry password = adaptor.findEntryByKey("datasources.password");
    assertTrue(password.getSecret());
    assertEquals("********", password.getCurrentValue());
    assertTrue(password.getSecretConfigured());
    assertNoFieldContains(password, RAW_PASSWORD);

    assertEquals(
        "25", adaptor.findEntryByKey("datasources.maximumPoolSize").getCurrentValue());
    assertEquals(
        "percDataSource", adaptor.findEntryByKey("datasources.datasource").getCurrentValue());

    // The raw credentials must appear in NO entry field of the list or the export.
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, "Datasources", null)) {
      assertNoFieldContains(e, RAW_PASSWORD);
      assertNoFieldContains(e, RAW_USERNAME);
      assertFalse(e.getCurrentValue() != null && e.getCurrentValue().contains("password="));
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, "Datasources", null).getEntries()) {
      assertNoFieldContains(e, RAW_PASSWORD);
      assertNoFieldContains(e, RAW_USERNAME);
    }
  }

  @Test
  void jdbcUrlSummaryStripsUserinfoCredentialsAndConnectionProperties() {
    // Authority userinfo + credential query params (MySQL/MariaDB/PostgreSQL shape).
    assertEquals(
        "jdbc:postgresql://pg.internal.example:5432/percpublish",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:postgresql://svc_user:"
                + RAW_PASSWORD
                + "@pg.internal.example:5432/percpublish?user=svc_user&password="
                + RAW_PASSWORD
                + "&ssl=true"));
    // SQL Server semicolon properties: only host + databaseName survive.
    assertEquals(
        "jdbc:sqlserver://mssql.internal.example:1433/deliverydb",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:sqlserver://mssql.internal.example:1433;databaseName=deliverydb;user=sa;password="
                + RAW_PASSWORD
                + ";encrypt=true"));
    // Oracle thin @host:port:sid.
    assertEquals(
        "jdbc:oracle:thin:@ora.internal.example:1521:ORCL",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:oracle:thin:@ora.internal.example:1521:ORCL"));
    // Embedded H2: connection parameters are dropped, the location survives.
    assertEquals(
        "jdbc:h2:mem:perccomments",
        ReadOnlyConfigDomains.summarizeJdbcUrl("jdbc:h2:mem:perccomments;DB_CLOSE_DELAY=-1"));
    assertEquals(
        "jdbc:h2:file:/opt/perc/h2data/percmts",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:h2:file:/opt/perc/h2data/percmts;DB_CLOSE_ON_EXIT=FALSE;AUTO_SERVER=TRUE"));
  }

  @Test
  void jdbcUrlSummaryMasksSemicolonBearingQueryCredentials() {
    // Sibling-sanitizer audit for the sanitizeUrlPattern ';' leak (Erlang BLOCK, #9267):
    // a literal ';' inside a query-style JDBC credential value must not leak its suffix into
    // the summary, and SQL Server databaseName extraction must survive credential-first order.
    assertEquals(
        "jdbc:postgresql://pg.internal.example:5432/percpublish",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:postgresql://pg.internal.example:5432/percpublish?user=svc&password=alpha;bravo&ssl=true"));
    assertEquals(
        "jdbc:sqlserver://mssql.internal.example:1433/deliverydb",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:sqlserver://mssql.internal.example:1433;password=alpha;bravo;databaseName=deliverydb;user=sa"));
    assertEquals(
        "jdbc:h2:mem:perccomments",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:h2:mem:perccomments;USER=sa;PASSWORD=alpha;bravo"));
  }

  @Test
  void jdbcSiblingSanitizersMaskKeySigAndAmzSignatureParams() {
    // Sibling audit for the sanitizeUrlPattern key/sig/X-Amz-Signature miss (Codex P2, #9267
    // round 2): the JDBC credential-parameter pattern must classify the same bare names, with
    // a non-letter boundary so monkey/keyboard/signal/keyStorePath stay unmasked.
    assertEquals(
        "key=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("key=private-api-key"));
    assertEquals(
        "sig=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("sig=sas-signature-value"));
    assertEquals(
        "X-Amz-Signature=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("X-Amz-Signature=amz-signed-value"));
    assertEquals(
        "KEY=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("KEY=private-api-key"));
    assertEquals(
        "key=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("key=alpha;bravo"));
    // Negative substring cases pass through the JDBC sibling verbatim.
    assertEquals(
        "monkey=keep-me", ReadOnlyConfigDomains.sanitizeConnectionValue("monkey=keep-me"));
    assertEquals(
        "keyboard=keep-me", ReadOnlyConfigDomains.sanitizeConnectionValue("keyboard=keep-me"));
    assertEquals(
        "signal=keep-me", ReadOnlyConfigDomains.sanitizeConnectionValue("signal=keep-me"));
    assertEquals(
        "keyStorePath=/opt/perc/keystore.p12",
        ReadOnlyConfigDomains.sanitizeConnectionValue("keyStorePath=/opt/perc/keystore.p12"));
    // JDBC summaries stay credential-free with credential-first key/sig ordering, and the
    // SQL Server database extracted before redaction survives a key-bearing value.
    assertEquals(
        "jdbc:postgresql://pg.internal.example:5432/percpublish",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:postgresql://pg.internal.example:5432/percpublish?key=alpha;bravo&ssl=true&sig=charlie"));
    assertEquals(
        "jdbc:sqlserver://mssql.internal.example:1433/deliverydb",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:sqlserver://mssql.internal.example:1433;key=alpha;bravo;databaseName=deliverydb;user=sa"));
  }

  /**
   * Erlang r3 (#9270) sweep for the JDBC sibling sanitizers: {@code loginPw}/{@code loginId}/
   * {@code pw}/{@code userId} parameter names (and {@code passphrase}/{@code credential}/
   * {@code authorization}/{@code privateKey}/{@code auth}) must redact in {@code
   * sanitizeConnectionValue} like {@code password} — {@code userId=} previously escaped because
   * the bare {@code user} alternative requires the separator immediately after {@code user} —
   * and must never survive into a JDBC URL summary.
   */
  @Test
  void jdbcSiblingSanitizersMaskLoginPwAndCompoundCredentialParams() {
    assertEquals(
        "loginPw=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("loginPw=jdbc-loginpw-secret"));
    assertEquals(
        "loginId=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("loginId=jdbc-loginid-secret"));
    assertEquals(
        "pw=********", ReadOnlyConfigDomains.sanitizeConnectionValue("pw=jdbc-pw-secret"));
    assertEquals(
        "userId=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("userId=jdbc-userid-secret"));
    assertEquals(
        "passphrase=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("passphrase=jdbc-passphrase-secret"));
    assertEquals(
        "credential=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("credential=jdbc-credential-secret"));
    assertEquals(
        "authorization=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue(
            "authorization=jdbc-authorization-secret"));
    assertEquals(
        "privateKey=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("privateKey=jdbc-privatekey-secret"));
    assertEquals(
        "auth=********", ReadOnlyConfigDomains.sanitizeConnectionValue("auth=jdbc-auth-secret"));
    assertEquals(
        "loginPw=********",
        ReadOnlyConfigDomains.sanitizeConnectionValue("loginPw=alpha;bravo"));
    // Negatives: look-alike names pass through the sibling verbatim.
    assertEquals(
        "authType=keep-me", ReadOnlyConfigDomains.sanitizeConnectionValue("authType=keep-me"));
    assertEquals(
        "author=keep-me", ReadOnlyConfigDomains.sanitizeConnectionValue("author=keep-me"));
    assertEquals(
        "login=keep-me", ReadOnlyConfigDomains.sanitizeConnectionValue("login=keep-me"));
    // Summaries stay credential-free with login-credential-first ordering.
    assertEquals(
        "jdbc:postgresql://pg.internal.example:5432/percpublish",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:postgresql://pg.internal.example:5432/percpublish?loginPw=alpha;bravo&userId=svc&ssl=true"));
    assertEquals(
        "jdbc:mysql://db.internal.example:3306/percmts",
        ReadOnlyConfigDomains.summarizeJdbcUrl(
            "jdbc:mysql://db.internal.example:3306/percmts?pw=alpha&loginId=svc&auth=bravo"));
  }

  @Test
  void datasourcesXmlBeanValuesResolveAgainstProperties() throws Exception {
    // Shipped DTS shape: bean values are ${…} placeholders into perc-datasources.properties.
    String xml =
        """
        <beans xmlns="http://www.springframework.org/schema/beans">
          <bean id="hikariConfig" class="com.zaxxer.hikari.HikariConfig">
            <property name="jdbcUrl" value="${jdbcUrl}"/>
            <property name="username" value="${db.username}"/>
            <property name="password" value="${db.password}"/>
            <property name="maximumPoolSize" value="${maximumPoolSize}"/>
          </bean>
        </beans>
        """;
    ConfigurationCatalogAdaptor adaptor =
        adaptor(null, write("perc-datasources.properties", DATASOURCE_PROPERTIES), write("perc-datasources.xml", xml));

    ConfigurationCatalogEntry url = adaptor.findEntryByKey("datasources.jdbcUrl");
    assertEquals("perc-datasources.properties", url.getSourceFile(), "properties file wins");
    assertEquals("jdbc:mysql://db.internal.example:3306/percmts", url.getCurrentValue());
    ConfigurationCatalogEntry password = adaptor.findEntryByKey("datasources.password");
    assertEquals("********", password.getCurrentValue());
    assertNoFieldContains(password, RAW_PASSWORD);
  }

  @Test
  void entityBearingAndMalformedXmlContributeNoEntries() throws Exception {
    String xxe =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE Configuration [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
        <Configuration><Loggers>
          <AsyncLogger name="com.percussion" level="&xxe;"/>
        </Loggers></Configuration>
        """;
    Path xxePath = write("log4j2-xxe.xml", xxe);
    Path malformedPath = write("log4j2-broken.xml", "<Configuration><Loggers><AsyncLogger");

    ReadOnlyConfigDomains.Discovery xxeDiscovery =
        ReadOnlyConfigDomains.discover(xxePath, null, null);
    assertTrue(
        xxeDiscovery.definitions().isEmpty(),
        "entity-bearing log4j2.xml must be rejected, not expanded: " + xxeDiscovery.definitions());
    assertTrue(xxeIsEmpty(ReadOnlyConfigDomains.discover(malformedPath, null, null)));

    // The catalog read still succeeds and simply has no log4j2 entries.
    ConfigurationCatalogAdaptor adaptor = adaptor(xxePath, null, null);
    assertTrue(adaptor.listEntries(null, null, "log4j2.xml").isEmpty());
    assertNotNull(adaptor.findEntryByKey("bindPort"));
  }

  private static boolean xxeIsEmpty(ReadOnlyConfigDomains.Discovery discovery) {
    return discovery.definitions().isEmpty() && discovery.rawValues().isEmpty();
  }

  @Test
  void writesAndRollbackOnReadOnlyEntriesAre405AndTouchNothing() throws Exception {
    Path log4j2 = write("log4j2.xml", LOG4J2);
    Path props = write("perc-datasources.properties", DATASOURCE_PROPERTIES);
    ConfigurationCatalogAdaptor adaptor = adaptor(log4j2, props, null);
    String log4j2Before = Files.readString(log4j2);
    String propsBefore = Files.readString(props);

    // CMS logger levels are writable since #9836 (covered by ConfigurationCatalogLog4j2WritableTest);
    // appender paths in the same file stay read-only and reject every write shape with 405.
    WebApplicationException updateEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateValue("log4j2.appender.FILE.fileName", "other-server.log"));
    assertEquals(405, updateEx.getResponse().getStatus());

    WebApplicationException dsEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateValue("datasources.password", "rotated-secret-value"));
    assertEquals(405, dsEx.getResponse().getStatus());

    WebApplicationException rollbackEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.rollback("log4j2.appender.FILE.fileName"));
    assertEquals(405, rollbackEx.getResponse().getStatus());

    // #9481: reset-to-default is rejected with 405 for read-only keys too, before any file I/O.
    WebApplicationException resetEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.resetToDefault("log4j2.appender.FILE.fileName"));
    assertEquals(405, resetEx.getResponse().getStatus());

    assertEquals(log4j2Before, Files.readString(log4j2), "log4j2.xml must be untouched");
    assertEquals(propsBefore, Files.readString(props), "perc-datasources.properties untouched");
  }

  @Test
  void importRestatedLoggerLevelUnchangedChangedIsChangedAndReadOnlyAppenderInvalid()
      throws Exception {
    Path log4j2 = write("log4j2.xml", LOG4J2);
    Path props = write("perc-datasources.properties", DATASOURCE_PROPERTIES);
    ConfigurationCatalogAdaptor adaptor = adaptor(log4j2, props, null);

    ConfigurationCatalogEntry restated = new ConfigurationCatalogEntry();
    restated.setKey("log4j2.logger.com.percussion.level");
    restated.setCurrentValue("info");
    ConfigurationCatalogEntry changed = new ConfigurationCatalogEntry();
    changed.setKey("log4j2.logger.org.hibernate.level");
    changed.setCurrentValue("DEBUG");
    ConfigurationCatalogEntry appenderChange = new ConfigurationCatalogEntry();
    appenderChange.setKey("log4j2.appender.FILE.fileName");
    appenderChange.setCurrentValue("${logdir}/other.log");
    ConfigurationCatalogEntry maskedSecret = new ConfigurationCatalogEntry();
    maskedSecret.setKey("datasources.password");
    maskedSecret.setCurrentValue("********");

    ConfigurationCatalogImportRequest request = new ConfigurationCatalogImportRequest();
    request.setSchemaVersion("1");
    request.setDryRun(true);
    request.setEntries(List.of(restated, changed, appenderChange, maskedSecret));

    ConfigurationCatalogImportResult result = adaptor.importEntries(request);
    assertEquals(4, result.getRows().size());
    // Restated in lower case: normalized to the canonical INFO, so still UNCHANGED (#9836).
    assertEquals(
        "UNCHANGED",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("log4j2.logger.com.percussion.level"))
            .findFirst()
            .orElseThrow()
            .getStatus());
    // A promoted logger level is a real writable change now (#9836), not an INVALID row.
    assertEquals(
        "CHANGED",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("log4j2.logger.org.hibernate.level"))
            .findFirst()
            .orElseThrow()
            .getStatus());
    // Appender paths stay read-only: a differing proposed value is INVALID.
    assertEquals(
        "INVALID",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("log4j2.appender.FILE.fileName"))
            .findFirst()
            .orElseThrow()
            .getStatus());
    assertEquals(
        "SKIPPED_SECRET",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("datasources.password"))
            .findFirst()
            .orElseThrow()
            .getStatus());

    // A dryRun=false apply carrying the INVALID read-only change is rejected wholesale.
    request.setDryRun(false);
    IllegalArgumentException applyEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(request));
    assertTrue(applyEx.getMessage().contains("log4j2.appender.FILE.fileName"));
    assertEquals(LOG4J2, Files.readString(log4j2), "blocked import must not touch log4j2.xml");
  }

  @Test
  void staticEntriesAreNotReadOnlyAndMissingFilesYieldEmptyDiscovery() {
    ConfigurationCatalogAdaptor adaptor = adaptor(null, null, null);
    ConfigurationCatalogEntry bindPort = adaptor.findEntryByKey("bindPort");
    assertEquals(Boolean.FALSE, bindPort.getReadOnly());
    assertTrue(adaptor.listEntries(null, null, "log4j2.xml").isEmpty());
    assertTrue(adaptor.listEntries(null, "Datasources", null).isEmpty());
    assertEquals(ReadOnlyConfigDomains.Discovery.empty().definitions(),
        ReadOnlyConfigDomains.discover(null, null, null).definitions());
    // Unknown keys still resolve to null (404 at the resource), read-only or not.
    assertNull(adaptor.findEntryByKey("log4j2.logger.no.such.logger.level"));
    assertEquals(Boolean.FALSE, byKey(adaptor.listEntries(null, null, null), "requestRoot").getReadOnly());
  }
}
