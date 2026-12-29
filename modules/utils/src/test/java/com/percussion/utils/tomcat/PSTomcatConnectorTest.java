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
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.utils.tomcat;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.container.IPSConnector;
import com.percussion.utils.container.PSAbstractConnector;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Element;

public class PSTomcatConnectorTest {

  @Test
  public void processProperties() {
    Map<String, String> props = new HashMap<>();
    props.put("testProp", "testValue");
    props.put("testProp2", "testValue2");
    PSAbstractConnector conn = new PSAbstractConnector.Builder().setProps(props).build();

    String result =
        conn.processPropertyReference(
                "This is the value=${testProp} and value2=${testProp2} value3=${unknownProp}")
            .get();
    System.out.println("result=" + result);
    assertEquals("This is the value=testValue and value2=testValue2 value3=${unknownProp}", result);
  }

  @Test
  @DisplayName("scheme/port ctor seeds connector without this-escape suppress")
  public void schemePortConstructorSeedsFields() {
    Path ctx = Paths.get(".");
    Map<String, String> props = new HashMap<>();
    PSTomcatConnector connector =
        new PSTomcatConnector(ctx, IPSConnector.SCHEME_HTTP, 9980, props);
    assertEquals(IPSConnector.SCHEME_HTTP, connector.getScheme());
    assertEquals(9980, connector.getPort());
  }

  /**
   * The no-arg {@code toXml()} must serialize this instance's field-updated properties —
   * port/scheme/protocol/address and pass-through attributes — not a shared static map
   * holding only a bind address (#9305).
   */
  @Test
  @DisplayName("no-arg toXml round-trips port/scheme/protocol/address (#9305)")
  public void noArgToXmlRoundTripsFullAttributes() throws Exception {
    Path ctx = Paths.get(".");
    Map<String, String> props = new HashMap<>();
    props.put(PSTomcatConnector.PROTOCOL_ATTR, "HTTP/1.1");
    props.put(PSTomcatConnector.REDIRECT_PORT_ATTR, "8443");
    props.put(PSTomcatConnector.URI_ENCODING_ATTR, "UTF-8");
    PSTomcatConnector connector =
        new PSTomcatConnector(ctx, IPSConnector.SCHEME_HTTP, 9980, props);

    // Mutate fields after construction: serialization must reflect current fields,
    // not a construction-time snapshot (the #9249 repro lost port 50010 this way).
    connector.setPort(50010);
    connector.setHostAddress("127.0.0.1");

    Element el =
        (Element)
            connector
                .toXml()
                .getElementsByTagName(PSTomcatConnector.CONNECTOR_NODE_NAME)
                .item(0);

    assertEquals("50010", el.getAttribute(PSTomcatConnector.PORT_ATTR));
    assertEquals(IPSConnector.SCHEME_HTTP, el.getAttribute("scheme"));
    assertEquals("HTTP/1.1", el.getAttribute(PSTomcatConnector.PROTOCOL_ATTR));
    assertEquals("127.0.0.1", el.getAttribute("address"));
    assertEquals("8443", el.getAttribute(PSTomcatConnector.REDIRECT_PORT_ATTR));
    assertEquals("UTF-8", el.getAttribute(PSTomcatConnector.URI_ENCODING_ATTR));

    PSTomcatConnector restored = new PSTomcatConnector(ctx, el, null);
    assertEquals(50010, restored.getPort());
    assertEquals(IPSConnector.SCHEME_HTTP, restored.getScheme());
    assertEquals("HTTP/1.1", restored.getProtocol());
    assertEquals("127.0.0.1", restored.getHostAddress());
  }

  /** SSL protocols serialize under {@code sslProtocols} and never overwrite {@code protocol}. */
  @Test
  @DisplayName("sslProtocols do not overwrite protocol attribute")
  public void sslProtocolsDoNotOverwriteProtocol() throws Exception {
    PSTomcatConnector connector =
        new PSTomcatConnector(Paths.get("."), IPSConnector.SCHEME_HTTPS, 8443, null);
    connector.setSslProtocols(Set.of("TLSv1.2", "TLSv1.3"));

    Element el =
        (Element)
            connector
                .toXml()
                .getElementsByTagName(PSTomcatConnector.CONNECTOR_NODE_NAME)
                .item(0);

    assertEquals("HTTP/1.1", el.getAttribute(PSTomcatConnector.PROTOCOL_ATTR));
    String sslProtocols = el.getAttribute("sslProtocols");
    assertTrue(sslProtocols.contains("TLSv1.2"), sslProtocols);
    assertTrue(sslProtocols.contains("TLSv1.3"), sslProtocols);

    PSTomcatConnector restored = new PSTomcatConnector(Paths.get("."), el, null);
    assertEquals(Set.of("TLSv1.2", "TLSv1.3"), restored.getSslProtocols());
    assertEquals("HTTP/1.1", restored.getProtocol());
  }

  /**
   * {@code toXml(Map)} merges caller properties over the instance properties (never replaces
   * them) and tolerates {@code null} per {@code XMLEnabled}.
   */
  @Test
  @DisplayName("toXml(Map) overlays instance properties; null serializes instance only")
  public void toXmlMapOverlaysInstanceProperties() throws Exception {
    PSTomcatConnector connector =
        new PSTomcatConnector(Paths.get("."), IPSConnector.SCHEME_HTTP, 9992, null);
    connector.setHostAddress("0.0.0.0");

    Element overlay =
        (Element)
            connector
                .toXml(Map.of(PSTomcatConnector.PORT_ATTR, "1234"))
                .getElementsByTagName(PSTomcatConnector.CONNECTOR_NODE_NAME)
                .item(0);
    assertEquals("1234", overlay.getAttribute(PSTomcatConnector.PORT_ATTR));
    assertEquals(IPSConnector.SCHEME_HTTP, overlay.getAttribute("scheme"));
    assertEquals("0.0.0.0", overlay.getAttribute("address"));

    Element instanceOnly =
        (Element)
            connector
                .toXml(null)
                .getElementsByTagName(PSTomcatConnector.CONNECTOR_NODE_NAME)
                .item(0);
    assertEquals("9992", instanceOnly.getAttribute(PSTomcatConnector.PORT_ATTR));
  }

  /** Serializing one connector must not leak another instance's (or a static seed's) values. */
  @Test
  @DisplayName("connector serialization is instance-isolated, no static bind-address seed")
  public void serializationIsInstanceIsolated() throws Exception {
    PSTomcatConnector first =
        new PSTomcatConnector(Paths.get("."), IPSConnector.SCHEME_HTTP, 10001, null);
    PSTomcatConnector second =
        new PSTomcatConnector(Paths.get("."), IPSConnector.SCHEME_HTTP, 10002, null);
    second.setHostAddress("10.0.0.2");

    Element el =
        (Element)
            first.toXml().getElementsByTagName(PSTomcatConnector.CONNECTOR_NODE_NAME).item(0);

    assertEquals("10001", el.getAttribute(PSTomcatConnector.PORT_ATTR));
    // No address was set on this instance: the retired static seed
    // (address=jboss.bind.address) must not reappear.
    assertEquals("", el.getAttribute("address"));
  }
}
