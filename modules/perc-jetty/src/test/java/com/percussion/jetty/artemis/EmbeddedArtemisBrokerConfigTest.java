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

package com.percussion.jetty.artemis;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * #8319: the shipped embedded-Artemis broker configuration must stay non-durable and in-VM.
 *
 * <p>Every CMS JMS sender is non-persistent and the addresses are declared here, so enabling the
 * journal buys no durability while breaking broker startup on JDK 25 (Netty {@code
 * CleanerJava25} cannot release NIO journal buffers) and arming the FileStoreMonitor that blocks
 * producers forever on a full filesystem.
 */
class EmbeddedArtemisBrokerConfigTest {

  private static final String CORE_NS = "urn:activemq:core";

  private static final Path RELATIVE_FROM_MODULE =
      Path.of("src", "main", "jetty", "defaults", "etc", "artemis", "broker.xml");

  private static final Path RELATIVE_FROM_REPO_ROOT =
      Path.of("modules", "perc-jetty").resolve(RELATIVE_FROM_MODULE);

  private static Document brokerConfig;

  /** Resolve broker.xml whether surefire CWD is the module dir or the repo root. */
  private static Path resolveBrokerXml() {
    Path cwd = Path.of("").toAbsolutePath().normalize();
    Path[] candidates =
        new Path[] {
          cwd.resolve(RELATIVE_FROM_MODULE),
          cwd.resolve(RELATIVE_FROM_REPO_ROOT),
          cwd.getParent() != null ? cwd.getParent().resolve(RELATIVE_FROM_REPO_ROOT) : null,
        };
    for (Path c : candidates) {
      if (c != null && Files.isRegularFile(c)) {
        return c.normalize();
      }
    }
    return cwd.resolve(RELATIVE_FROM_MODULE);
  }

  @BeforeAll
  static void loadConfig() throws Exception {
    Path brokerXml = resolveBrokerXml();
    assertTrue(
        Files.isRegularFile(brokerXml),
        () ->
            "Missing embedded Artemis broker.xml (tried module- and repo-relative paths from "
                + Path.of("").toAbsolutePath()
                + ")");
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    factory.setExpandEntityReferences(false);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (InputStream in = Files.newInputStream(brokerXml)) {
      brokerConfig = factory.newDocumentBuilder().parse(in);
    }
  }

  private static String coreText(String element) {
    NodeList nodes = brokerConfig.getElementsByTagNameNS(CORE_NS, element);
    assertEquals(1, nodes.getLength(), "broker.xml must declare exactly one <" + element + ">");
    Element el = (Element) nodes.item(0);
    return el.getTextContent() == null ? "" : el.getTextContent().trim();
  }

  /** The journal must stay disabled: it is not durable state the CMS needs (#8319). */
  @Test
  void persistenceIsDisabled() {
    assertEquals(
        "false",
        coreText("persistence-enabled"),
        "broker.xml must keep persistence disabled: all CMS JMS traffic is NON_PERSISTENT and"
            + " the NIO journal cannot be released on JDK 25 (restart aborts the broker)");
  }

  /** The in-VM acceptor is the only transport the CMS clients use. */
  @Test
  void inVmAcceptorIsDeclared() {
    NodeList acceptors = brokerConfig.getElementsByTagNameNS(CORE_NS, "acceptor");
    assertTrue(acceptors.getLength() >= 1, "broker.xml must declare at least one acceptor");
    boolean found = false;
    for (int i = 0; i < acceptors.getLength(); i++) {
      Element acceptor = (Element) acceptors.item(i);
      if ("vm://0".equals(acceptor.getTextContent().trim())) {
        found = true;
      }
    }
    assertTrue(found, "broker.xml must declare the in-VM acceptor vm://0");
  }

  /** Every CMS queue address must be declared, since persistence no longer records them. */
  @Test
  void cmsAnycastAddressesAreDeclared() {
    NodeList addresses = brokerConfig.getElementsByTagNameNS(CORE_NS, "address");
    for (String name :
        new String[] {"PERCUSSION.PUBLISHING", "PERCUSSION.NOTIFICATIONS", "PERCUSSION.EMAIL"}) {
      boolean found = false;
      for (int i = 0; i < addresses.getLength(); i++) {
        Element address = (Element) addresses.item(i);
        if (name.equals(address.getAttribute("name"))) {
          found = true;
          NodeList anycasts = address.getElementsByTagNameNS(CORE_NS, "anycast");
          assertTrue(
              anycasts.getLength() >= 1, "address " + name + " must declare an <anycast>");
          NodeList queues = ((Element) anycasts.item(0)).getElementsByTagNameNS(CORE_NS, "queue");
          assertTrue(
              queues.getLength() >= 1,
              "address " + name + " must declare an anycast queue (persistence is disabled)");
          assertEquals(
              name,
              ((Element) queues.item(0)).getAttribute("name"),
              "anycast queue on " + name + " should carry the address name");
          break;
        }
      }
      assertTrue(found, "broker.xml must declare address " + name);
    }
  }

  /** Sanity: the configuration root parses as the Artemis core configuration. */
  @Test
  void configurationRootIsArtemisCore() {
    assertNotNull(brokerConfig.getDocumentElement(), "broker.xml must have a root element");
    assertEquals(
        "configuration",
        brokerConfig.getDocumentElement().getLocalName(),
        "broker.xml root must be <configuration>");
    if (brokerConfig.getElementsByTagNameNS(CORE_NS, "core").getLength() != 1) {
      fail("broker.xml must contain exactly one <core> element in " + CORE_NS);
    }
  }
}
