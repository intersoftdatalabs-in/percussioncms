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
package com.percussion.proxyconfig.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.dao.PSSerializerUtils;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link ProxyConfig}) is a live JAXB bean on the sitemanage classpath
 * (system/business), so it is restored as hermetic bean, copy-semantics, clone, and unmarshal
 * tests using inline XML.
 */
class ProxyConfigTest {

  @Test
  void hostPortUserRoundTrip() {
    ProxyConfig config = new ProxyConfig();
    config.setHost("proxy.example.com");
    config.setPort("3128");
    config.setUser("alice");

    assertEquals("proxy.example.com", config.getHost());
    assertEquals("3128", config.getPort());
    assertEquals("alice", config.getUser());
    assertNull(config.getPassword());
    assertNull(config.getProtocols());
  }

  @Test
  void passwordDefaultsToUnencrypted() {
    ProxyConfig.Password password = new ProxyConfig.Password();

    assertFalse(password.isEncrypted());
    password.setValue("demo");
    assertEquals("demo", password.getValue());

    password.setEncrypted(Boolean.TRUE);
    assertTrue(password.isEncrypted());
    password.setEncrypted(null);
    assertFalse(password.isEncrypted());
  }

  @Test
  void protocolsGetterReturnsACopy() {
    ProxyConfig config = new ProxyConfig();
    withProtocols(config, List.of("HTTP", "HTTPS"));

    List<String> returned = config.getProtocols().getProtocols();
    returned.add("LDAP");

    assertEquals(List.of("HTTP", "HTTPS"), config.getProtocols().getProtocols());
    assertNotSame(returned, config.getProtocols().getProtocols());
  }

  @Test
  void protocolsSetterCopiesInput() {
    ProxyConfig.Protocols protocols = new ProxyConfig.Protocols();
    protocols.setProtocols(List.of("HTTP"));

    List<String> input = new ArrayList<>(List.of("HTTP", "HTTPS"));
    protocols.setProtocols(input);
    input.add("LDAP");

    assertEquals(List.of("HTTP", "HTTPS"), protocols.getProtocols());
  }

  @Test
  void protocolsDefaultToEmptyList() {
    assertTrue(new ProxyConfig.Protocols().getProtocols().isEmpty());
  }

  @Test
  void cloneCopiesFieldsAndProtocols() throws Exception {
    ProxyConfig config = new ProxyConfig();
    config.setHost("proxy.example.com");
    config.setPort("3128");
    config.setUser("alice");
    ProxyConfig.Password password = new ProxyConfig.Password();
    password.setValue("demo");
    config.setPassword(password);
    withProtocols(config, List.of("HTTP", "HTTPS"));

    ProxyConfig clone = (ProxyConfig) config.clone();

    assertEquals("proxy.example.com", clone.getHost());
    assertEquals("3128", clone.getPort());
    assertEquals("alice", clone.getUser());
    assertEquals("demo", clone.getPassword().getValue());
    assertEquals(List.of("HTTP", "HTTPS"), clone.getProtocols().getProtocols());
    assertNotSame(config.getProtocols(), clone.getProtocols());

    clone.getProtocols().setProtocols(List.of("LDAP"));
    assertEquals(List.of("HTTP", "HTTPS"), config.getProtocols().getProtocols());
  }

  @Test
  void cloneWithoutProtocolsOrPasswordStaysNullSafe() throws Exception {
    ProxyConfig config = new ProxyConfig();
    config.setHost("proxy.example.com");

    ProxyConfig clone = (ProxyConfig) config.clone();

    assertEquals("proxy.example.com", clone.getHost());
    assertNull(clone.getPassword());
    assertNull(clone.getProtocols());
  }

  @Test
  void unmarshalReadsProxyConfigs() throws Exception {
    String xml =
        """
        <ProxyConfigurations>
          <ProxyConfig>
            <host>proxy.example.com</host>
            <port>3128</port>
            <user>alice</user>
            <password encrypted="false">demo</password>
            <protocols>
              <protocol>HTTP</protocol>
              <protocol>HTTPS</protocol>
            </protocols>
          </ProxyConfig>
        </ProxyConfigurations>
        """;

    ProxyConfigurations configs =
        PSSerializerUtils.unmarshalWithValidation(
            new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)), ProxyConfigurations.class);

    assertEquals(1, configs.getConfigs().size());
    ProxyConfig config = configs.getConfigs().get(0);
    assertEquals("proxy.example.com", config.getHost());
    assertEquals("3128", config.getPort());
    assertEquals("alice", config.getUser());
    assertEquals("demo", config.getPassword().getValue());
    assertEquals(List.of("HTTP", "HTTPS"), config.getProtocols().getProtocols());
  }

  // ProxyConfig exposes no protocols setter (JAXB field access only), so tests populate
  // the field reflectively; production code paths reach it via unmarshalling.
  private static void withProtocols(ProxyConfig config, List<String> protocols) {
    ProxyConfig.Protocols holder = new ProxyConfig.Protocols();
    holder.setProtocols(protocols);
    try {
      java.lang.reflect.Field field = ProxyConfig.class.getDeclaredField("protocols");
      field.setAccessible(true);
      field.set(config, holder);
    } catch (ReflectiveOperationException e) {
      throw new AssertionError(e);
    }
  }

  @Test
  void proxyConfigurationsCopySemantics() {
    ProxyConfigurations configs = new ProxyConfigurations();
    assertTrue(configs.getConfigs().isEmpty());

    ProxyConfig config = new ProxyConfig();
    config.setHost("proxy.example.com");
    List<ProxyConfig> input = new ArrayList<>(List.of(config));
    configs.setConfigs(input);
    input.clear();

    assertEquals(List.of(config), configs.getConfigs());
  }
}
