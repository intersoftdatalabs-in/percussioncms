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
package com.percussion.delivery.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.delivery.client.IPSDeliveryClient.HttpMethodType;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryActionOptions;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryClientException;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.proxyconfig.data.PSProxyConfig;
import com.percussion.proxyconfig.service.IPSProxyConfigService;
import com.percussion.proxyconfig.service.PSProxyConfigServiceLocator;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavioral tests for the {@code prepare} extraction (#8471): missing delivery
 * info, GET-with-body rejection, credential copying onto outgoing headers, and
 * first-use proxy-config loading. All through public client entry points.
 */
public class PSDeliveryClientPrepareTest {

  private static PSDeliveryClient client() {
    return new PSDeliveryClient(0, 2000, 2000);
  }

  private static PSDeliveryInfo info(String url) {
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    return info;
  }

  @Test
  public void missingDeliveryInfoThrowsClientException() {
    PSDeliveryActionOptions options = new PSDeliveryActionOptions();

    PSDeliveryClientException ex =
        assertThrows(PSDeliveryClientException.class, () -> client().getString(options));

    assertEquals("Error getting info from delivery config file", ex.getMessage());
  }

  @Test
  public void getWithMessageBodyIsRejected() {
    PSDeliveryActionOptions options =
        new PSDeliveryActionOptions(
            info("http://127.0.0.1:9"), "/data/test", HttpMethodType.GET, false);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> client().getJsonObject(options, "payload"));

    assertTrue(
        ex.getMessage().contains("Attempting to execute GET method with message body"),
        ex.getMessage());
    assertTrue(ex.getMessage().contains("Body is: payload"), ex.getMessage());
  }

  @Test
  public void credentialsAreCopiedToRequestHeaders() throws Exception {
    AtomicReference<String> authorization = new AtomicReference<>();
    AtomicReference<String> tomcatUser = new AtomicReference<>();
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
          tomcatUser.set(exchange.getRequestHeaders().getFirst(PSDeliveryClient.TOMCAT_USER));
          byte[] bytes = "{}".getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
          }
          exchange.close();
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort();
      PSDeliveryInfo info = info(url);
      info.setUsername("alice");
      info.setPassword("secret");
      PSDeliveryClient client = client();
      client.setProxyConfig(new PSProxyConfig());

      assertEquals(
          "{}",
          client.getString(
              new PSDeliveryActionOptions(info, "/data/test", HttpMethodType.GET, false)));
      assertEquals("alice", tomcatUser.get());
      assertNotNull(authorization.get());
      assertTrue(authorization.get().startsWith("Basic "), authorization.get());
    } finally {
      server.stop(0);
    }
  }

  @Test
  public void proxyConfigIsLoadedFromServiceOnFirstUse() throws Exception {
    HttpServer server = startOkServer();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort();
      PSProxyConfig expected = new PSProxyConfig();
      IPSProxyConfigService service = mock(IPSProxyConfigService.class);
      when(service.findByProtocol(anyString())).thenReturn(Optional.of(expected));

      PSDeliveryClient client = client();
      try (MockedStatic<PSProxyConfigServiceLocator> locator =
          mockStatic(PSProxyConfigServiceLocator.class)) {
        locator.when(PSProxyConfigServiceLocator::getProxyConfigService).thenReturn(service);
        assertEquals(
            "{}",
            client.getString(
                new PSDeliveryActionOptions(
                    info(url), "/data/test", HttpMethodType.GET, false)));
      }
      assertSame(expected, client.getProxyConfig());
    } finally {
      server.stop(0);
    }
  }

  private static HttpServer startOkServer() throws IOException {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          byte[] bytes = "{}".getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
          }
          exchange.close();
        });
    server.start();
    return server;
  }
}
