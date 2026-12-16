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

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.Serializable;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;

import jakarta.jms.Connection;
import jakarta.jms.ConnectionFactory;
import jakarta.jms.InvalidDestinationException;
import jakarta.jms.MessageConsumer;
import jakarta.jms.MessageProducer;
import jakarta.jms.ObjectMessage;
import jakarta.jms.Queue;
import jakarta.jms.Session;

import org.apache.activemq.artemis.api.core.TransportConfiguration;
import org.apache.activemq.artemis.core.config.Configuration;
import org.apache.activemq.artemis.core.config.impl.ConfigurationImpl;
import org.apache.activemq.artemis.core.remoting.impl.invm.InVMAcceptorFactory;
import org.apache.activemq.artemis.core.server.embedded.EmbeddedActiveMQ;
import org.apache.activemq.artemis.jms.client.ActiveMQConnectionFactory;
import org.apache.activemq.artemis.jms.client.ActiveMQQueue;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/**
 * Proves the embedded-Artemis publish path used by the CMS (issue #8309):
 * an in-VM broker with the {@code PERCUSSION.PUBLISHING} anycast address
 * accepts connections on {@code vm://0} and delivers an
 * {@code ObjectMessage} from a sender-side session to a consumer-side
 * session when the destination is the real {@code ActiveMQQueue} bound in
 * Jetty JNDI — and rejects a JDK dynamic proxy for that queue, which is
 * what Spring's {@code JndiObjectFactoryBean} injects while
 * {@code proxyInterface} is configured.
 *
 * <p>The broker here is configured programmatically (persistence disabled,
 * no journal files) so the test stays hermetic; the shipped
 * {@code broker.xml} carries the same in-VM acceptor and anycast address.
 */
public class EmbeddedArtemisInVmTest
{
    private static final String PUBLISH_ADDRESS = "PERCUSSION.PUBLISHING";

    private EmbeddedActiveMQ broker;

    @Before
    public void startBroker() throws Exception
    {
        // Programmatic twin of the shipped broker.xml: in-VM acceptor with
        // server-id 0, persistence disabled (no journal files, hermetic),
        // security disabled, addresses/queues auto-created on demand (the
        // shipped file sets auto-create-addresses/queues=true).
        Configuration config = new ConfigurationImpl();
        config.setPersistenceEnabled(false);
        config.setSecurityEnabled(false);
        Map<String, Object> acceptorParams = new HashMap<>();
        acceptorParams.put("server-id", 0);
        config.addAcceptorConfiguration(new TransportConfiguration(
                InVMAcceptorFactory.class.getName(), acceptorParams));

        broker = new EmbeddedActiveMQ();
        broker.setConfiguration(config);
        broker.start();
        assertTrue("embedded broker must be live", broker.getActiveMQServer().isActive());
    }

    @After
    public void stopBroker() throws Exception
    {
        if (broker != null)
            broker.stop();
    }

    @Test
    public void realQueueDeliversObjectMessageOverVm() throws Exception
    {
        Map<String, String> payload = new HashMap<>();
        payload.put("contentId", "123");
        payload.put("edition", "BADLOCAL_FULL");

        try (ActiveMQConnectionFactory factory = new ActiveMQConnectionFactory("vm://0"))
        {
            Queue queue = new ActiveMQQueue(PUBLISH_ADDRESS);
            try (Connection sendConn = factory.createConnection();
                 Connection receiveConn = factory.createConnection())
            {
                Session sendSession = sendConn.createSession(false, Session.AUTO_ACKNOWLEDGE);
                Session receiveSession = receiveConn.createSession(false, Session.AUTO_ACKNOWLEDGE);
                MessageConsumer consumer = receiveSession.createConsumer(queue);
                receiveConn.start();
                sendConn.start();

                MessageProducer producer = sendSession.createProducer(queue);
                ObjectMessage message = sendSession.createObjectMessage();
                message.setObject((Serializable) payload);
                producer.send(message);

                ObjectMessage received = (ObjectMessage) consumer.receive(10_000);
                assertNotNull("message must be delivered over vm://0", received);
                assertEquals(payload, received.getObject());
            }
        }
    }

    @Test
    public void jdkProxyQueueIsRejectedByArtemis() throws Exception
    {
        // What JndiObjectFactoryBean injects while proxyInterface is set:
        // a JDK proxy implementing only jakarta.jms.Queue.
        ActiveMQQueue real = new ActiveMQQueue(PUBLISH_ADDRESS);
        Queue proxy = (Queue) Proxy.newProxyInstance(
                getClass().getClassLoader(),
                new Class<?>[] { Queue.class },
                (p, method, margs) -> {
                    if ("toString".equals(method.getName())
                            && (margs == null || margs.length == 0))
                        return real.toString();
                    return method.invoke(real, margs);
                });

        try (ActiveMQConnectionFactory factory = new ActiveMQConnectionFactory("vm://0");
             Connection conn = factory.createConnection())
        {
            Session session = conn.createSession(false, Session.AUTO_ACKNOWLEDGE);
            conn.start();
            try
            {
                session.createProducer(proxy);
                fail("Artemis must reject a JDK-proxy destination (issue #8309)");
            }
            catch (InvalidDestinationException expected)
            {
                assertTrue(expected.getMessage() != null
                        && expected.getMessage().contains("Not an ActiveMQ Artemis Destination"));
            }
        }
    }

    @Test
    public void connectorFactoryResolvesInVm() throws Exception
    {
        // The vm:// URL must resolve to in-VM transport, never TCP: a fresh
        // install has no TCP acceptor configured.
        try (ActiveMQConnectionFactory factory = new ActiveMQConnectionFactory("vm://0"))
        {
            assertNotNull(factory.getServerLocator());
            assertTrue("vm:// must resolve at least one transport",
                    factory.getServerLocator().getStaticTransportConfigurations().length > 0);
            String transportFactory = factory.getServerLocator()
                    .getStaticTransportConfigurations()[0].getFactoryClassName();
            assertTrue("vm:// must stay in-VM (no TCP transport): " + transportFactory,
                    transportFactory.contains("InVM"));
        }
    }
}
