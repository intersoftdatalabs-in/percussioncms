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
import static org.mockito.Mockito.*;

import com.percussion.search.PSSearchIndexEventQueue;
import com.percussion.share.async.IPSAsyncJob;
import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.data.PSSiteImportCtx;
import com.percussion.sitemanage.error.PSSiteImportException;
import com.percussion.sitemanage.importer.dao.IPSImportLogDao;
import com.percussion.sitemanage.importer.helpers.impl.PSImportHelper;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic tests for {@link PSImportFromUrlJob}. Replaces the legacy Cactus/live-CMS tests that
 * required a running server and the external http://www.google.com network endpoint: the import
 * URL is served from an ephemeral loopback {@link HttpServer}, and the search index queue is
 * mocked so the job executes its full helper pipeline without server state.
 */
class PSImportFromUrlJobTest {

  private static final String USER_AGENT = "PercussionImportTest/1.0";

  /** Restored from ignore_testHelperAvailability. */
  @Test
  void testHelperAvailability() {
    var job = new PSImportFromUrlJob();
    PSImportHelper mandatory = mock(PSImportHelper.class);
    PSImportHelper optional = mock(PSImportHelper.class);
    job.setMandatoryHelpers(List.of(mandatory));
    job.setOptionalHelpers(List.of(optional));

    assertNotNull(job.getMandatoryHelpers());
    assertFalse(job.getMandatoryHelpers().isEmpty());
    assertSame(mandatory, job.getMandatoryHelpers().get(0));

    assertNotNull(job.getOptionalHelpers());
    assertFalse(job.getOptionalHelpers().isEmpty());
    assertSame(optional, job.getOptionalHelpers().get(0));
  }

  @Test
  void testInitRejectsNonContextConfig() {
    var job = new PSImportFromUrlJob();
    assertThrows(IllegalArgumentException.class, () -> job.doInit("not a context"));
  }

  /** Restored from ignore_testImportSite. */
  @Test
  @SuppressWarnings("try")
  void testImportSite() throws Exception {
    var server = startServer();
    try {
      String url = siteUrl(server);
      var job = new PSImportFromUrlJob();
      var ctx = newImportContext(url);
      var mandatory = helper("Mandatory helper");
      var optional = helper("Optional helper");
      doAnswer(
              invocation -> {
                PSSiteImportCtx passed = invocation.getArgument(1);
                passed.setTemplateId("template-1");
                passed.setPageName("index.html");
                return null;
              })
          .when(mandatory)
          .process(any(), any());
      job.setMandatoryHelpers(List.of(mandatory));
      job.setOptionalHelpers(List.of(optional));
      var logDao = mock(IPSImportLogDao.class);
      job.setLogDao(logDao);
      job.doInit(ctx);

      try (MockedStatic<PSSearchIndexEventQueue> queue = mockSearchQueue()) {
        job.doRun();
      }

      assertSame(ctx, job.getResult());
      assertNotNull(ctx.getSite());
      assertEquals("TestImportSite", ctx.getSite().orElseThrow().getName());
      assertEquals("template-1", ctx.getTemplateId().orElseThrow());
      assertEquals("index.html", ctx.getPageName().orElseThrow());
      assertEquals(IPSAsyncJob.COMPLETE_STATUS, job.getStatus());
      assertTrue(job.isCompleted());
      verify(mandatory).process(any(), eq(ctx));
      verify(optional).process(any(), eq(ctx));
      verify(logDao).save(any());
    } finally {
      server.stop(0);
    }
  }

  /** Restored from ignore_testImportTemplateFromUrl. */
  @Test
  @SuppressWarnings("try")
  void testImportTemplateFromUrl() throws Exception {
    var server = startServer();
    try {
      String url = siteUrl(server);
      var job = new PSImportFromUrlJob();
      var ctx = newImportContext(url);
      var templateHelper = helper("Template helper");
      var afterHelper = helper("Template after helper");
      AtomicReference<String> importedTitle = new AtomicReference<>();
      doAnswer(
              invocation -> {
                var content = invocation.getArgument(0, com.percussion.sitemanage.data.PSPageContent.class);
                importedTitle.set(content.getTitle());
                return null;
              })
          .when(templateHelper)
          .process(any(), any());
      job.setMandatoryHelpers(List.of(templateHelper));
      job.setOptionalHelpers(List.of(afterHelper));
      job.doInit(ctx);

      try (MockedStatic<PSSearchIndexEventQueue> queue = mockSearchQueue()) {
        job.doRun();
      }

      assertNotNull(job.getResult());
      assertEquals("Imported Site", importedTitle.get());
      verify(templateHelper).process(any(), eq(ctx));
      verify(afterHelper).process(any(), eq(ctx));
    } finally {
      server.stop(0);
    }
  }

  @Test
  @SuppressWarnings("try")
  void testMandatoryHelperFailureAbortsAndRollsBack() throws Exception {
    var server = startServer();
    try {
      String url = siteUrl(server);
      var job = new PSImportFromUrlJob();
      var ctx = newImportContext(url);
      var first = helper("First");
      var failing = helper("Failing");
      doThrow(new PSSiteImportException("boom")).when(failing).process(any(), any());
      job.setMandatoryHelpers(List.of(first, failing));
      job.setOptionalHelpers(List.of(helper("Optional")));
      job.doInit(ctx);

      try (MockedStatic<PSSearchIndexEventQueue> queue = mockSearchQueue()) {
        job.doRun();
      }

      assertEquals(IPSAsyncJob.ABORT_STATUS, job.getStatus());
      assertNull(job.getResult());
      verify(failing).rollback(any(), eq(ctx));
      verify(first).rollback(any(), eq(ctx));
      verifyNoInteractions(mockOptional(job));
    } finally {
      server.stop(0);
    }
  }

  @Test
  @SuppressWarnings("try")
  void testDoRunReturnsEarlyWhenSearchQueueNotInitialized() {
    var job = new PSImportFromUrlJob();
    var ctx = newImportContext("http://127.0.0.1:1/unused");
    job.setMandatoryHelpers(List.of(helper("Mandatory")));
    job.setOptionalHelpers(List.of(helper("Optional")));
    job.doInit(ctx);

    try (MockedStatic<PSSearchIndexEventQueue> queue = mockStatic(PSSearchIndexEventQueue.class)) {
      queue.when(PSSearchIndexEventQueue::isInitialized).thenReturn(false);
      job.doRun();
    }

    assertNull(job.getResult());
    assertTrue(ctx.getLogger().getLog().contains("Importing from http://127.0.0.1:1/unused"));
  }

  @Test
  @SuppressWarnings("try")
  void testDoRunAbortsOnUnreachableUrl() {
    var job = new PSImportFromUrlJob();
    var ctx = newImportContext("http://127.0.0.1:1/does-not-exist");
    job.setMandatoryHelpers(List.of(helper("Mandatory")));
    job.setOptionalHelpers(List.of(helper("Optional")));
    job.doInit(ctx);

    try (MockedStatic<PSSearchIndexEventQueue> queue = mockSearchQueue()) {
      job.doRun();
    }

    assertEquals(IPSAsyncJob.ABORT_STATUS, job.getStatus());
    assertEquals("The URL is invalid or unreachable.", job.getStatusMessage());
    assertTrue(job.isCompleted());
  }

  private static PSImportHelper mockOptional(PSImportFromUrlJob job) {
    return job.getOptionalHelpers().get(0);
  }

  private static PSImportHelper helper(String message) {
    var helper = mock(PSImportHelper.class);
    when(helper.getHelperMessage()).thenReturn(message);
    when(helper.getStatusMessage(anyString())).thenReturn(message);
    return helper;
  }

  private static PSSiteImportCtx newImportContext(String url) {
    var site = new PSSite();
    site.setName("TestImportSite");
    site.setBaseUrl(url);
    var ctx = new PSSiteImportCtx();
    ctx.setSite(site);
    ctx.setSiteUrl(url);
    ctx.setUserAgent(USER_AGENT);
    return ctx;
  }

  private static MockedStatic<PSSearchIndexEventQueue> mockSearchQueue() {
    var queue = mockStatic(PSSearchIndexEventQueue.class);
    queue.when(PSSearchIndexEventQueue::isInitialized).thenReturn(true);
    var instance = mock(PSSearchIndexEventQueue.class);
    queue.when(PSSearchIndexEventQueue::getInstance).thenReturn(instance);
    return queue;
  }

  private static HttpServer startServer() throws IOException {
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/site",
        exchange -> {
          byte[] body =
              ("<html><head><title>Imported Site</title><style>.x{color:red;}</style></head>"
                      + "<body><p>Hello Import</p></body></html>")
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
