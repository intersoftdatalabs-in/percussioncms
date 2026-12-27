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
package com.percussion.proxyconfig.loader;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.proxyconfig.data.PSProxyConfig;
import com.percussion.proxyconfig.service.impl.PSProxyConfigLoader;
import com.percussion.security.PSEncryptor;
import com.percussion.security.PSEncryptionException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link PSProxyConfigLoader}) is live on the sitemanage classpath (system/business),
 * so it is restored with hermetic {@code @TempDir} config files. Every load runs under stubbed
 * {@link PSEncryptor} statics: the loader unconditionally resolves the legacy part-one key
 * (which dereferences the real encryptor singleton and can create a key file under the detected
 * installation/user directory), so the stub covers plain, empty, malformed, and encrypted cases
 * alike — {@code @TempDir} alone would not isolate that side effect.
 */
class PSProxyConfigLoaderTest {

  @TempDir Path tempDir;

  @Test
  void nullConfigFileIsRejected() {
    assertThrows(NullPointerException.class, () -> new PSProxyConfigLoader(null));
  }

  @Test
  void missingConfigFileYieldsEmptyList() throws Exception {
    assertTrue(load(tempDir.resolve("missing.xml")).isEmpty());
  }

  @Test
  void returnedListIsImmutableCopy() throws Exception {
    Path config = writeConfig(threeProxiesXml());

    assertThrows(UnsupportedOperationException.class, () -> load(config).add(new PSProxyConfig()));
  }

  @Test
  void emptyConfigYieldsEmptyList() throws Exception {
    Path config = writeConfig("<ProxyConfigurations></ProxyConfigurations>");

    assertTrue(load(config).isEmpty());
  }

  @Test
  void malformedConfigYieldsEmptyListInsteadOfThrowing() throws Exception {
    Path config = writeConfig("<ProxyConfigurations><ProxyConfig>");

    assertTrue(load(config).isEmpty());
  }

  @Test
  void plainPasswordsAreLoadedVerbatimInDocumentOrder() throws Exception {
    Path config = writeConfig(threeProxiesXml());

    List<PSProxyConfig> configs = load(config);

    assertEquals(3, configs.size());

    PSProxyConfig first = configs.get(0);
    assertEquals("localhost", first.getHost());
    assertEquals("1531", first.getPort());
    assertEquals("admin1", first.getUser());
    assertEquals("demo", first.getPassword().orElseThrow());
    assertEquals(List.of("HTTP", "HTTPS"), first.getProtocols());

    PSProxyConfig second = configs.get(1);
    assertEquals("percussion.com", second.getHost());
    assertEquals("admin2", second.getUser());
    assertEquals(List.of("LDAP"), second.getProtocols());

    PSProxyConfig third = configs.get(2);
    assertEquals("google.com", third.getHost());
    assertEquals("1622", third.getPort());
    assertEquals(List.of("LDAPS"), third.getProtocols());
  }

  @Test
  void encryptedPasswordIsDecryptedInMemory() throws Exception {
    Path config =
        writeConfig(
            """
            <ProxyConfigurations>
              <ProxyConfig>
                <host>proxy.example.com</host>
                <port>3128</port>
                <user>alice</user>
                <password encrypted="true">opaque-cipher</password>
                <protocols><protocol>HTTP</protocol></protocols>
              </ProxyConfig>
            </ProxyConfigurations>
            """);

    List<PSProxyConfig> configs = load(config);

    assertEquals(1, configs.size());
    assertEquals("decrypted-secret", configs.get(0).getPassword().orElseThrow());
    assertEquals("alice", configs.get(0).getUser());
  }

  /**
   * Issue #9222: on the old-key fallback, the loader must persist an encryption of the decrypted
   * plain value (so the rewritten file decrypts back to the plain value under the current key),
   * not an encryption of the original cipher text.
   */
  @Test
  void fallbackReencryptsDecryptedValueNotCipherText() throws Exception {
    Path config =
        writeConfig(
            """
            <ProxyConfigurations>
              <ProxyConfig>
                <host>proxy.example.com</host>
                <port>3128</port>
                <user>alice</user>
                <password encrypted="true">old-cipher-value</password>
                <protocols><protocol>HTTP</protocol></protocols>
              </ProxyConfig>
            </ProxyConfigurations>
            """);

    List<PSProxyConfig> configs;
    try (MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
      stubLegacyKeyLookup(encryptor);
      encryptor
          .when(() -> PSEncryptor.decryptProperty(anyString(), anyString(), any(), anyString()))
          .thenThrow(new PSEncryptionException("current key cannot decrypt"));
      encryptor
          .when(() -> PSEncryptor.decryptWithOldKey(anyString(), anyString()))
          .thenReturn("plain-value");
      encryptor
          .when(() -> PSEncryptor.encryptProperty(anyString(), anyString(), any(), anyString()))
          .thenAnswer(invocation -> "ENC(" + invocation.getArgument(3) + ")");

      configs = new PSProxyConfigLoader(config.toFile()).getProxyConfigurations();
    }

    assertEquals(1, configs.size());
    assertEquals("plain-value", configs.get(0).getPassword().orElseThrow());
    String rewritten = Files.readString(config);
    assertTrue(rewritten.contains("ENC(plain-value)"), rewritten);
    assertFalse(rewritten.contains("ENC(old-cipher-value)"), rewritten);
    assertFalse(rewritten.contains("old-cipher-value"), rewritten);
  }

  @Test
  void missingPasswordElementLeavesPasswordEmpty() throws Exception {
    Path config =
        writeConfig(
            """
            <ProxyConfigurations>
              <ProxyConfig>
                <host>proxy.example.com</host>
                <port>3128</port>
                <user>alice</user>
              </ProxyConfig>
            </ProxyConfigurations>
            """);

    List<PSProxyConfig> configs = load(config);

    assertEquals(1, configs.size());
    assertEquals("proxy.example.com", configs.get(0).getHost());
    assertTrue(configs.get(0).getPassword().isEmpty());
    assertTrue(configs.get(0).getProtocols().isEmpty());
  }

  private List<PSProxyConfig> load(Path config) throws Exception {
    try (MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
      encryptor
          .when(() -> PSEncryptor.decryptProperty(anyString(), anyString(), any(), anyString()))
          .thenReturn("decrypted-secret");
      stubLegacyKeyLookup(encryptor);
      return new PSProxyConfigLoader(config.toFile()).getProxyConfigurations();
    }
  }

  private static void stubLegacyKeyLookup(MockedStatic<PSEncryptor> encryptor) throws PSEncryptionException {
    PSEncryptor instance = mock(PSEncryptor.class);
    when(instance.decryptLegacyKey(anyString())).thenReturn("");
    encryptor.when(() -> PSEncryptor.getInstance(anyString(), anyString())).thenReturn(instance);
  }

  private Path writeConfig(String xml) throws Exception {
    Path config = tempDir.resolve("proxy-config.xml");
    Files.writeString(config, xml);
    return config;
  }

  private static String threeProxiesXml() {
    return """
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
            <protocols>
              <protocol>LDAP</protocol>
            </protocols>
          </ProxyConfig>
          <ProxyConfig>
            <host>google.com</host>
            <port>1622</port>
            <user>admin2</user>
            <password encrypted="false">demo</password>
            <protocols>
              <protocol>LDAPS</protocol>
            </protocols>
          </ProxyConfig>
        </ProxyConfigurations>
        """;
  }
}
