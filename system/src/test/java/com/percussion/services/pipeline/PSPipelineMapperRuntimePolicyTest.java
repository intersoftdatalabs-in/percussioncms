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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Mapper conditions/transforms execute in both adapters and {@code allowEmptyDocReturn} is
 * honored at runtime (MAP-04..08, parent #1690).
 */
@DisplayName("Pipeline mapper runtime policy (conditions, transforms, empty doc)")
class PSPipelineMapperRuntimePolicyTest {

  @TempDir Path tempDir;

  @Test
  @DisplayName("HTTP: condition omits + transform applies per row")
  void http_conditionAndTransform() throws Exception {
    PipelineIrDocument doc = httpDoc("condApp", bundledUrl());
    List<MappingEntryIr> mappings =
        doc.findResource("items").getStages().getMapper().getMappings();
    MappingEntryIr premium = new MappingEntryIr();
    premium.setDocumentField("premiumSku");
    premium.setBackend("sku");
    premium.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
    premium.setCondition("qty > 5");
    premium.setTransform("prefix");
    premium.setTransformArgs(List.of("PRE-"));
    mappings.add(premium);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    Map<String, Object> first = result.getRows().get(0);
    assertEquals("SKU-1", first.get("sku"));
    assertFalse(first.containsKey("premiumSku"), "qty=3 must omit the conditional field: " + first);
    Map<String, Object> second = result.getRows().get(1);
    assertEquals("PRE-SKU-2", second.get("premiumSku"));
    assertEquals(Boolean.FALSE, result.getMeta().get("allowEmptyDocReturn"));
  }

  @Test
  @DisplayName("HTTP: empty backend honors allowEmptyDocReturn both ways")
  void http_emptyDocPolicy() throws Exception {
    HttpServer server = startServer("[]");
    try {
      String url = "http://127.0.0.1:" + server.getAddress().getPort() + "/items";
      // allowEmptyDocReturn=true → truly empty document, no throw.
      PipelineIrDocument allowed = httpDoc("emptyAllowed", url);
      allowed.findResource("items").getStages().getMapper().setAllowEmptyDocReturn(true);
      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PipelineExecuteResult allowedResult =
          runtime.execute(allowed, allowed.findResource("items"), PipelineExecuteRequest.empty());
      assertEquals(0, allowedResult.getRowCount());
      assertTrue(
          allowedResult.getRows() == null || allowedResult.getRows().isEmpty(),
          String.valueOf(allowedResult.getRows()));

      // allowEmptyDocReturn=false (classic default) → one mimicked all-null mapped row.
      PipelineIrDocument forced = httpDoc("emptyForced", url);
      MappingEntryIr premium = new MappingEntryIr();
      premium.setDocumentField("premiumSku");
      premium.setBackend("sku");
      premium.setCondition("qty > 5");
      forced.findResource("items").getStages().getMapper().getMappings().add(premium);
      PipelineExecuteResult forcedResult =
          runtime.execute(forced, forced.findResource("items"), PipelineExecuteRequest.empty());
      assertEquals(1, forcedResult.getRowCount());
      Map<String, Object> row = forcedResult.getRows().get(0);
      assertTrue(row.containsKey("sku"), row.toString());
      assertEquals(null, row.get("sku"));
      assertFalse(row.containsKey("premiumSku"), "false condition must omit even on the forced row");
    } finally {
      server.stop(0);
    }
  }

  @Test
  @DisplayName("HTTP: malformed direct-IR transform fails closed at runtime")
  void http_badTransformFailsClosed() throws Exception {
    PipelineIrDocument doc = httpDoc("badTransform", bundledUrl());
    MappingEntryIr bad =
        doc.findResource("items").getStages().getMapper().getMappings().get(0);
    bad.setTransform("runAnything");
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty()));
    assertTrue(
        ex.getMessage().toLowerCase().contains("runanything"), ex.getMessage());
  }

  @Test
  @DisplayName("SQL: post-projection applies condition omit + transform")
  void sql_postProjection() throws Exception {
    PipelineIrDocument doc = sqlDoc("sqlCondApp", false);
    MappingEntryIr premium = new MappingEntryIr();
    premium.setDocumentField("premiumSku");
    premium.setBackend("SKU");
    premium.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    premium.setCondition("qty > 5");
    premium.setTransform("prefix");
    premium.setTransformArgs(List.of("PRE-"));
    doc.findResource("Q").getStages().getMapper().getMappings().add(premium);

    // Canned rows mirror what the generated SELECT returns: one key per mapped JSON field.
    List<Map<String, Object>> canned =
        List.of(
            sqlRow("sku-1", 3, "sku-1"),
            sqlRow("sku-2", 7, "sku-2"));
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), fakeSql(canned));
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("Q"), PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    assertEquals("SKU-1", result.getRows().get(0).get("itemSku"));
    assertFalse(result.getRows().get(0).containsKey("premiumSku"));
    assertEquals("PRE-sku-2", result.getRows().get(1).get("premiumSku"));
  }

  @Test
  @DisplayName("SQL: empty result honors allowEmptyDocReturn both ways")
  void sql_emptyDocPolicy() throws Exception {
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), fakeSql(List.of()));

    PipelineIrDocument allowed = sqlDoc("sqlEmptyAllowed", true);
    PipelineExecuteResult allowedResult =
        runtime.execute(allowed, allowed.findResource("Q"), PipelineExecuteRequest.empty());
    assertEquals(0, allowedResult.getRowCount());

    PipelineIrDocument forced = sqlDoc("sqlEmptyForced", false);
    PipelineExecuteResult forcedResult =
        runtime.execute(forced, forced.findResource("Q"), PipelineExecuteRequest.empty());
    assertEquals(1, forcedResult.getRowCount());
    Map<String, Object> row = forcedResult.getRows().get(0);
    assertTrue(row.containsKey("itemSku"), row.toString());
    assertEquals(null, row.get("itemSku"));
    assertEquals(Boolean.FALSE, forcedResult.getMeta().get("allowEmptyDocReturn"));
  }

  @Test
  @DisplayName("SQL: malformed direct-IR condition fails closed at runtime")
  void sql_badConditionFailsClosed() throws Exception {
    PipelineIrDocument doc = sqlDoc("sqlBadCond", true);
    MappingEntryIr bad =
        doc.findResource("Q").getStages().getMapper().getMappings().get(0);
    bad.setCondition("qty >> 5");
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir), fakeSql(List.of(row("itemSku", "x", "qty", 1))));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Q"), PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("Invalid mapper condition/transform"), ex.getMessage());
  }

  @Test
  @DisplayName("SQL: native backend-keyed rows keep passthrough columns; uppercase labels resolve")
  void sql_postProjection_nativeBackendKeys() throws Exception {
    PipelineIrDocument doc = sqlDoc("sqlNativeKeys", false);
    MappingEntryIr premium = new MappingEntryIr();
    premium.setDocumentField("premiumSku");
    premium.setBackend("SKU");
    premium.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    premium.setCondition("qty > 5");
    premium.setTransform("prefix");
    premium.setTransformArgs(List.of("PRE-"));
    doc.findResource("Q").getStages().getMapper().getMappings().add(premium);

    // Native-statement style rows: backend column names (not JSON fields), uppercase JDBC label.
    Map<String, Object> first = new LinkedHashMap<>();
    first.put("sku", "sku-1");
    first.put("QTY", 3);
    Map<String, Object> second = new LinkedHashMap<>();
    second.put("sku", "sku-2");
    second.put("QTY", 7);
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), fakeSql(List.of(first, second)));
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("Q"), PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    Map<String, Object> row0 = result.getRows().get(0);
    assertEquals("sku-1", row0.get("sku"), "false condition must not delete the native column " + row0);
    assertEquals("SKU-1", row0.get("itemSku"));
    assertFalse(row0.containsKey("premiumSku"), row0.toString());
    Map<String, Object> row1 = result.getRows().get(1);
    assertEquals("sku-2", row1.get("sku"), "true condition must not delete the native column " + row1);
    assertEquals("PRE-sku-2", row1.get("premiumSku"));
  }

  @Test
  @DisplayName("SQL: unmodifiable row maps do not trip condition-context alias binding")
  void sql_postProjection_unmodifiableRows() throws Exception {
    PipelineIrDocument doc = sqlDoc("sqlImmutableRows", false);
    MappingEntryIr premium = new MappingEntryIr();
    premium.setDocumentField("premiumSku");
    premium.setBackend("SKU");
    premium.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    premium.setCondition("qty > 5");
    premium.setTransform("prefix");
    premium.setTransformArgs(List.of("PRE-"));
    doc.findResource("Q").getStages().getMapper().getMappings().add(premium);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            fakeSql(
                List.of(
                    Map.of("itemSku", "sku-1", "qty", 3, "premiumSku", "sku-1"),
                    Map.of("itemSku", "sku-2", "qty", 7, "premiumSku", "sku-2"))));
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("Q"), PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    assertFalse(result.getRows().get(0).containsKey("premiumSku"));
    assertEquals("PRE-sku-2", result.getRows().get(1).get("premiumSku"));
  }

  @Test
  @DisplayName("SQL: identity transform with stray args fails closed at runtime")
  void sql_identityWithStrayArgsFailsClosed() throws Exception {
    PipelineIrDocument doc = sqlDoc("sqlIdentityArgs", true);
    MappingEntryIr bad = new MappingEntryIr();
    bad.setDocumentField("premiumSku");
    bad.setBackend("SKU");
    bad.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    bad.setTransform("identity");
    bad.setTransformArgs(List.of("stray"));
    doc.findResource("Q").getStages().getMapper().getMappings().add(bad);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            new PSPipelineIrService(tempDir),
            fakeSql(List.of(sqlRow("sku-1", 3, "sku-1"))));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("Q"), PipelineExecuteRequest.empty()));
    assertTrue(ex.getMessage().contains("Invalid mapper condition/transform"), ex.getMessage());
  }

  @Test
  @DisplayName("HTTP: all conditions suppressed returns empty document, never raw rows")
  void http_allSuppressedNotRaw() throws Exception {
    PipelineIrDocument doc = httpDoc("allSuppressed", bundledUrl());
    doc.findResource("items").getStages().getMapper().setAllowEmptyDocReturn(true);
    for (MappingEntryIr m : doc.findResource("items").getStages().getMapper().getMappings()) {
      m.setCondition("qty > 99");
    }
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals(0, result.getRowCount(), "suppressed rows must not leak raw backend fields");
    assertTrue(result.getRows() == null || result.getRows().isEmpty(), String.valueOf(result.getRows()));
  }

  @Test
  @DisplayName("HTTP: condition may name the document field (bound to the backend value)")
  void http_documentFieldAliasCondition() throws Exception {
    PipelineIrDocument doc = httpDoc("docFieldAlias", bundledUrl());
    MappingEntryIr premium = new MappingEntryIr();
    premium.setDocumentField("premiumSku");
    premium.setBackend("sku");
    premium.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
    premium.setCondition("premiumSku == 'SKU-2'");
    doc.findResource("items").getStages().getMapper().getMappings().add(premium);

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    assertFalse(result.getRows().get(0).containsKey("premiumSku"), result.getRows().get(0).toString());
    assertEquals("SKU-2", result.getRows().get(1).get("premiumSku"));
  }

  @Test
  @DisplayName("HTTP: exists-condition suppression with absent backend value is not raw fallback")
  void http_existsSuppressedNotRaw() throws Exception {
    PipelineIrDocument doc = httpDoc("existsSuppressed", bundledUrl());
    doc.findResource("items").getStages().getMapper().setAllowEmptyDocReturn(true);
    MappingEntryIr only = new MappingEntryIr();
    only.setDocumentField("x");
    only.setBackend("nosuch");
    only.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
    only.setCondition("nosuch exists");
    doc.findResource("items").getStages().getMapper()
        .setMappings(new java.util.ArrayList<>(List.of(only)));

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals(0, result.getRowCount(), "exists-suppressed rows must not leak raw backend fields");
  }

  @Test
  @DisplayName("SQL: all fields condition-suppressed yields empty result under both policies")
  void sql_allSuppressedEmptyDocPolicy() throws Exception {
    List<Map<String, Object>> canned =
        List.of(row("itemSku", "sku-1", "qty", 3), row("itemSku", "sku-2", "qty", 7));

    PipelineIrDocument allowed = sqlDoc("sqlAllSuppressedAllowed", true);
    for (MappingEntryIr m : allowed.findResource("Q").getStages().getMapper().getMappings()) {
      m.setCondition("qty > 99");
    }
    IPSPipelineRuntimeService runtimeAllowed =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), fakeSql(canned));
    PipelineExecuteResult allowedResult =
        runtimeAllowed.execute(allowed, allowed.findResource("Q"), PipelineExecuteRequest.empty());
    assertEquals(0, allowedResult.getRowCount(), "all-suppressed rows must drop, not append {}");

    PipelineIrDocument forced = sqlDoc("sqlAllSuppressedForced", false);
    for (MappingEntryIr m : forced.findResource("Q").getStages().getMapper().getMappings()) {
      m.setCondition("qty > 99");
    }
    IPSPipelineRuntimeService runtimeForced =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), fakeSql(canned));
    PipelineExecuteResult forcedResult =
        runtimeForced.execute(forced, forced.findResource("Q"), PipelineExecuteRequest.empty());
    assertEquals(1, forcedResult.getRowCount(), "forced policy contributes exactly one mimicked row");
  }

  @Test
  @DisplayName("HTTP: multi-field computed transform + Value-system request arg (#8551)")
  void http_multiFieldComputedTransformWithValueSystemArg() throws Exception {
    PipelineIrDocument doc = httpDoc("httpComputed", bundledUrl());
    MappingEntryIr total = new MappingEntryIr();
    total.setDocumentField("total");
    total.setBackend("qty");
    total.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
    total.setTransform("multiply");
    total.setTransformArgs(List.of("field:qty", "param:rate"));
    doc.findResource("items").getStages().getMapper().getMappings().add(total);

    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setParams(Map.of("rate", "2"));
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("items"), req);

    assertEquals(2, result.getRowCount());
    assertEquals(
        0,
        new java.math.BigDecimal("6")
            .compareTo((java.math.BigDecimal) result.getRows().get(0).get("total")));
    assertEquals(
        0,
        new java.math.BigDecimal("14")
            .compareTo((java.math.BigDecimal) result.getRows().get(1).get("total")));
  }

  @Test
  @DisplayName("HTTP: transform returning null keeps the mapped document instead of raw rows (#8551)")
  void http_nullTransformResultDoesNotFallBackToRawRows() throws Exception {
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor("returnnull", null, "null", 0, 0, false),
        (value, args, context, request) -> null);
    try {
      PipelineIrDocument doc = httpDoc("udfNull", bundledUrl());
      MappingEntryIr only = new MappingEntryIr();
      only.setDocumentField("total");
      only.setBackend("qty");
      only.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
      only.setTransform("returnnull");
      doc.findResource("items").getStages().getMapper().setMappings(
          new java.util.ArrayList<>(List.of(only)));

      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PipelineExecuteResult result =
          runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

      assertEquals(2, result.getRowCount());
      assertTrue(result.getRows().get(0).containsKey("total"));
      assertNull(result.getRows().get(0).get("total"));
      assertFalse(
          result.getRows().get(0).containsKey("sku"),
          "unmapped raw backend fields must not leak: " + result.getRows().get(0));
    } finally {
      PSPipelineUdfRegistry.unregister("returnnull");
    }
  }

  @Test
  @DisplayName("HTTP: explicit identity transform still allows raw-row fallback (#8551)")
  void http_explicitIdentityTransformKeepsClassicFallback() throws Exception {
    PipelineIrDocument doc = httpDoc("identityFallback", bundledUrl());
    MappingEntryIr mismatch = new MappingEntryIr();
    mismatch.setDocumentField("legacyField");
    mismatch.setBackend("classic/path/@missing");
    mismatch.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
    mismatch.setTransform("identity");
    doc.findResource("items").getStages().getMapper().setMappings(
        new java.util.ArrayList<>(List.of(mismatch)));

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("items"), PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    assertEquals("SKU-1", result.getRows().get(0).get("sku"));
    assertTrue(result.getRows().get(0).containsKey("qty"));
  }

  @Test
  @DisplayName("HTTP: registered UDF receives backend value and resolved request operand (#8551)")
  void http_udfTransformReceivesValueAndRequestOperand() throws Exception {
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor("testadd", null, "adds", 1, 1, false),
        (value, args, context, request) ->
            ((Number) value).doubleValue() + Double.parseDouble(String.valueOf(args.get(0))));
    try {
      PipelineIrDocument doc = httpDoc("udfHttp", bundledUrl());
      MappingEntryIr total = new MappingEntryIr();
      total.setDocumentField("total");
      total.setBackend("qty");
      total.setBackendKind(MappingEntryIr.BACKEND_KIND_OTHER);
      total.setTransform("testadd");
      total.setTransformArgs(List.of("param:rate"));
      doc.findResource("items").getStages().getMapper().getMappings().add(total);

      PipelineExecuteRequest req = PipelineExecuteRequest.empty();
      req.setParams(Map.of("rate", "2"));
      IPSPipelineRuntimeService runtime =
          new PSPipelineRuntimeService(new PSPipelineIrService(tempDir), throwingSql());
      PipelineExecuteResult result = runtime.execute(doc, doc.findResource("items"), req);

      assertEquals(2, result.getRowCount());
      assertEquals(5.0, result.getRows().get(0).get("total"));
      assertEquals(9.0, result.getRows().get(1).get("total"));
    } finally {
      PSPipelineUdfRegistry.unregister("testadd");
    }
  }

  @Test
  @DisplayName("SQL: post-projection computed transform + Value-system request arg + UDF (#8551)")
  void sql_postProjectionComputedTransformAndUdf() throws Exception {
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor(
            "decorate", null, "prefix with param", 1, 1, false),
        (value, args, context, request) ->
            args.get(0) + ":" + String.valueOf(value).toUpperCase());
    try {
      PipelineIrDocument doc = sqlDoc("sqlComputed", true);
      PipelineResourceIr res = doc.findResource("Q");
      MappingEntryIr total = new MappingEntryIr();
      total.setDocumentField("total");
      total.setBackend("QTY");
      total.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
      total.setTransform("multiply");
      total.setTransformArgs(List.of("field:qty", "param:rate"));
      res.getStages().getMapper().getMappings().add(total);
      MappingEntryIr decorated = new MappingEntryIr();
      decorated.setDocumentField("decorated");
      decorated.setBackend("SKU");
      decorated.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
      decorated.setTransform("decorate");
      decorated.setTransformArgs(List.of("param:tag"));
      res.getStages().getMapper().getMappings().add(decorated);

      PipelineExecuteRequest req = PipelineExecuteRequest.empty();
      req.setParams(Map.of("rate", "2", "tag", "PROD"));
      List<Map<String, Object>> rows =
          List.of(
              new LinkedHashMap<>(Map.of("itemSku", "sku-1", "QTY", 3, "SKU", "sku-1")),
              new LinkedHashMap<>(Map.of("itemSku", "sku-2", "QTY", 7, "SKU", "sku-2")));
      List<Map<String, Object>> out = PSPipelineSqlPlanner.applyMapperPostProjection(res, rows, req);

      assertEquals(2, out.size());
      assertEquals(
          0,
          new java.math.BigDecimal("6")
              .compareTo((java.math.BigDecimal) out.get(0).get("total")));
      assertEquals("PROD:SKU-2", out.get(1).get("decorated"));
    } finally {
      PSPipelineUdfRegistry.unregister("decorate");
    }
  }

  // ---- fixtures ----

  private static String bundledUrl() {
    return com.percussion.services.pipeline.http.PSPipelineHttpUrl.BUNDLED_FIXTURE_URL;
  }

  private static HttpServer startServer(String body) throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.setExecutor(Executors.newCachedThreadPool());
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    server.createContext(
        "/items",
        exchange -> {
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
          }
        });
    server.start();
    return server;
  }

  private static Map<String, Object> row(String k1, Object v1, String k2, Object v2) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put(k1, v1);
    row.put(k2, v2);
    return row;
  }

  private static Map<String, Object> sqlRow(String itemSku, int qty, String premiumSku) {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("itemSku", itemSku);
    row.put("qty", qty);
    row.put("premiumSku", premiumSku);
    return row;
  }

  private static MappingEntryIr mapping(
      String documentField, String backend, String kind, String transform) {
    MappingEntryIr m = new MappingEntryIr();
    m.setDocumentField(documentField);
    m.setBackend(backend);
    m.setBackendKind(kind);
    if (transform != null) {
      m.setTransform(transform);
    }
    return m;
  }

  private static PipelineIrDocument httpDoc(String app, String url) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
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
    mapper.setMappings(
        new java.util.ArrayList<>(
            List.of(
                mapping("sku", "sku", MappingEntryIr.BACKEND_KIND_OTHER, null),
                mapping("qty", "qty", MappingEntryIr.BACKEND_KIND_OTHER, null))));
    stages.setMapper(mapper);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static PipelineIrDocument sqlDoc(String app, boolean allowEmpty) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("Q");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setAlias("T");
    table.setTable("PSX_ADMINLOOKUP");
    tank.setTables(List.of(table));
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setAllowEmptyDocReturn(allowEmpty);
    mapper.setMappings(
        new java.util.ArrayList<>(
            List.of(
                mapping(
                    "itemSku", "SKU", MappingEntryIr.BACKEND_KIND_COLUMN, "upper"),
                mapping("qty", "QTY", MappingEntryIr.BACKEND_KIND_COLUMN, null))));
    stages.setMapper(mapper);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static IPSPipelineSqlAdapter fakeSql(List<Map<String, Object>> rows) {
    return new IPSPipelineSqlAdapter() {
      @Override
      public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
        return rows;
      }

      @Override
      public int update(PSPipelineSqlPlan plan) {
        return 0;
      }

      @Override
      public int updateAll(List<PSPipelineSqlPlan> plans, String transactionMode) {
        return 0;
      }
    };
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
