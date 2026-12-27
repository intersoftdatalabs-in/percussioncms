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
package com.percussion.monitor.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.test.PSRestClient.RestClientException;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): restored hermetic coverage for {@link PSMonitorServiceRestClient}
 * (previously a disabled placeholder). Uses a loopback {@link HttpServer} to pin the login handshake
 * and monitor REST paths without a live CMS.
 */
class PSMonitorServiceRestTest {

  private record RecordedRequest(String method, String uri) {}

  private HttpServer server;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private final AtomicInteger getStatus = new AtomicInteger(200);
  private String baseUrl;

  @BeforeEach
  void startServer() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          requests.add(
              new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().toString()));
          exchange.getRequestBody().readAllBytes();
          boolean isGet = "GET".equals(exchange.getRequestMethod());
          int status = isGet ? getStatus.get() : 200;
          byte[] body =
              isGet && status == 200
                  ? "{\"monitor\":\"payload\"}".getBytes(StandardCharsets.UTF_8)
                  : new byte[0];
          exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
          if (body.length > 0) {
            try (OutputStream out = exchange.getResponseBody()) {
              out.write(body);
            }
          } else {
            exchange.close();
          }
        });
    server.start();
    baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
  }

  @AfterEach
  void stopServer() {
    server.stop(0);
  }

  private List<String> getPaths() {
    return requests.stream()
        .filter(r -> "GET".equals(r.method()))
        .map(RecordedRequest::uri)
        .toList();
  }

  @Test
  void getMonitorList_logsInThenGetsMonitorListPath() {
    var client = new PSMonitorServiceRestClient(baseUrl);

    String body = client.getMonitorList();

    assertEquals("{\"monitor\":\"payload\"}", body);
    assertTrue(requests.stream().anyMatch(r -> "POST".equals(r.method()) && r.uri().contains("/Rhythmyx/login")));
    assertEquals(List.of("/Rhythmyx/services/sitemanage/monitor/list"), getPaths());
  }

  @Test
  void getMonitor_getsDesignatorScopedPath() {
    var client = new PSMonitorServiceRestClient(baseUrl);

    assertEquals("{\"monitor\":\"payload\"}", client.getMonitor("Import"));

    assertEquals(List.of("/Rhythmyx/services/sitemanage/monitor/Import"), getPaths());
  }

  @Test
  void getAllMonitors_getsAllMonitorPath() {
    var client = new PSMonitorServiceRestClient(baseUrl);

    assertEquals("{\"monitor\":\"payload\"}", client.getAllMonitors());

    assertEquals(List.of("/Rhythmyx/services/sitemanage/monitor/all"), getPaths());
  }

  @Test
  void getMonitorList_httpError_isSurfacedAsRestClientException() {
    getStatus.set(500);
    var client = new PSMonitorServiceRestClient(baseUrl);

    var error = assertThrows(RestClientException.class, client::getMonitorList);

    assertTrue(error.getMessage().contains("GET request failed"));
  }
}
