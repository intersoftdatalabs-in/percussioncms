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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.dao.PSSerializerUtils;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUTs ({@link DeliveryServerConfig}, {@link DeliveryServer}) are live JAXB beans on the
 * sitemanage classpath (system/business), so they are restored as hermetic bean + unmarshal
 * tests using inline XML (no resource files, no live server).
 */
class DeliveryServerConfigTest {

  @Test
  void deliveryServerListIsLiveAndInitiallyEmpty() {
    DeliveryServerConfig config = new DeliveryServerConfig();

    assertTrue(config.getDeliveryServer().isEmpty());
    DeliveryServer server = new DeliveryServer();
    config.getDeliveryServer().add(server);

    assertSame(config.getDeliveryServer(), config.getDeliveryServer());
    assertEquals(List.of(server), config.getDeliveryServer());
  }

  @Test
  void connectionUrlsChopSingleTrailingSlash() {
    DeliveryServer server = new DeliveryServer();
    server.setConnectionUrl("http://localhost:9992/");
    server.setAdminConnectionUrl("https://localhost:8080/");

    assertEquals("http://localhost:9992", server.getConnectionUrl());
    assertEquals("https://localhost:8080", server.getAdminConnectionUrl());
  }

  @Test
  void connectionUrlWithoutTrailingSlashIsUnchangedAndNullIsNull() {
    DeliveryServer server = new DeliveryServer();
    server.setConnectionUrl("http://localhost:9992");
    server.setAdminConnectionUrl(null);

    assertEquals("http://localhost:9992", server.getConnectionUrl());
    assertNull(server.getAdminConnectionUrl());
    assertNull(new DeliveryServer().getConnectionUrl());
  }

  @Test
  void passwordDefaultsToUnencryptedAndRoundTrips() {
    DeliveryServer.Password password = new DeliveryServer.Password();

    assertFalse(password.isEncrypted());
    password.setValue("demo");
    password.setEncrypted(Boolean.TRUE);

    assertEquals("demo", password.getValue());
    assertTrue(password.isEncrypted());
  }

  @Test
  void availableServicesListIsLive() {
    DeliveryServer server = new DeliveryServer();

    assertTrue(server.getAvailableServices().isEmpty());
    server.getAvailableServices().add(services("perc-form-processor", "feeds"));

    assertEquals(1, server.getAvailableServices().size());
    assertEquals(
        List.of("perc-form-processor", "feeds"), server.getAvailableServices().get(0).getService());
  }

  @Test
  void unmarshalReadsServersInDocumentOrder() throws Exception {
    String xml =
        """
        <DeliveryServerConfig>
          <DeliveryServer>
            <connection-url>http://localhost:9992/</connection-url>
            <user>admin1</user>
            <password encrypted="false">demo</password>
            <admin-connection-url>http://localhost:9992</admin-connection-url>
            <allow-self-signed-certificate>true</allow-self-signed-certificate>
            <availableServices>
              <service>perc-form-processor</service>
              <service>feeds</service>
            </availableServices>
          </DeliveryServer>
          <DeliveryServer>
            <server-type>LICENSE</server-type>
            <connection-url>http://localhost:8080</connection-url>
            <user>admin2</user>
            <password encrypted="true">opaque</password>
            <admin-connection-url>https://localhost:8080</admin-connection-url>
            <allow-self-signed-certificate>false</allow-self-signed-certificate>
          </DeliveryServer>
        </DeliveryServerConfig>
        """;

    DeliveryServerConfig config =
        PSSerializerUtils.unmarshalWithValidation(
            new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)), DeliveryServerConfig.class);

    assertEquals(2, config.getDeliveryServer().size());
    DeliveryServer first = config.getDeliveryServer().get(0);
    assertEquals("http://localhost:9992", first.getConnectionUrl());
    assertEquals("admin1", first.getUser());
    assertEquals("demo", first.getPassword().getValue());
    assertFalse(first.getPassword().isEncrypted());
    assertTrue(first.getAllowSelfSignedCertificate());
    assertEquals(
        List.of("perc-form-processor", "feeds"), first.getAvailableServices().get(0).getService());

    DeliveryServer second = config.getDeliveryServer().get(1);
    assertEquals("LICENSE", second.getServerType());
    assertEquals("admin2", second.getUser());
    assertTrue(second.getPassword().isEncrypted());
    assertTrue(second.getAvailableServices().isEmpty());
  }

  @Test
  void unmarshalEmptyConfigYieldsEmptyServers() throws Exception {
    DeliveryServerConfig config =
        PSSerializerUtils.unmarshalWithValidation(
            new ByteArrayInputStream(
                "<DeliveryServerConfig></DeliveryServerConfig>".getBytes(StandardCharsets.UTF_8)),
            DeliveryServerConfig.class);

    assertTrue(config.getDeliveryServer().isEmpty());
  }

  private static DeliveryServer.AvailableServices services(String... names) {
    DeliveryServer.AvailableServices services = new DeliveryServer.AvailableServices();
    services.getService().addAll(List.of(names));
    return services;
  }
}
