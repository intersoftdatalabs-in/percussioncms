/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
 * Adjudication (#9202): the two disabled tests kept their intent (available-service
 * lookup and per-service server usernames) but could not pass as written: the legacy
 * {@code DeliveryServerConfigTest_AvailableServices.xml} fixture lists bare service names
 * ({@code comments}, {@code indexer}, {@code forms}) that never match the
 * {@link PSDeliveryInfo#SERVICE_*} constants, and the loader needs a secure key to re-encrypt
 * plain passwords. Restored hermetically with an inline {@code @TempDir} config using the real
 * service constants and stubbed {@link PSEncryptor} statics. The stale fixture file is left
 * untouched (other suites may reference it); no un-adjudicated disabled annotation remains here.
 */
class PSDeliveryInfoServiceTest {

  @TempDir Path tempDir;

  @Test
  void findByServiceReturnsFirstMatchingProductionServer() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    assertEquals("admin1", service.findByService(PSDeliveryInfo.SERVICE_COMMENTS).getUsername().orElseThrow());
    assertEquals("admin1", service.findByService(PSDeliveryInfo.SERVICE_FORMS).getUsername().orElseThrow());
    assertEquals("admin2", service.findByService(PSDeliveryInfo.SERVICE_INDEXER).getUsername().orElseThrow());
  }

  @Test
  void findByServiceDefaultsThirdPartyServiceToLicenseType() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    PSDeliveryInfo license = service.findByService(PSDeliveryInfo.SERVICE_THIRDPARTY);

    assertNotNull(license);
    assertEquals("licadmin", license.getUsername().orElseThrow());
    assertEquals("LICENSE", license.getServerType());
  }

  @Test
  void findByServiceReturnsNullForUnknownServiceOrTypeMismatch() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    assertNull(service.findByService("no-such-service"));
    assertNull(service.findByService(PSDeliveryInfo.SERVICE_COMMENTS, "LICENSE"));
    assertNull(service.findByService(PSDeliveryInfo.SERVICE_THIRDPARTY, "PRODUCTION"));
  }

  @Test
  void findByServiceWithExplicitTypeMatchesCaseInsensitively() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    assertEquals(
        "admin2",
        service.findByService(PSDeliveryInfo.SERVICE_INDEXER, "production").getUsername().orElseThrow());
    assertEquals(
        "http://admin-two.example.com",
        service
            .findByService(PSDeliveryInfo.SERVICE_INDEXER, "PRODUCTION", "http://admin-two.example.com")
            .getAdminUrl()
            .orElseThrow());
    assertNull(
        service.findByService(
            PSDeliveryInfo.SERVICE_INDEXER, "PRODUCTION", "http://elsewhere.example.com"));
  }

  @Test
  void findAllReturnsServersInConfigOrder() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    List<PSDeliveryInfo> all = service.findAll();

    assertEquals(3, all.size());
    assertEquals("admin1", all.get(0).getUsername().orElseThrow());
    assertEquals("admin2", all.get(1).getUsername().orElseThrow());
    assertEquals("licadmin", all.get(2).getUsername().orElseThrow());
  }

  @Test
  void getAdminUrlsFiltersByTypeAndLicenseIsExcludedFromTypedLookup() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    assertEquals(
        List.of(
            "http://admin-one.example.com",
            "http://admin-two.example.com",
            "http://admin-license.example.com"),
        service.getAdminUrls(null));
    assertEquals(
        List.of("http://admin-one.example.com", "http://admin-two.example.com"),
        service.getAdminUrls("PRODUCTION"));
    assertTrue(service.getAdminUrls("license").isEmpty());
  }

  @Test
  void findBaseByServerTypeDefaultsBlankToProduction() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    assertEquals("http://delivery-one.example.com", service.findBaseByServerType(""));
    assertEquals("http://delivery-one.example.com", service.findBaseByServerType(null));
    assertEquals("http://delivery-one.example.com", service.findBaseByServerType("production"));
    assertEquals("", service.findBaseByServerType("STAGING"));
  }

  @Test
  void findBaseByServerNameMatchesAdminUrlCaseInsensitively() throws Exception {
    PSDeliveryInfoService service = serviceWithThreeServers();

    assertEquals(
        "http://delivery-two.example.com",
        service.findBaseByServerName("HTTP://ADMIN-TWO.EXAMPLE.COM"));
    assertEquals("", service.findBaseByServerName("http://missing.example.com"));
  }

  @Test
  void missingConfigFileYieldsEmptyService() throws Exception {
    PSDeliveryInfoService service = newService(tempDir.resolve("absent.xml"));

    assertTrue(service.findAll().isEmpty());
    assertNull(service.findByService(PSDeliveryInfo.SERVICE_COMMENTS));
    assertEquals(List.of(), service.getAdminUrls(null));
    assertEquals("", service.findBaseByServerType("PRODUCTION"));
  }

  @Test
  void fileConstructorRejectsNullFile() {
    assertThrows(NullPointerException.class, () -> new PSDeliveryInfoLoader(null));
    // PSDeliveryInfoService(File) delegates null rejection to the loader.
    assertThrows(NullPointerException.class, () -> new PSDeliveryInfoService((java.io.File) null));
  }

  private PSDeliveryInfoService serviceWithThreeServers() throws Exception {
    Path config = tempDir.resolve("delivery-servers.xml");
    String xml =
        "<DeliveryServerConfig>"
            + server("PRODUCTION", "http://delivery-one.example.com/", "admin1", "http://admin-one.example.com",
                List.of(PSDeliveryInfo.SERVICE_COMMENTS, PSDeliveryInfo.SERVICE_FORMS))
            + server("PRODUCTION", "http://delivery-two.example.com", "admin2", "http://admin-two.example.com",
                List.of(PSDeliveryInfo.SERVICE_INDEXER))
            + server("LICENSE", "http://delivery-license.example.com", "licadmin", "http://admin-license.example.com",
                List.of(PSDeliveryInfo.SERVICE_THIRDPARTY))
            + "</DeliveryServerConfig>";
    Files.writeString(config, xml);
    return newService(config);
  }

  private PSDeliveryInfoService newService(Path config) throws Exception {
    try (MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
      encryptor
          .when(() -> PSEncryptor.encryptString(anyString(), anyString()))
          .thenAnswer(invocation -> "ENC:" + invocation.getArgument(1));
      return new PSDeliveryInfoService(config.toFile());
    }
  }

  private static String server(
      String serverType, String connectionUrl, String user, String adminUrl, List<String> services) {
    StringBuilder xml = new StringBuilder("<DeliveryServer>");
    xml.append("<server-type>").append(serverType).append("</server-type>");
    xml.append("<connection-url>").append(connectionUrl).append("</connection-url>");
    xml.append("<user>").append(user).append("</user>");
    xml.append("<password encrypted=\"false\">demo</password>");
    xml.append("<admin-connection-url>").append(adminUrl).append("</admin-connection-url>");
    xml.append("<allow-self-signed-certificate>false</allow-self-signed-certificate>");
    xml.append("<availableServices>");
    for (String service : services) {
      xml.append("<service>").append(service).append("</service>");
    }
    return xml.append("</availableServices></DeliveryServer>").toString();
  }
}
