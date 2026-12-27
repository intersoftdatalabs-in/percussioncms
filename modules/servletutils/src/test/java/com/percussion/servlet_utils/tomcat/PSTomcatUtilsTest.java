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
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.servlet_utils.tomcat;

import static com.percussion.util.PSResourceUtils.getResourcePath;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.container.IPSConnector;
import com.percussion.utils.container.PSAbstractConnector;
import com.percussion.utils.tomcat.PSTomcatConnector;
import com.percussion.utils.tools.PSBaseXmlConfigTest;
import java.io.File;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Test case for the {@link PSTomcatUtils} class. */
public class PSTomcatUtilsTest extends PSBaseXmlConfigTest {
  /** Constant for test tomcat server file */
  public static final String TEST_TOMCAT_SERVER_FILE =
      getResourcePath(
          PSTomcatUtilsTest.class,
          "/com/percussion/utils/container/AppServer/server/rx/deploy/jboss-web.deployer/server.xml");

  /**
   * Tests loading and saving tomcat connectors.
   *
   * @throws Exception if the test fails.
   */
  @Test
  public void testLoadHttpConnectors() throws Exception {
    // make copy of the configs
    File srcServerDoc = getTempXmlFile();
    File tgtServerDoc = getTempXmlFile();

    // copy source to that file
    File srcFile = new File(TEST_TOMCAT_SERVER_FILE);
    copyXmlFile(srcFile, srcServerDoc);

    // try round-trip
    List<IPSConnector> connectors = PSTomcatUtils.loadHttpConnectors(srcServerDoc);
    assertEquals(1, connectors.size());
  }

  // PSAbstractConnector/PSTomcatConnector do not override equals(), so
  // list equality is identity and can never hold across a save/load
  // round-trip (one reason this test was @Disabled). The round-trip
  // contract is field preservation, asserted here field by field.
  private void assertConnectorFieldsEqual(IPSConnector expected, IPSConnector actual) {
    assertEquals(expected.getPort(), actual.getPort(), "port");
    assertEquals(expected.getScheme(), actual.getScheme(), "scheme");
    assertEquals(expected.getHostAddress(), actual.getHostAddress(), "hostAddress");
    assertEquals(expected.getProtocol(), actual.getProtocol(), "protocol");
    assertEquals(expected.getKeystoreFile(), actual.getKeystoreFile(), "keystoreFile");
    assertEquals(expected.getKeystorePass(), actual.getKeystorePass(), "keystorePass");
    assertEquals(expected.getTruststoreFile(), actual.getTruststoreFile(), "truststoreFile");
    assertEquals(expected.getTruststorePass(), actual.getTruststorePass(), "truststorePass");
    assertEquals(expected.getCiphers(), actual.getCiphers(), "ciphers");
    assertEquals(expected.getSslProtocols(), actual.getSslProtocols(), "sslProtocols");
  }

  private void assertConnectorsEqual(List<IPSConnector> expected, List<IPSConnector> actual) {
    assertEquals(expected.size(), actual.size(), "connector count");
    for (int i = 0; i < expected.size(); i++) {
      assertConnectorFieldsEqual(expected.get(i), actual.get(i));
    }
  }

  @Test
  public void testSaveHttpConnectors() throws Exception {
    // make copy of the configs
    File srcServerDoc = getTempXmlFile();
    File tgtServerDoc = getTempXmlFile();

    // copy source to that file
    File srcFile = new File(TEST_TOMCAT_SERVER_FILE);
    copyXmlFile(srcFile, srcServerDoc);

    // try round-trip
    List<IPSConnector> connectors = PSTomcatUtils.loadHttpConnectors(srcServerDoc);
    PSTomcatUtils.saveHttpConnectors(srcServerDoc, connectors);
    List<IPSConnector> connectors1 = PSTomcatUtils.loadHttpConnectors(srcServerDoc);
    assertConnectorsEqual(connectors, connectors1);
    copyXmlFile(srcServerDoc, tgtServerDoc);
    PSTomcatUtils.saveHttpConnectors(tgtServerDoc, connectors1);
    compareXmlDocs(srcServerDoc, tgtServerDoc);

    // add a connector
    PSAbstractConnector conn = PSTomcatConnector.getBuilder().setPort(9992).build();
    connectors1.add(conn);
    PSTomcatUtils.saveHttpConnectors(tgtServerDoc, connectors1);
    List<IPSConnector> connectors2 = PSTomcatUtils.loadHttpConnectors(tgtServerDoc);
    assertConnectorsEqual(connectors1, connectors2);
    assertTrue(
        connectors2.stream().anyMatch(c -> c.getPort() == 9992),
        "Reloaded connectors should contain the added port-9992 connector");

    // remove a connector (the reloaded port-9992 instance; remove(Object)
    // relies on equals() which connectors do not override)
    connectors2.removeIf(c -> c.getPort() == 9992);
    PSTomcatUtils.saveHttpConnectors(tgtServerDoc, connectors2);
    connectors2 = PSTomcatUtils.loadHttpConnectors(tgtServerDoc);
    assertConnectorsEqual(connectors, connectors2);
    assertTrue(connectors1.size() - 1 == connectors2.size());

    // check against original doc
    compareXmlDocs(srcServerDoc, tgtServerDoc);
  }

  @Override
  protected String getFilePrefix() {
    return "server-";
  }
}
