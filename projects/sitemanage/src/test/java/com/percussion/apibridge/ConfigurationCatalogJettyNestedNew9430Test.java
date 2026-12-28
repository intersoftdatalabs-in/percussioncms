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
 * Repeated nested Jetty {@code <New>} siblings under one parent (#9430): the Jetty XML walker
 * disambiguates sibling {@code <New>} elements (direct {@code <New>} children, {@code <Get>}
 * children, {@code <Set>} children, {@code <Arg>} children, and other {@code <Call>} children) with
 * {@code uniqueIdentity} exactly like top-level beans, so a second element with the same id/class
 * no longer collides with the first and gets silently dropped by the accumulator. Single-element
 * keys stay unchanged (backward compatible), and credentials in every repeated sibling remain
 * masked.
 */
@Tag("UnitTest")
class ConfigurationCatalogJettyNestedNew9430Test {

  private static final String RAW_NESTED_ONE = "nested-handler-secret-one";
  private static final String RAW_NESTED_TWO = "nested-handler-secret-two";
  private static final String RAW_GET_ONE = "nested-get-secret-one";
  private static final String RAW_GET_TWO = "nested-get-secret-two";
  private static final String RAW_GET_THREE = "nested-get-secret-three";
  private static final String RAW_GET_FOUR = "nested-get-secret-four";
  private static final String RAW_CALL_ONE = "nested-call-secret-one";
  private static final String RAW_CALL_TWO = "nested-call-secret-two";

  private static final String PERC_MQ_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <New id="handler" class="com.example.Handler">
          <New class="com.example.Rule">
            <Set name="pattern">/first</Set>
            <Set name="password">"""
          + RAW_NESTED_ONE
          + """
      </Set>
          </New>
          <New class="com.example.Rule">
            <Set name="pattern">/second</Set>
            <Set name="password">"""
          + RAW_NESTED_TWO
          + """
      </Set>
          </New>
        </New>
        <New id="dupParent" class="com.example.DupParent">
          <New id="dup" class="com.example.Dup">
            <Set name="location">/dup-first</Set>
          </New>
          <New id="dup" class="com.example.Dup">
            <Set name="location">/dup-second</Set>
          </New>
        </New>
        <New id="routing" class="com.example.Routing">
          <Set name="rules">
            <New id="rule" class="com.example.SameRule">
              <Set name="location">/rule-first</Set>
            </New>
            <New id="rule" class="com.example.SameRule">
              <Set name="location">/rule-second</Set>
            </New>
          </Set>
        </New>
        <New id="wrapper" class="com.example.Wrapper">
          <Arg>
            <New class="com.example.ArgRule">
              <Set name="location">/arg-first</Set>
            </New>
            <New class="com.example.ArgRule">
              <Set name="location">/arg-second</Set>
            </New>
          </Arg>
          <Arg>
            <New class="com.example.SoloRule">
              <Set name="location">/arg-solo</Set>
            </New>
          </Arg>
        </New>
        <Call name="configure">
          <New class="com.example.CallRule">
            <Set name="location">/call-first</Set>
            <Set name="password">"""
          + RAW_CALL_ONE
          + """
      </Set>
          </New>
          <New class="com.example.CallRule">
            <Set name="location">/call-second</Set>
            <Set name="password">"""
          + RAW_CALL_TWO
          + """
      </Set>
          </New>
        </Call>
      </Configure>
      """;

  private static final String JETTY_REWRITE_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <Get id="handlerRef" name="handler">
          <New class="com.example.GetRule">
            <Set name="pattern">/get-first</Set>
            <Set name="password">"""
          + RAW_GET_ONE
          + """
      </Set>
          </New>
          <New class="com.example.GetRule">
            <Set name="pattern">/get-second</Set>
            <Set name="password">"""
          + RAW_GET_TWO
          + """
      </Set>
          </New>
          <New id="cred" class="com.example.Cred">
            <Set name="password">"""
          + RAW_GET_THREE
          + """
      </Set>
          </New>
          <New id="cred" class="com.example.Cred">
            <Set name="password">"""
          + RAW_GET_FOUR
          + """
      </Set>
          </New>
        </Get>
      </Configure>
      """;

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.JettyRuntimeConfigFiles jettyRuntimeFiles() throws Exception {
    return ReadOnlyConfigDomains.JettyRuntimeConfigFiles.of(
        null,
        write(ReadOnlyConfigDomains.SOURCE_PERC_MQ_XML, PERC_MQ_XML),
        write(ReadOnlyConfigDomains.SOURCE_JETTY_REWRITE_XML, JETTY_REWRITE_XML),
        null,
        null);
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

  private static ConfigurationCatalogEntry entry(
      ConfigurationCatalogAdaptor adaptor, String key) {
    ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
    assertNotNull(entry, key);
    return entry;
  }

  private static void assertMasked(
      ConfigurationCatalogAdaptor adaptor, String key, String rawSecret) {
    ConfigurationCatalogEntry entry = entry(adaptor, key);
    assertTrue(entry.getSecret(), key);
    assertEquals("********", entry.getCurrentValue(), key);
    assertTrue(entry.getSecretConfigured(), key);
    assertNoFieldContains(entry, rawSecret);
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

  @Test
  void repeatedNestedJettyNewSiblingsDisambiguateAndBothRemainDiscoverable() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverJettyRuntime(jettyRuntimeFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);

    // Direct nested <New> children of a top-level <New> (same class, no id).
    assertEquals(
        "/first",
        entry(adaptor, "percMq.handler.com-example-Rule.set.pattern").getCurrentValue());
    assertEquals(
        "/second",
        entry(adaptor, "percMq.handler.com-example-Rule-1.set.pattern").getCurrentValue());
    assertEquals(
        "com.example.Rule",
        entry(adaptor, "percMq.handler.com-example-Rule.class").getCurrentValue());
    assertEquals(
        "com.example.Rule",
        entry(adaptor, "percMq.handler.com-example-Rule-1.class").getCurrentValue());

    // Repeated nested <New id="dup"> siblings with the same id and class under a <New> parent.
    assertEquals("dup", entry(adaptor, "percMq.dupParent.dup.id").getCurrentValue());
    assertEquals(
        "/dup-first", entry(adaptor, "percMq.dupParent.dup.set.location").getCurrentValue());
    assertEquals("dup", entry(adaptor, "percMq.dupParent.dup-1.id").getCurrentValue());
    assertEquals(
        "/dup-second",
        entry(adaptor, "percMq.dupParent.dup-1.set.location").getCurrentValue());

    // Repeated <New> siblings under a <Set>.
    assertEquals(
        "/rule-first",
        entry(adaptor, "percMq.routing.set.rules.rule.set.location").getCurrentValue());
    assertEquals(
        "/rule-second",
        entry(adaptor, "percMq.routing.set.rules.rule-1.set.location").getCurrentValue());

    // Repeated <New> siblings under one <Arg>; a single-New <Arg> keeps its legacy key.
    assertEquals(
        "/arg-first",
        entry(adaptor, "percMq.wrapper.arg.0.com-example-ArgRule.set.location")
            .getCurrentValue());
    assertEquals(
        "/arg-second",
        entry(adaptor, "percMq.wrapper.arg.0.com-example-ArgRule-1.set.location")
            .getCurrentValue());
    assertEquals(
        "com.example.SoloRule", entry(adaptor, "percMq.wrapper.arg.1.class").getCurrentValue());
    assertEquals(
        "/arg-solo", entry(adaptor, "percMq.wrapper.arg.1.set.location").getCurrentValue());

    // Repeated <New> siblings under a top-level <Call> (generic walker disambiguates siblings).
    assertEquals("configure", entry(adaptor, "percMq.Call.name").getCurrentValue());
    assertEquals(
        "com.example.CallRule",
        entry(adaptor, "percMq.Call.New.class").getCurrentValue());
    assertEquals(
        "/call-first", entry(adaptor, "percMq.Call.New.Set").getCurrentValue());
    assertEquals(
        "com.example.CallRule",
        entry(adaptor, "percMq.Call.New-1.class").getCurrentValue());
    assertEquals(
        "/call-second", entry(adaptor, "percMq.Call.New-1.Set").getCurrentValue());

    // Top-level <Get> children: repeated classes and repeated ids both disambiguate.
    assertEquals(
        "/get-first",
        entry(adaptor, "rewrite.get.handlerRef.com-example-GetRule.set.pattern")
            .getCurrentValue());
    assertEquals(
        "/get-second",
        entry(adaptor, "rewrite.get.handlerRef.com-example-GetRule-1.set.pattern")
            .getCurrentValue());
    assertEquals(
        "cred", entry(adaptor, "rewrite.get.handlerRef.cred.id").getCurrentValue());
    assertEquals(
        "cred", entry(adaptor, "rewrite.get.handlerRef.cred-3.id").getCurrentValue());
  }

  @Test
  void repeatedNestedJettyNewCredentialsStayMaskedAndEntriesReadOnlyAdmin() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverJettyRuntime(jettyRuntimeFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);

    assertMasked(adaptor, "percMq.handler.com-example-Rule.set.password", RAW_NESTED_ONE);
    assertMasked(adaptor, "percMq.handler.com-example-Rule-1.set.password", RAW_NESTED_TWO);
    assertMasked(adaptor, "percMq.Call.New.Set-1", RAW_CALL_ONE);
    assertMasked(adaptor, "percMq.Call.New-1.Set-1", RAW_CALL_TWO);
    assertMasked(adaptor, "rewrite.get.handlerRef.com-example-GetRule.set.password", RAW_GET_ONE);
    assertMasked(adaptor, "rewrite.get.handlerRef.com-example-GetRule-1.set.password", RAW_GET_TWO);
    assertMasked(adaptor, "rewrite.get.handlerRef.cred.set.password", RAW_GET_THREE);
    assertMasked(adaptor, "rewrite.get.handlerRef.cred-3.set.password", RAW_GET_FOUR);

    List<String> sources =
        List.of(
            ReadOnlyConfigDomains.SOURCE_PERC_MQ_XML, ReadOnlyConfigDomains.SOURCE_JETTY_REWRITE_XML);
    List<String> secrets =
        List.of(
            RAW_NESTED_ONE,
            RAW_NESTED_TWO,
            RAW_GET_ONE,
            RAW_GET_TWO,
            RAW_GET_THREE,
            RAW_GET_FOUR,
            RAW_CALL_ONE,
            RAW_CALL_TWO);
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        for (String secret : secrets) {
          assertNoFieldContains(e, secret);
        }
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : secrets) {
        assertNoFieldContains(e, secret);
      }
    }

    // Non-Admin callers never see the disambiguated read-only entries.
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);
    assertNull(
        designer.findEntryByKey("percMq.handler.com-example-Rule-1.set.pattern"));
    assertNull(
        designer.findEntryByKey("rewrite.get.handlerRef.com-example-GetRule-1.set.pattern"));

    // Writes and rollbacks against the disambiguated read-only keys return 405.
    for (String key :
        List.of(
            "percMq.handler.com-example-Rule-1.set.pattern",
            "rewrite.get.handlerRef.com-example-GetRule-1.set.pattern")) {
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
}
