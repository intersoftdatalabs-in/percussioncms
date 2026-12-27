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
package com.percussion.dashboardmanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.percussion.dashboardmanagement.data.PSGadget;
import com.percussion.dashboardmanagement.service.impl.PSGadgetUserService;
import com.percussion.share.test.PSDataServiceRestClient;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): replaces the two class/method disabled live-server integration tests with
 * hermetic coverage of the production {@link PSGadgetUserService} stub and the loopback REST client
 * path for per-user gadget lookup.
 */
public class PSGadgetUserServiceTest {

  private record RecordedRequest(String method, String uri) {}

  private HttpServer server;
  private String baseUrl;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private volatile String responseBody = "";

  @BeforeEach
  void startServer() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          requests.add(
              new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().toString()));
          byte[] payload = responseBody.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, payload.length == 0 ? -1 : payload.length);
          if (payload.length > 0) {
            try (OutputStream out = exchange.getResponseBody()) {
              out.write(payload);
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

  @Test
  public void findAll_returnsAlexGadgetsWithLayoutPositions() throws Exception {
    var service = new PSGadgetUserService();

    List<PSGadget> gadgets = service.findAll("alex");

    assertEquals(3, gadgets.size());
    assertEquals("http://www.google.com/ig/modules/horoscope.xml", gadgets.get(0).getUrl());
    assertEquals(0, gadgets.get(0).getCol());
    assertEquals(0, gadgets.get(0).getRow());
    assertEquals(0, gadgets.get(1).getCol());
    assertEquals(1, gadgets.get(1).getRow());
    assertEquals(1, gadgets.get(2).getCol());
    assertEquals(0, gadgets.get(2).getRow());
    assertEquals(3, service.findAll().size());
  }

  @Test
  public void loadFindAndSave_returnGadgetInstances() throws Exception {
    var service = new PSGadgetUserService();
    var input = new PSGadget();

    assertNotNull(service.load("id"));
    assertNotNull(service.find("alex"));
    PSGadget saved = service.save("bob", input);
    assertNotNull(saved);
    assertNotSame(input, saved);
    assertNotNull(service.save(input));
  }

  @Test
  public void deleteOverloads_areNoOpsAndValidateIsUnsupported() {
    var service = new PSGadgetUserService();

    assertDoesNotThrow(() -> service.delete("alex", "id"));
    assertDoesNotThrow(() -> service.delete("id"));
    assertThrows(UnsupportedOperationException.class, () -> service.validate(new PSGadget()));
  }

  @Test
  public void testFindAll_requestsPerUserGadgetPathAndParsesChildren() throws Exception {
    responseBody =
        "<gadgets>"
            + "<gadget><url>horoscope</url><col>0</col><row>0</row></gadget>"
            + "<gadget><url>todo</url><col>0</col><row>1</row></gadget>"
            + "</gadgets>";
    var restClient = new GadgetRestClient(baseUrl);

    List<PSGadget> gadgets = restClient.findAll("alex");

    assertEquals(2, gadgets.size());
    assertEquals("/Rhythmyx/services/dashboardmanagement/gadgetuser/alex", requests.get(0).uri());
  }

  public static class GadgetRestClient extends PSDataServiceRestClient<PSGadget> {
    public GadgetRestClient(String url) {
      super(PSGadget.class, url, "/Rhythmyx/services/dashboardmanagement/gadgetuser/");
    }

    public List<PSGadget> findAll(String username) {
      return getObjectsFromPath(getPath() + username);
    }

    public PSGadget save(String username, PSGadget gadget) {
      return getObjectFromPath(getPath() + username);
    }

    public void delete(String username, String id) {
      getObjectFromPath(getPath() + username + "/" + id);
    }
  }
}
