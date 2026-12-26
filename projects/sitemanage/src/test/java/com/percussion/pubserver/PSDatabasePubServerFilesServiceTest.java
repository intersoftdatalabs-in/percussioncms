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
package com.percussion.pubserver;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pubserver.data.PSDatabasePubServer;
import com.percussion.services.pubserver.data.PSDatabasePubServer.DriverType;
import com.percussion.services.pubserver.impl.PSDatabasePubServerFilesService;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link PSDatabasePubServerFilesService}) is live on the sitemanage classpath
 * (system/services). Only its hermetic surface is restored here: modified-server tracking, JNDI
 * name derivation, save-time name validation (which runs before any container/file access), the
 * driver-availability map, and the connection-test error path against a refused loopback port.
 * Container-backed datasource listing/saving is deliberately not exercised (no Spring/JNDI
 * container in a unit test).
 */
class PSDatabasePubServerFilesServiceTest {

  @Test
  void modifiedServerTrackingIsPerSiteAndCaseInsensitive() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();

    assertFalse(service.isServerModified(42L, "MyServer"));

    service.addModifiedServer(42L, "MyServer");

    assertTrue(service.isServerModified(42L, "myserver"));
    assertTrue(service.isServerModified(42L, "MYSERVER"));
    assertFalse(service.isServerModified(42L, "OtherServer"));
    assertFalse(service.isServerModified(43L, "MyServer"));
  }

  @Test
  void addingSameModifiedServerTwiceStaysModified() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();

    service.addModifiedServer(7L, "prod");
    service.addModifiedServer(7L, "PROD");

    assertTrue(service.isServerModified(7L, "Prod"));
  }

  @Test
  void jndiNameAppendsSiteIdWhenPresent() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();
    PSDatabasePubServer server = new PSDatabasePubServer();
    server.setName("MyServer");
    server.setSiteId(42L);

    assertEquals("jdbc/MyServer_-_42", service.getJndiDsName(server));
  }

  @Test
  void jndiNameIsBareNameWithoutSiteId() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();
    PSDatabasePubServer server = new PSDatabasePubServer();
    server.setName("MyServer");

    assertEquals("jdbc/MyServer", service.getJndiDsName(server));
  }

  @Test
  void jndiNameRejectsNullServer() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();

    assertThrows(NullPointerException.class, () -> service.getJndiDsName(null));
  }

  @Test
  void saveRejectsNullServer() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();

    assertThrows(NullPointerException.class, () -> service.saveDatabasePubServer(null));
  }

  @Test
  void saveRejectsBlankNameBeforeTouchingContainer() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();
    PSDatabasePubServer server = new PSDatabasePubServer();
    server.setName("   ");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> service.saveDatabasePubServer(server));

    assertEquals("Publish server name cannot be blank.", ex.getMessage());
  }

  @Test
  void saveRejectsNameWithSpaceBeforeTouchingContainer() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();
    PSDatabasePubServer server = new PSDatabasePubServer();
    server.setName("My Server");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> service.saveDatabasePubServer(server));

    assertEquals("Publish server name cannot have space.", ex.getMessage());
  }

  @Test
  void availableDriversCoversEveryDriverType() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();

    Map<String, Boolean> drivers = service.getAvailableDrivers();

    assertEquals(Set.of("ORACLE", "MYSQL", "MYSQL8", "MSSQL"), drivers.keySet());
    assertEquals(DriverType.values().length, drivers.size());
    drivers.values().forEach(value -> assertNotNull(value));
  }

  @Test
  void connectionTestAgainstRefusedLoopbackPortReturnsErrorMessage() {
    PSDatabasePubServerFilesService service = new PSDatabasePubServerFilesService();
    PSDatabasePubServer server = new PSDatabasePubServer();
    server.setName("local");
    server.setDriverType(DriverType.ORACLE);
    server.setServer("127.0.0.1");
    server.setPort(1);
    server.setOracleSid("XE");
    server.setUserName("nobody");
    server.setPassword("unused");

    String error = service.testDatabasePubServer(server);

    // Either the Oracle driver class is absent (Class.forName fails) or the loopback
    // connect is refused; both paths return a non-blank error instead of throwing.
    assertNotNull(error);
    assertFalse(error.isBlank());
  }
}
