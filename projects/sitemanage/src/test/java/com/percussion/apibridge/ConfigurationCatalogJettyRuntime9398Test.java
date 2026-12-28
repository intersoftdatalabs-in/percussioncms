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
 * Read-only discovery of the CMS Jetty runtime files (#9398): Artemis {@code broker.xml} and
 * {@code perc-mq.xml}, {@code jetty-rewrite.xml}, the JAAS {@code login.conf}, and {@code
 * start.d/perc-logging.ini} surface as {@code readOnly=true}, Admin-only catalog entries; XML is
 * parsed XXE-safely, credential-named values (broker/MQ password sets, JAAS {@code password=}
 * options, password-named ini properties) are masked, missing files degrade gracefully, and
 * writes/rollbacks are rejected without touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogJettyRuntime9398Test {

  private static final String RAW_BROKER_PWD = "broker-setting-secret";
  private static final String RAW_BRIDGE_PWD = "bridge-password-secret";
  private static final String RAW_CONNECTOR_PWD = "broker-connector-secret";
  private static final String RAW_NESTED_PWD = "nested-call-secret";
  private static final String RAW_ARG_PWD = "arg-password-secret";
  private static final String RAW_APIKEY_PWD = "apikey-secret-value";
  private static final String RAW_SPACED_PWD = "spaced-secret-value";
  private static final String RAW_MQ_PWD = "mq-set-secret";
  private static final String RAW_JAAS_PWD = "jaas-option-secret with space";
  private static final String RAW_JAAS_COMMENT_PWD = "prefix*/alpha bravo";
  private static final String RAW_INI_PWD = "ini-property-secret";

  private static final String BROKER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <configuration xmlns="urn:activemq"
                     xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
                     xsi:schemaLocation="urn:activemq /schema/artemis-server.xsd">
        <core xmlns="urn:activemq:core">
          <name>localhost</name>
          <persistence-enabled>false</persistence-enabled>
          <security-enabled>false</security-enabled>
          <bindings-directory>data/artemis-data/bindings</bindings-directory>
          <journal-directory>data/artemis-data/journal</journal-directory>
          <paging-directory>data/artemis-data/paging</paging-directory>
          <large-messages-directory>data/artemis-data/largemessages</large-messages-directory>
          <acceptors>
            <acceptor name="in-vm">vm://0</acceptor>
          </acceptors>
          <address-settings>
            <address-setting match="#">
              <dead-letter-address>DLQ</dead-letter-address>
              <expiry-address>ExpiryQueue</expiry-address>
              <redelivery-delay>0</redelivery-delay>
              <auto-create-addresses>true</auto-create-addresses>
              <auto-create-queues>true</auto-create-queues>
              <auto-delete-addresses>false</auto-delete-addresses>
              <auto-delete-queues>false</auto-delete-queues>
              <password>"""
          + RAW_BROKER_PWD
          + """
              </password>
            </address-setting>
          </address-settings>
          <addresses>
            <address name="PERCUSSION.NOTIFICATIONS">
              <anycast>
                <queue name="PERCUSSION.NOTIFICATIONS"/>
              </anycast>
            </address>
            <address name="PERCUSSION.PUBLISHING">
              <anycast>
                <queue name="PERCUSSION.PUBLISHING"/>
              </anycast>
            </address>
            <address name="PERCUSSION.EMAIL">
              <anycast>
                <queue name="PERCUSSION.EMAIL"/>
              </anycast>
            </address>
          </addresses>
          <bridges>
            <bridge name="b">
              <password>"""
          + RAW_BRIDGE_PWD
          + """
              </password>
            </bridge>
          </bridges>
          <connectors>
            <connector name="password">
              <value>"""
          + RAW_CONNECTOR_PWD
          + """
              </value>
            </connector>
          </connectors>
        </core>
      </configuration>
      """;

  private static final String PERC_MQ_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <New id="embeddedArtemisBroker"
          class="org.apache.activemq.artemis.core.server.embedded.EmbeddedActiveMQ">
          <Set name="configResourcePath">broker.xml</Set>
          <Call name="start" />
        </New>
        <New id="ConnectionFactory"
          class="org.eclipse.jetty.plus.jndi.Resource">
          <Arg></Arg>
          <Arg>java:/ConnectionFactory</Arg>
          <Arg>
            <New class="org.apache.activemq.artemis.jms.client.ActiveMQConnectionFactory">
              <Arg>vm://0</Arg>
            </New>
          </Arg>
        </New>
        <New id="NotificationQueue" class="org.eclipse.jetty.plus.jndi.Resource">
          <Arg></Arg>
          <Arg>queue/notificationQueue</Arg>
          <Arg>
            <New class="org.apache.activemq.artemis.jms.client.ActiveMQQueue">
              <Arg>PERCUSSION.NOTIFICATIONS</Arg>
            </New>
          </Arg>
        </New>
        <New id="PublishQueue" class="org.eclipse.jetty.plus.jndi.Resource">
          <Arg></Arg>
          <Arg>queue/publishQueue</Arg>
          <Arg>
            <New class="org.apache.activemq.artemis.jms.client.ActiveMQQueue">
              <Arg>PERCUSSION.PUBLISHING</Arg>
            </New>
          </Arg>
        </New>
        <New id="EmailQueue" class="org.eclipse.jetty.plus.jndi.Resource">
          <Arg></Arg>
          <Arg>queue/emailQueue</Arg>
          <Arg>
            <New class="org.apache.activemq.artemis.jms.client.ActiveMQQueue">
              <Arg>PERCUSSION.EMAIL</Arg>
            </New>
          </Arg>
        </New>
        <New id="SecretProbe" class="com.example.SecretProbe">
          <Set name="password">"""
          + RAW_MQ_PWD
          + """
          </Set>
          <Arg name="password">"""
          + RAW_ARG_PWD
          + """
          </Arg>
        </New>
        <Call name="configure">
          <Arg>
            <New class="com.example.Nested">
              <Set name="password">"""
          + RAW_NESTED_PWD
          + """
              </Set>
            </New>
          </Arg>
        </Call>
        <Call name="second">
          <Arg>second-call-arg</Arg>
        </Call>
      </Configure>
      """;

  private static final String JETTY_REWRITE_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <Get id="oldhandler" name="handler" />
        <Get name="handler">
          <Set name="customSetting">get-child-value</Set>
        </Get>
        <Set name="handler">
          <New id="Rewrite" class="org.eclipse.jetty.rewrite.handler.RewriteHandler">
            <Set name="handler">
              <Ref refid="oldhandler" />
            </Set>
            <Set name="originalPathAttribute">
              <Property name="jetty.rewrite.originalPathAttribute"
                deprecated="rewrite.originalPathAttribute" default="requestedPath" />
            </Set>
            <Call name="addRule">
              <Arg>
                <New class="org.eclipse.jetty.rewrite.handler.RedirectPatternRule">
                  <Set name="pattern">/cm/packages</Set>
                  <Set name="location">/cm/app/admin/packages</Set>
                </New>
              </Arg>
            </Call>
            <Call name="addRule">
              <Arg>
                <New class="org.eclipse.jetty.rewrite.handler.RedirectRegexRule">
                  <Set name="regex">^/Rhythmyx/Docs/Rhythmyx/(.*)$</Set>
                  <Set name="location">/Docs/$1</Set>
                </New>
              </Arg>
            </Call>
            <Call name="addRule">
              <Arg>
                <New class="org.eclipse.jetty.rewrite.handler.RewriteRegexRule">
                  <Set name="regex">^/Rhythmyx/dce_header.jsp</Set>
                  <Set name="replacement">/dce_header.jsp</Set>
                </New>
              </Arg>
            </Call>
          </New>
        </Set>
      </Configure>
      """;

  private static final String LOGIN_CONF =
      """
      rx.policy {
      \tcom.percussion.services.security.loginmods.PSRxLoginModule required
      \t;
      \tcom.example.SecondModule sufficient debug=true; // trailing comment words
      };
      other.policy {
      \tcom.example.ExtraLoginModule sufficient password=\""""
          + RAW_JAAS_PWD
          + """
      " secret = \""""
          + RAW_SPACED_PWD
          + """
      " greeting="hello world" debug=true trace =true apiKey ="""
          + RAW_APIKEY_PWD
          + """
      ;
      };
      props.policy { com.example.PropsModule required path="${user.home}/keys"; };
      single.policy { com.example.SoloModule; };
      multi.policy
      {
      \tcom.example.MultiModule required;
      };
      semi.policy { a.Login required;b.Login optional; };
      alpha { com.example.AlphaModule required; }; beta { com.example.BetaModule sufficient debug=true; };
      commentquote.policy {
      \tcom.example.CommentModule required /* ignored comment words should-not-appear */ path="/foo/*" password=\""""
          + RAW_JAAS_COMMENT_PWD
          + """
      " greeting="keep /* this */ quoted";
      };
      """;

  private static final String PERC_LOGGING_INI =
      """
      # Enable Percussion Log4j2 logging.
      --module=perc-logging

      # Capture JVM stdout/stderr to dated Jetty log files in addition to application logs.
      #--module=console-capture
      --module=extra-module
      perc.logging.testPassword="""
          + RAW_INI_PWD
          + "\n";

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.JettyRuntimeConfigFiles jettyRuntimeFiles() throws Exception {
    return ReadOnlyConfigDomains.JettyRuntimeConfigFiles.of(
        write(ReadOnlyConfigDomains.SOURCE_BROKER_XML, BROKER_XML),
        write(ReadOnlyConfigDomains.SOURCE_PERC_MQ_XML, PERC_MQ_XML),
        write(ReadOnlyConfigDomains.SOURCE_JETTY_REWRITE_XML, JETTY_REWRITE_XML),
        write(ReadOnlyConfigDomains.SOURCE_JETTY_LOGIN_CONF, LOGIN_CONF),
        write(ReadOnlyConfigDomains.SOURCE_PERC_LOGGING_INI, PERC_LOGGING_INI));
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
        Clock.fixed(Instant.parse("2026-12-28T00:00:00Z"), ZoneOffset.UTC),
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
  void jettyRuntimeFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverJettyRuntime(jettyRuntimeFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);

    // --- broker.xml (category Messaging) ---
    assertEquals("localhost", entry(adaptor, "artemisBroker.name").getCurrentValue());
    ConfigurationCatalogEntry persistence =
        entry(adaptor, "artemisBroker.persistenceEnabled");
    assertEquals("false", persistence.getCurrentValue());
    assertEquals("boolean", persistence.getDataType());
    assertEquals("Messaging", persistence.getCategory());
    assertEquals("broker.xml", persistence.getSourceFile());
    assertTrue(persistence.getReadOnly());
    assertEquals("ADMIN", persistence.getVisibility());
    assertEquals(
        "false", entry(adaptor, "artemisBroker.securityEnabled").getCurrentValue());
    assertEquals(
        "data/artemis-data/journal",
        entry(adaptor, "artemisBroker.journalDirectory").getCurrentValue());
    assertEquals(
        "vm://0", entry(adaptor, "artemisBroker.acceptor.in-vm.value").getCurrentValue());
    assertEquals(
        "#", entry(adaptor, "artemisBroker.addressSetting.0.match").getCurrentValue());
    assertEquals(
        "DLQ",
        entry(adaptor, "artemisBroker.addressSetting.0.deadLetterAddress").getCurrentValue());
    assertEquals(
        "true",
        entry(adaptor, "artemisBroker.addressSetting.0.autoCreateQueues").getCurrentValue());
    ConfigurationCatalogEntry brokerPwd =
        entry(adaptor, "artemisBroker.addressSetting.0.password");
    assertTrue(brokerPwd.getSecret());
    assertEquals("********", brokerPwd.getCurrentValue());
    // Codex P1 (#9398): nested credentials under unknown core elements keep their secret context.
    ConfigurationCatalogEntry bridgePwd =
        entry(adaptor, "artemisBroker.bridges.bridge.password");
    assertTrue(bridgePwd.getSecret());
    assertEquals("********", bridgePwd.getCurrentValue());
    assertEquals(
        "b", entry(adaptor, "artemisBroker.bridges.bridge.name").getCurrentValue());
    // Codex P1 round 2: a credential-bearing name attribute in the generic broker walk masks
    // the nested leaf value.
    ConfigurationCatalogEntry connectorPwd =
        entry(adaptor, "artemisBroker.connectors.connector.value");
    assertTrue(connectorPwd.getSecret());
    assertEquals("********", connectorPwd.getCurrentValue());
    assertEquals(
        "PERCUSSION.NOTIFICATIONS",
        entry(
                adaptor,
                "artemisBroker.address.PERCUSSION-NOTIFICATIONS.name")
            .getCurrentValue());
    assertEquals(
        "PERCUSSION.EMAIL",
        entry(
                adaptor,
                "artemisBroker.address.PERCUSSION-EMAIL.queue.PERCUSSION-EMAIL.name")
            .getCurrentValue());

    // --- perc-mq.xml (category Messaging) ---
    assertEquals(
        "broker.xml",
        entry(adaptor, "percMq.embeddedArtemisBroker.set.configResourcePath").getCurrentValue());
    assertEquals(
        "org.apache.activemq.artemis.core.server.embedded.EmbeddedActiveMQ",
        entry(adaptor, "percMq.embeddedArtemisBroker.class").getCurrentValue());
    assertEquals(
        "java:/ConnectionFactory",
        entry(adaptor, "percMq.ConnectionFactory.arg.1").getCurrentValue());
    assertEquals(
        "vm://0",
        entry(adaptor, "percMq.ConnectionFactory.arg.2.arg.0").getCurrentValue());
    assertEquals(
        "PERCUSSION.PUBLISHING",
        entry(adaptor, "percMq.PublishQueue.arg.2.arg.0").getCurrentValue());
    ConfigurationCatalogEntry mqPwd =
        entry(adaptor, "percMq.SecretProbe.set.password");
    assertTrue(mqPwd.getSecret());
    assertEquals("********", mqPwd.getCurrentValue());
    assertTrue(mqPwd.getSecretConfigured());
    // Codex P1 round 2: a password-named Set reached through the generic Jetty walker (top-level
    // Call > Arg > New) keeps its secret context from the name attribute.
    ConfigurationCatalogEntry nestedPwd = entry(adaptor, "percMq.Call.Arg.New.Set");
    assertTrue(nestedPwd.getSecret());
    assertEquals("********", nestedPwd.getCurrentValue());
    // Codex P1 round 3: a credential-named <Arg name="password"> masks its numeric-arg value.
    ConfigurationCatalogEntry argPwd = entry(adaptor, "percMq.SecretProbe.arg.0");
    assertTrue(argPwd.getSecret());
    assertEquals("********", argPwd.getCurrentValue());
    // Codex P2 round 5: repeated top-level <Call> elements disambiguate instead of colliding.
    assertEquals(
        "second-call-arg", entry(adaptor, "percMq.Call-7.Arg").getCurrentValue());

    // --- jetty-rewrite.xml (category HTTP/TLS) ---
    ConfigurationCatalogEntry rewriteClass =
        entry(adaptor, "rewrite.set.handler.Rewrite.class");
    assertEquals(
        "org.eclipse.jetty.rewrite.handler.RewriteHandler", rewriteClass.getCurrentValue());
    assertEquals("HTTP/TLS", rewriteClass.getCategory());
    assertEquals("jetty-rewrite.xml", rewriteClass.getSourceFile());
    assertEquals(
        "oldhandler",
        entry(adaptor, "rewrite.set.handler.Rewrite.set.handler.refid").getCurrentValue());
    assertEquals(
        "requestedPath",
        entry(
                adaptor,
                "rewrite.set.handler.Rewrite.set.originalPathAttribute.property.default")
            .getCurrentValue());
    assertEquals(
        "/cm/packages",
        entry(
                adaptor,
                "rewrite.set.handler.Rewrite.call.addRule.arg.0.set.pattern")
            .getCurrentValue());
    // Second/third addRule calls disambiguate instead of colliding with the first.
    assertEquals(
        "^/Rhythmyx/Docs/Rhythmyx/(.*)$",
        entry(
                adaptor,
                "rewrite.set.handler.Rewrite.call.addRule-1.arg.0.set.regex")
            .getCurrentValue());
    assertEquals(
        "^/Rhythmyx/dce_header.jsp",
        entry(
                adaptor,
                "rewrite.set.handler.Rewrite.call.addRule-2.arg.0.set.regex")
            .getCurrentValue());
    assertEquals(
        "/dce_header.jsp",
        entry(
                adaptor,
                "rewrite.set.handler.Rewrite.call.addRule-2.arg.0.set.replacement")
            .getCurrentValue());
    // Codex P2 round 2: settings nested under a top-level <Get> are traversed, not omitted.
    assertEquals(
        "get-child-value",
        entry(adaptor, "rewrite.get.get-1.set.customSetting").getCurrentValue());

    // --- login.conf (category Auth) ---
    ConfigurationCatalogEntry jaasClass =
        entry(adaptor, "jaasLogin.rx.policy.module.0.class");
    assertEquals(
        "com.percussion.services.security.loginmods.PSRxLoginModule",
        jaasClass.getCurrentValue());
    assertEquals("Auth", jaasClass.getCategory());
    assertEquals("login.conf", jaasClass.getSourceFile());
    assertEquals(
        "required", entry(adaptor, "jaasLogin.rx.policy.module.0.controlFlag").getCurrentValue());
    // Codex P2 round 4: inline // comments never become module tokens; the following module
    // keeps its real class and control flag.
    assertEquals(
        "com.example.SecondModule",
        entry(adaptor, "jaasLogin.rx.policy.module.1.class").getCurrentValue());
    assertEquals(
        "sufficient",
        entry(adaptor, "jaasLogin.rx.policy.module.1.controlFlag").getCurrentValue());
    assertEquals(
        "true", entry(adaptor, "jaasLogin.rx.policy.module.1.option.debug").getCurrentValue());
    // Codex P2 round 4: a single-token module (class only) catalogs without throwing — and
    // without discarding the rest of the discovery (proven by every assertion in this test).
    assertEquals(
        "com.example.SoloModule",
        entry(adaptor, "jaasLogin.single.policy.module.0.class").getCurrentValue());
    // Codex P2 round 4: an application header split across lines keeps its application name.
    assertEquals(
        "com.example.MultiModule",
        entry(adaptor, "jaasLogin.multi.policy.module.0.class").getCurrentValue());
    // Codex P2 round 5: unquoted semicolons delimit modules without surrounding whitespace.
    assertEquals(
        "a.Login", entry(adaptor, "jaasLogin.semi.policy.module.0.class").getCurrentValue());
    assertEquals(
        "required",
        entry(adaptor, "jaasLogin.semi.policy.module.0.controlFlag").getCurrentValue());
    assertEquals(
        "b.Login", entry(adaptor, "jaasLogin.semi.policy.module.1.class").getCurrentValue());
    assertEquals(
        "optional",
        entry(adaptor, "jaasLogin.semi.policy.module.1.controlFlag").getCurrentValue());
    assertEquals(
        "sufficient",
        entry(adaptor, "jaasLogin.other.policy.module.0.controlFlag").getCurrentValue());
    assertEquals(
        "true", entry(adaptor, "jaasLogin.other.policy.module.0.option.debug").getCurrentValue());
    ConfigurationCatalogEntry jaasPwd =
        entry(adaptor, "jaasLogin.other.policy.module.0.option.password");
    assertTrue(jaasPwd.getSecret());
    assertEquals("********", jaasPwd.getCurrentValue());
    assertTrue(jaasPwd.getSecretConfigured());
    // Codex P1 (#9398): quoted option values tokenize as one option — the password fragment
    // after the space must not surface as a bare non-secret option, and ordinary quoted
    // values keep their spaces (quotes stripped).
    assertNull(adaptor.findEntryByKey("jaasLogin.other.policy.module.0.option.space\""));
    assertNull(adaptor.findEntryByKey("jaasLogin.other.policy.module.0.option.world\""));
    assertEquals(
        "hello world",
        entry(adaptor, "jaasLogin.other.policy.module.0.option.greeting").getCurrentValue());
    // Codex P1 round 2: spaced assignment (secret = "…") merges before classification, so the
    // detached quoted value never becomes a bare non-secret option.
    ConfigurationCatalogEntry spacedPwd =
        entry(adaptor, "jaasLogin.other.policy.module.0.option.secret");
    assertTrue(spacedPwd.getSecret());
    assertEquals("********", spacedPwd.getCurrentValue());
    assertNull(
        adaptor.findEntryByKey("jaasLogin.other.policy.module.0.option.-spaced-secret-value-"));
    // Codex P2 round 2: a quoted ${…} expansion does not terminate the application block early.
    assertEquals(
        "com.example.PropsModule",
        entry(adaptor, "jaasLogin.props.policy.module.0.class").getCurrentValue());
    assertEquals(
        "${user.home}/keys",
        entry(adaptor, "jaasLogin.props.policy.module.0.option.path").getCurrentValue());
    // Codex P2 round 3: whitespace before '=' only (`trace =true`, `apiKey =…`) still parses as
    // one assignment with the correct value (and credential classification).
    assertEquals(
        "true", entry(adaptor, "jaasLogin.other.policy.module.0.option.trace").getCurrentValue());
    ConfigurationCatalogEntry apiKey =
        entry(adaptor, "jaasLogin.other.policy.module.0.option.apiKey");
    assertTrue(apiKey.getSecret());
    assertEquals("********", apiKey.getCurrentValue());
    // Erlang P1 (#9398): block-comment stripping is quote-aware — /* */ inside quoted values
    // (`path="/foo/*" password="prefix*/alpha bravo"`) survives verbatim, so the password tail
    // is never re-tokenized as part of the non-secret path option; a real unquoted block
    // comment is still removed and its words never become options.
    assertEquals(
        "com.example.CommentModule",
        entry(adaptor, "jaasLogin.commentquote.policy.module.0.class").getCurrentValue());
    assertEquals(
        "/foo/*",
        entry(adaptor, "jaasLogin.commentquote.policy.module.0.option.path").getCurrentValue());
    ConfigurationCatalogEntry commentPwd =
        entry(adaptor, "jaasLogin.commentquote.policy.module.0.option.password");
    assertTrue(commentPwd.getSecret());
    assertEquals("********", commentPwd.getCurrentValue());
    assertTrue(commentPwd.getSecretConfigured());
    assertEquals(
        "keep /* this */ quoted",
        entry(adaptor, "jaasLogin.commentquote.policy.module.0.option.greeting")
            .getCurrentValue());
    assertNull(
        adaptor.findEntryByKey("jaasLogin.commentquote.policy.module.0.option.should-not-appear"));
    assertNull(
        adaptor.findEntryByKey("jaasLogin.commentquote.policy.module.0.option.ignored"));
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      assertNoFieldContains(e, RAW_JAAS_COMMENT_PWD);
      assertNoFieldContains(e, "alpha bravo");
      assertNoFieldContains(e, "should-not-appear");
    }
    // Erlang P2 (#9398): adjacent application blocks on one line — the ';' terminator after
    // alpha's '}' is consumed, so beta is keyed under jaasLogin.beta, not jaasLogin.-.
    assertEquals(
        "com.example.AlphaModule",
        entry(adaptor, "jaasLogin.alpha.module.0.class").getCurrentValue());
    assertEquals(
        "com.example.BetaModule",
        entry(adaptor, "jaasLogin.beta.module.0.class").getCurrentValue());
    assertEquals(
        "sufficient",
        entry(adaptor, "jaasLogin.beta.module.0.controlFlag").getCurrentValue());
    assertEquals(
        "true", entry(adaptor, "jaasLogin.beta.module.0.option.debug").getCurrentValue());
    assertNull(adaptor.findEntryByKey("jaasLogin.-.module.0.class"));

    // --- perc-logging.ini (category Logging; commented module is not enabled) ---
    ConfigurationCatalogEntry loggingModule =
        entry(adaptor, "percLogging.module.perc-logging");
    assertEquals("perc-logging", loggingModule.getCurrentValue());
    assertEquals("Logging", loggingModule.getCategory());
    assertEquals("perc-logging.ini", loggingModule.getSourceFile());
    assertEquals(
        "extra-module", entry(adaptor, "percLogging.module.extra-module").getCurrentValue());
    assertNull(adaptor.findEntryByKey("percLogging.module.console-capture"));
    ConfigurationCatalogEntry iniPwd =
        entry(adaptor, "percLogging.property.perc.logging.testPassword");
    assertTrue(iniPwd.getSecret());
    assertEquals("********", iniPwd.getCurrentValue());

    // Every new entry is Admin read-only; no raw secret leaks via list or redacted export.
    List<String> sources =
        List.of(
            ReadOnlyConfigDomains.SOURCE_BROKER_XML,
            ReadOnlyConfigDomains.SOURCE_PERC_MQ_XML,
            ReadOnlyConfigDomains.SOURCE_JETTY_REWRITE_XML,
            ReadOnlyConfigDomains.SOURCE_JETTY_LOGIN_CONF,
            ReadOnlyConfigDomains.SOURCE_PERC_LOGGING_INI);
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        assertNoFieldContains(e, RAW_BROKER_PWD);
        assertNoFieldContains(e, RAW_BRIDGE_PWD);
        assertNoFieldContains(e, RAW_CONNECTOR_PWD);
        assertNoFieldContains(e, RAW_NESTED_PWD);
        assertNoFieldContains(e, RAW_ARG_PWD);
        assertNoFieldContains(e, RAW_APIKEY_PWD);
        assertNoFieldContains(e, RAW_SPACED_PWD);
        assertNoFieldContains(e, RAW_MQ_PWD);
        assertNoFieldContains(e, RAW_JAAS_PWD);
        assertNoFieldContains(e, RAW_JAAS_COMMENT_PWD);
        assertNoFieldContains(e, RAW_INI_PWD);
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(e, RAW_BROKER_PWD);
      assertNoFieldContains(e, RAW_BRIDGE_PWD);
      assertNoFieldContains(e, RAW_CONNECTOR_PWD);
      assertNoFieldContains(e, RAW_NESTED_PWD);
      assertNoFieldContains(e, RAW_ARG_PWD);
      assertNoFieldContains(e, RAW_APIKEY_PWD);
      assertNoFieldContains(e, RAW_SPACED_PWD);
      assertNoFieldContains(e, RAW_MQ_PWD);
      assertNoFieldContains(e, RAW_JAAS_PWD);
      assertNoFieldContains(e, RAW_INI_PWD);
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
            "artemisBroker.persistenceEnabled",
            "percMq.ConnectionFactory.arg.1",
            "rewrite.set.handler.Rewrite.class",
            "jaasLogin.rx.policy.module.0.class",
            "percLogging.module.perc-logging")) {
      assertNull(designer.findEntryByKey(key), key);
    }

    // Writes and rollbacks against the new read-only keys return 405.
    for (String key :
        List.of(
            "artemisBroker.persistenceEnabled",
            "percMq.ConnectionFactory.arg.1",
            "rewrite.set.handler.Rewrite.class",
            "jaasLogin.rx.policy.module.0.class",
            "percLogging.module.perc-logging")) {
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

    // Import treats read-only entries as no-op: a differing proposed value is INVALID in the
    // dry-run diff and never applied (live value unchanged, no file written).
    ConfigurationCatalogImportRequest importRequest =
        new ConfigurationCatalogImportRequest("1", null, true, null);
    ConfigurationCatalogEntry tampered = new ConfigurationCatalogEntry();
    tampered.setKey("artemisBroker.persistenceEnabled");
    tampered.setCurrentValue("true");
    importRequest.setEntries(List.of(tampered));
    var importResult = adaptor.importEntries(importRequest);
    assertTrue(importResult.getDryRun());
    assertFalse(importResult.getApplied());
    assertEquals(1, importResult.getInvalidCount());
    assertEquals(0, importResult.getAppliedCount());
    assertTrue(
        importResult.getRows().get(0).getValidationError().contains("read-only"),
        importResult.getRows().get(0).getValidationError());
    assertEquals(
        "false",
        entry(adaptor, "artemisBroker.persistenceEnabled").getCurrentValue());
  }

  @Test
  void xxeAndMalformedJettyXmlContributeNoEntriesAndMissingFilesDegrade() throws Exception {
    String xxeXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE Configure [
          <!ENTITY xxe SYSTEM "file:///etc/passwd">
        ]>
        <Configure id="Server" class="org.eclipse.jetty.server.Server">
          <New id="embeddedArtemisBroker" class="&xxe;">
            <Set name="configResourcePath">broker.xml</Set>
          </New>
        </Configure>
        """;
    ReadOnlyConfigDomains.Discovery xxeDiscovery =
        ReadOnlyConfigDomains.discoverJettyRuntime(
            ReadOnlyConfigDomains.JettyRuntimeConfigFiles.of(
                write(ReadOnlyConfigDomains.SOURCE_BROKER_XML, "<configuration><core>"),
                write(ReadOnlyConfigDomains.SOURCE_PERC_MQ_XML, xxeXml),
                write(ReadOnlyConfigDomains.SOURCE_JETTY_REWRITE_XML, "<Configure>"),
                write(ReadOnlyConfigDomains.SOURCE_JETTY_LOGIN_CONF, "no application block here"),
                null));
    assertTrue(xxeDiscovery.definitions().isEmpty(), "malformed/XXE files contribute no entries");

    // A bad XML file does not suppress valid sibling files.
    ReadOnlyConfigDomains.Discovery mixed =
        ReadOnlyConfigDomains.discoverJettyRuntime(
            ReadOnlyConfigDomains.JettyRuntimeConfigFiles.of(
                write("xxe-broker.xml", xxeXml.replace("Configure", "configuration")),
                write(ReadOnlyConfigDomains.SOURCE_PERC_MQ_XML, PERC_MQ_XML),
                null,
                null,
                null));
    assertTrue(
        mixed.definitions().stream()
            .anyMatch(
                d -> "percMq.embeddedArtemisBroker.set.configResourcePath".equals(d.key())));
    assertTrue(
        mixed.definitions().stream()
            .noneMatch(d -> ReadOnlyConfigDomains.SOURCE_BROKER_XML.equals(d.sourceFile())));

    // Every new file absent: empty discovery, no exception.
    ReadOnlyConfigDomains.Discovery empty =
        ReadOnlyConfigDomains.discoverJettyRuntime(
            ReadOnlyConfigDomains.JettyRuntimeConfigFiles.none());
    assertTrue(empty.definitions().isEmpty());
    assertTrue(empty.rawValues().isEmpty());
  }
}
