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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.dashboardmanagement.data.PSGadget;
import com.percussion.dashboardmanagement.service.impl.PSGadgetService;
import com.percussion.share.test.PSDataServiceRestClient;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): the class-level disabled integration test required a live CMS and the
 * production dashboard gadget service is a stub. Restored as hermetic tests of the production
 * service contract plus loopback REST-client path/XML coverage replacing the live endpoint calls.
 */
public class PSGadgetServiceTest {

  private record RecordedRequest(String method, String uri) {}

  private HttpServer server;
  private String baseUrl;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private final AtomicReference<String> responseBody = new AtomicReference<>("");

  @BeforeEach
  void startServer() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          requests.add(
              new RecordedRequest(exchange.getRequestMethod(), exchange.getRequestURI().toString()));
          byte[] payload = responseBody.get().getBytes(StandardCharsets.UTF_8);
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
  public void findAll_returnsConfiguredSampleGadgets() {
    var service = new PSGadgetService();

    List<PSGadget> gadgets = service.findAll();

    assertEquals(6, gadgets.size());
    assertTrue(gadgets.stream().anyMatch(g -> g.getUrl().contains("horoscope.xml")));
    assertTrue(gadgets.stream().allMatch(g -> g.getUrl() != null));
  }

  @Test
  public void loadFindAndSave_returnGadgetInstances() {
    var service = new PSGadgetService();
    var input = new PSGadget();

    assertNotNull(service.load("horoscope"));
    assertNotNull(service.find("horoscope"));
    PSGadget saved = service.save(input);
    assertNotNull(saved);
    assertNotSame(input, saved);
  }

  @Test
  public void deleteAndValidate_areNotSupported() {
    var service = new PSGadgetService();

    assertThrows(UnsupportedOperationException.class, () -> service.delete("horoscope"));
    assertThrows(UnsupportedOperationException.class, () -> service.validate(new PSGadget()));
  }

  @Test
  public void testFind_requestsGadgetPathAndParsesXml() {
    responseBody.set(
        "<gadget><instanceId>7</instanceId><url>horoscope</url><col>0</col><row>1</row></gadget>");
    var restClient = new GadgetRestClient(baseUrl);

    PSGadget gadget = restClient.find("horoscope");

    assertNotNull(gadget);
    assertEquals(7, gadget.getInstanceId());
    assertEquals("horoscope", gadget.getUrl());
    assertEquals(0, gadget.getCol());
    assertEquals(1, gadget.getRow());
    assertEquals(1, requests.size());
    assertEquals("GET", requests.get(0).method());
    assertEquals(
        "/Rhythmyx/services/dashboardmanagement/gadget/horoscope", requests.get(0).uri());
  }

  @Test
  public void testFindAll_requestsGadgetCollectionPathAndParsesChildren() {
    responseBody.set(
        "<gadgets>"
            + "<gadget><url>horoscope</url></gadget>"
            + "<gadget><url>todo</url></gadget>"
            + "</gadgets>");
    var restClient = new GadgetRestClient(baseUrl);

    List<PSGadget> gadgets = restClient.findAll();

    assertEquals(2, gadgets.size());
    assertEquals("horoscope", gadgets.get(0).getUrl());
    assertEquals("todo", gadgets.get(1).getUrl());
    assertEquals("/Rhythmyx/services/dashboardmanagement/gadget/", requests.get(0).uri());
  }

  @Test
  public void testDelete_requestsGadgetDeletePath() {
    var restClient = new GadgetRestClient(baseUrl);

    restClient.delete("horoscope");

    assertEquals(1, requests.size());
    assertEquals("DELETE", requests.get(0).method());
    assertEquals("/Rhythmyx/services/dashboardmanagement/gadget/horoscope", requests.get(0).uri());
  }

  @Test
  public void testGetDefaultProfile_requestsDefaultPathAndParsesXml() {
    responseBody.set("<gadget><url>default</url></gadget>");
    var restClient = new GadgetRestClient(baseUrl);

    PSGadget gadget = restClient.getDefaultProfile();

    assertEquals("default", gadget.getUrl());
    assertEquals("/Rhythmyx/services/dashboardmanagement/gadget/default", requests.get(0).uri());
  }

  public static class GadgetRestClient extends PSDataServiceRestClient<PSGadget> {
    public GadgetRestClient(String url) {
      super(PSGadget.class, url, "/Rhythmyx/services/dashboardmanagement/gadget/");
    }

    public PSGadget find(String id) {
      return get(id);
    }

    public List<PSGadget> findAll() {
      return getAll();
    }

    public PSGadget getDefaultProfile() {
      return getObjectFromPath(getPath() + "default");
    }
  }
}
