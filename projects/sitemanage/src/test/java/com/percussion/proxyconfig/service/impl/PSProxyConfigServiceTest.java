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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.proxyconfig.data.PSProxyConfig;
import com.percussion.security.PSEncryptor;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link PSProxyConfigService}) is live on the sitemanage classpath (system/business)
 * and its {@code File} constructor exists for tests, so it is restored with a hermetic
 * {@code @TempDir} proxy config. Construction goes through {@link #serviceFor(Path)}, which stubs
 * the encryptor statics: the loader unconditionally resolves the legacy part-one key through the
 * real encryptor singleton (potentially creating a key file), even for plain passwords.
 */
class PSProxyConfigServiceTest {

  @TempDir Path tempDir;

  @Test
  void nullConfigFileIsRejectedByLoader() throws Exception {
    assertThrows(NullPointerException.class, () -> new PSProxyConfigService((java.io.File) null));
  }

  @Test
  void missingConfigFileYieldsNoProxies() throws Exception {
    PSProxyConfigService service = serviceFor(tempDir.resolve("missing.xml"));

    assertTrue(service.findAll().isEmpty());
    assertTrue(service.findByProtocol("HTTP").isEmpty());
  }

  @Test
  void findAllReturnsLoadedProxiesInOrder() throws Exception {
    PSProxyConfigService service = serviceWithProxies();

    List<PSProxyConfig> all = service.findAll();

    assertEquals(3, all.size());
    assertEquals("localhost", all.get(0).getHost());
    assertEquals("percussion.com", all.get(1).getHost());
    assertEquals("google.com", all.get(2).getHost());
  }

  @Test
  void findAllReturnsImmutableCopy() throws Exception {
    PSProxyConfigService service = serviceWithProxies();

    assertThrows(UnsupportedOperationException.class, () -> service.findAll().clear());
    assertEquals(3, service.findAll().size());
  }

  @Test
  void findByProtocolMatchesCaseInsensitively() throws Exception {
    PSProxyConfigService service = serviceWithProxies();

    assertEquals("localhost", service.findByProtocol("http").orElseThrow().getHost());
    assertEquals("localhost", service.findByProtocol("HTTPS").orElseThrow().getHost());
    assertEquals("percussion.com", service.findByProtocol("Ldap").orElseThrow().getHost());
    assertEquals("google.com", service.findByProtocol("ldaps").orElseThrow().getHost());
  }

  @Test
  void findByProtocolReturnsEmptyForUnknownProtocol() throws Exception {
    PSProxyConfigService service = serviceWithProxies();

    assertTrue(service.findByProtocol("FTP").isEmpty());
  }

  @Test
  void findByProtocolRejectsNull() throws Exception {
    PSProxyConfigService service = serviceWithProxies();

    assertThrows(NullPointerException.class, () -> service.findByProtocol(null));
  }

  @Test
  void findByProtocolReturnsFirstMatchWhenProtocolsOverlap() throws Exception {
    Path config = tempDir.resolve("proxy-config.xml");
    Files.writeString(
        config,
        """
        <ProxyConfigurations>
          <ProxyConfig>
            <host>first.example.com</host>
            <port>3128</port>
            <user>alice</user>
            <password encrypted="false">demo</password>
            <protocols><protocol>HTTP</protocol></protocols>
          </ProxyConfig>
          <ProxyConfig>
            <host>second.example.com</host>
            <port>3128</port>
            <user>bob</user>
            <password encrypted="false">demo</password>
            <protocols><protocol>HTTP</protocol></protocols>
          </ProxyConfig>
        </ProxyConfigurations>
        """);

    PSProxyConfigService service = serviceFor(config);

    assertEquals("first.example.com", service.findByProtocol("HTTP").orElseThrow().getHost());
  }

  private PSProxyConfigService serviceWithProxies() throws Exception {
    Path config = tempDir.resolve("proxy-config.xml");
    Files.writeString(
        config,
        """
        <ProxyConfigurations>
          <ProxyConfig>
            <host>localhost</host>
            <port>1531</port>
            <user>admin1</user>
            <password encrypted="false">demo</password>
            <protocols>
              <protocol>HTTP</protocol>
              <protocol>HTTPS</protocol>
            </protocols>
          </ProxyConfig>
          <ProxyConfig>
            <host>percussion.com</host>
            <port>1531</port>
            <user>admin2</user>
            <password encrypted="false">demo</password>
            <protocols><protocol>LDAP</protocol></protocols>
          </ProxyConfig>
          <ProxyConfig>
            <host>google.com</host>
            <port>1622</port>
            <user>admin2</user>
            <password encrypted="false">demo</password>
            <protocols><protocol>LDAPS</protocol></protocols>
          </ProxyConfig>
        </ProxyConfigurations>
        """);
    return serviceFor(config);
  }

  private static PSProxyConfigService serviceFor(Path config) throws Exception {
    try (MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
      PSEncryptor instance = mock(PSEncryptor.class);
      when(instance.decryptLegacyKey(anyString())).thenReturn("");
      encryptor.when(() -> PSEncryptor.getInstance(anyString(), anyString())).thenReturn(instance);
      return new PSProxyConfigService(config.toFile());
    }
  }
}
