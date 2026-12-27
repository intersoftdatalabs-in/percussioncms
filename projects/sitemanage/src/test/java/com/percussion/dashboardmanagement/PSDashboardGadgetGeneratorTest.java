// REFACTORED: CP-JAVA11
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

package com.percussion.dashboardmanagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.dashboardmanagement.data.DashboardContent;
import com.percussion.dashboardmanagement.data.DashboardContent.GadgetDef;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): the class-level disabled integration test required a live CMS at
 * localhost:9982 and its main-argument tests asserted the wrong exception type for commons-lang
 * {@code Validate}. Restored hermetically against a loopback {@link HttpServer}: constructor and
 * main argument validation, local XML loading (valid/invalid fixtures), gadget generation requests,
 * and cleanup filtering. Gadget XML fixtures remain under {@code data/}.
 */
public class PSDashboardGadgetGeneratorTest {

  private static final String USERNAME = "Admin";
  private static final String PASSWORD = "demo";

  private static final String VALID_XML_FILE = "data/validGadgetsXml.xml";
  private static final String VALID_XML_FILE2 = "data/validGadgetsXml2.xml";
  private static final String INVALID_XML_FILE = "data/invalidGadgetsXml.xml";
  private static final String VALID_XML_FILE_WITH_ALL_GADGETS =
      "data/validGadgetsXmlWithAllGadgets.xml";

  private static final String COMMENTS_URL =
      "/cm/gadgets/repository/perc_comments_gadget/perc_comments_gadget.xml";
  private static final String WELCOME_URL =
      "/cm/gadgets/repository/cm1_welcome_gadget/perc_welcome_gadget.xml";
  private static final String WORKFLOW_URL =
      "/cm/gadgets/repository/perc_workflow_status_gadget/perc_workflow_status_gadget.xml";

  private record RecordedRequest(String method, String uri, String body) {}

  private HttpServer server;
  private String baseUrl;
  private final List<RecordedRequest> requests = new CopyOnWriteArrayList<>();
  private final AtomicReference<String> metadataResponse = new AtomicReference<>("");

  @BeforeEach
  void startServer() throws IOException {
    metadataResponse.set(metadataXml("[]"));
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          String body =
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
          String method = exchange.getRequestMethod();
          String uri = exchange.getRequestURI().toString();
          requests.add(new RecordedRequest(method, uri, body));
          byte[] payload =
              "GET".equals(method)
                  ? metadataResponse.get().getBytes(StandardCharsets.UTF_8)
                  : new byte[0];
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

  private InputStream dataFile(String filePath) {
    InputStream stream = getClass().getResourceAsStream(filePath);
    assertNotNull(stream, "missing fixture " + filePath);
    return stream;
  }

  private static String metadataXml(String gadgetsJsonArray) {
    String json = "{\"DashboardConfig\":{\"gadgets\":" + gadgetsJsonArray + "}}";
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
        + "<metadata><key>perc.user.Admin.dash.page.0</key><data>"
        + json
        + "</data></metadata>";
  }

  private static String gadgetJson(
      int instanceId,
      String url,
      int col,
      int row,
      boolean expanded,
      Map<String, String> settings) {
    StringBuilder settingsJson = new StringBuilder("{");
    boolean first = true;
    for (var entry : settings.entrySet()) {
      if (!first) settingsJson.append(',');
      settingsJson
          .append('"')
          .append(entry.getKey().replace("\"", "\\\""))
          .append("\":\"")
          .append(entry.getValue().replace("\"", "\\\""))
          .append('"');
      first = false;
    }
    settingsJson.append('}');
    return "{\"instanceId\":"
        + instanceId
        + ",\"url\":\""
        + url
        + "\",\"col\":"
        + col
        + ",\"row\":"
        + row
        + ",\"expanded\":"
        + expanded
        + ",\"settings\":"
        + settingsJson
        + "}";
  }

  private List<RecordedRequest> metadataPosts() {
    return requests.stream()
        .filter(r -> "POST".equals(r.method()) && r.uri().startsWith("/Rhythmyx/services/metadatamanagement"))
        .toList();
  }

  @Test
  public void constructor_validatesServerUrlAndXmlStream() {
    assertThrows(
        NullPointerException.class,
        () -> new PSDashboardGadgetGenerator(null, dataFile(VALID_XML_FILE), USERNAME, PASSWORD));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new PSDashboardGadgetGenerator("", dataFile(VALID_XML_FILE), USERNAME, PASSWORD));
    assertThrows(
        NullPointerException.class,
        () -> new PSDashboardGadgetGenerator(baseUrl, null, USERNAME, PASSWORD));
  }

  @Test
  public void testGadgetGenerator_LoadsXmlFile_XmlIsValid() {
    var contentGenerator =
        new PSDashboardGadgetGenerator(baseUrl, dataFile(VALID_XML_FILE), USERNAME, PASSWORD);

    contentGenerator.cleanup();

    assertTrue(contentGenerator.dataSuccessfullyLoaded(), "data is valid");
    DashboardContent content = contentGenerator.getRootData();
    assertNotNull(content);
    assertEquals(3, content.getGadgetDef().size());

    GadgetDef comments = findByType(content, "perc_comments_gadget");
    assertEquals(1, comments.getColumn());
    assertFalse(comments.isExpanded());
    assertEquals(2, comments.getUserPref().size());
    assertEquals("site", comments.getUserPref().get(0).getName());
    assertEquals("Site1", comments.getUserPref().get(0).getValue());
    assertEquals("zrows", comments.getUserPref().get(1).getName());
    assertEquals("5", comments.getUserPref().get(1).getValue());

    GadgetDef welcome = findByType(content, "cm1_welcome_gadget/perc_welcome_gadget.xml");
    assertEquals(0, welcome.getColumn());
    assertTrue(welcome.isExpanded());
    assertTrue(welcome.getUserPref().isEmpty());

    GadgetDef workflow = findByType(content, "perc_workflow_status_gadget");
    assertEquals(1, workflow.getColumn());
    assertFalse(workflow.isExpanded());
    assertEquals(3, workflow.getUserPref().size());
    assertEquals("site", workflow.getUserPref().get(0).getName());
    assertEquals("@all", workflow.getUserPref().get(0).getValue());
    assertEquals("status", workflow.getUserPref().get(1).getName());
    assertEquals("Pending", workflow.getUserPref().get(1).getValue());
    assertEquals("zrows", workflow.getUserPref().get(2).getName());
    assertEquals("5", workflow.getUserPref().get(2).getValue());
    assertTrue(
        requests.stream()
            .anyMatch(r -> "GET".equals(r.method()) && r.uri().contains("/metadata/perc.user.Admin.dash.page.0")));
  }

  @Test
  public void testGadgetGenerator_LoadsXmlFile_XmlIsInvalid() {
    var contentGenerator =
        new PSDashboardGadgetGenerator(baseUrl, dataFile(INVALID_XML_FILE), USERNAME, PASSWORD);

    contentGenerator.cleanup();

    assertFalse(contentGenerator.dataSuccessfullyLoaded(), "data is invalid");
    assertNull(contentGenerator.getRootData());
    assertEquals(1, requests.size(), "only the constructor login request should be sent");
    assertTrue(requests.get(0).uri().contains("/Rhythmyx/login"));
  }

  @Test
  public void testGadgetGenerator_GenerateGadgets_postsAllGadgetDefinitions() {
    var contentGenerator =
        new PSDashboardGadgetGenerator(baseUrl, dataFile(VALID_XML_FILE), USERNAME, PASSWORD);

    contentGenerator.generateContent();

    assertTrue(contentGenerator.dataSuccessfullyLoaded(), "data is valid");
    List<RecordedRequest> posts = metadataPosts();
    assertEquals(2, posts.size(), "dashboard config and gadget preferences are saved");
    String configBody = posts.get(0).body();
    assertTrue(configBody.contains("perc.user.Admin.dash.page.0"));
    assertTrue(configBody.contains("perc_comments_gadget"));
    assertTrue(configBody.contains("perc_welcome_gadget"));
    assertTrue(configBody.contains("perc_workflow_status_gadget"));
    assertTrue(configBody.contains("Site1"));
    assertTrue(posts.get(1).body().contains("perc.user.Admin.dash.page.0.prefs"));
  }

  @Test
  public void testGadgetGenerator_GenerateAllGadgets_postsAllTenDefinitions() {
    var contentGenerator =
        new PSDashboardGadgetGenerator(
            baseUrl, dataFile(VALID_XML_FILE_WITH_ALL_GADGETS), USERNAME, PASSWORD);

    contentGenerator.generateContent();

    assertTrue(contentGenerator.dataSuccessfullyLoaded(), "data is valid");
    assertEquals(10, contentGenerator.getRootData().getGadgetDef().size());
    assertEquals(2, metadataPosts().size());
  }

  @Test
  public void testGadgetGenerator_Cleanup_removesOnlyGadgetsPresentInXmlFile() {
    metadataResponse.set(
        metadataXml(
            "["
                + gadgetJson(1, COMMENTS_URL, 1, 0, false, Map.of("site", "Site1", "zrows", "5"))
                + ","
                + gadgetJson(2, WELCOME_URL, 0, 0, true, Map.of())
                + ","
                + gadgetJson(
                    3, WORKFLOW_URL, 1, 1, false, Map.of("site", "@all", "status", "Pending"))
                + "]"));

    var contentGenerator =
        new PSDashboardGadgetGenerator(baseUrl, dataFile(VALID_XML_FILE2), USERNAME, PASSWORD);

    contentGenerator.cleanup();

    List<RecordedRequest> posts = metadataPosts();
    assertEquals(2, posts.size());
    String configBody = posts.get(0).body();
    assertTrue(configBody.contains(COMMENTS_URL), "remaining gadget is kept");
    assertFalse(configBody.contains(WELCOME_URL), "gadget from cleanup XML is removed");
    assertFalse(configBody.contains(WORKFLOW_URL), "gadget from cleanup XML is removed");
  }

  @Test
  public void testGadgetGenerator_MainMethod_ArgumentsNull() {
    assertThrows(NullPointerException.class, () -> PSDashboardGadgetGenerator.main(null));
  }

  @Test
  public void testGadgetGenerator_MainMethod_SomeArgumentsNotSpecified() {
    assertThrows(
        IllegalArgumentException.class, () -> PSDashboardGadgetGenerator.main(new String[2]));
  }

  @Test
  public void testGadgetGenerator_MainMethod_ServerURLIsEmptyOrNull() {
    assertThrows(
        NullPointerException.class,
        () ->
            PSDashboardGadgetGenerator.main(
                new String[] {null, "username", "password", "filepath"}));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSDashboardGadgetGenerator.main(
                new String[] {"", "username", "password", "filepath"}));
  }

  @Test
  public void testGadgetGenerator_MainMethod_XMLFileIsEmptyOrNull() {
    assertThrows(
        NullPointerException.class,
        () ->
            PSDashboardGadgetGenerator.main(new String[] {baseUrl, "username", "password", null}));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSDashboardGadgetGenerator.main(new String[] {baseUrl, "username", "password", ""}));
  }

  @Test
  public void testGadgetGenerator_GenerateAllGadgets_UsingMainMethod() throws Exception {
    URL dataFile = Objects.requireNonNull(getClass().getResource(VALID_XML_FILE_WITH_ALL_GADGETS));
    Path fixture = Path.of(dataFile.toURI());
    String[] args = new String[] {baseUrl, USERNAME, PASSWORD, fixture.toString()};

    PSDashboardGadgetGenerator.main(args);

    assertTrue(
        metadataPosts().size() >= 4,
        "main should clean up and then generate gadget metadata over HTTP");
  }

  private static GadgetDef findByType(DashboardContent content, String gadgetType) {
    return content.getGadgetDef().stream()
        .filter(g -> gadgetType.equals(g.getGadgetType()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("Missing gadget definition " + gadgetType));
  }
}
