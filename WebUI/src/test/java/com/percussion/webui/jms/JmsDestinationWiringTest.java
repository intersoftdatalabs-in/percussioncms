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
package com.percussion.webui.jms;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;

import javax.xml.parsers.DocumentBuilderFactory;

import org.junit.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Guards the JMS destination wiring in {@code beans.xml} against the
 * Artemis migration regression tracked in issue #8309.
 *
 * <p>Artemis {@code ActiveMQSession.createProducer} rejects any destination
 * that is not an {@code ActiveMQDestination} with
 * {@code InvalidDestinationException} ("Not an ActiveMQ Artemis
 * Destination"). A Spring {@code JndiObjectFactoryBean} with
 * {@code proxyInterface=jakarta.jms.Queue} injects a JDK dynamic proxy (not
 * the real {@code ActiveMQQueue} from Jetty JNDI), so every publish send
 * fails at producer creation even when the embedded broker is running.
 * The destination beans must therefore resolve to the real JNDI objects
 * (no {@code proxyInterface}), which this test enforces on the shipped
 * Spring configuration.
 */
public class JmsDestinationWiringTest
{
    private static final List<String> JMS_DESTINATION_BEANS = List.of(
            "sys_emailQueueDestination",
            "sys_notificationQueueDestination",
            "sys_publishQueueDestination");

    private static Path beansXml()
    {
        Path beans = Paths.get(System.getProperty("basedir", "."),
                "src", "main", "webapp", "WEB-INF", "config", "spring", "beans.xml");
        assertTrue("shipped Spring beans.xml must exist at " + beans, Files.isRegularFile(beans));
        return beans;
    }

    private static Document parse(Path beans) throws Exception
    {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        // The shipped beans use Spring namespaces; namespace handling is not
        // needed for the local-name free bean/property scan below. Harden
        // the parser like the neighbouring web.xml tests: no doctypes, no
        // external entities (only the checked-in beans.xml is parsed).
        factory.setNamespaceAware(false);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        return factory.newDocumentBuilder().parse(beans.toFile());
    }

    @Test
    public void jmsDestinationsMustNotUseJndiProxies() throws Exception
    {
        Document doc = parse(beansXml());
        NodeList beans = doc.getElementsByTagName("bean");
        for (String beanId : JMS_DESTINATION_BEANS)
        {
            Element bean = findBean(beans, beanId);
            if (bean == null)
                fail("expected JMS destination bean '" + beanId + "' in beans.xml");
            NodeList props = bean.getElementsByTagName("property");
            for (int i = 0; i < props.getLength(); i++)
            {
                Element prop = (Element) props.item(i);
                assertFalse(
                        "bean '" + beanId + "' must not declare proxyInterface "
                                + "(Artemis rejects JDK-proxy destinations, issue #8309)",
                        "proxyInterface".equals(prop.getAttribute("name")));
            }
        }
    }

    @Test
    public void jmsDestinationsMustResolveEagerRealObjects() throws Exception
    {
        // Removing proxyInterface requires eager lookup: Spring throws
        // IllegalStateException for lookupOnStartup=false without a
        // proxyInterface/expectedType. Jetty binds the webapp ENC before
        // Spring starts, so eager lookup is safe and fails fast when the
        // broker wiring is absent (issue #8309).
        Document doc = parse(beansXml());
        NodeList beans = doc.getElementsByTagName("bean");
        for (String beanId : JMS_DESTINATION_BEANS)
        {
            Element bean = findBean(beans, beanId);
            if (bean == null)
                fail("expected JMS destination bean '" + beanId + "' in beans.xml");
            assertProperty(bean, beanId, "lookupOnStartup", "true");
            assertProperty(bean, beanId, "cache", "true");
        }
    }

    private static Element findBean(NodeList beans, String id)
    {
        for (int i = 0; i < beans.getLength(); i++)
        {
            Element bean = (Element) beans.item(i);
            if (id.equals(bean.getAttribute("id")))
                return bean;
        }
        return null;
    }

    private static void assertProperty(Element bean, String beanId, String name, String expected)
    {
        NodeList props = bean.getElementsByTagName("property");
        for (int i = 0; i < props.getLength(); i++)
        {
            Element prop = (Element) props.item(i);
            if (name.equals(prop.getAttribute("name")))
            {
                String actual = prop.getAttribute("value");
                assertTrue("bean '" + beanId + "' property '" + name + "' must be '"
                        + expected + "' but was '" + actual + "'",
                        expected.equals(actual));
                return;
            }
        }
        fail("bean '" + beanId + "' must declare property '" + name + "'");
    }
}
