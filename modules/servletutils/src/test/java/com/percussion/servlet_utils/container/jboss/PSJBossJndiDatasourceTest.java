/*
 * Copyright (c) 2025 Intersoft Data Labs, Inc.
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

package com.percussion.servlet_utils.container.jboss;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.percussion.utils.container.jboss.PSJBossJndiDatasource;
import com.percussion.xml.PSXmlDocumentBuilder;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Test case for the {@link PSJBossJndiDatasource} class.
 *
 * <p>Restored from the legacy class-level {@code @Disabled} shell whose body was entirely
 * commented out (JUnit 3 / {@code PSTestUtils} / {@code PSServer.getContainerUtils()} era, with a
 * 7-arg constructor that no longer exists). The current contract exercised here: the 6-arg
 * constructor rejects null/blank name, driverName, driverClassName and server but allows
 * null/empty credentials; accessors are plain assignments; {@code toXml} round-trips through the
 * {@code Element} constructor; and a security domain suppresses credential serialization.
 */
public class PSJBossJndiDatasourceTest {

  private static PSJBossJndiDatasource createDatasource() {
    return new PSJBossJndiDatasource(
        "name", "jtds:sqlserver", "net.sourceforge.jtds.jdbc.Driver", "host:1433", "uid", "pwd");
  }

  private static void assertDatasourceFieldsEqual(PSJBossJndiDatasource expected, PSJBossJndiDatasource actual) {
    assertEquals(expected.getName(), actual.getName());
    assertEquals(expected.getDriverName(), actual.getDriverName());
    assertEquals(expected.getDriverClassName(), actual.getDriverClassName());
    assertEquals(expected.getServer(), actual.getServer());
    assertEquals(expected.getUserId(), actual.getUserId());
    assertEquals(expected.getPassword(), actual.getPassword());
    assertEquals(expected.getSecurityDomain(), actual.getSecurityDomain());
    assertEquals(expected.getMinConnections(), actual.getMinConnections());
    assertEquals(expected.getMaxConnections(), actual.getMaxConnections());
    assertEquals(expected.getIdleTimeout(), actual.getIdleTimeout());
  }

  @Test
  public void testCtor_StoresProperties() {
    PSJBossJndiDatasource ds = createDatasource();

    assertEquals("name", ds.getName());
    assertEquals("jtds:sqlserver", ds.getDriverName());
    assertEquals("net.sourceforge.jtds.jdbc.Driver", ds.getDriverClassName());
    assertEquals("host:1433", ds.getServer());
    assertEquals("uid", ds.getUserId());
    assertEquals("pwd", ds.getPassword());
  }

  @Test
  public void testCtor_RejectsNullOrBlankRequiredProperties() {
    // name
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource(null, "jtds:sqlserver", "classname", "server", "uid", "pwd"));
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("", "jtds:sqlserver", "classname", "server", "uid", "pwd"));
    // driverName
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("name", null, "classname", "server", "uid", "pwd"));
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("name", "", "classname", "server", "uid", "pwd"));
    // driverClassName
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("name", "jtds:sqlserver", null, "server", "uid", "pwd"));
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("name", "jtds:sqlserver", "", "server", "uid", "pwd"));
    // server
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("name", "jtds:sqlserver", "classname", null, "uid", "pwd"));
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSJBossJndiDatasource("name", "jtds:sqlserver", "classname", "", "uid", "pwd"));
  }

  @Test
  public void testCtor_AllowsNullOrEmptyCredentials() {
    PSJBossJndiDatasource emptyCreds =
        new PSJBossJndiDatasource("name", "jtds:sqlserver", "classname", "server", "", "");
    assertEquals("", emptyCreds.getUserId());
    assertEquals("", emptyCreds.getPassword());

    PSJBossJndiDatasource nullCreds =
        new PSJBossJndiDatasource("name", "jtds:sqlserver", "classname", "server", null, null);
    assertNull(nullCreds.getUserId());
    assertNull(nullCreds.getPassword());
  }

  @Test
  public void testAccessors() {
    PSJBossJndiDatasource ds = createDatasource();

    ds.setName("name2");
    assertEquals("name2", ds.getName());
    ds.setDriverName("oracle:thin");
    assertEquals("oracle:thin", ds.getDriverName());
    ds.setDriverClassName("classname2");
    assertEquals("classname2", ds.getDriverClassName());
    ds.setServer("server2");
    assertEquals("server2", ds.getServer());
    ds.setUserId("uid2");
    assertEquals("uid2", ds.getUserId());
    ds.setPassword("pwd2");
    assertEquals("pwd2", ds.getPassword());

    ds.setSecurityDomain("test");
    assertEquals("test", ds.getSecurityDomain());
    ds.setSecurityDomain(null);
    assertNull(ds.getSecurityDomain());

    ds.setMinConnections(5);
    assertEquals(5, ds.getMinConnections());
    ds.setMaxConnections(50);
    assertEquals(50, ds.getMaxConnections());
    ds.setIdleTimeout(1000);
    assertEquals(1000, ds.getIdleTimeout());
    ds.setConnectionTestQuery("select 1");
    assertEquals("select 1", ds.getConnectionTestQuery());
  }

  @Test
  public void testXmlRoundTrip() throws Exception {
    PSJBossJndiDatasource ds = createDatasource();

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSJBossJndiDatasource roundTripped = new PSJBossJndiDatasource(ds.toXml(doc));

    assertDatasourceFieldsEqual(ds, roundTripped);
    assertEquals(ds, roundTripped);
    assertEquals(ds.hashCode(), roundTripped.hashCode());
  }

  @Test
  public void testXmlRoundTrip_NullCredentials() throws Exception {
    PSJBossJndiDatasource ds =
        new PSJBossJndiDatasource(
            "name", "jtds:sqlserver", "net.sourceforge.jtds.jdbc.Driver", "host:1433", null, null);

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    Element el = ds.toXml(doc);
    PSJBossJndiDatasource roundTripped = new PSJBossJndiDatasource(el);

    assertDatasourceFieldsEqual(ds, roundTripped);
    assertEquals(ds, roundTripped);
  }

  @Test
  public void testXmlRoundTrip_SecurityDomainOmitsCredentials() throws Exception {
    PSJBossJndiDatasource ds = createDatasource();
    ds.setSecurityDomain("myDomain");

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSJBossJndiDatasource roundTripped = new PSJBossJndiDatasource(ds.toXml(doc));

    // With a security domain the container supplies credentials, so
    // toXml must not serialize userId/password; the loaded datasource
    // keeps the domain and has no credentials.
    assertEquals("myDomain", roundTripped.getSecurityDomain());
    assertNull(roundTripped.getUserId());
    assertNull(roundTripped.getPassword());
    assertNotEquals(ds.getUserId(), roundTripped.getUserId());
  }

  @Test
  public void testXmlRoundTrip_OracleDriverSpecificData() throws Exception {
    PSJBossJndiDatasource ds =
        new PSJBossJndiDatasource(
            "name", "oracle:thin", "oracle.jdbc.OracleDriver", "host:1521:orcl", "scott", "tiger");

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSJBossJndiDatasource roundTripped = new PSJBossJndiDatasource(ds.toXml(doc));

    assertDatasourceFieldsEqual(ds, roundTripped);
    assertEquals(ds, roundTripped);
  }
}
