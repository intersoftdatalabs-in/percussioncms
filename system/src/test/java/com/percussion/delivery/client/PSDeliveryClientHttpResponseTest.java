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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.delivery.client.IPSDeliveryClient.HttpMethodType;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryActionOptions;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryClientException;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.proxyconfig.data.PSProxyConfig;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/**
 * HTTP response-mapping behavior for {@link PSDeliveryClient} (#8460): a loopback server exercises
 * the completed-response paths of the refactored {@code executeHttpRequest} helpers (success body,
 * 204 no-content, 401 authentication message, non-401 execution error, and offline-state reset).
 */
public class PSDeliveryClientHttpResponseTest {

  private static HttpServer startServer(int status, String body) throws IOException {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          if (status == 204) {
            exchange.sendResponseHeaders(status, -1);
          } else {
            exchange.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
              out.write(bytes);
            }
          }
          exchange.close();
        });
    server.start();
    return server;
  }

  private static PSDeliveryClient client() {
    PSDeliveryClient client = new PSDeliveryClient(0, 2000, 2000);
    // Bypass the Spring proxy-config locator (no application context in unit tests);
    // an empty config means "no proxy", the production default shape.
    client.setProxyConfig(new PSProxyConfig());
    return client;
  }

  private static PSDeliveryActionOptions getOptions(HttpServer server) {
    String url = "http://127.0.0.1:" + server.getAddress().getPort();
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    return new PSDeliveryActionOptions(info, "/data/test", HttpMethodType.GET, false);
  }

  @Test
  public void successfulResponseReturnsBody() throws Exception {
    HttpServer server = startServer(200, "{\"ok\":true}");
    try {
      assertEquals("{\"ok\":true}", client().getString(getOptions(server)));
    } finally {
      server.stop(0);
    }
  }

  @Test
  public void noContentStatusReturnsEmptyBody() throws Exception {
    HttpServer server = startServer(204, "");
    try {
      assertEquals("", client().getString(getOptions(server)));
    } finally {
      server.stop(0);
    }
  }

  @Test
  public void unauthorizedStatusReportsAuthenticationErrorWithSnippet() throws Exception {
    HttpServer server = startServer(401, "denied body");
    try {
      PSDeliveryClientException ex =
          assertThrows(
              PSDeliveryClientException.class, () -> client().getString(getOptions(server)));

      assertTrue(
          ex.getMessage().contains("Authentication error. Check user and password"),
          "expected 401 authentication message, got: " + ex.getMessage());
      assertTrue(ex.getMessage().contains("(HTTP 401): denied body"), ex.getMessage());
      assertEquals(401, ex.getStatusCode());
    } finally {
      server.stop(0);
    }
  }

  @Test
  public void unauthorizedStatusWithoutBodyOmitsSnippetSuffix() throws Exception {
    HttpServer server = startServer(401, "");
    try {
      PSDeliveryClientException ex =
          assertThrows(
              PSDeliveryClientException.class, () -> client().getString(getOptions(server)));

      assertTrue(ex.getMessage().endsWith("(HTTP 401)"), ex.getMessage());
      assertEquals(401, ex.getStatusCode());
    } finally {
      server.stop(0);
    }
  }

  @Test
  public void serverErrorStatusReportsExecutionErrorAndResetsOfflineState() throws Exception {
    HttpServer server = startServer(500, "boom");
    try {
      PSDeliveryClient client = client();
      client.setFailureCount(7);
      client.setOffline(true);

      PSDeliveryClientException ex =
          assertThrows(
              PSDeliveryClientException.class, () -> client.getString(getOptions(server)));

      assertTrue(
          ex.getMessage().contains("Error when executing method : GET"), ex.getMessage());
      assertTrue(ex.getMessage().contains("(HTTP 500): boom"), ex.getMessage());
      assertEquals(500, ex.getStatusCode());
      assertEquals(0, client.getFailureCount());
      assertFalse(client.isOffline());
    } finally {
      server.stop(0);
    }
  }
}
