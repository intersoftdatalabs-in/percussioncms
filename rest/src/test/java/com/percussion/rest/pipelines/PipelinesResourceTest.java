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

package com.percussion.rest.pipelines;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResultPageIr;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.lang.reflect.Field;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@Tag("UnitTest")
public class PipelinesResourceTest {

  private IPipelinesAdaptor adaptor;
  private PipelinesResource resource;

  @BeforeEach
  public void setUp() throws Exception {
    adaptor = mock(IPipelinesAdaptor.class);
    resource = new PipelinesResource(adaptor);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    Field f = PipelinesResource.class.getDeclaredField("uriInfo");
    f.setAccessible(true);
    f.set(resource, uriInfo);
  }

  @Test
  public void listApplicationsDelegatesToAdaptor() {
    ApplicationSummary a = new ApplicationSummary();
    a.setName("sys_foo");
    when(adaptor.listApplications(any(), isNull(), eq(500), eq(0))).thenReturn(List.of(a));

    List<ApplicationSummary> out = resource.listApplications(null, 500, 0);

    assertEquals(1, out.size());
    assertEquals("sys_foo", out.get(0).getName());
    verify(adaptor).listApplications(any(), isNull(), eq(500), eq(0));
  }

  @Test
  public void listApplicationsPassesNameAndPaging() {
    when(adaptor.listApplications(any(), eq("doc"), eq(10), eq(5))).thenReturn(List.of());

    resource.listApplications("doc", 10, 5);

    verify(adaptor).listApplications(any(), eq("doc"), eq(10), eq(5));
  }

  @Test
  public void listApplicationsWrapsFailures() {
    IllegalStateException boom = new IllegalStateException("boom");
    when(adaptor.listApplications(any(), any(), anyInt(), anyInt())).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listApplications(null, 500, 0));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause(), "cause chain must preserve the original failure");
  }

  @Test
  public void listApplicationsWithoutInjectionFailsWithDiagnostic() {
    PipelinesResource bare = new PipelinesResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listApplications(null, 500, 0));
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
    assertEquals(
        "Pipelines adaptor not configured (resource constructed without injection)",
        ex.getCause().getMessage());
  }

  @Test
  public void getApplicationDelegatesToAdaptor() {
    ApplicationDetail d = new ApplicationDetail();
    d.setName("sys_foo");
    when(adaptor.getApplication(any(), eq("sys_foo"))).thenReturn(d);

    assertEquals("sys_foo", resource.getApplication("sys_foo").getName());
    verify(adaptor).getApplication(any(), eq("sys_foo"));
  }

  @Test
  public void getApplicationNotFound() {
    when(adaptor.getApplication(any(), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getApplication("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    // Do not echo raw path param (name probing / log injection)
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void getApplicationWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("object store down");
    when(adaptor.getApplication(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getApplication("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause(), "cause chain must preserve the original failure");
  }

  @Test
  public void getPipelineIrDelegatesToAdaptor() {
    PipelineIrDocument ir = new PipelineIrDocument();
    ir.setIrVersion(PipelineIrDocument.CURRENT_IR_VERSION);
    ir.getApp().setName("sys_foo");
    when(adaptor.getPipelineIr(any(), eq("sys_foo"))).thenReturn(ir);

    PipelineIrDocument out = resource.getPipelineIr("sys_foo");
    assertEquals("sys_foo", out.getApp().getName());
    assertEquals(PipelineIrDocument.CURRENT_IR_VERSION, out.getIrVersion());
    verify(adaptor).getPipelineIr(any(), eq("sys_foo"));
  }

  @Test
  public void getPipelineIrReturnsImportedResultPages() {
    PipelineIrDocument ir = new PipelineIrDocument();
    ir.setIrVersion(PipelineIrDocument.CURRENT_IR_VERSION);
    ir.getApp().setName("sys_foo");
    PipelineResourceIr irResource = new PipelineResourceIr();
    irResource.setName("Dataset34");
    PipelineResultPageIr page = new PipelineResultPageIr();
    page.setRequestExtension(".html");
    page.setMimeType("text/html");
    page.setStylesheetUri("pages/result.xsl");
    irResource.setResultPages(List.of(page));
    ir.setResources(List.of(irResource));
    when(adaptor.getPipelineIr(any(), eq("sys_foo"))).thenReturn(ir);

    PipelineIrDocument out = resource.getPipelineIr("sys_foo");
    assertEquals(1, out.findResource("Dataset34").getResultPages().size());
    assertEquals(
        "pages/result.xsl",
        out.findResource("Dataset34").getResultPages().get(0).getStylesheetUri());
    assertEquals(".html", out.findResource("Dataset34").getResultPages().get(0).getRequestExtension());
    assertEquals("text/html", out.findResource("Dataset34").getResultPages().get(0).getMimeType());
  }

  @Test
  public void getPipelineIrNotFound() {
    when(adaptor.getPipelineIr(any(), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getPipelineIr("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Pipeline IR not found", ex.getMessage());
  }

  @Test
  public void getPipelineIrMapsIllegalArgumentTo400() {
    when(adaptor.getPipelineIr(any(), eq("sys_foo")))
        .thenThrow(new IllegalArgumentException("bad IR"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getPipelineIr("sys_foo"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("bad IR", ex.getMessage());
  }

  @Test
  public void getPipelineIrWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("IR store down");
    when(adaptor.getPipelineIr(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getPipelineIr("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void getPipelineIrWithoutInjectionFailsWithDiagnostic() {
    PipelinesResource bare = new PipelinesResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.getPipelineIr("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
  }

  @Test
  public void executeDelegatesToAdaptor() {
    PipelineExecuteRequest req = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setAppName("lookupApp");
    expected.setResourceName("DatasetQ");
    expected.setOperation("query");
    expected.setRows(List.of(Map.of("TYPE", "workflow", "NAME", "wf1")));
    when(adaptor.execute(any(), eq("lookupApp"), eq("DatasetQ"), eq(req))).thenReturn(expected);

    PipelineExecuteResult out = resource.execute("lookupApp", "DatasetQ", req);

    assertEquals("lookupApp", out.getAppName());
    assertEquals("DatasetQ", out.getResourceName());
    assertEquals("query", out.getOperation());
    assertEquals(1, out.getRowCount());
    verify(adaptor).execute(any(), eq("lookupApp"), eq("DatasetQ"), eq(req));
  }

  @Test
  public void executePassesNullBodyThrough() {
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("query");
    when(adaptor.execute(any(), eq("app"), eq("res"), isNull())).thenReturn(expected);

    assertEquals("query", resource.execute("app", "res", null).getOperation());
    verify(adaptor).execute(any(), eq("app"), eq("res"), isNull());
  }

  @Test
  public void executeRethrowsWebApplicationException() {
    when(adaptor.execute(any(), eq("missing"), eq("r"), any()))
        .thenThrow(new WebApplicationException("Pipeline application or resource not found", 404));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.execute("missing", "r", PipelineExecuteRequest.empty()));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Pipeline application or resource not found", ex.getMessage());
  }

  @Test
  public void executeMapsIllegalArgumentTo400() {
    when(adaptor.execute(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("bad params"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.execute("app", "res", PipelineExecuteRequest.empty()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("bad params", ex.getMessage());
  }

  @Test
  public void executeWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("runtime not configured");
    when(adaptor.execute(any(), eq("app"), eq("res"), any())).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.execute("app", "res", PipelineExecuteRequest.empty()));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void testInvokeDelegatesToAdaptor() {
    PipelineTestInvokeResult expected = new PipelineTestInvokeResult();
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setOperation("http-query");
    expected.setResult(result);
    expected.setTraceUri("pipelines/app/lastTrace");
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    when(adaptor.testInvoke(any(), eq("app"), eq("res"), eq(body))).thenReturn(expected);

    PipelineTestInvokeResult out = resource.testInvoke("app", "res", body);

    assertEquals("http-query", out.getResult().getOperation());
    assertEquals("pipelines/app/lastTrace", out.getTraceUri());
    verify(adaptor).testInvoke(any(), eq("app"), eq("res"), eq(body));
  }

  @Test
  public void testInvokePassesNullBodyThrough() {
    PipelineTestInvokeResult expected = new PipelineTestInvokeResult();
    when(adaptor.testInvoke(any(), eq("app"), eq("res"), isNull())).thenReturn(expected);

    PipelineTestInvokeResult out = resource.testInvoke("app", "res", null);

    assertSame(expected, out);
    verify(adaptor).testInvoke(any(), eq("app"), eq("res"), isNull());
  }

  @Test
  public void testInvokeRethrowsWebApplicationException() {
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    body.setConfirm(Boolean.FALSE);
    when(adaptor.testInvoke(any(), eq("app"), eq("res"), eq(body)))
        .thenThrow(new WebApplicationException("confirm required", 400));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.testInvoke("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void testInvokeMapsIllegalArgumentTo400() {
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    when(adaptor.testInvoke(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("bad name"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.testInvoke("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void testInvokeWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("boom");
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    when(adaptor.testInvoke(any(), eq("app"), eq("res"), any())).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.testInvoke("app", "res", body));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void testInvokeWithoutInjectionFailsWithDiagnostic() {
    PipelinesResource bare = new PipelinesResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> bare.testInvoke("app", "res", new PipelineTestInvokeRequest()));
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
  }

  @Test
  public void executeWithoutInjectionFailsWithDiagnostic() {
    PipelinesResource bare = new PipelinesResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> bare.execute("app", "res", PipelineExecuteRequest.empty()));
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
  }

  @Test
  public void putHttpBackendTankDelegatesToAdaptor() {
    PipelineHttpBackendTank body = new PipelineHttpBackendTank();
    body.setAdapterType("HTTP");
    body.setUrl("http://127.0.0.1/pipeline-http-fixture");
    when(adaptor.putHttpBackendTank(any(), eq("lookupApp"), eq("DatasetQ"), eq(body)))
        .thenReturn(body);

    PipelineHttpBackendTank out = resource.putHttpBackendTank("lookupApp", "DatasetQ", body);
    assertEquals("HTTP", out.getAdapterType());
    verify(adaptor).putHttpBackendTank(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putHttpBackendTankMapsIllegalArgumentTo400() {
    when(adaptor.putHttpBackendTank(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("cloud url"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putHttpBackendTank("app", "res", new PipelineHttpBackendTank()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("cloud url", ex.getMessage());
  }

  @Test
  public void putDatasourceBackendDelegatesToAdaptor() {
    PipelineDatasourceBackend body = new PipelineDatasourceBackend();
    body.setAdapterType("JDBC");
    body.setDatasourceId("cms");
    when(adaptor.putDatasourceBackend(any(), eq("lookupApp"), eq("DatasetQ"), eq(body)))
        .thenReturn(body);

    PipelineDatasourceBackend out = resource.putDatasourceBackend("lookupApp", "DatasetQ", body);
    assertEquals("JDBC", out.getAdapterType());
    assertEquals("cms", out.getDatasourceId());
    verify(adaptor).putDatasourceBackend(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putDatasourceBackendMapsIllegalArgumentTo400() {
    when(adaptor.putDatasourceBackend(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("not allow-listed"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putDatasourceBackend("app", "res", new PipelineDatasourceBackend()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("not allow-listed", ex.getMessage());
  }

  @Test
  public void putDatasourceBackendPropagatesConnectionTest502() {
    when(adaptor.putDatasourceBackend(any(), eq("app"), eq("res"), any()))
        .thenThrow(new WebApplicationException("Datasource connection test failed for 'cms'", 502));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putDatasourceBackend("app", "res", new PipelineDatasourceBackend()));
    assertEquals(502, ex.getResponse().getStatus());
  }

  @Test
  public void putSqlBackendTankDelegatesToAdaptor() {
    PipelineSqlBackendTank body = new PipelineSqlBackendTank();
    body.setAdapterType("SQL");
    PipelineSqlBackendTable table = new PipelineSqlBackendTable();
    table.setTable("PSX_ADMINLOOKUP");
    table.setAlias("L");
    body.setTables(List.of(table));
    when(adaptor.putSqlBackendTank(any(), eq("lookupApp"), eq("DatasetQ"), eq(body)))
        .thenReturn(body);

    PipelineSqlBackendTank out = resource.putSqlBackendTank("lookupApp", "DatasetQ", body);
    assertEquals("SQL", out.getAdapterType());
    assertEquals(1, out.getTables().size());
    verify(adaptor).putSqlBackendTank(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putSqlBackendTankMapsIllegalArgumentTo400() {
    when(adaptor.putSqlBackendTank(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("multi-table tanks require joins"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putSqlBackendTank("app", "res", new PipelineSqlBackendTank()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("multi-table tanks require joins", ex.getMessage());
  }

  @Test
  public void putSelectorDelegatesToAdaptor() {
    PipelineSelector body = new PipelineSelector();
    body.setNativeStatement("SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id");
    body.setUnique(true);
    when(adaptor.putSelector(any(), eq("lookupApp"), eq("DatasetQ"), eq(body))).thenReturn(body);

    PipelineSelector out = resource.putSelector("lookupApp", "DatasetQ", body);
    assertEquals(true, out.getUnique());
    assertTrue(out.getNativeStatement().startsWith("SELECT"));
    verify(adaptor).putSelector(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putSelectorMapsIllegalArgumentTo400() {
    when(adaptor.putSelector(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("Native SQL escape hatch rejects multi-statement"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putSelector("app", "res", new PipelineSelector()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Native SQL escape hatch rejects multi-statement", ex.getMessage());
  }

  @Test
  public void putPageTankDelegatesToAdaptor() {
    PipelinePageDataTank body = new PipelinePageDataTank();
    body.setSchemaSource("http://localhost/schema/content.dtd");
    body.setActionTypeXmlField("action");
    when(adaptor.putPageTank(any(), eq("lookupApp"), eq("DatasetQ"), eq(body))).thenReturn(body);

    PipelinePageDataTank out = resource.putPageTank("lookupApp", "DatasetQ", body);
    assertEquals("action", out.getActionTypeXmlField());
    assertEquals("http://localhost/schema/content.dtd", out.getSchemaSource());
    verify(adaptor).putPageTank(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putPageTankMapsIllegalArgumentTo400() {
    when(adaptor.putPageTank(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("schemaSource must be an absolute URL"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putPageTank("app", "res", new PipelinePageDataTank()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("schemaSource must be an absolute URL", ex.getMessage());
  }

  @Test
  public void listSchemasDelegatesToAdaptor() {
    com.percussion.rest.pipelines.PipelineSchemaCatalogEntry entry =
        new com.percussion.rest.pipelines.PipelineSchemaCatalogEntry();
    entry.setPath("schemas/orders.json");
    entry.setKind("JSON");
    entry.setOrigin("APP");
    entry.setSchemaSource("file:///schemas/orders.json");
    when(adaptor.listSchemaCatalog(any(), eq("lookupApp"))).thenReturn(List.of(entry));

    List<com.percussion.rest.pipelines.PipelineSchemaCatalogEntry> out =
        resource.listSchemas("lookupApp");
    assertEquals(1, out.size());
    assertEquals("file:///schemas/orders.json", out.get(0).getSchemaSource());
    verify(adaptor).listSchemaCatalog(any(), eq("lookupApp"));
  }

  @Test
  public void listSchemasPropagates404ForUnknownApp() {
    when(adaptor.listSchemaCatalog(any(), eq("no_such_app")))
        .thenThrow(new WebApplicationException("Application not found", 404));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listSchemas("no_such_app"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void deleteDatasourceBackendDelegatesToAdaptor() {
    PipelineDatasourceBackend removed = new PipelineDatasourceBackend();
    removed.setAdapterType("JDBC");
    removed.setDatasourceId("cms");
    when(adaptor.deleteDatasourceBackend(any(), eq("lookupApp"), eq("DatasetQ")))
        .thenReturn(removed);

    PipelineDatasourceBackend out = resource.deleteDatasourceBackend("lookupApp", "DatasetQ");
    assertEquals("cms", out.getDatasourceId());
    verify(adaptor).deleteDatasourceBackend(any(), eq("lookupApp"), eq("DatasetQ"));
  }

  @Test
  public void deleteDatasourceBackendPropagates404WhenNoBackend() {
    when(adaptor.deleteDatasourceBackend(any(), eq("app"), eq("res")))
        .thenThrow(new WebApplicationException("No datasource backend configured", 404));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.deleteDatasourceBackend("app", "res"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void testDatasourceBackendDelegatesToAdaptor() {
    PipelineDatasourceBackend body = new PipelineDatasourceBackend();
    body.setDatasourceId("cms");
    PipelineDatasourceBackend outcome = new PipelineDatasourceBackend();
    outcome.setDatasourceId("cms");
    outcome.setConnectionOk(Boolean.TRUE);
    when(adaptor.testDatasourceBackend(any(), eq("app"), eq("res"), eq(body))).thenReturn(outcome);

    PipelineDatasourceBackend out = resource.testDatasourceBackend("app", "res", body);
    assertEquals(Boolean.TRUE, out.getConnectionOk());
    verify(adaptor).testDatasourceBackend(any(), eq("app"), eq("res"), eq(body));
  }

  @Test
  public void datasourceBackendWithoutInjectionFailsWithDiagnostic() {
    PipelinesResource bare = new PipelinesResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> bare.putDatasourceBackend("app", "res", new PipelineDatasourceBackend()));
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
  }

  @Test
  public void putWebhookHooksDelegatesToAdaptor() {
    PipelineWebhookHooks body = new PipelineWebhookHooks();
    body.setPreUrl("http://127.0.0.1/pipeline-webhook-fixture");
    body.setHttpMethod("POST");
    when(adaptor.putWebhookHooks(any(), eq("lookupApp"), eq("DatasetQ"), eq(body)))
        .thenReturn(body);

    PipelineWebhookHooks out = resource.putWebhookHooks("lookupApp", "DatasetQ", body);
    assertEquals("http://127.0.0.1/pipeline-webhook-fixture", out.getPreUrl());
    verify(adaptor).putWebhookHooks(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putWebhookHooksMapsIllegalArgumentTo400() {
    when(adaptor.putWebhookHooks(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("cloud url"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putWebhookHooks("app", "res", new PipelineWebhookHooks()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("cloud url", ex.getMessage());
  }

  @Test
  public void putFilterGroupDelegatesToAdaptor() {
    PipelineFilterGroup body = new PipelineFilterGroup();
    body.setType("GROUP");
    body.setOp("AND");
    when(adaptor.putFilterGroup(any(), eq("lookupApp"), eq("DatasetQ"), eq(body))).thenReturn(body);

    PipelineFilterGroup out = resource.putFilterGroup("lookupApp", "DatasetQ", body);
    assertEquals("AND", out.getOp());
    verify(adaptor).putFilterGroup(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putFilterGroupMapsIllegalArgumentTo400() {
    when(adaptor.putFilterGroup(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("malformed group"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putFilterGroup("app", "res", new PipelineFilterGroup()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("malformed group", ex.getMessage());
  }

  @Test
  public void putMapperDelegatesToAdaptor() {
    PipelineMapper body = new PipelineMapper();
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField("itemSku");
    row.setBackend("sku");
    row.setBackendKind("COLUMN");
    body.setMappings(List.of(row));
    body.setAllowEmptyDocReturn(Boolean.TRUE);
    when(adaptor.putMapper(any(), eq("lookupApp"), eq("DatasetQ"), eq(body))).thenReturn(body);

    PipelineMapper out = resource.putMapper("lookupApp", "DatasetQ", body);
    assertEquals(1, out.getMappings().size());
    assertEquals("itemSku", out.getMappings().get(0).getDocumentField());
    assertEquals(Boolean.TRUE, out.getAllowEmptyDocReturn());
    verify(adaptor).putMapper(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putMapperMapsIllegalArgumentTo400() {
    when(adaptor.putMapper(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("Mapping row 1: backend is required"));

    PipelineMapper body = new PipelineMapper();
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField("itemSku");
    body.setMappings(List.of(row));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.putMapper("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Mapping row 1: backend is required", ex.getMessage());
  }

  @Test
  public void putMapperRejectsNullBodyWith400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.putMapper("app", "res", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void putUpdaterDelegatesToAdaptor() {
    PipelineUpdater body = new PipelineUpdater();
    body.setAllowInsert(Boolean.TRUE);
    body.setAllowUpdate(Boolean.FALSE);
    body.setAllowDelete(Boolean.FALSE);
    when(adaptor.putUpdater(any(), eq("lookupApp"), eq("DatasetU"), eq(body))).thenReturn(body);

    PipelineUpdater out = resource.putUpdater("lookupApp", "DatasetU", body);
    assertEquals(Boolean.TRUE, out.getAllowInsert());
    assertEquals(Boolean.FALSE, out.getAllowUpdate());
    assertEquals(Boolean.FALSE, out.getAllowDelete());
    verify(adaptor).putUpdater(any(), eq("lookupApp"), eq("DatasetU"), eq(body));
  }

  @Test
  public void putUpdaterPreservesTableQualifiedKeysForMultiTableTank() {
    PipelineUpdater body = new PipelineUpdater();
    body.setAllowUpdate(Boolean.TRUE);
    body.setKeyColumns(List.of("L.NAME", "X.LOOKUP_NAME"));
    when(adaptor.putUpdater(any(), eq("lookupApp"), eq("DatasetU"), eq(body))).thenReturn(body);

    PipelineUpdater out = resource.putUpdater("lookupApp", "DatasetU", body);
    assertEquals(List.of("L.NAME", "X.LOOKUP_NAME"), out.getKeyColumns());
    assertEquals(Boolean.TRUE, out.getAllowUpdate());
    verify(adaptor).putUpdater(any(), eq("lookupApp"), eq("DatasetU"), eq(body));
  }

  @Test
  public void putUpdaterMapsIllegalArgumentTo400() {
    when(adaptor.putUpdater(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("bad flags"));

    PipelineUpdater body = new PipelineUpdater();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.putUpdater("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("bad flags", ex.getMessage());
  }

  @Test
  public void putUpdaterRejectsNullBodyWith400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.putUpdater("app", "res", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void putTransactionModeDelegatesToAdaptor() {
    PipelineTransactionMode body = new PipelineTransactionMode();
    body.setMode(PipelineTransactionMode.MODE_ALL);
    when(adaptor.putTransactionMode(any(), eq("lookupApp"), eq("DatasetU"), eq(body)))
        .thenReturn(body);

    PipelineTransactionMode out = resource.putTransactionMode("lookupApp", "DatasetU", body);
    assertEquals(PipelineTransactionMode.MODE_ALL, out.getMode());
    verify(adaptor).putTransactionMode(any(), eq("lookupApp"), eq("DatasetU"), eq(body));
  }

  @Test
  public void putTransactionModeMapsIllegalArgumentTo400() {
    when(adaptor.putTransactionMode(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("bad mode"));

    PipelineTransactionMode body = new PipelineTransactionMode();
    body.setMode(PipelineTransactionMode.MODE_ROW);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.putTransactionMode("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("bad mode", ex.getMessage());
  }

  @Test
  public void putTransactionModeRejectsNullBodyWith400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.putTransactionMode("app", "res", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void putTransactionModeRejectsUnknownModeWith400() {
    PipelineTransactionMode body = new PipelineTransactionMode();
    body.setMode("batch");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.putTransactionMode("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void putBinaryResourceDelegatesToAdaptor() {
    PipelineBinaryResource body = new PipelineBinaryResource();
    body.setPath("pipeline-binary-fixture");
    body.setContentType("text/plain");
    when(adaptor.putBinaryResource(any(), eq("lookupApp"), eq("DatasetQ"), eq(body)))
        .thenReturn(body);

    PipelineBinaryResource out = resource.putBinaryResource("lookupApp", "DatasetQ", body);
    assertEquals("pipeline-binary-fixture", out.getPath());
    verify(adaptor).putBinaryResource(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putBinaryResourceMapsIllegalArgumentTo400() {
    when(adaptor.putBinaryResource(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("cloud url"));

    PipelineBinaryResource body = new PipelineBinaryResource();
    body.setPath("pipeline-binary-fixture");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.putBinaryResource("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("cloud url", ex.getMessage());
  }

  @Test
  public void putBinaryResourceRejectsBlankPathBeforeAdaptor() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putBinaryResource("app", "res", new PipelineBinaryResource()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Binary resource path is required", ex.getMessage());
    verify(adaptor, never()).putBinaryResource(any(), any(), any(), any());
  }

  @Test
  public void putResultPageDelegatesToAdaptor() {
    PipelineResultPage body = new PipelineResultPage();
    body.setStylesheetUri("pipeline-xsl-result-fixture");
    body.setRequestExtension(".html");
    body.setMimeType("text/html");
    when(adaptor.putResultPage(any(), eq("lookupApp"), eq("DatasetQ"), eq(body))).thenReturn(body);

    PipelineResultPage out = resource.putResultPage("lookupApp", "DatasetQ", body);
    assertEquals("pipeline-xsl-result-fixture", out.getStylesheetUri());
    verify(adaptor).putResultPage(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void putResultPageMapsIllegalArgumentTo400() {
    when(adaptor.putResultPage(any(), eq("app"), eq("res"), any()))
        .thenThrow(new IllegalArgumentException("cloud url"));

    PipelineResultPage body = new PipelineResultPage();
    body.setStylesheetUri("pipeline-xsl-result-fixture");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.putResultPage("app", "res", body));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("cloud url", ex.getMessage());
  }

  @Test
  public void putResultPageRejectsBlankStylesheetBeforeAdaptor() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putResultPage("app", "res", new PipelineResultPage()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Result page stylesheet URI is required", ex.getMessage());
    verify(adaptor, never()).putResultPage(any(), any(), any(), any());
  }

  @Test
  public void putResultPagePresentationNoneAllowsBlankStylesheet() {
    PipelineResultPage body = new PipelineResultPage();
    body.setPresentation("none");
    when(adaptor.putResultPage(any(), eq("lookupApp"), eq("DatasetQ"), eq(body))).thenReturn(body);

    PipelineResultPage out = resource.putResultPage("lookupApp", "DatasetQ", body);
    assertEquals("none", out.getPresentation());
    verify(adaptor).putResultPage(any(), eq("lookupApp"), eq("DatasetQ"), eq(body));
  }

  @Test
  public void getBinaryReturnsFixtureBytesAndContentType() {
    byte[] bytes = "PIPE-BIN-FIXTURE\n".getBytes(java.nio.charset.StandardCharsets.UTF_8);
    when(adaptor.retrieveBinary(any(), eq("lookupApp"), eq("binRes"), any()))
        .thenReturn(new PipelineBinaryPayload("text/plain", bytes, "pipeline-binary-fixture"));

    Response out = resource.getBinary("lookupApp", "binRes");
    assertEquals(200, out.getStatus());
    assertTrue(out.getMediaType().toString().startsWith("text/plain"));
    assertArrayEquals(bytes, (byte[]) out.getEntity());
    verify(adaptor).retrieveBinary(any(), eq("lookupApp"), eq("binRes"), any());
  }

  @Test
  public void getBinaryEmitsContentDispositionWhenConfigured() {
    byte[] bytes = "%PDF-FAKE".getBytes(java.nio.charset.StandardCharsets.UTF_8);
    when(adaptor.retrieveBinary(any(), eq("lookupApp"), eq("binRes"), any()))
        .thenReturn(
            new PipelineBinaryPayload(
                "application/pdf", bytes, null, "attachment", "doc.pdf"));

    Response out = resource.getBinary("lookupApp", "binRes");
    assertEquals(200, out.getStatus());
    Object header = out.getHeaders().getFirst("Content-Disposition");
    assertTrue(header != null && header.toString().contains("attachment"), String.valueOf(header));
    assertTrue(header.toString().contains("doc.pdf"), header.toString());
  }

  @Test
  public void getBinaryForwardsQueryParamsToAdaptor() throws Exception {
    byte[] bytes = "%PDF-FAKE".getBytes(java.nio.charset.StandardCharsets.UTF_8);
    when(adaptor.retrieveBinary(any(), eq("lookupApp"), eq("binRes"), any()))
        .thenReturn(new PipelineBinaryPayload("application/pdf", bytes, null));
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    jakarta.ws.rs.core.MultivaluedMap<String, String> query =
        new jakarta.ws.rs.core.MultivaluedHashMap<>();
    query.putSingle("docId", "42");
    when(uriInfo.getQueryParameters()).thenReturn(query);
    Field f = PipelinesResource.class.getDeclaredField("uriInfo");
    f.setAccessible(true);
    f.set(resource, uriInfo);

    Response out = resource.getBinary("lookupApp", "binRes");
    assertEquals(200, out.getStatus());
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Map<String, Object>> cap = ArgumentCaptor.forClass(Map.class);
    verify(adaptor).retrieveBinary(any(), eq("lookupApp"), eq("binRes"), cap.capture());
    assertEquals("42", cap.getValue().get("docId"));
  }

  @Test
  public void getBinaryOmitsContentDispositionWhenUnconfigured() {
    byte[] bytes = "PIPE-BIN-FIXTURE\n".getBytes(java.nio.charset.StandardCharsets.UTF_8);
    when(adaptor.retrieveBinary(any(), eq("lookupApp"), eq("binRes"), any()))
        .thenReturn(new PipelineBinaryPayload("text/plain", bytes, "pipeline-binary-fixture"));

    Response out = resource.getBinary("lookupApp", "binRes");
    assertEquals(null, out.getHeaders().getFirst("Content-Disposition"));
  }

  @Test
  public void updateApplicationMetadataDelegatesAndNullBodyFailsClosed() {
    PipelineApplicationUpdateRequest body = new PipelineApplicationUpdateRequest();
    body.setDescription("Edited");
    body.setRequestRoot("newRoot");
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName("sys_foo");
    when(adaptor.updateApplicationMetadata(any(), eq("sys_foo"), eq(body))).thenReturn(detail);

    ApplicationDetail out = resource.updateApplicationMetadata("sys_foo", body);
    assertEquals("sys_foo", out.getName());
    verify(adaptor).updateApplicationMetadata(any(), eq("sys_foo"), eq(body));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateApplicationMetadata("sys_foo", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void promoteToNativeIrDelegatesAndMapsConflict() {
    PipelineIrDocument ir = new PipelineIrDocument();
    ir.getApp().setName("sys_foo");
    when(adaptor.promoteToNativeIr(any(), eq("sys_foo"))).thenReturn(ir);
    assertEquals("sys_foo", resource.promoteToNativeIr("sys_foo").getApp().getName());
    verify(adaptor).promoteToNativeIr(any(), eq("sys_foo"));

    when(adaptor.promoteToNativeIr(any(), eq("sys_bar")))
        .thenThrow(new WebApplicationException("Native IR already exists", 409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.promoteToNativeIr("sys_bar"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void importNativeIrDelegatesToAdaptor() {
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName("nativeApp");
    when(adaptor.importNativeIr(any(), eq("{\"irVersion\":\"1.0\"}"))).thenReturn(detail);

    ApplicationDetail out = resource.importNativeIr("{\"irVersion\":\"1.0\"}");
    assertEquals("nativeApp", out.getName());
    verify(adaptor).importNativeIr(any(), eq("{\"irVersion\":\"1.0\"}"));
  }

  @Test
  public void getBinaryMapsMissingFixtureTo404() {
    when(adaptor.retrieveBinary(any(), eq("app"), eq("res"), any())).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getBinary("app", "res"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void putTracingDelegatesToAdaptor() {
    PipelineTracingSettings body = new PipelineTracingSettings();
    body.setEnabled(true);
    when(adaptor.putTracing(any(), eq("lookupApp"), eq(body))).thenReturn(body);

    PipelineTracingSettings out = resource.putTracing("lookupApp", body);
    assertTrue(out.isEnabled());
    verify(adaptor).putTracing(any(), eq("lookupApp"), eq(body));
  }

  @Test
  public void getTracingNotFound() {
    when(adaptor.getTracing(any(), eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getTracing("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void putSecurityDelegatesToAdaptor() {
    PipelineSecuritySettings body = new PipelineSecuritySettings();
    body.setEncryptorRequired(Boolean.TRUE);
    body.setEncryptorKeyStrength(128);
    when(adaptor.putSecurity(any(), eq("lookupApp"), eq(body))).thenReturn(body);

    PipelineSecuritySettings out = resource.putSecurity("lookupApp", body);
    assertEquals(Boolean.TRUE, out.getEncryptorRequired());
    assertEquals(Integer.valueOf(128), out.getEncryptorKeyStrength());
    verify(adaptor).putSecurity(any(), eq("lookupApp"), eq(body));
  }

  @Test
  public void putSecurityNullBodyBecomesEmptySettings() {
    PipelineSecuritySettings empty = new PipelineSecuritySettings();
    when(adaptor.putSecurity(any(), eq("lookupApp"), any(PipelineSecuritySettings.class)))
        .thenReturn(empty);

    PipelineSecuritySettings out = resource.putSecurity("lookupApp", null);
    assertNotNull(out);
    org.mockito.ArgumentCaptor<PipelineSecuritySettings> cap =
        org.mockito.ArgumentCaptor.forClass(PipelineSecuritySettings.class);
    verify(adaptor).putSecurity(any(), eq("lookupApp"), cap.capture());
    assertTrue(cap.getValue().getAcl().isEmpty());
    assertNull(cap.getValue().getEncryptorRequired());
  }

  @Test
  public void putSecurityMapsIllegalArgumentTo400() {
    when(adaptor.putSecurity(any(), eq("lookupApp"), any()))
        .thenThrow(new IllegalArgumentException("ACL entry name is required"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putSecurity("lookupApp", new PipelineSecuritySettings()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void getSecurityDelegatesToAdaptor() {
    PipelineSecuritySettings settings = new PipelineSecuritySettings();
    settings.setAclMultiMembership("mergeMaximumAccess");
    when(adaptor.getSecurity(any(), eq("lookupApp"))).thenReturn(settings);

    PipelineSecuritySettings out = resource.getSecurity("lookupApp");
    assertEquals("mergeMaximumAccess", out.getAclMultiMembership());
    verify(adaptor).getSecurity(any(), eq("lookupApp"));
  }

  @Test
  public void getSecurityNotFound() {
    when(adaptor.getSecurity(any(), eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSecurity("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void getLastTraceDelegatesToAdaptor() {
    PipelineRequestTrace trace = new PipelineRequestTrace();
    trace.setAppName("lookupApp");
    trace.setResourceName("DatasetQ");
    when(adaptor.getLastTrace(any(), eq("lookupApp"))).thenReturn(trace);

    PipelineRequestTrace out = resource.getLastTrace("lookupApp");
    assertEquals("DatasetQ", out.getResourceName());
    verify(adaptor).getLastTrace(any(), eq("lookupApp"));
  }

  @Test
  public void getLastTraceNotFound() {
    when(adaptor.getLastTrace(any(), eq("lookupApp"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getLastTrace("lookupApp"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Last request trace not found", ex.getMessage());
  }

  @Test
  public void getPagerDelegatesToAdaptor() {
    PipelinePager pager = new PipelinePager();
    pager.setPresent(true);
    pager.setMaxRowsPerPage(50);
    pager.setMaxPages(-1);
    pager.setMaxPageLinks(10);
    PipelinePagerSort sort = new PipelinePagerSort();
    sort.setColumn("ORDERS.ORDER_DATE");
    sort.setAscending(false);
    pager.setSort(List.of(sort));
    when(adaptor.getPager(any(), eq("lookupApp"), eq("DatasetQ"))).thenReturn(pager);

    PipelinePager out = resource.getPager("lookupApp", "DatasetQ");
    assertTrue(out.isPresent());
    assertEquals(50, out.getMaxRowsPerPage());
    assertEquals(-1, out.getMaxPages());
    assertEquals(10, out.getMaxPageLinks());
    assertEquals(1, out.getSort().size());
    assertEquals("ORDERS.ORDER_DATE", out.getSort().get(0).getColumn());
    verify(adaptor).getPager(any(), eq("lookupApp"), eq("DatasetQ"));
  }

  @Test
  public void getPagerNotFound() {
    when(adaptor.getPager(any(), eq("missing"), eq("DatasetQ"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getPager("missing", "DatasetQ"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Pipeline pager not found", ex.getMessage());
  }

  @Test
  public void getPagerWrapsFailures() {
    IllegalStateException boom = new IllegalStateException("boom");
    when(adaptor.getPager(any(), eq("app"), eq("res"))).thenThrow(boom);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getPager("app", "res"));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void startApplicationDelegatesToAdaptor() {
    ApplicationDetail d = new ApplicationDetail();
    d.setName("sys_foo");
    d.setActive(true);
    when(adaptor.startApplication(any(), eq("sys_foo"))).thenReturn(d);

    ApplicationDetail out = resource.startApplication("sys_foo");
    assertEquals("sys_foo", out.getName());
    assertEquals(Boolean.TRUE, out.getActive());
    verify(adaptor).startApplication(any(), eq("sys_foo"));
  }

  @Test
  public void startApplicationNotFound() {
    when(adaptor.startApplication(any(), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.startApplication("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void startApplicationRethrowsWebApplicationException() {
    when(adaptor.startApplication(any(), eq("sys_foo")))
        .thenThrow(new WebApplicationException("Admin role required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.startApplication("sys_foo"));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals("Admin role required", ex.getMessage());
  }

  @Test
  public void startApplicationMapsIllegalArgumentTo400() {
    when(adaptor.startApplication(any(), eq("sys_foo")))
        .thenThrow(new IllegalArgumentException("Application is disabled"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.startApplication("sys_foo"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Application is disabled", ex.getMessage());
  }

  @Test
  public void stopApplicationDelegatesToAdaptor() {
    ApplicationDetail d = new ApplicationDetail();
    d.setName("sys_foo");
    d.setActive(false);
    when(adaptor.stopApplication(any(), eq("sys_foo"))).thenReturn(d);

    ApplicationDetail out = resource.stopApplication("sys_foo");
    assertEquals("sys_foo", out.getName());
    assertEquals(Boolean.FALSE, out.getActive());
    verify(adaptor).stopApplication(any(), eq("sys_foo"));
  }

  @Test
  public void stopApplicationNotFound() {
    when(adaptor.stopApplication(any(), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.stopApplication("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void stopApplicationWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("server down");
    when(adaptor.stopApplication(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.stopApplication("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void setApplicationEnabledDelegatesToAdaptor() {
    ApplicationDetail d = new ApplicationDetail();
    d.setName("sys_foo");
    d.setEnabled(false);
    when(adaptor.setApplicationEnabled(any(), eq("sys_foo"), eq(false))).thenReturn(d);

    PipelineEnabledState body = new PipelineEnabledState();
    body.setEnabled(false);
    ApplicationDetail out = resource.setApplicationEnabled("sys_foo", body);
    assertEquals("sys_foo", out.getName());
    assertEquals(Boolean.FALSE, out.getEnabled());
    verify(adaptor).setApplicationEnabled(any(), eq("sys_foo"), eq(false));
  }

  @Test
  public void setApplicationEnabledNotFound() {
    when(adaptor.setApplicationEnabled(any(), eq("missing"), eq(true))).thenReturn(null);

    PipelineEnabledState body = new PipelineEnabledState();
    body.setEnabled(true);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.setApplicationEnabled("missing", body));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void setApplicationEnabledNullBodyFailsClosed() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.setApplicationEnabled("sys_foo", null));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Enabled state body is required", ex.getMessage());
    verify(adaptor, never()).setApplicationEnabled(any(), any(), eq(false));
  }

  @Test
  public void deleteApplicationReturnsNoContentOnSuccess() {
    when(adaptor.deleteApplication(any(), eq("sys_foo"))).thenReturn(true);

    Response out = resource.deleteApplication("sys_foo");

    assertEquals(204, out.getStatus());
    verify(adaptor).deleteApplication(any(), eq("sys_foo"));
  }

  @Test
  public void deleteApplicationNotFound() {
    when(adaptor.deleteApplication(any(), eq("missing"))).thenReturn(false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteApplication("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void deleteApplicationRethrowsNamedFailures() {
    when(adaptor.deleteApplication(any(), eq("running")))
        .thenThrow(new WebApplicationException("Stop the application before deleting it", 409));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteApplication("running"));
    assertEquals(409, ex.getResponse().getStatus());
    assertEquals("Stop the application before deleting it", ex.getMessage());
  }

  @Test
  public void deleteApplicationRethrowsForbidden() {
    when(adaptor.deleteApplication(any(), eq("sys_foo")))
        .thenThrow(new WebApplicationException("Admin role required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteApplication("sys_foo"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void setApplicationEnabledRethrowsWebApplicationException() {
    when(adaptor.setApplicationEnabled(any(), eq("sys_foo"), eq(true)))
        .thenThrow(new WebApplicationException("Admin role required", 403));

    PipelineEnabledState body = new PipelineEnabledState();
    body.setEnabled(true);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.setApplicationEnabled("sys_foo", body));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals("Admin role required", ex.getMessage());
  }

  @Test
  public void setApplicationEnabledWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("server down");
    when(adaptor.setApplicationEnabled(any(), eq("sys_foo"), eq(true))).thenThrow(boom);

    PipelineEnabledState body = new PipelineEnabledState();
    body.setEnabled(true);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.setApplicationEnabled("sys_foo", body));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void getValidationDelegatesToAdaptor() {
    ApplicationValidationResult result = new ApplicationValidationResult();
    result.setName("sys_foo");
    result.setValid(true);
    result.setErrorCount(0);
    result.setWarningCount(0);
    when(adaptor.getValidation(any(), eq("sys_foo"))).thenReturn(result);

    ApplicationValidationResult out = resource.getValidation("sys_foo");
    assertEquals("sys_foo", out.getName());
    assertEquals(Boolean.TRUE, out.getValid());
    verify(adaptor).getValidation(any(), eq("sys_foo"));
  }

  @Test
  public void getValidationNotFound() {
    when(adaptor.getValidation(any(), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getValidation("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void getValidationRethrowsWebApplicationException() {
    when(adaptor.getValidation(any(), eq("sys_foo")))
        .thenThrow(new WebApplicationException("Admin role required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getValidation("sys_foo"));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals("Admin role required", ex.getMessage());
  }

  @Test
  public void getValidationMapsIllegalArgumentTo400() {
    when(adaptor.getValidation(any(), eq("sys_foo")))
        .thenThrow(new IllegalArgumentException("Hidden applications cannot be validated"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getValidation("sys_foo"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Hidden applications cannot be validated", ex.getMessage());
  }

  @Test
  public void getValidationWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("validator down");
    when(adaptor.getValidation(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getValidation("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void getOpenApiReturnsYamlByDefault() {
    Map<String, Object> spec = sampleOpenApiSpec();
    when(adaptor.getOpenApi(any(), eq("sys_foo"))).thenReturn(spec);

    Response out = resource.getOpenApi("sys_foo", "yaml");
    assertEquals(200, out.getStatus());
    assertTrue(
        String.valueOf(out.getMediaType()).contains("yaml"),
        () -> "expected yaml media type, got " + out.getMediaType());
    String yaml = String.valueOf(out.getEntity());
    assertTrue(yaml.contains("openapi:"));
    assertTrue(yaml.contains("/pipelines/sys_foo/resources/DatasetQ/execute"));
    verify(adaptor).getOpenApi(any(), eq("sys_foo"));
  }

  @Test
  public void getOpenApiReturnsJsonMap() {
    Map<String, Object> spec = sampleOpenApiSpec();
    when(adaptor.getOpenApi(any(), eq("sys_foo"))).thenReturn(spec);

    Response out = resource.getOpenApi("sys_foo", "json");
    assertEquals(200, out.getStatus());
    assertEquals(MediaType.APPLICATION_JSON_TYPE, out.getMediaType());
    assertSame(spec, out.getEntity());
  }

  @Test
  public void getOpenApiNotFound() {
    when(adaptor.getOpenApi(any(), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getOpenApi("missing", "yaml"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void getOpenApiInvalidFormatIs400WithoutEcho() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getOpenApi("../evil", "xml"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("OpenAPI format must be yaml or json", ex.getMessage());
    assertFalse(ex.getMessage().contains("../"));
  }

  @Test
  public void getOpenApiRethrowsHiddenAs400() {
    when(adaptor.getOpenApi(any(), eq("secret")))
        .thenThrow(new WebApplicationException("Hidden applications cannot be documented", 400));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getOpenApi("secret", "yaml"));
    assertEquals(400, ex.getResponse().getStatus());
    assertFalse(ex.getMessage().contains("secret"));
  }

  @Test
  public void publishOpenApiDelegatesToAdaptor() {
    PipelineOpenApiPublishResult stub = new PipelineOpenApiPublishResult();
    stub.setAppName("sys_foo");
    stub.setFileName("openapi.yaml");
    stub.setFormat("yaml");
    stub.setResourceCount(2);
    stub.setSizeBytes(512L);
    when(adaptor.publishOpenApi(any(), eq("sys_foo"), eq("yaml"))).thenReturn(stub);

    PipelineOpenApiPublishResult out = resource.publishOpenApi("sys_foo", "yaml");
    assertSame(stub, out);
    verify(adaptor).publishOpenApi(any(), eq("sys_foo"), eq("yaml"));
  }

  @Test
  public void publishOpenApiNotFound() {
    when(adaptor.publishOpenApi(any(), eq("missing"), eq("yaml"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.publishOpenApi("missing", "yaml"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Application not found", ex.getMessage());
  }

  @Test
  public void publishOpenApiMapsIllegalArgumentTo400() {
    when(adaptor.publishOpenApi(any(), eq("app"), eq("xml")))
        .thenThrow(new IllegalArgumentException("OpenAPI format must be yaml or json"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.publishOpenApi("app", "xml"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("OpenAPI format must be yaml or json", ex.getMessage());
  }

  @Test
  public void getOpenApiWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("generator down");
    when(adaptor.getOpenApi(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getOpenApi("sys_foo", "yaml"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void getOpenApiWithoutInjectionFailsWithDiagnostic() {
    PipelinesResource bare = new PipelinesResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.getOpenApi("sys_foo", "yaml"));
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
  }

  @Test
  public void exportApplicationReturnsXmlAttachment() {
    ApplicationExport exported =
        new ApplicationExport("sys_foo", "<PSXApplication><name>sys_foo</name></PSXApplication>");
    when(adaptor.exportApplication(any(), eq("sys_foo"))).thenReturn(exported);

    Response response = resource.exportApplication("sys_foo");

    assertEquals(200, response.getStatus());
    assertEquals("<PSXApplication><name>sys_foo</name></PSXApplication>", response.getEntity());
    assertEquals(
        MediaType.APPLICATION_XML_TYPE, response.getMediaType());
    String disposition = String.valueOf(response.getHeaders().getFirst("Content-Disposition"));
    assertTrue(disposition.contains("sys_foo.xml"), "disposition=" + disposition);
    verify(adaptor).exportApplication(any(), eq("sys_foo"));
  }

  @Test
  public void exportApplicationUnknownMapsTo404WithoutEcho() {
    when(adaptor.exportApplication(any(), eq("secret"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportApplication("secret"));
    assertEquals(404, ex.getResponse().getStatus());
    assertFalse(ex.getMessage().contains("secret"));
  }

  @Test
  public void exportApplicationPropagatesAdaptorStatus() {
    when(adaptor.exportApplication(any(), eq("secret")))
        .thenThrow(new WebApplicationException("Hidden applications cannot be exported", 400));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportApplication("secret"));
    assertEquals(400, ex.getResponse().getStatus());
    assertFalse(ex.getMessage().contains("secret"));
  }

  @Test
  public void exportApplicationWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("serializer down");
    when(adaptor.exportApplication(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportApplication("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void importApplicationDelegatesToAdaptor() {
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName("sys_imported");
    String xml = "<PSXApplication><name>sys_imported</name></PSXApplication>";
    when(adaptor.importApplication(any(), eq(xml))).thenReturn(detail);

    ApplicationDetail out = resource.importApplication(xml);

    assertEquals("sys_imported", out.getName());
    verify(adaptor).importApplication(any(), eq(xml));
  }

  @Test
  public void importApplicationNullMapsTo500() {
    when(adaptor.importApplication(any(), any())).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importApplication("<PSXApplication/>"));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void importApplicationDuplicateMapsTo409() {
    when(adaptor.importApplication(any(), any()))
        .thenThrow(new WebApplicationException("Application already exists: sys_foo", 409));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importApplication("<PSXApplication/>"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void importApplicationInvalidXmlMapsTo400() {
    when(adaptor.importApplication(any(), any()))
        .thenThrow(new IllegalArgumentException("invalid pipeline application design XML"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.importApplication("not-xml"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importApplicationMissingFileMapsTo400() {
    when(adaptor.importApplication(any(), any()))
        .thenThrow(
            new WebApplicationException(
                "Cannot import pipeline application 'pw_probe': the design references files"
                    + " that are not present (file does not exist: blank.dtd). Auxiliary-file"
                    + " transfer is not supported by POST /pipelines/import.",
                400));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.importApplication("<PSXApplication/>"));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("blank.dtd"));
  }

  @Test
  public void exportFilenameSanitizesSeparators() {
    assertEquals("sys_foo.xml", PipelinesResource.exportFilename("sys_foo"));
    assertEquals("a_b.xml", PipelinesResource.exportFilename("a/b"));
    assertEquals("pipeline.xml", PipelinesResource.exportFilename("   "));
  }

  @Test
  public void exportBundleFilenameUsesZipExtension() {
    assertEquals("sys_foo.zip", PipelinesResource.exportBundleFilename("sys_foo"));
    assertEquals("a_b.zip", PipelinesResource.exportBundleFilename("a/b"));
    assertEquals("pipeline.zip", PipelinesResource.exportBundleFilename("   "));
    assertEquals("café.zip", PipelinesResource.exportBundleFilename("café"));
    assertEquals("x.zip", PipelinesResource.exportBundleFilename("x.XML"));
    assertEquals("already.zip", PipelinesResource.exportBundleFilename("already.zip"));
  }

  @Test
  public void exportBundleReturnsZipAttachment() {
    byte[] zip = new byte[] {'P', 'K', 3, 4};
    when(adaptor.exportBundle(any(), eq("sys_foo")))
        .thenReturn(new ApplicationBundleExport("sys_foo", zip));

    Response response = resource.exportBundle("sys_foo");

    assertEquals(200, response.getStatus());
    assertSame(zip, response.getEntity());
    assertEquals("application/zip", response.getMediaType().toString());
    String disposition = String.valueOf(response.getHeaders().getFirst("Content-Disposition"));
    assertTrue(disposition.contains("sys_foo.zip"), "disposition=" + disposition);
    verify(adaptor).exportBundle(any(), eq("sys_foo"));
  }

  @Test
  public void exportBundleUnknownMapsTo404WithoutEcho() {
    when(adaptor.exportBundle(any(), eq("secret"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportBundle("secret"));
    assertEquals(404, ex.getResponse().getStatus());
    assertFalse(ex.getMessage().contains("secret"));
  }

  @Test
  public void exportBundleEmptyBytesMapsTo404() {
    when(adaptor.exportBundle(any(), eq("sys_foo")))
        .thenReturn(new ApplicationBundleExport("sys_foo", null));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportBundle("sys_foo"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void exportBundlePropagatesAdaptorStatus() {
    when(adaptor.exportBundle(any(), eq("secret")))
        .thenThrow(new WebApplicationException("Hidden applications cannot be exported", 400));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportBundle("secret"));
    assertEquals(400, ex.getResponse().getStatus());
    assertFalse(ex.getMessage().contains("secret"));
  }

  @Test
  public void exportBundleWrapsUnexpectedFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("zip down");
    when(adaptor.exportBundle(any(), eq("sys_foo"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportBundle("sys_foo"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void importBundleDelegatesToAdaptorWithNameOverride() {
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName("sys_clone");
    byte[] zip = new byte[] {'P', 'K', 3, 4};
    when(adaptor.importBundle(any(), eq(zip), eq("sys_clone"))).thenReturn(detail);

    ApplicationDetail out = resource.importBundle(zip, "sys_clone");

    assertEquals("sys_clone", out.getName());
    verify(adaptor).importBundle(any(), eq(zip), eq("sys_clone"));
  }

  @Test
  public void importBundleNullMapsTo500() {
    when(adaptor.importBundle(any(), any(), any())).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importBundle(new byte[] {'P', 'K'}, null));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void importBundleDuplicateMapsTo409() {
    when(adaptor.importBundle(any(), any(), any()))
        .thenThrow(new WebApplicationException("Application already exists: sys_foo", 409));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importBundle(new byte[] {'P', 'K'}, null));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void importBundleInvalidZipMapsTo400() {
    when(adaptor.importBundle(any(), any(), any()))
        .thenThrow(new IllegalArgumentException("pipeline bundle is not a valid zip archive"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importBundle(new byte[] {1, 2, 3}, null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importBundleMissingFileMapsTo400() {
    when(adaptor.importBundle(any(), any(), any()))
        .thenThrow(
            new WebApplicationException(
                "Cannot import pipeline application 'pw_probe': the design references files"
                    + " that are not present (file does not exist: blank.dtd).",
                400));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importBundle(new byte[] {'P', 'K'}, null));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("blank.dtd"));
  }

  @Test
  public void contentDispositionAttachmentIncludesRfc5987FilenameStar() {
    String ascii = PipelinesResource.contentDispositionAttachment("sys_foo.xml");
    assertEquals(
        "attachment; filename=\"sys_foo.xml\"; filename*=UTF-8''sys_foo.xml", ascii);

    String mixed = PipelinesResource.contentDispositionAttachment("café.xml");
    assertTrue(mixed.startsWith("attachment; filename=\"caf_.xml\"; filename*=UTF-8''"));
    assertTrue(mixed.contains("filename*=UTF-8''caf%C3%A9.xml"));
  }

  private static Map<String, Object> sampleOpenApiSpec() {    PipelineIrDocument ir = new PipelineIrDocument();
    ir.getApp().setName("sys_foo");
    com.percussion.services.pipeline.model.PipelineResourceIr res =
        new com.percussion.services.pipeline.model.PipelineResourceIr();
    res.setName("DatasetQ");
    res.setKind(com.percussion.services.pipeline.model.PipelineResourceIr.KIND_QUERY);
    ir.getResources().add(res);
    return PipelineOpenApiGenerator.toSpec(ir);
  }

  @Test
  public void createApplicationDelegatesToAdaptor() {
    PipelineCreateRequest req = new PipelineCreateRequest();
    req.setName("blank_app");
    ApplicationDetail detail = new ApplicationDetail();
    detail.setName("blank_app");
    when(adaptor.createApplication(any(), eq(req))).thenReturn(detail);

    ApplicationDetail out = resource.createApplication(req);
    assertEquals("blank_app", out.getName());
    verify(adaptor).createApplication(any(), eq(req));
  }

  @Test
  public void createApplicationDuplicateMapsTo409() {
    PipelineCreateRequest req = new PipelineCreateRequest();
    req.setName("dup_app");
    when(adaptor.createApplication(any(), eq(req)))
        .thenThrow(new WebApplicationException("Application already exists: dup_app", 409));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createApplication(req));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void createUpdateDeleteResourceDelegateToAdaptor() {
    PipelineResourceRequest req = new PipelineResourceRequest();
    req.setName("items");
    req.setKind("QUERY");
    PipelineResourceIr resIr = new PipelineResourceIr();
    resIr.setName("items");
    resIr.setKind("QUERY");
    when(adaptor.createResource(any(), eq("app"), eq(req))).thenReturn(resIr);
    when(adaptor.updateResource(any(), eq("app"), eq("items"), eq(req))).thenReturn(resIr);
    when(adaptor.deleteResource(any(), eq("app"), eq("items"))).thenReturn(true);

    assertEquals("items", resource.createResource("app", req).getName());
    assertEquals("items", resource.updateResource("app", "items", req).getName());
    Response delResp = resource.deleteResource("app", "items");
    assertEquals(204, delResp.getStatus());
  }

  @Test
  public void deleteResourceNotFoundMapsTo404() {
    when(adaptor.deleteResource(any(), eq("app"), eq("missing"))).thenReturn(false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteResource("app", "missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void putPagerDelegatesToAdaptor() {
    PipelinePager pager = new PipelinePager();
    pager.setPresent(true);
    pager.setMaxRowsPerPage(20);
    when(adaptor.putPager(any(), eq("app"), eq("items"), eq(pager))).thenReturn(pager);

    PipelinePager out = resource.putPager("app", "items", pager);
    assertEquals(20, out.getMaxRowsPerPage());
    verify(adaptor).putPager(any(), eq("app"), eq("items"), eq(pager));
  }

  @Test
  public void getAndPutCacheConfigDelegateToAdaptor() {
    PipelineCacheConfig cfg = new PipelineCacheConfig();
    cfg.setPresent(true);
    cfg.setEnabled(true);
    cfg.setAdditionalKeys(List.of("PSXUserContext/User/Name"));
    cfg.setDependencies(List.of("otherApp/otherRes"));
    when(adaptor.getCacheConfig(any(), eq("app"), eq("items"))).thenReturn(cfg);
    when(adaptor.putCacheConfig(any(), eq("app"), eq("items"), eq(cfg))).thenReturn(cfg);

    assertTrue(resource.getCacheConfig("app", "items").isEnabled());
    assertTrue(resource.putCacheConfig("app", "items", cfg).isEnabled());
  }

  @Test
  public void getCacheConfigMissingMapsTo404() {
    when(adaptor.getCacheConfig(any(), eq("app"), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getCacheConfig("app", "missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getAndPutHooksDelegateToAdaptor() {
    PipelineHooks hooks = new PipelineHooks();
    PipelineHook hook = new PipelineHook();
    hook.setExtensionRef("builtin/pipeline/sys_markResult");
    hook.setCondition("meta.adapterType == HTTP");
    hook.setOnError("CONTINUE");
    PipelineHookParam param = new PipelineHookParam("tag", "post-ok");
    param.setSource("LITERAL");
    param.setValueType("STRING");
    hook.setParameters(List.of(param));
    hooks.setPost(List.of(hook));
    when(adaptor.getHooks(any(), eq("app"), eq("items"))).thenReturn(hooks);
    when(adaptor.putHooks(any(), eq("app"), eq("items"), eq(hooks))).thenReturn(hooks);

    PipelineHooks read = resource.getHooks("app", "items");
    assertEquals(1, read.getPost().size());
    assertEquals("CONTINUE", read.getPost().get(0).getOnError());

    PipelineHooks saved = resource.putHooks("app", "items", hooks);
    assertEquals("builtin/pipeline/sys_markResult", saved.getPost().get(0).getExtensionRef());
    verify(adaptor).getHooks(any(), eq("app"), eq("items"));
    verify(adaptor).putHooks(any(), eq("app"), eq("items"), eq(hooks));
  }

  @Test
  public void getHooksMissingMapsTo404() {
    when(adaptor.getHooks(any(), eq("app"), eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getHooks("app", "missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void putHooksMapsIllegalArgumentTo400() {
    when(adaptor.putHooks(any(), eq("app"), eq("items"), any()))
        .thenThrow(new IllegalArgumentException("invalid hook extensionRef"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.putHooks("app", "items", new PipelineHooks()));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("invalid hook extensionRef", ex.getMessage());
  }

  @Test
  public void guessMapperDelegatesToAdaptor() {
    PipelineMapperGuessRequest req = new PipelineMapperGuessRequest();
    req.setDocumentFields(List.of("id", "orderId"));
    PipelineMapper guessed = new PipelineMapper();
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField("orderId");
    row.setBackend("o.ORDER_ID");
    row.setBackendKind("COLUMN");
    guessed.setMappings(List.of(row));
    when(adaptor.guessMapper(any(), eq("app"), eq("orders"), eq(req))).thenReturn(guessed);

    PipelineMapper out = resource.guessMapper("app", "orders", req);

    assertEquals(1, out.getMappings().size());
    assertEquals("o.ORDER_ID", out.getMappings().get(0).getBackend());
    verify(adaptor).guessMapper(any(), eq("app"), eq("orders"), eq(req));
  }

  @Test
  public void guessMapperNullBodyUsesEmptyRequest() {
    PipelineMapper guessed = new PipelineMapper();
    when(adaptor.guessMapper(any(), eq("app"), eq("orders"), any())).thenReturn(guessed);

    PipelineMapper out = resource.guessMapper("app", "orders", null);

    assertSame(guessed, out);
    ArgumentCaptor<PipelineMapperGuessRequest> cap =
        ArgumentCaptor.forClass(PipelineMapperGuessRequest.class);
    verify(adaptor).guessMapper(any(), eq("app"), eq("orders"), cap.capture());
    assertTrue(cap.getValue().getDocumentFields().isEmpty());
  }

  @Test
  public void guessMapperMapsIllegalArgumentTo400() {
    when(adaptor.guessMapper(any(), eq("app"), eq("orders"), any()))
        .thenThrow(new IllegalArgumentException("Guess requires candidate documentFields"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.guessMapper("app", "orders", new PipelineMapperGuessRequest()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void createResourceFromTableDelegatesToAdaptor() {
    PipelineResourceFromTableRequest req = new PipelineResourceFromTableRequest();
    req.setName("ordersFromTable");
    req.setDatasourceId("cms");
    req.setTable("ORDERS");
    PipelineResourceIr resIr = new PipelineResourceIr();
    resIr.setName("ordersFromTable");
    resIr.setKind("QUERY");
    when(adaptor.createResourceFromTable(any(), eq("app"), eq(req))).thenReturn(resIr);

    PipelineResourceIr out = resource.createResourceFromTable("app", req);

    assertEquals("ordersFromTable", out.getName());
    verify(adaptor).createResourceFromTable(any(), eq("app"), eq(req));
  }

  @Test
  public void createResourceFromTableRejectsNullBodyWith400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.createResourceFromTable("app", null));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).createResourceFromTable(any(), any(), any());
  }

  @Test
  public void copyResourceDelegatesToAdaptor() {
    PipelineResourceCopyRequest req = new PipelineResourceCopyRequest();
    req.setName("itemsCopy");
    req.setDescription("copy");
    PipelineResourceIr resIr = new PipelineResourceIr();
    resIr.setName("itemsCopy");
    resIr.setKind("QUERY");
    when(adaptor.copyResource(any(), eq("app"), eq("items"), eq(req))).thenReturn(resIr);

    PipelineResourceIr out = resource.copyResource("app", "items", req);

    assertEquals("itemsCopy", out.getName());
    verify(adaptor).copyResource(any(), eq("app"), eq("items"), eq(req));
  }

  @Test
  public void copyResourceRejectsNullBodyWith400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.copyResource("app", "items", null));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).copyResource(any(), any(), any(), any());
  }

  @Test
  public void copyResourceDuplicateMapsTo409AndMissingTo404() {
    PipelineResourceCopyRequest req = new PipelineResourceCopyRequest();
    req.setName("dup");
    when(adaptor.copyResource(any(), eq("app"), eq("items"), eq(req)))
        .thenThrow(new WebApplicationException("Pipeline resource already exists: dup", 409));
    WebApplicationException dup =
        assertThrows(
            WebApplicationException.class, () -> resource.copyResource("app", "items", req));
    assertEquals(409, dup.getResponse().getStatus());

    req.setName("fresh");
    when(adaptor.copyResource(any(), eq("app"), eq("missing"), eq(req)))
        .thenThrow(new WebApplicationException("Pipeline resource not found", 404));
    WebApplicationException missing =
        assertThrows(
            WebApplicationException.class, () -> resource.copyResource("app", "missing", req));
    assertEquals(404, missing.getResponse().getStatus());
  }
}
