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
// REFACTORED: CP-JAVA11
package com.percussion.sitemanage.importer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageCatalogService;
import com.percussion.share.spring.PSSpringWebApplicationContextUtils;
import com.percussion.sitemanage.data.PSPageContent;
import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.data.PSSiteImportCtx;
import com.percussion.sitemanage.error.PSSiteImportException;
import com.percussion.sitemanage.importer.helpers.impl.PSImportHelper;
import com.percussion.sitesummaryservice.service.IPSSiteImportSummaryService;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.web.context.WebApplicationContext;

/**
 * Hermetic tests for {@link PSSiteImportService}. Replaces the legacy Cactus/live-CMS tests: the
 * import URL is served from an ephemeral loopback {@link HttpServer} and page catalog / page DAO /
 * Spring context collaborators are mocked.
 */
class PSSiteImportServiceTest {

  private static final String USER_AGENT = "PercussionImportTest/1.0";

  /** Restored from ignore_testHelperAvailability. */
  @Test
  void testHelperAvailability() {
    var service = new PSSiteImportService();
    PSImportHelper mandatory = helper("Mandatory");
    PSImportHelper optional = helper("Optional");
    service.setMandatoryHelpers(List.of(mandatory));
    service.setOptionalHelpers(List.of(optional));

    assertNotNull(service.getMandatoryHelpers());
    assertFalse(service.getMandatoryHelpers().isEmpty());
    assertSame(mandatory, service.getMandatoryHelpers().get(0));
    assertNotNull(service.getOptionalHelpers());
    assertFalse(service.getOptionalHelpers().isEmpty());
    assertSame(optional, service.getOptionalHelpers().get(0));
  }

  /** Restored from ignore_testImportSite. */
  @Test
  void testImportSite() throws Exception {
    var server = startServer();
    try {
      var service = new PSSiteImportService();
      var site = site("Test", siteUrl(server));
      var mandatory = helper("Mandatory");
      var optional = helper("Optional");
      AtomicReference<PSPageContent> imported = new AtomicReference<>();
      doAnswer(
              invocation -> {
                imported.set(invocation.getArgument(0, PSPageContent.class));
                return null;
              })
          .when(mandatory)
          .process(any(), any());
      service.setMandatoryHelpers(List.of(mandatory));
      service.setOptionalHelpers(List.of(optional));
      var summaryService = mock(IPSSiteImportSummaryService.class);
      service.setSiteImportSummaryService(summaryService);

      PSSiteImportCtx ctx = service.importSiteFromUrl(site, USER_AGENT);

      assertNotNull(ctx);
      assertSame(site, ctx.getSite().orElseThrow());
      assertEquals(siteUrl(server), ctx.getSiteUrl().orElseThrow());
      assertEquals(USER_AGENT, ctx.getUserAgent().orElseThrow());
      assertTrue(ctx.getSummaryService().isPresent());
      assertSame(summaryService, ctx.getSummaryService().get());
      assertNotNull(imported.get());
      assertEquals("Imported Site", imported.get().getTitle());
      verify(mandatory).process(any(), eq(ctx));
      verify(optional).process(any(), eq(ctx));
    } finally {
      server.stop(0);
    }
  }

  /** Restored from ignore_testImportTemplateFromUrl. */
  @Test
  void testImportTemplateFromUrl() throws Exception {
    var server = startServer();
    try {
      var service = new PSSiteImportService();
      var site = site("TemplateSite", siteUrl(server));
      var templateHelper = helper("Template helper");
      service.setMandatoryHelpers(List.of(templateHelper));
      service.setOptionalHelpers(List.of(helper("After template")));

      PSSiteImportCtx ctx = service.importSiteFromUrl(site, USER_AGENT);

      assertNotNull(ctx);
      assertEquals("TemplateSite", ctx.getSite().orElseThrow().getName());
      assertEquals(siteUrl(server), ctx.getSiteUrl().orElseThrow());
      verify(templateHelper).process(any(), eq(ctx));
    } finally {
      server.stop(0);
    }
  }

  /** Restored from ignore_testImportPage. */
  @Test
  void testImportPage() throws Exception {
    var server = startServer();
    try {
      var service = new PSSiteImportService();
      var pageDao = mock(IPSPageDao.class);
      var catalogService = mock(IPSPageCatalogService.class);
      service.setPageDao(pageDao);
      service.setPageCatalogService(catalogService);

      var page = new PSPage();
      page.setId("page-1");
      page.setName("CatalogedPage");
      page.setFolderPath("/folder");
      page.setDescription(siteUrl(server));
      page.setTemplateId("template-9");
      when(pageDao.find("page-1")).thenReturn(page);
      when(catalogService.doesImportedPageExist(page)).thenReturn(false);
      when(catalogService.convertToImportedFolderPath("/folder/CatalogedPage"))
          .thenReturn("//Sites/Test/folder/CatalogedPage");

      var helper = helper("Page helper");
      service.setMandatoryHelpers(List.of(helper));
      service.setOptionalHelpers(List.of(helper("Page optional")));

      var summaryService = mock(IPSSiteImportSummaryService.class);
      var webCtx = mock(WebApplicationContext.class);
      when(webCtx.getBean("siteImportSummaryService")).thenReturn(summaryService);

      var context = new PSSiteImportCtx();
      try (MockedStatic<PSSpringWebApplicationContextUtils> spring =
          mockStatic(PSSpringWebApplicationContextUtils.class)) {
        spring
            .when(PSSpringWebApplicationContextUtils::getWebApplicationContext)
            .thenReturn(webCtx);

        PSSiteImportCtx result =
            service.importCatalogedPage(site("Test", siteUrl(server)), "page-1", USER_AGENT, context);

        assertSame(context, result);
        assertEquals("page-1", context.getCatalogedPageId().orElseThrow());
        assertEquals("template-9", context.getTemplateId().orElseThrow());
        assertEquals(siteUrl(server), context.getSiteUrl().orElseThrow());
        assertSame(summaryService, context.getSummaryService().orElseThrow());
        verify(helper).process(any(), eq(context));
      }
    } finally {
      server.stop(0);
    }
  }

  @Test
  void testImportPageFailsWhenPageDoesNotExist() throws Exception {
    var service = new PSSiteImportService();
    var pageDao = mock(IPSPageDao.class);
    var catalogService = mock(IPSPageCatalogService.class);
    service.setPageDao(pageDao);
    service.setPageCatalogService(catalogService);
    when(pageDao.find("missing")).thenReturn(null);
    var webCtx = mock(WebApplicationContext.class);
    when(webCtx.getBean("siteImportSummaryService"))
        .thenReturn(mock(IPSSiteImportSummaryService.class));

    try (MockedStatic<PSSpringWebApplicationContextUtils> spring =
        mockStatic(PSSpringWebApplicationContextUtils.class)) {
      spring.when(PSSpringWebApplicationContextUtils::getWebApplicationContext).thenReturn(webCtx);
      var ex =
          assertThrows(
              PSSiteImportException.class,
              () ->
                  service.importCatalogedPage(
                      site("Test", "http://127.0.0.1:1/"),
                      "missing",
                      USER_AGENT,
                      new PSSiteImportCtx()));
      assertTrue(ex.getMessage().contains("does not exist"));
    }
  }

  @Test
  void testImportPageSkipsAlreadyImportedPage() throws Exception {
    var service = new PSSiteImportService();
    var pageDao = mock(IPSPageDao.class);
    var catalogService = mock(IPSPageCatalogService.class);
    service.setPageDao(pageDao);
    service.setPageCatalogService(catalogService);
    var page = new PSPage();
    page.setId("page-1");
    page.setName("CatalogedPage");
    page.setFolderPath("/folder");
    when(pageDao.find("page-1")).thenReturn(page);
    when(catalogService.doesImportedPageExist(page)).thenReturn(true);
    var webCtx = mock(WebApplicationContext.class);
    when(webCtx.getBean("siteImportSummaryService"))
        .thenReturn(mock(IPSSiteImportSummaryService.class));

    try (MockedStatic<PSSpringWebApplicationContextUtils> spring =
        mockStatic(PSSpringWebApplicationContextUtils.class)) {
      spring.when(PSSpringWebApplicationContextUtils::getWebApplicationContext).thenReturn(webCtx);
      var ex =
          assertThrows(
              PSSiteImportException.class,
              () ->
                  service.importCatalogedPage(
                      site("Test", "http://127.0.0.1:1/"),
                      "page-1",
                      USER_AGENT,
                      new PSSiteImportCtx()));
      assertTrue(ex.getMessage().contains("already exists"));
    }
  }

  @Test
  void testMandatoryHelperFailureRollsBackExecutedHelpers() throws Exception {
    var server = startServer();
    try {
      var service = new PSSiteImportService();
      var first = helper("First");
      var failing = helper("Failing");
      doThrow(new PSSiteImportException("helper failed")).when(failing).process(any(), any());
      service.setMandatoryHelpers(List.of(first, failing));
      service.setOptionalHelpers(List.of(helper("Optional")));

      assertThrows(
          PSSiteImportException.class,
          () -> service.importSiteFromUrl(site("Broken", siteUrl(server)), USER_AGENT));

      verify(first).rollback(any(), any());
      verify(failing).rollback(any(), any());
    } finally {
      server.stop(0);
    }
  }

  private static PSImportHelper helper(String message) {
    var helper = mock(PSImportHelper.class);
    when(helper.getHelperMessage()).thenReturn(message);
    when(helper.getStatusMessage(anyString())).thenReturn(message);
    return helper;
  }

  private static PSSite site(String name, String url) {
    var site = new PSSite();
    site.setName(name);
    site.setBaseUrl(url);
    return site;
  }

  private static HttpServer startServer() throws IOException {
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/site",
        exchange -> {
          byte[] body =
              ("<html><head><title>Imported Site</title></head><body><p>Hello Import</p></body>"
                      + "</html>")
                  .getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "text/html; charset=utf-8");
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
          }
        });
    server.start();
    return server;
  }

  private static String siteUrl(HttpServer server) {
    return "http://127.0.0.1:" + server.getAddress().getPort() + "/site";
  }
}
