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
package com.percussion.delivery.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.delivery.client.IPSDeliveryClient.HttpMethodType;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryActionOptions;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.proxyconfig.data.PSProxyConfig;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link PSDeliveryClient}) is live on the sitemanage classpath (system/business) and
 * already has dedicated suites under system/src/test; this restoration covers the gaps those
 * suites do not pin from the sitemanage side: constructor argument validation, the
 * license-override header, {@code close()} being a no-op for the JDK client, the proxy-config
 * accessor round-trip, and CSRF-token HEAD retrieval. All HTTP is loopback {@link HttpServer} on
 * an ephemeral 127.0.0.1 port; the proxy config is preset so no service locator is consulted.
 */
class PSDeliveryClientTests {

  @Test
  void negativeRetryCountIsRejected() {
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> new PSDeliveryClient(-1, 1000, 1000));

    assertEquals("retryCount must not be < 0.", ex.getMessage());
  }

  @Test
  void negativeConnectionTimeoutIsRejected() {
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> new PSDeliveryClient(0, -1, 1000));

    assertEquals("connectionTimeout must not be < 0.", ex.getMessage());
  }

  @Test
  void negativeOperationTimeoutIsRejected() {
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> new PSDeliveryClient(0, 1000, -1));

    assertEquals("operationTimeout must not be < 0.", ex.getMessage());
  }

  @Test
  void zeroTimeoutsAndRetriesAreAccepted() {
    // Boundary values are valid; construction must not throw.
    new PSDeliveryClient(0, 0, 0);
    new PSDeliveryClient();
  }

  @Test
  void freshClientStartsOnlineWithNoFailuresAndNoProxyConfig() {
    PSDeliveryClient client = new PSDeliveryClient();

    assertFalse(client.isOffline());
    assertEquals(0, client.getFailureCount());
    assertFalse(client.isQuietTransportFailures());
    assertNull(client.getProxyConfig());
  }

  @Test
  void offlineFailureCountAndQuietModeRoundTrip() {
    PSDeliveryClient client = new PSDeliveryClient();

    client.setOffline(true);
    client.setFailureCount(7);
    client.setQuietTransportFailures(true);

    assertTrue(client.isOffline());
    assertEquals(7, client.getFailureCount());
    assertTrue(client.isQuietTransportFailures());
  }

  @Test
  void proxyConfigSetterRoundTripsSameInstance() {
    PSDeliveryClient client = new PSDeliveryClient();
    PSProxyConfig proxyConfig = new PSProxyConfig();
    proxyConfig.setHost("proxy.example.com");

    client.setProxyConfig(proxyConfig);

    assertSame(proxyConfig, client.getProxyConfig());
    assertEquals("proxy.example.com", client.getProxyConfig().getHost());
  }

  @Test
  void licenseOverrideHeaderIsSentWhenSetAndAbsentWhenBlank() throws Exception {
    AtomicReference<String> licenseHeader = new AtomicReference<>();
    HttpServer server = startServer(exchange -> licenseHeader.set(exchange.getRequestHeaders().getFirst(PSDeliveryClient.LICENSE_OVERRIDE_HEADER)));
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort();
      PSDeliveryActionOptions options =
          new PSDeliveryActionOptions(info(url), "/data/test", HttpMethodType.GET, false);

      PSDeliveryClient overriding = client();
      overriding.setLicenseOverride("LIC-123");
      assertEquals("{}", overriding.getString(options));
      assertEquals("LIC-123", licenseHeader.get());

      licenseHeader.set("unset");
      PSDeliveryClient plain = client();
      assertEquals("{}", plain.getString(options));
      assertNull(licenseHeader.get());
    } finally {
      server.stop(0);
    }
  }

  @Test
  void closeIsNoOpAndClientStaysUsable() throws Exception {
    HttpServer server = startServer(exchange -> {});
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort();
      PSDeliveryClient client = client();

      client.close();
      client.close();

      assertEquals(
          "{}",
          client.getString(
              new PSDeliveryActionOptions(info(url), "/data/test", HttpMethodType.GET, false)));
    } finally {
      server.stop(0);
    }
  }

  @Test
  void csrfTokenIssuesHeadRequestAndReturnsResponseHeaders() throws Exception {
    AtomicReference<String> method = new AtomicReference<>();
    HttpServer server =
        HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          method.set(exchange.getRequestMethod());
          exchange.getResponseHeaders().set("X-CSRF-Token", "token-42");
          exchange.sendResponseHeaders(200, -1);
          exchange.close();
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort();

      var headers =
          client()
              .getCsrfToken(
                  new PSDeliveryActionOptions(info(url), "/data/test", HttpMethodType.GET, false));

      assertEquals("HEAD", method.get());
      assertEquals("token-42", headers.firstValue("X-CSRF-Token").orElseThrow());
    } finally {
      server.stop(0);
    }
  }

  private static PSDeliveryClient client() {
    PSDeliveryClient client = new PSDeliveryClient(0, 2000, 2000);
    client.setProxyConfig(new PSProxyConfig());
    return client;
  }

  private static PSDeliveryInfo info(String url) {
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    return info;
  }

  private interface ExchangeHandler {
    void handle(com.sun.net.httpserver.HttpExchange exchange) throws java.io.IOException;
  }

  private static HttpServer startServer(ExchangeHandler handler) throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          handler.handle(exchange);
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
