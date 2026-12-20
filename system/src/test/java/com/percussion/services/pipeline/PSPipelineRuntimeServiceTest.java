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

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.design.objectstore.PSAclEntry;
import com.percussion.services.pipeline.hooks.IPSPipelinePostExecuteHook;
import com.percussion.services.pipeline.hooks.IPSPipelinePreExecuteHook;
import com.percussion.services.pipeline.http.PSPipelineHttpAdapter;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.PipelineAclEntryIr;
import com.percussion.services.pipeline.model.PipelineEncryptorIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResultPageIr;
import com.percussion.services.pipeline.xsl.PSPipelineResultPagePath;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import com.percussion.services.pipeline.sql.PSJdbcPipelineSqlAdapter;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlan;
import com.percussion.services.pipeline.sql.PSPipelineSqlPlanner;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * H2-backed integration tests for Slice A pipeline runtime: query SQL adapter, JSON I/O, pre/post
 * hooks, and minimal insert path.
 */
@DisplayName("Pipeline runtime service (Slice A SQL + JSON + hooks)")
class PSPipelineRuntimeServiceTest {

  @TempDir Path tempDir;

  private String jdbcUrl;
  private IPSPipelineIrService irService;
  private PSJdbcPipelineSqlAdapter sqlAdapter;

  @BeforeEach
  void setUp() throws Exception {
    jdbcUrl = "jdbc:h2:mem:pipeline_rt_" + System.nanoTime() + ";DB_CLOSE_DELAY=-1";
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement()) {
      // Quote identifiers: VALUE (and others) are reserved in modern H2.
      st.execute(
          "CREATE TABLE \"PSX_ADMINLOOKUP\" ("
              // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
              // backslash chars here are Java string escapes quoting SQL identifiers, not a path join.
              + "\"TYPE\" VARCHAR(64), \"NAME\" VARCHAR(128), \"LOOKUPVALUE\" VARCHAR(256))");
      st.execute(
          "INSERT INTO \"PSX_ADMINLOOKUP\" (\"TYPE\", \"NAME\", \"LOOKUPVALUE\") VALUES "
              + "('workflow', 'wf1', '1'),"
              + "('workflow', 'wf2', '2'),"
              + "('locale', 'en-us', 'en')");
      st.execute(
          "CREATE TABLE \"PSX_LOOKUP_EXTRA\" ("
              // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
              // backslash chars here are Java string escapes quoting SQL identifiers, not a path join.
              + "\"LOOKUP_NAME\" VARCHAR(128), \"NOTE\" VARCHAR(256))");
      st.execute(
          "INSERT INTO \"PSX_LOOKUP_EXTRA\" (\"LOOKUP_NAME\", \"NOTE\") VALUES "
              + "('wf1', 'note-one'),"
              + "('wf2', 'note-two')");
    }
    irService = new PSPipelineIrService(tempDir);
    sqlAdapter =
        new PSJdbcPipelineSqlAdapter(
            () -> {
              try {
                return DriverManager.getConnection(jdbcUrl);
              } catch (java.sql.SQLException e) {
                throw new IllegalStateException("H2 connection failed", e);
              }
            });
  }

  @AfterEach
  void tearDown() throws Exception {
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement()) {
      st.execute("SHUTDOWN");
    } catch (Exception ignored) {
      // mem DB may already be gone
    }
  }

  @Test
  @DisplayName("query: generated SELECT + JSON params filter against H2")
  void executeQuery_generatedSelectWithParams() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("lookupApp", "DatasetQ");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest req =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));

    PipelineExecuteResult result = runtime.execute("lookupApp", "DatasetQ", req);

    assertEquals("lookupApp", result.getAppName());
    assertEquals("DatasetQ", result.getResourceName());
    assertEquals(PipelineResourceIr.KIND_QUERY, result.getKind());
    assertEquals("query", result.getOperation());
    assertEquals(2, result.getRowCount());
    assertEquals(2, result.getRows().size());
    assertEquals("workflow", result.getRows().get(0).get("Type"));
    assertTrue(
        result.getRows().stream().allMatch(r -> "workflow".equals(String.valueOf(r.get("Type")))));

    String json = PSPipelineExecuteJsonCodec.toJson(result);
    assertTrue(json.contains("\"rowCount\""));
    assertTrue(json.contains("workflow"));
    PipelineExecuteResult roundTrip = PSPipelineExecuteJsonCodec.resultFromJson(json);
    assertEquals(result.getRowCount(), roundTrip.getRowCount());
  }

  @Test
  @DisplayName("query: unpaged read returns every row with no paging block")
  void executeQuery_unpagedHasNoPagingMeta() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("unpagedApp", "DatasetQ");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute("unpagedApp", "DatasetQ", PipelineExecuteRequest.empty());

    assertEquals(3, result.getRowCount());
    assertNull(result.getPaging());
  }

  @Test
  @DisplayName("paging (PAG-03): pageSize slices rows and exposes counts + links")
  void executeQuery_pagedExposesPagingMeta() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("pagedApp", "DatasetQ");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setPage(2);
    req.setPageSize(1);
    PipelineExecuteResult result = runtime.execute("pagedApp", "DatasetQ", req);

    assertEquals(1, result.getRowCount());
    assertEquals(1, result.getRows().size());
    assertNotNull(result.getPaging());
    assertEquals(2, result.getPaging().getPage());
    assertEquals(1, result.getPaging().getPageSize());
    assertEquals(3, result.getPaging().getTotalCount());
    assertEquals(3, result.getPaging().getTotalPages());
    assertEquals(Integer.valueOf(1), result.getPaging().getFirst());
    assertEquals(Integer.valueOf(1), result.getPaging().getPrev());
    assertEquals(Integer.valueOf(3), result.getPaging().getNext());
    assertEquals(Integer.valueOf(3), result.getPaging().getLast());
    assertEquals(List.of(1, 2, 3), result.getPaging().getPages());

    String json = PSPipelineExecuteJsonCodec.toJson(result);
    assertTrue(json.contains("\"paging\""));
    assertTrue(json.contains("\"totalCount\""));
    PipelineExecuteResult roundTrip = PSPipelineExecuteJsonCodec.resultFromJson(json);
    assertNotNull(roundTrip.getPaging());
    assertEquals(3, roundTrip.getPaging().getTotalCount());
  }

  @Test
  @DisplayName("paging (PAG-03): pager stage caps size/pages and bounds the link window")
  void executeQuery_pagerStageCapsPaging() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("cappedApp", "DatasetQ");
    PipelineResourceIr res = doc.findResource("DatasetQ");
    res.getStages().getPager().setPresent(true);
    res.getStages().getPager().setMaxRowsPerPage(2);
    res.getStages().getPager().setMaxPages(1);
    res.getStages().getPager().setMaxPageLinks(1);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setPageSize(25);
    PipelineExecuteResult result = runtime.execute(doc, res, req);

    // Requested 25 capped to the pager maxRowsPerPage; maxPages truncates to one page.
    assertEquals(2, result.getRowCount());
    assertNotNull(result.getPaging());
    assertEquals(1, result.getPaging().getPage());
    assertEquals(2, result.getPaging().getPageSize());
    assertEquals(3, result.getPaging().getTotalCount());
    assertEquals(1, result.getPaging().getTotalPages());
    assertNull(result.getPaging().getPrev());
    assertNull(result.getPaging().getNext());
    assertEquals(List.of(1), result.getPaging().getPages());
  }

  @Test
  @DisplayName("paging (PAG-03): page past the end clamps to the last page")
  void executeQuery_pagePastEndClampsToLastPage() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("clampApp", "DatasetQ");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setPage(9);
    req.setPageSize(2);
    PipelineExecuteResult result = runtime.execute("clampApp", "DatasetQ", req);

    assertNotNull(result.getPaging());
    assertEquals(2, result.getPaging().getPage());
    assertEquals(2, result.getPaging().getTotalPages());
    assertEquals(1, result.getRows().size());
  }

  @Test
  @DisplayName("paging (PAG-03): page/pageSize below 1 fail closed")
  void executeQuery_invalidPagingFailsClosed() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("badPageApp", "DatasetQ");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest badPage = PipelineExecuteRequest.empty();
    badPage.setPage(0);
    badPage.setPageSize(2);
    assertThrows(
        PSPipelineIrException.class, () -> runtime.execute("badPageApp", "DatasetQ", badPage));
    PipelineExecuteRequest badSize = PipelineExecuteRequest.empty();
    badSize.setPageSize(0);
    assertThrows(
        PSPipelineIrException.class, () -> runtime.execute("badPageApp", "DatasetQ", badSize));
  }

  @Test
  @DisplayName("paging (PAG-03): invalid paging rejects before hooks or adapters run")
  void executeQuery_invalidPagingSkipsHooksAndAdapters() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("earlyRejectApp", "DatasetQ");
    irService.save(doc);
    AtomicInteger hookCalls = new AtomicInteger();
    IPSPipelinePreExecuteHook counting = ctx -> hookCalls.incrementAndGet();
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            irService, sqlAdapter, new PSPipelineHttpAdapter(), List.of(counting), List.of());

    PipelineExecuteRequest badPage = PipelineExecuteRequest.empty();
    badPage.setPage(0);
    badPage.setPageSize(2);
    assertThrows(
        PSPipelineIrException.class,
        () -> runtime.execute("earlyRejectApp", "DatasetQ", badPage));
    assertEquals(0, hookCalls.get());
  }

  @Test
  @DisplayName("paging (PAG-03): huge pageSize never overflows the slice math")
  void executeQuery_hugePageSizeServesOnePage() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("hugePageApp", "DatasetQ");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setPageSize(Integer.MAX_VALUE);
    PipelineExecuteResult result = runtime.execute("hugePageApp", "DatasetQ", req);

    assertEquals(3, result.getRowCount());
    assertNotNull(result.getPaging());
    assertEquals(1, result.getPaging().getPage());
    assertEquals(Integer.MAX_VALUE, result.getPaging().getPageSize());
    assertEquals(3, result.getPaging().getTotalCount());
    assertEquals(1, result.getPaging().getTotalPages());
    assertEquals(List.of(1), result.getPaging().getPages());
  }

  @Test
  @DisplayName("query: load saved IR and execute end-to-end")
  void execute_fromSavedIr() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("savedApp", "R1");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute("savedApp", "R1", PipelineExecuteRequest.empty());

    assertEquals(3, result.getRowCount());
    assertEquals(3, result.getRows().size());
  }

  @Test
  @DisplayName("HTML request extension applies bundled result-page XSL")
  void execute_htmlResultPageAppliesXsl() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("xslApp", "DatasetQ");
    PipelineResourceIr res = doc.findResource("DatasetQ");
    PipelineResultPageIr page = new PipelineResultPageIr();
    page.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
    page.setRequestExtension(".html");
    page.setMimeType("text/html");
    res.setResultPage(page);
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setRequestExtension(".html");
    PipelineExecuteResult result = runtime.execute("xslApp", "DatasetQ", req);
    assertNotNull(result.getHtml());
    assertTrue(result.getHtml().contains("PIPE-XSL-HTML"), result.getHtml());
    assertEquals(Boolean.TRUE, result.getMeta().get("resultPageApplied"));
    assertEquals("text/html", result.getMeta().get("contentType"));
    assertTrue(result.getRowCount() > 0);
  }

  @Test
  @DisplayName("JSON execute skips XSL even when result page is bound")
  void execute_jsonSkipsXslWhenResultPagePresent() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("xslSkip", "DatasetQ");
    PipelineResourceIr res = doc.findResource("DatasetQ");
    PipelineResultPageIr page = new PipelineResultPageIr();
    page.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
    res.setResultPage(page);
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute("xslSkip", "DatasetQ", PipelineExecuteRequest.empty());
    assertNull(result.getHtml());
    assertFalse(Boolean.TRUE.equals(result.getMeta().get("resultPageApplied")));

    PipelineExecuteRequest json = PipelineExecuteRequest.empty();
    json.setRequestExtension(".json");
    json.setAccept("application/json");
    PipelineExecuteResult jsonResult = runtime.execute("xslSkip", "DatasetQ", json);
    assertNull(jsonResult.getHtml());
    assertEquals("application/json", jsonResult.getMeta().get("contentType"));
    assertEquals(Boolean.FALSE, jsonResult.getMeta().get("resultPageApplied"));
    assertTrue(jsonResult.getRowCount() > 0);

    PipelineExecuteRequest jsonOverHtml = PipelineExecuteRequest.empty();
    jsonOverHtml.setRequestExtension(".json");
    jsonOverHtml.setAccept("text/html");
    PipelineExecuteResult jsonOverHtmlResult = runtime.execute("xslSkip", "DatasetQ", jsonOverHtml);
    assertNull(jsonOverHtmlResult.getHtml());
    assertEquals(Boolean.FALSE, jsonOverHtmlResult.getMeta().get("resultPageApplied"));
  }

  @Test
  @DisplayName("XML execute returns untransformed row XML when a result page is bound")
  void execute_xmlSkipsXslWhenResultPagePresent() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("xslXml", "DatasetQ");
    PipelineResourceIr res = doc.findResource("DatasetQ");
    PipelineResultPageIr page = new PipelineResultPageIr();
    page.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
    res.setResultPage(page);
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest xml = PipelineExecuteRequest.empty();
    xml.setRequestExtension(".xml");
    PipelineExecuteResult result = runtime.execute("xslXml", "DatasetQ", xml);
    assertNull(result.getHtml());
    assertNotNull(result.getXml());
    assertTrue(result.getXml().contains("<rows>"), result.getXml());
    assertFalse(result.getXml().contains("PIPE-XSL-HTML"), result.getXml());
    assertEquals("text/xml", result.getMeta().get("contentType"));
    assertEquals(Boolean.FALSE, result.getMeta().get("resultPageApplied"));
  }

  @Test
  @DisplayName("presentation=none leaves HTML invoke untransformed")
  void execute_presentationNoneSkipsHtmlXsl() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("xslNone", "DatasetQ");
    PipelineResourceIr res = doc.findResource("DatasetQ");
    PipelineResultPageIr page = new PipelineResultPageIr();
    page.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
    page.setPresentation(PipelineResultPageIr.PRESENTATION_NONE);
    res.setResultPage(page);
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteRequest html = PipelineExecuteRequest.empty();
    html.setRequestExtension(".html");
    html.setAccept("text/html");
    PipelineExecuteResult result = runtime.execute("xslNone", "DatasetQ", html);
    assertNull(result.getHtml());
    assertNotNull(result.getXml());
    assertFalse(result.getXml().contains("PIPE-XSL-HTML"), result.getXml());
    assertEquals(Boolean.FALSE, result.getMeta().get("resultPageApplied"));
    assertEquals(PipelineResultPageIr.PRESENTATION_NONE, result.getMeta().get("presentation"));
  }

  @Test
  @DisplayName("tracing: last-trace records stages and redacts secrets")
  void execute_withTracing_recordsSanitizedLastTrace() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("traceApp", "DatasetQ");
    doc.getApp().setTracingEnabled(true);
    irService.save(doc);

    PSPipelineRequestTraceStore store = new PSPipelineRequestTraceStore();
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            irService, sqlAdapter, new PSPipelineHttpAdapter(), List.of(), List.of(), store);

    Map<String, Object> params = new LinkedHashMap<>();
    params.put("TYPE", "workflow");
    params.put("password", "s3cret-password-value");
    params.put("token", "s3cret-token-value");
    params.put("Authorization", "Bearer s3cret-auth-value");
    PipelineExecuteResult result =
        runtime.execute("traceApp", "DatasetQ", PipelineExecuteRequest.ofParams(params));
    assertEquals(2, result.getRowCount());

    PipelineRequestTrace trace = runtime.getLastTrace("traceApp");
    assertNotNull(trace);
    assertEquals("traceApp", trace.getAppName());
    assertEquals("DatasetQ", trace.getResourceName());
    assertEquals("query", trace.getOperation());
    assertTrue(trace.isTracingEnabled());
    assertFalse(trace.getStages().isEmpty());
    assertTrue(trace.getStages().stream().anyMatch(s -> "adapter".equals(s.getName())));
    assertEquals(PSPipelineRequestTraceSanitizer.REDACTED, trace.getRequestParams().get("password"));
    assertEquals(PSPipelineRequestTraceSanitizer.REDACTED, trace.getRequestParams().get("token"));
    assertEquals(
        PSPipelineRequestTraceSanitizer.REDACTED, trace.getRequestParams().get("Authorization"));
    assertEquals("workflow", trace.getRequestParams().get("TYPE"));
    assertFalse(trace.getStages().toString().contains("s3cret"));
    assertFalse(String.valueOf(trace.getRequestParams()).contains("s3cret"));

    runtime.clearLastTrace("traceApp");
    assertNull(runtime.getLastTrace("traceApp"));
  }

  @Test
  @DisplayName("tracing off: execute does not write last-trace")
  void execute_withoutTracing_doesNotRecordLastTrace() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("quietApp", "DatasetQ");
    irService.save(doc);
    PSPipelineRequestTraceStore store = new PSPipelineRequestTraceStore();
    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            irService, sqlAdapter, new PSPipelineHttpAdapter(), List.of(), List.of(), store);
    runtime.execute("quietApp", "DatasetQ", PipelineExecuteRequest.empty());
    assertNull(runtime.getLastTrace("quietApp"));
  }

  @Test
  @DisplayName("query: nativeStatement parameterized escape hatch")
  void executeQuery_nativeStatement() throws Exception {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("nativeApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("NativeQ");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_NATIVE);
    selector.setNativeStatement(
        "SELECT \"TYPE\" AS \"Type\", \"NAME\" AS \"Name\" FROM \"PSX_ADMINLOOKUP\""
            + " WHERE \"TYPE\" = :type");
    stages.setSelector(selector);
    // still need tank/mapper empty ok for native path
    res.setStages(stages);
    doc.getResources().add(res);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute(
            doc, res, PipelineExecuteRequest.ofParams(Map.of("type", "locale")));

    assertEquals(1, result.getRowCount());
    assertEquals("locale", result.getRows().get(0).get("Type"));
    assertEquals("en-us", result.getRows().get(0).get("Name"));
  }

  @Test
  @DisplayName("security: native multi-statement and non-SELECT rejected")
  void nativeSql_rejectsUnsafe() {
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineSqlPlanner.planQuery(
                nativeOnlyResource("SELECT 1; DROP TABLE X"),
                PipelineExecuteRequest.empty()));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineSqlPlanner.planQuery(
                nativeOnlyResource("DELETE FROM PSX_ADMINLOOKUP"),
                PipelineExecuteRequest.empty()));
  }

  @Test
  @DisplayName("security: native keyword inside string literal is not rejected")
  void nativeSql_allowsKeywordInsideStringLiteral() throws Exception {
    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(
            nativeOnlyResource("SELECT * FROM t WHERE name = 'EXEC sp'"),
            PipelineExecuteRequest.empty());
    assertNotNull(plan);
    assertTrue(plan.getSql().contains("'EXEC sp'") || plan.getSql().toUpperCase().contains("SELECT"));
  }

  @Test
  @DisplayName("generated SELECT dedupes case-variant params onto one WHERE bind")
  void generatedSelect_dedupesCaseVariantParams() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("dedupeApp", "D1");
    PipelineResourceIr res = doc.findResource("D1");
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("TYPE", "workflow");
    params.put("type", "locale"); // same mapped column; first entry wins
    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.ofParams(params));
    String sql = plan.getSql();
    // Only one equality on TYPE column
    int idx = sql.indexOf("\"TYPE\" = ?");
    assertTrue(idx >= 0, sql);
    assertEquals(-1, sql.indexOf("\"TYPE\" = ?", idx + 1), sql);
    assertEquals(1, plan.getParameters().size());
    assertEquals("workflow", plan.getParameters().get(0));
  }

  @Test
  @DisplayName("where-clause IR: PARAM filter executes against H2 (classic import shape)")
  void executeQuery_whereClauseIrParam() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("whereIrApp", "W1");
    PipelineResourceIr res = doc.findResource("W1");
    SelectorStageIr selector = res.getStages().getSelector();
    WhereClauseIr clause = new WhereClauseIr();
    clause.setLeftKind(WhereClauseIr.KIND_COLUMN);
    clause.setLeft("PSX_ADMINLOOKUP.TYPE");
    clause.setOperator("=");
    clause.setRightKind(WhereClauseIr.KIND_PARAM);
    clause.setRight("sys_key");
    clause.setBooleanOp(WhereClauseIr.BOOL_AND);
    clause.setOmitWhenNull(false);
    selector.setWhereClauses(List.of(clause));
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute(
            "whereIrApp", "W1", PipelineExecuteRequest.ofParams(Map.of("sys_key", "locale")));

    assertEquals(1, result.getRowCount());
    assertEquals("locale", result.getRows().get(0).get("Type"));
  }

  @Test
  @DisplayName("where-clause IR: LIKE + LITERAL bind; omitWhenNull skips missing param")
  void planQuery_whereClauseIrLikeAndOmit() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("likeApp", "L1");
    PipelineResourceIr res = doc.findResource("L1");
    SelectorStageIr selector = res.getStages().getSelector();

    WhereClauseIr typeLike = new WhereClauseIr();
    typeLike.setLeftKind(WhereClauseIr.KIND_COLUMN);
    typeLike.setLeft("TYPE");
    typeLike.setOperator("LIKE");
    typeLike.setRightKind(WhereClauseIr.KIND_LITERAL);
    typeLike.setRight("work%");
    typeLike.setBooleanOp(WhereClauseIr.BOOL_AND);

    WhereClauseIr optionalName = new WhereClauseIr();
    optionalName.setLeftKind(WhereClauseIr.KIND_COLUMN);
    optionalName.setLeft("NAME");
    optionalName.setOperator("=");
    optionalName.setRightKind(WhereClauseIr.KIND_PARAM);
    optionalName.setRight("nameFilter");
    optionalName.setOmitWhenNull(true);
    optionalName.setBooleanOp(WhereClauseIr.BOOL_AND);

    selector.setWhereClauses(List.of(typeLike, optionalName));

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    String sql = plan.getSql();
    assertTrue(sql.contains("\"TYPE\" LIKE ?"), sql);
    assertFalse(
        sql.contains("\"NAME\" = ?"), "optional param must not appear in WHERE: " + sql);
    assertEquals(List.of("work%"), plan.getParameters());

    // With param present, both predicates appear
    PSPipelineSqlPlan plan2 =
        PSPipelineSqlPlanner.planQuery(
            res, PipelineExecuteRequest.ofParams(Map.of("nameFilter", "wf1")));
    assertTrue(plan2.getSql().contains("\"TYPE\" LIKE ?"), plan2.getSql());
    assertTrue(plan2.getSql().contains("\"NAME\" = ?"), plan2.getSql());
    assertTrue(plan2.getSql().contains(" AND "), plan2.getSql());
    assertEquals(List.of("work%", "wf1"), plan2.getParameters());
  }

  @Test
  @DisplayName("where-clause IR: OR connector and missing required PARAM rejected")
  void planQuery_whereClauseIrOrAndMissingParam() {
    PipelineIrDocument doc = nativeQueryDoc("orApp", "O1");
    PipelineResourceIr res = doc.findResource("O1");
    SelectorStageIr selector = res.getStages().getSelector();

    WhereClauseIr a = new WhereClauseIr();
    a.setLeftKind(WhereClauseIr.KIND_COLUMN);
    a.setLeft("TYPE");
    a.setOperator("=");
    a.setRightKind(WhereClauseIr.KIND_LITERAL);
    a.setRight("workflow");
    a.setBooleanOp(WhereClauseIr.BOOL_OR);

    WhereClauseIr b = new WhereClauseIr();
    b.setLeftKind(WhereClauseIr.KIND_COLUMN);
    b.setLeft("TYPE");
    b.setOperator("=");
    b.setRightKind(WhereClauseIr.KIND_PARAM);
    b.setRight("altType");
    b.setOmitWhenNull(false);

    selector.setWhereClauses(List.of(a, b));

    PSPipelineIrException missing =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(missing.getMessage().contains("altType"), missing.getMessage());
  }

  @Test
  @DisplayName("nested filter group compiles parenthesized AND/OR WHERE")
  void planQuery_nestedFilterGroupParentheses() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("nestedFgApp", "N1");
    PipelineResourceIr res = doc.findResource("N1");
    SelectorStageIr selector = res.getStages().getSelector();
    FilterGroupIr typeWorkflow = new FilterGroupIr();
    typeWorkflow.setType(FilterGroupIr.TYPE_PREDICATE);
    typeWorkflow.setLeftKind(WhereClauseIr.KIND_COLUMN);
    typeWorkflow.setLeft("TYPE");
    typeWorkflow.setOperator("=");
    typeWorkflow.setRightKind(WhereClauseIr.KIND_LITERAL);
    typeWorkflow.setRight("workflow");
    FilterGroupIr typeLocale = new FilterGroupIr();
    typeLocale.setType(FilterGroupIr.TYPE_PREDICATE);
    typeLocale.setLeftKind(WhereClauseIr.KIND_COLUMN);
    typeLocale.setLeft("TYPE");
    typeLocale.setOperator("=");
    typeLocale.setRightKind(WhereClauseIr.KIND_LITERAL);
    typeLocale.setRight("locale");
    FilterGroupIr orGroup = new FilterGroupIr();
    orGroup.setType(FilterGroupIr.TYPE_GROUP);
    orGroup.setOp(FilterGroupIr.OP_OR);
    orGroup.setChildren(List.of(typeWorkflow, typeLocale));
    FilterGroupIr nameLike = new FilterGroupIr();
    nameLike.setType(FilterGroupIr.TYPE_PREDICATE);
    nameLike.setLeftKind(WhereClauseIr.KIND_COLUMN);
    nameLike.setLeft("NAME");
    nameLike.setOperator("LIKE");
    nameLike.setRightKind(WhereClauseIr.KIND_LITERAL);
    nameLike.setRight("%");
    FilterGroupIr root = new FilterGroupIr();
    root.setType(FilterGroupIr.TYPE_GROUP);
    root.setOp(FilterGroupIr.OP_AND);
    root.setChildren(List.of(orGroup, nameLike));
    selector.setFilterGroup(root);

    PSPipelineSqlPlan plan = PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty());
    String sql = plan.getSql();
    assertTrue(sql.contains("WHERE ("), sql);
    assertTrue(sql.contains(" OR "), sql);
    assertTrue(sql.contains(" AND "), sql);
    assertTrue(sql.contains("\"TYPE\" = ?"), sql);
    assertTrue(sql.contains("\"NAME\" LIKE ?"), sql);
    assertEquals(List.of("workflow", "locale", "%"), plan.getParameters());
  }

  @Test
  @DisplayName("product limit: joinCount > 0 without join edges rejected")
  void planQuery_rejectsJoinCountWithoutEdges() {
    PipelineIrDocument doc = nativeQueryDoc("joinApp", "J1");
    PipelineResourceIr res = doc.findResource("J1");
    res.getStages().getBackendTank().setJoinCount(1);
    res.getStages().getBackendTank().setJoins(List.of());

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(
        ex.getMessage().contains(PSPipelineSqlPlanner.JOIN_PRODUCT_LIMIT_MESSAGE)
            || ex.getMessage().contains("backendTank.joins"),
        ex.getMessage());
    assertTrue(ex.getMessage().contains("J1"), ex.getMessage());
  }

  @Test
  @DisplayName("product limit: multi-table tank without join edges rejected")
  void planQuery_rejectsMultiTableWithoutJoin() {
    PipelineIrDocument doc = nativeQueryDoc("mtApp", "M1");
    PipelineResourceIr res = doc.findResource("M1");
    BackendTableRefIr t2 = new BackendTableRefIr();
    t2.setTable("OTHER");
    t2.setAlias("OTHER");
    List<BackendTableRefIr> tables = new ArrayList<>(res.getStages().getBackendTank().getTables());
    tables.add(t2);
    res.getStages().getBackendTank().setTables(tables);
    res.getStages().getBackendTank().setJoinCount(0);
    res.getStages().getBackendTank().setJoins(List.of());

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(
        ex.getMessage().contains(PSPipelineSqlPlanner.JOIN_PRODUCT_LIMIT_MESSAGE)
            || ex.getMessage().contains("joins"),
        ex.getMessage());
  }

  @Test
  @DisplayName("join-graph: INNER JOIN generates parameterized multi-table SELECT")
  void planQuery_innerJoinSql() throws Exception {
    PipelineIrDocument doc = nativeJoinQueryDoc("innerPlan", "IJ", BackendJoinIr.TYPE_INNER);
    PipelineResourceIr res = doc.findResource("IJ");

    PSPipelineSqlPlan plan =
        PSPipelineSqlPlanner.planQuery(
            res, PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));

    String sql = plan.getSql();
    assertTrue(sql.contains("INNER JOIN"), sql);
    assertTrue(sql.contains("\"PSX_ADMINLOOKUP\" \"L\""), sql);
    assertTrue(sql.contains("\"PSX_LOOKUP_EXTRA\" \"X\""), sql);
    assertTrue(sql.contains("ON \"L\".\"NAME\" = \"X\".\"LOOKUP_NAME\""), sql);
    assertTrue(sql.contains("\"L\".\"TYPE\" = ?") || sql.contains("\"TYPE\" = ?"), sql);
    assertEquals(List.of("workflow"), plan.getParameters());
    assertTrue(plan.getDescription().contains("join"), plan.getDescription());
  }

  @Test
  @DisplayName("join-graph: INNER JOIN executes against H2")
  void executeQuery_innerJoinH2() throws Exception {
    PipelineIrDocument doc = nativeJoinQueryDoc("innerH2", "IJH", BackendJoinIr.TYPE_INNER);
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute(
            "innerH2", "IJH", PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));

    assertEquals(2, result.getRowCount());
    assertTrue(
        result.getRows().stream()
            .allMatch(r -> String.valueOf(r.get("Type")).equals("workflow")));
    assertTrue(
        result.getRows().stream()
            .map(r -> String.valueOf(r.get("Note")))
            .anyMatch(n -> n.startsWith("note-")));
  }

  @Test
  @DisplayName("join-graph: LEFT OUTER JOIN executes against H2 (orphan left row kept)")
  void executeQuery_leftOuterJoinH2() throws Exception {
    PipelineIrDocument doc = nativeJoinQueryDoc("leftH2", "LJH", BackendJoinIr.TYPE_LEFT);
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    // locale has no matching PSX_LOOKUP_EXTRA row — INNER would drop it; LEFT keeps it.
    PipelineExecuteResult result =
        runtime.execute(
            "leftH2", "LJH", PipelineExecuteRequest.ofParams(Map.of("TYPE", "locale")));

    assertEquals(1, result.getRowCount());
    assertEquals("locale", result.getRows().get(0).get("Type"));
    assertEquals("en-us", result.getRows().get(0).get("Name"));
    assertNull(result.getRows().get(0).get("Note"));
  }

  @Test
  @DisplayName("join-graph: translator edges rejected")
  void planQuery_rejectsJoinTranslator() {
    PipelineIrDocument doc = nativeJoinQueryDoc("trApp", "TR", BackendJoinIr.TYPE_INNER);
    PipelineResourceIr res = doc.findResource("TR");
    res.getStages().getBackendTank().getJoins().get(0).setTranslatorPresent(true);

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planQuery(res, PipelineExecuteRequest.empty()));
    assertTrue(
        ex.getMessage().contains(PSPipelineSqlPlanner.JOIN_TRANSLATOR_LIMIT_MESSAGE)
            || ex.getMessage().contains("translator"),
        ex.getMessage());
  }

  @Test
  @DisplayName("where-clause IR executes LIKE against H2 end-to-end")
  void executeQuery_whereClauseIrLikeH2() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("likeH2", "LH");
    PipelineResourceIr res = doc.findResource("LH");
    WhereClauseIr clause = new WhereClauseIr();
    clause.setLeftKind(WhereClauseIr.KIND_COLUMN);
    clause.setLeft("NAME");
    clause.setOperator("LIKE");
    clause.setRightKind(WhereClauseIr.KIND_LITERAL);
    clause.setRight("wf%");
    res.getStages().getSelector().setWhereClauses(List.of(clause));
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineExecuteResult result =
        runtime.execute("likeH2", "LH", PipelineExecuteRequest.empty());

    assertEquals(2, result.getRowCount());
    assertTrue(
        result.getRows().stream()
            .allMatch(r -> String.valueOf(r.get("Name")).startsWith("wf")));
  }

  @Test
  @DisplayName("execute rejects resource not owned by document")
  void execute_rejectsForeignResource() {
    PipelineIrDocument doc = nativeQueryDoc("ownApp", "R1");
    PipelineIrDocument other = nativeQueryDoc("otherApp", "R1");
    PipelineResourceIr foreign = other.findResource("R1");
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    assertThrows(
        PSPipelineIrException.class,
        () -> runtime.execute(doc, foreign, PipelineExecuteRequest.empty()));
  }

  @Test
  @DisplayName("pre and post Java hooks fire on execute path")
  void hooks_preAndPostInvoked() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("hookApp", "HQ");
    AtomicInteger pre = new AtomicInteger();
    AtomicInteger post = new AtomicInteger();

    IPSPipelinePreExecuteHook preHook =
        ctx -> {
          pre.incrementAndGet();
          ctx.addTrace("pre:test");
          // inject filter via mutable request
          ctx.getRequest().getParams().put("TYPE", "locale");
        };
    IPSPipelinePostExecuteHook postHook =
        (ctx, result) -> {
          post.incrementAndGet();
          ctx.addTrace("post:test");
          result.getMeta().put("hooked", true);
        };

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(
            irService, sqlAdapter, List.of(preHook), List.of(postHook));

    PipelineExecuteResult result =
        runtime.execute(doc, doc.findResource("HQ"), PipelineExecuteRequest.empty());

    assertEquals(1, pre.get());
    assertEquals(1, post.get());
    assertEquals(1, result.getRowCount());
    assertEquals("locale", result.getRows().get(0).get("Type"));
    assertTrue(result.getHookTrace().contains("pre:test"));
    assertTrue(result.getHookTrace().contains("post:test"));
    assertEquals(true, result.getMeta().get("hooked"));
  }

  @Test
  @DisplayName("update: minimal INSERT via SQL adapter")
  void executeInsert_minimal() throws Exception {
    PipelineIrDocument doc = nativeUpdateDoc("updApp", "Ins");
    irService.save(doc);

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "community");
    row.put("NAME", "c1");
    row.put("LOOKUPVALUE", "99");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PipelineExecuteResult result = runtime.execute("updApp", "Ins", req);
    assertEquals("insert", result.getOperation());
    assertEquals(1, result.getAffectedRows());

    // verify via query resource
    PipelineIrDocument qdoc = nativeQueryDoc("q2", "Q2");
    PipelineExecuteResult q =
        runtime.execute(
            qdoc,
            qdoc.findResource("Q2"),
            PipelineExecuteRequest.ofParams(Map.of("TYPE", "community")));
    assertEquals(1, q.getRowCount());
    assertEquals("c1", q.getRows().get(0).get("Name"));
  }

  @Test
  @DisplayName("update: UPDATE when allowUpdate; SET non-keys WHERE keyColumns")
  void executeUpdate_whenAllowed() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updAll", "Upd", true, true, false);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "42");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setKeyColumns(List.of("TYPE", "NAME"));
    req.setRows(List.of(row));

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Upd"), req);
    assertEquals("update", result.getOperation());
    assertEquals(1, result.getAffectedRows());

    PipelineIrDocument qdoc = nativeQueryDoc("qUpd", "Q");
    PipelineExecuteResult q =
        runtime.execute(
            qdoc,
            qdoc.findResource("Q"),
            PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow", "NAME", "wf1")));
    assertEquals(1, q.getRowCount());
    assertEquals("42", String.valueOf(q.getRows().get(0).get("Value")));
  }

  @Test
  @DisplayName("update: DELETE when allowDelete")
  void executeDelete_whenAllowed() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("delApp", "Del", false, false, true);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "locale");
    row.put("NAME", "en-us");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setKeyColumns(List.of("TYPE", "NAME"));
    req.setRows(List.of(row));

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Del"), req);
    assertEquals("delete", result.getOperation());
    assertEquals(1, result.getAffectedRows());

    PipelineIrDocument qdoc = nativeQueryDoc("qDel", "Q");
    // MAP-07: the no-match query asserts the truly-empty document, so opt into
    // allowEmptyDocReturn (the default false policy would mimic one all-null row).
    qdoc.findResource("Q").getStages().getMapper().setAllowEmptyDocReturn(true);
    PipelineExecuteResult q =
        runtime.execute(
            qdoc,
            qdoc.findResource("Q"),
            PipelineExecuteRequest.ofParams(Map.of("TYPE", "locale")));
    assertEquals(0, q.getRowCount());
  }

  @Test
  @DisplayName("update: falls back to persisted updater keyColumns when request supplies none")
  void executeUpdate_fallsBackToPersistedKeys() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updPersist", "Upd", false, true, false);
    doc.findResource("Upd").getStages().getUpdater().setKeyColumns(List.of("TYPE", "NAME"));
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "42");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    // Planner proof: WHERE uses both persisted keys with no request keys.
    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    assertTrue(sql.contains("\"TYPE\" = ?"), () -> "WHERE must use persisted TYPE: " + sql);
    assertTrue(sql.contains("\"NAME\" = ?"), () -> "WHERE must use persisted NAME: " + sql);

    // Live proof: execute without request keys updates exactly the keyed row.
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Upd"), req);
    assertEquals("update", result.getOperation());
    assertEquals(1, result.getAffectedRows());

    PipelineIrDocument qdoc = nativeQueryDoc("qUpdPersist", "Q");
    PipelineExecuteResult q =
        runtime.execute(
            qdoc,
            qdoc.findResource("Q"),
            PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow", "NAME", "wf1")));
    assertEquals(1, q.getRowCount());
    assertEquals("42", String.valueOf(q.getRows().get(0).get("Value")));
  }

  @Test
  @DisplayName("update: request keyColumns win over persisted updater keys")
  void planUpdates_requestKeysBeatPersistedKeys() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updPrecedence", "Upd", false, true, false);
    doc.findResource("Upd").getStages().getUpdater().setKeyColumns(List.of("TYPE", "NAME"));

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "7");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setKeyColumns(List.of("TYPE"));
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    String where = sql.substring(sql.indexOf(" WHERE ") + 7);
    assertTrue(where.contains("\"TYPE\" = ?"), () -> "WHERE must use request TYPE: " + sql);
    assertFalse(where.contains("\"NAME\" = ?"), () -> "WHERE must not use persisted NAME: " + sql);
  }

  @Test
  @DisplayName("update: persisted updater keys win over mapped request params")
  void planUpdates_persistedKeysBeatMappedParams() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updPersistParams", "Upd", false, true, false);
    doc.findResource("Upd").getStages().getUpdater().setKeyColumns(List.of("NAME"));

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "9");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setParams(new LinkedHashMap<>(Map.of("TYPE", "workflow")));
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    assertTrue(sql.contains("\"NAME\" = ?"), () -> "WHERE must use persisted NAME: " + sql);
    assertFalse(sql.contains("\"TYPE\" = ?"), () -> "WHERE must not use mapped param TYPE: " + sql);
  }

  @Test
  @DisplayName("update: persisted updater key unknown to mappings fails closed")
  void planUpdates_persistedUnknownKeyFailsClosed() {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updPersistBad", "Upd", false, true, false);
    doc.findResource("Upd").getStages().getUpdater().setKeyColumns(List.of("NOPE"));

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "1");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req));
    assertTrue(
        ex.getMessage().contains("persisted updater keyColumns"),
        () -> "message should name persisted keys: " + ex.getMessage());
  }

  @Test
  @DisplayName("update: qualified persisted keys (classic ALIAS.COLUMN shape) resolve to bare columns")
  void planUpdates_qualifiedPersistedKeysResolve() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updPersistQual", "Upd", false, true, false);
    doc.findResource("Upd")
        .getStages()
        .getUpdater()
        .setKeyColumns(List.of("PSX_ADMINLOOKUP.TYPE", "PSX_ADMINLOOKUP.NAME"));

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "11");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    assertTrue(sql.contains("\"TYPE\" = ?"), () -> "WHERE must use bare TYPE: " + sql);
    assertTrue(sql.contains("\"NAME\" = ?"), () -> "WHERE must use bare NAME: " + sql);
  }

  @Test
  @DisplayName("update: persisted key colliding with another mapping's alias binds its own column")
  void planUpdates_persistedKeyCollisionBindsBackendColumn() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updPersistCollide", "Upd", false, true, false);
    // m1's document alias "NAME" collides with the persisted backend key; the key must bind m2's
    // NAME column (backend-column-only match), never m1's STATUS via the alias.
    doc.findResource("Upd")
        .getStages()
        .getMapper()
        .setMappings(
            List.of(
                mapping("NAME", "T.STATUS"),
                mapping("Properties/@Name", "T.NAME"),
                mapping("Properties/@Value", "T.LOOKUPVALUE")));
    doc.findResource("Upd").getStages().getUpdater().setKeyColumns(List.of("NAME"));

    // Decoy STATUS (m1's backend column) must not leak into the WHERE bind: the row carries
    // m1's column value "active" alongside the key's own NAME value "wf1", so a value
    // resolution that re-selects the alias owner binds 'active' instead of 'wf1'.
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("STATUS", "active");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "42");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    String where = sql.substring(sql.indexOf(" WHERE ") + 7);
    assertTrue(
        where.contains("\"NAME\" = ?"),
        () -> "WHERE must use the key's own column NAME: " + sql);
    assertFalse(
        where.contains("\"STATUS\" = ?"),
        () -> "WHERE must not bind the alias owner's STATUS: " + sql);
    assertEquals(
        List.of("active", "42", "wf1"),
        plans.get(0).getParameters(),
        () -> "SET binds (STATUS, LOOKUPVALUE) then WHERE bind (NAME) must follow the owning mapping: "
            + plans.get(0).getParameters());
  }

  @Test
  @DisplayName("update: still rejected when no request, persisted, or mapped-param keys resolve")
  void planUpdates_rejectedWhenNoKeysAnywhere() {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("updNoKeys", "Upd", false, true, false);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("ZZZ", "1");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planUpdates(doc.findResource("Upd"), req));
    assertTrue(
        ex.getMessage().contains("unrestricted mutation rejected"),
        () -> "message should name the unrestricted guard: " + ex.getMessage());
  }

  @Test
  @DisplayName("delete: falls back to persisted updater keyColumns when request supplies none")
  void executeDelete_fallsBackToPersistedKeys() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("delPersist", "Del", false, false, true);
    doc.findResource("Del").getStages().getUpdater().setKeyColumns(List.of("TYPE", "NAME"));
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "locale");
    row.put("NAME", "en-us");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    // Planner proof: DELETE WHERE uses both persisted keys with no request keys.
    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planDeletes(doc.findResource("Del"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    assertTrue(sql.startsWith("DELETE FROM"), () -> "must plan a delete: " + sql);
    assertTrue(sql.contains("\"TYPE\" = ?"), () -> "WHERE must use persisted TYPE: " + sql);
    assertTrue(sql.contains("\"NAME\" = ?"), () -> "WHERE must use persisted NAME: " + sql);

    // Live proof: execute without request keys deletes exactly the keyed row.
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Del"), req);
    assertEquals("delete", result.getOperation());
    assertEquals(1, result.getAffectedRows());

    PipelineIrDocument qdoc = nativeQueryDoc("qDelPersist", "Q");
    // MAP-07: assert the truly-empty document, so opt into allowEmptyDocReturn.
    qdoc.findResource("Q").getStages().getMapper().setAllowEmptyDocReturn(true);
    PipelineExecuteResult q =
        runtime.execute(
            qdoc,
            qdoc.findResource("Q"),
            PipelineExecuteRequest.ofParams(Map.of("TYPE", "locale")));
    assertEquals(0, q.getRowCount());
  }

  @Test
  @DisplayName("delete: persisted key colliding with another mapping's alias binds its own column")
  void planDeletes_persistedKeyCollisionBindsBackendColumn() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("delPersistCollide", "Del", false, false, true);
    // Same collision shape as the update path: the persisted key must bind m2's NAME column.
    doc.findResource("Del")
        .getStages()
        .getMapper()
        .setMappings(
            List.of(
                mapping("NAME", "T.STATUS"),
                mapping("Properties/@Name", "T.NAME"),
                mapping("Properties/@Value", "T.LOOKUPVALUE")));
    doc.findResource("Del").getStages().getUpdater().setKeyColumns(List.of("NAME"));

    // Same decoy shape as the update path: m1's STATUS value "active" must not become the
    // WHERE bind for the key's own NAME column.
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("STATUS", "active");
    row.put("NAME", "wf1");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planDeletes(doc.findResource("Del"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    assertTrue(sql.startsWith("DELETE FROM"), () -> "must plan a delete: " + sql);
    String where = sql.substring(sql.indexOf(" WHERE ") + 7);
    assertTrue(
        where.contains("\"NAME\" = ?"),
        () -> "WHERE must use the key's own column NAME: " + sql);
    assertFalse(
        where.contains("\"STATUS\" = ?"),
        () -> "WHERE must not bind the alias owner's STATUS: " + sql);
    assertEquals(
        List.of("wf1"),
        plans.get(0).getParameters(),
        () -> "WHERE bind must be the key's own value, not the alias owner's: "
            + plans.get(0).getParameters());
  }

  @Test
  @DisplayName("delete: persisted updater key unknown to mappings fails closed")
  void planDeletes_persistedUnknownKeyFailsClosed() {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("delPersistBad", "Del", false, false, true);
    doc.findResource("Del").getStages().getUpdater().setKeyColumns(List.of("NOPE"));

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("NAME", "wf1");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planDeletes(doc.findResource("Del"), req));
    assertTrue(
        ex.getMessage().contains("persisted updater keyColumns"),
        () -> "message should name persisted keys: " + ex.getMessage());
  }

  @Test
  @DisplayName("delete: row-present mapped columns build WHERE when no keys supplied")
  void planDeletes_rowPresentColumnsBuildWhere() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("delRowKeys", "Del", false, false, true);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "locale");
    row.put("NAME", "en-us");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    List<PSPipelineSqlPlan> plans =
        PSPipelineSqlPlanner.planDeletes(doc.findResource("Del"), req);
    assertEquals(1, plans.size());
    String sql = plans.get(0).getSql();
    assertTrue(sql.startsWith("DELETE FROM"), () -> "must plan a delete: " + sql);
    String where = sql.substring(sql.indexOf(" WHERE ") + 7);
    assertTrue(where.contains("\"TYPE\" = ?"), () -> "WHERE must use row TYPE: " + sql);
    assertTrue(where.contains("\"NAME\" = ?"), () -> "WHERE must use row NAME: " + sql);
    assertEquals(
        List.of("locale", "en-us"),
        plans.get(0).getParameters(),
        () -> "WHERE binds must follow row-present column order: "
            + plans.get(0).getParameters());
  }

  @Test
  @DisplayName("delete: rejected when no keyColumns, params, or row key values resolve")
  void planDeletes_rejectedWhenWhereEmpty() {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("delNoKeys", "Del", false, false, true);

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("ZZZ", "1");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.planDeletes(doc.findResource("Del"), req));
    assertTrue(
        ex.getMessage().contains("non-empty WHERE"),
        () -> "message should name the non-empty-WHERE guard: " + ex.getMessage());
  }

  @Test
  @DisplayName("update: reject UPDATE when allowUpdate=false with clear API error")
  void executeUpdate_rejectedWhenNotAllowed() {
    PipelineIrDocument doc = nativeUpdateDoc("noUpd", "InsOnly");
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setKeyColumns(List.of("TYPE", "NAME"));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    row.put("LOOKUPVALUE", "x");
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("InsOnly"), req));
    assertTrue(
        ex.getMessage().contains("does not allow update"),
        () -> "message should mention allowUpdate: " + ex.getMessage());
  }

  @Test
  @DisplayName("update: reject DELETE when allowDelete=false with clear API error")
  void executeDelete_rejectedWhenNotAllowed() {
    PipelineIrDocument doc = nativeUpdateDoc("noDel", "InsOnly");
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_DELETE);
    req.setKeyColumns(List.of("TYPE", "NAME"));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "workflow");
    row.put("NAME", "wf1");
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("InsOnly"), req));
    assertTrue(
        ex.getMessage().contains("does not allow delete"),
        () -> "message should mention allowDelete: " + ex.getMessage());
  }

  @Test
  @DisplayName("update: multi-flag resource requires request.operation")
  void execute_multiFlagRequiresOperation() {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("multi", "M", true, true, true);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "x");
    row.put("NAME", "y");
    row.put("LOOKUPVALUE", "z");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(row));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> runtime.execute(doc, doc.findResource("M"), req));
    assertTrue(
        ex.getMessage().contains("request.operation is required"),
        () -> "message: " + ex.getMessage());
  }

  @Test
  @DisplayName("multi-row transactionMode=all commits all plans together")
  void multiRow_transactionAll_commits() throws Exception {
    PipelineIrDocument doc =
        nativeUpdateDocFlags("txAll", "Ins", true, false, false);
    doc.findResource("Ins").setTransactionMode("all");
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    Map<String, Object> r1 = new LinkedHashMap<>();
    r1.put("TYPE", "tx");
    r1.put("NAME", "a");
    r1.put("LOOKUPVALUE", "1");
    Map<String, Object> r2 = new LinkedHashMap<>();
    r2.put("TYPE", "tx");
    r2.put("NAME", "b");
    r2.put("LOOKUPVALUE", "2");
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setRows(List.of(r1, r2));

    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Ins"), req);
    assertEquals(2, result.getAffectedRows());
    assertEquals("all", result.getMeta().get("transactionMode"));

    PipelineIrDocument qdoc = nativeQueryDoc("qTx", "Q");
    PipelineExecuteResult q =
        runtime.execute(
            qdoc, qdoc.findResource("Q"), PipelineExecuteRequest.ofParams(Map.of("TYPE", "tx")));
    assertEquals(2, q.getRowCount());
  }

  @Test
  @DisplayName("multi-row transactionMode=all rolls back entire batch on failure")
  void multiRow_transactionAll_rollsBackOnFailure() throws Exception {
    // Seed one row; second insert in batch targets a not-null constrained table via dual plans:
    // use DELETE of non-existent is fine; force failure with a plan against missing column via
    // adapter updateAll directly after a successful first insert under same TX would need bad SQL.
    // Instead: use two inserts then a third plan that fails — execute via adapter with mixed plans.
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement()) {
      st.execute(
          "CREATE TABLE \"TX_STRICT\" (\"ID\" VARCHAR(32) PRIMARY KEY, \"VAL\" VARCHAR(32) NOT NULL)");
    }

    List<Object> okBinds = new ArrayList<>();
    okBinds.add("k1");
    okBinds.add("v1");
    List<Object> failBinds = new ArrayList<>();
    failBinds.add("k2");
    failBinds.add(null);
    List<PSPipelineSqlPlan> plans =
        List.of(
            new PSPipelineSqlPlan(
                PSPipelineSqlPlan.Kind.UPDATE,
                "INSERT INTO \"TX_STRICT\" (\"ID\", \"VAL\") VALUES (?, ?)",
                okBinds,
                "ok1"),
            new PSPipelineSqlPlan(
                PSPipelineSqlPlan.Kind.UPDATE,
                "INSERT INTO \"TX_STRICT\" (\"ID\", \"VAL\") VALUES (?, ?)",
                failBinds,
                "fail-null"));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class, () -> sqlAdapter.updateAll(plans, "all"));
    assertTrue(
        ex.getMessage().toLowerCase().contains("rolled back")
            || ex.getMessage().toLowerCase().contains("batch failed"),
        () -> "expected rollback message: " + ex.getMessage());

    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement();
        var rs = st.executeQuery("SELECT COUNT(*) FROM \"TX_STRICT\"")) {
      assertTrue(rs.next());
      assertEquals(0, rs.getInt(1), "first insert must roll back with the failed batch");
    }
  }

  @Test
  @DisplayName("multi-row transactionMode=row commits successful plans before a failure")
  void multiRow_transactionRow_commitsPriorPlans() throws Exception {
    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement()) {
      st.execute(
          "CREATE TABLE \"TX_ROW\" (\"ID\" VARCHAR(32) PRIMARY KEY, \"VAL\" VARCHAR(32) NOT NULL)");
    }

    List<Object> okBinds = new ArrayList<>();
    okBinds.add("r1");
    okBinds.add("ok");
    List<Object> failBinds = new ArrayList<>();
    failBinds.add("r2");
    failBinds.add(null);
    List<PSPipelineSqlPlan> plans =
        List.of(
            new PSPipelineSqlPlan(
                PSPipelineSqlPlan.Kind.UPDATE,
                "INSERT INTO \"TX_ROW\" (\"ID\", \"VAL\") VALUES (?, ?)",
                okBinds,
                "ok1"),
            new PSPipelineSqlPlan(
                PSPipelineSqlPlan.Kind.UPDATE,
                "INSERT INTO \"TX_ROW\" (\"ID\", \"VAL\") VALUES (?, ?)",
                failBinds,
                "fail-null"));

    assertThrows(PSPipelineIrException.class, () -> sqlAdapter.updateAll(plans, "row"));

    try (Connection c = DriverManager.getConnection(jdbcUrl);
        Statement st = c.createStatement();
        var rs = st.executeQuery("SELECT COUNT(*) FROM \"TX_ROW\"")) {
      assertTrue(rs.next());
      assertEquals(1, rs.getInt(1), "row mode keeps prior committed plans");
    }
  }

  @Test
  @DisplayName("JSON request codec parses params")
  void requestJsonCodec() throws Exception {
    PipelineExecuteRequest req =
        PSPipelineExecuteJsonCodec.requestFromJson("{\"params\":{\"TYPE\":\"workflow\"}}");
    assertEquals("workflow", req.getParams().get("TYPE"));
  }

  @Test
  @DisplayName("JSON request codec parses operation and keyColumns")
  void requestJsonCodec_operationAndKeys() throws Exception {
    PipelineExecuteRequest req =
        PSPipelineExecuteJsonCodec.requestFromJson(
            "{\"operation\":\"update\",\"keyColumns\":[\"TYPE\",\"NAME\"],"
                // mkd-code-review[paths.hardcoded_sep]: adjudicated false positive (issue #7940) —
                // backslash chars here are Java string escapes quoting JSON keys, not a path join.
                + "\"rows\":[{\"TYPE\":\"workflow\",\"NAME\":\"wf1\",\"LOOKUPVALUE\":\"1\"}]}");
    assertEquals("update", req.getOperation());
    assertEquals(List.of("TYPE", "NAME"), req.getKeyColumns());
    assertEquals(1, req.getRows().size());
  }

  @Test
  @DisplayName("missing app / resource errors")
  void execute_missing() {
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    assertThrows(
        PSPipelineIrException.class,
        () -> runtime.execute("nope", "r", PipelineExecuteRequest.empty()));
  }

  private static PipelineResourceIr nativeOnlyResource(String sql) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("N");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_NATIVE);
    selector.setNativeStatement(sql);
    PipelineStagesIr stages = new PipelineStagesIr();
    stages.setSelector(selector);
    res.setStages(stages);
    return res;
  }

  private static PipelineIrDocument nativeQueryDoc(String appName, String resourceName) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);

    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
    res.setKind(PipelineResourceIr.KIND_QUERY);

    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setTable("PSX_ADMINLOOKUP");
    table.setAlias("PSX_ADMINLOOKUP");
    tank.setTables(List.of(table));
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@Type", "PSX_ADMINLOOKUP.TYPE"),
            mapping("Properties/@Name", "PSX_ADMINLOOKUP.NAME"),
            mapping("Properties/@Value", "PSX_ADMINLOOKUP.LOOKUPVALUE")));
    stages.setMapper(mapper);

    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);

    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  /**
   * Two-table QUERY IR: {@code L} = PSX_ADMINLOOKUP, {@code X} = PSX_LOOKUP_EXTRA, join on
   * L.NAME = X.LOOKUP_NAME.
   */
  private static PipelineIrDocument nativeJoinQueryDoc(
      String appName, String resourceName, String joinType) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);

    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
    res.setKind(PipelineResourceIr.KIND_QUERY);

    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr left = new BackendTableRefIr();
    left.setTable("PSX_ADMINLOOKUP");
    left.setAlias("L");
    BackendTableRefIr right = new BackendTableRefIr();
    right.setTable("PSX_LOOKUP_EXTRA");
    right.setAlias("X");
    tank.setTables(List.of(left, right));

    BackendJoinIr join = new BackendJoinIr();
    join.setJoinType(joinType);
    join.setLeft("L.NAME");
    join.setRight("X.LOOKUP_NAME");
    tank.setJoins(List.of(join));
    tank.setJoinCount(1);
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@Type", "L.TYPE"),
            mapping("Properties/@Name", "L.NAME"),
            mapping("Properties/@Note", "X.NOTE")));
    stages.setMapper(mapper);

    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);

    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static PipelineIrDocument nativeUpdateDoc(String appName, String resourceName) {
    return nativeUpdateDocFlags(appName, resourceName, true, false, false);
  }

  private static PipelineIrDocument nativeUpdateDocFlags(
      String appName,
      String resourceName,
      boolean allowInsert,
      boolean allowUpdate,
      boolean allowDelete) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);

    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
    res.setKind(PipelineResourceIr.KIND_UPDATE);

    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setTable("PSX_ADMINLOOKUP");
    tank.setTables(List.of(table));
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(
        List.of(
            mapping("Properties/@Type", "PSX_ADMINLOOKUP.TYPE"),
            mapping("Properties/@Name", "PSX_ADMINLOOKUP.NAME"),
            mapping("Properties/@Value", "PSX_ADMINLOOKUP.LOOKUPVALUE")));
    stages.setMapper(mapper);

    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(allowInsert);
    updater.setAllowUpdate(allowUpdate);
    updater.setAllowDelete(allowDelete);
    stages.setUpdater(updater);

    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  private static MappingEntryIr mapping(String docField, String backend) {
    MappingEntryIr m = new MappingEntryIr();
    m.setDocumentField(docField);
    m.setBackend(backend);
    m.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    return m;
  }

  /**
   * HTTP UPDATE IR on the bundled fixture with wire method POST and caller-chosen updater flags.
   * The POST method deliberately disagrees with a delete-only updater in the ACL gate test.
   */
  private static PipelineIrDocument httpUpdateDocFlags(
      String appName,
      String resourceName,
      boolean allowInsert,
      boolean allowUpdate,
      boolean allowDelete) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);

    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
    res.setKind(PipelineResourceIr.KIND_UPDATE);

    PipelineStagesIr stages = new PipelineStagesIr();

    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    tank.setHttpMethod("POST");
    stages.setBackendTank(tank);

    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr sku = new MappingEntryIr();
    sku.setDocumentField("sku");
    sku.setBackend("sku");
    mapper.setMappings(List.of(sku));
    stages.setMapper(mapper);

    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowInsert(allowInsert);
    updater.setAllowUpdate(allowUpdate);
    updater.setAllowDelete(allowDelete);
    updater.setKeyColumns(new ArrayList<>(List.of("sku")));
    stages.setUpdater(updater);

    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  @Test
  @DisplayName("execute: pager sort orders rows descending before paging")
  void execute_sortsRowsByPagerSortBeforePaging() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("qSorted", "Q");
    PipelineResourceIr res = doc.findResource("Q");
    res.getStages().getPager().setPresent(true);
    res.getStages().getPager().setMaxRowsPerPage(2);
    res.getStages().getPager().setMaxPages(5);
    res.getStages()
        .getPager()
        .setSort(List.of(new com.percussion.services.pipeline.model.PagerSortIr("NAME", false)));

    com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter rowsAdapter =
        new com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter() {
          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
            return List.of(
                Map.of("NAME", "alpha"), Map.of("NAME", "charlie"), Map.of("NAME", "bravo"));
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 0;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String txMode) {
            return 0;
          }
        };

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, rowsAdapter);
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setPage(1);
    req.setPageSize(2);
    PipelineExecuteResult result = runtime.execute(doc, res, req);
    assertEquals(2, result.getRows().size());
    assertEquals("charlie", result.getRows().get(0).get("NAME"));
    assertEquals("bravo", result.getRows().get(1).get("NAME"));
  }

  @Test
  @DisplayName("execute: query cache returns cached rows and invalidates on update")
  void execute_cachesQueryResultsWhenEnabledAndInvalidatesOnUpdate() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("qCached", "Q");
    PipelineResourceIr qRes = doc.findResource("Q");
    qRes.getStages().getCache().setPresent(true);
    qRes.getStages().getCache().setEnabled(true);
    qRes.getStages().getCache().setDependencies(List.of("qCached/Upd"));

    PipelineIrDocument updDoc = nativeUpdateDocFlags("qCached", "Upd", true, false, false);
    PipelineResourceIr updRes = updDoc.findResource("Upd");
    doc.getResources().add(updRes);

    com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter countingAdapter =
        new com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter() {
          int calls = 0;

          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
            calls++;
            return List.of(Map.of("NAME", "call-" + calls));
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 1;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String txMode) {
            return plans != null ? plans.size() : 0;
          }
        };

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, countingAdapter);
    PipelineExecuteResult first =
        runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));
    PipelineExecuteResult second =
        runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));
    assertEquals("call-1", first.getRows().get(0).get("NAME"));
    assertEquals("call-1", second.getRows().get(0).get("NAME"));

    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setRows(List.of(Map.of("TYPE", "workflow", "NAME", "wf3", "LOOKUPVALUE", "99")));
    runtime.execute(doc, updRes, updReq);

    PipelineExecuteResult afterUpd =
        runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));
    assertEquals("call-2", afterUpd.getRows().get(0).get("NAME"));
  }

  @Test
  @DisplayName(
      "execute: mutation invalidates query cache even when response validation fails (#8512)")
  void execute_mutationInvalidatesCacheBeforeResponseValidationFails() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("qMutFail", "Q");
    PipelineResourceIr qRes = doc.findResource("Q");
    qRes.getStages().getCache().setPresent(true);
    qRes.getStages().getCache().setEnabled(true);
    qRes.getStages().getCache().setDependencies(List.of("qMutFail/Upd"));

    PipelineIrDocument updDoc = nativeUpdateDocFlags("qMutFail", "Upd", true, false, false);
    PipelineResourceIr updRes = updDoc.findResource("Upd");
    doc.getResources().add(updRes);

    // The mutation contract starts valid so request validation passes; the recording adapter
    // breaks it mid-request (a jsonSchemaRef file edited or deleted between request and
    // response validation has the same effect, #8512) so response validation fails AFTER the
    // adapter mutation has already succeeded.
    PageTankStageIr updTank = new PageTankStageIr();
    updTank.setPresent(true);
    updTank.setJsonSchemaEnabled(true);
    updTank.setJsonSchema("{\"type\":\"object\"}");
    updRes.getStages().setPageTank(updTank);

    com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter countingAdapter =
        new com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter() {
          int calls = 0;

          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
            calls++;
            return List.of(Map.of("NAME", "call-" + calls));
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 1;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String txMode) {
            updTank.setJsonSchema("{\"type\":[]}");
            return plans != null ? plans.size() : 0;
          }
        };

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, countingAdapter);
    PipelineExecuteRequest qReq = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    PipelineExecuteResult first = runtime.execute(doc, qRes, qReq);
    PipelineExecuteResult second = runtime.execute(doc, qRes, qReq);
    assertEquals("call-1", first.getRows().get(0).get("NAME"));
    assertEquals("call-1", second.getRows().get(0).get("NAME"), "second call must hit cache");

    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setRows(List.of(Map.of("TYPE", "workflow", "NAME", "wf3", "LOOKUPVALUE", "99")));
    PSPipelineIrException ex =
        assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, updRes, updReq));
    assertTrue(ex.getMessage().contains("non-empty"), ex.getMessage());

    PipelineExecuteResult afterUpd = runtime.execute(doc, qRes, qReq);
    assertEquals(
        "call-2",
        afterUpd.getRows().get(0).get("NAME"),
        "mutation succeeded in the adapter, so its cache invalidation must stand even though"
            + " response validation then failed (#8512)");
  }

  @Test
  @DisplayName("execute: query cache key includes trusted context (#8351 cache-poisoning guard)")
  void execute_queryCacheKeysIncludeTrustedContext() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("qCtxCached", "Q");
    PipelineResourceIr qRes = doc.findResource("Q");
    qRes.getStages().getCache().setPresent(true);
    qRes.getStages().getCache().setEnabled(true);

    com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter countingAdapter =
        new com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter() {
          int calls = 0;

          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
            calls++;
            return List.of(Map.of("NAME", "call-" + calls));
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 1;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String txMode) {
            return plans != null ? plans.size() : 0;
          }
        };

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, countingAdapter);
    PipelineExecuteRequest alice = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    alice.setUserContext(Map.of("name", "alice"));
    PipelineExecuteRequest bob = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    bob.setUserContext(Map.of("name", "bob"));
    PipelineExecuteRequest aliceAgain =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    aliceAgain.setUserContext(Map.of("name", "alice"));

    assertEquals("call-1", runtime.execute(doc, qRes, alice).getRows().get(0).get("NAME"));
    assertEquals(
        "call-2", runtime.execute(doc, qRes, bob).getRows().get(0).get("NAME"));
    assertEquals(
        "call-1", runtime.execute(doc, qRes, aliceAgain).getRows().get(0).get("NAME"));
  }

  @Test
  @DisplayName("execute: HTTP query cache hit preserves operation and meta contract")
  void execute_httpQueryCacheHitPreservesOperationAndMeta() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("httpCached", "HttpQ");
    PipelineResourceIr qRes = doc.findResource("HttpQ");
    qRes.getStages().getBackendTank().setAdapterType(
        com.percussion.services.pipeline.model.BackendTankStageIr.ADAPTER_HTTP);
    qRes.getStages().getBackendTank().setUrl("http://127.0.0.1/items");
    qRes.getStages().getCache().setPresent(true);
    qRes.getStages().getCache().setEnabled(true);

    java.util.concurrent.atomic.AtomicInteger calls = new java.util.concurrent.atomic.AtomicInteger();
    com.percussion.services.pipeline.http.IPSPipelineHttpAdapter httpAdapter =
        (resource, req) -> {
          int n = calls.incrementAndGet();
          return List.of(new java.util.LinkedHashMap<>(Map.of("TITLE", "item-" + n)));
        };

    IPSPipelineRuntimeService runtime =
        new PSPipelineRuntimeService(irService, sqlAdapter, httpAdapter, List.of(), List.of());

    PipelineExecuteResult first =
        runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("k", "v")));
    assertEquals("http-query", first.getOperation());
    assertEquals(
        com.percussion.services.pipeline.model.BackendTankStageIr.ADAPTER_HTTP,
        first.getMeta().get("adapterType"));
    assertEquals("http://127.0.0.1/items", first.getMeta().get("httpUrl"));
    assertEquals("item-1", first.getRows().get(0).get("TITLE"));

    // Mutate first result defensively to ensure cached entry is isolated
    first.getMeta().put("adapterType", "TAMPERED");
    first.getRows().get(0).put("TITLE", "TAMPERED");

    PipelineExecuteResult second =
        runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("k", "v")));
    assertEquals(1, calls.get(), "second call must hit cache");
    assertEquals("http-query", second.getOperation());
    assertEquals(
        com.percussion.services.pipeline.model.BackendTankStageIr.ADAPTER_HTTP,
        second.getMeta().get("adapterType"));
    assertEquals("http://127.0.0.1/items", second.getMeta().get("httpUrl"));
    assertEquals("item-1", second.getRows().get(0).get("TITLE"));
  }

  @Test
  @DisplayName("execute: LRU cache eviction keeps dependency invalidation intact for surviving entries")
  void execute_cacheEvictionRetainsDependencyInvalidationForSurvivingEntries() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("evictApp", "Q");
    PipelineResourceIr qRes = doc.findResource("Q");
    qRes.getStages().getCache().setPresent(true);
    qRes.getStages().getCache().setEnabled(true);
    qRes.getStages().getCache().setDependencies(List.of("evictApp/Upd"));

    PipelineIrDocument updDoc = nativeUpdateDocFlags("evictApp", "Upd", true, false, false);
    PipelineResourceIr updRes = updDoc.findResource("Upd");
    doc.getResources().add(updRes);

    java.util.concurrent.atomic.AtomicInteger queryCalls =
        new java.util.concurrent.atomic.AtomicInteger();
    com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter countingAdapter =
        new com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter() {
          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
            int n = queryCalls.incrementAndGet();
            return List.of(Map.of("NAME", "call-" + n));
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 1;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String txMode) {
            return plans != null ? plans.size() : 0;
          }
        };

    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, countingAdapter);
    for (int i = 0; i < 270; i++) {
      runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("TYPE", "t-" + i)));
    }
    int callsAfterFill = queryCalls.get();
    assertEquals(270, callsAfterFill);

    // Most recent entry must be a cache hit
    runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("TYPE", "t-269")));
    assertEquals(callsAfterFill, queryCalls.get());

    // Mutation must still invalidate the surviving cached entry
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setRows(List.of(Map.of("TYPE", "t-269", "NAME", "wf", "LOOKUPVALUE", "1")));
    runtime.execute(doc, updRes, updReq);

    runtime.execute(doc, qRes, PipelineExecuteRequest.ofParams(Map.of("TYPE", "t-269")));
    assertEquals(callsAfterFill + 1, queryCalls.get());
  }

  @Test
  @DisplayName("execute: mutation invalidation scrubs evicted keys from selfTarget and sibling dependency buckets")
  @SuppressWarnings("unchecked")
  void execute_mutationInvalidationScrubsAllDependencyBuckets() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("scrubApp", "Q1");
    PipelineResourceIr q1Res = doc.findResource("Q1");
    q1Res.getStages().getCache().setPresent(true);
    q1Res.getStages().getCache().setEnabled(true);
    q1Res.getStages().getCache().setDependencies(List.of("scrubApp/Upd1", "scrubApp/Upd2"));

    PipelineIrDocument q2Doc = nativeQueryDoc("scrubApp", "Q2");
    PipelineResourceIr q2Res = q2Doc.findResource("Q2");
    q2Res.getStages().getCache().setPresent(true);
    q2Res.getStages().getCache().setEnabled(true);
    q2Res.getStages().getCache().setDependencies(List.of("scrubApp/Upd2"));
    doc.getResources().add(q2Res);

    PipelineResourceIr upd1Res = nativeUpdateDocFlags("scrubApp", "Upd1", true, false, false).findResource("Upd1");
    PipelineResourceIr upd2Res = nativeUpdateDocFlags("scrubApp", "Upd2", true, false, false).findResource("Upd2");
    doc.getResources().add(upd1Res);
    doc.getResources().add(upd2Res);

    AtomicInteger queryCalls = new AtomicInteger();
    com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter countingAdapter =
        new com.percussion.services.pipeline.sql.IPSPipelineSqlAdapter() {
          @Override
          public List<Map<String, Object>> query(PSPipelineSqlPlan plan) {
            int n = queryCalls.incrementAndGet();
            return List.of(Map.of("NAME", "call-" + n));
          }

          @Override
          public int update(PSPipelineSqlPlan plan) {
            return 1;
          }

          @Override
          public int updateAll(List<PSPipelineSqlPlan> plans, String txMode) {
            return plans != null ? plans.size() : 0;
          }
        };

    PSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, countingAdapter);
    runtime.execute(doc, q1Res, PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));
    runtime.execute(doc, q2Res, PipelineExecuteRequest.ofParams(Map.of("TYPE", "locale")));
    assertEquals(2, queryCalls.get());

    java.lang.reflect.Field depsField =
        PSPipelineRuntimeService.class.getDeclaredField("cacheDependencies");
    depsField.setAccessible(true);
    Map<String, java.util.Set<?>> deps = (Map<String, java.util.Set<?>>) depsField.get(runtime);

    assertTrue(deps.containsKey("scrubApp:Q1"));
    assertTrue(deps.containsKey("scrubApp:Q2"));
    assertTrue(deps.containsKey("scrubApp:Upd1"));
    assertEquals(2, deps.get("scrubApp:Upd2").size());

    // Mutate Upd1: Q1's key must be scrubbed from scrubApp:Q1 (selfTarget) and scrubApp:Upd2,
    // while Q2's key in scrubApp:Q2 and scrubApp:Upd2 remains intact.
    PipelineExecuteRequest updReq = new PipelineExecuteRequest();
    updReq.setRows(List.of(Map.of("TYPE", "workflow", "NAME", "wf3", "LOOKUPVALUE", "99")));
    runtime.execute(doc, upd1Res, updReq);

    assertFalse(deps.containsKey("scrubApp:Upd1"), "invalidated target bucket must be removed");
    assertFalse(deps.containsKey("scrubApp:Q1"), "selfTarget bucket for Q1 must be scrubbed");
    assertTrue(deps.containsKey("scrubApp:Q2"), "unrelated Q2 selfTarget must remain");
    assertEquals(1, deps.get("scrubApp:Upd2").size(), "shared Upd2 bucket must retain only Q2 key");

    // Q2 is still a cache hit; Q1 was invalidated and re-queries.
    runtime.execute(doc, q2Res, PipelineExecuteRequest.ofParams(Map.of("TYPE", "locale")));
    assertEquals(2, queryCalls.get(), "Q2 must still hit cache after Upd1 mutation");
    runtime.execute(doc, q1Res, PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow")));
    assertEquals(3, queryCalls.get(), "Q1 must miss cache after Upd1 mutation");

    // Mutate Upd2: both Q1 and Q2 depend on Upd2, so all dependency buckets must become empty.
    runtime.execute(doc, upd2Res, updReq);
    assertTrue(deps.isEmpty(), "all cacheDependencies buckets must be empty after Upd2 mutation");
  }

  @Test
  @DisplayName("security: disabled application fails closed before any adapter runs (APP-06)")
  void execute_disabledApplicationFailsClosed() {
    PipelineIrDocument doc = nativeQueryDoc("disabledApp", "Q");
    doc.getApp().setEnabled(false);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                runtime.execute(
                    doc,
                    doc.findResource("Q"),
                    PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"))));
    assertEquals(PSPipelineRuntimeService.ERR_APP_DISABLED, ex.getMessage());
  }

  @Test
  @DisplayName("security: ACL enforces per-caller query permission and falls back to Default/Anonymous")
  void execute_aclQueryPermission() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("aclQueryApp", "Q");
    List<PipelineAclEntryIr> acl = new ArrayList<>();
    acl.add(aclEntry("Readers", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_QUERY));
    acl.add(
        aclEntry(
            "alice",
            PipelineAclEntryIr.TYPE_USER,
            PSAclEntry.AACE_DATA_CREATE | PSAclEntry.AACE_DATA_UPDATE));
    acl.add(aclEntry("Default", PipelineAclEntryIr.TYPE_USER, 0));
    doc.getApp().setAcl(acl);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res = doc.findResource("Q");

    // Role grants QUERY: bob (no direct user entry) matches the Readers role -> allowed.
    PipelineExecuteRequest reader = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    reader.setUserContext(Map.of("name", "bob", "roles", List.of("Readers")));
    assertEquals(2, runtime.execute(doc, res, reader).getRowCount());

    // Direct user entry wins outright (classic PSAclHandler semantics) even when a role grants
    // QUERY: alice's explicit user entry lacks QUERY -> denied.
    PipelineExecuteRequest directUser =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    directUser.setUserContext(Map.of("name", "alice", "roles", List.of("Readers")));
    PSPipelineIrException ex =
        assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, directUser));
    assertEquals(PSPipelineRuntimeService.ERR_ACL_DENIED, ex.getMessage());

    // Unlisted caller falls back to Default (no access) -> denied.
    PipelineExecuteRequest carol = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    carol.setUserContext(Map.of("name", "carol", "roles", List.of()));
    assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, carol));

    // No trusted identity: unauthenticated caller has no Anonymous entry -> denied.
    PipelineExecuteRequest anonymous =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, anonymous));
  }

  @Test
  @DisplayName("security: ACL enforces insert/update/delete permissions per operation")
  void execute_aclUpdateOperationPermissions() throws Exception {
    PipelineIrDocument doc = nativeUpdateDocFlags("aclUpdApp", "Upd", true, true, true);
    List<PipelineAclEntryIr> acl = new ArrayList<>();
    acl.add(aclEntry("Inserters", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_CREATE));
    acl.add(aclEntry("Updaters", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_UPDATE));
    acl.add(aclEntry("Deleters", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_DELETE));
    doc.getApp().setAcl(acl);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res = doc.findResource("Upd");

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("TYPE", "community");
    row.put("NAME", "acl1");
    row.put("LOOKUPVALUE", "7");
    PipelineExecuteRequest ins = new PipelineExecuteRequest();
    ins.setOperation(PipelineExecuteRequest.OP_INSERT);
    ins.setRows(List.of(row));
    ins.setUserContext(Map.of("name", "u1", "roles", List.of("Inserters")));
    assertEquals("insert", runtime.execute(doc, res, ins).getOperation());

    PipelineExecuteRequest updWrongRole = new PipelineExecuteRequest();
    updWrongRole.setOperation(PipelineExecuteRequest.OP_UPDATE);
    updWrongRole.setKeyColumns(List.of("TYPE", "NAME"));
    updWrongRole.setRows(List.of(row));
    updWrongRole.setUserContext(Map.of("name", "u1", "roles", List.of("Inserters")));
    assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, updWrongRole));

    PipelineExecuteRequest upd = new PipelineExecuteRequest();
    upd.setOperation(PipelineExecuteRequest.OP_UPDATE);
    upd.setKeyColumns(List.of("TYPE", "NAME"));
    upd.setRows(List.of(row));
    upd.setUserContext(Map.of("name", "u2", "roles", List.of("Updaters")));
    assertEquals("update", runtime.execute(doc, res, upd).getOperation());

    Map<String, Object> delRow = new LinkedHashMap<>();
    delRow.put("TYPE", "community");
    delRow.put("NAME", "acl1");
    PipelineExecuteRequest del = new PipelineExecuteRequest();
    del.setOperation(PipelineExecuteRequest.OP_DELETE);
    del.setKeyColumns(List.of("TYPE", "NAME"));
    del.setRows(List.of(delRow));
    del.setUserContext(Map.of("name", "u3", "roles", List.of("Deleters")));
    assertEquals("delete", runtime.execute(doc, res, del).getOperation());

    del.setUserContext(Map.of("name", "u2", "roles", List.of("Updaters")));
    assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, del));
  }

  @Test
  @DisplayName(
      "security: ACL gate resolves blank operation from sole updater flag, not HTTP method")
  void execute_aclBlankOperationUsesSoleUpdaterFlagNotHttpMethod() throws Exception {
    // HTTP UPDATE whose wire method is POST but whose updater allows delete only. The planner
    // (SQL + HTTP mutate authority) resolves a blank operation to delete, so the gate must
    // require the DELETE bit: a CREATE-only caller must not pass and execute a delete
    // (confused deputy), and a DELETE caller must not be falsely denied because POST != delete.
    PipelineIrDocument doc = httpUpdateDocFlags("aclHttpDelApp", "Upd", false, false, true);
    List<PipelineAclEntryIr> acl = new ArrayList<>();
    acl.add(aclEntry("Inserters", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_CREATE));
    acl.add(aclEntry("Deleters", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_DELETE));
    doc.getApp().setAcl(acl);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res = doc.findResource("Upd");

    Map<String, Object> row = new LinkedHashMap<>();
    row.put("sku", "A-1");

    PipelineExecuteRequest createOnly = new PipelineExecuteRequest();
    createOnly.setRows(List.of(row));
    createOnly.setUserContext(Map.of("name", "u1", "roles", List.of("Inserters")));
    PSPipelineIrException denied =
        assertThrows(
            PSPipelineIrException.class, () -> runtime.execute(doc, res, createOnly));
    assertEquals(PSPipelineRuntimeService.ERR_ACL_DENIED, denied.getMessage());

    PipelineExecuteRequest deleter = new PipelineExecuteRequest();
    deleter.setRows(List.of(row));
    deleter.setUserContext(Map.of("name", "u2", "roles", List.of("Deleters")));
    PipelineExecuteResult result = runtime.execute(doc, res, deleter);
    assertEquals("http-delete", result.getOperation());
    assertEquals(1, result.getAffectedRows());
    assertEquals("POST", result.getMeta().get("httpMethod"));
  }

  @Test
  @DisplayName("security: encryptor policy requires TLS and minimum key strength, fail-closed")
  void execute_encryptorPolicyEnforced() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("encApp", "Q");
    PipelineEncryptorIr encryptor = new PipelineEncryptorIr();
    encryptor.setSslRequired(true);
    encryptor.setKeyStrength(128);
    doc.getApp().setEncryptor(encryptor);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res = doc.findResource("Q");

    PipelineExecuteRequest plain =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    plain.setSecureTransport(false);
    PSPipelineIrException noTls =
        assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, plain));
    assertEquals(
        PSPipelineRuntimeService.ERR_SECURE_TRANSPORT_REQUIRED, noTls.getMessage());

    PipelineExecuteRequest weak =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    weak.setSecureTransport(true);
    weak.setTlsKeyBits(40);
    PSPipelineIrException weakEx =
        assertThrows(PSPipelineIrException.class, () -> runtime.execute(doc, res, weak));
    assertEquals(PSPipelineRuntimeService.ERR_TLS_KEY_STRENGTH, weakEx.getMessage());

    PipelineExecuteRequest strong =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    strong.setSecureTransport(true);
    strong.setTlsKeyBits(256);
    assertEquals(2, runtime.execute(doc, res, strong).getRowCount());
  }

  @Test
  @DisplayName("security: unauthenticated caller cannot satisfy ROLE/GROUP ACL entries (#8498)")
  void execute_aclRoleGroupRequiresAuthenticatedIdentity() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("aclUnauthRoleApp", "Q");
    List<PipelineAclEntryIr> acl = new ArrayList<>();
    acl.add(aclEntry("Readers", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_QUERY));
    acl.add(aclEntry("Ops", PipelineAclEntryIr.TYPE_GROUP, PSAclEntry.AACE_DATA_QUERY));
    doc.getApp().setAcl(acl);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res = doc.findResource("Q");

    // Direct in-JVM caller with roles but no identity: ROLE entries must not match.
    PipelineExecuteRequest roleNoIdentity =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    roleNoIdentity.setUserContext(Map.of("roles", List.of("Readers")));
    PSPipelineIrException roleEx =
        assertThrows(
            PSPipelineIrException.class, () -> runtime.execute(doc, res, roleNoIdentity));
    assertEquals(PSPipelineRuntimeService.ERR_ACL_DENIED, roleEx.getMessage());

    // Anonymous caller carrying a matching group: GROUP entries must not match.
    PipelineExecuteRequest groupAnonymous =
        PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    groupAnonymous.setUserContext(Map.of("name", "Anonymous", "groups", List.of("Ops")));
    PSPipelineIrException groupEx =
        assertThrows(
            PSPipelineIrException.class, () -> runtime.execute(doc, res, groupAnonymous));
    assertEquals(PSPipelineRuntimeService.ERR_ACL_DENIED, groupEx.getMessage());

    // Authenticated caller with a matching role is still allowed.
    PipelineExecuteRequest reader = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    reader.setUserContext(Map.of("name", "bob", "roles", List.of("Readers")));
    assertEquals(2, runtime.execute(doc, res, reader).getRowCount());
  }

  @Test
  @DisplayName("security: ACL roles accept comma-separated and array user-context values (#8498)")
  void execute_aclRoleListAcceptsCommaAndArrayScalars() throws Exception {
    PipelineIrDocument doc = nativeQueryDoc("aclScalarRolesApp", "Q");
    List<PipelineAclEntryIr> acl = new ArrayList<>();
    acl.add(aclEntry("Readers", PipelineAclEntryIr.TYPE_ROLE, PSAclEntry.AACE_DATA_QUERY));
    doc.getApp().setAcl(acl);
    IPSPipelineRuntimeService runtime = new PSPipelineRuntimeService(irService, sqlAdapter);
    PipelineResourceIr res = doc.findResource("Q");

    PipelineExecuteRequest comma = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    comma.setUserContext(Map.of("name", "bob", "roles", "Editors, Readers"));
    assertEquals(2, runtime.execute(doc, res, comma).getRowCount());

    PipelineExecuteRequest array = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    array.setUserContext(Map.of("name", "carol", "roles", new String[] {"Readers", null}));
    assertEquals(2, runtime.execute(doc, res, array).getRowCount());
  }

  private static PipelineAclEntryIr aclEntry(String name, String type, int level) {
    PipelineAclEntryIr entry = new PipelineAclEntryIr();
    entry.setName(name);
    entry.setType(type);
    entry.setAccessLevel(level);
    return entry;
  }
}
