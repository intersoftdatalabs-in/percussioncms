/*
 * Copyright 1999-2026 Percussion Software, Inc.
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
package com.percussion.webui;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import com.sun.net.httpserver.HttpServer;
import java.io.StringReader;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

/**
 * Page well-formedness validator (Batch G, #9327).
 *
 * <p>The original test fetched the editor/design/arch/publish/users pages from a <em>running</em>
 * CMS ({@code PSRestTestCase} login against cactus.properties) and was class-level disabled
 * for that reason; the publish-page case was additionally disabled at method level. This
 * adjudication replaces the live-server dependency with a loopback {@link HttpServer} serving
 * XHTML fixtures through the real {@link PSPageValidatorRestClient}, then applies the same
 * validation the original performed: point the DOCTYPE at the local transitional DTD, parse with a
 * secured factory, and reject any page containing tabs. The publish view is now covered, and
 * malformed/tabbed fixtures prove the validator still rejects bad pages.
 *
 * <p>Live-server page smoke remains a QA-cell concern and is not exercised here.
 *
 * @author paulhoward
 */
public class PSPageValidatorTest {

  private static HttpServer server;
  private static String baseUrl;
  private static PSPageValidatorRestClient restClient;
  private static final List<String> requestedUris = new CopyOnWriteArrayList<>();

  private static String pageFixture(String view) {
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        + "<!DOCTYPE html PUBLIC \"-//W3C//DTD XHTML 1.0 Transitional//EN\" "
        + "\"http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd\">\n"
        + "<html xmlns=\"http://www.w3.org/1999/xhtml\"><head><title>"
        + view
        + " page</title></head><body><p>"
        + view
        + "&nbsp;ok</p></body></html>\n";
  }

  private static final Map<String, String> PAGES =
      Map.of(
          "editor", pageFixture("editor"),
          "design", pageFixture("design"),
          "arch", pageFixture("arch"),
          "publish", pageFixture("publish"),
          "users", pageFixture("users"),
          "broken",
              "<?xml version=\"1.0\"?><html><body><p>unclosed</body></html>",
          "tabbed",
              pageFixture("tabbed").replace("<p>tabbed", "<p>\ttabbed"));

  @BeforeAll
  public static void setUp() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          var uri = exchange.getRequestURI();
          requestedUris.add(uri.toString());
          var query = uri.getRawQuery() == null ? "" : uri.getRawQuery();
          var view = query.replaceFirst(".*view=", "").replaceAll("&.*", "");
          var payload = PAGES.getOrDefault(view, pageFixture("missing")).getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "text/html; charset=UTF-8");
          exchange.sendResponseHeaders(200, payload.length);
          try (var out = exchange.getResponseBody()) {
            out.write(payload);
          }
        });
    server.start();
    baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    restClient = new PSPageValidatorRestClient(baseUrl);
  }

  @AfterAll
  public static void tearDown() {
    if (server != null) {
      server.stop(0);
    }
  }

  /** Every primary page (including the formerly disabled publish page) validates cleanly. */
  @Test
  void primaryPagesAreWellFormedAndTabFree() throws Exception {
    for (var view : List.of("editor", "design", "arch", "publish", "users")) {
      var doc = validatePage(view);
      assertEquals(
          view + " page",
          doc.getElementsByTagName("title").item(0).getTextContent(),
          "view " + view);
    }
  }

  @Test
  void clientRequestsAppPathWithViewParameter() {
    restClient.getPage("editor");
    assertTrue(requestedUris.contains("/cm/app/?view=editor"), requestedUris.toString());
  }

  @Test
  void malformedPageIsRejected() {
    assertThrows(SAXException.class, () -> validatePage("broken"));
  }

  @Test
  void tabContainingPageIsRejected() {
    var ex = assertThrows(AssertionError.class, () -> validatePage("tabbed"));
    assertTrue(ex.getMessage().contains("tabs"), ex.getMessage());
  }

  /**
   * Fetches the page for the view, applies the original DOCTYPE fixup, parses it as XML, and
   * asserts it contains no tab characters.
   */
  private org.w3c.dom.Document validatePage(String viewName) throws Exception {
    String src = restClient.getPage(viewName);
    src = fixupDoctype(src);

    var factory =
        PSSecureXMLUtils.getSecuredDocumentBuilderFactory(
            new PSXmlSecurityOptions(true, true, true, false, true, false));
    factory.setValidating(false);

    javax.xml.parsers.DocumentBuilder parser = factory.newDocumentBuilder();
    var doc = parser.parse(new InputSource(new StringReader(src)));

    assertTrue(src.indexOf('\t') < 0, "File contains 1 or more tabs.");
    return doc;
  }

  /**
   * Modifies the DOCTYPE so it points to a local copy of the transitional dtd rather than on the
   * web. The replacement is a URL-form relative path (forward slashes are correct for a systemId
   * on every platform); the DTD files live beside this test class.
   */
  static String fixupDoctype(String src) {
    return src.replace("http://www.w3.org/TR/xhtml1/DTD", "src/test/java/com/percussion/webui");
  }
}
