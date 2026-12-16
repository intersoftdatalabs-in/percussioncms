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
package com.percussion.webui.jms;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;

import javax.naming.NamingException;
import javax.xml.parsers.DocumentBuilderFactory;

import org.apache.activemq.artemis.jms.client.ActiveMQQueue;
import org.junit.Test;
import org.springframework.jndi.JndiObjectFactoryBean;
import org.springframework.jndi.JndiTemplate;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Applies the JMS destination wiring from the shipped
 * {@code WEB-INF/config/spring/beans.xml} to a real Spring
 * {@code JndiObjectFactoryBean} backed by an in-memory JNDI stub holding
 * the real {@code ActiveMQQueue} objects Jetty binds (see
 * {@code WEB-INF/jetty-ee11-env.xml}).
 *
 * <p>Guards issue #8309 two ways: the parsed wiring must survive
 * {@code afterPropertiesSet()} (Spring throws
 * {@code IllegalStateException} for {@code lookupOnStartup=false} without
 * a {@code proxyInterface}/{@code expectedType}), and the resolved object
 * must be the identical real queue — never a JDK dynamic proxy, which
 * Artemis sessions reject with {@code InvalidDestinationException}.
 */
public class JmsDestinationLookupTest
{
    /** Bean id to the queue name Jetty binds for it. */
    private static final Map<String, String> BEAN_QUEUES = Map.of(
            "sys_emailQueueDestination", "PERCUSSION.EMAIL",
            "sys_notificationQueueDestination", "PERCUSSION.NOTIFICATIONS",
            "sys_publishQueueDestination", "PERCUSSION.PUBLISHING");

    @Test
    public void shippedWiringResolvesRealQueues() throws Exception
    {
        Document doc = parseBeansXml();
        NodeList beans = doc.getElementsByTagName("bean");
        for (Map.Entry<String, String> entry : BEAN_QUEUES.entrySet())
        {
            String beanId = entry.getKey();
            Element bean = findBean(beans, beanId);
            if (bean == null)
                fail("expected JMS destination bean '" + beanId + "' in beans.xml");

            Map<String, String> props = properties(bean);
            assertTrue("bean '" + beanId + "' must declare jndiName",
                    props.containsKey("jndiName"));
            assertFalse("bean '" + beanId + "' must not declare proxyInterface "
                    + "(Artemis rejects JDK-proxy destinations, issue #8309)",
                    props.containsKey("proxyInterface"));

            ActiveMQQueue real = new ActiveMQQueue(entry.getValue());
            Map<String, Object> bound = new HashMap<>();
            bound.put(props.get("jndiName"), real);
            JndiTemplate stub = new JndiTemplate()
            {
                @Override
                public Object lookup(String name) throws NamingException
                {
                    if (bound.containsKey(name))
                        return bound.get(name);
                    throw new NamingException("not bound in test stub: " + name);
                }
            };

            JndiObjectFactoryBean factory = new JndiObjectFactoryBean();
            factory.setJndiTemplate(stub);
            factory.setJndiName(props.get("jndiName"));
            factory.setLookupOnStartup(Boolean.parseBoolean(
                    props.getOrDefault("lookupOnStartup", "true")));
            factory.setCache(Boolean.parseBoolean(props.getOrDefault("cache", "true")));
            // afterPropertiesSet must not throw: with the shipped wiring
            // (eager lookup, no proxy) it takes the direct lookup path.
            factory.afterPropertiesSet();
            Object resolved = factory.getObject();
            assertSame("bean '" + beanId + "' must resolve the real JNDI queue object",
                    real, resolved);
            assertFalse("bean '" + beanId + "' must not resolve a JDK proxy",
                    Proxy.isProxyClass(resolved.getClass()));
        }
    }

    private static Document parseBeansXml() throws Exception
    {
        Path beans = Paths.get(System.getProperty("basedir", "."),
                "src", "main", "webapp", "WEB-INF", "config", "spring", "beans.xml");
        assertTrue("shipped Spring beans.xml must exist at " + beans,
                Files.isRegularFile(beans));
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(false);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        return factory.newDocumentBuilder().parse(beans.toFile());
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

    private static Map<String, String> properties(Element bean)
    {
        Map<String, String> props = new HashMap<>();
        NodeList nodes = bean.getElementsByTagName("property");
        for (int i = 0; i < nodes.getLength(); i++)
        {
            Element prop = (Element) nodes.item(i);
            props.put(prop.getAttribute("name"), prop.getAttribute("value"));
        }
        return props;
    }
}
