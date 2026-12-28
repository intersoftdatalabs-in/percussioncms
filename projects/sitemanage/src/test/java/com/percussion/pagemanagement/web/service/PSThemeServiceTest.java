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
package com.percussion.pagemanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.data.PSRegionCssList;
import com.percussion.theme.data.PSTheme;
import com.percussion.theme.data.PSThemeSummary;
import com.sun.net.httpserver.HttpServer;
import jakarta.xml.bind.JAXB;
import java.io.IOException;
import java.io.OutputStream;
import java.io.StringWriter;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9326): replaced the disabled live-CMS REST integration test with hermetic loopback
 * coverage of {@link PSThemeRestClient} path construction, request bodies and JAXB response
 * parsing for the theme service endpoints.
 */
class PSThemeServiceTest {

  private record RecordedRequest(String method, String uri, String body) {}

  private HttpServer server;
  private String baseUrl;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private volatile String responseBody = "";
  private PSThemeRestClient client;

  @BeforeEach
  void startServer() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          String body =
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
          requests.add(
              new RecordedRequest(
                  exchange.getRequestMethod(), exchange.getRequestURI().toString(), body));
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
    client = new PSThemeRestClient();
    client.setUrl(baseUrl);
  }

  @AfterEach
  void stopServer() throws Exception {
    server.stop(0);
  }

  private static String marshal(Object object) {
    StringWriter writer = new StringWriter();
    JAXB.marshal(object, writer);
    return writer.toString();
  }

  private static String elementXml(Object object, String rootTag) {
    String marshalled = marshal(object);
    int index = marshalled.indexOf("<" + rootTag);
    assertTrue(index >= 0, "missing <" + rootTag + "> in marshalled XML");
    return marshalled.substring(index);
  }

  @Test
  void findAllRequestsSummaryAllAndParsesThemes() throws Exception {
    var one = new PSThemeSummary();
    one.setName("t1");
    one.setThumbUrl("/thumb/t1.png");
    one.setCssFilePath("t1/t1.css");
    var two = new PSThemeSummary();
    two.setName("t2");
    responseBody =
        "<themes>"
            + elementXml(one, "ThemeSummary")
            + elementXml(two, "ThemeSummary")
            + "</themes>";

    List<PSThemeSummary> themes = client.findAll();

    assertEquals(2, themes.size());
    assertEquals("t1", themes.get(0).getName());
    assertEquals("/thumb/t1.png", themes.get(0).getThumbUrl());
    assertEquals("t1/t1.css", themes.get(0).getCssFilePath());
    assertEquals("t2", themes.get(1).getName());
    assertEquals("GET", requests.get(0).method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/summary/all", requests.get(0).uri());
  }

  @Test
  void loadCssRequestsCssPathAndParsesCssContent() throws Exception {
    var theme = new PSTheme();
    theme.setTheme("t1");
    theme.setCSS("body { color: red; }");
    responseBody = marshal(theme);

    PSTheme loaded = client.loadCSS("t1");

    assertEquals("t1", loaded.getTheme());
    assertEquals("body { color: red; }", loaded.getCSS());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/css/t1", requests.get(0).uri());
  }

  @Test
  void createRequestsCreatePathAndParsesSummary() throws Exception {
    var created = new PSThemeSummary();
    created.setName("copy");
    responseBody = marshal(created);

    PSThemeSummary summary = client.create("copy", "orig");

    assertEquals("copy", summary.getName());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/create/copy/orig", requests.get(0).uri());
  }

  @Test
  void deleteRequestsDeletePath() throws Exception {
    responseBody = "";

    client.delete("old");

    assertEquals("DELETE", requests.get(0).method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/delete/old", requests.get(0).uri());
  }

  @Test
  void regionCssReadAndSaveUseExpectedPathsAndBodies() throws Exception {
    var region = new PSRegionCSS("outer", "inner");
    region.setProperties(List.of(new PSRegionCSS.Property("color", "red")));
    responseBody = marshal(region);

    PSRegionCSS fetched = client.getRegionCSS("th", "tpl", "outer", "inner");
    assertEquals("outer", fetched.getOuterRegionName());
    assertEquals("inner", fetched.getRegionName());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/regioncss/th/tpl/outer/inner",
        requests.get(0).uri());

    responseBody = "";
    client.saveRegionCSS("th", "tpl", region);
    RecordedRequest post = requests.get(1);
    assertEquals("POST", post.method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/regioncss/th/tpl", post.uri());
    assertTrue(post.body().contains("<RegionCSS"));
    assertTrue(post.body().contains("outer"));
  }

  @Test
  void mergeDeletePrepareAndClearCacheRegionCssUseExpectedPaths() throws Exception {
    responseBody = "";

    client.deleteRegionCSS("th", "tpl", "outer", "inner");
    assertEquals("DELETE", requests.get(0).method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/regioncss/th/tpl/outer/inner",
        requests.get(0).uri());

    var regions = new PSRegionCssList();
    regions.setRegions(List.of(new PSRegionCSS("outer", "inner")));
    client.mergeRegionCSS("th", "tpl", regions);
    RecordedRequest merge = requests.get(1);
    assertEquals("POST", merge.method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/regioncss/merge/th/tpl", merge.uri());
    assertTrue(merge.body().contains("<RegionCssList"));

    client.prepareForEditRegionCSS("th", "tpl");
    RecordedRequest prepare = requests.get(2);
    assertEquals("POST", prepare.method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/regioncss/prepareForEdit/th/tpl",
        prepare.uri());

    client.clearCacheRegionCSS("th", "tpl");
    assertEquals("DELETE", requests.get(3).method());
    assertEquals(
        "/Rhythmyx/services/pagemanagement/theme/regioncss/clearCache/th/tpl",
        requests.get(3).uri());
  }
}
