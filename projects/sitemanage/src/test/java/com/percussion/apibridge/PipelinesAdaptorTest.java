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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.ArgumentCaptor;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSApplicationType;
import com.percussion.design.objectstore.PSDataSelector;
import com.percussion.design.objectstore.PSDataSet;
import com.percussion.design.objectstore.PSQueryPipe;
import com.percussion.design.objectstore.PSRequestor;
import com.percussion.design.objectstore.PSResourceCacheSettings;
import com.percussion.design.objectstore.PSResultPager;
import com.percussion.design.objectstore.PSSortedColumn;
import com.percussion.design.objectstore.PSUserContext;
import com.percussion.design.objectstore.server.PSApplicationSummary;
import com.percussion.rest.DesignGap;
import com.percussion.rest.pipelines.ApplicationBundleExport;
import com.percussion.rest.pipelines.ApplicationDetail;
import com.percussion.rest.pipelines.ApplicationSummary;
import com.percussion.rest.pipelines.ApplicationValidationProblem;
import com.percussion.rest.pipelines.ApplicationValidationResult;
import com.percussion.rest.pipelines.PipelineAclEntry;
import com.percussion.rest.pipelines.PipelineApplicationUpdateRequest;
import com.percussion.rest.pipelines.PipelineBinaryResource;
import com.percussion.rest.pipelines.PipelineCacheConfig;
import com.percussion.rest.pipelines.PipelineCreateRequest;
import com.percussion.rest.pipelines.PipelineDatasourceBackend;
import com.percussion.rest.pipelines.PipelineFilterGroup;
import com.percussion.rest.pipelines.PipelinePageDataTank;
import com.percussion.rest.pipelines.PipelineSchemaCatalogEntry;
import com.percussion.utils.io.PathUtils;
import com.percussion.rest.pipelines.PipelinePagerSort;
import com.percussion.rest.pipelines.PipelineResourceRequest;
import com.percussion.rest.pipelines.PipelineResultPage;
import com.percussion.rest.pipelines.PipelineSelector;
import com.percussion.rest.pipelines.PipelineSqlBackendJoin;
import com.percussion.rest.pipelines.PipelineSqlBackendTable;
import com.percussion.rest.pipelines.PipelineSqlBackendTank;
import com.percussion.rest.pipelines.PipelineHttpBackendTank;
import com.percussion.rest.pipelines.PipelineTestInvokeRequest;
import com.percussion.rest.pipelines.PipelineTestInvokeResult;
import com.percussion.rest.pipelines.PipelineMapper;
import com.percussion.rest.pipelines.PipelineMapperEntry;
import com.percussion.rest.pipelines.PipelineMapperGuessRequest;
import com.percussion.rest.pipelines.PipelinePager;
import com.percussion.rest.pipelines.PipelineNotifierRecipient;
import com.percussion.security.validation.URLValidationConfig;
import com.percussion.server.PSServer;
import com.percussion.rest.pipelines.PipelineHttpDiagnostics;
import com.percussion.rest.pipelines.PipelineNotifierTestResult;
import com.percussion.rest.pipelines.PipelineSecuritySettings;
import com.percussion.rest.pipelines.PipelineResourceFromTableRequest;
import com.percussion.rest.pipelines.PipelineOpenApiPublishResult;
import com.percussion.rest.pipelines.PipelineTracingSettings;
import com.percussion.rest.pipelines.PipelineTransactionMode;
import com.percussion.rest.pipelines.PipelineUpdater;
import com.percussion.rest.pipelines.PipelineHook;
import com.percussion.rest.pipelines.PipelineHooks;
import com.percussion.rest.pipelines.PipelineHookParam;
import com.percussion.rest.pipelines.PipelineWebhookHooks;
import com.percussion.security.PSSecurityToken;
import com.percussion.server.PSRequest;
import com.percussion.services.pipeline.IPSPipelineRuntimeService;
import java.util.Optional;
import com.percussion.services.pipeline.binary.PSPipelineBinaryPath;
import com.percussion.services.pipeline.xsl.PSPipelineResultPagePath;
import com.percussion.services.pipeline.http.PSPipelineHttpHostAllowList;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.services.pipeline.model.BackendJoinIr;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineBinaryPayload;
import com.percussion.services.pipeline.model.PipelineBinaryResourceIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PagerStageIr;
import com.percussion.services.pipeline.model.PipelineRequestTrace;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineResultPageIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineWebhookHooksIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import com.percussion.services.pipeline.IPSPipelineIrService;
import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.PSPipelineRuntimeService;
import com.percussion.services.pipeline.model.PipelineAclEntryIr;
import com.percussion.services.pipeline.model.PipelineAppMeta;
import com.percussion.services.pipeline.model.PipelineEncryptorIr;
import com.percussion.services.pipeline.model.PipelineNotifierIr;
import com.percussion.services.pipeline.notify.IPSPipelineMailSender;
import com.percussion.services.pipeline.notify.PSPipelineNotifierDispatcher;
import com.percussion.services.pipeline.model.PipelineRecipientIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.util.PSCollection;
import com.percussion.util.PSProperties;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Field;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiFunction;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Pure unit tests for {@link PipelinesAdaptor} mapping / filter / page helpers (no object-store
 * singleton).
 */
@Tag("UnitTest")
class PipelinesAdaptorTest {

  @Test
  void mapFilterSortLimit_mapsFieldsIncludingHiddenAndAppType() {
    PSApplicationSummary src =
        summary(7, "sys_cmpDocuments", "System docs", true, "sys_cmpDocuments", false, false);
    when(src.getAppType()).thenReturn(PSApplicationType.CONTENT_EDITOR);
    when(src.getVersion()).thenReturn("8.2");

    List<ApplicationSummary> out =
        PipelinesAdaptor.mapFilterSortLimit(new PSApplicationSummary[] {src}, null, 500, 0);

    assertEquals(1, out.size());
    ApplicationSummary dto = out.get(0);
    assertEquals(7, dto.getId());
    assertEquals("sys_cmpDocuments", dto.getName());
    assertEquals("System docs", dto.getDescription());
    assertEquals(Boolean.TRUE, dto.getEnabled());
    assertEquals("sys_cmpDocuments", dto.getAppRoot());
    assertEquals("CONTENT_EDITOR", dto.getAppType());
    assertEquals("8.2", dto.getVersion());
    assertEquals(Boolean.FALSE, dto.getEmpty());
    assertEquals(Boolean.FALSE, dto.getHidden());
  }

  @Test
  void mapFilterSortLimit_filtersByNameAndDescriptionCaseInsensitive() {
    PSApplicationSummary a = summary(1, "AlphaApp", "first", true, "a", false, false);
    PSApplicationSummary b = summary(2, "Beta", "Has DOCS inside", true, "b", false, false);
    PSApplicationSummary c = summary(3, "gamma", "other", true, "c", false, false);
    PSApplicationSummary[] sums = {a, b, c};

    List<ApplicationSummary> byName = PipelinesAdaptor.mapFilterSortLimit(sums, "ALPHA", 500, 0);
    assertEquals(1, byName.size());
    assertEquals("AlphaApp", byName.get(0).getName());

    List<ApplicationSummary> byDesc = PipelinesAdaptor.mapFilterSortLimit(sums, "docs", 500, 0);
    assertEquals(1, byDesc.size());
    assertEquals("Beta", byDesc.get(0).getName());
  }

  @Test
  void mapFilterSortLimit_sortsByNameCaseInsensitive() {
    PSApplicationSummary z = summary(1, "zeta", null, true, "z", false, false);
    PSApplicationSummary a = summary(2, "Alpha", null, true, "a", false, false);
    PSApplicationSummary m = summary(3, "mid", null, true, "m", false, false);

    List<ApplicationSummary> out =
        PipelinesAdaptor.mapFilterSortLimit(new PSApplicationSummary[] {z, a, m}, null, 500, 0);

    assertEquals(
        List.of("Alpha", "mid", "zeta"), out.stream().map(ApplicationSummary::getName).toList());
  }

  @Test
  void mapFilterSortLimit_clampsLimitToMaxAndDefaultsNonPositive() {
    PSApplicationSummary[] sums = new PSApplicationSummary[5];
    for (int i = 0; i < 5; i++) {
      sums[i] = summary(i, "app" + i, null, true, "r" + i, false, false);
    }

    List<ApplicationSummary> defaulted = PipelinesAdaptor.mapFilterSortLimit(sums, null, 0, 0);
    assertEquals(5, defaulted.size());

    List<ApplicationSummary> negativeLimit = PipelinesAdaptor.mapFilterSortLimit(sums, null, -3, 0);
    assertEquals(5, negativeLimit.size());

    // Hard cap: even if limit is huge, at most MAX_LIMIT — with only 5 rows, still 5
    List<ApplicationSummary> huge =
        PipelinesAdaptor.mapFilterSortLimit(sums, null, PipelinesAdaptor.MAX_LIMIT + 500, 0);
    assertEquals(5, huge.size());
    assertEquals(1000, PipelinesAdaptor.MAX_LIMIT);
    assertEquals(500, PipelinesAdaptor.DEFAULT_LIMIT);
  }

  @Test
  void mapFilterSortLimit_appliesOffsetAndLimitWindow() {
    PSApplicationSummary[] sums = new PSApplicationSummary[4];
    for (int i = 0; i < 4; i++) {
      // names force sort order app0..app3
      sums[i] = summary(i, "app" + i, null, true, "r" + i, false, false);
    }

    List<ApplicationSummary> page = PipelinesAdaptor.mapFilterSortLimit(sums, null, 2, 1);
    assertEquals(2, page.size());
    assertEquals("app1", page.get(0).getName());
    assertEquals("app2", page.get(1).getName());
  }

  @Test
  void mapFilterSortLimit_offsetPastEndReturnsEmpty() {
    PSApplicationSummary only = summary(1, "solo", null, true, "s", false, false);
    List<ApplicationSummary> out =
        PipelinesAdaptor.mapFilterSortLimit(new PSApplicationSummary[] {only}, null, 10, 5);
    assertTrue(out.isEmpty());
  }

  @Test
  void toDetail_mapsAppMetaAndDataSets() {
    PSApplication app = mock(PSApplication.class);
    when(app.getId()).thenReturn(42);
    when(app.getName()).thenReturn("sys_cmpDocuments");
    when(app.getDescription()).thenReturn("Docs app");
    when(app.isEnabled()).thenReturn(true);
    when(app.isHidden()).thenReturn(false);
    when(app.getRequestRoot()).thenReturn("sys_cmpDocuments");
    when(app.getApplicationType()).thenReturn(PSApplicationType.CONTENT_EDITOR);
    when(app.getVersion()).thenReturn("8.2");

    PSDataSet ds = mock(PSDataSet.class);
    when(ds.getName()).thenReturn("contenteditor");
    when(ds.getDescription()).thenReturn("CE");
    PSRequestor req = mock(PSRequestor.class);
    when(req.getRequestPage()).thenReturn("contenteditor.html");
    when(ds.getRequestor()).thenReturn(req);

    PSCollection coll = new PSCollection(PSDataSet.class);
    coll.add(ds);
    when(app.getDataSets()).thenReturn(coll);

    ApplicationDetail detail = PipelinesAdaptor.toDetail(app);
    assertEquals(42, detail.getId());
    assertEquals("sys_cmpDocuments", detail.getName());
    assertEquals("CONTENT_EDITOR", detail.getAppType());
    assertEquals(1, detail.getDataSets().size());
    assertEquals("contenteditor", detail.getDataSets().get(0).getName());
    assertEquals("contenteditor.html", detail.getDataSets().get(0).getRequestPage());
    assertEquals("DATASET", detail.getDataSets().get(0).getKind());
    assertNotNull(detail.getDesignGaps());
    assertFalse(detail.getDesignGaps().isEmpty());
    assertTrue(
        detail.getDesignGaps().stream().noneMatch(g -> g.getMessage().toLowerCase().contains("start")),
        "start/stop shipped — designGaps must not claim start/stop unsupported");
  }

  @Test
  void mapFilterSortLimit_skipsNullEntriesAndNullArray() {
    assertTrue(PipelinesAdaptor.mapFilterSortLimit(null, null, 10, 0).isEmpty());

    PSApplicationSummary real = summary(1, "real", null, true, "r", false, false);
    List<ApplicationSummary> out =
        PipelinesAdaptor.mapFilterSortLimit(
            new PSApplicationSummary[] {null, real, null}, null, 10, 0);
    assertEquals(1, out.size());
    assertEquals("real", out.get(0).getName());
  }

  @Test
  void mapFilterSortLimit_mapsHiddenFlag() {
    PSApplicationSummary hidden = summary(9, "secret", "hidden app", false, "sec", true, true);

    List<ApplicationSummary> out =
        PipelinesAdaptor.mapFilterSortLimit(new PSApplicationSummary[] {hidden}, null, 10, 0);

    assertEquals(1, out.size());
    assertEquals(Boolean.TRUE, out.get(0).getHidden());
    assertEquals(Boolean.TRUE, out.get(0).getEmpty());
    assertEquals(Boolean.FALSE, out.get(0).getEnabled());
  }

  @Test
  void matchesNameFilter_checksNameOrDescription() {
    ApplicationSummary dto = new ApplicationSummary();
    dto.setName("Sys_Foo");
    dto.setDescription("Pipeline package");
    assertTrue(PipelinesAdaptor.matchesNameFilter(dto, "sys_"));
    assertTrue(PipelinesAdaptor.matchesNameFilter(dto, "package"));
    assertFalse(PipelinesAdaptor.matchesNameFilter(dto, "missing"));
  }

  @Test
  void isSafeApplicationName_rejectsPathTraversal() {
    assertTrue(PipelinesAdaptor.isSafeApplicationName("sys_cmpDocuments"));
    assertTrue(PipelinesAdaptor.isSafeApplicationName("42"));
    assertFalse(PipelinesAdaptor.isSafeApplicationName("../etc/passwd"));
    assertFalse(PipelinesAdaptor.isSafeApplicationName("foo/bar"));
    assertFalse(PipelinesAdaptor.isSafeApplicationName("foo\\bar"));
    assertFalse(PipelinesAdaptor.isSafeApplicationName(""));
    assertFalse(PipelinesAdaptor.isSafeApplicationName(null));
  }

  @Test
  void resolveApplicationName_returnsTrustedCatalogNameOnly() {
    PSApplicationSummary a = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplicationSummary[] sums = {a};

    // by name (case-insensitive) → catalog name, not raw user casing
    assertEquals(
        "sys_cmpDocuments", PipelinesAdaptor.resolveApplicationName("SYS_CMPDOCUMENTS", sums));
    // by id
    assertEquals("sys_cmpDocuments", PipelinesAdaptor.resolveApplicationName("7", sums));
    // unknown / path injection attempts
    assertNull(PipelinesAdaptor.resolveApplicationName("missing", sums));
    assertNull(PipelinesAdaptor.resolveApplicationName("../sys_cmpDocuments", sums));
    assertNull(PipelinesAdaptor.resolveApplicationName("sys_cmpDocuments/../other", sums));
    assertNull(PipelinesAdaptor.resolveApplicationName("99", sums));
  }

  @Test
  void execute_delegatesToRuntimeService() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setAppName("lookupApp");
    expected.setResourceName("DatasetQ");
    expected.setOperation("query");
    expected.setRows(List.of(Map.of("TYPE", "workflow")));
    PipelineExecuteRequest req = PipelineExecuteRequest.ofParams(Map.of("TYPE", "workflow"));
    when(runtime.execute(eq("lookupApp"), eq("DatasetQ"), eq(req))).thenReturn(expected);

    PipelinesAdaptor adaptor = new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);
    PipelineExecuteResult out =
        adaptor.execute(URI.create("http://localhost/services/"), "lookupApp", "DatasetQ", req);

    assertEquals("query", out.getOperation());
    assertEquals(1, out.getRowCount());
    verify(runtime).execute(eq("lookupApp"), eq("DatasetQ"), eq(req));
  }

  @Test
  void execute_nullBodyBecomesEmptyRequest() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("query");
    when(runtime.execute(eq("app"), eq("res"), any(PipelineExecuteRequest.class)))
        .thenReturn(expected);

    PipelinesAdaptor adaptor = new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);
    assertEquals(
        "query",
        adaptor.execute(URI.create("http://localhost/"), "app", "res", null).getOperation());
  }

  @Test
  void execute_rejectsUnsafeAppOrResourceNames() {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelinesAdaptor adaptor = new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);

    WebApplicationException badApp =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.execute(
                    URI.create("http://localhost/"),
                    "../evil",
                    "res",
                    PipelineExecuteRequest.empty()));
    assertEquals(400, badApp.getResponse().getStatus());

    WebApplicationException badRes =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.execute(
                    URI.create("http://localhost/"),
                    "app",
                    "foo/bar",
                    PipelineExecuteRequest.empty()));
    assertEquals(400, badRes.getResponse().getStatus());
  }

  @Test
  void execute_mapsNotFoundIrTo404() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    when(runtime.execute(anyString(), anyString(), any(PipelineExecuteRequest.class)))
        .thenThrow(new PSPipelineIrException("Pipeline IR not found: missing"));
    PipelinesAdaptor adaptor = new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.execute(
                    URI.create("http://localhost/"),
                    "missing",
                    "res",
                    PipelineExecuteRequest.empty()));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Pipeline application or resource not found", ex.getMessage());
  }

  @Test
  void execute_mapsPlannerFailureTo400() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    when(runtime.execute(anyString(), anyString(), any(PipelineExecuteRequest.class)))
        .thenThrow(new PSPipelineIrException("Insert requires request.rows or request.params"));
    PipelinesAdaptor adaptor = new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.execute(
                    URI.create("http://localhost/"),
                    "updApp",
                    "Ins",
                    PipelineExecuteRequest.empty()));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("Insert requires"));
  }

  @Test
  void execute_overwritesSpoofedTrustedContextWithServerValues() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("query");
    when(runtime.execute(anyString(), anyString(), any(PipelineExecuteRequest.class)))
        .thenReturn(expected);
    PipelinesAdaptor adaptor = new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);

    IPSUserService userService = mock(IPSUserService.class);
    PSCurrentUser currentUser = new PSCurrentUser();
    currentUser.setName("nate");
    currentUser.setEmail("nate@example.com");
    currentUser.setRoles(List.of("Admin"));
    when(userService.getCurrentUser()).thenReturn(currentUser);
    Field userServiceField = PipelinesAdaptor.class.getDeclaredField("userService");
    userServiceField.setAccessible(true);
    userServiceField.set(adaptor, userService);

    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setUserContext(Map.of("name", "evil-spoof"));
    req.setHeaders(Map.of("X-Spoof", "yes"));
    req.setCookies(Map.of("spoof", "yes"));
    req.setCmsItemStatus(Map.of("CONTENTSTATUS.STATEID", "999"));

    adaptor.execute(URI.create("http://localhost/"), "app", "res", req);

    org.mockito.ArgumentCaptor<PipelineExecuteRequest> captor =
        org.mockito.ArgumentCaptor.forClass(PipelineExecuteRequest.class);
    verify(runtime).execute(eq("app"), eq("res"), captor.capture());
    PipelineExecuteRequest sent = captor.getValue();
    assertEquals("nate", sent.getUserContext().get("name"));
    assertEquals(false, sent.getHeaders().containsKey("X-Spoof"));
    assertEquals(false, sent.getCookies().containsKey("spoof"));
    assertEquals(false, sent.getCmsItemStatus().containsKey("CONTENTSTATUS.STATEID"));
  }

  @Test
  void filterGroupDto_roundTripsExpandedValueFields() {
    PipelineFilterGroup dto = new PipelineFilterGroup();
    dto.setType("GROUP");
    dto.setOp("AND");
    PipelineFilterGroup pred = new PipelineFilterGroup();
    pred.setType("PREDICATE");
    pred.setLeftKind("COLUMN");
    pred.setLeft("sku");
    pred.setOperator("IN");
    pred.setRightKind("COLLECTION");
    pred.setRightValues(List.of("SKU-1", "SKU-9"));
    pred.setValueType("STRING");
    dto.setChildren(List.of(pred));

    PipelineFilterGroup back =
        PipelinesAdaptor.fromFilterGroupIr(PipelinesAdaptor.toFilterGroupIr(dto));

    PipelineFilterGroup backPred = back.getChildren().get(0);
    assertEquals("COLLECTION", backPred.getRightKind());
    assertEquals(List.of("SKU-1", "SKU-9"), backPred.getRightValues());
    assertEquals("STRING", backPred.getValueType());
  }

  @Test
  void trustedHeaders_excludesCredentialHeaders() {
    jakarta.servlet.http.HttpServletRequest servletReq =
        mock(jakarta.servlet.http.HttpServletRequest.class);
    java.util.Enumeration<String> names =
        java.util.Collections.enumeration(
            List.of("X-QA-Type", "Authorization", "Cookie", "Set-Cookie", "Proxy-Authorization"));
    when(servletReq.getHeaderNames()).thenReturn(names);
    when(servletReq.getHeader("X-QA-Type")).thenReturn("workflow");
    when(servletReq.getHeader("Authorization")).thenReturn("Bearer secret");

    Map<String, Object> headers = PipelinesAdaptor.trustedHeaders(servletReq);

    assertEquals("workflow", headers.get("X-QA-Type"));
    assertFalse(headers.containsKey("Authorization"));
    assertFalse(headers.containsKey("Cookie"));
    assertFalse(headers.containsKey("Set-Cookie"));
    assertFalse(headers.containsKey("Proxy-Authorization"));
  }

  @Test
  void cmsItemStatusFromDocument_flattensTableColumnAttributes() throws Exception {
    org.w3c.dom.Document doc =
        com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument(
            new java.io.StringReader(
                "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
                    + "<sys_ContentItemStatus>"
                    + "<CONTENTSTATUS CONTENTID=\"42\" STATEID=\"3\"/>"
                    + "<STATES STATE_NAME=\"Draft\"/>"
                    + "</sys_ContentItemStatus>"),
            false);

    Map<String, Object> status = PipelinesAdaptor.cmsItemStatusFromDocument(doc);

    assertEquals("42", status.get("CONTENTSTATUS.CONTENTID"));
    assertEquals("3", status.get("CONTENTSTATUS.STATEID"));
    assertEquals("Draft", status.get("STATES.STATE_NAME"));
  }

  @Test
  void isNotFoundMessage_detectsRuntimeNotFoundWording() {
    assertTrue(PipelinesAdaptor.isNotFoundMessage("Pipeline IR not found: x"));
    assertTrue(PipelinesAdaptor.isNotFoundMessage("Resource not found in IR x: y"));
    assertFalse(PipelinesAdaptor.isNotFoundMessage("Insert requires request.rows"));
    assertFalse(PipelinesAdaptor.isNotFoundMessage(null));
  }

  @Test
  void startApplication_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.startApplication(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments"));
      assertEquals(403, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.ADMIN_REQUIRED, ex.getMessage());
    }
  }

  @Test
  void startApplication_adminCheckUnexpectedRuntimeMapsTo500() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> {
              throw new IllegalStateException("user service exploded");
            },
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.startApplication(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments"));
      assertEquals(500, ex.getResponse().getStatus());
      assertEquals("Admin authorization check failed", ex.getMessage());
    }
  }

  @Test
  void startApplication_startsWhenStopped() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    AtomicBoolean active = new AtomicBoolean(false);
    AtomicBoolean started = new AtomicBoolean(false);
    PipelinesAdaptor.ApplicationLifecycleOps ops =
        new PipelinesAdaptor.ApplicationLifecycleOps() {
          @Override
          public boolean isActive(String appName) {
            return active.get();
          }

          @Override
          public void start(String appName) {
            started.set(true);
            active.set(true);
          }

          @Override
          public boolean stop(String appName) {
            return false;
          }
        };
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> true,
            ops,
            (name, tok) -> detailNamed(name, active.get()));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail out =
          adaptor.startApplication(URI.create("http://localhost/services/"), "sys_cmpDocuments");
      assertNotNull(out);
      assertEquals("sys_cmpDocuments", out.getName());
      assertEquals(Boolean.TRUE, out.getActive());
      assertTrue(started.get());
    }
  }

  @Test
  void startApplication_idempotentWhenAlreadyRunning() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor.ApplicationLifecycleOps ops = mock(PipelinesAdaptor.ApplicationLifecycleOps.class);
    when(ops.isActive("sys_cmpDocuments")).thenReturn(true);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> true,
            ops,
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail out =
          adaptor.startApplication(URI.create("http://localhost/services/"), "7");
      assertEquals(Boolean.TRUE, out.getActive());
      verify(ops, never()).start(anyString());
    }
  }

  @Test
  void startApplication_rejectsHiddenAndDisabled() {
    PSApplicationSummary hidden = summary(1, "hiddenApp", "h", true, "r", false, true);
    PSApplicationSummary disabled = summary(2, "disabledApp", "d", false, "r", false, false);
    PipelinesAdaptor.ApplicationLifecycleOps ops = noopLifecycle();

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);

      PipelinesAdaptor hiddenAdaptor =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {hidden},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> true,
              ops,
              (name, tok) -> detailNamed(name, false));
      WebApplicationException hiddenEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  hiddenAdaptor.startApplication(
                      URI.create("http://localhost/"), "hiddenApp"));
      assertEquals(400, hiddenEx.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.HIDDEN_NOT_ALLOWED, hiddenEx.getMessage());

      PipelinesAdaptor disabledAdaptor =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {disabled},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> true,
              ops,
              (name, tok) -> detailNamed(name, false));
      WebApplicationException disabledEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  disabledAdaptor.startApplication(
                      URI.create("http://localhost/"), "disabledApp"));
      assertEquals(400, disabledEx.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.DISABLED_NOT_ALLOWED, disabledEx.getMessage());
    }
  }

  @Test
  void startApplication_unknownReturnsNull() {
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(
          adaptor.startApplication(URI.create("http://localhost/"), "missing"));
    }
  }

  @Test
  void stopApplication_stopsWhenRunningAndIdempotentWhenStopped() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    AtomicBoolean active = new AtomicBoolean(true);
    AtomicBoolean stopped = new AtomicBoolean(false);
    PipelinesAdaptor.ApplicationLifecycleOps ops =
        new PipelinesAdaptor.ApplicationLifecycleOps() {
          @Override
          public boolean isActive(String appName) {
            return active.get();
          }

          @Override
          public void start(String appName) {}

          @Override
          public boolean stop(String appName) {
            stopped.set(true);
            active.set(false);
            return true;
          }
        };
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> true,
            ops,
            (name, tok) -> detailNamed(name, active.get()));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail out =
          adaptor.stopApplication(URI.create("http://localhost/services/"), "sys_cmpDocuments");
      assertEquals(Boolean.FALSE, out.getActive());
      assertTrue(stopped.get());

      // Second stop is idempotent — already stopped, do not call stop again meaningfully.
      AtomicBoolean secondStop = new AtomicBoolean(false);
      PipelinesAdaptor.ApplicationLifecycleOps stoppedOps =
          new PipelinesAdaptor.ApplicationLifecycleOps() {
            @Override
            public boolean isActive(String appName) {
              return false;
            }

            @Override
            public void start(String appName) {}

            @Override
            public boolean stop(String appName) {
              secondStop.set(true);
              return false;
            }
          };
      PipelinesAdaptor idempotent =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {sum},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> true,
              stoppedOps,
              (name, tok) -> detailNamed(name, false));
      ApplicationDetail again =
          idempotent.stopApplication(URI.create("http://localhost/services/"), "sys_cmpDocuments");
      assertEquals(Boolean.FALSE, again.getActive());
      assertFalse(secondStop.get());
    }
  }

  @Test
  void stopApplication_rejectsHiddenAndRequiresAdmin() {
    PSApplicationSummary hidden = summary(1, "hiddenApp", "h", true, "r", false, true);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);

      PipelinesAdaptor forbidden =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {hidden},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> false,
              noopLifecycle(),
              (name, tok) -> detailNamed(name, true));
      WebApplicationException adminEx =
          assertThrows(
              WebApplicationException.class,
              () -> forbidden.stopApplication(URI.create("http://localhost/"), "hiddenApp"));
      assertEquals(403, adminEx.getResponse().getStatus());

      PipelinesAdaptor hiddenAdaptor =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {hidden},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> true,
              noopLifecycle(),
              (name, tok) -> detailNamed(name, true));
      WebApplicationException hiddenEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  hiddenAdaptor.stopApplication(URI.create("http://localhost/"), "hiddenApp"));
      assertEquals(400, hiddenEx.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.HIDDEN_NOT_ALLOWED, hiddenEx.getMessage());
    }
  }

  private static PipelinesAdaptor enabledAdaptor(
      PSApplicationSummary[] sums,
      java.util.function.BiFunction<String, PSSecurityToken, PSApplication> loader,
      PipelinesAdaptor.ApplicationPersistOps persistOps) {
    return new PipelinesAdaptor(
        tok -> sums,
        () -> mock(IPSPipelineRuntimeService.class),
        () -> mock(IPSPipelineIrService.class),
        loader,
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        persistOps);
  }

  @Test
  void setApplicationEnabled_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.setApplicationEnabled(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments", false));
      assertEquals(403, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.ADMIN_REQUIRED, ex.getMessage());
    }
  }

  @Test
  void setApplicationEnabled_rejectsHidden() {
    PSApplicationSummary hidden = summary(1, "hiddenApp", "h", true, "r", false, true);
    PipelinesAdaptor adaptor =
        enabledAdaptor(
            new PSApplicationSummary[] {hidden},
            (name, tok) -> mock(PSApplication.class),
            mock(PipelinesAdaptor.ApplicationPersistOps.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.setApplicationEnabled(URI.create("http://localhost/"), "hiddenApp", false));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.HIDDEN_NOT_ALLOWED, ex.getMessage());
    }
  }

  @Test
  void setApplicationEnabled_unknownReturnsNull() {
    PipelinesAdaptor adaptor =
        enabledAdaptor(
            new PSApplicationSummary[0],
            (name, tok) -> mock(PSApplication.class),
            mock(PipelinesAdaptor.ApplicationPersistOps.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.setApplicationEnabled(URI.create("http://localhost/"), "missing", false));
    }
  }

  @Test
  void setApplicationEnabled_disablesEnabledApp() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.isEnabled()).thenReturn(true);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor adaptor =
        enabledAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail out =
          adaptor.setApplicationEnabled(
              URI.create("http://localhost/services/"), "sys_cmpDocuments", false);
      assertNotNull(out);
      assertEquals("sys_cmpDocuments", out.getName());
      verify(persistOps).saveEnabledFlag(eq("sys_cmpDocuments"), eq(false), any());
    }
  }

  @Test
  void setApplicationEnabled_enablesDisabledApp() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", false, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.isEnabled()).thenReturn(false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor adaptor =
        enabledAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail out =
          adaptor.setApplicationEnabled(
              URI.create("http://localhost/services/"), "sys_cmpDocuments", true);
      assertNotNull(out);
      verify(persistOps).saveEnabledFlag(eq("sys_cmpDocuments"), eq(true), any());
    }
  }

  @Test
  void setApplicationEnabled_noopWhenFlagAlreadyMatches() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.isEnabled()).thenReturn(true);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor adaptor =
        enabledAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail out =
          adaptor.setApplicationEnabled(
              URI.create("http://localhost/services/"), "sys_cmpDocuments", true);
      assertNotNull(out);
      verify(persistOps, never()).saveEnabledFlag(anyString(), eq(true), any());
    }
  }

  @Test
  void setApplicationEnabled_mapsLockConflictTo409() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.isEnabled()).thenReturn(true);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(
            new com.percussion.design.objectstore.PSLockedException(1, "sys_cmpDocuments"))
        .when(persistOps)
        .saveEnabledFlag(eq("sys_cmpDocuments"), eq(false), any());
    PipelinesAdaptor adaptor =
        enabledAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.setApplicationEnabled(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments", false));
      assertEquals(409, ex.getResponse().getStatus());
    }
  }

  @Test
  void setApplicationEnabled_mapsValidationFailureTo400() throws Exception {    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.isEnabled()).thenReturn(false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(
            new com.percussion.design.objectstore.PSSystemValidationException(
                1, "Application failed validation"))
        .when(persistOps)
        .saveEnabledFlag(eq("sys_cmpDocuments"), eq(true), any());
    PipelinesAdaptor adaptor =
        enabledAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.setApplicationEnabled(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments", true));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  private static PipelinesAdaptor deleteAdaptor(
      PSApplicationSummary[] sums,
      boolean active,
      PipelinesAdaptor.ApplicationPersistOps persistOps) {
    PipelinesAdaptor.ApplicationLifecycleOps lifecycle =
        new PipelinesAdaptor.ApplicationLifecycleOps() {
          @Override
          public boolean isActive(String appName) {
            return active;
          }

          @Override
          public void start(String appName) {}

          @Override
          public boolean stop(String appName) {
            return false;
          }
        };
    return new PipelinesAdaptor(
        tok -> sums,
        () -> mock(IPSPipelineRuntimeService.class),
        () -> mock(IPSPipelineIrService.class),
        (name, tok) -> mock(PSApplication.class),
        () -> true,
        lifecycle,
        (name, tok) -> detailNamed(name, false),
        null,
        persistOps);
  }

  @Test
  void deleteApplication_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.deleteApplication(URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(403, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.ADMIN_REQUIRED, ex.getMessage());
    }
  }

  @Test
  void deleteApplication_rejectsHidden() {
    PSApplicationSummary hidden = summary(1, "hiddenApp", "h", true, "r", false, true);
    PipelinesAdaptor adaptor =
        deleteAdaptor(
            new PSApplicationSummary[] {hidden},
            false,
            mock(PipelinesAdaptor.ApplicationPersistOps.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.deleteApplication(URI.create("http://localhost/"), "hiddenApp"));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.HIDDEN_NOT_ALLOWED, ex.getMessage());
    }
  }

  @Test
  void deleteApplication_unknownReturnsFalse() {
    PipelinesAdaptor adaptor =
        deleteAdaptor(
            new PSApplicationSummary[0],
            false,
            mock(PipelinesAdaptor.ApplicationPersistOps.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertFalse(adaptor.deleteApplication(URI.create("http://localhost/"), "missing"));
    }
  }

  @Test
  void deleteApplication_invalidNameIs400() {
    PipelinesAdaptor adaptor =
        deleteAdaptor(
            new PSApplicationSummary[0],
            false,
            mock(PipelinesAdaptor.ApplicationPersistOps.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.deleteApplication(URI.create("http://localhost/"), "a/b"));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void deleteApplication_deletesStoppedApp() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor adaptor =
        deleteAdaptor(new PSApplicationSummary[] {sum}, false, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertTrue(
          adaptor.deleteApplication(URI.create("http://localhost/"), "sys_cmpDocuments"));
      verify(persistOps).deleteApplication(eq("sys_cmpDocuments"), any());
    }
  }

  @Test
  void deleteApplication_runningIs409() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor adaptor =
        deleteAdaptor(new PSApplicationSummary[] {sum}, true, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.deleteApplication(URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(409, ex.getResponse().getStatus());
      assertEquals("Stop the application before deleting it", ex.getMessage());
      verify(persistOps, never()).deleteApplication(anyString(), any());
    }
  }

  @Test
  void deleteApplication_mapsLockConflictTo409() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(
            new com.percussion.design.objectstore.PSLockedException(1, "sys_cmpDocuments"))
        .when(persistOps)
        .deleteApplication(eq("sys_cmpDocuments"), any());
    PipelinesAdaptor adaptor =
        deleteAdaptor(new PSApplicationSummary[] {sum}, false, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.deleteApplication(URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(409, ex.getResponse().getStatus());
    }
  }

  @Test
  void deleteApplication_missingMapsToFalse() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(
            new com.percussion.error.PSNotFoundException("Pipeline application not found"))
        .when(persistOps)
        .deleteApplication(eq("sys_cmpDocuments"), any());
    PipelinesAdaptor adaptor =
        deleteAdaptor(new PSApplicationSummary[] {sum}, false, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertFalse(
          adaptor.deleteApplication(URI.create("http://localhost/"), "sys_cmpDocuments"));
    }
  }

  @Test
  void deleteApplication_mapsAuthzTo403() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(
            new com.percussion.security.PSAuthorizationException("delete application", "sys_cmpDocuments", "s"))
        .when(persistOps)
        .deleteApplication(eq("sys_cmpDocuments"), any());
    PipelinesAdaptor adaptor =
        deleteAdaptor(new PSApplicationSummary[] {sum}, false, persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.deleteApplication(URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(403, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.ADMIN_REQUIRED, ex.getMessage());
    }
  }

  @Test
  void getValidation_requiresAdminAndRejectsHidden() {
    PSApplicationSummary visible = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplicationSummary hidden = summary(1, "hiddenApp", "h", true, "r", false, true);
    PipelinesAdaptor.ApplicationValidationOps ops =
        (name, sum, tok) -> PipelinesAdaptor.toValidationResult(sum.getId(), name, List.of());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);

      PipelinesAdaptor forbidden =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {visible},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> false,
              noopLifecycle(),
              (name, tok) -> detailNamed(name, false),
              ops);
      WebApplicationException adminEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  forbidden.getValidation(
                      URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(403, adminEx.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.ADMIN_REQUIRED, adminEx.getMessage());

      PipelinesAdaptor hiddenAdaptor =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {hidden},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> true,
              noopLifecycle(),
              (name, tok) -> detailNamed(name, false),
              ops);
      WebApplicationException hiddenEx =
          assertThrows(
              WebApplicationException.class,
              () -> hiddenAdaptor.getValidation(URI.create("http://localhost/"), "hiddenApp"));
      assertEquals(400, hiddenEx.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.HIDDEN_NOT_ALLOWED, hiddenEx.getMessage());
    }
  }

  @Test
  void getValidation_returnsProblemsSummaryForTrustedCatalogName() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    ApplicationValidationProblem error = new ApplicationValidationProblem();
    error.setSeverity(CollectingApplicationValidator.SEVERITY_ERROR);
    error.setCode("1301");
    error.setMessage("Missing requestor");
    error.setResource("contenteditor");
    error.setPath("PSDataSet#1[contenteditor]");
    ApplicationValidationProblem warning = new ApplicationValidationProblem();
    warning.setSeverity(CollectingApplicationValidator.SEVERITY_WARNING);
    warning.setCode("1400");
    warning.setMessage("Inefficient mapping");

    PipelinesAdaptor.ApplicationValidationOps ops =
        (name, summary, tok) ->
            PipelinesAdaptor.toValidationResult(summary.getId(), name, List.of(error, warning));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            ops);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationValidationResult out =
          adaptor.getValidation(URI.create("http://localhost/services/"), "SYS_CMPDOCUMENTS");
      assertNotNull(out);
      assertEquals(7, out.getId());
      assertEquals("sys_cmpDocuments", out.getName());
      assertEquals(Boolean.FALSE, out.getValid());
      assertEquals(1, out.getErrorCount());
      assertEquals(1, out.getWarningCount());
      assertEquals(2, out.getProblems().size());
      assertEquals("1301", out.getProblems().get(0).getCode());
    }
  }

  @Test
  void getValidation_unknownReturnsNullAndRejectsPathTraversal() {
    PipelinesAdaptor.ApplicationValidationOps ops =
        (name, sum, tok) -> PipelinesAdaptor.toValidationResult(1, name, List.of());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> null,
            ops);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getValidation(URI.create("http://localhost/"), "missing"));
      assertNull(adaptor.getValidation(URI.create("http://localhost/"), "../evil"));
    }
  }

  @Test
  void toValidationResult_countsSeveritiesAndMarksValidWhenNoErrors() {
    ApplicationValidationProblem warning = new ApplicationValidationProblem();
    warning.setSeverity(CollectingApplicationValidator.SEVERITY_WARNING);
    warning.setCode("1");
    warning.setMessage("warn");

    ApplicationValidationResult validOnlyWarnings =
        PipelinesAdaptor.toValidationResult(3, "app", List.of(warning));
    assertEquals(Boolean.TRUE, validOnlyWarnings.getValid());
    assertEquals(0, validOnlyWarnings.getErrorCount());
    assertEquals(1, validOnlyWarnings.getWarningCount());

    ApplicationValidationResult empty = PipelinesAdaptor.toValidationResult(3, "app", List.of());
    assertEquals(Boolean.TRUE, empty.getValid());
    assertEquals(0, empty.getErrorCount());
    assertEquals(0, empty.getWarningCount());
  }

  @Test
  void defaultDesignGaps_doesNotClaimValidationReadUnsupported() {
    List<DesignGap> gaps = PipelinesAdaptor.defaultDesignGaps();
    assertTrue(
        gaps.stream().noneMatch(g -> g.getMessage().toLowerCase().contains("validation")),
        "validation/problems read shipped — designGaps must not claim it unsupported");
    assertTrue(
        gaps.stream().noneMatch(g -> g.getMessage().toLowerCase().contains("enable / disable")),
        "Admin enable/disable shipped — designGaps must not claim it unsupported");
    assertTrue(
        gaps.stream().anyMatch(g -> g.getMessage().toLowerCase().contains("graph edit")),
        "graph edit / IR write should remain listed as a gap");
    assertTrue(
        gaps.stream().anyMatch(g -> g.getMessage().toLowerCase().contains("backendtank")),
        "HTTP backend tank persist should be called out as the native write that shipped");
  }

  @Test
  void putHttpBackendTank_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putHttpBackendTank_rejectsCloudUrl() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl("https://erp.example/api/items");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().toLowerCase().contains("loopback"), ex.getMessage());
    }
  }

  @Test
  void putHttpBackendTank_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      PipelineHttpBackendTank saved =
          adaptor.putHttpBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("HTTP", saved.getAdapterType());
      assertEquals(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, saved.getUrl());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      BackendTankStageIr tank = persisted.findResource("items").getStages().getBackendTank();
      assertTrue(tank.isHttpAdapter());
      assertEquals(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, tank.getUrl());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putHttpBackendTank_rejectsCredentialHeader() {
    assertHeaderRequires400(Map.of("Authorization", "Bearer secret"), "Authorization");
    assertHeaderRequires400(Map.of("  cookie  ", "x=1"), "cookie");
    assertHeaderRequires400(Map.of("Content-Length", "10"), "Content-Length");
  }

  private static void assertHeaderRequires400(Map<String, String> headers, String echoed) {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setHttpHeaders(headers);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains(echoed.trim()), ex.getMessage());
    }
  }

  @Test
  void putHttpBackendTank_rejectsBadHeaderNameValueAndParams() {
    assertHeaderRequires400(Map.of("", "v"), "blank");
    assertHeaderRequires400(Map.of("X Bad", "v"), "X Bad");
    assertHeaderRequires400(Map.of("X-Ok", "a\nb"), "X-Ok");
    // Wire rejects non-ASCII header values (JDK HttpRequest) — persist agrees (Codex P2).
    assertHeaderRequires400(Map.of("X-Uni", "日本"), "X-Uni");
    assertParamRequires400(Map.of("", "v"), "blank");
    assertParamRequires400(Map.of("a b", "v"), "a b");
  }

  private static void assertParamRequires400(Map<String, String> params, String echoed) {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setHttpParams(params);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(
          ex.getMessage().toLowerCase().contains(echoed.toLowerCase().trim()), ex.getMessage());
    }
  }

  @Test
  void putHttpBackendTank_rejectsBadResponsePath() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setResponsePath("$.data[*]");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("responsePath"), ex.getMessage());
    }
  }

  @Test
  void putHttpBackendTank_persistsHeadersParamsAndResponsePath() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setHttpHeaders(Map.of("X-Pipe-Test", "yes"));
      body.setHttpParams(Map.of("status", "OPEN"));
      body.setResponsePath("$.data.items");
      PipelineHttpBackendTank saved =
          adaptor.putHttpBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(Map.of("X-Pipe-Test", "yes"), saved.getHttpHeaders());
      assertEquals(Map.of("status", "OPEN"), saved.getHttpParams());
      assertEquals("$.data.items", saved.getResponsePath());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      BackendTankStageIr tank = cap.getValue().findResource("items").getStages().getBackendTank();
      assertEquals(Map.of("X-Pipe-Test", "yes"), tank.getHttpHeaders());
      assertEquals(Map.of("status", "OPEN"), tank.getHttpParams());
      assertEquals("$.data.items", tank.getResponsePath());
    }
  }

  @Test
  void putHttpBackendTank_writeMethodPromotesQueryResourceToUpdate() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr queryResource = new PipelineResourceIr();
    queryResource.setName("items");
    queryResource.setKind(PipelineResourceIr.KIND_QUERY);
    imported.getResources().add(queryResource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(imported));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setHttpMethod("post");
      PipelineHttpBackendTank saved =
          adaptor.putHttpBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      // Write method is normalized on the wire contract and promotes update intent.
      assertEquals("POST", saved.getHttpMethod());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineResourceIr persisted = cap.getValue().findResource("items");
      assertEquals(PipelineResourceIr.KIND_UPDATE, persisted.getKind());
      assertEquals("POST", persisted.getStages().getBackendTank().getHttpMethod());
    }
  }

  @Test
  void putHttpBackendTank_getMethodOnUpdateResourceFailsClosed() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_NATIVE);
    imported.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr updateResource = new PipelineResourceIr();
    updateResource.setName("items");
    updateResource.setKind(PipelineResourceIr.KIND_UPDATE);
    imported.getResources().add(updateResource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(imported));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setHttpMethod("GET");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("GET"), ex.getMessage());
      assertTrue(ex.getMessage().contains("UPDATE"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putHttpBackendTank_rejectsUnsupportedHttpMethod() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      body.setHttpMethod("TRACE");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("httpMethod"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putSqlBackendTank_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "items",
              sqlTank(null, List.of(sqlTable("PSX_ADMINLOOKUP", "L")), List.of()));
      assertEquals("SQL", saved.getAdapterType());
      assertEquals(1, saved.getTables().size());
      assertEquals("L", saved.getTables().get(0).getAlias());
      assertEquals("PSX_ADMINLOOKUP", saved.getTables().get(0).getTable());
      assertTrue(saved.getJoins().isEmpty());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      BackendTankStageIr tank = persisted.findResource("items").getStages().getBackendTank();
      assertTrue(tank.isPresent());
      assertEquals(1, tank.getTables().size());
      assertEquals(0, tank.getJoinCount());
      assertTrue(tank.getJoins().isEmpty());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putSqlBackendTank_savesJoinAndDatasourceBinding() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            () ->
                Map.of(
                    "cms",
                    new DatabaseExplorerAdaptor.ConfiguredDatasource(
                        "cms", "cms", "cms", false)),
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank(
              "cms",
              List.of(sqlTable("PSX_ADMINLOOKUP", "L"), sqlTable("PSX_LOOKUP_EXTRA", "X")),
              List.of(sqlJoin("left", "L.NAME", "X.LOOKUP_NAME")));
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("SQL", saved.getAdapterType());
      assertEquals("cms", saved.getDatasourceId());
      assertEquals(2, saved.getTables().size());
      assertEquals(1, saved.getJoins().size());
      assertEquals("LEFT", saved.getJoins().get(0).getJoinType());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      BackendTankStageIr tank = cap.getValue().findResource("items").getStages().getBackendTank();
      assertEquals("cms", tank.getDatasourceId());
      assertTrue(tank.isDatasourceAdapter());
      assertEquals(1, tank.getJoinCount());
      assertEquals("L.NAME", tank.getJoins().get(0).getLeft());
    }
  }

  @Test
  void putSqlBackendTank_rejectsMissingBodyAndBadAdapter() {
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSqlBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", null));
      assertEquals(400, missing.getResponse().getStatus());

      PipelineSqlBackendTank badAdapter =
          sqlTank(null, List.of(sqlTable("T1", "A")), List.of());
      badAdapter.setAdapterType("HTTP");
      WebApplicationException adapterEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSqlBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", badAdapter));
      assertEquals(400, adapterEx.getResponse().getStatus());
      assertTrue(adapterEx.getMessage().contains("adapterType"), adapterEx.getMessage());
    }
  }

  @Test
  void putSqlBackendTank_rejectsBadTablesAndJoins() {
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      // Empty tables.
      assertSqlTankRejected(
          adaptor, sqlTank(null, List.of(), List.of()), 400, "at least one table");
      // Bad table name.
      assertSqlTankRejected(
          adaptor,
          sqlTank(null, List.of(sqlTable("NO SPACES", "A")), List.of()),
          400,
          "invalid table name");
      // Duplicate alias.
      assertSqlTankRejected(
          adaptor,
          sqlTank(null, List.of(sqlTable("T1", "A"), sqlTable("T2", "a")), List.of(sqlJoin("INNER", "A.C1", "T2.C2"))),
          400,
          "Duplicate");
      // Multi-table without joins.
      assertSqlTankRejected(
          adaptor,
          sqlTank(null, List.of(sqlTable("T1", "A"), sqlTable("T2", "B")), List.of()),
          400,
          "require at least one join");
      // Single table with joins.
      assertSqlTankRejected(
          adaptor,
          sqlTank(null, List.of(sqlTable("T1", "A")), List.of(sqlJoin("INNER", "A.C1", "A.C2"))),
          400,
          "must not carry joins");
      // Bad join type.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("CROSS", "A.C1", "B.C2"))),
          400,
          "unsupported join type");
      // Unknown alias.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "A.C1", "ZZZ.C2"))),
          400,
          "unknown table alias");
      // Unqualified side.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "C1", "B.C2"))),
          400,
          "qualified as alias.column");
      // Multi-part qualifiers fail closed instead of truncating to the alias.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "A.C1", "X.B.C2"))),
          400,
          "single table alias");
      // Disconnected join graph: C is uncovered.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B"), sqlTable("T3", "C")),
              List.of(sqlJoin("INNER", "A.C1", "B.C2"))),
          400,
          "must connect all backend tables");
      // Two disjoint pairs are disconnected.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(
                  sqlTable("T1", "A"),
                  sqlTable("T2", "B"),
                  sqlTable("T3", "C"),
                  sqlTable("T4", "D")),
              List.of(sqlJoin("INNER", "A.C1", "B.C2"), sqlJoin("LEFT", "C.C1", "D.C2"))),
          400,
          "must connect all backend tables");
      // Planner parity: `$`/`#` pass Database Explorer browse shapes but the SQL
      // planner (`PSPipelineSqlPlanner.SAFE_IDENT`) rejects them — save fails closed.
      assertSqlTankRejected(
          adaptor,
          sqlTank(null, List.of(sqlTable("T$1", "A")), List.of()),
          400,
          "invalid table name");
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "A.C$1", "B.C2"))),
          400,
          "invalid");
      // Physical table name is not a join qualifier when an alias is set
      // (planner parity: joins resolve strictly by table alias).
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "A.C1", "T2.C2"))),
          400,
          "unknown table alias");
      // Self join via alias + physical name bypass attempt.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "A.C1", "T1.C2"))),
          400,
          "unknown table alias");
      // Self join.
      assertSqlTankRejected(
          adaptor,
          sqlTank(
              null,
              List.of(sqlTable("T1", "A"), sqlTable("T2", "B")),
              List.of(sqlJoin("INNER", "A.C1", "A.C2"))),
          400,
          "itself");
      // Non-allow-listed datasource.
      assertSqlTankRejected(
          adaptor,
          sqlTank("shadow", List.of(sqlTable("T1", "A")), List.of()),
          400,
          "allow-list");
    }
  }

  @Test
  void putSqlBackendTank_nullDatasourcePreservesBinding() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(datasourceBoundDoc()));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            () ->
                Map.of(
                    "cms",
                    new DatabaseExplorerAdaptor.ConfiguredDatasource(
                        "cms", "cms", "cms", false)),
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank(null, List.of(sqlTable("T1", "A")), List.of());
      // Null adapter + null datasource preserves the stored JDBC binding entirely.
      body.setAdapterType(null);
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      // Null preserves the stored JDBC binding instead of clearing it.
      assertEquals("cms", saved.getDatasourceId());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      BackendTankStageIr tank = cap.getValue().findResource("items").getStages().getBackendTank();
      assertEquals("cms", tank.getDatasourceId());
      assertEquals(BackendTankStageIr.ADAPTER_JDBC, tank.getAdapterType());
      assertTrue(tank.isDatasourceAdapter());
    }
  }

  @Test
  void putSqlBackendTank_blankDatasourceClearsBinding() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(datasourceBoundDoc()));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank("", List.of(sqlTable("T1", "A")), List.of());
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      // Blank clears the binding and demotes the stale JDBC adapter to SQL.
      assertNull(saved.getDatasourceId());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      BackendTankStageIr tank = cap.getValue().findResource("items").getStages().getBackendTank();
      assertNull(tank.getDatasourceId());
      assertEquals(BackendTankStageIr.ADAPTER_SQL, tank.getAdapterType());
      assertEquals(1, tank.getTables().size());
    }
  }

  @Test
  void putSqlBackendTank_savesConnectedThreeTableChain() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "items",
              sqlTank(
                  null,
                  List.of(sqlTable("T1", "A"), sqlTable("T2", "B"), sqlTable("T3", "C")),
                  List.of(
                      sqlJoin("INNER", "A.C1", "B.C2"),
                      sqlJoin("LEFT", "B.C3", "C.C4"))));
      assertEquals(3, saved.getTables().size());
      assertEquals(2, saved.getJoins().size());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      BackendTankStageIr tank = cap.getValue().findResource("items").getStages().getBackendTank();
      assertEquals(2, tank.getJoinCount());
    }
  }

  @Test
  void putSqlBackendTank_jdbcWithoutDatasourceNormalizesToSql() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank(null, List.of(sqlTable("T1", "A")), List.of());
      body.setAdapterType("JDBC");
      // A JDBC marker without a datasource binding routes nothing; it normalizes to SQL.
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("SQL", saved.getAdapterType());
      assertNull(saved.getDatasourceId());
    }
  }

  @Test
  void putSqlBackendTank_persistsClassicJndiTableDatasource() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      // Classic JNDI table labels round-trip unvalidated (opaque passthrough).
      PipelineSqlBackendTable jndi = sqlTable("T1", "A");
      jndi.setDatasource("jdbc/RhythmyxData");
      PipelineSqlBackendTank body = sqlTank(null, List.of(jndi), List.of());
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("jdbc/RhythmyxData", saved.getTables().get(0).getDatasource());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      assertEquals(
          "jdbc/RhythmyxData",
          cap.getValue().findResource("items").getStages().getBackendTank().getTables().get(0)
              .getDatasource());
    }
  }

  /** Native IR whose resource already carries a JDBC datasource binding. */
  private static PipelineIrDocument datasourceBoundDoc() {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("items");
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    tank.setDatasourceId("cms");
    stages.setBackendTank(tank);
    resource.setStages(stages);
    doc.getResources().add(resource);
    return doc;
  }

  @Test
  void putSqlBackendTank_rejectsHttpTankWithConflict() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr httpResource = new PipelineResourceIr();
    httpResource.setName("items");
    httpResource.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr httpTank = new BackendTankStageIr();
    httpTank.setPresent(true);
    httpTank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    httpTank.setUrl("http://127.0.0.1:9/fixture");
    stages.setBackendTank(httpTank);
    httpResource.setStages(stages);
    nativeDoc.getResources().add(httpResource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSqlBackendTank(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      sqlTank(null, List.of(sqlTable("T1", "A")), List.of())));
      assertEquals(409, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putSelector_persistsNativeStatementAndDistinct() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSelector body = new PipelineSelector();
      body.setNativeStatement("  SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id  ");
      body.setUnique(true);
      PipelineSelector saved =
          adaptor.putSelector(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(
          "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id", saved.getNativeStatement());
      assertEquals(Boolean.TRUE, saved.getUnique());

      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      SelectorStageIr stage = cap.getValue().findResource("items").getStages().getSelector();
      assertTrue(stage.isPresent());
      assertTrue(stage.isUnique());
      assertEquals(SelectorStageIr.METHOD_NATIVE, stage.getMethod());
      assertEquals(
          "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id", stage.getNativeStatement());
    }
  }

  @Test
  void putSelector_rejectsUnsafeNativeStatement() {
    PipelinesAdaptor adaptor = selectorAdaptor(null, mock(IPSPipelineIrService.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSelector body = new PipelineSelector();
      body.setNativeStatement("SELECT 1 FROM DUAL; DELETE FROM CONTENTSTATUS");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSelector(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("multi-statement"), ex.getMessage());

      PipelineSelector dml = new PipelineSelector();
      dml.setNativeStatement("DELETE FROM CONTENTSTATUS");
      WebApplicationException dmlEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSelector(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", dml));
      assertEquals(400, dmlEx.getResponse().getStatus());
      assertTrue(dmlEx.getMessage().contains("SELECT/WITH"), dmlEx.getMessage());
    }
  }

  @Test
  void putSelector_blankStatementClearsToWhereWhenFilterRemains() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resourceIr = new PipelineResourceIr();
    resourceIr.setName("items");
    resourceIr.setKind(PipelineResourceIr.KIND_QUERY);
    SelectorStageIr stored = new SelectorStageIr();
    stored.setPresent(true);
    stored.setMethod(SelectorStageIr.METHOD_NATIVE);
    stored.setNativeStatement("SELECT contentid FROM CONTENTSTATUS");
    stored.setUnique(true);
    stored.setWhereClauses(List.of(new WhereClauseIr()));
    resourceIr.getStages().setSelector(stored);
    nativeDoc.getResources().add(resourceIr);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSelector body = new PipelineSelector();
      body.setNativeStatement("   ");
      PipelineSelector saved =
          adaptor.putSelector(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertNull(saved.getNativeStatement());
      SelectorStageIr stage = nativeDoc.findResource("items").getStages().getSelector();
      assertNull(stage.getNativeStatement());
      assertEquals(SelectorStageIr.METHOD_WHERE, stage.getMethod());
      // null unique preserves the stored DISTINCT flag
      assertTrue(stage.isUnique());
    }
  }

  @Test
  void putSelector_uniqueOnlyPreservesStoredNativeStatement() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resourceIr = new PipelineResourceIr();
    resourceIr.setName("items");
    resourceIr.setKind(PipelineResourceIr.KIND_QUERY);
    SelectorStageIr stored = new SelectorStageIr();
    stored.setPresent(true);
    stored.setMethod(SelectorStageIr.METHOD_NATIVE);
    stored.setNativeStatement("SELECT contentid FROM CONTENTSTATUS");
    stored.setUnique(true);
    resourceIr.getStages().setSelector(stored);
    nativeDoc.getResources().add(resourceIr);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSelector body = new PipelineSelector();
      body.setUnique(false);
      PipelineSelector saved =
          adaptor.putSelector(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("SELECT contentid FROM CONTENTSTATUS", saved.getNativeStatement());
      assertEquals(Boolean.FALSE, saved.getUnique());
      SelectorStageIr stage = nativeDoc.findResource("items").getStages().getSelector();
      assertEquals(SelectorStageIr.METHOD_NATIVE, stage.getMethod());
      assertEquals("SELECT contentid FROM CONTENTSTATUS", stage.getNativeStatement());
      assertFalse(stage.isUnique());
    }
  }

  @Test
  void putPageTank_persistsSchemaSourceAndActionField() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePageDataTank body = new PipelinePageDataTank();
      body.setSchemaSource("http://localhost/schema/content.dtd");
      body.setActionTypeXmlField("action");
      PipelinePageDataTank saved =
          adaptor.putPageTank(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("http://localhost/schema/content.dtd", saved.getSchemaSource());
      assertEquals("action", saved.getActionTypeXmlField());

      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PageTankStageIr stage = cap.getValue().findResource("items").getStages().getPageTank();
      assertTrue(stage.isPresent());
      assertEquals("http://localhost/schema/content.dtd", stage.getSchemaSource());
      assertEquals("action", stage.getActionTypeXmlField());
    }
  }

  @Test
  void putPageTank_persistsJsonSchemaContractAndRejectsInvalidOnes() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePageDataTank body = new PipelinePageDataTank();
      body.setJsonSchema("{\"type\":\"object\",\"required\":[\"address\"]}");
      body.setJsonSchemaRef("schemas/item.json");
      body.setJsonSchemaEnabled(Boolean.TRUE);
      PipelinePageDataTank saved =
          adaptor.putPageTank(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("{\"type\":\"object\",\"required\":[\"address\"]}", saved.getJsonSchema());
      assertEquals("schemas/item.json", saved.getJsonSchemaRef());
      assertEquals(Boolean.TRUE, saved.getJsonSchemaEnabled());
      PageTankStageIr stage = nativeDoc.findResource("items").getStages().getPageTank();
      assertTrue(stage.isJsonSchemaEnabled());
      assertEquals("schemas/item.json", stage.getJsonSchemaRef());

      // Null preserves the stored flag/schema; blank clears the ref.
      PipelinePageDataTank partial = new PipelinePageDataTank();
      partial.setJsonSchemaRef(" ");
      PipelinePageDataTank savedPartial =
          adaptor.putPageTank(URI.create("http://localhost/"), "sys_cmpDocuments", "items", partial);
      assertEquals(Boolean.TRUE, savedPartial.getJsonSchemaEnabled());
      assertNull(savedPartial.getJsonSchemaRef());
      assertEquals(
          "{\"type\":\"object\",\"required\":[\"address\"]}", savedPartial.getJsonSchema());

      // Malformed schema JSON and external $ref targets fail closed at save time.
      PipelinePageDataTank malformed = new PipelinePageDataTank();
      malformed.setJsonSchema("{not json");
      WebApplicationException schemaEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", malformed));
      assertEquals(400, schemaEx.getResponse().getStatus());

      PipelinePageDataTank externalRef = new PipelinePageDataTank();
      externalRef.setJsonSchema("{\"$ref\":\"https://example.invalid/schema.json\"}");
      WebApplicationException refEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", externalRef));
      assertEquals(400, refEx.getResponse().getStatus());

      PipelinePageDataTank traversal = new PipelinePageDataTank();
      traversal.setJsonSchemaRef("../escape.json");
      WebApplicationException traversalEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", traversal));
      assertEquals(400, traversalEx.getResponse().getStatus());
      assertTrue(traversalEx.getMessage().contains("jsonSchemaRef"), traversalEx.getMessage());

      // Drive-relative Windows spelling (C:rel) is refused at save time too (#8405 agy N1).
      PipelinePageDataTank driveRelative = new PipelinePageDataTank();
      driveRelative.setJsonSchemaRef("C:schemas/item.json");
      WebApplicationException driveEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", driveRelative));
      assertEquals(400, driveEx.getResponse().getStatus());
    }
  }

  @Test
  void putPageTank_rejectsInvalidSchemaAndLongActionField() {
    PipelinesAdaptor adaptor = selectorAdaptor(null, mock(IPSPipelineIrService.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePageDataTank relative = new PipelinePageDataTank();
      relative.setSchemaSource("schema/content.dtd");
      WebApplicationException urlEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", relative));
      assertEquals(400, urlEx.getResponse().getStatus());
      assertTrue(urlEx.getMessage().contains("schemaSource"), urlEx.getMessage());

      PipelinePageDataTank tooLong = new PipelinePageDataTank();
      tooLong.setActionTypeXmlField("x".repeat(256));
      WebApplicationException fieldEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", tooLong));
      assertEquals(400, fieldEx.getResponse().getStatus());
      assertTrue(fieldEx.getMessage().contains("actionTypeXmlField"), fieldEx.getMessage());
    }
  }

  @Test
  void putPageTank_blankFieldsClearStoredValues() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resourceIr = new PipelineResourceIr();
    resourceIr.setName("items");
    PageTankStageIr stored = new PageTankStageIr();
    stored.setPresent(true);
    stored.setSchemaSource("file:///opt/perc/schema/content.dtd");
    stored.setActionTypeXmlField("action");
    resourceIr.getStages().setPageTank(stored);
    nativeDoc.getResources().add(resourceIr);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePageDataTank body = new PipelinePageDataTank();
      body.setSchemaSource(" ");
      body.setActionTypeXmlField("");
      PipelinePageDataTank saved =
          adaptor.putPageTank(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertNull(saved.getSchemaSource());
      assertNull(saved.getActionTypeXmlField());
      PageTankStageIr stage = nativeDoc.findResource("items").getStages().getPageTank();
      assertNull(stage.getSchemaSource());
      assertNull(stage.getActionTypeXmlField());
    }
  }

  @Test
  void putSelectorAndPageTank_rejectMissingBodyAndNonAdmin() {
    PipelinesAdaptor adminAdaptor = selectorAdaptor(null, mock(IPSPipelineIrService.class));
    PipelinesAdaptor nonAdmin =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null,
            null,
            java.util.Map::of,
            cmsName -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException selectorMissing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adminAdaptor.putSelector(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", null));
      assertEquals(400, selectorMissing.getResponse().getStatus());
      WebApplicationException pageTankMissing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adminAdaptor.putPageTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", null));
      assertEquals(400, pageTankMissing.getResponse().getStatus());

      WebApplicationException selectorForbidden =
          assertThrows(
              WebApplicationException.class,
              () ->
                  nonAdmin.putSelector(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      new PipelineSelector()));
      assertEquals(403, selectorForbidden.getResponse().getStatus());
      WebApplicationException pageTankForbidden =
          assertThrows(
              WebApplicationException.class,
              () ->
                  nonAdmin.putPageTank(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      new PipelinePageDataTank()));
      assertEquals(403, pageTankForbidden.getResponse().getStatus());
    }
  }

  @Test
  void requireValidSchemaSource_rejectsOpaqueHostlessAndCredentialedUrls() {
    assertEquals(
        "http://localhost/schema/content.dtd",
        PipelinesAdaptor.requireValidSchemaSource("http://localhost/schema/content.dtd"));
    assertEquals(
        "file:///opt/perc/schema/content.dtd",
        PipelinesAdaptor.requireValidSchemaSource("file:///opt/perc/schema/content.dtd"));
    // RFC 8089: "localhost" is the local-host alias for a file URL.
    assertEquals(
        "file://localhost/opt/perc/schema/content.dtd",
        PipelinesAdaptor.requireValidSchemaSource("file://localhost/opt/perc/schema/content.dtd"));
    for (String bad :
        List.of(
            "http:foo",
            "file:relative/content.dtd",
            "http:///schema.dtd",
            "http://user:pass@localhost/schema.dtd",
            "file:///",
            "file://server/share/content.dtd",
            "file://my_server/share/content.dtd",
            "file://%73erver/share/content.dtd",
            "file://user@my_server/share/content.dtd",
            "file://localhost:8080/opt/perc/schema/content.dtd",
            "file:////server/share/content.dtd",
            "schema/content.dtd",
            "ftp://localhost/schema.dtd")) {
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> PipelinesAdaptor.requireValidSchemaSource(bad),
              bad);
      assertEquals(400, ex.getResponse().getStatus(), bad);
    }
  }

  /** Adaptor wired for selector / page tank writes; {@code sum} may be null for rejection tests. */
  private static PipelinesAdaptor selectorAdaptor(
      PSApplicationSummary sum, IPSPipelineIrService ir) {
    return new PipelinesAdaptor(
        tok -> sum == null ? new PSApplicationSummary[0] : new PSApplicationSummary[] {sum},
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        (name, tok) -> mock(PSApplication.class),
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, true),
        null,
        null,
        java.util.Map::of,
        cmsName -> null);
  }

  private static void assertSqlTankRejected(
      PipelinesAdaptor adaptor, PipelineSqlBackendTank body, int status, String fragment) {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.putSqlBackendTank(
                    URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
    assertEquals(status, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains(fragment), ex.getMessage());
  }

  private static PipelineSqlBackendTank sqlTank(
      String datasourceId,
      List<PipelineSqlBackendTable> tables,
      List<PipelineSqlBackendJoin> joins) {
    PipelineSqlBackendTank tank = new PipelineSqlBackendTank();
    tank.setAdapterType("SQL");
    tank.setDatasourceId(datasourceId);
    tank.setTables(tables);
    tank.setJoins(joins);
    return tank;
  }

  private static PipelineSqlBackendTable sqlTable(String table, String alias) {
    PipelineSqlBackendTable ref = new PipelineSqlBackendTable();
    ref.setTable(table);
    ref.setAlias(alias);
    return ref;
  }

  private static PipelineSqlBackendJoin sqlJoin(String joinType, String left, String right) {
    PipelineSqlBackendJoin join = new PipelineSqlBackendJoin();
    join.setJoinType(joinType);
    join.setLeft(left);
    join.setRight(right);
    return join;
  }

  @Test
  void requireValidHttpTankBody_rejectsMissingBodyWrongAdapterAndCloudUrl() {
    WebApplicationException missing =
        assertThrows(
            WebApplicationException.class, () -> PipelinesAdaptor.requireValidHttpTankBody(null));
    assertEquals(400, missing.getResponse().getStatus());
    assertTrue(missing.getMessage().contains("body"), missing.getMessage());

    PipelineHttpBackendTank wrongAdapter = new PipelineHttpBackendTank();
    wrongAdapter.setAdapterType("JDBC");
    wrongAdapter.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    WebApplicationException adapterEx =
        assertThrows(
            WebApplicationException.class,
            () -> PipelinesAdaptor.requireValidHttpTankBody(wrongAdapter));
    assertEquals(400, adapterEx.getResponse().getStatus());
    assertTrue(adapterEx.getMessage().contains("adapterType"), adapterEx.getMessage());

    PipelineHttpBackendTank cloud = new PipelineHttpBackendTank();
    cloud.setAdapterType("HTTP");
    cloud.setUrl("https://erp.example/api/items");
    WebApplicationException urlEx =
        assertThrows(
            WebApplicationException.class, () -> PipelinesAdaptor.requireValidHttpTankBody(cloud));
    assertEquals(400, urlEx.getResponse().getStatus());

    PipelineHttpBackendTank valid = new PipelineHttpBackendTank();
    valid.setAdapterType("HTTP");
    valid.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    PipelinesAdaptor.requireValidHttpTankBody(valid);
  }

  @Test
  void requireValidHttpTankMethod_defaultsGetNormalizesWriteAndRejectsUnsupported() {
    PipelineHttpBackendTank blank = new PipelineHttpBackendTank();
    assertEquals("GET", PipelinesAdaptor.requireValidHttpTankMethod(blank));

    blank.setHttpMethod(" post ");
    assertEquals("POST", PipelinesAdaptor.requireValidHttpTankMethod(blank));

    blank.setHttpMethod("TRACE");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> PipelinesAdaptor.requireValidHttpTankMethod(blank));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("httpMethod"), ex.getMessage());
  }

  @Test
  void toHttpBackendTankResponse_echoesPersistedTankFields() {
    BackendTankStageIr backend = new BackendTankStageIr();
    backend.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    backend.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    backend.setHttpMethod("PATCH");
    backend.setHttpHeaders(Map.of("X-Test", "1"));
    backend.setHttpParams(Map.of("status", "OPEN"));
    backend.setResponsePath("$.data.items");

    PipelineHttpBackendTank out = PipelinesAdaptor.toHttpBackendTankResponse(backend);
    assertEquals(BackendTankStageIr.ADAPTER_HTTP, out.getAdapterType());
    assertEquals(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, out.getUrl());
    assertEquals("PATCH", out.getHttpMethod());
    assertEquals(Map.of("X-Test", "1"), out.getHttpHeaders());
    assertEquals(Map.of("status", "OPEN"), out.getHttpParams());
    assertEquals("$.data.items", out.getResponsePath());
  }

  @Test
  void putHttpBackendTank_rejectsInvalidNamesBodyAndAdapterBeforePersist() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    PipelineHttpBackendTank valid = new PipelineHttpBackendTank();
    valid.setAdapterType("HTTP");
    valid.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);

    WebApplicationException badApp =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.putHttpBackendTank(
                    URI.create("http://localhost/"), "../evil", "items", valid));
    assertEquals(400, badApp.getResponse().getStatus());
    assertTrue(badApp.getMessage().contains("application name"), badApp.getMessage());

    WebApplicationException badRes =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.putHttpBackendTank(
                    URI.create("http://localhost/"), "sys_cmpDocuments", "../evil", valid));
    assertEquals(400, badRes.getResponse().getStatus());
    assertTrue(badRes.getMessage().contains("resource name"), badRes.getMessage());

    WebApplicationException missingBody =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.putHttpBackendTank(
                    URI.create("http://localhost/"), "sys_cmpDocuments", "items", null));
    assertEquals(400, missingBody.getResponse().getStatus());
    assertTrue(missingBody.getMessage().contains("body"), missingBody.getMessage());

    PipelineHttpBackendTank wrongAdapter = new PipelineHttpBackendTank();
    wrongAdapter.setAdapterType("JDBC");
    wrongAdapter.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    WebApplicationException badAdapter =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.putHttpBackendTank(
                    URI.create("http://localhost/"), "sys_cmpDocuments", "items", wrongAdapter));
    assertEquals(400, badAdapter.getResponse().getStatus());
    verify(ir, never()).save(any());
  }

  @Test
  void putHttpBackendTank_requiresCurrentRequest() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      security.when(PSSecurityFilter::getCurrentRequest).thenReturn(null);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      IllegalStateException ex =
          assertThrows(
              IllegalStateException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertTrue(ex.getMessage().contains("No current request"), ex.getMessage());
    }
  }

  @Test
  void putHttpBackendTank_unknownApplicationIs404() {
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "missingApp", "items", body));
      assertEquals(404, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("Application not found"), ex.getMessage());
    }
  }

  @Test
  void putHttpBackendTank_missingClassicAppScaffoldsNativeDocument() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      PipelineHttpBackendTank saved =
          adaptor.putHttpBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL, saved.getUrl());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals("sys_cmpDocuments", persisted.getApp().getName());
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      assertEquals(PipelineResourceIr.KIND_QUERY, persisted.findResource("items").getKind());
    }
  }

  @Test
  void putHttpBackendTank_defaultsUnknownResourceKindToQuery() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr unknownResource = new PipelineResourceIr();
    unknownResource.setName("items");
    unknownResource.setKind(PipelineResourceIr.KIND_UNKNOWN);
    nativeDoc.getResources().add(unknownResource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      adaptor.putHttpBackendTank(
          URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(PipelineResourceIr.KIND_QUERY, unknownResource.getKind());
    }
  }

  @Test
  void putHttpBackendTank_mapsIrFailureNotFoundAndClientError() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService notFoundIr = mock(IPSPipelineIrService.class);
    when(notFoundIr.load("sys_cmpDocuments"))
        .thenThrow(new PSPipelineIrException("pipeline ir not found: sys_cmpDocuments"));
    PipelinesAdaptor notFoundAdaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> notFoundIr,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      WebApplicationException notFound =
          assertThrows(
              WebApplicationException.class,
              () ->
                  notFoundAdaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(404, notFound.getResponse().getStatus());
      assertTrue(notFound.getMessage().contains("not found"), notFound.getMessage());
    }

    IPSPipelineIrService badIr = mock(IPSPipelineIrService.class);
    when(badIr.load("sys_cmpDocuments")).thenThrow(new PSPipelineIrException("bad ir state"));
    PipelinesAdaptor badAdaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> badIr,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHttpBackendTank body = new PipelineHttpBackendTank();
      body.setAdapterType("HTTP");
      body.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
      WebApplicationException bad =
          assertThrows(
              WebApplicationException.class,
              () ->
                  badAdaptor.putHttpBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, bad.getResponse().getStatus());
      assertTrue(bad.getMessage().contains("bad ir state"), bad.getMessage());
    }
  }

  @Test
  void requireValidResponsePath_blankKeepsWholeDocumentHeuristic()
      throws PSPipelineIrException {
    assertNull(PipelinesAdaptor.requireValidResponsePath(null));
    assertNull(PipelinesAdaptor.requireValidResponsePath("   "));
    assertEquals("$.data.items", PipelinesAdaptor.requireValidResponsePath("  $.data.items  "));
  }

  @Test
  void testInvoke_queryResourceRunsWithoutConfirm() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("lookupApp")).thenReturn(Optional.of(nativeDoc("lookupApp", "DatasetQ", "QUERY")));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("http-query");
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(expected);
    PipelineRequestTrace trace = new PipelineRequestTrace();
    trace.setAppName("lookupApp");
    when(runtime.getLastTrace("lookupApp")).thenReturn(trace);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    PipelineTestInvokeResult out =
        adaptor.testInvoke(
            URI.create("http://localhost/services/"),
            "lookupApp",
            "DatasetQ",
            new PipelineTestInvokeRequest());

    assertEquals("http-query", out.getResult().getOperation());
    // Trace bodies are admin-only (Codex P1): a caller without a user service sees the link
    // but no embedded trace.
    assertNull(out.getTrace());
    assertEquals("/services/pipelines/lookupApp/lastTrace", out.getTraceUri());
    ArgumentCaptor<PipelineIrDocument> docCap = ArgumentCaptor.forClass(PipelineIrDocument.class);
    ArgumentCaptor<PipelineResourceIr> resCap = ArgumentCaptor.forClass(PipelineResourceIr.class);
    verify(runtime).execute(docCap.capture(), resCap.capture(), any(PipelineExecuteRequest.class));
    assertEquals("lookupApp", docCap.getValue().getApp().getName());
    assertEquals("DatasetQ", resCap.getValue().getName());
  }

  @Test
  void testInvoke_forwardsPagingToExecute() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("lookupApp")).thenReturn(Optional.of(nativeDoc("lookupApp", "DatasetQ", "QUERY")));
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(new PipelineExecuteResult());

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    body.setPage(2);
    body.setPageSize(10);
    adaptor.testInvoke(
        URI.create("http://localhost/services/"), "lookupApp", "DatasetQ", body);

    ArgumentCaptor<PipelineExecuteRequest> reqCap =
        ArgumentCaptor.forClass(PipelineExecuteRequest.class);
    verify(runtime)
        .execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            reqCap.capture());
    assertEquals(Integer.valueOf(2), reqCap.getValue().getPage());
    assertEquals(Integer.valueOf(10), reqCap.getValue().getPageSize());
  }

  @Test
  void testInvoke_traceUriEncodesSpecialNameCharacters() {
    assertEquals(
        "/services/pipelines/catalog%23v2/lastTrace",
        PipelinesAdaptor.testInvokeTraceUri(
            URI.create("http://localhost/services/"), "catalog#v2"));
    assertEquals(
        "/pipelines/my%20app/lastTrace",
        PipelinesAdaptor.testInvokeTraceUri(URI.create("http://localhost/"), "my app"));
    assertEquals(
        "pipelines/my%20app/lastTrace",
        PipelinesAdaptor.testInvokeTraceUri(null, "my app"));
  }

  @Test
  void testInvoke_embedsTraceForAdminCallersOnly() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("lookupApp")).thenReturn(Optional.of(nativeDoc("lookupApp", "DatasetQ", "QUERY")));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("http-query");
    when(runtime.execute(any(PipelineIrDocument.class), any(PipelineResourceIr.class), any()))
        .thenReturn(expected);
    PipelineRequestTrace trace = new PipelineRequestTrace();
    trace.setAppName("lookupApp");
    when(runtime.getLastTrace("lookupApp")).thenReturn(trace);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    IPSUserService userService = mock(IPSUserService.class);
    PSCurrentUser currentUser = mock(PSCurrentUser.class);
    when(currentUser.getName()).thenReturn("Admin");
    when(userService.getCurrentUser()).thenReturn(currentUser);
    when(userService.isAdminUser("Admin")).thenReturn(true);
    Field userServiceField = PipelinesAdaptor.class.getDeclaredField("userService");
    userServiceField.setAccessible(true);
    userServiceField.set(adaptor, userService);

    PipelineTestInvokeResult out =
        adaptor.testInvoke(
            URI.create("http://localhost/services/"),
            "lookupApp",
            "DatasetQ",
            new PipelineTestInvokeRequest());

    assertEquals(trace, out.getTrace());
  }

  @Test
  void testInvoke_updateResourceRequiresExplicitConfirm() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("updApp")).thenReturn(Optional.of(nativeDoc("updApp", "Ins", "UPDATE")));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    body.setRows(List.of(Map.of("TYPE", "workflow")));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.testInvoke(
                    URI.create("http://localhost/services/"), "updApp", "Ins", body));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("confirm"), ex.getMessage());
    verify(runtime, never())
        .execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class));
  }

  @Test
  void testInvoke_updateResourceRunsWithConfirm() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("updApp")).thenReturn(Optional.of(nativeDoc("updApp", "Ins", "UPDATE")));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("insert");
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(expected);
    when(runtime.getLastTrace("updApp")).thenReturn(null);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    PipelineTestInvokeRequest body = new PipelineTestInvokeRequest();
    body.setConfirm(Boolean.TRUE);
    body.setOperation("insert");
    body.setRows(List.of(Map.of("TYPE", "workflow")));
    PipelineTestInvokeResult out =
        adaptor.testInvoke(URI.create("http://localhost/services/"), "updApp", "Ins", body);

    assertEquals("insert", out.getResult().getOperation());
    assertNull(out.getTrace());
    assertEquals("/services/pipelines/updApp/lastTrace", out.getTraceUri());
    verify(runtime)
        .execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class));
  }

  @Test
  void testInvoke_rejectsUnsafeNamesAndMapsNotFound() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load(anyString())).thenReturn(Optional.empty());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);

    WebApplicationException badApp =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.testInvoke(
                    URI.create("http://localhost/"),
                    "../evil",
                    "res",
                    new PipelineTestInvokeRequest()));
    assertEquals(400, badApp.getResponse().getStatus());

    WebApplicationException missing =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.testInvoke(
                    URI.create("http://localhost/"),
                    "missing",
                    "res",
                    new PipelineTestInvokeRequest()));
    assertEquals(404, missing.getResponse().getStatus());
  }

  @Test
  void testInvoke_nullBodyBecomesEmptyReadOnlyRequest() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("lookupApp")).thenReturn(Optional.of(nativeDoc("lookupApp", "DatasetQ", "QUERY")));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("query");
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(expected);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    PipelineTestInvokeResult out =
        adaptor.testInvoke(URI.create("http://localhost/services/"), "lookupApp", "DatasetQ", null);

    assertEquals("query", out.getResult().getOperation());
  }

  @Test
  void testInvoke_webhookResourceRequiresExplicitConfirm() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = nativeDoc("hookApp", "hooked", "QUERY");
    PipelineWebhookHooksIr hooks = new PipelineWebhookHooksIr();
    hooks.setPreUrl("http://127.0.0.1/pipeline-webhook-fixture");
    doc.findResource("hooked").setWebhookHooks(hooks);
    when(ir.load("hookApp")).thenReturn(Optional.of(doc));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("http-query");
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(expected);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.testInvoke(
                    URI.create("http://localhost/services/"),
                    "hookApp",
                    "hooked",
                    new PipelineTestInvokeRequest()));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("webhook"), ex.getMessage());
    verify(runtime, never())
        .execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class));

    PipelineTestInvokeRequest confirmed = new PipelineTestInvokeRequest();
    confirmed.setConfirm(Boolean.TRUE);
    PipelineTestInvokeResult out =
        adaptor.testInvoke(
            URI.create("http://localhost/services/"), "hookApp", "hooked", confirmed);
    assertEquals("http-query", out.getResult().getOperation());
  }

  @Test
  void testInvoke_notifierAppRequiresExplicitConfirm() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = nativeDoc("notifyApp", "items", "QUERY");
    PipelineNotifierIr notifier = new PipelineNotifierIr();
    notifier.setServer("smtp.example.test");
    notifier.setFrom("pipe@example.test");
    PipelineRecipientIr recipient = new PipelineRecipientIr();
    recipient.setName("ops@example.test");
    notifier.setRecipients(List.of(recipient));
    doc.getApp().setNotifier(notifier);
    when(ir.load("notifyApp")).thenReturn(Optional.of(doc));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("query");
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(expected);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.testInvoke(
                    URI.create("http://localhost/services/"),
                    "notifyApp",
                    "items",
                    new PipelineTestInvokeRequest()));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("notifier"), ex.getMessage());
    verify(runtime, never())
        .execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class));

    PipelineTestInvokeRequest confirmed = new PipelineTestInvokeRequest();
    confirmed.setConfirm(Boolean.TRUE);
    PipelineTestInvokeResult out =
        adaptor.testInvoke(
            URI.create("http://localhost/services/"), "notifyApp", "items", confirmed);
    assertEquals("query", out.getResult().getOperation());
  }

  private static PipelineIrDocument nativeDoc(String app, String resource, String kind) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resource);
    res.setKind(kind);
    res.setStages(new PipelineStagesIr());
    doc.getResources().add(res);
    return doc;
  }

  @Test
  void putWebhookHooks_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineWebhookHooks body = new PipelineWebhookHooks();
      body.setPreUrl(PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putWebhookHooks(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putWebhookHooks_rejectsCloudUrl() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineWebhookHooks body = new PipelineWebhookHooks();
      body.setPreUrl("https://hooks.example/catch");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putWebhookHooks(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().toLowerCase().contains("loopback"), ex.getMessage());
    }
  }

  @Test
  void putWebhookHooks_rejectsNonPostMethod() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineWebhookHooks body = new PipelineWebhookHooks();
      body.setPreUrl(PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL);
      body.setHttpMethod("GET");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putWebhookHooks(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("POST only"), ex.getMessage());
    }
  }

  @Test
  void putWebhookHooks_rejectsMissingBodyAndUnsafeNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putWebhookHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      (PipelineWebhookHooks) null));
      assertEquals(400, missing.getResponse().getStatus());
      assertTrue(missing.getMessage().contains("body is required"), missing.getMessage());
      WebApplicationException badApp =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putWebhookHooks(
                      URI.create("http://localhost/"),
                      "../etc",
                      "items",
                      new PipelineWebhookHooks()));
      assertEquals(400, badApp.getResponse().getStatus());
      WebApplicationException badResource =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putWebhookHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "foo/bar",
                      new PipelineWebhookHooks()));
      assertEquals(400, badResource.getResponse().getStatus());
    }
  }

  @Test
  void putWebhookHooks_normalizesMethodAndBlankUrls() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineWebhookHooks body = new PipelineWebhookHooks();
      body.setHttpMethod(" post ");
      body.setPreUrl("   ");
      body.setPostUrl("  " + PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL + "  ");
      PipelineWebhookHooks saved =
          adaptor.putWebhookHooks(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertNull(saved.getPreUrl());
      assertEquals(PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL, saved.getPostUrl());
      assertEquals("POST", saved.getHttpMethod());
    }
  }

  @Test
  void putWebhookHooks_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineWebhookHooks body = new PipelineWebhookHooks();
      body.setPreUrl(PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL);
      body.setPostUrl(PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL);
      PipelineWebhookHooks saved =
          adaptor.putWebhookHooks(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL, saved.getPreUrl());
      assertEquals("POST", saved.getHttpMethod());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      assertEquals(
          PSPipelineHttpUrl.BUNDLED_WEBHOOK_FIXTURE_URL,
          persisted.findResource("items").getWebhookHooks().getPreUrl());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putHooks_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      new PipelineHooks()));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putHooks_rejectsInvalidBodyAndHooks() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      (PipelineHooks) null));
      assertEquals(400, missing.getResponse().getStatus());
      assertTrue(missing.getMessage().contains("body is required"), missing.getMessage());

      PipelineHooks badRefBody = new PipelineHooks();
      PipelineHook badRef = new PipelineHook();
      badRef.setExtensionRef("  ");
      badRefBody.setPre(List.of(badRef));
      WebApplicationException blankRef =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      badRefBody));
      assertEquals(400, blankRef.getResponse().getStatus());
      assertTrue(blankRef.getMessage().contains("extensionRef"), blankRef.getMessage());

      PipelineHooks badConditionBody = new PipelineHooks();
      PipelineHook badCond = new PipelineHook();
      badCond.setExtensionRef("builtin/pipeline/sys_markResult");
      badCond.setCondition("meta.adapterType ~= HTTP");
      badConditionBody.setPost(List.of(badCond));
      WebApplicationException badCondition =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      badConditionBody));
      assertEquals(400, badCondition.getResponse().getStatus());
      assertTrue(badCondition.getMessage().contains("condition"), badCondition.getMessage());

      PipelineHooks badParamsBody = new PipelineHooks();
      PipelineHook badParams = new PipelineHook();
      badParams.setExtensionRef("builtin/pipeline/sys_setRequestParam");
      PipelineHookParam dup1 = new PipelineHookParam("a", "1");
      PipelineHookParam dup2 = new PipelineHookParam("a", "2");
      badParams.setParameters(List.of(dup1, dup2));
      badParamsBody.setPre(List.of(badParams));
      WebApplicationException dup =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHooks(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      badParamsBody));
      assertEquals(400, dup.getResponse().getStatus());
      assertTrue(dup.getMessage().contains("duplicate"), dup.getMessage());

      WebApplicationException badApp =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putHooks(
                      URI.create("http://localhost/"),
                      "../etc",
                      "items",
                      new PipelineHooks()));
      assertEquals(400, badApp.getResponse().getStatus());
    }
  }

  @Test
  void putHooks_normalizesAndSavesNativeIr() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHooks body = new PipelineHooks();
      PipelineHook pre = new PipelineHook();
      pre.setName("  set flag ");
      pre.setExtensionRef("  builtin/pipeline/sys_setRequestParam  ");
      pre.setCondition("  TYPE == locale  ");
      pre.setOnError(" continue ");
      PipelineHookParam literal = new PipelineHookParam("flag", "yes");
      literal.setSource("  ");
      PipelineHookParam fromRequest = new PipelineHookParam("copy", "  flag ");
      fromRequest.setSource("request_param");
      fromRequest.setValueType(" string ");
      pre.setParameters(List.of(literal, fromRequest));
      body.setPre(List.of(pre));
      PipelineHook post = new PipelineHook();
      post.setExtensionRef("builtin/pipeline/sys_markResult");
      body.setPost(List.of(post));

      PipelineHooks saved =
          adaptor.putHooks(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);

      assertEquals(1, saved.getPre().size());
      PipelineHook savedPre = saved.getPre().get(0);
      assertEquals("set flag", savedPre.getName());
      assertEquals("builtin/pipeline/sys_setRequestParam", savedPre.getExtensionRef());
      assertEquals("TYPE == locale", savedPre.getCondition());
      assertEquals("CONTINUE", savedPre.getOnError());
      assertEquals(2, savedPre.getParameters().size());
      assertEquals("LITERAL", savedPre.getParameters().get(0).getSource());
      assertEquals("STRING", savedPre.getParameters().get(0).getValueType());
      assertEquals("REQUEST_PARAM", savedPre.getParameters().get(1).getSource());
      assertEquals("flag", savedPre.getParameters().get(1).getValue());
      assertEquals("FAIL", saved.getPost().get(0).getOnError());
      assertTrue(saved.getPost().get(0).getParameters().isEmpty());

      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      PipelineHooksIr stored = persisted.findResource("items").getHooks();
      assertNotNull(stored);
      assertEquals(1, stored.getPre().size());
      PipelineHookIr storedHook = stored.getPre().get(0);
      assertEquals("builtin/pipeline/sys_setRequestParam", storedHook.getExtensionRef());
      assertEquals("set flag", storedHook.getName());
      assertEquals("TYPE == locale", storedHook.getCondition());
      assertEquals("CONTINUE", storedHook.getOnError());
      assertEquals(2, storedHook.getParameters().size());
      PipelineHookParamIr storedCopy = storedHook.getParameters().get(1);
      assertEquals("copy", storedCopy.getName());
      assertEquals("flag", storedCopy.getValue());
      assertEquals("REQUEST_PARAM", storedCopy.getSource());
      assertEquals("STRING", storedCopy.getValueType());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putHooks_acceptsValueSystemSourcesAndDate() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = nativeDoc("sys_cmpDocuments", "items", "QUERY");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHooks body = new PipelineHooks();
      PipelineHook post = new PipelineHook();
      post.setExtensionRef("builtin/pipeline/sys_markResult");
      post.setCondition("user.roles contains Admin");
      PipelineHookParam user = new PipelineHookParam("createdBy", "  name ");
      user.setSource(" user_context ");
      user.setValueType(" string ");
      PipelineHookParam header = new PipelineHookParam("role", " X-QA-Role ");
      header.setSource("header");
      PipelineHookParam cookie = new PipelineHookParam("qa", " perc_qa ");
      cookie.setSource("cookie");
      PipelineHookParam cms = new PipelineHookParam("state", " STATES.STATENAME ");
      cms.setSource("cms_item_status");
      PipelineHookParam date = new PipelineHookParam("stamp", "2026-01-15T10:30:00Z");
      date.setSource("literal");
      date.setValueType("date");
      post.setParameters(List.of(user, header, cookie, cms, date));
      body.setPost(List.of(post));

      PipelineHooks saved =
          adaptor.putHooks(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);

      PipelineHook savedPost = saved.getPost().get(0);
      assertEquals("USER_CONTEXT", savedPost.getParameters().get(0).getSource());
      assertEquals("name", savedPost.getParameters().get(0).getValue());
      assertEquals("HEADER", savedPost.getParameters().get(1).getSource());
      assertEquals("X-QA-Role", savedPost.getParameters().get(1).getValue());
      assertEquals("COOKIE", savedPost.getParameters().get(2).getSource());
      assertEquals("perc_qa", savedPost.getParameters().get(2).getValue());
      assertEquals("CMS_ITEM_STATUS", savedPost.getParameters().get(3).getSource());
      assertEquals("STATES.STATENAME", savedPost.getParameters().get(3).getValue());
      assertEquals("DATE", savedPost.getParameters().get(4).getValueType());
      assertEquals("user.roles contains Admin", savedPost.getCondition());
      verify(ir).save(doc);
    }
  }

  @Test
  void getHooks_readsPersistedNativeHooks() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = nativeDoc("sys_cmpDocuments", "items", "QUERY");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr pre = new PipelineHookIr();
    pre.setName("marker");
    pre.setExtensionRef("builtin/pipeline/sys_markResult");
    pre.setCondition("meta.adapterType == HTTP");
    pre.setOnError(PipelineHookIr.ON_ERROR_CONTINUE);
    PipelineHookParamIr param = new PipelineHookParamIr("tag", "post-ok");
    param.setSource(PipelineHookParamIr.SOURCE_LITERAL);
    param.setValueType(PipelineHookParamIr.TYPE_STRING);
    pre.setParameters(List.of(param));
    hooks.setPre(List.of(pre));
    doc.findResource("items").setHooks(hooks);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHooks out =
          adaptor.getHooks(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertEquals(1, out.getPre().size());
      assertEquals("marker", out.getPre().get(0).getName());
      assertEquals("builtin/pipeline/sys_markResult", out.getPre().get(0).getExtensionRef());
      assertEquals("CONTINUE", out.getPre().get(0).getOnError());
      assertEquals("tag", out.getPre().get(0).getParameters().get(0).getName());
      assertEquals("post-ok", out.getPre().get(0).getParameters().get(0).getValue());
      assertTrue(out.getPost().isEmpty());
    }
  }

  @Test
  void getHooks_fallsBackToClassicImportedExits() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());

    PSDataSet ds = mock(PSDataSet.class);
    when(ds.getName()).thenReturn("items");
    PSCollection dataSets = new PSCollection(PSDataSet.class);
    dataSets.add(ds);
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(dataSets);
    PipelineIrDocument imported = nativeDoc("sys_cmpDocuments", "items", "QUERY");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr pre = new PipelineHookIr();
    pre.setExtensionRef("Java/global/percussion/system/sys_emptyDoc");
    hooks.setPre(List.of(pre));
    imported.findResource("items").setHooks(hooks);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHooks out =
          adaptor.getHooks(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertEquals(1, out.getPre().size());
      assertEquals(
          "Java/global/percussion/system/sys_emptyDoc", out.getPre().get(0).getExtensionRef());
      assertEquals("FAIL", out.getPre().get(0).getOnError());
    }
  }

  @Test
  void getHooks_nativeResourceWithoutHooksFallsBackToClassicExits() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = nativeDoc("sys_cmpDocuments", "items", "QUERY");
    // Native resource saved by an older stage carries no hooks (null) yet.
    assertNull(nativeDoc.findResource("items").getHooks());
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PSDataSet ds = mock(PSDataSet.class);
    when(ds.getName()).thenReturn("items");
    PSCollection dataSets = new PSCollection(PSDataSet.class);
    dataSets.add(ds);
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(dataSets);
    PipelineIrDocument imported = nativeDoc("sys_cmpDocuments", "items", "QUERY");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr pre = new PipelineHookIr();
    pre.setExtensionRef("Java/global/percussion/system/sys_emptyDoc");
    hooks.setPre(List.of(pre));
    imported.findResource("items").setHooks(hooks);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHooks out =
          adaptor.getHooks(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertEquals(1, out.getPre().size());
      assertEquals(
          "Java/global/percussion/system/sys_emptyDoc", out.getPre().get(0).getExtensionRef());
    }
  }

  @Test
  void getHooks_nativeResourceWithoutHooksOrClassicExitsReturnsEmpty() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = nativeDoc("sys_cmpDocuments", "items", "QUERY");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(null);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineHooks out =
          adaptor.getHooks(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertTrue(out.getPre().isEmpty());
      assertTrue(out.getPost().isEmpty());
    }
  }

  @Test
  void getHooks_unknownApplicationOrResourceReturnsNull() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(null);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(
          adaptor.getHooks(URI.create("http://localhost/"), "missing", "items"));
      assertNull(
          adaptor.getHooks(URI.create("http://localhost/"), "sys_cmpDocuments", "nope"));
    }
  }

  @Test
  void testInvoke_lifecycleHooksRequireExplicitConfirm() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = nativeDoc("hookApp", "hooked", "QUERY");
    PipelineHooksIr hooks = new PipelineHooksIr();
    PipelineHookIr pre = new PipelineHookIr();
    pre.setExtensionRef("builtin/pipeline/sys_fail");
    hooks.setPre(List.of(pre));
    doc.findResource("hooked").setHooks(hooks);
    when(ir.load("hookApp")).thenReturn(Optional.of(doc));
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("http-query");
    when(runtime.execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class)))
        .thenReturn(expected);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime, () -> ir, null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.testInvoke(
                    URI.create("http://localhost/services/"),
                    "hookApp",
                    "hooked",
                    new PipelineTestInvokeRequest()));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("lifecycle hooks"), ex.getMessage());
    verify(runtime, never())
        .execute(
            any(PipelineIrDocument.class),
            any(PipelineResourceIr.class),
            any(PipelineExecuteRequest.class));

    PipelineTestInvokeRequest confirmed = new PipelineTestInvokeRequest();
    confirmed.setConfirm(Boolean.TRUE);
    PipelineTestInvokeResult out =
        adaptor.testInvoke(
            URI.create("http://localhost/services/"), "hookApp", "hooked", confirmed);
    assertEquals("http-query", out.getResult().getOperation());
  }

  @TempDir private Path publishTempDir;

  private static PipelineIrDocument nativeDocWithResource(String appName, String resourceName) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName(resourceName);
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(resource);
    return doc;
  }

  private PipelinesAdaptor publishAdaptor(
      PSApplicationSummary sum, IPSPipelineIrService ir, BooleanSupplier admin) {
    return new PipelinesAdaptor(
        tok -> new PSApplicationSummary[] {sum},
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        (name, tok) -> mock(PSApplication.class),
        admin,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, true),
        null);
  }

  @Test
  void publishOpenApi_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor = publishAdaptor(sum, ir, () -> false);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.publishOpenApi(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "yaml"));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void publishOpenApi_rejectsBlankNamesAndBadFormat() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor = publishAdaptor(sum, ir, () -> true);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException blankEx =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.publishOpenApi(URI.create("http://localhost/"), "  ", "yaml"));
      assertEquals(400, blankEx.getResponse().getStatus());
      WebApplicationException formatEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.publishOpenApi(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "xml"));
      assertEquals(400, formatEx.getResponse().getStatus());
    }
  }

  @Test
  void publishOpenApi_hiddenAppIs400() {
    PSApplicationSummary sum = summary(7, "sys_secret", "docs", true, "r", false, true);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor = publishAdaptor(sum, ir, () -> true);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.publishOpenApi(URI.create("http://localhost/"), "sys_secret", "yaml"));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void publishOpenApi_unknownAppReturnsNull() {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.publishOpenApi(URI.create("http://localhost/"), "sys_missing", "yaml"));
    }
  }

  @Test
  void publishOpenApi_noFileStoreIs500() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(Optional.of(nativeDocWithResource("sys_cmpDocuments", "items")));
    when(ir.getStoreBaseDir()).thenReturn(null);
    PipelinesAdaptor adaptor = publishAdaptor(sum, ir, () -> true);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.publishOpenApi(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "yaml"));
      assertEquals(500, ex.getResponse().getStatus());
    }
  }

  @Test
  void publishOpenApi_writesYamlSnapshot() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(Optional.of(nativeDocWithResource("sys_cmpDocuments", "items")));
    when(ir.getStoreBaseDir()).thenReturn(publishTempDir);
    PipelinesAdaptor adaptor = publishAdaptor(sum, ir, () -> true);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineOpenApiPublishResult out =
          adaptor.publishOpenApi(URI.create("http://localhost/"), "sys_cmpDocuments", "yaml");
      assertNotNull(out);
      assertEquals("sys_cmpDocuments", out.getAppName());
      assertEquals("openapi.yaml", out.getFileName());
      assertEquals("yaml", out.getFormat());
      assertEquals(1, out.getResourceCount());
      assertTrue(out.getSizeBytes() > 0);
      Path snapshot = publishTempDir.resolve("sys_cmpDocuments").resolve("openapi.yaml");
      assertTrue(Files.isRegularFile(snapshot));
      String text = Files.readString(snapshot);
      assertTrue(text.contains("openapi:"));
      assertTrue(text.contains("/pipelines/sys_cmpDocuments/resources/items/execute"));
      assertEquals(
          (long) text.getBytes(java.nio.charset.StandardCharsets.UTF_8).length,
          out.getSizeBytes());
    }
  }

  @Test
  void publishOpenApi_writesJsonSnapshotAndRepublishOverwrites() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(Optional.of(nativeDocWithResource("sys_cmpDocuments", "items")));
    when(ir.getStoreBaseDir()).thenReturn(publishTempDir);
    PipelinesAdaptor adaptor = publishAdaptor(sum, ir, () -> true);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineOpenApiPublishResult first =
          adaptor.publishOpenApi(URI.create("http://localhost/"), "sys_cmpDocuments", "json");
      assertEquals("openapi.json", first.getFileName());
      assertEquals("json", first.getFormat());
      Path snapshot = publishTempDir.resolve("sys_cmpDocuments").resolve("openapi.json");
      assertTrue(Files.isRegularFile(snapshot));
      String text = Files.readString(snapshot).replace("\r\n", "\n");
      assertTrue(text.trim().startsWith("{"));
      assertTrue(text.contains("/pipelines/sys_cmpDocuments/resources/items/execute"));
      PipelineOpenApiPublishResult second =
          adaptor.publishOpenApi(URI.create("http://localhost/"), "sys_cmpDocuments", "json");
      assertEquals(first.getFileName(), second.getFileName());
      assertTrue(Files.isRegularFile(snapshot));
    }
  }

  @Test
  void putMapper_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper body = new PipelineMapper();
      PipelineMapperEntry row = new PipelineMapperEntry();
      row.setDocumentField("itemSku");
      row.setBackend("sku");
      body.setMappings(List.of(row));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putMapper_rejectsBlankNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper body = new PipelineMapper();
      PipelineMapperEntry row = new PipelineMapperEntry();
      row.setDocumentField("itemSku");
      row.setBackend("sku");
      body.setMappings(List.of(row));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.putMapper(URI.create("http://localhost/"), "  ", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      WebApplicationException resEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "  ", body));
      assertEquals(400, resEx.getResponse().getStatus());
    }
  }

  @Test
  void putMapper_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper body = new PipelineMapper();
      PipelineMapperEntry first = new PipelineMapperEntry();
      first.setDocumentField("  itemSku  ");
      first.setBackend(" sku ");
      first.setBackendKind("column");
      PipelineMapperEntry second = new PipelineMapperEntry();
      second.setDocumentField("itemName");
      second.setBackend("name");
      body.setMappings(List.of(first, second));
      body.setAllowEmptyDocReturn(Boolean.TRUE);
      PipelineMapper saved =
          adaptor.putMapper(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(2, saved.getMappings().size());
      assertEquals("itemSku", saved.getMappings().get(0).getDocumentField());
      assertEquals("sku", saved.getMappings().get(0).getBackend());
      assertEquals("COLUMN", saved.getMappings().get(0).getBackendKind());
      assertEquals("OTHER", saved.getMappings().get(1).getBackendKind());
      assertEquals(Boolean.TRUE, saved.getAllowEmptyDocReturn());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      MapperStageIr stage = persisted.findResource("items").getStages().getMapper();
      assertTrue(stage.isPresent());
      assertTrue(stage.isAllowEmptyDocReturn());
      assertEquals(2, stage.getMappings().size());
      assertEquals("itemSku", stage.getMappings().get(0).getDocumentField());
      assertEquals("COLUMN", stage.getMappings().get(0).getBackendKind());
      assertEquals("name", stage.getMappings().get(1).getBackend());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putMapper_emptyListClearsStage() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("items");
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    MapperStageIr existing = new MapperStageIr();
    existing.setPresent(true);
    MappingEntryIr stale = new MappingEntryIr();
    stale.setDocumentField("old");
    stale.setBackend("old_col");
    existing.setMappings(List.of(stale));
    stages.setMapper(existing);
    resource.setStages(stages);
    nativeDoc.getResources().add(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper body = new PipelineMapper();
      body.setMappings(List.of());
      PipelineMapper saved =
          adaptor.putMapper(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertTrue(saved.getMappings().isEmpty());
      assertEquals(Boolean.FALSE, saved.getAllowEmptyDocReturn());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      MapperStageIr cleared =
          cap.getValue().findResource("items").getStages().getMapper();
      assertTrue(cleared.isPresent());
      assertTrue(cleared.getMappings().isEmpty());
    }
  }

  @Test
  void putMapper_persistsConditionTransformArgs() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper body = new PipelineMapper();
      PipelineMapperEntry row = new PipelineMapperEntry();
      row.setDocumentField("premiumSku");
      row.setBackend("sku");
      row.setBackendKind("COLUMN");
      row.setCondition(" qty > 5 ");
      row.setTransform("PREFIX");
      row.setTransformArgs(List.of("PRE-"));
      body.setMappings(List.of(row));
      PipelineMapper saved =
          adaptor.putMapper(URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      PipelineMapperEntry echoed = saved.getMappings().get(0);
      assertEquals("qty > 5", echoed.getCondition());
      assertEquals("prefix", echoed.getTransform());
      assertEquals(List.of("PRE-"), echoed.getTransformArgs());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      MappingEntryIr persisted =
          cap.getValue().findResource("items").getStages().getMapper().getMappings().get(0);
      assertEquals("qty > 5", persisted.getCondition());
      assertEquals("prefix", persisted.getTransform());
      assertEquals(List.of("PRE-"), persisted.getTransformArgs());
    }
  }

  @Test
  void putMapper_rejectsInvalidConditionTransform() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper badTransform = new PipelineMapper();
      PipelineMapperEntry badRow = new PipelineMapperEntry();
      badRow.setDocumentField("itemSku");
      badRow.setBackend("sku");
      badRow.setTransform("runAnything");
      badTransform.setMappings(List.of(badRow));
      WebApplicationException transformEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", badTransform));
      assertEquals(400, transformEx.getResponse().getStatus());
      assertTrue(transformEx.getMessage().contains("Mapping row 1"), transformEx.getMessage());

      PipelineMapper badCondition = new PipelineMapper();
      PipelineMapperEntry condRow = new PipelineMapperEntry();
      condRow.setDocumentField("itemSku");
      condRow.setBackend("sku");
      condRow.setCondition("qty >> 5");
      badCondition.setMappings(List.of(condRow));
      WebApplicationException conditionEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", badCondition));
      assertEquals(400, conditionEx.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  // ---- #8484: schema catalog (PDT-05) + mapping validation (MAP-08) ----

  private static PipelineMapperEntry mapperRow(String doc, String backend, String kind) {
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField(doc);
    row.setBackend(backend);
    row.setBackendKind(kind);
    return row;
  }

  private static PipelineMapper mapperBody(PipelineMapperEntry... rows) {
    PipelineMapper body = new PipelineMapper();
    body.setMappings(List.of(rows));
    return body;
  }

  private static PipelineResourceIr itemsResource(PipelineStagesIr stages) {
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("items");
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    resource.setStages(stages);
    return resource;
  }

  @Test
  void listSchemaCatalog_collectsAppAndServerSchemas(@TempDir Path rxTmp) throws Exception {
    Path appDir = rxTmp.resolve("sys_cmpDocuments");
    Files.createDirectories(appDir.resolve("schemas"));
    Files.writeString(appDir.resolve("schemas/orders.json"), "{}");
    Files.writeString(appDir.resolve("content.dtd"), "<!ELEMENT root ANY>");
    Files.writeString(appDir.resolve("notes.txt"), "not a schema");
    // Escaping-symlink fixture: target outside the app root must stay out of the catalog
    // (PUT pageTank rejects the same URL fail-closed; catalog-to-save contract parity).
    Path outsideDir = rxTmp.resolve("outside");
    Files.createDirectories(outsideDir);
    Path outsideSchema = outsideDir.resolve("evil.dtd");
    Files.writeString(outsideSchema, "<!ELEMENT evil ANY>");
    boolean symlinkCreated = true;
    try {
      Files.createSymbolicLink(appDir.resolve("schemas/link.dtd"), outsideSchema);
    } catch (Exception e) {
      symlinkCreated = false;
    }
    Path dtdDir = rxTmp.resolve("DTD");
    Files.createDirectories(dtdDir);
    Files.writeString(dtdDir.resolve("sys_Lookup.dtd"), "<!ELEMENT lookup ANY>");

    PSApplicationSummary sum =
        summary(7, "sys_cmpDocuments", "docs", true, "sys_cmpDocuments", false, false);
    PipelinesAdaptor adaptor = selectorAdaptor(sum, mock(IPSPipelineIrService.class));
    PathUtils.setThreadOnlyRxDir(rxTmp.toFile());
    try {
      try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
        stubCurrentRequest(security);
        List<PipelineSchemaCatalogEntry> entries =
            adaptor.listSchemaCatalog(URI.create("http://localhost/"), "sys_cmpDocuments");
        Map<String, PipelineSchemaCatalogEntry> byPath = new HashMap<>();
        for (PipelineSchemaCatalogEntry entry : entries) {
          byPath.put(entry.getPath(), entry);
        }
        PipelineSchemaCatalogEntry orders = byPath.get("schemas/orders.json");
        assertNotNull(orders, "app JSON schema cataloged: " + byPath.keySet());
        assertEquals(PipelineSchemaCatalogEntry.ORIGIN_APP, orders.getOrigin());
        assertEquals(PipelineSchemaCatalogEntry.KIND_JSON, orders.getKind());
        assertEquals("file:///schemas/orders.json", orders.getSchemaSource());
        PipelineSchemaCatalogEntry dtd = byPath.get("content.dtd");
        assertNotNull(dtd, "app DTD cataloged: " + byPath.keySet());
        assertEquals(PipelineSchemaCatalogEntry.KIND_DTD, dtd.getKind());
        PipelineSchemaCatalogEntry server = byPath.get("DTD/sys_Lookup.dtd");
        assertNotNull(server, "server DTD cataloged: " + byPath.keySet());
        assertEquals(PipelineSchemaCatalogEntry.ORIGIN_SERVER, server.getOrigin());
        assertEquals("file:///DTD/sys_Lookup.dtd", server.getSchemaSource());
        assertFalse(byPath.containsKey("notes.txt"), "non-schema files stay out of the catalog");
        if (symlinkCreated) {
          assertFalse(
              byPath.containsKey("schemas/link.dtd"),
              "symlink escaping the app root stays out of the catalog: " + byPath.keySet());
        }

        WebApplicationException missing =
            assertThrows(
                WebApplicationException.class,
                () ->
                    adaptor.listSchemaCatalog(
                        URI.create("http://localhost/"), "no_such_app"));
        assertEquals(404, missing.getResponse().getStatus());
      }
    } finally {
      PathUtils.unsetThreadOnlyRxDir(rxTmp.toFile());
    }
  }

  @Test
  void listFunctionCatalog_exposesSqlTransformsAndExtensionUdfs() throws Exception {
    PSApplicationSummary sum =
        summary(7, "sys_cmpDocuments", "docs", true, "sys_cmpDocuments", false, false);
    PipelinesAdaptor adaptor = selectorAdaptor(sum, mock(IPSPipelineIrService.class));

    com.percussion.extension.IPSExtensionManager manager =
        mock(com.percussion.extension.IPSExtensionManager.class);
    com.percussion.extension.PSExtensionRef ref =
        mock(com.percussion.extension.PSExtensionRef.class);
    when(ref.getExtensionName()).thenReturn("dateAdjust");
    when(ref.getFQN()).thenReturn("Java/global/percussion/udf/dateAdjust");
    com.percussion.extension.IPSExtensionDef def =
        mock(com.percussion.extension.IPSExtensionDef.class);
    when(def.getInitParameter("com.percussion.user.description")).thenReturn("Adjust a date");
    java.util.Iterator<String> params = java.util.List.of("date", "years").iterator();
    when(def.getRuntimeParameterNames()).thenReturn(params);
    when(manager.getExtensionNames(
            eq(null), eq(null), eq(com.percussion.extension.IPSUdfProcessor.class.getName()), eq(null)))
        .thenReturn(java.util.List.<com.percussion.extension.PSExtensionRef>of(ref).iterator());
    when(manager.getExtensionDef(ref)).thenReturn(def);
    adaptor.setExtensionManagerSupplierForTest(() -> manager);

    try {
      List<com.percussion.rest.pipelines.PipelineFunctionDescriptor> catalog =
          adaptor.listFunctionCatalog(URI.create("http://localhost/"));
      Map<String, com.percussion.rest.pipelines.PipelineFunctionDescriptor> byName =
          new HashMap<>();
      for (com.percussion.rest.pipelines.PipelineFunctionDescriptor d : catalog) {
        byName.put(d.getKind() + ":" + d.getName(), d);
      }
      com.percussion.rest.pipelines.PipelineFunctionDescriptor lower =
          byName.get("SQL_FUNCTION:LOWER");
      assertNotNull(lower, "SQL function catalog includes LOWER: " + byName.keySet());
      assertEquals(0, lower.getMinArgs());
      assertEquals(0, lower.getMaxArgs());
      assertTrue(lower.getAdapters().contains("SQL"));

      com.percussion.rest.pipelines.PipelineFunctionDescriptor coalesce =
          byName.get("SQL_FUNCTION:COALESCE");
      assertNotNull(coalesce, "SQL function catalog includes COALESCE: " + byName.keySet());
      assertEquals(1, coalesce.getMinArgs());
      assertEquals(8, coalesce.getMaxArgs());

      com.percussion.rest.pipelines.PipelineFunctionDescriptor multiply =
          byName.get("TRANSFORM:multiply");
      assertNotNull(multiply, "transform catalog includes multiply: " + byName.keySet());
      assertEquals(2, multiply.getMinArgs());
      assertTrue(multiply.getAdapters().contains("HTTP"));

      com.percussion.rest.pipelines.PipelineFunctionDescriptor udf =
          byName.get("UDF:udf:dateadjust");
      assertNotNull(udf, "extension UDF catalog includes dateAdjust: " + byName.keySet());
      assertEquals("Java/global/percussion/udf/dateAdjust", udf.getExtensionName());
      assertEquals("Adjust a date", udf.getDescription());
      assertEquals(1, udf.getMaxArgs(), "value occupies param 0; one declared param remains");
    } finally {
      com.percussion.services.pipeline.PSPipelineUdfRegistry.clear();
    }
  }

  @Test
  void mapperValidation_acceptsRegisteredUdfTransform() throws Exception {
    com.percussion.services.pipeline.PSPipelineUdfRegistry.register(
        new com.percussion.services.pipeline.PSPipelineUdfRegistry.UdfDescriptor(
            "decorate", null, "prefix", 1, 1, false),
        (value, args, context, request) -> args.get(0) + ":" + value);
    try {
      PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
      IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
      when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
      PipelineIrDocument imported = new PipelineIrDocument();
      imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
      imported.getApp().setName("sys_cmpDocuments");
      PSApplication app = mock(PSApplication.class);
      when(ir.importClassicApplication(app)).thenReturn(imported);
      PipelinesAdaptor adaptor =
          new PipelinesAdaptor(
              tok -> new PSApplicationSummary[] {sum},
              () -> mock(IPSPipelineRuntimeService.class),
              () -> ir,
              (name, tok) -> app,
              () -> true,
              noopLifecycle(),
              (name, tok) -> detailNamed(name, true),
              null);
      try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
        stubCurrentRequest(security);
        PipelineMapperEntry row = mapperRow("itemSku", "sku", "COLUMN");
        row.setTransform("decorate");
        row.setTransformArgs(List.of("param:tag"));
        PipelineMapper saved =
            adaptor.putMapper(
                URI.create("http://localhost/"), "sys_cmpDocuments", "items", mapperBody(row));
        assertEquals("decorate", saved.getMappings().get(0).getTransform());
        assertEquals(List.of("param:tag"), saved.getMappings().get(0).getTransformArgs());
        verify(ir).save(any());
      }
    } finally {
      com.percussion.services.pipeline.PSPipelineUdfRegistry.unregister("decorate");
    }
  }

  @Test
  void putPageTank_fileUrlMustBeInSchemaCatalog(@TempDir Path rxTmp) throws Exception {
    Path appDir = rxTmp.resolve("sys_cmpDocuments");
    Files.createDirectories(appDir.resolve("schemas"));
    Files.writeString(appDir.resolve("schemas/orders.json"), "{}");
    Files.writeString(appDir.resolve("schemas/notes.txt"), "not a schema");
    Path dtdDir = rxTmp.resolve("DTD");
    Files.createDirectories(dtdDir);
    Files.writeString(dtdDir.resolve("sys_Lookup.dtd"), "<!ELEMENT lookup ANY>");
    Path configDir = rxTmp.resolve("rxconfig");
    Files.createDirectories(configDir);
    Files.writeString(configDir.resolve("server.properties"), "secret=true");
    // Symlink escape fixture: an app-tree link whose target lives outside the app root.
    Path outsideDir = rxTmp.resolve("outside");
    Files.createDirectories(outsideDir);
    Path outsideSchema = outsideDir.resolve("evil.dtd");
    Files.writeString(outsideSchema, "<!ELEMENT evil ANY>");
    boolean symlinkCreated = true;
    try {
      Files.createSymbolicLink(appDir.resolve("schemas/link.dtd"), outsideSchema);
    } catch (Exception e) {
      symlinkCreated = false;
    }

    PSApplicationSummary sum =
        summary(7, "sys_cmpDocuments", "docs", true, "sys_cmpDocuments", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    PathUtils.setThreadOnlyRxDir(rxTmp.toFile());
    try {
      try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
        stubCurrentRequest(security);
        PipelinePageDataTank appSchema = new PipelinePageDataTank();
        appSchema.setSchemaSource("file:///schemas/orders.json");
        assertEquals(
            "file:///schemas/orders.json",
            adaptor
                .putPageTank(URI.create("http://localhost/"), "sys_cmpDocuments", "items", appSchema)
                .getSchemaSource());

        PipelinePageDataTank serverSchema = new PipelinePageDataTank();
        serverSchema.setSchemaSource("file:///DTD/sys_Lookup.dtd");
        assertEquals(
            "file:///DTD/sys_Lookup.dtd",
            adaptor
                .putPageTank(
                    URI.create("http://localhost/"), "sys_cmpDocuments", "items", serverSchema)
                .getSchemaSource());

        PipelinePageDataTank httpSchema = new PipelinePageDataTank();
        httpSchema.setSchemaSource("http://localhost/schema/content.dtd");
        assertEquals(
            "http://localhost/schema/content.dtd",
            adaptor
                .putPageTank(URI.create("http://localhost/"), "sys_cmpDocuments", "items", httpSchema)
                .getSchemaSource());

        PipelinePageDataTank missing = new PipelinePageDataTank();
        missing.setSchemaSource("file:///schemas/missing.json");
        WebApplicationException ex =
            assertThrows(
                WebApplicationException.class,
                () ->
                    adaptor.putPageTank(
                        URI.create("http://localhost/"), "sys_cmpDocuments", "items", missing));
        assertEquals(400, ex.getResponse().getStatus());
        assertTrue(ex.getMessage().contains("schema catalog"), ex.getMessage());

        // Non-schema files and non-DTD server files are outside the catalog contract.
        for (String rejected : new String[] {"file:///schemas/notes.txt", "file:///rxconfig/server.properties"}) {
          PipelinePageDataTank badSource = new PipelinePageDataTank();
          badSource.setSchemaSource(rejected);
          WebApplicationException badEx =
              assertThrows(
                  WebApplicationException.class,
                  () ->
                      adaptor.putPageTank(
                          URI.create("http://localhost/"), "sys_cmpDocuments", "items", badSource));
          assertEquals(400, badEx.getResponse().getStatus(), rejected);
          assertTrue(badEx.getMessage().contains("schema catalog"), badEx.getMessage());
        }

        // Percent-encoded NUL must fail closed with 400, never an uncaught 500.
        PipelinePageDataTank nulSource = new PipelinePageDataTank();
        nulSource.setSchemaSource("file:///schemas/a%00b.dtd");
        WebApplicationException nulEx =
            assertThrows(
                WebApplicationException.class,
                () ->
                    adaptor.putPageTank(
                        URI.create("http://localhost/"), "sys_cmpDocuments", "items", nulSource));
        assertEquals(400, nulEx.getResponse().getStatus());

        // Symlink inside the app tree pointing outside the app root is not cataloged.
        if (symlinkCreated) {
          PipelinePageDataTank linkSource = new PipelinePageDataTank();
          linkSource.setSchemaSource("file:///schemas/link.dtd");
          WebApplicationException linkEx =
              assertThrows(
                  WebApplicationException.class,
                  () ->
                      adaptor.putPageTank(
                          URI.create("http://localhost/"),
                          "sys_cmpDocuments",
                          "items",
                          linkSource));
          assertEquals(400, linkEx.getResponse().getStatus());
        }
      }
    } finally {
      PathUtils.unsetThreadOnlyRxDir(rxTmp.toFile());
    }
  }

  @Test
  void putMapper_rejectsDuplicateDocumentField() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      mapperBody(
                          mapperRow("itemSku", "sku", "COLUMN"),
                          mapperRow("itemSku", "name", "COLUMN"))));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("Mapping row 2"), ex.getMessage());
      assertTrue(ex.getMessage().contains("duplicates row 1"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putMapper_validatesDocumentFieldsAgainstEnabledJsonSchema() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineStagesIr stages = new PipelineStagesIr();
    PageTankStageIr pageTank = new PageTankStageIr();
    pageTank.setPresent(true);
    pageTank.setJsonSchemaEnabled(true);
    pageTank.setJsonSchema(
        "{\"type\":\"object\",\"properties\":{\"name\":{},\"sku\":{},"
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8484) — JSON
            // Schema payload text, not an OS filesystem join.
            + "\"address\":{\"type\":\"object\",\"properties\":{\"city\":{}}}}}");
    stages.setPageTank(pageTank);
    nativeDoc.getResources().add(itemsResource(stages));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      mapperBody(mapperRow("bogus", "name", "OTHER"))));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(
          ex.getMessage().contains("not in the page tank JSON Schema"), ex.getMessage());
      verify(ir, never()).save(any());

      // Separator-only document fields name no schema property: fail closed, never silently pass.
      for (String separatorOnly : new String[] {"/", "$.", "@"}) {
        WebApplicationException sepEx =
            assertThrows(
                WebApplicationException.class,
                () ->
                    adaptor.putMapper(
                        URI.create("http://localhost/"),
                        "sys_cmpDocuments",
                        "items",
                        mapperBody(mapperRow(separatorOnly, "name", "OTHER"))));
        assertEquals(400, sepEx.getResponse().getStatus(), separatorOnly);
        assertTrue(
            sepEx.getMessage().contains("not in the page tank JSON Schema"), sepEx.getMessage());
      }

      // Nested path and flat leaf spellings both resolve against the schema.
      PipelineMapper saved =
          adaptor.putMapper(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "items",
              mapperBody(
                  mapperRow("address/city", "CITY", "OTHER"),
                  mapperRow("name", "name", "OTHER"),
                  mapperRow("city", "CITY2", "OTHER")));
      assertEquals(3, saved.getMappings().size());
    }
  }

  /** Enabled page tank backed only by a {@code jsonSchemaRef} file under the IR store (#8529). */
  private static PipelineIrDocument refBackedDoc(String ref) {
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineStagesIr stages = new PipelineStagesIr();
    PageTankStageIr pageTank = new PageTankStageIr();
    pageTank.setPresent(true);
    pageTank.setJsonSchemaEnabled(true);
    pageTank.setJsonSchema(null);
    pageTank.setJsonSchemaRef(ref);
    stages.setPageTank(pageTank);
    nativeDoc.getResources().add(itemsResource(stages));
    return nativeDoc;
  }

  @Test
  void putMapper_validatesDocumentFieldsAgainstJsonSchemaRef(@TempDir Path store) throws Exception {
    Path schemas = Files.createDirectories(store.resolve("schemas"));
    Files.writeString(
        schemas.resolve("item.json"),
        "{\"type\":\"object\",\"properties\":{\"name\":{},\"sku\":{},"
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8529,
            // precedent #8484) — JSON Schema payload text, not an OS filesystem join; the file
            // is written via Path.resolve and named by the logical jsonSchemaRef further below.
            + "\"address\":{\"type\":\"object\",\"properties\":{\"city\":{}}}}}");
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(refBackedDoc("schemas/item.json")));
    when(ir.getStoreBaseDir()).thenReturn(store);
    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      // Ref-backed contract: a document field absent from the referenced schema fails closed.
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      mapperBody(mapperRow("bogus", "name", "OTHER"))));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(
          ex.getMessage().contains("not in the page tank JSON Schema"), ex.getMessage());
      verify(ir, never()).save(any());

      // Nested-path and flat-leaf spellings resolve against the referenced schema, like inline.
      PipelineMapper saved =
          adaptor.putMapper(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "items",
              mapperBody(
                  mapperRow("address/city", "CITY", "OTHER"),
                  mapperRow("name", "name", "OTHER"),
                  mapperRow("sku", "SKU", "OTHER")));
      assertEquals(3, saved.getMappings().size());
    }
  }

  @Test
  void putMapper_rejectsWhenJsonSchemaRefFileIsMissing(@TempDir Path store) throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(Optional.of(refBackedDoc("schemas/missing.json")));
    when(ir.getStoreBaseDir()).thenReturn(store);
    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      // Fail closed at save: an enabled ref-backed contract that cannot be loaded must not
      // silently skip document-field validation (the pre-#8529 inline-only gap).
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      mapperBody(mapperRow("name", "name", "OTHER"))));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("not found"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putMapper_inlineSchemaWinsOverDanglingJsonSchemaRef() throws Exception {
    // Runtime parity: a present inline schema is authoritative; a dangling ref beside it is
    // not loaded at save either (mirrors PSPipelineJsonSchemaContractRuntimeTest).
    PipelineIrDocument doc = refBackedDoc("schemas/missing.json");
    doc.findResource("items")
        .getStages()
        .getPageTank()
        .setJsonSchema("{\"type\":\"object\",\"properties\":{\"name\":{}}}");
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor = selectorAdaptor(sum, ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapper saved =
          adaptor.putMapper(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "items",
              mapperBody(mapperRow("name", "name", "OTHER")));
      assertEquals(1, saved.getMappings().size());
    }
  }

  @Test
  void putMapper_validatesColumnBackendsAgainstTankAndLiveMetadata() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    tank.setDatasourceId("cms");
    BackendTableRefIr orders = new BackendTableRefIr();
    orders.setAlias("o");
    orders.setTable("ORDERS");
    tank.setTables(List.of(orders));
    stages.setBackendTank(tank);
    nativeDoc.getResources().add(itemsResource(stages));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor.TableMetadataReader reader =
        (datasourceId, table, schema) ->
            new PipelinesAdaptor.TableMetadata(List.of("ID", "NAME"), List.of(List.of("ID")));
    PipelinesAdaptor adaptor = metadataAdaptor(ir, reader, cmsCatalog());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException qualifierEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      mapperBody(mapperRow("name", "x.NAME", "COLUMN"))));
      assertEquals(400, qualifierEx.getResponse().getStatus());
      assertTrue(qualifierEx.getMessage().contains("does not match a backend tank table"), qualifierEx.getMessage());

      WebApplicationException columnEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      mapperBody(mapperRow("name", "o.MISSING", "COLUMN"))));
      assertEquals(400, columnEx.getResponse().getStatus());
      assertTrue(columnEx.getMessage().contains("does not exist in table 'ORDERS'"), columnEx.getMessage());
      verify(ir, never()).save(any());

      // Qualified + unqualified live columns and non-column kinds save.
      PipelineMapper saved =
          adaptor.putMapper(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "items",
              mapperBody(
                  mapperRow("name", "o.NAME", "COLUMN"),
                  mapperRow("id", "ID", "COLUMN"),
                  mapperRow("ext", "anythingGoes", "EXTENSION")));
      assertEquals(3, saved.getMappings().size());
    }
  }

  @Test
  void nativeIrProblems_andMerge() {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("DatasetQ");
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr t1 = new BackendTableRefIr();
    t1.setAlias("T1");
    t1.setTable("PSX_ADMINLOOKUP");
    BackendTableRefIr t2 = new BackendTableRefIr();
    t2.setAlias("T2");
    t2.setTable("PSX_LOOKUP_EXTRA");
    tank.setTables(List.of(t1, t2)); // two tables, no join edges -> broken join graph
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr unknownAlias = new MappingEntryIr();
    unknownAlias.setDocumentField("itemName");
    unknownAlias.setBackend("ZZZ.NAME");
    unknownAlias.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    MappingEntryIr dup = new MappingEntryIr();
    dup.setDocumentField("itemName");
    dup.setBackend("T1.NAME");
    dup.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    dup.setTransform("runAnything");
    mapper.setMappings(List.of(unknownAlias, dup));
    stages.setMapper(mapper);
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    updater.setKeyColumns(List.of("NOPE_COL")); // stale: no mapped column matches
    stages.setUpdater(updater);
    resource.setStages(stages);
    doc.getResources().add(resource);

    List<ApplicationValidationProblem> problems = PipelinesAdaptor.nativeIrProblems(doc);
    List<String> codes = problems.stream().map(ApplicationValidationProblem::getCode).toList();
    assertTrue(codes.contains("NATIVE_IR_MAPPER_TANK"), codes.toString());
    assertTrue(codes.contains("NATIVE_IR_MAPPER"), codes.toString());
    assertTrue(codes.contains("NATIVE_IR_TRANSFORM"), codes.toString());
    assertTrue(codes.contains("NATIVE_IR_JOIN"), codes.toString());
    assertTrue(codes.contains("NATIVE_IR_UPDATER_KEY"), codes.toString());
    assertTrue(
        problems.stream().anyMatch(p -> "DatasetQ".equals(p.getResource())),
        codes.toString());

    ApplicationValidationProblem warning = new ApplicationValidationProblem();
    warning.setSeverity(CollectingApplicationValidator.SEVERITY_WARNING);
    warning.setCode("1400");
    warning.setMessage("classic warning");
    ApplicationValidationResult classic =
        PipelinesAdaptor.toValidationResult(7, "sys_cmpDocuments", List.of(warning));
    ApplicationValidationResult merged = PipelinesAdaptor.mergeNativeIrProblems(classic, doc);
    assertEquals(Boolean.FALSE, merged.getValid());
    assertEquals(1 + problems.size(), merged.getProblems().size());
    assertEquals(1, merged.getWarningCount());
    assertTrue(merged.getErrorCount() >= 5, String.valueOf(merged.getErrorCount()));
    assertEquals("1400", merged.getProblems().get(0).getCode());
  }

  @Test
  void nativeIrProblems_flagsBlankMapperRowsAndBadCondition() {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("DatasetQ");
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr t1 = new BackendTableRefIr();
    t1.setAlias("T1");
    t1.setTable("PSX_ADMINLOOKUP");
    tank.setTables(List.of(t1));
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr blankField = new MappingEntryIr();
    blankField.setDocumentField(" ");
    blankField.setBackend("T1.NAME");
    MappingEntryIr blankBackend = new MappingEntryIr();
    blankBackend.setDocumentField("name");
    blankBackend.setBackend(" ");
    MappingEntryIr badCondition = new MappingEntryIr();
    badCondition.setDocumentField("title");
    badCondition.setBackend("T1.TITLE");
    badCondition.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    badCondition.setCondition("qty >> 5");
    List<MappingEntryIr> mappings = new ArrayList<>();
    mappings.add(null);
    mappings.add(blankField);
    mappings.add(blankBackend);
    mappings.add(badCondition);
    mapper.setMappings(mappings);
    stages.setMapper(mapper);
    resource.setStages(stages);
    doc.getResources().add(resource);

    List<ApplicationValidationProblem> problems = PipelinesAdaptor.nativeIrProblems(doc);
    assertTrue(
        problems.stream()
            .anyMatch(
                p ->
                    "NATIVE_IR_MAPPER".equals(p.getCode())
                        && p.getMessage() != null
                        && p.getMessage().contains("has no documentField")),
        problems.toString());
    assertTrue(
        problems.stream()
            .anyMatch(
                p ->
                    "NATIVE_IR_MAPPER".equals(p.getCode())
                        && p.getMessage() != null
                        && p.getMessage().contains("has no backend field")),
        problems.toString());
    assertTrue(
        problems.stream().anyMatch(p -> "NATIVE_IR_CONDITION".equals(p.getCode())),
        problems.toString());
  }

  @Test
  void nativeIrProblems_flagsJoinEdgeBreaksAndJoinCountMismatch() {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("DatasetQ");
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr t1 = new BackendTableRefIr();
    t1.setAlias("T1");
    t1.setTable("PSX_ADMINLOOKUP");
    BackendTableRefIr t2 = new BackendTableRefIr();
    t2.setAlias("T2");
    t2.setTable("PSX_LOOKUP_EXTRA");
    tank.setTables(List.of(t1, t2));
    tank.setJoinCount(5);
    BackendJoinIr translatorEdge = new BackendJoinIr();
    translatorEdge.setTranslatorPresent(true);
    translatorEdge.setLeft("T1.ID");
    translatorEdge.setRight("NOPE");
    BackendJoinIr unknownAliasEdge = new BackendJoinIr();
    unknownAliasEdge.setLeft("ZZZ.ID");
    unknownAliasEdge.setRight("T2.ID");
    tank.setJoins(List.of(translatorEdge, unknownAliasEdge));
    stages.setBackendTank(tank);
    resource.setStages(stages);
    doc.getResources().add(resource);

    List<ApplicationValidationProblem> problems = PipelinesAdaptor.nativeIrProblems(doc);
    assertTrue(
        problems.stream()
            .anyMatch(
                p ->
                    CollectingApplicationValidator.SEVERITY_WARNING.equals(p.getSeverity())
                        && p.getMessage() != null
                        && p.getMessage().contains("joinCount 5 does not match")),
        problems.toString());
    assertTrue(
        problems.stream()
            .anyMatch(
                p -> p.getMessage() != null && p.getMessage().contains("classic translator")),
        problems.toString());
    assertTrue(
        problems.stream()
            .anyMatch(
                p ->
                    p.getMessage() != null
                        && p.getMessage().contains("side 'NOPE' is not a qualified")),
        problems.toString());
    assertTrue(
        problems.stream()
            .anyMatch(
                p -> p.getMessage() != null && p.getMessage().contains("unknown table alias 'ZZZ'")),
        problems.toString());
  }

  @Test
  void putUpdater_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowInsert(Boolean.TRUE);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putUpdater_rejectsBlankNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowInsert(Boolean.TRUE);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.putUpdater(URI.create("http://localhost/"), "  ", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      WebApplicationException resEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "  ", body));
      assertEquals(400, resEx.getResponse().getStatus());
    }
  }

  @Test
  void putUpdater_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowInsert(Boolean.TRUE);
      body.setAllowUpdate(Boolean.TRUE);
      PipelineUpdater saved =
          adaptor.putUpdater(URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(Boolean.TRUE, saved.getAllowInsert());
      assertEquals(Boolean.TRUE, saved.getAllowUpdate());
      assertEquals(Boolean.FALSE, saved.getAllowDelete());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      PipelineResourceIr persistedResource = persisted.findResource("orders");
      assertEquals(PipelineResourceIr.KIND_UPDATE, persistedResource.getKind());
      UpdaterStageIr stage = persistedResource.getStages().getUpdater();
      assertTrue(stage.isPresent());
      assertTrue(stage.isAllowInsert());
      assertTrue(stage.isAllowUpdate());
      assertFalse(stage.isAllowDelete());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putUpdater_allFalseLocksResource() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"),
              "sys_cmpDocuments",
              "orders",
              new PipelineUpdater());
      assertEquals(Boolean.FALSE, saved.getAllowInsert());
      assertEquals(Boolean.FALSE, saved.getAllowUpdate());
      assertEquals(Boolean.FALSE, saved.getAllowDelete());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      UpdaterStageIr locked =
          cap.getValue().findResource("orders").getStages().getUpdater();
      assertTrue(locked.isPresent());
      assertFalse(locked.isAllowInsert());
      assertFalse(locked.isAllowUpdate());
      assertFalse(locked.isAllowDelete());
    }
  }

  @Test
  void putUpdater_persistsOrderedKeyColumns() throws Exception {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("sku", "name", "price");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      body.setKeyColumns(List.of("  name ", "SKU"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(List.of("name", "SKU"), saved.getKeyColumns());
      assertEquals(Boolean.TRUE, saved.getAllowUpdate());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      UpdaterStageIr stage = cap.getValue().findResource("orders").getStages().getUpdater();
      assertTrue(stage.isPresent());
      assertEquals(List.of("name", "SKU"), stage.getKeyColumns());
    }
  }

  @Test
  void putUpdater_acceptsBareKeysAgainstQualifiedMapperBackends() throws Exception {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("RXUPDATE.TYPE", "RXUPDATE.NAME");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      body.setKeyColumns(List.of("TYPE", "name"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(List.of("TYPE", "name"), saved.getKeyColumns());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      UpdaterStageIr stage = cap.getValue().findResource("orders").getStages().getUpdater();
      assertEquals(List.of("TYPE", "name"), stage.getKeyColumns());
    }
  }

  @Test
  void putUpdater_acceptsTableQualifiedKeysOnMultiTableTank() throws Exception {
    PipelineIrDocument nativeDoc =
        multiTableUpdaterDoc("orders", List.of("L.NAME", "X.LOOKUP_NAME"));
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      body.setKeyColumns(List.of(" L.NAME ", "X.LOOKUP_NAME"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(List.of("L.NAME", "X.LOOKUP_NAME"), saved.getKeyColumns());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      UpdaterStageIr stage = cap.getValue().findResource("orders").getStages().getUpdater();
      assertEquals(List.of("L.NAME", "X.LOOKUP_NAME"), stage.getKeyColumns());
    }
  }

  @Test
  void putUpdater_rejectsBareAndAmbiguousKeysOnMultiTableTank() throws Exception {
    PipelineIrDocument nativeDoc = multiTableUpdaterDoc("orders", List.of());
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      for (String badKey : List.of("NAME", "X.NAME", "Q.LOOKUP_NAME", "X.UNKNOWN_COL")) {
        PipelineUpdater body = new PipelineUpdater();
        body.setKeyColumns(List.of(badKey));
        WebApplicationException ex =
            assertThrows(
                WebApplicationException.class,
                () ->
                    adaptor.putUpdater(
                        URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
        assertEquals(400, ex.getResponse().getStatus(), "bad key: " + badKey);
      }
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsDuplicateKeysAcrossAliasAndTableNameOnMultiTableTank()
      throws Exception {
    PipelineIrDocument nativeDoc =
        multiTableUpdaterDoc("orders", List.of("L.NAME", "PSX_ADMINLOOKUP.NAME"));
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("L.NAME", "PSX_ADMINLOOKUP.NAME"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("duplicated"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putSqlBackendTank_rejectsMultiTableTankWithBareUpdaterKeys() throws Exception {
    PipelineIrDocument nativeDoc = multiTableUpdaterDoc("orders", List.of("NAME"));
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank(
              null,
              List.of(sqlTable("PSX_ADMINLOOKUP", "L"), sqlTable("PSX_LOOKUP_EXTRA", "X")),
              List.of(sqlJoin("INNER", "L.NAME", "X.LOOKUP_NAME")));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSqlBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("qualified"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putSqlBackendTank_allowsMultiTableUpdateTankWithQualifiedKeys() throws Exception {
    PipelineIrDocument nativeDoc =
        multiTableUpdaterDoc("orders", List.of("L.NAME", "X.LOOKUP_NAME"));
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank(
              null,
              List.of(sqlTable("PSX_ADMINLOOKUP", "L"), sqlTable("PSX_LOOKUP_EXTRA", "X")),
              List.of(sqlJoin("INNER", "L.NAME", "X.LOOKUP_NAME")));
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(2, saved.getTables().size());
      assertEquals(1, saved.getJoins().size());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      UpdaterStageIr stage = cap.getValue().findResource("orders").getStages().getUpdater();
      assertEquals(List.of("L.NAME", "X.LOOKUP_NAME"), stage.getKeyColumns());
    }
  }

  @Test
  void putSqlBackendTank_rejectsTankSwitchWhenExistingUpdaterKeysAreNotUnique_BDT06()
      throws Exception {
    // BDT-06 (#8485): putUpdater validates unique-index coverage, but switching the tank via
    // putSqlBackendTank previously bypassed it. The existing updater key NAME is mapped yet not
    // covered by a primary key / unique index (ID is the PK, ORDER_ID+NAME is unique), so the
    // tank switch must fail closed and persist nothing.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineResourceIr resource =
        sqlTankResource(
            "orders", PipelineResourceIr.KIND_UPDATE, "cms", List.of("ID", "NAME", "ORDER_ID"));
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    updater.setKeyColumns(new ArrayList<>(List.of("NAME")));
    resource.getStages().setUpdater(updater);
    PipelineIrDocument doc = docWithResource(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) ->
                new PipelinesAdaptor.TableMetadata(
                    List.of("ID", "NAME", "ORDER_ID"),
                    List.of(List.of("ID"), List.of("ORDER_ID", "NAME"))),
            cmsCatalog());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank("cms", List.of(sqlTable("ORDERS", "o")), List.of());
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSqlBackendTank(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("unique index"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putSqlBackendTank_allowsTankSwitchWhenExistingUpdaterKeysCoverUniqueIndex_BDT06()
      throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineResourceIr resource =
        sqlTankResource(
            "orders", PipelineResourceIr.KIND_UPDATE, "cms", List.of("ID", "NAME", "ORDER_ID"));
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    updater.setKeyColumns(new ArrayList<>(List.of("ID")));
    resource.getStages().setUpdater(updater);
    PipelineIrDocument doc = docWithResource(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) ->
                new PipelinesAdaptor.TableMetadata(
                    List.of("ID", "NAME", "ORDER_ID"),
                    List.of(List.of("ID"), List.of("ORDER_ID", "NAME"))),
            cmsCatalog());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSqlBackendTank body =
          sqlTank("cms", List.of(sqlTable("ORDERS", "o")), List.of());
      PipelineSqlBackendTank saved =
          adaptor.putSqlBackendTank(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals("cms", saved.getDatasourceId());
      verify(ir).save(any());
    }
  }

  @Test
  void putUpdater_rejectsAmbiguousPhysicalTableKeyOnSelfJoin() throws Exception {
    PipelineIrDocument nativeDoc =
        selfJoinUpdaterDoc(List.of("PSX_ADMINLOOKUP.NAME"));
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("PSX_ADMINLOOKUP.NAME"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("ambiguous"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void nativeIrProblems_flagsAmbiguousPhysicalTableKeyOnSelfJoin() {
    PipelineIrDocument doc = selfJoinUpdaterDoc(List.of("PSX_ADMINLOOKUP.NAME"));
    List<ApplicationValidationProblem> problems = PipelinesAdaptor.nativeIrProblems(doc);
    assertTrue(
        problems.stream()
            .anyMatch(
                p ->
                    "NATIVE_IR_UPDATER_KEY".equals(p.getCode())
                        && p.getMessage() != null
                        && p.getMessage().contains("ambiguous")),
        problems.toString());
  }

  @Test
  void putUpdater_rejectsPhysicalTableMapperBackendOnAliasedMultiTableTank() throws Exception {
    PipelineIrDocument nativeDoc =
        multiTableUpdaterDocWithBackends(
            "orders",
            List.of("L.NAME", "X.LOOKUP_NAME"),
            "PSX_ADMINLOOKUP.NAME",
            "L.TYPE",
            "X.LOOKUP_NAME");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("L.NAME"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("L.NAME"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsDuplicateKeysAcrossQualification() throws Exception {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("RXUPDATE.TYPE", "RXUPDATE.NAME");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("TYPE", "RXUPDATE.type"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsBlankKeyColumn() throws Exception {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("sku", "name");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("sku", "   "));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsDuplicateKeyColumn() throws Exception {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("sku", "name");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("sku", "SKU"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsUnknownKeyColumn() throws Exception {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("sku", "name");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("sku", "nope_col"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("nope_col"));
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsKeysWithoutMappedBackendColumns() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setKeyColumns(List.of("sku"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_rejectsNonUpdateKind() throws Exception {
    for (String kind :
        List.of(PipelineResourceIr.KIND_BINARY, PipelineResourceIr.KIND_CONTENT_EDITOR)) {
      IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
      PipelineIrDocument nativeDoc = new PipelineIrDocument();
      nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
      nativeDoc.getApp().setName("sys_cmpDocuments");
      PipelineResourceIr resource = new PipelineResourceIr();
      resource.setName("orders");
      resource.setKind(kind);
      nativeDoc.getResources().add(resource);
      when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
      PipelinesAdaptor adaptor = updaterAdaptor(ir);

      try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
        stubCurrentRequest(security);
        PipelineUpdater body = new PipelineUpdater();
        body.setAllowInsert(Boolean.TRUE);
        WebApplicationException ex =
            assertThrows(
                WebApplicationException.class,
                () ->
                    adaptor.putUpdater(
                        URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
        assertEquals(400, ex.getResponse().getStatus());
        assertTrue(ex.getMessage().contains("UPDATE"), "kind " + kind + " must name UPDATE");
        assertFalse(
            nativeDoc.findResource("orders").getStages().getUpdater().isPresent(),
            "kind " + kind + " must not persist an updater stage");
        assertEquals(kind, nativeDoc.findResource("orders").getKind());
        verify(ir, never()).save(any());
      }
    }
  }

  @Test
  void putUpdater_promotesQueryResourceToUpdate() throws Exception {
    // Mirrors the Developer-chrome authoring order (#7510): the mapper editor scaffolds a
    // fresh resource as QUERY, then the updater editor saves ordered keys on the same
    // resource. Saving the updater policy declares update intent, so the QUERY kind is
    // promoted to UPDATE instead of failing closed.
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("sku", "name");
    nativeDoc.findResource("orders").setKind(PipelineResourceIr.KIND_QUERY);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      body.setKeyColumns(List.of("sku", "name"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(List.of("sku", "name"), saved.getKeyColumns());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineResourceIr persisted = cap.getValue().findResource("orders");
      assertEquals(PipelineResourceIr.KIND_UPDATE, persisted.getKind());
      assertEquals(List.of("sku", "name"), persisted.getStages().getUpdater().getKeyColumns());
      // The mapper column universe survives promotion: keys still validate against it.
      assertEquals(2, persisted.getStages().getMapper().getMappings().size());
    }
  }

  @Test
  void putUpdater_promotesHttpBackedQueryResourceToUpdate() throws Exception {
    // Parent #1690: HTTP-backed tanks now execute UPDATE resources through the HTTP mutation
    // path, so saving an updater policy promotes the scaffolded QUERY resource exactly like its
    // SQL sibling instead of failing closed.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = httpBackedQueryDoc();
    doc.findResource("orders").getStages().getBackendTank().setHttpMethod("POST");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertTrue(saved.getAllowUpdate());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineResourceIr persisted = cap.getValue().findResource("orders");
      assertEquals(PipelineResourceIr.KIND_UPDATE, persisted.getKind());
      assertTrue(persisted.getStages().getUpdater().isPresent());
      assertTrue(persisted.getStages().getBackendTank().isHttpAdapter());
    }
  }

  @Test
  void putUpdater_rejectsHttpBackedGetTankWithoutPromoting() throws Exception {
    // An HTTP QUERY tank that still declares GET cannot become an UPDATE resource: the runtime
    // mutates only through a write method, so promoting would break a working query resource.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(httpBackedQueryDoc()));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("write method"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  private static PipelineIrDocument httpBackedQueryDoc() {
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("orders");
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl("http://localhost/fixture");
    stages.setBackendTank(tank);
    resource.setStages(stages);
    nativeDoc.getResources().add(resource);
    return nativeDoc;
  }

  private static PipelineIrDocument updaterDocWithMapperColumns(String... backends) {
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("orders");
    resource.setKind(PipelineResourceIr.KIND_UPDATE);
    PipelineStagesIr stages = new PipelineStagesIr();
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    List<MappingEntryIr> rows = new ArrayList<>();
    for (String backend : backends) {
      MappingEntryIr row = new MappingEntryIr();
      row.setDocumentField(backend + "Field");
      row.setBackend(backend);
      row.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
      rows.add(row);
    }
    mapper.setMappings(rows);
    stages.setMapper(mapper);
    resource.setStages(stages);
    nativeDoc.getResources().add(resource);
    return nativeDoc;
  }

  /** Two-table UPDATE resource: L = PSX_ADMINLOOKUP, X = PSX_LOOKUP_EXTRA, join L.NAME. */
  private static PipelineIrDocument multiTableUpdaterDoc(String resourceName, List<String> keys) {
    return multiTableUpdaterDocWithBackends(
        resourceName,
        keys,
        "L.TYPE",
        "L.NAME",
        "L.LOOKUPVALUE",
        "X.LOOKUP_NAME",
        "X.NOTE");
  }

  private static PipelineIrDocument multiTableUpdaterDocWithBackends(
      String resourceName, List<String> keys, String... backends) {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns(backends);
    PipelineResourceIr resource = nativeDoc.findResource("orders");
    resource.setName(resourceName);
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
    join.setJoinType(BackendJoinIr.TYPE_INNER);
    join.setLeft("L.NAME");
    join.setRight("X.LOOKUP_NAME");
    tank.setJoins(List.of(join));
    tank.setJoinCount(1);
    resource.getStages().setBackendTank(tank);
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    updater.setKeyColumns(new ArrayList<>(keys));
    resource.getStages().setUpdater(updater);
    return nativeDoc;
  }

  /** Self-joined two-alias tank: L1/L2 both map PSX_ADMINLOOKUP, join L1.NAME = L2.NAME. */
  private static PipelineIrDocument selfJoinUpdaterDoc(List<String> keys) {
    PipelineIrDocument nativeDoc = updaterDocWithMapperColumns("L1.NAME", "L2.NAME");
    PipelineResourceIr resource = nativeDoc.findResource("orders");
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr left = new BackendTableRefIr();
    left.setTable("PSX_ADMINLOOKUP");
    left.setAlias("L1");
    BackendTableRefIr right = new BackendTableRefIr();
    right.setTable("PSX_ADMINLOOKUP");
    right.setAlias("L2");
    tank.setTables(List.of(left, right));
    BackendJoinIr join = new BackendJoinIr();
    join.setJoinType(BackendJoinIr.TYPE_INNER);
    join.setLeft("L1.NAME");
    join.setRight("L2.NAME");
    tank.setJoins(List.of(join));
    tank.setJoinCount(1);
    resource.getStages().setBackendTank(tank);
    UpdaterStageIr updater = new UpdaterStageIr();
    updater.setPresent(true);
    updater.setAllowUpdate(true);
    updater.setKeyColumns(new ArrayList<>(keys));
    resource.getStages().setUpdater(updater);
    return nativeDoc;
  }

  private static PipelinesAdaptor updaterAdaptor(IPSPipelineIrService ir) {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    return new PipelinesAdaptor(
        tok -> new PSApplicationSummary[] {sum},
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        (name, tok) -> mock(PSApplication.class),
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, true),
        null);
  }

  @Test
  void putTransactionMode_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ALL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putTransactionMode(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putTransactionMode_rejectsBlankNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ROW);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.putTransactionMode(URI.create("http://localhost/"), "  ", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      WebApplicationException resEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putTransactionMode(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "  ", body));
      assertEquals(400, resEx.getResponse().getStatus());
    }
  }

  @Test
  void putTransactionMode_rejectsUnknownModeWithoutSaving() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("orders");
    resource.setKind(PipelineResourceIr.KIND_UPDATE);
    nativeDoc.getResources().add(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode("batch");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putTransactionMode(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putTransactionMode_normalizesCaseAndWhitespace() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("orders");
    resource.setKind(PipelineResourceIr.KIND_UPDATE);
    nativeDoc.getResources().add(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(" ALL ");
      PipelineTransactionMode saved =
          adaptor.putTransactionMode(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(PipelineTransactionMode.MODE_ALL, saved.getMode());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      assertEquals(
          PipelineTransactionMode.MODE_ALL, cap.getValue().findResource("orders").getTransactionMode());
    }
  }

  @Test
  void putTransactionMode_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ROW);
      PipelineTransactionMode saved =
          adaptor.putTransactionMode(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(PipelineTransactionMode.MODE_ROW, saved.getMode());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      PipelineResourceIr persistedResource = persisted.findResource("orders");
      assertEquals(PipelineResourceIr.KIND_UPDATE, persistedResource.getKind());
      assertEquals(PipelineTransactionMode.MODE_ROW, persistedResource.getTransactionMode());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putTransactionMode_rejectsNonUpdateKind() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("lookup");
    resource.setKind(PipelineResourceIr.KIND_BINARY);
    nativeDoc.getResources().add(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ALL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putTransactionMode(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "lookup", body));
      assertEquals(400, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putTransactionMode_promotesQueryResourceToUpdate() throws Exception {
    // Same authoring-order promotion as the updater policy (#7510): a mapper-scaffolded
    // QUERY resource becomes UPDATE when update-scoped state is saved on it.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = new PipelineIrDocument();
    nativeDoc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    nativeDoc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("lookup");
    resource.setKind(PipelineResourceIr.KIND_QUERY);
    nativeDoc.getResources().add(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ALL);
      PipelineTransactionMode saved =
          adaptor.putTransactionMode(
              URI.create("http://localhost/"), "sys_cmpDocuments", "lookup", body);
      assertEquals(PipelineTransactionMode.MODE_ALL, saved.getMode());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      assertEquals(
          PipelineResourceIr.KIND_UPDATE, cap.getValue().findResource("lookup").getKind());
    }
  }

  @Test
  void putTransactionMode_rejectsHttpBackedQueryResourceWithoutPromoting() throws Exception {
    // Same HTTP-tank carve-out as the updater policy: promoting an HTTP-backed
    // QUERY resource would make the runtime refuse it outright.
    PipelineIrDocument nativeDoc = httpBackedQueryDoc();
    nativeDoc.findResource("orders").setName("lookup");
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ALL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putTransactionMode(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "lookup", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("HTTP-backed"));
      assertEquals(
          PipelineResourceIr.KIND_QUERY, nativeDoc.findResource("lookup").getKind());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putTransactionMode_rejectsHttpBackedWriteMethodResource() throws Exception {
    // HTTP mutations are single outbound calls: SQL transaction scope is dead data even when
    // the tank itself can execute writes.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument nativeDoc = httpBackedQueryDoc();
    nativeDoc.findResource("orders").setName("lookup");
    nativeDoc.findResource("lookup").setKind(PipelineResourceIr.KIND_UPDATE);
    nativeDoc.findResource("lookup").getStages().getBackendTank().setHttpMethod("POST");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(nativeDoc));
    PipelinesAdaptor adaptor = updaterAdaptor(ir);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTransactionMode body = new PipelineTransactionMode();
      body.setMode(PipelineTransactionMode.MODE_ALL);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putTransactionMode(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "lookup", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("HTTP-backed"), ex.getMessage());
      assertNull(nativeDoc.findResource("lookup").getTransactionMode());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putBinaryResource_requiresAdmin() {    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineBinaryResource body = new PipelineBinaryResource();
      body.setPath(PSPipelineBinaryPath.BUNDLED_TOKEN);
      body.setContentType("text/plain");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putBinaryResource(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putBinaryResource_rejectsCloudUrl() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineBinaryResource body = new PipelineBinaryResource();
      body.setPath("https://cdn.example/blob.bin");
      body.setContentType("application/octet-stream");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putBinaryResource(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().toLowerCase().contains("cloud"), ex.getMessage());
    }
  }

  @Test
  void putBinaryResource_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineBinaryResource body = new PipelineBinaryResource();
      body.setPath(PSPipelineBinaryPath.BUNDLED_TOKEN);
      body.setContentType("text/plain");
      PipelineBinaryResource saved =
          adaptor.putBinaryResource(
              URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture", body);
      assertEquals(PSPipelineBinaryPath.BUNDLED_TOKEN, saved.getPath());
      assertEquals("text/plain", saved.getContentType());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      PipelineBinaryResourceIr stored = persisted.findResource("binaryFixture").getBinary();
      assertEquals(PSPipelineBinaryPath.BUNDLED_TOKEN, stored.getPath());
      assertEquals(PipelineResourceIr.KIND_BINARY, persisted.findResource("binaryFixture").getKind());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putBinaryResource_sqlBlobBindingAndDisposition() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineBinaryResource body = new PipelineBinaryResource();
      body.setContentType("application/pdf");
      body.setSqlTable("docs");
      body.setSqlBlobColumn("data");
      body.setSqlKeyColumn("id");
      body.setSqlKeyParam("docId");
      body.setContentDisposition("ATTACHMENT");
      body.setFilename("doc.pdf");
      PipelineBinaryResource saved =
          adaptor.putBinaryResource(
              URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture", body);
      assertEquals(null, saved.getPath());
      assertEquals("docs", saved.getSqlTable());
      assertEquals("data", saved.getSqlBlobColumn());
      assertEquals("id", saved.getSqlKeyColumn());
      assertEquals("docId", saved.getSqlKeyParam());
      assertEquals("attachment", saved.getContentDisposition());
      assertEquals("doc.pdf", saved.getFilename());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineBinaryResourceIr stored = cap.getValue().findResource("binaryFixture").getBinary();
      assertTrue(stored.hasSqlBinding());
      assertEquals("attachment", stored.getContentDisposition());

      PipelineBinaryResource partial = new PipelineBinaryResource();
      partial.setSqlTable("docs");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putBinaryResource(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture", partial));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void updatePromoteAndImportIr_nativeLifecycle() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("sys_cmpDocuments");
    doc.getApp().setDescription("old");
    doc.getApp().setRequestRoot("r");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PSApplication app = mock(PSApplication.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null,
            persistOps);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      // APP-05 metadata edit persists classic + syncs native IR.
      PipelineApplicationUpdateRequest update = new PipelineApplicationUpdateRequest();
      update.setDescription("Edited description");
      update.setRequestRoot("newRoot");
      adaptor.updateApplicationMetadata(
          URI.create("http://localhost/"), "sys_cmpDocuments", update);
      verify(persistOps)
          .saveApplicationMetadata(
              eq("sys_cmpDocuments"), eq("Edited description"), eq("newRoot"), any());
      assertEquals("Edited description", doc.getApp().getDescription());
      assertEquals("newRoot", doc.getApp().getRequestRoot());

      // Promote conflicts when native IR already exists (no clobber).
      when(ir.exists("sys_cmpDocuments")).thenReturn(true);
      WebApplicationException conflict =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.promoteToNativeIr(URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(409, conflict.getResponse().getStatus());
    }
  }

  @Test
  void promoteToNativeIr_importsClassicAndSaves() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.exists("sys_cmpDocuments")).thenReturn(false);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineIrDocument promoted =
          adaptor.promoteToNativeIr(URI.create("http://localhost/"), "sys_cmpDocuments");
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, promoted.getSource());
      verify(ir).save(promoted);
    }
  }

  @Test
  void importNativeIr_createsShellSavesIrAndRejectsDuplicate() throws Exception {
    PSApplicationSummary existing = summary(7, "existing_app", "desc", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("native_app");
    doc.getApp().setDescription("Native desc");
    doc.getApp().setRequestRoot("nativeRoot");
    doc.getApp().setEnabled(true);
    when(ir.fromJson(anyString())).thenReturn(doc);
    when(ir.exists("native_app")).thenReturn(false);
    PSApplication createdHolder = mock(PSApplication.class);
    PipelinesAdaptor.ApplicationPersistOps ops =
        new PipelinesAdaptor.ApplicationPersistOps() {
          @Override
          public PSApplication createEmptyApplication() {
            return createdHolder;
          }

          @Override
          public void saveNewApplication(PSApplication app, PSSecurityToken token) {}
        };
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {existing},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null,
            ops);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail detail =
          adaptor.importNativeIr(URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}");
      assertEquals("native_app", detail.getName());
      verify(createdHolder).setName("native_app");
      verify(createdHolder).setRequestRoot("nativeRoot");
      verify(createdHolder).setDescription("Native desc");
      verify(ir).save(doc);
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, doc.getSource());

      when(ir.fromJson(anyString())).thenAnswer(inv -> {
        PipelineIrDocument dup = new PipelineIrDocument();
        dup.getApp().setName("existing_app");
        return dup;
      });
      WebApplicationException dupEx =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.importNativeIr(URI.create("http://localhost/"), "{}"));
      assertEquals(409, dupEx.getResponse().getStatus());
    }
  }

  @Test
  void importNativeIr_rollsBackShellWhenIrSaveThrowsIrException() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    List<String> apps = new ArrayList<>(List.of("existing_app"));
    when(ir.fromJson(anyString())).thenAnswer(inv -> nativeIrImportDoc("native_app"));
    when(ir.exists(anyString())).thenAnswer(inv -> apps.contains(inv.getArgument(0)));
    PipelinesAdaptor adaptor = importNativeIrAdaptor(ir, apps);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      org.mockito.Mockito.doThrow(new PSPipelineIrException("save failed"))
          .when(ir)
          .save(any());
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals(400, ex.getResponse().getStatus());
      assertFalse(apps.contains("native_app"));

      // The classic shell was rolled back, so a retry is not a spurious 409.
      org.mockito.Mockito.doNothing().when(ir).save(any());
      ApplicationDetail retried =
          adaptor.importNativeIr(URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}");
      assertEquals("native_app", retried.getName());
      assertTrue(apps.contains("native_app"));
    }
  }

  @Test
  void importNativeIr_rollsBackShellWhenIrSaveThrowsRuntimeException() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    List<String> apps = new ArrayList<>(List.of("existing_app"));
    when(ir.fromJson(anyString())).thenAnswer(inv -> nativeIrImportDoc("native_app"));
    when(ir.exists(anyString())).thenAnswer(inv -> apps.contains(inv.getArgument(0)));
    PipelinesAdaptor adaptor = importNativeIrAdaptor(ir, apps);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      org.mockito.Mockito.doThrow(new IllegalStateException("save boom"))
          .when(ir)
          .save(any());
      IllegalStateException ex =
          assertThrows(
              IllegalStateException.class,
              () ->
                  adaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals("save boom", ex.getMessage());
      assertFalse(apps.contains("native_app"));

      // The classic shell was rolled back, so a retry is not a spurious 409.
      org.mockito.Mockito.doNothing().when(ir).save(any());
      ApplicationDetail retried =
          adaptor.importNativeIr(URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}");
      assertEquals("native_app", retried.getName());
      assertTrue(apps.contains("native_app"));
    }
  }

  private static PipelinesAdaptor importNativeIrAdaptor(
      IPSPipelineIrService ir, List<String> apps) {
    return new PipelinesAdaptor(
        tok ->
            apps.stream()
                .map(
                    appName ->
                        summary(
                            7 + apps.indexOf(appName),
                            appName,
                            "desc",
                            true,
                            "r",
                            false,
                            false))
                .toArray(PSApplicationSummary[]::new),
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        (name, tok) -> null,
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        recordingPersistOps(apps));
  }

  private static PipelineIrDocument nativeIrImportDoc(String name) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName(name);
    doc.getApp().setDescription("Native desc");
    doc.getApp().setRequestRoot(name + "Root");
    doc.getApp().setEnabled(true);
    return doc;
  }

  private static PipelinesAdaptor.ApplicationPersistOps recordingPersistOps(List<String> apps) {
    PSApplication holder = mock(PSApplication.class);
    java.util.concurrent.atomic.AtomicReference<String> assignedName =
        new java.util.concurrent.atomic.AtomicReference<>();
    org.mockito.Mockito.doAnswer(
            inv -> {
              assignedName.set(inv.getArgument(0));
              return null;
            })
        .when(holder)
        .setName(anyString());
    when(holder.getName()).thenAnswer(inv -> assignedName.get());
    return new PipelinesAdaptor.ApplicationPersistOps() {
      @Override
      public PSApplication createEmptyApplication() {
        return holder;
      }

      @Override
      public void saveNewApplication(PSApplication app, PSSecurityToken token) {
        apps.add(app.getName());
      }

      @Override
      public void deleteApplication(String name, PSSecurityToken token) {
        apps.removeIf(app -> app.equalsIgnoreCase(name));
      }
    };
  }

  @Test
  void putResultPage_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
      body.setRequestExtension(".html");
      body.setMimeType("text/html");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putResultPage(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putResultPage_rejectsCloudUrl() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setStylesheetUri("https://cdn.example/result.xsl");
      body.setMimeType("text/html");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putResultPage(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().toLowerCase().contains("cloud"), ex.getMessage());
    }
  }

  @Test
  void putResultPage_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
      body.setRequestExtension(".html");
      body.setMimeType("text/html");
      PipelineResultPage saved =
          adaptor.putResultPage(
              URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body);
      assertEquals(PSPipelineResultPagePath.BUNDLED_TOKEN, saved.getStylesheetUri());
      assertEquals(".html", saved.getRequestExtension());
      assertEquals("text/html", saved.getMimeType());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      PipelineResultPageIr stored = persisted.findResource("xslHtmlFixture").getResultPage();
      assertEquals(PSPipelineResultPagePath.BUNDLED_TOKEN, stored.getStylesheetUri());
      assertEquals(PipelineResultPageIr.PRESENTATION_HTML, stored.getPresentation());
      assertEquals(PipelineResourceIr.KIND_QUERY, persisted.findResource("xslHtmlFixture").getKind());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putResultPage_normalizesClassicFileUriToPortableRelative() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setStylesheetUri("file:pages/result.xsl");
      body.setRequestExtension(".html");
      body.setMimeType("text/html");
      PipelineResultPage saved =
          adaptor.putResultPage(
              URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body);
      assertEquals("pages/result.xsl", saved.getStylesheetUri());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineResultPageIr stored =
          cap.getValue().findResource("xslHtmlFixture").getResultPage();
      assertEquals("pages/result.xsl", stored.getStylesheetUri());
    }
  }

  @Test
  void putResultPage_rejectsClassicAbsoluteFileUri() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setStylesheetUri("file:/tmp/secret.xsl");
      body.setMimeType("text/html");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putResultPage(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void putResultPage_presentationNoneClearsBinding() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument existing = new PipelineIrDocument();
    existing.setSource(PipelineIrDocument.SOURCE_NATIVE);
    existing.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("xslHtmlFixture");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineResultPageIr bound = new PipelineResultPageIr();
    bound.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
    bound.setPresentation(PipelineResultPageIr.PRESENTATION_HTML);
    res.setResultPage(bound);
    existing.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(existing));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setPresentation(PipelineResultPageIr.PRESENTATION_NONE);
      PipelineResultPage saved =
          adaptor.putResultPage(
              URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body);
      assertEquals(PipelineResultPageIr.PRESENTATION_NONE, saved.getPresentation());
      assertNull(saved.getStylesheetUri());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      assertNull(cap.getValue().findResource("xslHtmlFixture").getResultPage());
    }
  }

  @Test
  void putResultPage_rejectsPresentationPathInjection() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResultPage body = new PipelineResultPage();
      body.setPresentation("../etc/passwd");
      body.setStylesheetUri(PSPipelineResultPagePath.BUNDLED_TOKEN);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putResultPage(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "xslHtmlFixture", body));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void retrieveBinary_returnsFixtureBytes() throws Exception {
    byte[] bytes = "PIPE-BIN-FIXTURE\n".getBytes(java.nio.charset.StandardCharsets.UTF_8);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    when(runtime.retrieveBinary(
            eq("sys_cmpDocuments"), eq("binaryFixture"), any(PipelineExecuteRequest.class)))
        .thenReturn(
            new PipelineBinaryPayload("text/plain", bytes, PSPipelineBinaryPath.BUNDLED_TOKEN));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    PipelineBinaryPayload payload =
        adaptor.retrieveBinary(
            URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture");
    assertEquals("text/plain", payload.getContentType());
    assertEquals("PIPE-BIN-FIXTURE\n", new String(payload.getBytes()));
  }

  @Test
  void retrieveBinary_forwardsQueryParamsToRuntime() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelineBinaryPayload expected =
        new PipelineBinaryPayload("application/pdf", new byte[] {1, 2, 3}, null, "attachment", "doc.pdf");
    ArgumentCaptor<PipelineExecuteRequest> reqCap =
        ArgumentCaptor.forClass(PipelineExecuteRequest.class);
    when(runtime.retrieveBinary(eq("sys_cmpDocuments"), eq("binaryFixture"), reqCap.capture()))
        .thenReturn(expected);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    PipelineBinaryPayload payload =
        adaptor.retrieveBinary(
            URI.create("http://localhost/"),
            "sys_cmpDocuments",
            "binaryFixture",
            Map.of("docId", "42"));
    assertEquals(expected, payload);
    assertEquals("42", reqCap.getValue().getParams().get("docId"));
  }

  @Test
  void retrieveBinary_missingFixtureIs404() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    when(runtime.retrieveBinary(
            eq("sys_cmpDocuments"), eq("binaryFixture"), any(PipelineExecuteRequest.class)))
        .thenThrow(new PSPipelineIrException("Binary fixture not found"));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.retrieveBinary(
                    URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void putTracing_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTracingSettings body = new PipelineTracingSettings();
      body.setEnabled(true);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.putTracing(URI.create("http://localhost/"), "sys_cmpDocuments", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putTracing_savesNativeIrAndClearsLastTraceWhenDisabled() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineTracingSettings on = new PipelineTracingSettings();
      on.setEnabled(true);
      PipelineTracingSettings savedOn =
          adaptor.putTracing(URI.create("http://localhost/"), "sys_cmpDocuments", on);
      assertTrue(savedOn.isEnabled());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      assertTrue(cap.getValue().getApp().isTracingEnabled());
      verify(runtime, never()).clearLastTrace(anyString());

      PipelineTracingSettings off = new PipelineTracingSettings();
      off.setEnabled(false);
      PipelineTracingSettings savedOff =
          adaptor.putTracing(URI.create("http://localhost/"), "sys_cmpDocuments", off);
      assertFalse(savedOff.isEnabled());
      verify(runtime).clearLastTrace("sys_cmpDocuments");
    }
  }

  @Test
  void retrieveBinary_stoppedClassicAppFailsClosed503AndDeniedMaps403() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelinesAdaptor deniedAdaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException stopped =
          assertThrows(
              WebApplicationException.class,
              () ->
                  deniedAdaptor.retrieveBinary(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture"));
      assertEquals(503, stopped.getResponse().getStatus());
      assertEquals(PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, stopped.getMessage());
      verify(runtime, never())
          .retrieveBinary(anyString(), anyString(), any(PipelineExecuteRequest.class));
    }

    when(runtime.retrieveBinary(
            eq("sys_cmpDocuments"), eq("binaryFixture"), any(PipelineExecuteRequest.class)))
        .thenThrow(new PSPipelineIrException(PSPipelineRuntimeService.ERR_ACL_DENIED));
    PipelinesAdaptor activeAdaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            activeLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException denied =
          assertThrows(
              WebApplicationException.class,
              () ->
                  activeAdaptor.retrieveBinary(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "binaryFixture"));
      assertEquals(403, denied.getResponse().getStatus());
      assertEquals(PSPipelineRuntimeService.ERR_ACL_DENIED, denied.getMessage());
    }
  }

  @Test
  void execute_nonAdminWithoutDesignReadStillFailsClosedOnStoppedApp() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(new PipelineIrDocument()));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            new PipelinesAdaptor.ApplicationLifecycleOps() {
              @Override
              public boolean isActive(String appName) {
                return false;
              }

              @Override
              public boolean isDefined(String appName) {
                return true;
              }

              @Override
              public void start(String appName) {}

              @Override
              public boolean stop(String appName) {
                return false;
              }
            },
            (name, tok) -> detailNamed(name, false),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.execute(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "DatasetQ",
                      PipelineExecuteRequest.empty()));
      assertEquals(503, ex.getResponse().getStatus());
      assertEquals(PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, ex.getMessage());
      verify(runtime, never()).execute(anyString(), anyString(), any());
    }
  }

  @Test
  void execute_unknownAppWithLiveRequestReachesRuntime404Not503() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    when(runtime.execute(eq("missing"), eq("DatasetQ"), any(PipelineExecuteRequest.class)))
        .thenThrow(new PSPipelineIrException("Pipeline IR not found: missing"));
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("missing")).thenReturn(Optional.empty());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.execute(
                      URI.create("http://localhost/"),
                      "missing",
                      "DatasetQ",
                      PipelineExecuteRequest.empty()));
      assertEquals(404, ex.getResponse().getStatus());
    }
  }

  @Test
  void execute_nativeOnlyIrAppWithLiveRequestSkipsClassicActiveGate() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelineExecuteResult expected = new PipelineExecuteResult();
    expected.setOperation("query");
    when(runtime.execute(eq("nativeOnly"), eq("DatasetQ"), any(PipelineExecuteRequest.class)))
        .thenReturn(expected);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("nativeOnly");
    when(ir.load("nativeOnly")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineExecuteResult out =
          adaptor.execute(
              URI.create("http://localhost/"),
              "nativeOnly",
              "DatasetQ",
              PipelineExecuteRequest.empty());
      assertEquals("query", out.getOperation());
    }
  }

  @Test
  void execute_runtimeLookupFailureFailsClosed503() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> {
              throw new IllegalStateException("object store unavailable");
            },
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.execute(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "DatasetQ",
                      PipelineExecuteRequest.empty()));
      assertEquals(503, ex.getResponse().getStatus());
      verify(runtime, never()).execute(anyString(), anyString(), any());
    }
  }

  @Test
  void setApplicationEnabled_syncsNativeIrEnabledFlag() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.isEnabled()).thenReturn(true);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("sys_cmpDocuments");
    doc.getApp().setEnabled(true);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null,
            persistOps);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      adaptor.setApplicationEnabled(URI.create("http://localhost/"), "sys_cmpDocuments", false);
      verify(persistOps).saveEnabledFlag(eq("sys_cmpDocuments"), eq(false), any());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      assertFalse(cap.getValue().getApp().isEnabled());
    }
  }

  private static PipelinesAdaptor.ApplicationLifecycleOps activeLifecycle() {
    return new PipelinesAdaptor.ApplicationLifecycleOps() {
      @Override
      public boolean isActive(String appName) {
        return true;
      }

      @Override
      public void start(String appName) {}

      @Override
      public boolean stop(String appName) {
        return true;
      }
    };
  }

  @Test
  void putSecurity_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putSecurity(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      new PipelineSecuritySettings()));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void security_roundTripsNativeIrThroughPutAndGet() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PSApplication classic = mock(PSApplication.class);
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    when(ir.importClassicApplication(classic)).thenReturn(imported);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> ir,
            (name, tok) -> classic,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    PipelineSecuritySettings body = new PipelineSecuritySettings();
    body.setAcl(
        List.of(
            new PipelineAclEntry("Admin", "ROLE", 255),
            new PipelineAclEntry("Default", "USER", 1)));
    body.setAclMultiMembership(PipelineAppMeta.MERGE_MERGE_MAX);
    body.setEncryptorRequired(Boolean.TRUE);
    body.setEncryptorKeyStrength(128);
    body.setNotifierProviderType(1);
    body.setNotifierServer("smtp.example.test");
    body.setNotifierFrom("pipe@example.test");
    body.setNotifierRecipients(
        List.of(new PipelineNotifierRecipient("ops@example.test", Boolean.TRUE)));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineSecuritySettings saved =
          adaptor.putSecurity(URI.create("http://localhost/"), "sys_cmpDocuments", body);
      assertEquals(Boolean.TRUE, saved.getEncryptorRequired());
      assertEquals(Integer.valueOf(128), saved.getEncryptorKeyStrength());
      assertEquals("smtp.example.test", saved.getNotifierServer());
      assertEquals(2, saved.getAcl().size());
      assertEquals("mergeMaximumAccess", saved.getAclMultiMembership());

      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument savedDoc = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, savedDoc.getSource());
      PipelineAppMeta meta = savedDoc.getApp();
      assertEquals(128, meta.getEncryptor().getKeyStrength());
      assertTrue(meta.getEncryptor().isSslRequired());
      assertEquals("smtp.example.test", meta.getNotifier().getServer());
      assertEquals("ops@example.test", meta.getNotifier().getRecipients().get(0).getName());
      assertEquals(255, meta.getAcl().get(0).getAccessLevel());

      when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(savedDoc));
      PipelineSecuritySettings loaded =
          adaptor.getSecurity(URI.create("http://localhost/"), "sys_cmpDocuments");
      assertEquals(saved.getAcl().get(0).getName(), loaded.getAcl().get(0).getName());
      assertEquals(saved.getAcl().get(0).getAccessLevel(), loaded.getAcl().get(0).getAccessLevel());
      assertEquals(saved.getEncryptorRequired(), loaded.getEncryptorRequired());
      assertEquals(saved.getNotifierFrom(), loaded.getNotifierFrom());
      assertEquals(
          saved.getNotifierRecipients().get(0).getName(),
          loaded.getNotifierRecipients().get(0).getName());
    }
  }

  @Test
  void httpDiagnostics_requiresAdmin() {
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.getHttpDiagnostics(URI.create("http://localhost/"), "erp.example"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void httpDiagnostics_evaluatesAgainstServerPropertiesAllowList() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    // Stub server.properties with the exact PSProperties production type; restore after.
    Field propsField = PSServer.class.getDeclaredField("ms_serverProps");
    propsField.setAccessible(true);
    Object previous = propsField.get(null);
    try {
      PSProperties props = new PSProperties();
      props.put(PSPipelineHttpHostAllowList.PROP_ALLOWED_HOSTS, "erp.example,0.0.0.0/0");
      propsField.set(null, props);

      PipelineHttpDiagnostics https =
          adaptor.getHttpDiagnostics(URI.create("http://localhost/"), "https://erp.example/api");
      assertEquals(Boolean.TRUE, https.getConfigured());
      assertEquals(Boolean.FALSE, https.getLoopbackOnly());
      assertEquals(List.of("erp.example"), https.getAllowedHosts());
      assertEquals(List.of("0.0.0.0/0"), https.getInvalidEntries());
      assertEquals(Boolean.TRUE, https.getEvaluatedAllowed());

      PipelineHttpDiagnostics http =
          adaptor.getHttpDiagnostics(URI.create("http://localhost/"), "http://erp.example/api");
      assertEquals(Boolean.FALSE, http.getEvaluatedAllowed());
      assertTrue(http.getEvaluatedReason().contains("https"), http.getEvaluatedReason());

      PipelineHttpDiagnostics loopback =
          adaptor.getHttpDiagnostics(URI.create("http://localhost/"), "127.0.0.1");
      assertEquals(Boolean.TRUE, loopback.getEvaluatedAllowed());
    } finally {
      propsField.set(null, previous);
    }
  }

  @Test
  void httpDiagnostics_fullUrlHonorsGlobalBlockList() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    Field propsField = PSServer.class.getDeclaredField("ms_serverProps");
    propsField.setAccessible(true);
    Object previous = propsField.get(null);
    try {
      PSProperties props = new PSProperties();
      props.put(PSPipelineHttpHostAllowList.PROP_ALLOWED_HOSTS, "erp.example");
      propsField.set(null, props);
      URLValidationConfig.setDefault(
          URLValidationConfig.builder().addBlockPattern("https://erp.example/*").build());

      PipelineHttpDiagnostics blocked =
          adaptor.getHttpDiagnostics(URI.create("http://localhost/"), "https://erp.example/api");
      assertEquals(Boolean.FALSE, blocked.getEvaluatedAllowed());
      assertTrue(
          blocked.getEvaluatedReason().contains("blocked"),
          blocked.getEvaluatedReason());

      // A bare host evaluation stays allow-list-only (no URL to glob-match).
      PipelineHttpDiagnostics bareHost =
          adaptor.getHttpDiagnostics(URI.create("http://localhost/"), "erp.example");
      assertEquals(Boolean.TRUE, bareHost.getEvaluatedAllowed());
    } finally {
      URLValidationConfig.resetDefault();
      propsField.set(null, previous);
    }
  }

  @Test
  void testNotifier_sendsThroughInjectedDispatcherAndSkipsWhenUnconfigured() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("sys_cmpDocuments");
    PipelineNotifierIr notifier = new PipelineNotifierIr();
    notifier.setServer("smtp.example.test");
    notifier.setFrom("pipe@example.test");
    PipelineRecipientIr recipient = new PipelineRecipientIr();
    recipient.setName("ops@example.test");
    notifier.setRecipients(List.of(recipient));
    doc.getApp().setNotifier(notifier);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));

    java.util.List<String> sentTo = new java.util.ArrayList<>();
    IPSPipelineMailSender recording =
        (server, from, recipients, subject, body) -> sentTo.addAll(recipients);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);
    adaptor.setNotifierDispatcherForTest(new PSPipelineNotifierDispatcher(recording));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineNotifierTestResult sent =
          adaptor.testNotifier(URI.create("http://localhost/"), "sys_cmpDocuments");
      assertEquals("sent", sent.getStatus());
      assertEquals("sys_cmpDocuments", sent.getAppName());
      assertEquals("smtp.example.test", sent.getServer());
      assertEquals(Integer.valueOf(1), sent.getRecipientCount());
      assertEquals(List.of("ops@example.test"), sentTo);

      doc.getApp().setNotifier(null);
      PipelineNotifierTestResult skipped =
          adaptor.testNotifier(URI.create("http://localhost/"), "sys_cmpDocuments");
      assertEquals("skipped", skipped.getStatus());
      assertTrue(skipped.getReason().contains("not configured"), skipped.getReason());
    }
  }

  @Test
  void security_applyRejectsInvalidShapesFailClosed() {
    PipelineAppMeta meta = new PipelineAppMeta();

    PipelineSecuritySettings noManager = new PipelineSecuritySettings();
    noManager.setAcl(List.of(new PipelineAclEntry("Default", "USER", 1)));
    IllegalArgumentException managerEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> PipelinesAdaptor.applySecuritySettings(meta, noManager));
    assertTrue(managerEx.getMessage().contains("manager"));

    PipelineSecuritySettings dupAcl = new PipelineSecuritySettings();
    dupAcl.setAcl(
        List.of(
            new PipelineAclEntry("Admin", "ROLE", 255),
            new PipelineAclEntry("admin", "ROLE", 255)));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, dupAcl));

    PipelineSecuritySettings badType = new PipelineSecuritySettings();
    badType.setAcl(List.of(new PipelineAclEntry("Admin", "OWNER", 255)));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, badType));

    PipelineSecuritySettings badBits = new PipelineSecuritySettings();
    badBits.setAcl(List.of(new PipelineAclEntry("Admin", "ROLE", 255 | 0x100)));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, badBits));

    PipelineSecuritySettings badMerge = new PipelineSecuritySettings();
    badMerge.setAclMultiMembership("whatever");
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, badMerge));

    PipelineSecuritySettings badStrength = new PipelineSecuritySettings();
    badStrength.setEncryptorRequired(Boolean.TRUE);
    badStrength.setEncryptorKeyStrength(0);
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, badStrength));

    PipelineSecuritySettings badProvider = new PipelineSecuritySettings();
    badProvider.setNotifierProviderType(9);
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, badProvider));

    PipelineSecuritySettings missingServer = new PipelineSecuritySettings();
    missingServer.setNotifierRecipients(
        List.of(new PipelineNotifierRecipient("ops@example.test", Boolean.TRUE)));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, missingServer));

    PipelineSecuritySettings dupRecipients = new PipelineSecuritySettings();
    dupRecipients.setNotifierServer("smtp.example.test");
    dupRecipients.setNotifierRecipients(
        List.of(
            new PipelineNotifierRecipient("ops@example.test", Boolean.TRUE),
            new PipelineNotifierRecipient("OPS@example.test", Boolean.FALSE)));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.applySecuritySettings(meta, dupRecipients));

    // Empty settings clear encryptor/notifier and leave ACL empty (unrestricted).
    PipelineAppMeta cleared = new PipelineAppMeta();
    cleared.setEncryptor(new PipelineEncryptorIr());
    cleared.setNotifier(new PipelineNotifierIr());
    PipelinesAdaptor.applySecuritySettings(cleared, new PipelineSecuritySettings());
    assertNull(cleared.getEncryptor());
    assertNull(cleared.getNotifier());
    assertTrue(cleared.getAcl().isEmpty());
  }

  @Test
  void execute_disabledClassicAppFailsClosed503() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", false, "r", false, false);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.execute(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "DatasetQ",
                      PipelineExecuteRequest.empty()));
      assertEquals(503, ex.getResponse().getStatus());
      assertEquals(PSPipelineRuntimeService.ERR_APP_DISABLED, ex.getMessage());
      verify(runtime, never()).execute(anyString(), anyString(), any());
    }
  }

  @Test
  void execute_stoppedClassicAppFailsClosed503() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.execute(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "DatasetQ",
                      PipelineExecuteRequest.empty()));
      assertEquals(503, ex.getResponse().getStatus());
      assertEquals(PSPipelineRuntimeService.ERR_APP_NOT_ACTIVE, ex.getMessage());
      verify(runtime, never()).execute(anyString(), anyString(), any());
    }
  }

  @Test
  void execute_mapsRuntimeSecurityFailuresTo503And403() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(tok -> new PSApplicationSummary[0], () -> runtime);

    when(runtime.execute(anyString(), anyString(), any(PipelineExecuteRequest.class)))
        .thenThrow(new PSPipelineIrException(PSPipelineRuntimeService.ERR_APP_DISABLED));
    WebApplicationException disabled =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.execute(
                    URI.create("http://localhost/"), "app", "res", PipelineExecuteRequest.empty()));
    assertEquals(503, disabled.getResponse().getStatus());

    for (String message :
        List.of(
            PSPipelineRuntimeService.ERR_ACL_DENIED,
            PSPipelineRuntimeService.ERR_SECURE_TRANSPORT_REQUIRED,
            PSPipelineRuntimeService.ERR_TLS_KEY_STRENGTH)) {
      when(runtime.execute(anyString(), anyString(), any(PipelineExecuteRequest.class)))
          .thenThrow(new PSPipelineIrException(message));
      WebApplicationException denied =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.execute(
                      URI.create("http://localhost/"),
                      "app",
                      "res",
                      PipelineExecuteRequest.empty()));
      assertEquals(403, denied.getResponse().getStatus(), message);
      assertEquals(message, denied.getMessage());
    }
    assertEquals(503, PipelinesAdaptor.executionFailureStatus("Pipeline application is not active"));
    assertEquals(400, PipelinesAdaptor.executionFailureStatus("Insert requires rows"));
  }

  @Test
  void populateTrustedContext_overwritesSpoofedTransportWithLiveRequest() throws Exception {
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    when(runtime.execute(anyString(), anyString(), any(PipelineExecuteRequest.class)))
        .thenReturn(new PipelineExecuteResult());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            activeLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    PSRequest psReq = mock(PSRequest.class);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    when(psReq.getSecurityToken()).thenReturn(tok);
    HttpServletRequest servletReq = mock(HttpServletRequest.class);
    when(psReq.getServletRequest()).thenReturn(servletReq);
    when(servletReq.isSecure()).thenReturn(true);
    when(servletReq.getAttribute("jakarta.servlet.request.key_size")).thenReturn(256);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      security.when(PSSecurityFilter::getCurrentRequest).thenReturn(psReq);
      PipelineExecuteRequest req = PipelineExecuteRequest.empty();
      req.setSecureTransport(false);
      req.setTlsKeyBits(40);
      adaptor.execute(URI.create("http://localhost/"), "app", "res", req);

      ArgumentCaptor<PipelineExecuteRequest> cap =
          ArgumentCaptor.forClass(PipelineExecuteRequest.class);
      verify(runtime).execute(eq("app"), eq("res"), cap.capture());
      assertEquals(Boolean.TRUE, cap.getValue().getSecureTransport());
      assertEquals(Integer.valueOf(256), cap.getValue().getTlsKeyBits());
    }
  }

  @Test
  void getLastTrace_returnsRuntimeSnapshot() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineRuntimeService runtime = mock(IPSPipelineRuntimeService.class);
    PipelineRequestTrace stored = new PipelineRequestTrace();
    stored.setAppName("sys_cmpDocuments");
    stored.setResourceName("items");
    stored.setTracingEnabled(true);
    when(runtime.getLastTrace("sys_cmpDocuments")).thenReturn(stored);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> runtime,
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineRequestTrace out =
          adaptor.getLastTrace(URI.create("http://localhost/"), "sys_cmpDocuments");
      assertEquals("items", out.getResourceName());
      verify(runtime).getLastTrace("sys_cmpDocuments");
    }
  }

  @Test
  void getPager_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.getPager(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items"));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void getPager_rejectsUnsafeNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException badApp =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.getPager(URI.create("http://localhost/"), "../evil", "items"));
      assertEquals(400, badApp.getResponse().getStatus());

      WebApplicationException badRes =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", ".."));
      assertEquals(400, badRes.getResponse().getStatus());
    }
  }

  @Test
  void getPager_unknownApplicationReturnsNull() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getPager(URI.create("http://localhost/"), "missing", "items"));
    }
  }

  @Test
  void getPager_unknownResourceReturnsNull() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(null);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", "nope"));
    }
  }

  @Test
  void getPager_readsNativePagerStage() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument existing = new PipelineIrDocument();
    existing.setSource(PipelineIrDocument.SOURCE_NATIVE);
    existing.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    PagerStageIr pager = new PagerStageIr();
    pager.setPresent(true);
    pager.setMaxRowsPerPage(50);
    pager.setMaxPages(-1);
    pager.setMaxPageLinks(10);
    stages.setPager(pager);
    res.setStages(stages);
    existing.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(existing));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePager out =
          adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertTrue(out.isPresent());
      assertEquals(50, out.getMaxRowsPerPage());
      assertEquals(-1, out.getMaxPages());
      assertEquals(10, out.getMaxPageLinks());
      assertNotNull(out.getSort());
      assertTrue(out.getSort().isEmpty());
    }
  }

  @Test
  void getPager_fallsBackToClassicPagerAndSort() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());

    PSSortedColumn sortCol = mock(PSSortedColumn.class);
    when(sortCol.getValueText()).thenReturn("ORDERS.ORDER_DATE");
    when(sortCol.isAscending()).thenReturn(false);
    PSCollection sorted = new PSCollection(PSSortedColumn.class);
    sorted.add(sortCol);
    PSDataSelector selector = mock(PSDataSelector.class);
    when(selector.getSortedColumns()).thenReturn(sorted);
    PSQueryPipe pipe = mock(PSQueryPipe.class);
    when(pipe.getDataSelector()).thenReturn(selector);
    PSResultPager classicPager = mock(PSResultPager.class);
    when(classicPager.getMaxRowsPerPage()).thenReturn(25);
    when(classicPager.getMaxPages()).thenReturn(5);
    when(classicPager.getMaxPageLinks()).thenReturn(7);
    PSDataSet ds = mock(PSDataSet.class);
    when(ds.getName()).thenReturn("items");
    when(ds.getPipe()).thenReturn(pipe);
    when(ds.getResultPager()).thenReturn(classicPager);
    PSCollection dataSets = new PSCollection(PSDataSet.class);
    dataSets.add(ds);
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(dataSets);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePager out =
          adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertTrue(out.isPresent());
      assertEquals(25, out.getMaxRowsPerPage());
      assertEquals(5, out.getMaxPages());
      assertEquals(7, out.getMaxPageLinks());
      assertEquals(1, out.getSort().size());
      assertEquals("ORDERS.ORDER_DATE", out.getSort().get(0).getColumn());
      assertFalse(out.getSort().get(0).isAscending());
    }
  }

  @Test
  void getPager_nativeOnlyResourceWithoutPagerReportsAbsent() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument existing = new PipelineIrDocument();
    existing.setSource(PipelineIrDocument.SOURCE_NATIVE);
    existing.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    res.setStages(new PipelineStagesIr());
    existing.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(existing));
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(null);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePager out =
          adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertFalse(out.isPresent());
      assertNotNull(out.getSort());
      assertTrue(out.getSort().isEmpty());
    }
  }

  @Test
  void getPager_nativePresentTakesPrecedenceOverClassic() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument existing = new PipelineIrDocument();
    existing.setSource(PipelineIrDocument.SOURCE_NATIVE);
    existing.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    PagerStageIr pager = new PagerStageIr();
    pager.setPresent(true);
    pager.setMaxRowsPerPage(50);
    pager.setMaxPages(-1);
    pager.setMaxPageLinks(10);
    stages.setPager(pager);
    res.setStages(stages);
    existing.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(existing));
    PSResultPager classicPager = mock(PSResultPager.class);
    when(classicPager.getMaxRowsPerPage()).thenReturn(25);
    when(classicPager.getMaxPages()).thenReturn(5);
    when(classicPager.getMaxPageLinks()).thenReturn(7);
    PSDataSet ds = mock(PSDataSet.class);
    when(ds.getName()).thenReturn("items");
    when(ds.getResultPager()).thenReturn(classicPager);
    PSCollection dataSets = new PSCollection(PSDataSet.class);
    dataSets.add(ds);
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(dataSets);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelinePager out =
          adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(out);
      assertTrue(out.isPresent());
      assertEquals(50, out.getMaxRowsPerPage());
      assertEquals(-1, out.getMaxPages());
      assertEquals(10, out.getMaxPageLinks());
    }
  }

  @Test
  void getPager_irFailuresMapToNullOrBadRequest() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenThrow(new PSPipelineIrException("pipeline IR not found: sys_cmpDocuments"))
        .thenThrow(new PSPipelineIrException("boom"));
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getPager(URI.create("http://localhost/"), "sys_cmpDocuments", "items"));
      WebApplicationException bad =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.getPager(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items"));
      assertEquals(400, bad.getResponse().getStatus());
    }
  }

  @Test
  void putFilterGroup_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putFilterGroup(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      sampleAndOrGroup()));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putFilterGroup_rejectsMalformedGroup() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineFilterGroup empty = new PipelineFilterGroup();
      empty.setType("GROUP");
      empty.setOp("AND");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putFilterGroup(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", empty));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void putFilterGroup_rejectsNonLocalExistingHttpTank() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument existing = new PipelineIrDocument();
    existing.setSource(PipelineIrDocument.SOURCE_NATIVE);
    existing.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    tank.setUrl("https://erp.example/api/items");
    stages.setBackendTank(tank);
    res.setStages(stages);
    existing.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(existing));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putFilterGroup(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      sampleAndOrGroup()));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().toLowerCase().contains("loopback"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putFilterGroup_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineFilterGroup saved =
          adaptor.putFilterGroup(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", sampleAndOrGroup());
      assertEquals("AND", saved.getOp());
      assertEquals("GROUP", saved.getType());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      assertNotNull(persisted.findResource("items").getStages().getSelector().getFilterGroup());
      assertEquals(
          "AND",
          persisted.findResource("items").getStages().getSelector().getFilterGroup().normalizedOp());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putFilterGroup_rejectsMissingBodyAndUnsafeNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putFilterGroup(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      (PipelineFilterGroup) null));
      assertEquals(400, missing.getResponse().getStatus());
      assertTrue(missing.getMessage().contains("body is required"), missing.getMessage());
      WebApplicationException badApp =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putFilterGroup(
                      URI.create("http://localhost/"),
                      "../etc",
                      "items",
                      sampleAndOrGroup()));
      assertEquals(400, badApp.getResponse().getStatus());
      WebApplicationException badResource =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putFilterGroup(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "foo/bar",
                      sampleAndOrGroup()));
      assertEquals(400, badResource.getResponse().getStatus());
    }
  }

  private static PipelineFilterGroup sampleAndOrGroup() {
    PipelineFilterGroup sku = new PipelineFilterGroup();
    sku.setType("PREDICATE");
    sku.setLeftKind("COLUMN");
    sku.setLeft("sku");
    sku.setOperator("=");
    sku.setRightKind("LITERAL");
    sku.setRight("SKU-1");
    PipelineFilterGroup qty = new PipelineFilterGroup();
    qty.setType("PREDICATE");
    qty.setLeftKind("COLUMN");
    qty.setLeft("qty");
    qty.setOperator("=");
    qty.setRightKind("LITERAL");
    qty.setRight("3");
    PipelineFilterGroup nested = new PipelineFilterGroup();
    nested.setType("GROUP");
    nested.setOp("OR");
    nested.setChildren(List.of(qty, copyPred("qty", "99")));
    PipelineFilterGroup root = new PipelineFilterGroup();
    root.setType("GROUP");
    root.setOp("AND");
    root.setChildren(List.of(sku, nested));
    return root;
  }

  private static PipelineFilterGroup copyPred(String left, String right) {
    PipelineFilterGroup p = new PipelineFilterGroup();
    p.setType("PREDICATE");
    p.setLeftKind("COLUMN");
    p.setLeft(left);
    p.setOperator("=");
    p.setRightKind("LITERAL");
    p.setRight(right);
    return p;
  }

  private static void stubCurrentRequest(MockedStatic<PSSecurityFilter> security) {
    PSRequest req = mock(PSRequest.class);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    when(req.getSecurityToken()).thenReturn(tok);
    security.when(PSSecurityFilter::getCurrentRequest).thenReturn(req);
  }

  private static ApplicationDetail detailNamed(String name, boolean active) {
    ApplicationDetail d = new ApplicationDetail();
    d.setName(name);
    d.setActive(active);
    d.setEnabled(true);
    d.setHidden(false);
    d.setDesignGaps(PipelinesAdaptor.defaultDesignGaps());
    return d;
  }

  private static PipelinesAdaptor.ApplicationLifecycleOps noopLifecycle() {
    return new PipelinesAdaptor.ApplicationLifecycleOps() {
      @Override
      public boolean isActive(String appName) {
        return false;
      }

      @Override
      public boolean isDefined(String appName) {
        return false;
      }

      @Override
      public void start(String appName) {}

      @Override
      public boolean stop(String appName) {
        return false;
      }
    };
  }

  private static PSApplicationSummary summary(
      int id,
      String name,
      String description,
      boolean enabled,
      String appRoot,
      boolean empty,
      boolean hidden) {
    PSApplicationSummary sum = mock(PSApplicationSummary.class);
    when(sum.getId()).thenReturn(id);
    when(sum.getName()).thenReturn(name);
    when(sum.getDescription()).thenReturn(description);
    when(sum.isEnabled()).thenReturn(enabled);
    when(sum.getAppRoot()).thenReturn(appRoot);
    when(sum.isEmpty()).thenReturn(empty);
    when(sum.isHidden()).thenReturn(hidden);
    when(sum.isActive()).thenReturn(false);
    when(sum.getAppType()).thenReturn(PSApplicationType.USER);
    when(sum.getVersion()).thenReturn(null);
    return sum;
  }

  @Test
  void getPipelineIr_returnsNativeIrWhenPresent() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("sys_cmpDocuments");
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    AtomicBoolean classicLoaded = new AtomicBoolean(false);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> {
              classicLoaded.set(true);
              return mock(PSApplication.class);
            });

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineIrDocument out =
          adaptor.getPipelineIr(URI.create("http://localhost/services/"), "sys_cmpDocuments");
      assertEquals("sys_cmpDocuments", out.getApp().getName());
      assertFalse(classicLoaded.get(), "classic import must not run when native IR exists");
      verify(ir).load("sys_cmpDocuments");
      verify(ir, never()).importClassicApplication(any());
    }
  }

  @Test
  void getPipelineIr_fallsBackToClassicImport() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PSApplication app = mock(PSApplication.class);
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> {
              assertEquals("sys_cmpDocuments", name);
              return app;
            });

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineIrDocument out =
          adaptor.getPipelineIr(URI.create("http://localhost/services/"), "7");
      assertEquals(PipelineIrDocument.SOURCE_CLASSIC_IMPORT, out.getSource());
      verify(ir).importClassicApplication(app);
      verify(ir, never()).save(any());
    }
  }

  @Test
  void getPipelineIr_classicImportExposesResultPages() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PSApplication app = mock(PSApplication.class);
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName("Dataset34");
    PipelineResultPageIr html = new PipelineResultPageIr();
    html.setRequestExtension(".html");
    html.setMimeType("text/html");
    html.setStylesheetUri("pages/result.xsl");
    resource.setResultPages(java.util.List.of(html));
    resource.setResultPage(html);
    imported.setResources(java.util.List.of(resource));
    when(ir.importClassicApplication(app)).thenReturn(imported);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineIrDocument out =
          adaptor.getPipelineIr(URI.create("http://localhost/services/"), "sys_cmpDocuments");
      assertEquals(1, out.findResource("Dataset34").getResultPages().size());
      assertEquals(
          "pages/result.xsl",
          out.findResource("Dataset34").getResultPages().get(0).getStylesheetUri());
      assertEquals("text/html", out.findResource("Dataset34").getResultPages().get(0).getMimeType());
      assertEquals(".html", out.findResource("Dataset34").getResultPages().get(0).getRequestExtension());
    }
  }

  @Test
  void getPipelineIr_unknownOrUnsafeNameReturnsNull() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getPipelineIr(URI.create("http://localhost/"), "missing"));
      assertNull(adaptor.getPipelineIr(URI.create("http://localhost/"), "../evil"));
      assertNull(adaptor.getPipelineIr(URI.create("http://localhost/"), ""));
    }
  }

  @Test
  void getPipelineIr_mapsImportFailureTo400WithoutEcho() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    when(ir.importClassicApplication(any()))
        .thenThrow(new PSPipelineIrException("Classic import failed: unsupported pipe"));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.getPipelineIr(
                      URI.create("http://localhost/"), "sys_cmpDocuments"));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("Classic import failed"));
      assertFalse(ex.getMessage().contains("../"));
    }
  }

  @Test
  void getOpenApi_documentsNativeResourcePath() throws Exception {
    PSApplicationSummary sum = summary(7, "lookupApp", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("lookupApp");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("DatasetQ");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    when(ir.load("lookupApp")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      Map<String, Object> spec =
          adaptor.getOpenApi(URI.create("http://localhost/services/"), "lookupApp");
      assertNotNull(spec);
      assertEquals("3.0.3", spec.get("openapi"));
      @SuppressWarnings("unchecked")
      Map<String, Object> paths = (Map<String, Object>) spec.get("paths");
      assertTrue(paths.containsKey("/pipelines/lookupApp/resources/DatasetQ/execute"));
    }
  }

  @Test
  void getOpenApi_hiddenIs400WithoutEcho() {
    PSApplicationSummary hidden = summary(1, "hiddenApp", "h", true, "r", false, true);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {hidden},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> mock(PSApplication.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.getOpenApi(URI.create("http://localhost/"), "hiddenApp"));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.HIDDEN_NOT_ALLOWED, ex.getMessage());
      assertFalse(ex.getMessage().contains("hiddenApp"));
    }
  }

  @Test
  void getOpenApi_unsafeNameIs400WithoutEcho() {
    PSApplicationSummary sum = summary(7, "lookupApp", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.getOpenApi(URI.create("http://localhost/"), "../evil"));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals("Invalid pipeline application name", ex.getMessage());
      assertFalse(ex.getMessage().contains("../"));
    }
  }

  @Test
  void getOpenApi_unknownReturnsNull() {
    PSApplicationSummary sum = summary(7, "lookupApp", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getOpenApi(URI.create("http://localhost/"), "missing"));
    }
  }

  private static final String MINIMAL_APP_XML =
      "<PSXApplication id=\"9914\" version=\"2.0\">"
          + "<name>pw_import_probe</name>"
          + "<requestRoot>pw_import_probe</requestRoot>"
          + "</PSXApplication>";

  @Test
  void parseApplicationXml_rejectsBlankJsonAndWrongRoot() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.parseApplicationXml(null));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.parseApplicationXml("{\"name\":\"x\"}"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.parseApplicationXml("<ItemDefData/>"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.parseApplicationXml("<PSXApplication/>"));
  }

  @Test
  void parseApplicationXml_parsesMinimalApplicationXml() {
    PSApplication app = PipelinesAdaptor.parseApplicationXml(MINIMAL_APP_XML);
    assertEquals("pw_import_probe", app.getName());
  }

  @Test
  void validateNewApplicationName_rejectsUnsafeNames() {
    assertEquals("plain_app-1", PipelinesAdaptor.validateNewApplicationName("  plain_app-1 "));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.validateNewApplicationName("  "));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.validateNewApplicationName("../evil"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.validateNewApplicationName("a/b"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.validateNewApplicationName("a:b"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PipelinesAdaptor.validateNewApplicationName("a*b"));
  }

  @Test
  void assertApplicationNameUnique_conflictIs409CaseInsensitive() {
    PSApplicationSummary sum = summary(7, "ExistingApp", "docs", true, "r", false, false);
    PSApplicationSummary[] sums = new PSApplicationSummary[] {sum};

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> PipelinesAdaptor.assertApplicationNameUnique("existingapp", sums));
    assertEquals(409, ex.getResponse().getStatus());

    // No catalog rows (or null catalog) never blocks import.
    PipelinesAdaptor.assertApplicationNameUnique("brand_new", new PSApplicationSummary[0]);
    PipelinesAdaptor.assertApplicationNameUnique("brand_new", null);
  }

  @Test
  void toApplicationXml_serializesLoadedApplication() {
    PSApplication app = mock(PSApplication.class);
    when(app.toXml()).thenReturn(com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument());

    String xml = PipelinesAdaptor.toApplicationXml(app);

    assertNotNull(xml);
    assertThrows(IllegalArgumentException.class, () -> PipelinesAdaptor.toApplicationXml(null));
  }

  private static PipelinesAdaptor importExportAdaptor(
      PSApplicationSummary[] sums,
      java.util.function.BiFunction<String, PSSecurityToken, PSApplication> loader,
      PipelinesAdaptor.ApplicationPersistOps persistOps) {
    return new PipelinesAdaptor(
        tok -> sums,
        () -> mock(IPSPipelineRuntimeService.class),
        () -> mock(IPSPipelineIrService.class),
        loader,
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        persistOps);
  }

  @Test
  void exportApplication_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.exportApplication(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments"));
      assertEquals(403, ex.getResponse().getStatus());
      assertEquals(PipelinesAdaptor.ADMIN_REQUIRED, ex.getMessage());
    }
  }

  @Test
  void exportApplication_unknownReturnsNull() {
    PipelinesAdaptor adaptor =
        importExportAdaptor(
            new PSApplicationSummary[0], (name, tok) -> mock(PSApplication.class), null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(
          adaptor.exportApplication(URI.create("http://localhost/services/"), "missing"));
    }
  }

  @Test
  void exportApplication_hiddenIs400() {
    PSApplicationSummary sum = summary(7, "hidden_app", "docs", true, "r", false, true);
    PipelinesAdaptor adaptor =
        importExportAdaptor(
            new PSApplicationSummary[] {sum}, (name, tok) -> mock(PSApplication.class), null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.exportApplication(
                      URI.create("http://localhost/services/"), "hidden_app"));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void exportApplication_returnsXmlPayload() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_export", "docs", true, "r", false, false);
    PSApplication app = mock(PSApplication.class);
    // Production PSApplication.toXml() returns a PSXApplication-rooted document; an empty
    // document would serialize without the root, so parse the minimal design XML instead.
    when(app.toXml())
        .thenReturn(
            com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument(
                new java.io.StringReader(MINIMAL_APP_XML), false));
    PipelinesAdaptor adaptor =
        importExportAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      com.percussion.rest.pipelines.ApplicationExport exported =
          adaptor.exportApplication(URI.create("http://localhost/services/"), "sys_export");
      assertNotNull(exported);
      assertEquals("sys_export", exported.getName());
      assertNotNull(exported.getXml());
      assertTrue(exported.getXml().contains("PSXApplication"));
    }
  }

  @Test
  void importApplication_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importApplication(
                      URI.create("http://localhost/services/"), MINIMAL_APP_XML));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void importApplication_invalidXmlIs400() {
    PipelinesAdaptor adaptor =
        importExportAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertThrows(
          IllegalArgumentException.class,
          () ->
              adaptor.importApplication(
                  URI.create("http://localhost/services/"), "not-xml"));
    }
  }

  @Test
  void importApplication_duplicateNameIs409WithoutPersist() {
    PSApplicationSummary sum = summary(7, "pw_import_probe", "docs", true, "r", false, false);
    AtomicBoolean persisted = new AtomicBoolean(false);
    PipelinesAdaptor adaptor =
        importExportAdaptor(
            new PSApplicationSummary[] {sum},
            (name, tok) -> null,
            (app, tok) -> persisted.set(true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importApplication(
                      URI.create("http://localhost/services/"), MINIMAL_APP_XML));
      assertEquals(409, ex.getResponse().getStatus());
      assertFalse(persisted.get(), "duplicate import must not reach the object store");
    }
  }

  @Test
  void importApplication_savesAndReturnsDetail() {
    AtomicBoolean isActive = new AtomicBoolean(true);
    java.util.concurrent.atomic.AtomicReference<PSApplication> saved =
        new java.util.concurrent.atomic.AtomicReference<>();
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> null,
            () -> true,
            new PipelinesAdaptor.ApplicationLifecycleOps() {
              @Override
              public boolean isActive(String appName) {
                return isActive.get();
              }

              @Override
              public void start(String appName) {}

              @Override
              public boolean stop(String appName) {
                return false;
              }
            },
            (name, tok) -> detailNamed(name, false),
            null,
            (app, tok) -> saved.set(app));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail detail =
          adaptor.importApplication(URI.create("http://localhost/services/"), MINIMAL_APP_XML);
      assertNotNull(detail);
      assertEquals("pw_import_probe", detail.getName());
      assertTrue(detail.getActive());
      assertNotNull(saved.get());
      assertEquals("pw_import_probe", saved.get().getName());
    }
  }

  @Test
  void importApplication_unsafeNameIs400() {
    String evilXml =
        MINIMAL_APP_XML.replace(
            "<name>pw_import_probe</name>", "<name>../evil</name>");
    PipelinesAdaptor adaptor =
        importExportAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertThrows(
          IllegalArgumentException.class,
          () -> adaptor.importApplication(URI.create("http://localhost/services/"), evilXml));
    }
  }

  private static PipelinesAdaptor rollbackAdaptor(
      boolean[] persisted,
      boolean[] deleted,
      boolean markPersisted,
      Exception saveFailure,
      Exception deleteFailure,
      PSApplicationSummary partial) {
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        new PipelinesAdaptor.ApplicationPersistOps() {
          @Override
          public void saveNewApplication(PSApplication app, PSSecurityToken token)
              throws Exception {
            // The object store adds the catalog row, then server init fails on the fresh
            // application directory. markPersisted=false models a failure before any row.
            persisted[0] = markPersisted;
            throw saveFailure;
          }

          @Override
          public void deleteApplication(String name, PSSecurityToken token) throws Exception {
            deleted[0] = true;
            if (deleteFailure != null) {
              throw deleteFailure;
            }
          }
        };
    return new PipelinesAdaptor(
        tok ->
            persisted[0]
                ? new PSApplicationSummary[] {partial}
                : new PSApplicationSummary[0],
        () -> mock(IPSPipelineRuntimeService.class),
        () -> mock(IPSPipelineIrService.class),
        (name, tok) -> null,
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        persistOps);
  }

  @Test
  void importApplication_missingDesignFileIs400AndRollsBackPartialRow() {
    PSApplicationSummary partial =
        summary(9915, "pw_import_probe", "docs", true, "r", false, false);
    boolean[] persisted = {false};
    boolean[] deleted = {false};
    PipelinesAdaptor adaptor =
        rollbackAdaptor(
            persisted,
            deleted,
            true,
            new IllegalStateException(
                "Failed to import pipeline application",
                new IllegalArgumentException(
                    "file does not exist: /rx/ObjectStore/pw_import_probe/blank.dtd")),
            null,
            partial);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importApplication(
                      URI.create("http://localhost/services/"), MINIMAL_APP_XML));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("pw_import_probe"), "400 names the application");
      assertTrue(ex.getMessage().contains("blank.dtd"), "400 names the missing file");
      assertTrue(deleted[0], "partial catalog row must be rolled back");
    }
  }

  @Test
  void importApplication_validationFailureIs400AndRollsBackPartialRow() {
    PSApplicationSummary partial =
        summary(9915, "pw_import_probe", "docs", true, "r", false, false);
    boolean[] persisted = {false};
    boolean[] deleted = {false};
    PipelinesAdaptor adaptor =
        rollbackAdaptor(
            persisted,
            deleted,
            true,
            new com.percussion.design.objectstore.PSSystemValidationException(
                1, "Application failed validation"),
            null,
            partial);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importApplication(
                      URI.create("http://localhost/services/"), MINIMAL_APP_XML));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(deleted[0], "partial catalog row must be rolled back");
    }
  }

  @Test
  void importApplication_unrelatedSaveFailurePropagatesWithoutDelete() {
    boolean[] persisted = {false};
    boolean[] deleted = {false};
    PipelinesAdaptor adaptor =
        rollbackAdaptor(
            persisted,
            deleted,
            false,
            new IllegalStateException("boom"),
            null,
            summary(9915, "pw_import_probe", "docs", true, "r", false, false));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      IllegalStateException ex =
          assertThrows(
              IllegalStateException.class,
              () ->
                  adaptor.importApplication(
                      URI.create("http://localhost/services/"), MINIMAL_APP_XML));
      assertEquals("boom", ex.getMessage());
      // No partial row ever appeared, so no delete is attempted.
      assertFalse(deleted[0]);
    }
  }

  @Test
  void importApplication_rollbackFailureStillReportsOriginal400() {
    PSApplicationSummary partial =
        summary(9915, "pw_import_probe", "docs", true, "r", false, false);
    boolean[] persisted = {false};
    boolean[] deleted = {false};
    PipelinesAdaptor adaptor =
        rollbackAdaptor(
            persisted,
            deleted,
            true,
            new IllegalStateException(
                "Failed to import pipeline application",
                new IllegalArgumentException("file does not exist: blank.dtd")),
            new RuntimeException("lock gone"),
            partial);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importApplication(
                      URI.create("http://localhost/services/"), MINIMAL_APP_XML));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("pw_import_probe"));
      assertTrue(deleted[0], "rollback must be attempted even when it fails");
    }
  }

  private static PipelinesAdaptor datasourceAdaptor(
      PSApplicationSummary[] sums,
      IPSPipelineIrService ir,
      BiFunction<String, PSSecurityToken, PSApplication> loader,
      BooleanSupplier admin,
      java.util.function.Supplier<
              Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource>>
          catalog,
      PipelinesAdaptor.DatasourceConnectionProbe probe) {
    return new PipelinesAdaptor(
        tok -> sums,
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        loader,
        admin,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, true),
        null,
        null,
        catalog,
        probe);
  }

  private static java.util.function.Supplier<
          Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource>>
      catalogOf(String id, String cmsName) {
    return () ->
        Map.of(id, new DatabaseExplorerAdaptor.ConfiguredDatasource(id, id, cmsName, false));
  }

  private static PipelineIrDocument nativeDocWithHttpTank(String app, String resource) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName(app);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resource);
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr http = new BackendTankStageIr();
    http.setPresent(true);
    http.setAdapterType(BackendTankStageIr.ADAPTER_HTTP);
    http.setUrl(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL);
    stages.setBackendTank(http);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  @Test
  void putDatasourceBackend_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("cms");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void putDatasourceBackend_rejectsUnsafeId() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("../evil");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(DatabaseExplorerAdaptor.INVALID_DATASOURCE, ex.getMessage());
    }
  }

  @Test
  void putDatasourceBackend_rejectsNonAllowListedId() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("shadow");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("shadow"), ex.getMessage());
      assertTrue(ex.getMessage().contains("not allow-listed"), ex.getMessage());
    }
  }

  @Test
  void putDatasourceBackend_rejectsNonJdbcAdapter() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("HTTP");
      body.setDatasourceId("cms");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void putDatasourceBackend_conflictsWithHttpTank() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(Optional.of(nativeDocWithHttpTank("sys_cmpDocuments", "items")));
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("cms");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(409, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putDatasourceBackend_testFailureNamedAndNotPersisted() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> "connection refused");

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("cms");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items", body));
      assertEquals(502, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("cms"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putDatasourceBackend_savesNativeIrWithoutClassicXmlWrite() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelineIrDocument imported = new PipelineIrDocument();
    imported.setSource(PipelineIrDocument.SOURCE_CLASSIC_IMPORT);
    imported.getApp().setName("sys_cmpDocuments");
    PSApplication app = mock(PSApplication.class);
    when(ir.importClassicApplication(app)).thenReturn(imported);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> app,
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("cms");
      PipelineDatasourceBackend saved =
          adaptor.putDatasourceBackend(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals("JDBC", saved.getAdapterType());
      assertEquals("cms", saved.getDatasourceId());
      assertEquals(Boolean.TRUE, saved.getConnectionOk());
      assertTrue(saved.getConnectionMessage().contains("cms"), saved.getConnectionMessage());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineIrDocument persisted = cap.getValue();
      assertEquals(PipelineIrDocument.SOURCE_NATIVE, persisted.getSource());
      BackendTankStageIr tank = persisted.findResource("items").getStages().getBackendTank();
      assertTrue(tank.isDatasourceAdapter());
      assertEquals("cms", tank.getDatasourceId());
      assertFalse(tank.isHttpAdapter());
      verify(app, never()).setName(any());
    }
  }

  @Test
  void putDatasourceBackend_rejectsMissingBodyAndUnsafeNames() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "items",
                      (PipelineDatasourceBackend) null));
      assertEquals(400, missing.getResponse().getStatus());
      assertTrue(missing.getMessage().contains("body is required"), missing.getMessage());
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setAdapterType("JDBC");
      body.setDatasourceId("cms");
      WebApplicationException badApp =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "../etc", "items", body));
      assertEquals(400, badApp.getResponse().getStatus());
      WebApplicationException badResource =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "foo/bar", body));
      assertEquals(400, badResource.getResponse().getStatus());
    }
  }

  @Test
  void deleteDatasourceBackend_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> false,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.deleteDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items"));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void deleteDatasourceBackend_noBackendIs404() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(Optional.of(nativeDocWithHttpTank("sys_cmpDocuments", "items")));
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.deleteDatasourceBackend(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "items"));
      assertEquals(404, ex.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void deleteDatasourceBackend_removesDatasourceBinding() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_JDBC);
    tank.setDatasourceId("cms");
    stages.setBackendTank(tank);
    res.setStages(stages);
    doc.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend removed =
          adaptor.deleteDatasourceBackend(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertEquals("cms", removed.getDatasourceId());
      assertTrue(removed.getConnectionMessage().contains("cms"), removed.getConnectionMessage());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      BackendTankStageIr persisted =
          cap.getValue().findResource("items").getStages().getBackendTank();
      assertNull(persisted.getDatasourceId());
      assertFalse(persisted.isDatasourceAdapter());
      assertFalse(persisted.isPresent());
    }
  }

  @Test
  void testDatasourceBackend_reportsNamedOutcomeWithoutPersisting() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelinesAdaptor okAdaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);
    PipelinesAdaptor failingAdaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> "connection refused");

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setDatasourceId("cms");
      PipelineDatasourceBackend ok =
          okAdaptor.testDatasourceBackend(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(Boolean.TRUE, ok.getConnectionOk());
      assertEquals("cms", ok.getDatasourceId());
      assertTrue(ok.getConnectionMessage().contains("cms"), ok.getConnectionMessage());

      PipelineDatasourceBackend failed =
          failingAdaptor.testDatasourceBackend(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items", body);
      assertEquals(Boolean.FALSE, failed.getConnectionOk());
      assertTrue(failed.getConnectionMessage().contains("cms"), failed.getConnectionMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void testDatasourceBackend_rejectsUnknownApp() {
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[0],
            mock(IPSPipelineIrService.class),
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend body = new PipelineDatasourceBackend();
      body.setDatasourceId("cms");
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.testDatasourceBackend(
                      URI.create("http://localhost/"), "missing", "items", body));
      assertEquals(404, ex.getResponse().getStatus());
    }
  }

  @Test
  void isDatasourceAdapterType_acceptsJdbcAndSqlOnly() {
    assertTrue(PipelinesAdaptor.isDatasourceAdapterType("JDBC"));
    assertTrue(PipelinesAdaptor.isDatasourceAdapterType("jdbc"));
    assertTrue(PipelinesAdaptor.isDatasourceAdapterType("SQL"));
    assertFalse(PipelinesAdaptor.isDatasourceAdapterType("HTTP"));
    assertFalse(PipelinesAdaptor.isDatasourceAdapterType("REST"));
    assertFalse(PipelinesAdaptor.isDatasourceAdapterType(null));
    assertFalse(PipelinesAdaptor.isDatasourceAdapterType("  "));
  }

  @Test
  void createApplication_savesBlankAppAndRejectsDuplicate() throws Exception {
    PSApplicationSummary existing = summary(7, "existing_app", "desc", true, "r", false, false);
    PSApplication createdHolder = mock(PSApplication.class);
    AtomicBoolean savedFlag = new AtomicBoolean(false);
    PipelinesAdaptor.ApplicationPersistOps ops =
        new PipelinesAdaptor.ApplicationPersistOps() {
          @Override
          public PSApplication createEmptyApplication() {
            return createdHolder;
          }

          @Override
          public void saveNewApplication(PSApplication app, PSSecurityToken token) {
            savedFlag.set(true);
          }
        };

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {existing},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null,
            ops);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineCreateRequest req = new PipelineCreateRequest();
      req.setName("brand_new_app");
      req.setDescription("Fresh pipeline");
      ApplicationDetail detail =
          adaptor.createApplication(URI.create("http://localhost/"), req);
      assertEquals("brand_new_app", detail.getName());
      assertTrue(savedFlag.get());
      verify(createdHolder).setName("brand_new_app");
      verify(createdHolder).setRequestRoot("brand_new_app");
      verify(createdHolder).setDescription("Fresh pipeline");
      verify(createdHolder).setEnabled(false);

      PipelineCreateRequest dup = new PipelineCreateRequest();
      dup.setName("existing_app");
      WebApplicationException dupEx =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.createApplication(URI.create("http://localhost/"), dup));
      assertEquals(409, dupEx.getResponse().getStatus());
    }
  }

  @Test
  void resourceCrud_copyDeepCopiesStagesAndRejectsDuplicateOrMissing() throws Exception {
    PSApplicationSummary sum = summary(7, "app_one", "desc", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("app_one");
    PipelineResourceIr source = new PipelineResourceIr();
    source.setName("items");
    source.setKind(PipelineResourceIr.KIND_QUERY);
    source.setDescription("source description");
    source.setRequestPage("items");
    PipelineStagesIr stages = new PipelineStagesIr();
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField("sku");
    entry.setBackend("o.SKU");
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mapper.setMappings(new java.util.ArrayList<>(List.of(entry)));
    stages.setMapper(mapper);
    source.setStages(stages);
    doc.getResources().add(source);
    when(ir.load("app_one")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      com.percussion.rest.pipelines.PipelineResourceCopyRequest copyReq =
          new com.percussion.rest.pipelines.PipelineResourceCopyRequest();
      copyReq.setName("itemsCopy");
      copyReq.setDescription("copied description");
      PipelineResourceIr copy =
          adaptor.copyResource(
              URI.create("http://localhost/"), "app_one", "items", copyReq);
      assertEquals("itemsCopy", copy.getName());
      assertEquals("copied description", copy.getDescription());
      assertEquals("itemsCopy", copy.getRequestPage());
      assertEquals(1, copy.getStages().getMapper().getMappings().size());
      assertEquals(2, doc.getResources().size());
      verify(ir).save(doc);

      // Mutating the copy must not mutate the source resource.
      copy.getStages().getMapper().getMappings().get(0).setDocumentField("changed");
      assertEquals("sku", source.getStages().getMapper().getMappings().get(0).getDocumentField());

      // Duplicate target name → 409; missing source → 404; null body → 400.
      com.percussion.rest.pipelines.PipelineResourceCopyRequest dupReq =
          new com.percussion.rest.pipelines.PipelineResourceCopyRequest();
      dupReq.setName("items");
      WebApplicationException dup =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.copyResource(
                      URI.create("http://localhost/"), "app_one", "items", dupReq));
      assertEquals(409, dup.getResponse().getStatus());

      com.percussion.rest.pipelines.PipelineResourceCopyRequest freshReq =
          new com.percussion.rest.pipelines.PipelineResourceCopyRequest();
      freshReq.setName("freshCopy");
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.copyResource(
                      URI.create("http://localhost/"), "app_one", "missing", freshReq));
      assertEquals(404, missing.getResponse().getStatus());

      WebApplicationException nullBody =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.copyResource(
                      URI.create("http://localhost/"), "app_one", "items", null));
      assertEquals(400, nullBody.getResponse().getStatus());
    }
  }

  @Test
  void createResource_bootstrapsFromJsonSchemaAndSampleJson() throws Exception {
    PSApplicationSummary sum = summary(7, "app_one", "desc", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("app_one"))
        .thenAnswer(invocation -> {
          PipelineIrDocument fresh = new PipelineIrDocument();
          fresh.setSource(PipelineIrDocument.SOURCE_NATIVE);
          fresh.getApp().setName("app_one");
          return Optional.of(fresh);
        });
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResourceRequest schemaReq = new PipelineResourceRequest();
      schemaReq.setName("schemaBoot");
      schemaReq.setBootstrapMode("JSON_SCHEMA");
      schemaReq.setBootstrapDocument(
          "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"integer\"}}}");
      PipelineResourceIr schemaRes =
          adaptor.createResource(URI.create("http://localhost/"), "app_one", schemaReq);
      PageTankStageIr schemaTank = schemaRes.getStages().getPageTank();
      assertNotNull(schemaTank);
      assertTrue(schemaTank.isPresent());
      assertTrue(schemaTank.isJsonSchemaEnabled());
      assertTrue(schemaTank.getJsonSchema().contains("\"integer\""), schemaTank.getJsonSchema());

      PipelineResourceRequest sampleReq = new PipelineResourceRequest();
      sampleReq.setName("sampleBoot");
      sampleReq.setBootstrapMode("SAMPLE_JSON");
      sampleReq.setBootstrapDocument("{\"id\":1,\"name\":\"Widget\"}");
      PipelineResourceIr sampleRes =
          adaptor.createResource(URI.create("http://localhost/"), "app_one", sampleReq);
      PageTankStageIr sampleTank = sampleRes.getStages().getPageTank();
      assertNotNull(sampleTank);
      assertTrue(sampleTank.isJsonSchemaEnabled());
      Map<String, Object> inferred =
          com.percussion.services.pipeline.PSPipelineJsonSchemaValidator.parseSchema(
              sampleTank.getJsonSchema());
      assertEquals("object", inferred.get("type"));

      PipelineResourceRequest badMode = new PipelineResourceRequest();
      badMode.setName("badMode");
      badMode.setBootstrapMode("YAML");
      WebApplicationException unknown =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResource(
                      URI.create("http://localhost/"), "app_one", badMode));
      assertEquals(400, unknown.getResponse().getStatus());

      PipelineResourceRequest badDoc = new PipelineResourceRequest();
      badDoc.setName("badDoc");
      badDoc.setBootstrapMode("SAMPLE_JSON");
      badDoc.setBootstrapDocument("{broken");
      WebApplicationException malformed =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResource(
                      URI.create("http://localhost/"), "app_one", badDoc));
      assertEquals(400, malformed.getResponse().getStatus());

      PipelineResourceRequest blankDoc = new PipelineResourceRequest();
      blankDoc.setName("blankDoc");
      blankDoc.setBootstrapMode("JSON_SCHEMA");
      blankDoc.setBootstrapDocument(" ");
      WebApplicationException missingDoc =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResource(
                      URI.create("http://localhost/"), "app_one", blankDoc));
      assertEquals(400, missingDoc.getResponse().getStatus());

      PipelineResourceRequest binaryReq = new PipelineResourceRequest();
      binaryReq.setName("binBoot");
      binaryReq.setKind("BINARY");
      binaryReq.setBootstrapMode("JSON_SCHEMA");
      binaryReq.setBootstrapDocument("{\"type\":\"object\"}");
      WebApplicationException binary =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResource(
                      URI.create("http://localhost/"), "app_one", binaryReq));
      assertEquals(400, binary.getResponse().getStatus());
    }
  }

  @Test
  void resourceCrud_createRenameAndDeleteNativeResources() throws Exception {
    PSApplicationSummary sum = summary(7, "app_one", "desc", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("app_one");
    when(ir.load("app_one")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);

      PipelineResourceRequest createReq = new PipelineResourceRequest();
      createReq.setName("items");
      createReq.setKind("QUERY");
      createReq.setDescription("Item list");
      PipelineResourceIr created =
          adaptor.createResource(URI.create("http://localhost/"), "app_one", createReq);
      assertEquals("items", created.getName());
      assertEquals("QUERY", created.getKind());

      PipelineResourceRequest renameReq = new PipelineResourceRequest();
      renameReq.setName("items_v2");
      renameReq.setKind("UPDATE");
      PipelineResourceIr updated =
          adaptor.updateResource(URI.create("http://localhost/"), "app_one", "items", renameReq);
      assertEquals("items_v2", updated.getName());
      assertEquals("UPDATE", updated.getKind());

      assertTrue(adaptor.deleteResource(URI.create("http://localhost/"), "app_one", "items_v2"));
      assertFalse(adaptor.deleteResource(URI.create("http://localhost/"), "app_one", "items_v2"));
      verify(ir, org.mockito.Mockito.times(3)).save(doc);
    }
  }

  @Test
  void putPager_persistsLimitsAndSortColumns_andReadsBack() throws Exception {
    PSApplicationSummary sum = summary(7, "app_one", "desc", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("app_one");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    doc.getResources().add(res);
    when(ir.load("app_one")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);

      PipelinePager body = new PipelinePager();
      body.setPresent(true);
      body.setMaxRowsPerPage(25);
      body.setMaxPages(10);
      body.setMaxPageLinks(5);
      PipelinePagerSort sort = new PipelinePagerSort();
      sort.setColumn("ITEMS.NAME");
      sort.setAscending(false);
      body.setSort(List.of(sort));

      PipelinePager saved =
          adaptor.putPager(URI.create("http://localhost/"), "app_one", "items", body);
      assertTrue(saved.isPresent());
      assertEquals(25, saved.getMaxRowsPerPage());
      assertEquals(1, saved.getSort().size());
      assertEquals("ITEMS.NAME", saved.getSort().get(0).getColumn());
      assertFalse(saved.getSort().get(0).isAscending());

      PipelinePager loaded =
          adaptor.getPager(URI.create("http://localhost/"), "app_one", "items");
      assertEquals(25, loaded.getMaxRowsPerPage());
      assertEquals(1, loaded.getSort().size());
      assertEquals("ITEMS.NAME", loaded.getSort().get(0).getColumn());

      // Clearing sort on native pager must persist empty sort without classic fallback.
      body.setSort(List.of());
      adaptor.putPager(URI.create("http://localhost/"), "app_one", "items", body);
      PipelinePager cleared =
          adaptor.getPager(URI.create("http://localhost/"), "app_one", "items");
      assertTrue(cleared.getSort().isEmpty());
    }
  }

  @Test
  void putCacheConfig_persistsOnQueryAndRejectsUpdateResource() throws Exception {
    PSApplicationSummary sum = summary(7, "app_one", "desc", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("app_one");
    PipelineResourceIr queryRes = new PipelineResourceIr();
    queryRes.setName("items");
    queryRes.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineResourceIr updateRes = new PipelineResourceIr();
    updateRes.setName("mutate");
    updateRes.setKind(PipelineResourceIr.KIND_UPDATE);
    doc.getResources().add(queryRes);
    doc.getResources().add(updateRes);
    when(ir.load("app_one")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);

      PipelineCacheConfig cfg = new PipelineCacheConfig();
      cfg.setEnabled(true);
      cfg.setAdditionalKeys(List.of("PSXUserContext/User/Name"));
      cfg.setDependencies(List.of("otherApp/otherRes"));

      PipelineCacheConfig saved =
          adaptor.putCacheConfig(URI.create("http://localhost/"), "app_one", "items", cfg);
      assertTrue(saved.isPresent());
      assertTrue(saved.isEnabled());
      assertEquals(List.of("PSXUserContext/User/Name"), saved.getAdditionalKeys());
      assertEquals(List.of("otherApp/otherRes"), saved.getDependencies());

      PipelineCacheConfig loaded =
          adaptor.getCacheConfig(URI.create("http://localhost/"), "app_one", "items");
      assertTrue(loaded.isEnabled());
      assertEquals(List.of("otherApp/otherRes"), loaded.getDependencies());

      WebApplicationException badKind =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putCacheConfig(
                      URI.create("http://localhost/"), "app_one", "mutate", cfg));
      assertEquals(400, badKind.getResponse().getStatus());
    }
  }

  @Test
  void getCacheConfig_classicQueryPipeMapsCacheSettings() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());

    PSResourceCacheSettings settings = new PSResourceCacheSettings();
    settings.setIsCachingEnabled(true);
    PSUserContext namedKey = mock(PSUserContext.class);
    when(namedKey.getValueDisplayText()).thenReturn("  PSXUserContext/User/Name  ");
    PSUserContext blankKey = mock(PSUserContext.class);
    when(blankKey.getValueDisplayText()).thenReturn("   ");
    settings.setAdditionalKeys(List.of(namedKey, blankKey).iterator());
    settings.setDependencies(List.of(" otherApp/otherRes ").iterator());
    PSQueryPipe pipe = mock(PSQueryPipe.class);
    when(pipe.getCacheSettings()).thenReturn(settings);
    PSDataSet ds = mock(PSDataSet.class);
    when(ds.getName()).thenReturn("items");
    when(ds.getPipe()).thenReturn(pipe);
    PSCollection dataSets = new PSCollection(PSDataSet.class);
    dataSets.add(ds);
    PSApplication app = mock(PSApplication.class);
    when(app.getDataSets()).thenReturn(dataSets);

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> app,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineCacheConfig cfg =
          adaptor.getCacheConfig(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(cfg);
      assertTrue(cfg.isPresent());
      assertTrue(cfg.isEnabled());
      assertEquals(List.of("PSXUserContext/User/Name"), cfg.getAdditionalKeys());
      assertEquals(List.of("otherApp/otherRes"), cfg.getDependencies());
    }
  }

  @Test
  void getCacheConfig_unknownAppOrAbsentResourceReturnsNull() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.empty());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.getCacheConfig(URI.create("http://localhost/"), "missing", "items"));
      assertNull(
          adaptor.getCacheConfig(URI.create("http://localhost/"), "sys_cmpDocuments", "items"));
    }
  }

  @Test
  void getCacheConfig_nativeResourceWithoutCacheReturnsAbsent() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    res.setStages(new PipelineStagesIr());
    doc.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));

    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> ir,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true),
            null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineCacheConfig cfg =
          adaptor.getCacheConfig(URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertNotNull(cfg);
      assertFalse(cfg.isPresent());
    }
  }

  // ---- Auxiliary-file bundle export/import (issue #8192) ----

  private static final class FakeBundleIo implements PipelinesAdaptor.ApplicationBundleIo {
    Map<String, byte[]> readResult = Map.of();
    Map<String, byte[]> staged;
    String stagedRoot;
    int stageCalls;
    boolean rolledBack;
    boolean dirExists;

    @Override
    public Map<String, byte[]> readBundleFiles(String appName, String appRoot, PSSecurityToken tok) {
      return readResult;
    }

    @Override
    public boolean directoryExists(String requestRoot) {
      return dirExists;
    }

    @Override
    public PipelinesAdaptor.StagedBundleFiles stageBundleFiles(
        String requestRoot, Map<String, byte[]> files) {
      stagedRoot = requestRoot;
      staged = files;
      stageCalls++;
      return () -> rolledBack = true;
    }
  }

  private static PipelinesAdaptor bundleAdaptor(
      PSApplicationSummary[] sums,
      java.util.function.BiFunction<String, PSSecurityToken, PSApplication> loader,
      PipelinesAdaptor.ApplicationPersistOps persistOps,
      PipelinesAdaptor.ApplicationBundleIo bundleIo) {
    return new PipelinesAdaptor(
        tok -> sums,
        () -> mock(IPSPipelineRuntimeService.class),
        () -> mock(IPSPipelineIrService.class),
        loader,
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        persistOps,
        bundleIo);
  }

  private static byte[] bundleZip(String designXml, Map<String, byte[]> files) {
    return PipelineBundleZip.buildBundle(designXml, files);
  }

  private static byte[] utf8(String text) {
    return text.getBytes(StandardCharsets.UTF_8);
  }

  @Test
  void exportBundle_requiresAdmin() {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[] {sum},
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.exportBundle(
                      URI.create("http://localhost/services/"), "sys_cmpDocuments"));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void exportBundle_unknownReturnsNull() {
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> mock(PSApplication.class), null,
            new FakeBundleIo());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(adaptor.exportBundle(URI.create("http://localhost/services/"), "missing"));
    }
  }

  @Test
  void exportBundle_hiddenIs400() {
    PSApplicationSummary sum = summary(7, "hidden_app", "docs", true, "r", false, true);
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> mock(PSApplication.class),
            null, new FakeBundleIo());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.exportBundle(URI.create("http://localhost/services/"), "hidden_app"));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void exportBundle_returnsZipWithDesignAndFiles() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_bundle", "docs", true, "sys_bundle", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.toXml())
        .thenReturn(
            com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument(
                new java.io.StringReader(MINIMAL_APP_XML), false));
    FakeBundleIo io = new FakeBundleIo();
    Map<String, byte[]> files = new LinkedHashMap<>();
    files.put("main.xsl", utf8("xsl"));
    files.put("dtd/app.dtd", utf8("dtd"));
    io.readResult = files;
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationBundleExport exported =
          adaptor.exportBundle(URI.create("http://localhost/services/"), "sys_bundle");
      assertNotNull(exported);
      assertEquals("sys_bundle", exported.getName());
      assertNotNull(exported.getZipBytes());
      PipelineBundleZip.ParsedBundle parsed =
          PipelineBundleZip.parseBundle(exported.getZipBytes());
      assertTrue(parsed.designXml().contains("PSXApplication"));
      assertEquals(2, parsed.files().size());
      assertArrayEquals(utf8("xsl"), parsed.files().get("main.xsl"));
      assertArrayEquals(utf8("dtd"), parsed.files().get("dtd/app.dtd"));
    }
  }

  @Test
  void exportBundle_blankAppRootIsDesignOnly() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_bundle", "docs", true, "", false, false);
    PSApplication app = mock(PSApplication.class);
    when(app.toXml())
        .thenReturn(
            com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument(
                new java.io.StringReader(MINIMAL_APP_XML), false));
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[] {sum}, (name, tok) -> app, null,
            new FakeBundleIo());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationBundleExport exported =
          adaptor.exportBundle(URI.create("http://localhost/services/"), "sys_bundle");
      assertNotNull(exported);
      PipelineBundleZip.ParsedBundle parsed =
          PipelineBundleZip.parseBundle(exported.getZipBytes());
      assertTrue(parsed.files().isEmpty());
    }
  }

  @Test
  void importBundle_requiresAdmin() {
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of());
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> false,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, true));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(
                      URI.create("http://localhost/services/"), zip, null));
      assertEquals(403, ex.getResponse().getStatus());
    }
  }

  @Test
  void importBundle_invalidZipIs400() {
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null,
            new FakeBundleIo());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(
                      URI.create("http://localhost/services/"), new byte[] {1, 2, 3}, null));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void importBundle_traversalEntryIs400WithoutStaging() {
    byte[] zip;
    try (java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        java.util.zip.ZipOutputStream zos =
            new java.util.zip.ZipOutputStream(out, StandardCharsets.UTF_8)) {
      zos.putNextEntry(new java.util.zip.ZipEntry("application.xml"));
      zos.write(utf8(MINIMAL_APP_XML));
      zos.closeEntry();
      zos.putNextEntry(new java.util.zip.ZipEntry("files/../../evil.xsl"));
      zos.write(utf8("evil"));
      zos.closeEntry();
      zos.finish();
      zip = out.toByteArray();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(0, io.stageCalls, "unsafe bundle must never reach staging");
    }
  }

  @Test
  void importBundle_stagesFilesThenSaves() throws Exception {
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of("main.xsl", utf8("xsl")));
    boolean[] persisted = {false};
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        new PipelinesAdaptor.ApplicationPersistOps() {
          @Override
          public void saveNewApplication(PSApplication app, PSSecurityToken token) {
            persisted[0] = true;
          }
        };
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, persistOps, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail detail =
          adaptor.importBundle(URI.create("http://localhost/services/"), zip, null);
      assertNotNull(detail);
      assertEquals("pw_import_probe", detail.getName());
      assertTrue(persisted[0]);
      assertEquals(1, io.stageCalls);
      assertEquals("pw_import_probe", io.stagedRoot);
      assertEquals(1, io.staged.size());
      assertArrayEquals(utf8("xsl"), io.staged.get("main.xsl"));
      assertFalse(io.rolledBack);
    }
  }

  @Test
  void importBundle_nameOverrideRenamesDesignAndRequestRoot() throws Exception {
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of("main.xsl", utf8("xsl")));
    ArgumentCaptor<PSApplication> saved = ArgumentCaptor.forClass(PSApplication.class);
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, persistOps, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail detail =
          adaptor.importBundle(URI.create("http://localhost/services/"), zip, "pw_clone_probe");
      assertEquals("pw_clone_probe", detail.getName());
      verify(persistOps).saveNewApplication(saved.capture(), any());
      assertEquals("pw_clone_probe", saved.getValue().getName());
      assertEquals("pw_clone_probe", saved.getValue().getRequestRoot());
      assertEquals("pw_clone_probe", io.stagedRoot);
    }
  }

  @Test
  void importBundle_duplicateNameIs409WithoutStaging() {
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of("main.xsl", utf8("xsl")));
    PSApplicationSummary existing =
        summary(9914, "pw_import_probe", "docs", true, "r", false, false);
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(
            new PSApplicationSummary[] {existing}, (name, tok) -> null, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(409, ex.getResponse().getStatus());
      assertEquals(0, io.stageCalls, "duplicate must not stage files");
    }
  }

  @Test
  void importBundle_missingDesignFileIs400AndRollsBackStagedFiles() {
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of("main.xsl", utf8("xsl")));
    PSApplicationSummary partial =
        summary(9915, "pw_import_probe", "docs", true, "r", false, false);
    boolean[] deleted = {false};
    boolean[] persisted = {false};
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        new PipelinesAdaptor.ApplicationPersistOps() {
          @Override
          public void saveNewApplication(PSApplication app, PSSecurityToken token)
              throws Exception {
            // The object store adds the catalog row, then server init fails on the fresh
            // application directory: mark the row present before throwing so rollback
            // has something to delete.
            persisted[0] = true;
            throw new IllegalStateException(
                "Failed to import pipeline application",
                new IllegalArgumentException("file does not exist: blank.dtd"));
          }

          @Override
          public void deleteApplication(String name, PSSecurityToken token) {
            deleted[0] = true;
          }
        };
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        new PipelinesAdaptor(
            tok ->
                persisted[0]
                    ? new PSApplicationSummary[] {partial}
                    : new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> mock(IPSPipelineIrService.class),
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null,
            persistOps,
            io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("pw_import_probe"), ex.getMessage());
      assertTrue(ex.getMessage().contains("not present in the bundle"), ex.getMessage());
      assertTrue(io.rolledBack, "staged files must be rolled back");
      assertTrue(deleted[0], "partial catalog row must be rolled back");
    }
  }

  @Test
  void importBundle_designOnlyBundleWithoutRequestRootSkipsStaging() throws Exception {
    // An empty request root is unused (and unvalidated) when the bundle carries no files.
    String noRootXml =
        "<PSXApplication id=\"9914\" version=\"2.0\">"
            + "<name>pw_noroot_probe</name>"
            + "<requestRoot></requestRoot>"
            + "</PSXApplication>";
    byte[] zip = bundleZip(noRootXml, Map.of());
    boolean[] persisted = {false};
    PipelinesAdaptor.ApplicationPersistOps persistOps =
        new PipelinesAdaptor.ApplicationPersistOps() {
          @Override
          public void saveNewApplication(PSApplication app, PSSecurityToken token) {
            persisted[0] = true;
          }
        };
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, persistOps, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      ApplicationDetail detail =
          adaptor.importBundle(URI.create("http://localhost/services/"), zip, null);
      assertNotNull(detail);
      assertEquals("pw_noroot_probe", detail.getName());
      assertTrue(persisted[0]);
      assertEquals(0, io.stageCalls, "design-only bundle must skip staging");
    }
  }

  @Test
  void importBundle_unsafeRequestRootWithFilesIs400WithoutStaging() {
    String evilXml =
        MINIMAL_APP_XML.replace(
            "<requestRoot>pw_import_probe</requestRoot>", "<requestRoot>../evil</requestRoot>");
    byte[] zip = bundleZip(evilXml, Map.of("main.xsl", utf8("xsl")));
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(0, io.stageCalls, "unsafe request root must never reach staging");
    }
  }

  @Test
  void importBundle_dotRequestRootWithFilesIs400WithoutStaging() {
    String dotXml =
        MINIMAL_APP_XML.replace(
            "<requestRoot>pw_import_probe</requestRoot>", "<requestRoot>.</requestRoot>");
    byte[] zip = bundleZip(dotXml, Map.of("main.xsl", utf8("xsl")));
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(400, ex.getResponse().getStatus());
      assertEquals(0, io.stageCalls, "dot request root must never reach staging");
    }
  }

  @Test
  void importBundle_requestRootCollisionIs409WithoutStaging() {
    // Another catalog application already owns the request-root directory.
    PSApplicationSummary other = summary(7, "other_app", "docs", true, "pw_import_probe", false, false);
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of("main.xsl", utf8("xsl")));
    FakeBundleIo io = new FakeBundleIo();
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[] {other}, (name, tok) -> null, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(409, ex.getResponse().getStatus());
      assertEquals(0, io.stageCalls, "colliding request root must never reach staging");
    }
  }

  @Test
  void importBundle_existingDirectoryIs409WithoutStaging() {
    byte[] zip = bundleZip(MINIMAL_APP_XML, Map.of("main.xsl", utf8("xsl")));
    FakeBundleIo io = new FakeBundleIo();
    io.dirExists = true;
    PipelinesAdaptor adaptor =
        bundleAdaptor(new PSApplicationSummary[0], (name, tok) -> null, null, io);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.importBundle(URI.create("http://localhost/services/"), zip, null));
      assertEquals(409, ex.getResponse().getStatus());
      assertEquals(0, io.stageCalls, "existing directory must never reach staging");
    }
  }

  @Test
  void assertRequestRootUnique_conflictIs409CaseInsensitive() {
    PSApplicationSummary sum = summary(7, "OtherApp", "docs", true, "shared_root", false, false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                PipelinesAdaptor.assertRequestRootUnique(
                    "SHARED_ROOT", new PSApplicationSummary[] {sum}));
    assertEquals(409, ex.getResponse().getStatus());
    PipelinesAdaptor.assertRequestRootUnique("fresh_root", new PSApplicationSummary[] {sum});
    PipelinesAdaptor.assertRequestRootUnique("fresh_root", null);
  }

  // ---- #8352: catalog pickers, live DB introspection, Guess auto-mapping, unique-index keys ----

  private static PipelinesAdaptor metadataAdaptor(
      IPSPipelineIrService ir,
      PipelinesAdaptor.TableMetadataReader reader,
      Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource> catalog) {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    return new PipelinesAdaptor(
        tok -> new PSApplicationSummary[] {sum},
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        (name, tok) -> mock(PSApplication.class),
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, true),
        null,
        null,
        () -> catalog,
        cmsName -> null,
        null,
        reader);
  }

  private static Map<String, DatabaseExplorerAdaptor.ConfiguredDatasource> cmsCatalog() {
    return Map.of(
        "cms", new DatabaseExplorerAdaptor.ConfiguredDatasource("cms", "cms", "repository", true));
  }

  private static PipelineIrDocument docWithResource(PipelineResourceIr resource) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName("sys_cmpDocuments");
    if (resource != null) {
      doc.getResources().add(resource);
    }
    return doc;
  }

  private static PipelineResourceIr sqlTankResource(
      String name, String kind, String datasourceId, List<String> mapperColumns) {
    PipelineResourceIr resource = new PipelineResourceIr();
    resource.setName(name);
    resource.setKind(kind);
    if (datasourceId != null) {
      BackendTankStageIr tank = new BackendTankStageIr();
      tank.setPresent(true);
      tank.setAdapterType(BackendTankStageIr.ADAPTER_SQL);
      tank.setDatasourceId(datasourceId);
      BackendTableRefIr ref = new BackendTableRefIr();
      ref.setAlias("o");
      ref.setTable("ORDERS");
      tank.setTables(new ArrayList<>(List.of(ref)));
      resource.getStages().setBackendTank(tank);
    }
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    List<MappingEntryIr> entries = new ArrayList<>();
    for (String col : mapperColumns) {
      MappingEntryIr entry = new MappingEntryIr();
      entry.setDocumentField(col.toLowerCase(Locale.ROOT));
      entry.setBackend("o." + col);
      entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
      entries.add(entry);
    }
    mapper.setMappings(entries);
    resource.getStages().setMapper(mapper);
    return resource;
  }

  @Test
  void suggestMapperRows_matchesCaseAndSeparatorInsensitiveNames() {
    List<PipelineMapperEntry> rows =
        PipelinesAdaptor.suggestMapperRows(
            List.of("o.ORDER_ID", "o.CUSTOMER_NAME", "o.UNMATCHED_COL", "o.ID"),
            List.of("/root/orderId", "customerName", "id", "orderId"));
    assertEquals(3, rows.size());
    // Full-path document field preserved verbatim; duplicate "orderId" assigned once.
    assertEquals("/root/orderId", rows.get(0).getDocumentField());
    assertEquals("o.ORDER_ID", rows.get(0).getBackend());
    assertEquals("COLUMN", rows.get(0).getBackendKind());
    // customerName matched via bare last-segment normalization.
    assertEquals("customerName", rows.get(1).getDocumentField());
    assertEquals("o.CUSTOMER_NAME", rows.get(1).getBackend());
    assertEquals("id", rows.get(2).getDocumentField());
    assertEquals("o.ID", rows.get(2).getBackend());
    assertEquals("orderid", PipelinesAdaptor.normalizeGuessName("ORDER_ID"));
    assertEquals("orderId", PipelinesAdaptor.toLowerCamelDocumentField("ORDER_ID"));
  }

  @Test
  void guessMapper_derivesBackendColumnsFromLiveMetadataWithoutPersisting() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource("orders", PipelineResourceIr.KIND_QUERY, "cms", List.of("ID")));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              assertEquals("cms", ds);
              assertEquals("ORDERS", table);
              return new PipelinesAdaptor.TableMetadata(
                  List.of("ID", "ORDER_ID", "CUSTOMER_NAME"), List.of(List.of("ID")));
            },
            cmsCatalog());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapperGuessRequest req = new PipelineMapperGuessRequest();
      req.setDocumentFields(List.of("id", "orderId", "customerName"));
      PipelineMapper out =
          adaptor.guessMapper(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", req);
      assertEquals(3, out.getMappings().size());
      assertEquals("o.ID", out.getMappings().get(0).getBackend());
      assertEquals("orderId", out.getMappings().get(1).getDocumentField());
      assertEquals("o.CUSTOMER_NAME", out.getMappings().get(2).getBackend());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void guessMapper_fallsBackToExistingColumnMappingsWhenNoTankBinding() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource("orders", PipelineResourceIr.KIND_QUERY, null, List.of("ORDER_ID")));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              throw new AssertionError("metadata reader must not be called without a tank");
            },
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineMapperGuessRequest req = new PipelineMapperGuessRequest();
      req.setDocumentFields(List.of("orderId"));
      PipelineMapper out =
          adaptor.guessMapper(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", req);
      assertEquals(1, out.getMappings().size());
      assertEquals("o.ORDER_ID", out.getMappings().get(0).getBackend());
    }
  }

  @Test
  void guessMapper_rejectsMissingDocumentFieldsAndMissingResource() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource("orders", PipelineResourceIr.KIND_QUERY, "cms", List.of()));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) ->
                new PipelinesAdaptor.TableMetadata(List.of("ID"), List.of(List.of("ID"))),
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException noDocs =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.guessMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "orders",
                      new PipelineMapperGuessRequest()));
      assertEquals(400, noDocs.getResponse().getStatus());
      WebApplicationException missing =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.guessMapper(
                      URI.create("http://localhost/"),
                      "sys_cmpDocuments",
                      "noSuchResource",
                      new PipelineMapperGuessRequest()));
      assertEquals(404, missing.getResponse().getStatus());
    }
  }

  @Test
  void createResourceFromTable_persistsSqlTankAndStarterMappings() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(docWithResource(null)));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              assertEquals("cms", ds);
              assertEquals("ORDERS", table);
              return new PipelinesAdaptor.TableMetadata(
                  List.of("ID", "ORDER_ID"), List.of(List.of("ID")));
            },
            cmsCatalog());

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResourceFromTableRequest req = new PipelineResourceFromTableRequest();
      req.setName("ordersFromTable");
      req.setDatasourceId("cms");
      req.setTable("ORDERS");
      req.setAlias("o");
      PipelineResourceIr created =
          adaptor.createResourceFromTable(
              URI.create("http://localhost/"), "sys_cmpDocuments", req);
      assertEquals("ordersFromTable", created.getName());
      assertEquals(PipelineResourceIr.KIND_QUERY, created.getKind());
      assertEquals("ordersFromTable", created.getRequestPage());
      ArgumentCaptor<PipelineIrDocument> cap = ArgumentCaptor.forClass(PipelineIrDocument.class);
      verify(ir).save(cap.capture());
      PipelineResourceIr persisted = cap.getValue().findResource("ordersFromTable");
      assertNotNull(persisted);
      BackendTankStageIr tank = persisted.getStages().getBackendTank();
      assertTrue(tank.isDatasourceAdapter());
      assertEquals(BackendTankStageIr.ADAPTER_SQL, tank.getAdapterType());
      assertEquals("cms", tank.getDatasourceId());
      assertEquals(1, tank.getTables().size());
      assertEquals("o", tank.getTables().get(0).getAlias());
      assertEquals("ORDERS", tank.getTables().get(0).getTable());
      assertTrue(tank.getJoins().isEmpty());
      MapperStageIr mapper = persisted.getStages().getMapper();
      assertEquals(2, mapper.getMappings().size());
      assertEquals("id", mapper.getMappings().get(0).getDocumentField());
      assertEquals("o.ID", mapper.getMappings().get(0).getBackend());
      assertEquals(MappingEntryIr.BACKEND_KIND_COLUMN, mapper.getMappings().get(0).getBackendKind());
      assertEquals("orderId", mapper.getMappings().get(1).getDocumentField());
      assertEquals("o.ORDER_ID", mapper.getMappings().get(1).getBackend());
    }
  }

  @Test
  void createResourceFromTable_rejectsDuplicatesBadInputAndUnknownTable() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.load("sys_cmpDocuments"))
        .thenReturn(
            Optional.of(
                docWithResource(sqlTankResource("dup", PipelineResourceIr.KIND_QUERY, null, List.of("ID")))));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) ->
                "MISSING".equals(table)
                    ? null
                    : new PipelinesAdaptor.TableMetadata(List.of("ID"), List.of(List.of("ID"))),
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineResourceFromTableRequest req = new PipelineResourceFromTableRequest();
      req.setName("dup");
      req.setDatasourceId("cms");
      req.setTable("ORDERS");
      WebApplicationException dup =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResourceFromTable(
                      URI.create("http://localhost/"), "sys_cmpDocuments", req));
      assertEquals(409, dup.getResponse().getStatus());

      req.setName("fresh");
      req.setDatasourceId("not_allowed");
      WebApplicationException badDs =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResourceFromTable(
                      URI.create("http://localhost/"), "sys_cmpDocuments", req));
      assertEquals(400, badDs.getResponse().getStatus());

      req.setDatasourceId("cms");
      req.setTable("bad table");
      WebApplicationException badTable =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResourceFromTable(
                      URI.create("http://localhost/"), "sys_cmpDocuments", req));
      assertEquals(400, badTable.getResponse().getStatus());

      req.setTable("MISSING");
      WebApplicationException unknown =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.createResourceFromTable(
                      URI.create("http://localhost/"), "sys_cmpDocuments", req));
      assertEquals(400, unknown.getResponse().getStatus());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_validatesKeyColumnsAgainstUniqueIndexMetadata() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource(
                "orders",
                PipelineResourceIr.KIND_UPDATE,
                "cms",
                List.of("ID", "NAME", "ORDER_ID", "GHOST")));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              assertEquals("cms", ds);
              assertEquals("ORDERS", table);
              return new PipelinesAdaptor.TableMetadata(
                  List.of("ID", "NAME", "ORDER_ID"),
                  List.of(List.of("ID"), List.of("ORDER_ID", "NAME")));
            },
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater single = new PipelineUpdater();
      single.setAllowInsert(Boolean.TRUE);
      single.setKeyColumns(List.of("ID"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", single);
      assertEquals(List.of("ID"), saved.getKeyColumns());

      PipelineUpdater composite = new PipelineUpdater();
      composite.setAllowUpdate(Boolean.TRUE);
      composite.setKeyColumns(List.of("o.ORDER_ID", "NAME"));
      PipelineUpdater savedComposite =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", composite);
      assertEquals(List.of("o.ORDER_ID", "NAME"), savedComposite.getKeyColumns());

      PipelineUpdater notUnique = new PipelineUpdater();
      notUnique.setAllowUpdate(Boolean.TRUE);
      notUnique.setKeyColumns(List.of("NAME"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", notUnique));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("unique index"), ex.getMessage());
      assertTrue(ex.getMessage().contains("ORDERS"), ex.getMessage());

      PipelineUpdater ghost = new PipelineUpdater();
      ghost.setAllowUpdate(Boolean.TRUE);
      ghost.setKeyColumns(List.of("o.GHOST"));
      WebApplicationException ghostEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", ghost));
      assertEquals(400, ghostEx.getResponse().getStatus());
      assertTrue(ghostEx.getMessage().contains("do not exist in table"), ghostEx.getMessage());
    }
  }

  @Test
  void putUpdater_threePartQualifiedKeyColumnsValidateAgainstUniqueIndex() throws Exception {
    // db.alias.column keys (#8500 scope 3): unique-index grouping must extract the alias segment
    // the same way multi-table key validation does, instead of failing to match the full
    // db.alias prefix against the backend table.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource(
                "orders",
                PipelineResourceIr.KIND_UPDATE,
                "cms",
                List.of("ID", "NAME", "ORDER_ID")));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              assertEquals("cms", ds);
              assertEquals("ORDERS", table);
              return new PipelinesAdaptor.TableMetadata(
                  List.of("ID", "NAME", "ORDER_ID"), List.of(List.of("ID")));
            },
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater threePart = new PipelineUpdater();
      threePart.setAllowUpdate(Boolean.TRUE);
      threePart.setKeyColumns(List.of("cms.o.ID"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", threePart);
      assertEquals(List.of("cms.o.ID"), saved.getKeyColumns());

      PipelineUpdater wrongAlias = new PipelineUpdater();
      wrongAlias.setAllowUpdate(Boolean.TRUE);
      wrongAlias.setKeyColumns(List.of("cms.zzz.ID"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", wrongAlias));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("does not match a backend table"), ex.getMessage());
    }
  }

  @Test
  void putUpdater_nullSingleBackendTableRefFailsClosedWithoutNpe() throws Exception {
    // Defensive parity (#8461): the single-table branch of resolveKeyTable must
    // handle a null BackendTableRefIr the same way the multi-table loop skips it,
    // failing closed with 400 instead of throwing NPE on effectiveTableAlias/getTable.
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineResourceIr resource =
        sqlTankResource("orders", PipelineResourceIr.KIND_UPDATE, "cms", List.of("ID"));
    List<BackendTableRefIr> nullTable = new ArrayList<>();
    nullTable.add(null);
    resource.getStages().getBackendTank().setTables(nullTable);
    PipelineIrDocument doc = docWithResource(resource);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              throw new AssertionError("metadata reader must not run for a null table ref");
            },
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      body.setKeyColumns(List.of("o.ID"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
      assertTrue(ex.getMessage().contains("does not match a backend table"), ex.getMessage());
      verify(ir, never()).save(any());
    }
  }

  @Test
  void putUpdater_metadataNullFailsClosed() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource(
                "orders", PipelineResourceIr.KIND_UPDATE, "cms", List.of("ID")));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(ir, (ds, table, schema) -> null, cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowInsert(Boolean.TRUE);
      body.setKeyColumns(List.of("ID"));
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  adaptor.putUpdater(
                      URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body));
      assertEquals(400, ex.getResponse().getStatus());
    }
  }

  @Test
  void putUpdater_withoutDatasourceBindingSkipsUniqueIndexValidation() throws Exception {
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc =
        docWithResource(
            sqlTankResource(
                "orders", PipelineResourceIr.KIND_UPDATE, null, List.of("ID", "ORDER_ID")));
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        metadataAdaptor(
            ir,
            (ds, table, schema) -> {
              throw new AssertionError("metadata reader must not be called without a binding");
            },
            cmsCatalog());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineUpdater body = new PipelineUpdater();
      body.setAllowUpdate(Boolean.TRUE);
      body.setKeyColumns(List.of("ORDER_ID"));
      PipelineUpdater saved =
          adaptor.putUpdater(
              URI.create("http://localhost/"), "sys_cmpDocuments", "orders", body);
      assertEquals(List.of("ORDER_ID"), saved.getKeyColumns());
    }
  }

  @Test
  void readTableMetadata_h2ReadsOrderedCompositePkAndUniqueIndexes() throws Exception {
    try (Connection conn =
            DriverManager.getConnection("jdbc:h2:mem:pipemeta1;DB_CLOSE_DELAY=-1");
        Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE ORDERS_MT (Z_ID INT NOT NULL, A_CODE VARCHAR(20) NOT NULL,"
              + " B_LABEL VARCHAR(20), C_ALT INT, CONSTRAINT PK_ORDERS_MT PRIMARY KEY"
              + " (A_CODE, Z_ID))");
      st.execute("CREATE UNIQUE INDEX UX_ORDERS_MT_LABEL ON ORDERS_MT (B_LABEL)");
      st.execute("CREATE INDEX IX_ORDERS_MT_ALT ON ORDERS_MT (C_ALT)");
      PipelinesAdaptor.TableMetadata meta =
          PipelinesAdaptor.readTableMetadataFromConnection(
              conn, null, "PUBLIC", "ORDERS_MT");
      assertNotNull(meta);
      assertEquals(List.of("Z_ID", "A_CODE", "B_LABEL", "C_ALT"), meta.columns());
      int pkMatches = 0;
      for (List<String> key : meta.uniqueKeys()) {
        if (key.equals(List.of("A_CODE", "Z_ID"))) {
          pkMatches++;
        }
      }
      assertEquals(
          1,
          pkMatches,
          "PK ordered by KEY_SEQ and deduped against the driver PK index: " + meta.uniqueKeys());
      assertTrue(
          meta.uniqueKeys().contains(List.of("B_LABEL")),
          "unique index column set must be reported: " + meta.uniqueKeys());
      for (List<String> key : meta.uniqueKeys()) {
        assertFalse(key.contains("C_ALT"), "non-unique index must not be a key: " + key);
      }
    }
  }

  @Test
  void readTableMetadata_h2ViewColumnsAndUnknownTable() throws Exception {
    try (Connection conn =
            DriverManager.getConnection("jdbc:h2:mem:pipemeta2;DB_CLOSE_DELAY=-1");
        Statement st = conn.createStatement()) {
      st.execute("CREATE TABLE ORDERS_V (ID INT PRIMARY KEY, CODE VARCHAR(20))");
      st.execute("CREATE VIEW ORDERS_VIEW AS SELECT ID, CODE FROM ORDERS_V");
      assertNull(
          PipelinesAdaptor.readTableMetadataFromConnection(
              conn, null, "PUBLIC", "ORDERS_MISSING"));
      PipelinesAdaptor.TableMetadata view =
          PipelinesAdaptor.readTableMetadataFromConnection(
              conn, null, "PUBLIC", "ORDERS_VIEW");
      assertNotNull(view);
      assertEquals(List.of("ID", "CODE"), view.columns());
      assertTrue(
          view.uniqueKeys().isEmpty(),
          "view exposes no primary key or unique index: " + view.uniqueKeys());
    }
  }

  @Test
  void requireValidSqlJoinType_characterizesSynonymAliasesAndRejections() {
    assertEquals(BackendJoinIr.TYPE_INNER, PipelinesAdaptor.requireValidSqlJoinType(null, 0));
    assertEquals(BackendJoinIr.TYPE_INNER, PipelinesAdaptor.requireValidSqlJoinType("  ", 0));
    for (String token : List.of("INNER", "inner", "InnerJoin", "INNER JOIN", "inner_join")) {
      assertEquals(
          BackendJoinIr.TYPE_INNER, PipelinesAdaptor.requireValidSqlJoinType(token, 0), token);
    }
    for (String token : List.of("LEFT", "leftouter", "LEFT OUTER", "LEFT_OUTER_JOIN")) {
      assertEquals(
          BackendJoinIr.TYPE_LEFT, PipelinesAdaptor.requireValidSqlJoinType(token, 0), token);
    }
    for (String token : List.of("RIGHT", "RIGHTOUTER", "RIGHT OUTER", "right_outer_join")) {
      assertEquals(
          BackendJoinIr.TYPE_RIGHT, PipelinesAdaptor.requireValidSqlJoinType(token, 0), token);
    }
    for (String token : List.of("FULL", "FULLOUTER", "FULL OUTER", "full_outer_join")) {
      assertEquals(
          BackendJoinIr.TYPE_FULL, PipelinesAdaptor.requireValidSqlJoinType(token, 0), token);
    }
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> PipelinesAdaptor.requireValidSqlJoinType("CROSS", 2));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("SQL backend join 3 has an unsupported join type", ex.getMessage());
  }

  @Test
  void fromMapperStageIr_elidesBlankOptionalsAndSkipsNullRows() {
    PipelineMapper empty = PipelinesAdaptor.fromMapperStageIr(null);
    assertEquals(Boolean.FALSE, empty.getAllowEmptyDocReturn());
    assertTrue(empty.getMappings().isEmpty());

    MappingEntryIr elidedIr = new MappingEntryIr();
    elidedIr.setDocumentField("sku");
    elidedIr.setBackend("sku");
    elidedIr.setBackendKind("COLUMN");
    elidedIr.setCondition("   ");
    MappingEntryIr fullIr = new MappingEntryIr();
    fullIr.setDocumentField("price");
    fullIr.setBackend("PAYLOAD.price");
    fullIr.setBackendKind("EXTENSION");
    fullIr.setCondition("qty > 0");
    fullIr.setTransform("prefix");
    fullIr.setTransformArgs(List.of("PRE-"));
    MapperStageIr stage = new MapperStageIr();
    stage.setAllowEmptyDocReturn(true);
    List<MappingEntryIr> mappings = new ArrayList<>();
    mappings.add(null);
    mappings.add(elidedIr);
    mappings.add(fullIr);
    stage.setMappings(mappings);

    PipelineMapper out = PipelinesAdaptor.fromMapperStageIr(stage);
    assertEquals(Boolean.TRUE, out.getAllowEmptyDocReturn());
    assertEquals(2, out.getMappings().size());
    PipelineMapperEntry elided = out.getMappings().get(0);
    assertEquals("sku", elided.getDocumentField());
    assertNull(elided.getCondition());
    assertNull(elided.getTransform());
    assertTrue(elided.getTransformArgs().isEmpty());
    PipelineMapperEntry copied = out.getMappings().get(1);
    assertEquals("qty > 0", copied.getCondition());
    assertEquals("prefix", copied.getTransform());
    assertEquals(List.of("PRE-"), copied.getTransformArgs());
  }

  @Test
  void populateTrustedContext_resolvesCmsItemStatusFromServletAndBodyContentId()
      throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    PipelinesAdaptor adaptor =
        metadataUpdateAdaptor(sum, mock(PipelinesAdaptor.ApplicationPersistOps.class));
    PSRequest psReq = mock(PSRequest.class);
    when(psReq.getParameter("sys_contentid")).thenReturn("42");
    when(psReq.getContentItemStatus("42")).thenReturn(statusDocument(42, 1));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      security.when(PSSecurityFilter::getCurrentRequest).thenReturn(psReq);
      PipelineExecuteRequest req = PipelineExecuteRequest.empty();
      adaptor.populateTrustedContext(req);
      assertEquals("1", req.getCmsItemStatus().get("CONTENTSTATUS.STATEID"));
      assertEquals("42", req.getCmsItemStatus().get("CONTENTSTATUS.CONTENTID"));

      // Servlet param absent: the body params fallback resolves the sys_contentid.
      when(psReq.getParameter("sys_contentid")).thenReturn(null);
      when(psReq.getContentItemStatus("77")).thenReturn(statusDocument(77, 2));
      PipelineExecuteRequest bodyReq = PipelineExecuteRequest.empty();
      bodyReq.setParams(Map.of("contentid", 77));
      adaptor.populateTrustedContext(bodyReq);
      assertEquals("2", bodyReq.getCmsItemStatus().get("CONTENTSTATUS.STATEID"));
      assertEquals("77", bodyReq.getCmsItemStatus().get("CONTENTSTATUS.CONTENTID"));
    }
  }

  private static org.w3c.dom.Document statusDocument(int contentId, int stateId)
      throws Exception {
    String xml =
        "<sys_ContentItemStatus><CONTENTSTATUS CONTENTID=\""
            + contentId
            + "\" STATEID=\""
            + stateId
            + "\"/></sys_ContentItemStatus>";
    return javax.xml.parsers.DocumentBuilderFactory.newInstance()
        .newDocumentBuilder()
        .parse(new java.io.ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
  }

  @Test
  void deleteDatasourceBackend_keepsPresentWhenTablesRemainAndPreservesSqlMarker()
      throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);
    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.getApp().setName("sys_cmpDocuments");
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    tank.setAdapterType(BackendTankStageIr.ADAPTER_SQL);
    tank.setDatasourceId("cms");
    BackendTableRefIr table = new BackendTableRefIr();
    table.setTable("T1");
    table.setAlias("A");
    tank.setTables(new ArrayList<>(List.of(table)));
    stages.setBackendTank(tank);
    res.setStages(stages);
    doc.getResources().add(res);
    when(ir.load("sys_cmpDocuments")).thenReturn(Optional.of(doc));
    PipelinesAdaptor adaptor =
        datasourceAdaptor(
            new PSApplicationSummary[] {sum},
            ir,
            (name, tok) -> mock(PSApplication.class),
            () -> true,
            catalogOf("cms", "cms"),
            name -> null);

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      PipelineDatasourceBackend removed =
          adaptor.deleteDatasourceBackend(
              URI.create("http://localhost/"), "sys_cmpDocuments", "items");
      assertEquals("cms", removed.getDatasourceId());
      assertNull(tank.getDatasourceId());
      assertEquals(BackendTankStageIr.ADAPTER_SQL, tank.getAdapterType());
      assertTrue(tank.isPresent());
      assertEquals(1, tank.getTables().size());
      verify(ir).save(doc);
    }
  }

  private static PipelinesAdaptor metadataUpdateAdaptor(
      PSApplicationSummary sum, PipelinesAdaptor.ApplicationPersistOps persistOps) {
    return new PipelinesAdaptor(
        tok -> new PSApplicationSummary[] {sum},
        () -> mock(IPSPipelineRuntimeService.class),
        () -> mock(IPSPipelineIrService.class),
        (name, tok) -> mock(PSApplication.class),
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        persistOps);
  }

  private static void assertMetadataUpdateFailure(
      PSApplicationSummary sum, Exception thrown, int expectedStatus) throws Exception {
    PipelinesAdaptor.ApplicationPersistOps ops =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(thrown)
        .when(ops)
        .saveApplicationMetadata(anyString(), any(), any(), any());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () ->
                  metadataUpdateAdaptor(sum, ops)
                      .updateApplicationMetadata(
                          URI.create("http://localhost/"),
                          "sys_cmpDocuments",
                          new PipelineApplicationUpdateRequest()));
      assertEquals(expectedStatus, ex.getResponse().getStatus());
    }
  }

  @Test
  void updateApplicationMetadata_characterizesFailureMapping() throws Exception {
    PSApplicationSummary sum = summary(7, "sys_cmpDocuments", "docs", true, "r", false, false);

    PipelinesAdaptor.ApplicationPersistOps missingOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(new com.percussion.error.PSNotFoundException("gone"))
        .when(missingOps)
        .saveApplicationMetadata(anyString(), any(), any(), any());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      assertNull(
          metadataUpdateAdaptor(sum, missingOps)
              .updateApplicationMetadata(
                  URI.create("http://localhost/"),
                  "sys_cmpDocuments",
                  new PipelineApplicationUpdateRequest()));
    }

    assertMetadataUpdateFailure(
        sum, new com.percussion.error.PSNonUniqueException(1, "dup"), 409);
    assertMetadataUpdateFailure(
        sum, new com.percussion.design.objectstore.PSLockedException(1, "sys_cmpDocuments"), 409);
    assertMetadataUpdateFailure(
        sum, new com.percussion.error.PSNotLockedException(1, "sys_cmpDocuments"), 409);
    assertMetadataUpdateFailure(
        sum, new com.percussion.design.objectstore.PSSystemValidationException(1, "bad"), 400);
    assertMetadataUpdateFailure(
        sum,
        new com.percussion.security.PSAuthorizationException("update", "sys_cmpDocuments", "s"),
        403);
    assertMetadataUpdateFailure(
        sum,
        new Exception("wrapped", new com.percussion.error.PSNonUniqueException(1, "dup")),
        409);
    assertMetadataUpdateFailure(sum, new WebApplicationException("teapot", 418), 418);

    PipelinesAdaptor.ApplicationPersistOps runtimeOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    org.mockito.Mockito.doThrow(new IllegalStateException("boom"))
        .when(runtimeOps)
        .saveApplicationMetadata(anyString(), any(), any(), any());
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      IllegalStateException ex =
          assertThrows(
              IllegalStateException.class,
              () ->
                  metadataUpdateAdaptor(sum, runtimeOps)
                      .updateApplicationMetadata(
                          URI.create("http://localhost/"),
                          "sys_cmpDocuments",
                          new PipelineApplicationUpdateRequest()));
      assertEquals("boom", ex.getMessage());
    }
  }

  private static PipelinesAdaptor.ApplicationPersistOps failingSaveOps(
      List<String> apps, Exception saveFailure) {
    PSApplication holder = mock(PSApplication.class);
    when(holder.getName()).thenReturn("native_app");
    return new PipelinesAdaptor.ApplicationPersistOps() {
      @Override
      public PSApplication createEmptyApplication() {
        return holder;
      }

      @Override
      public void saveNewApplication(PSApplication app, PSSecurityToken token) throws Exception {
        apps.add("native_app");
        throw saveFailure;
      }

      @Override
      public void deleteApplication(String name, PSSecurityToken token) {
        apps.removeIf(a -> a.equalsIgnoreCase(name));
      }
    };
  }

  private static PipelinesAdaptor importNativeIrAdaptorWithOps(
      IPSPipelineIrService ir, List<String> apps, PipelinesAdaptor.ApplicationPersistOps ops) {
    return new PipelinesAdaptor(
        tok ->
            apps.stream()
                .map(
                    appName ->
                        summary(
                            7 + apps.indexOf(appName), appName, "desc", true, "r", false, false))
                .toArray(PSApplicationSummary[]::new),
        () -> mock(IPSPipelineRuntimeService.class),
        () -> ir,
        (name, tok) -> null,
        () -> true,
        noopLifecycle(),
        (name, tok) -> detailNamed(name, false),
        null,
        ops);
  }

  @Test
  void importNativeIr_characterizesFailureMapping() throws Exception {
    IPSPipelineIrService existingIr = mock(IPSPipelineIrService.class);
    when(existingIr.fromJson(anyString())).thenAnswer(inv -> nativeIrImportDoc("native_app"));
    when(existingIr.exists("native_app")).thenReturn(true);
    PipelinesAdaptor.ApplicationPersistOps unusedOps =
        mock(PipelinesAdaptor.ApplicationPersistOps.class);
    PipelinesAdaptor existingAdaptor =
        new PipelinesAdaptor(
            tok -> new PSApplicationSummary[0],
            () -> mock(IPSPipelineRuntimeService.class),
            () -> existingIr,
            (name, tok) -> null,
            () -> true,
            noopLifecycle(),
            (name, tok) -> detailNamed(name, false),
            null,
            unusedOps);
    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException dup =
          assertThrows(
              WebApplicationException.class,
              () ->
                  existingAdaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals(409, dup.getResponse().getStatus());
      assertEquals("Application already exists: native_app", dup.getMessage());
      verify(unusedOps, never()).createEmptyApplication();
    }

    IPSPipelineIrService ir = mock(IPSPipelineIrService.class);
    when(ir.fromJson(anyString())).thenAnswer(inv -> nativeIrImportDoc("native_app"));

    // Validation failure → 400 and the partial shell is rolled back.
    List<String> validationApps = new ArrayList<>(List.of("existing_app"));
    PipelinesAdaptor validationAdaptor =
        importNativeIrAdaptorWithOps(
            ir,
            validationApps,
            failingSaveOps(
                validationApps,
                new com.percussion.design.objectstore.PSSystemValidationException(1, "bad")));
    // Duplicate → 409 and no rollback of the competing row.
    List<String> duplicateApps = new ArrayList<>(List.of("existing_app"));
    PipelinesAdaptor duplicateAdaptor =
        importNativeIrAdaptorWithOps(
            ir,
            duplicateApps,
            failingSaveOps(duplicateApps, new com.percussion.error.PSNonUniqueException(1, "dup")));
    // Authorization → 403 and no rollback.
    List<String> authApps = new ArrayList<>(List.of("existing_app"));
    PipelinesAdaptor authAdaptor =
        importNativeIrAdaptorWithOps(
            ir,
            authApps,
            failingSaveOps(
                authApps,
                new com.percussion.security.PSAuthorizationException(
                    "import", "native_app", "s")));
    // Wrapped PSNonUnique (checked cause) → 409 before rollback (winner preserved).
    List<String> wrappedApps = new ArrayList<>(List.of("existing_app"));
    PipelinesAdaptor wrappedAdaptor =
        importNativeIrAdaptorWithOps(
            ir,
            wrappedApps,
            failingSaveOps(
                wrappedApps,
                new Exception("wrapped", new com.percussion.error.PSNonUniqueException(1, "dup"))));
    // Late runtime failure → rollback and rethrow mapped failure.
    List<String> runtimeApps = new ArrayList<>(List.of("existing_app"));
    PipelinesAdaptor runtimeAdaptor =
        importNativeIrAdaptorWithOps(
            ir,
            runtimeApps,
            failingSaveOps(runtimeApps, new IllegalStateException("boom")));

    try (MockedStatic<PSSecurityFilter> security = mockStatic(PSSecurityFilter.class)) {
      stubCurrentRequest(security);
      WebApplicationException validationEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  validationAdaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals(400, validationEx.getResponse().getStatus());
      assertFalse(validationApps.contains("native_app"));

      WebApplicationException duplicateEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  duplicateAdaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals(409, duplicateEx.getResponse().getStatus());
      assertTrue(duplicateApps.contains("native_app"));

      WebApplicationException authEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  authAdaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals(403, authEx.getResponse().getStatus());
      assertTrue(authApps.contains("native_app"));

      WebApplicationException wrappedEx =
          assertThrows(
              WebApplicationException.class,
              () ->
                  wrappedAdaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals(409, wrappedEx.getResponse().getStatus());
      assertTrue(wrappedApps.contains("native_app"));

      IllegalStateException runtimeEx =
          assertThrows(
              IllegalStateException.class,
              () ->
                  runtimeAdaptor.importNativeIr(
                      URI.create("http://localhost/"), "{\"irVersion\":\"1.0\"}"));
      assertEquals("boom", runtimeEx.getMessage());
      assertFalse(runtimeApps.contains("native_app"));
    }
  }
}
