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
package com.percussion.delivery.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mockStatic;

import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.security.PSEncryptor;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link PSDeliveryInfoLoader}) is live on the sitemanage classpath (system/business),
 * so it is restored with hermetic {@code @TempDir} config files. {@link PSEncryptor} statics are
 * stubbed so no secure-key file is read or created and plain-password re-encryption is observable
 * in the rewritten config file.
 */
class PSDeliveryInfoLoaderTest {

  @TempDir Path tempDir;

  @Test
  void nullConfigFileIsRejected() {
    assertThrows(NullPointerException.class, () -> new PSDeliveryInfoLoader(null));
  }

  @Test
  void missingConfigFileYieldsEmptyList() throws Exception {
    PSDeliveryInfoLoader loader = new PSDeliveryInfoLoader(tempDir.resolve("missing.xml").toFile());

    assertTrue(loader.getDeliveryServers().isEmpty());
  }

  @Test
  void emptyConfigYieldsEmptyList() throws Exception {
    Path config = writeConfig("<DeliveryServerConfig></DeliveryServerConfig>");

    PSDeliveryInfoLoader loader = new PSDeliveryInfoLoader(config.toFile());

    assertTrue(loader.getDeliveryServers().isEmpty());
  }

  @Test
  void malformedConfigYieldsEmptyListInsteadOfThrowing() throws Exception {
    Path config = writeConfig("<DeliveryServerConfig><DeliveryServer>");

    PSDeliveryInfoLoader loader = new PSDeliveryInfoLoader(config.toFile());

    assertTrue(loader.getDeliveryServers().isEmpty());
  }

  @Test
  void plainPasswordIsKeptInMemoryAndEncryptedInRewrittenFile() throws Exception {
    Path config =
        writeConfig(
            serverXml(
                "http://delivery.example.com/",
                "admin1",
                "demo",
                "false",
                "http://admin.example.com",
                "true",
                "PRODUCTION",
                List.of("perc-comments-services", "perc-form-processor")));

    List<PSDeliveryInfo> servers = loadWithMockedEncryptor(config);

    assertEquals(1, servers.size());
    PSDeliveryInfo info = servers.get(0);
    assertEquals("http://delivery.example.com", info.getUrl());
    assertEquals("admin1", info.getUsername().orElseThrow());
    assertEquals("demo", info.getPassword().orElseThrow());
    assertEquals("http://admin.example.com", info.getAdminUrl().orElseThrow());
    assertTrue(info.getAllowSelfSignedCertificate().orElseThrow());
    assertEquals("PRODUCTION", info.getServerType());
    assertEquals(
        List.of("perc-comments-services", "perc-form-processor"), info.getAvailableServices());

    String rewritten = Files.readString(config);
    assertTrue(rewritten.contains("ENC:demo"), rewritten);
    assertTrue(rewritten.contains("encrypted=\"true\""), rewritten);
  }

  @Test
  void encryptedPasswordIsDecryptedInMemoryAndFileLeftUntouched() throws Exception {
    String xml =
        serverXml(
            "http://delivery.example.com",
            "admin2",
            "opaque-cipher",
            "true",
            "http://admin.example.com",
            "false",
            null,
            List.of("perc-metadata-services"));
    Path config = writeConfig(xml);

    List<PSDeliveryInfo> servers = loadWithMockedEncryptor(config);

    assertEquals(1, servers.size());
    PSDeliveryInfo info = servers.get(0);
    assertEquals("admin2", info.getUsername().orElseThrow());
    assertEquals("decrypted-secret", info.getPassword().orElseThrow());
    assertFalse(info.getAllowSelfSignedCertificate().orElseThrow());
    assertEquals(wrap(xml), Files.readString(config));
  }

  @Test
  void blankUserSkipsCredentialsButKeepsServices() throws Exception {
    Path config =
        writeConfig(
            serverXml(
                "http://delivery.example.com",
                "",
                "demo",
                "false",
                "http://admin.example.com",
                "false",
                null,
                List.of("feeds")));

    List<PSDeliveryInfo> servers = loadWithMockedEncryptor(config);

    assertEquals(1, servers.size());
    PSDeliveryInfo info = servers.get(0);
    assertTrue(info.getUsername().isEmpty());
    assertTrue(info.getPassword().isEmpty());
    assertTrue(info.getAdminUrl().isEmpty());
    assertEquals("PRODUCTION", info.getServerType());
    assertEquals(List.of("feeds"), info.getAvailableServices());
  }

  @Test
  void missingAvailableServicesYieldsEmptyServices() throws Exception {
    Path config =
        writeConfig(
            serverXml(
                "http://delivery.example.com",
                "admin1",
                "demo",
                "false",
                "http://admin.example.com",
                "false",
                null,
                List.of()));

    List<PSDeliveryInfo> servers = loadWithMockedEncryptor(config);

    assertEquals(1, servers.size());
    assertTrue(servers.get(0).getAvailableServices().isEmpty());
  }

  private List<PSDeliveryInfo> loadWithMockedEncryptor(Path config) throws Exception {
    try (MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
      encryptor
          .when(() -> PSEncryptor.encryptString(anyString(), anyString()))
          .thenAnswer(invocation -> "ENC:" + invocation.getArgument(1));
      encryptor
          .when(() -> PSEncryptor.decryptProperty(anyString(), anyString(), any(), anyString()))
          .thenReturn("decrypted-secret");
      return new PSDeliveryInfoLoader(config.toFile()).getDeliveryServers();
    }
  }

  private Path writeConfig(String body) throws Exception {
    Path config = tempDir.resolve("delivery-servers.xml");
    Files.writeString(config, body.contains("<DeliveryServerConfig") ? body : wrap(body));
    return config;
  }

  private static String wrap(String serverXml) {
    return "<DeliveryServerConfig>" + serverXml + "</DeliveryServerConfig>";
  }

  private static String serverXml(
      String connectionUrl,
      String user,
      String password,
      String encrypted,
      String adminUrl,
      String allowSelfSigned,
      String serverType,
      List<String> services) {
    StringBuilder xml = new StringBuilder("<DeliveryServer>");
    if (serverType != null) {
      xml.append("<server-type>").append(serverType).append("</server-type>");
    }
    xml.append("<connection-url>").append(connectionUrl).append("</connection-url>");
    xml.append("<user>").append(user).append("</user>");
    // mkd-code-review[secrets.heuristic]: adjudicated false positive (#9202) — test fixture
    // builder emitting mock password XML from stub literals ("demo"/"opaque-cipher"); no real
    // credential material in source.
    xml.append("<password encrypted=\"").append(encrypted).append("\">").append(password).append("</password>");
    xml.append("<admin-connection-url>").append(adminUrl).append("</admin-connection-url>");
    xml.append("<allow-self-signed-certificate>")
        .append(allowSelfSigned)
        .append("</allow-self-signed-certificate>");
    if (!services.isEmpty()) {
      xml.append("<availableServices>");
      for (String service : services) {
        xml.append("<service>").append(service).append("</service>");
      }
      xml.append("</availableServices>");
    }
    return xml.append("</DeliveryServer>").toString();
  }
}
