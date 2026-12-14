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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Slice C HTTP datasource: loopback fetch, bundled fixture, URL guard, persist round-trip. */
@DisplayName("Pipeline HTTP adapter (Slice C)")
class PSPipelineHttpAdapterTest {

  @TempDir Path tempDir;

  @Test
  @DisplayName("URL guard: loopback ok; cloud, userinfo, file rejected")
  void requireSafe_rejectsCloudCredentialsAndFile() throws Exception {
    assertTrue(
        PSPipelineHttpUrl.isBundledFixture(
            PSPipelineHttpUrl.requireSafe(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL)));

    PSPipelineIrException cloud =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("https://erp.example/api/items"));
    assertTrue(cloud.getMessage().toLowerCase().contains("loopback"), cloud.getMessage());

    PSPipelineIrException userinfo =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("http://user:secret@127.0.0.1/items"));
    assertTrue(userinfo.getMessage().toLowerCase().contains("userinfo"), userinfo.getMessage());

    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("file:///tmp/items.json"));
    assertThrows(PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe(""));
  }

  @Test
  @DisplayName("bundled fixture execute maps sku/name rows")
  void execute_bundledFixture_mapsRows() throws Exception {
    IPSPipelineIrService ir = new PSPipelineIrService(tempDir);
    PipelineIrDocument doc = httpDoc("httpApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    ir.save(doc);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(ir, throwingSql());
    PipelineExecuteResult result =
        runtime.execute("httpApp", "items", PipelineExecuteRequest.empty());

    assertEquals("http-query", result.getOperation());
    assertEquals(2, result.getRowCount());
    assertEquals("SKU-1", result.getRows().get(0).get("sku"));
    assertEquals("Loopback Widget", result.getRows().get(0).get("name"));
    assertFalse(result.getRows().isEmpty());
  }

  @Test
  @DisplayName("nested AND/OR filter group keeps matching bundled fixture rows")
  void execute_bundledFixture_nestedFilterGroup() throws Exception {
    IPSPipelineIrService ir = new PSPipelineIrService(tempDir);
    PipelineIrDocument doc = httpDoc("httpFilterApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    MappingEntryIr qty = new MappingEntryIr();
    qty.setDocumentField("qty");
    qty.setBackend("qty");
    MapperStageIr mapper = doc.findResource("items").getStages().getMapper();
    List<MappingEntryIr> mappings = new ArrayList<>(mapper.getMappings());
    mappings.add(qty);
    mapper.setMappings(mappings);

    FilterGroupIr sku = predicate("sku", "=", "SKU-1");
    FilterGroupIr nested = new FilterGroupIr();
    nested.setType(FilterGroupIr.TYPE_GROUP);
    nested.setOp(FilterGroupIr.OP_OR);
    nested.setChildren(List.of(predicate("qty", "=", "3"), predicate("qty", "=", "99")));
    FilterGroupIr root = new FilterGroupIr();
    root.setType(FilterGroupIr.TYPE_GROUP);
    root.setOp(FilterGroupIr.OP_AND);
    root.setChildren(List.of(sku, nested));
    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    selector.setFilterGroup(root);
    doc.findResource("items").getStages().setSelector(selector);
    ir.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(ir, throwingSql());
    PipelineExecuteResult result =
        runtime.execute("httpFilterApp", "items", PipelineExecuteRequest.empty());
    assertEquals(1, result.getRowCount());
    assertEquals("SKU-1", result.getRows().get(0).get("sku"));
    assertFalse(result.getRows().stream().anyMatch(r -> "SKU-2".equals(r.get("sku"))));
  }

  @Test
  @DisplayName("malformed nested filter group is rejected on execute")
  void execute_malformedFilterGroup() throws Exception {
    IPSPipelineIrService ir = new PSPipelineIrService(tempDir);
    PipelineIrDocument doc = httpDoc("badFilterApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    FilterGroupIr root = new FilterGroupIr();
    root.setType(FilterGroupIr.TYPE_GROUP);
    root.setOp(FilterGroupIr.OP_AND);
    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setFilterGroup(root);
    doc.findResource("items").getStages().setSelector(selector);
    ir.save(doc);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(ir, throwingSql());
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute("badFilterApp", "items", PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().toLowerCase().contains("child"), ex.getMessage());
  }

  @Test
  @DisplayName("loopback HttpServer JSON array is fetched and mapped")
  void execute_loopbackHttpServer() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    byte[] body =
        "[{\"sku\":\"LIVE-1\",\"name\":\"Live Item\"}]".getBytes(StandardCharsets.UTF_8);
    server.createContext(
        "/items.json",
        exchange -> {
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(body);
          }
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/items.json";
      IPSPipelineIrService ir = new PSPipelineIrService(tempDir);
      PipelineIrDocument doc = httpDoc("liveApp", "liveItems", url);
      ir.save(doc);

      IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(ir, throwingSql());
      PipelineExecuteResult result =
          runtime.execute("liveApp", "liveItems", PipelineExecuteRequest.empty());
      assertEquals(1, result.getRowCount());
      assertEquals("LIVE-1", result.getRows().get(0).get("sku"));
      assertEquals("Live Item", result.getRows().get(0).get("name"));
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("open redirect from loopback is refused")
  void execute_refusesRedirect() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    server.createContext(
        "/redir",
        exchange -> {
          exchange.getResponseHeaders().add("Location", "http://example.com/evil.json");
          exchange.sendResponseHeaders(302, -1);
          exchange.close();
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/redir";
      PipelineIrDocument doc = httpDoc("redirApp", "r", url);
      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PSPipelineIrException ex =
          assertThrows(
              PSPipelineIrException.class,
              () -> runtime.execute(doc, doc.findResource("r"), PipelineExecuteRequest.empty()));
      assertTrue(ex.getMessage().toLowerCase().contains("redirect"), ex.getMessage());
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("IR JSON round-trip preserves HTTP adapterType and url")
  void irJson_roundTripHttpTank() throws Exception {
    IPSPipelineIrService ir = new PSPipelineIrService(tempDir);
    PipelineIrDocument doc = httpDoc("persistApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    ir.save(doc);
    PipelineIrDocument loaded = ir.load("persistApp").orElseThrow();
    BackendTankStageIr tank = loaded.findResource("items").getStages().getBackendTank();
    assertEquals(BackendTankStageIr.ADAPTER_HTTP, tank.getAdapterType());
    assertEquals(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, tank.getUrl());
    assertTrue(tank.isHttpAdapter());
  }

  @Test
  @DisplayName("classic mapper with unmatched columns falls back to HTTP JSON fields")
  void mapRows_fallsBackWhenClassicMappingsMiss() throws Exception {
    PipelineIrDocument doc = httpDoc("mapApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    MappingEntryIr classic = new MappingEntryIr();
    classic.setDocumentField("link/@url");
    classic.setBackend("PSX_MISSING.URL");
    doc.findResource("items").getStages().getMapper().setMappings(List.of(classic));
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());
    assertEquals("SKU-1", result.getRows().get(0).get("sku"));
    assertEquals("Loopback Widget", result.getRows().get(0).get("name"));
  }

  @Test
  @DisplayName("UPDATE + HTTP bundled fixture dispatches the mutation path")
  void execute_httpUpdateFixture_dispatchesMutation() throws Exception {
    IPSPipelineIrService ir = new PSPipelineIrService(tempDir);
    PipelineIrDocument doc =
        httpUpdateDoc("updApp", "orders", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, "POST");
    ir.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(ir, throwingSql());
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_INSERT);
    req.setRows(List.of(Map.of("sku", "A"), Map.of("sku", "B")));
    PipelineExecuteResult result = runtime.execute("updApp", "orders", req);

    assertEquals("http-insert", result.getOperation());
    assertEquals(PipelineResourceIr.KIND_UPDATE, result.getKind());
    assertEquals(2, result.getAffectedRows());
    assertEquals(0, result.getRowCount());
    assertEquals("POST", result.getMeta().get("httpMethod"));
    assertEquals(200, result.getMeta().get("httpStatus"));
    assertEquals(Boolean.TRUE, result.getMeta().get("httpFixtureResolved"));
  }

  @Test
  @DisplayName("UPDATE + HTTP mutation body falls back to saved updater key columns")
  void execute_httpUpdate_usesSavedKeyColumnsWhenRequestOmitsThem() throws Exception {
    PipelineIrDocument doc =
        httpUpdateDoc("keyUpd", "orders", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, "POST");
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setRows(List.of(Map.of("sku", "A", "name", "Renamed")));
    String body =
        PSPipelineHttpAdapter.mutationBody(
            PipelineExecuteRequest.OP_UPDATE,
            req,
            PSPipelineHttpAdapter.resolveMutationKeyColumns(
                doc.findResource("orders"), req));
    assertTrue(body.contains("\"keyColumns\":[\"sku\"]"), body);

    // Request keys win when present.
    PipelineExecuteRequest explicit = new PipelineExecuteRequest();
    explicit.setOperation(PipelineExecuteRequest.OP_UPDATE);
    explicit.setKeyColumns(List.of("name"));
    explicit.setRows(List.of(Map.of("sku", "A", "name", "Renamed")));
    String explicitBody =
        PSPipelineHttpAdapter.mutationBody(
            PipelineExecuteRequest.OP_UPDATE,
            explicit,
            PSPipelineHttpAdapter.resolveMutationKeyColumns(
                doc.findResource("orders"), explicit));
    assertTrue(explicitBody.contains("\"keyColumns\":[\"name\"]"), explicitBody);

    // The mutation still executes against the fixture with the saved policy keys.
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("orders"), req);
    assertEquals("http-update", result.getOperation());
    assertEquals(1, result.getAffectedRows());
  }

  @Test
  @DisplayName("UPDATE + HTTP loopback: configured method and mutation body reach the endpoint")
  void execute_httpUpdateLoopback_sendsMethodAndBody() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    List<String> seenMethods = new ArrayList<>();
    List<String> seenBodies = new ArrayList<>();
    List<String> seenContentTypes = new ArrayList<>();
    byte[] reply = "{\"affectedRows\":3}".getBytes(StandardCharsets.UTF_8);
    server.createContext(
        "/mutate",
        exchange -> {
          seenMethods.add(exchange.getRequestMethod());
          seenBodies.add(
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          seenContentTypes.add(
              String.valueOf(exchange.getRequestHeaders().getFirst("Content-Type")));
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, reply.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(reply);
          }
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/mutate";
      PipelineIrDocument doc = httpUpdateDoc("liveUpd", "orders", url, "patch");
      PipelineExecuteRequest req = new PipelineExecuteRequest();
      req.setOperation(PipelineExecuteRequest.OP_UPDATE);
      req.setKeyColumns(List.of("sku"));
      req.setRows(List.of(Map.of("sku", "A", "name", "Renamed")));

      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PipelineExecuteResult result =
          runtime.execute(doc, doc.findResource("orders"), req);

      assertEquals("http-update", result.getOperation());
      assertEquals(3, result.getAffectedRows(), "affectedRows from the endpoint body wins");
      assertEquals("PATCH", result.getMeta().get("httpMethod"));
      assertEquals(200, result.getMeta().get("httpStatus"));
      assertFalse(Boolean.TRUE.equals(result.getMeta().get("httpFixtureResolved")));
      assertEquals(List.of("PATCH"), seenMethods);
      assertEquals(List.of("application/json"), seenContentTypes);
      String body = seenBodies.get(0);
      assertTrue(body.contains("\"operation\":\"update\""), body);
      assertTrue(body.contains("\"keyColumns\":[\"sku\"]"), body);
      assertTrue(body.contains("\"name\":\"Renamed\""), body);
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("UPDATE + HTTP unsafe URL fails closed before anything goes on the wire")
  void execute_httpUpdate_rejectsUnsafeUrl() throws Exception {
    PipelineIrDocument cloud =
        httpUpdateDoc("cloudUpd", "orders", "https://erp.example/api/orders", "POST");
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_INSERT);
    req.setRows(List.of(Map.of("sku", "A")));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(cloud, cloud.findResource("orders"), req));
    assertTrue(ex.getMessage().toLowerCase().contains("loopback"), ex.getMessage());

    PipelineIrDocument credentialed =
        httpUpdateDoc(
            "credUpd", "orders", "http://user:secret@127.0.0.1/orders", "POST");
    PSPipelineIrException credentialEx =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(credentialed, credentialed.findResource("orders"), req));
    assertTrue(
        credentialEx.getMessage().toLowerCase().contains("userinfo"),
        credentialEx.getMessage());
  }

  @Test
  @DisplayName("UPDATE + HTTP loopback non-2xx fails closed with the status")
  void execute_httpUpdate_non2xxFailsClosed() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    server.createContext(
        "/fail",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          exchange.sendResponseHeaders(500, -1);
          exchange.close();
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/fail";
      PipelineIrDocument doc = httpUpdateDoc("failApp", "orders", url, "POST");
      PipelineExecuteRequest req = new PipelineExecuteRequest();
      req.setOperation(PipelineExecuteRequest.OP_INSERT);
      req.setRows(List.of(Map.of("sku", "A")));
      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PSPipelineIrException ex =
          assertThrows(
              PSPipelineIrException.class,
              () -> runtime.execute(doc, doc.findResource("orders"), req));
      assertTrue(ex.getMessage().contains("status 500"), ex.getMessage());
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("UPDATE + HTTP redirect is refused (open redirect / SSRF fail-closed)")
  void execute_httpUpdate_refusesRedirect() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    server.createContext(
        "/redir-mutate",
        exchange -> {
          exchange.getRequestBody().readAllBytes();
          exchange.getResponseHeaders().add("Location", "http://example.com/evil");
          exchange.sendResponseHeaders(302, -1);
          exchange.close();
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/redir-mutate";
      PipelineIrDocument doc = httpUpdateDoc("redirUpd", "orders", url, "POST");
      PipelineExecuteRequest req = new PipelineExecuteRequest();
      req.setOperation(PipelineExecuteRequest.OP_INSERT);
      req.setRows(List.of(Map.of("sku", "A")));
      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PSPipelineIrException ex =
          assertThrows(
              PSPipelineIrException.class,
              () -> runtime.execute(doc, doc.findResource("orders"), req));
      assertTrue(ex.getMessage().toLowerCase().contains("redirect"), ex.getMessage());
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("UPDATE + HTTP GET method fails closed (write method required)")
  void execute_httpUpdate_requiresWriteMethod() throws Exception {
    PipelineIrDocument doc =
        httpUpdateDoc("getUpd", "orders", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, "GET");
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_INSERT);
    req.setRows(List.of(Map.of("sku", "A")));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("orders"), req));
    assertTrue(ex.getMessage().contains("write method"), ex.getMessage());
  }

  @Test
  @DisplayName("UPDATE + HTTP honors the updater operation policy")
  void execute_httpUpdate_operationPolicyFailsClosed() throws Exception {
    PipelineIrDocument doc =
        httpUpdateDoc("policyUpd", "orders", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, "POST");
    doc.findResource("orders").getStages().getUpdater().setAllowUpdate(false);
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setRows(List.of(Map.of("sku", "A")));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("orders"), req));
    assertTrue(ex.getMessage().contains("does not allow update"), ex.getMessage());
  }

  @Test
  @DisplayName("parseRows: object without rows becomes a document")
  void parseRows_singleObject() throws Exception {
    List<Map<String, Object>> rows = PSPipelineHttpAdapter.parseRows("{\"sku\":\"X\",\"name\":\"Y\"}");
    assertEquals(1, rows.size());
    assertEquals("X", rows.get(0).get("sku"));
  }

  @Test
  @DisplayName("query appends params, sends headers, and selects responsePath records")
  void execute_loopbackParamsHeadersResponsePath() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    byte[] body =
        "{\"data\":{\"items\":[{\"sku\":\"P-1\",\"name\":\"Param Item\"}]}}"
            .getBytes(StandardCharsets.UTF_8);
    List<String> seenQueries = new ArrayList<>();
    List<String> seenRawQueries = new ArrayList<>();
    List<String> seenHeaders = new ArrayList<>();
    server.createContext(
        "/search",
        exchange -> {
          seenQueries.add(String.valueOf(exchange.getRequestURI().getQuery()));
          seenRawQueries.add(String.valueOf(exchange.getRequestURI().getRawQuery()));
          seenHeaders.add(String.valueOf(exchange.getRequestHeaders().getFirst("X-Pipe-Test")));
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(body);
          }
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/search";
      PipelineIrDocument doc = httpDoc("paramApp", "items", url);
      BackendTankStageIr tank = doc.findResource("items").getStages().getBackendTank();
      tank.setHttpParams(Map.of("status", "OPEN", "q", "a&b"));
      tank.setHttpHeaders(Map.of("X-Pipe-Test", "yes"));
      tank.setResponsePath("$.data.items");

      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PipelineExecuteResult result =
          runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());
      assertEquals(1, result.getRowCount());
      assertEquals("P-1", result.getRows().get(0).get("sku"));
      assertEquals("Param Item", result.getRows().get(0).get("name"));
      assertEquals(1, seenQueries.size());
      assertTrue(seenQueries.get(0).contains("status=OPEN"), seenQueries.get(0));
      // Single encoding on the wire (raw, never decoded): "a&b" must arrive as a%26b,
      // never a%2526b (Codex P2 — getQuery() decodes one layer and would mask this).
      assertEquals(1, seenRawQueries.size());
      assertTrue(seenRawQueries.get(0).contains("q=a%26b"), seenRawQueries.get(0));
      assertFalse(seenRawQueries.get(0).contains("%25"), seenRawQueries.get(0));
      assertEquals(List.of("yes"), seenHeaders);
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("operator Accept replaces the default instead of appending")
  void execute_operatorAcceptReplacesDefault() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    byte[] body = "[{\"sku\":\"A-1\"}]".getBytes(StandardCharsets.UTF_8);
    List<String> seenAccept = new ArrayList<>();
    server.createContext(
        "/typed",
        exchange -> {
          seenAccept.addAll(exchange.getRequestHeaders().getOrDefault("Accept", List.of()));
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(body);
          }
        });
    server.start();
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/typed";
      PipelineIrDocument doc = httpDoc("acceptApp", "items", url);
      doc.findResource("items")
          .getStages()
          .getBackendTank()
          .setHttpHeaders(Map.of("Accept", "application/vnd.pipe+json"));
      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PipelineExecuteResult result =
          runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());
      assertEquals(1, result.getRowCount());
      assertEquals(List.of("application/vnd.pipe+json"), seenAccept);
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("credential headers are refused at execute time")
  void execute_rejectsCredentialHeader() throws Exception {
    PipelineIrDocument doc =
        httpDoc("credApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    doc.findResource("items")
        .getStages()
        .getBackendTank()
        .setHttpHeaders(Map.of("Authorization", "Bearer secret"));
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                runtime.execute(
                    doc, doc.findResource("items"), PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().toLowerCase().contains("authorization"), ex.getMessage());
  }

  @Test
  @DisplayName("responsePath missing node fails closed")
  void execute_missingResponsePathFailsClosed() throws Exception {
    PipelineIrDocument doc =
        httpDoc("missingPathApp", "items", PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    doc.findResource("items").getStages().getBackendTank().setResponsePath("$.data.missing");
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    assertThrows(
        PSPipelineIrException.class,
        () -> runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty()));
  }

  private static FilterGroupIr predicate(String left, String operator, String right) {
    FilterGroupIr p = new FilterGroupIr();
    p.setType(FilterGroupIr.TYPE_PREDICATE);
    p.setLeftKind("COLUMN");
    p.setLeft(left);
    p.setOperator(operator);
    p.setRightKind("LITERAL");
    p.setRight(right);
    return p;
  }

  /**
   * UPDATE resource backed by an HTTP tank (parent #1690): mapper columns plus an updater policy
   * allowing insert/update/delete. Used by the HTTP mutation tests.
   */
  private static PipelineIrDocument httpUpdateDoc(
      String app, String resource, String url, String method) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resource);
    res.setKind(PipelineResourceIr.KIND_UPDATE);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl(url);
    tank.setHttpMethod(method);
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr sku = new MappingEntryIr();
    sku.setDocumentField("sku");
    sku.setBackend("sku");
    MappingEntryIr name = new MappingEntryIr();
    name.setDocumentField("name");
    name.setBackend("name");
    mapper.setMappings(List.of(sku, name));
    stages.setMapper(mapper);
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(true);
    updater.setAllowUpdate(true);
    updater.setAllowDelete(true);
    updater.setKeyColumns(new ArrayList<>(List.of("sku")));
    stages.setUpdater(updater);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static PipelineIrDocument httpDoc(String app, String resource, String url) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resource);
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl(url);
    tank.setHttpMethod("GET");
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr sku = new MappingEntryIr();
    sku.setDocumentField("sku");
    sku.setBackend("sku");
    MappingEntryIr name = new MappingEntryIr();
    name.setDocumentField("name");
    name.setBackend("name");
    mapper.setMappings(List.of(sku, name));
    stages.setMapper(mapper);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static IPSPipelineSqlAdapter throwingSql() {
    return new IPSPipelineSqlAdapter() {
      @Override
      public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
        throw new AssertionError("SQL adapter must not run for HTTP resources");
      }

      @Override
      public int update(PSPipelineSqlPlan plan) {
        throw new AssertionError("SQL adapter must not run for HTTP resources");
      }

      @Override
      public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
        throw new AssertionError("SQL adapter must not run for HTTP resources");
      }
    };
  }
}
