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
package com.percussion.user.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): the disabled placeholder never exercised the user REST client. Restored as
 * hermetic tests of {@link PSUserServiceRestClient} (default path, path override, unsupported
 * admin/design checks, and loopback DELETE path construction, including clearHomepageOverride which
 * previously double-prefixed the delete path).
 */
class PSUserServiceRestTest {

  private record RecordedRequest(String method, String uri) {}

  private HttpServer server;
  private String baseUrl;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();

  @BeforeEach
  void startServer() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          requests.add(
              new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().toString()));
          byte[] payload = "deleted".getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, payload.length);
          try (var out = exchange.getResponseBody()) {
            out.write(payload);
          }
        });
    server.start();
    baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
  }

  @AfterEach
  void stopServer() {
    server.stop(0);
  }

  private PSUserServiceRestClient client() {
    var client = new PSUserServiceRestClient();
    client.setUrl(baseUrl);
    return client;
  }

  @Test
  void defaultPath_andPathOverride_roundTrip() {
    var client = client();

    assertEquals("/Rhythmyx/services/user/user", client.getPath());

    client.setPath("/custom/user");

    assertEquals("/custom/user", client.getPath());
  }

  @Test
  void isAdminUserAndIsDesignUser_areUnsupported() {
    var client = client();

    var adminError =
        assertThrows(UnsupportedOperationException.class, () -> client.isAdminUser("Admin"));
    assertTrue(adminError.getMessage().contains("Admin role"));
    var designError =
        assertThrows(UnsupportedOperationException.class, () -> client.isDesignUser("designer1"));
    assertTrue(designError.getMessage().contains("Design role"));
  }

  @Test
  void delete_requestsUserDeletePath() {
    var client = client();

    client.delete("bob");

    assertEquals(1, requests.size());
    assertEquals("DELETE", requests.get(0).method());
    assertEquals("/Rhythmyx/services/user/user/delete/bob", requests.get(0).uri());
  }

  @Test
  void clearHomepageOverride_requestsHomepageDeletePath() throws Exception {
    var client = client();

    client.clearHomepageOverride("bob");

    assertEquals(1, requests.size());
    assertEquals("DELETE", requests.get(0).method());
    assertEquals("/Rhythmyx/services/user/user/homepage/bob", requests.get(0).uri());
  }
}
