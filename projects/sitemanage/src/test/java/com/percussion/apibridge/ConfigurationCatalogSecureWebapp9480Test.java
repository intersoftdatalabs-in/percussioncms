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
 * Read-only discovery of the DTS service-webapp and CMS {@code secure}-webapp properties (#9480):
 * DTS {@code perc-context.properties} (comments/feeds/forms/membership/metadata/polls), forms
 * {@code perc-form-processor.properties}, membership {@code perc-email.properties} + {@code
 * perc-membership-services.properties}, metadata {@code cacheManage.properties} + {@code
 * perc-metadata-services.properties}, polls {@code perc-polls-services.properties}, and CMS secure
 * {@code perc-email.properties} / {@code perc-encryption.properties} / {@code
 * perc-secured-sections.properties} surface as {@code readOnly=true}, Admin-only catalog entries
 * with deterministic, collision-free keys. {@code recaptcha.secret}, {@code email.password},
 * {@code cacheMgr.password} and {@code ldap.manager.password} — including {@code ENC(...)}
 * encrypted values — are strictly masked (never returned raw in list/detail/export output);
 * writes and rollbacks are rejected with 405; missing files degrade gracefully. All fixtures use
 * synthetic secrets only.
 */
@Tag("UnitTest")
class ConfigurationCatalogSecureWebapp9480Test {

  private static final String RAW_RECAPTCHA_SECRET = "recaptcha-synthetic-secret";
  private static final String RAW_DTS_EMAIL_PWD = "dts-smtp-synthetic-secret";
  private static final String RAW_SECURE_EMAIL_PWD = "secure-smtp-synthetic-secret";
  private static final String RAW_ENC_PWD = "ENC(syntheticEncryptedValue123)";
  private static final String RAW_CACHE_PWD = "cache-synthetic-secret";
  private static final String RAW_LDAP_PWD = "ldap-synthetic-secret";
  private static final String RAW_JDBC_URL_SECRET = "pollsDbSecret42";

  private static final String CONTEXT_PROPERTIES =
      """
      # shipped context: RDBMS beans (the commented NOSQL line is never parsed)
      contextLocation=/WEB-INF/beans.xml
      #contextLocation=/WEB-INF/beans_mongodb.xml
      """;

  private static final String FORM_PROCESSOR_PROPERTIES =
      """
      recaptcha.on=true
      recaptcha.url=https://www.google.com/recaptcha/api/siteverify
      recaptcha.secret="""
          + RAW_RECAPTCHA_SECRET
          + "\n";

  private static final String DTS_EMAIL_PROPERTIES =
      """
      email.hostName=smtp.example.test
      email.portNumber=587
      email.userName=svc-mailer
      email.password="""
          + RAW_DTS_EMAIL_PWD
          + "\n"
          + """
      email.TLS=true
      email.fromAddress=mailer@example.test
      email.fromName=Example Mailer
      email.sslPort=465
      email.bounceAddress=bounce@example.test
      """;

  private static final String SECURE_EMAIL_PROPERTIES =
      """
      email.hostName=smtp.secure.example.test
      email.portNumber=25
      email.userName=secure-mailer
      email.password="""
          + RAW_SECURE_EMAIL_PWD
          + "\n"
          + """
      email.TLS=false
      email.fromAddress=secure@example.test
      email.sslPort=465
      email.bounceAddress=bounce-secure@example.test
      """;

  private static final String MEMBERSHIP_SERVICES_PROPERTIES =
      """
      session.timeout.mins=30
      """;

  private static final String CACHE_MANAGE_PROPERTIES =
      """
      cacheMgr.cacheManagerHost=cache.example.test
      cacheMgr.username=cacheSvc
      cacheMgr.password="""
          + RAW_CACHE_PWD
          + "\n"
          + """
      cacheMgr.cacheRegion=metadata
      cacheMgr.interRequestWait=250
      cacheMgr.maxWait=5000
      """;

  private static final String METADATA_SERVICES_PROPERTIES =
      """
      query.limit=100
      blogpost.scheduler.interval=60000
      """;

  private static final String POLLS_SERVICES_PROPERTIES =
      """
      jdbcDriver=org.h2.Driver
      jdbcUrl=jdbc:h2:file:/data/percpolls
      """;

  private static final String POLLS_SERVICES_CREDENTIAL_URL_PROPERTIES =
      """
      jdbcDriver=com.mysql.cj.jdbc.Driver
      jdbcUrl=jdbc:mysql://db.example.test:3306/polls?password="""
          + RAW_JDBC_URL_SECRET
          + "&useSSL=true\n";

  private static final String ENCRYPTION_PROPERTIES =
      """
      encryption.type=WHIRLPOOL
      """;

  private static final String SECURED_SECTIONS_PROPERTIES =
      """
      ldap.manager.password="""
          + RAW_LDAP_PWD
          + "\n"
          + """
      ldap.manager.url=ldap://ldap.example.test:389
      ldap.manager.dn=cn=admin,dc=example,dc=test
      ldap.manager.user.search.filter=(uid={0})
      ldap.manager.group.role.attribute=memberOf
      ldap.manager.group.search.filter=(objectClass=group)
      ldap.manager.group.search.base=ou=groups,dc=example,dc=test
      perc.login.login.page=/secure/login.jsp
      perc.login.login.success.page=/secure/home.jsp
      membership.service.host=membership.example.test
      membership.service.protocol=https
      membership.service.port=8443
      perc.webserver.http.port=9280
      perc.webserver.https.port=9443
      perc.use.ldap=true
      ldap.domain.name=example.test
      ldap.url=ldap://ldap.example.test:389
      apiToken="""
          + RAW_ENC_PWD
          + "\n";

  @TempDir Path tempDir;

  private Path write(String relativePath, String content) throws Exception {
    Path path = tempDir.resolve(relativePath);
    if (path.getParent() != null) {
      Files.createDirectories(path.getParent());
    }
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.DtsWebappConfigFiles dtsWebappFiles() throws Exception {
    return ReadOnlyConfigDomains.DtsWebappConfigFiles.of(
        List.of(write("comments/WEB-INF/perc-context.properties", CONTEXT_PROPERTIES)),
        List.of(write("feeds/WEB-INF/perc-context.properties", CONTEXT_PROPERTIES)),
        List.of(write("forms/WEB-INF/perc-context.properties", CONTEXT_PROPERTIES)),
        List.of(write("forms/WEB-INF/perc-form-processor.properties", FORM_PROCESSOR_PROPERTIES)),
        List.of(write("membership/WEB-INF/perc-context.properties", CONTEXT_PROPERTIES)),
        List.of(write("membership/WEB-INF/perc-email.properties", DTS_EMAIL_PROPERTIES)),
        List.of(
            write(
                "membership/WEB-INF/perc-membership-services.properties",
                MEMBERSHIP_SERVICES_PROPERTIES)),
        List.of(write("metadata/WEB-INF/perc-context.properties", CONTEXT_PROPERTIES)),
        List.of(write("metadata/WEB-INF/cacheManage.properties", CACHE_MANAGE_PROPERTIES)),
        List.of(
            write("metadata/WEB-INF/perc-metadata-services.properties", METADATA_SERVICES_PROPERTIES)),
        List.of(write("polls/WEB-INF/perc-context.properties", CONTEXT_PROPERTIES)),
        List.of(write("polls/WEB-INF/perc-polls-services.properties", POLLS_SERVICES_PROPERTIES)));
  }

  private ReadOnlyConfigDomains.SecureWebappConfigFiles secureWebappFiles() throws Exception {
    return ReadOnlyConfigDomains.SecureWebappConfigFiles.of(
        write("secure/conf/perc/perc-email.properties", SECURE_EMAIL_PROPERTIES),
        write("secure/conf/perc/perc-encryption.properties", ENCRYPTION_PROPERTIES),
        write("secure/conf/perc/perc-secured-sections.properties", SECURED_SECTIONS_PROPERTIES));
  }

  private ReadOnlyConfigDomains.Discovery combinedDiscovery() throws Exception {
    ReadOnlyConfigDomains.Discovery dts = ReadOnlyConfigDomains.discoverDtsWebapp(dtsWebappFiles());
    ReadOnlyConfigDomains.Discovery secure =
        ReadOnlyConfigDomains.discoverSecureWebapp(secureWebappFiles());
    java.util.List<ConfigurationCatalog.Definition> definitions = new java.util.ArrayList<>();
    definitions.addAll(dts.definitions());
    definitions.addAll(secure.definitions());
    java.util.Map<String, String> rawValues = new java.util.LinkedHashMap<>(dts.rawValues());
    rawValues.putAll(secure.rawValues());
    return new ReadOnlyConfigDomains.Discovery(definitions, rawValues);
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
        Clock.fixed(Instant.parse("2026-12-29T00:00:00Z"), ZoneOffset.UTC),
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

  private static void assertMasked(ConfigurationCatalogEntry entry, String secret) {
    assertTrue(entry.getSecret(), entry.getKey());
    assertTrue(entry.getSecretConfigured(), entry.getKey());
    assertEquals("********", entry.getCurrentValue(), entry.getKey());
    assertNoFieldContains(entry, secret);
  }

  private static void assertAllReadOnlyAdminMasked(
      ConfigurationCatalogAdaptor adaptor, List<String> sources, List<String> secrets) {
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        for (String secret : secrets) {
          assertNoFieldContains(e, secret);
          assertFalse(e.getKey().contains(secret), e.getKey());
        }
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : secrets) {
        assertNoFieldContains(e, secret);
      }
    }
    for (String source : sources) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, null, source);
      assertFalse(filtered.isEmpty(), source);
      assertTrue(filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
    }
  }

  private static void assertDesignerAndWritesBlocked(
      ConfigurationCatalogAdaptor adaptor,
      ConfigurationCatalogAdaptor designer,
      List<String> sampleKeys) {
    for (String key : sampleKeys) {
      assertNull(designer.findEntryByKey(key), key);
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

  @Test
  void dtsWebappFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverDtsWebapp(dtsWebappFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    // --- perc-context.properties: one deterministic key per service, no collisions ---
    for (String service : List.of("comments", "feeds", "forms", "membership", "metadata", "polls")) {
      ConfigurationCatalogEntry context = entry(adaptor, "dts." + service + ".contextLocation");
      assertEquals("/WEB-INF/beans.xml", context.getCurrentValue(), service);
      assertEquals("Server", context.getCategory(), service);
      assertEquals("perc-context.properties", context.getSourceFile(), service);
      assertFalse(context.getSecret(), service);
    }
    assertEquals(
        6, adaptor.listEntries(null, null, "perc-context.properties").size(), "six services");

    // --- forms perc-form-processor.properties ---
    assertEquals(
        "true", entry(adaptor, "dts.forms.recaptcha.on").getCurrentValue());
    assertEquals(
        "https://www.google.com/recaptcha/api/siteverify",
        entry(adaptor, "dts.forms.recaptcha.url").getCurrentValue());
    ConfigurationCatalogEntry recaptchaSecret = entry(adaptor, "dts.forms.recaptcha.secret");
    assertMasked(recaptchaSecret, RAW_RECAPTCHA_SECRET);
    assertEquals("Security", recaptchaSecret.getCategory());
    assertEquals("perc-form-processor.properties", recaptchaSecret.getSourceFile());

    // --- membership perc-email.properties (SMTP) ---
    assertEquals(
        "smtp.example.test", entry(adaptor, "dts.membership.email.hostName").getCurrentValue());
    assertEquals(
        "587", entry(adaptor, "dts.membership.email.portNumber").getCurrentValue());
    assertMasked(entry(adaptor, "dts.membership.email.password"), RAW_DTS_EMAIL_PWD);
    assertEquals("true", entry(adaptor, "dts.membership.email.TLS").getCurrentValue());
    assertEquals("Security", entry(adaptor, "dts.membership.email.password").getCategory());
    assertEquals(
        "perc-email.properties", entry(adaptor, "dts.membership.email.password").getSourceFile());
    // SMTP user names are credential-bearing (peer posture for datasource usernames).
    assertTrue(entry(adaptor, "dts.membership.email.userName").getSecret());

    // --- membership perc-membership-services.properties ---
    ConfigurationCatalogEntry session = entry(adaptor, "dts.membership.session.timeout.mins");
    assertEquals("30", session.getCurrentValue());
    assertEquals("perc-membership-services.properties", session.getSourceFile());
    assertFalse(session.getSecret());

    // --- metadata cacheManage.properties ---
    assertEquals(
        "cache.example.test",
        entry(adaptor, "dts.metadata.cacheMgr.cacheManagerHost").getCurrentValue());
    ConfigurationCatalogEntry cachePwd = entry(adaptor, "dts.metadata.cacheMgr.password");
    assertMasked(cachePwd, RAW_CACHE_PWD);
    assertEquals("Cache", cachePwd.getCategory());
    assertEquals("cacheManage.properties", cachePwd.getSourceFile());

    // --- metadata perc-metadata-services.properties ---
    assertEquals("100", entry(adaptor, "dts.metadata.query.limit").getCurrentValue());
    assertEquals(
        "60000", entry(adaptor, "dts.metadata.blogpost.scheduler.interval").getCurrentValue());
    assertEquals(
        "perc-metadata-services.properties",
        entry(adaptor, "dts.metadata.query.limit").getSourceFile());

    // --- polls perc-polls-services.properties ---
    assertEquals("org.h2.Driver", entry(adaptor, "dts.polls.jdbcDriver").getCurrentValue());
    ConfigurationCatalogEntry jdbcUrl = entry(adaptor, "dts.polls.jdbcUrl");
    assertEquals("jdbc:h2:file:/data/percpolls", jdbcUrl.getCurrentValue());
    assertFalse(jdbcUrl.getSecret());
    assertEquals("Datasources", jdbcUrl.getCategory());
    assertEquals("perc-polls-services.properties", jdbcUrl.getSourceFile());

    assertAllReadOnlyAdminMasked(
        adaptor,
        List.of(
            "perc-context.properties",
            "perc-form-processor.properties",
            "perc-email.properties",
            "perc-membership-services.properties",
            "cacheManage.properties",
            "perc-metadata-services.properties",
            "perc-polls-services.properties"),
        List.of(RAW_RECAPTCHA_SECRET, RAW_DTS_EMAIL_PWD, RAW_CACHE_PWD));
    assertDesignerAndWritesBlocked(
        adaptor,
        designer,
        List.of(
            "dts.comments.contextLocation",
            "dts.forms.recaptcha.secret",
            "dts.membership.email.password",
            "dts.metadata.cacheMgr.password",
            "dts.polls.jdbcUrl"));
  }

  @Test
  void secureWebappFilesAreDiscoveredReadOnlyAdminAndMaskedWithoutDtsCollisions() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery = combinedDiscovery();
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    // --- CMS secure perc-email.properties: distinct keys from the DTS membership copy ---
    assertEquals(
        "smtp.secure.example.test", entry(adaptor, "secure.email.hostName").getCurrentValue());
    assertMasked(entry(adaptor, "secure.email.password"), RAW_SECURE_EMAIL_PWD);
    assertMasked(entry(adaptor, "dts.membership.email.password"), RAW_DTS_EMAIL_PWD);
    assertEquals("Security", entry(adaptor, "secure.email.password").getCategory());
    assertEquals("perc-email.properties", entry(adaptor, "secure.email.password").getSourceFile());

    // --- CMS secure perc-encryption.properties ---
    ConfigurationCatalogEntry encryption = entry(adaptor, "secure.encryption.type");
    assertEquals("WHIRLPOOL", encryption.getCurrentValue());
    assertEquals("perc-encryption.properties", encryption.getSourceFile());
    assertEquals("Security", encryption.getCategory());
    assertFalse(encryption.getSecret());

    // --- CMS secure perc-secured-sections.properties (LDAP/login/web-server) ---
    ConfigurationCatalogEntry ldapPwd = entry(adaptor, "secure.ldap.manager.password");
    assertMasked(ldapPwd, RAW_LDAP_PWD);
    assertEquals("Auth", ldapPwd.getCategory());
    assertEquals("perc-secured-sections.properties", ldapPwd.getSourceFile());
    assertEquals(
        "ldap://ldap.example.test:389", entry(adaptor, "secure.ldap.manager.url").getCurrentValue());
    assertFalse(entry(adaptor, "secure.ldap.manager.url").getSecret());
    assertEquals(
        "cn=admin,dc=example,dc=test",
        entry(adaptor, "secure.ldap.manager.dn").getCurrentValue());
    assertEquals("true", entry(adaptor, "secure.perc.use.ldap").getCurrentValue());
    assertEquals("Auth", entry(adaptor, "secure.perc.use.ldap").getCategory());
    assertEquals(
        "/secure/login.jsp", entry(adaptor, "secure.perc.login.login.page").getCurrentValue());
    assertEquals(
        "https", entry(adaptor, "secure.membership.service.protocol").getCurrentValue());
    assertEquals("Server", entry(adaptor, "secure.membership.service.protocol").getCategory());
    ConfigurationCatalogEntry httpPort = entry(adaptor, "secure.perc.webserver.http.port");
    assertEquals("9280", httpPort.getCurrentValue());
    assertEquals("HTTP/TLS", httpPort.getCategory());

    // An ENC(...) value is masked even under a benign-looking key name.
    ConfigurationCatalogEntry encToken = entry(adaptor, "secure.apiToken");
    assertMasked(encToken, RAW_ENC_PWD);
    assertNoFieldContains(encToken, "syntheticEncryptedValue123");

    assertAllReadOnlyAdminMasked(
        adaptor,
        List.of(
            "perc-email.properties",
            "perc-encryption.properties",
            "perc-secured-sections.properties"),
        List.of(RAW_SECURE_EMAIL_PWD, RAW_DTS_EMAIL_PWD, RAW_LDAP_PWD, RAW_ENC_PWD));
    assertDesignerAndWritesBlocked(
        adaptor,
        designer,
        List.of(
            "secure.email.password",
            "secure.encryption.type",
            "secure.ldap.manager.password",
            "secure.apiToken"));
  }

  @Test
  void credentialBearingPollsJdbcUrlIsMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverDtsWebapp(
            ReadOnlyConfigDomains.DtsWebappConfigFiles.of(
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                List.of(
                    write(
                        "polls/WEB-INF/perc-polls-services.properties",
                        POLLS_SERVICES_CREDENTIAL_URL_PROPERTIES))));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogEntry jdbcUrl = entry(adaptor, "dts.polls.jdbcUrl");
    assertMasked(jdbcUrl, RAW_JDBC_URL_SECRET);
    assertNoFieldContains(jdbcUrl, "db.example.test");
    assertEquals(
        "com.mysql.cj.jdbc.Driver", entry(adaptor, "dts.polls.jdbcDriver").getCurrentValue());
  }

  @Test
  void missingFilesContributeNoEntriesAndEmptyDiscoveryDegrades() throws Exception {
    assertTrue(
        ReadOnlyConfigDomains.discoverDtsWebapp(ReadOnlyConfigDomains.DtsWebappConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverSecureWebapp(
                ReadOnlyConfigDomains.SecureWebappConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverDtsWebapp(ReadOnlyConfigDomains.DtsWebappConfigFiles.none())
            .rawValues()
            .isEmpty());

    // Empty (comments-only) files contribute no entries; a valid sibling still discovers.
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSecureWebapp(
            ReadOnlyConfigDomains.SecureWebappConfigFiles.of(
                write("secure/conf/perc/perc-email.properties", "# no active keys yet\n"),
                write("secure/conf/perc/perc-encryption.properties", ENCRYPTION_PROPERTIES),
                null));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    assertEquals("WHIRLPOOL", entry(adaptor, "secure.encryption.type").getCurrentValue());
    assertTrue(adaptor.listEntries(null, null, "perc-email.properties").isEmpty());
  }

  @Test
  void partialConfPercOverrideMergesWithPackagedWebappDefaults() throws Exception {
    // Codex P2 (#9480): a conf/perc override restating only one key must not hide packaged
    // settings (beans.xml loads WEB-INF first, then the override per key).
    String packagedEmail =
        "email.hostName=packaged.example.test\nemail.password="
            + RAW_DTS_EMAIL_PWD
            + "\nemail.TLS=true\n";
    String partialOverride = "email.password=" + RAW_ENC_PWD + "\n";
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverDtsWebapp(
            ReadOnlyConfigDomains.DtsWebappConfigFiles.of(
                null,
                null,
                null,
                null,
                null,
                List.of(
                    write("membership/WEB-INF/perc-email.properties", packagedEmail),
                    write("conf/perc/perc-email.properties", partialOverride)),
                null,
                null,
                null,
                null,
                null,
                null));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    // Packaged-only keys survive the partial override.
    assertEquals(
        "packaged.example.test", entry(adaptor, "dts.membership.email.hostName").getCurrentValue());
    assertEquals("true", entry(adaptor, "dts.membership.email.TLS").getCurrentValue());
    // The override value wins for the restated (secret) key and stays masked.
    ConfigurationCatalogEntry pwd = entry(adaptor, "dts.membership.email.password");
    assertMasked(pwd, RAW_ENC_PWD);
    assertNoFieldContains(pwd, RAW_DTS_EMAIL_PWD);
  }

  @Test
  void deployedLayoutsResolveConfPercOverrideBeforeExplodedWebapp() throws Exception {
    // DTS Deployment/Server tree: conf/perc override wins over the exploded WEB-INF copy.
    Path serverRoot = tempDir.resolve("Deployment").resolve("Server");
    Path confPerc = serverRoot.resolve("conf").resolve("perc");
    Path explodedWebInf =
        serverRoot
            .resolve("webapps")
            .resolve("perc-membership-services")
            .resolve("WEB-INF");
    Files.createDirectories(confPerc);
    Files.createDirectories(explodedWebInf);
    Files.writeString(confPerc.resolve("perc-email.properties"), DTS_EMAIL_PROPERTIES);
    Files.writeString(explodedWebInf.resolve("perc-email.properties"), SECURE_EMAIL_PROPERTIES);
    Files.writeString(confPerc.resolve("perc-context.properties"), CONTEXT_PROPERTIES);

    ReadOnlyConfigDomains.DtsWebappConfigFiles resolved =
        ReadOnlyConfigDomains.DtsWebappConfigFiles.under(serverRoot);
    // Sources are ordered low-to-high precedence: exploded WEB-INF first, conf/perc last.
    assertEquals(
        List.of(
            explodedWebInf.resolve("perc-email.properties"),
            confPerc.resolve("perc-email.properties")),
        resolved.membershipEmail());
    assertEquals(
        confPerc.resolve("perc-context.properties"), resolved.commentsContext().get(1));
    assertEquals(
        explodedWebInf.resolve("perc-membership-services.properties"),
        resolved.membershipServices().get(0));

    // CMS install-root tree: sys_resources/secure layout resolves first.
    Path installRoot = tempDir.resolve("install");
    Path secureConfPerc =
        installRoot
            .resolve("sys_resources")
            .resolve("webapps")
            .resolve("secure")
            .resolve("conf")
            .resolve("perc");
    Files.createDirectories(secureConfPerc);
    Files.writeString(secureConfPerc.resolve("perc-email.properties"), SECURE_EMAIL_PROPERTIES);
    Files.writeString(
        secureConfPerc.resolve("perc-encryption.properties"), ENCRYPTION_PROPERTIES);
    Files.writeString(
        secureConfPerc.resolve("perc-secured-sections.properties"), SECURED_SECTIONS_PROPERTIES);

    ReadOnlyConfigDomains.SecureWebappConfigFiles secureResolved =
        ReadOnlyConfigDomains.SecureWebappConfigFiles.under(installRoot);
    assertEquals(secureConfPerc.resolve("perc-email.properties"), secureResolved.emailProperties());
    assertEquals(
        secureConfPerc.resolve("perc-encryption.properties"), secureResolved.encryptionProperties());

    // Behavioral: the resolved DTS email file produces the membership SMTP entries (masked).
    ConfigurationCatalogAdaptor adaptor =
        adaptor(
            true,
            ReadOnlyConfigDomains.discoverDtsWebapp(
                ReadOnlyConfigDomains.DtsWebappConfigFiles.of(
                    null, null, null, null, null, resolved.membershipEmail(), null, null, null,
                    null, null, null)));
    // Codex P2 (#9480): the conf/perc copy (DTS_EMAIL_PROPERTIES) merged over the exploded
    // copy (SECURE_EMAIL_PROPERTIES) — override wins per key, packaged-only keys survive.
    assertEquals(
        "smtp.example.test", entry(adaptor, "dts.membership.email.hostName").getCurrentValue());
    assertMasked(entry(adaptor, "dts.membership.email.password"), RAW_DTS_EMAIL_PWD);
  }
}
