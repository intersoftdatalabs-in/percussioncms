/*
 * Copyright 1999-2023 Percussion Software, Inc.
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
package com.percussion.sitemanage.importer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.data.PSSiteImportCtx;
import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogObjectType;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.jsoup.Jsoup;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Hermetic tests for {@link PSSiteImporter} (issue #9200).
 *
 * <p>The previous version of this class was disabled at class and method level because every test
 * fetched a live external site ({@code www.percussion.com}, {@code firefox.com}). Those cases are
 * restored here against a loopback {@link HttpServer} bound to an ephemeral 127.0.0.1 port: parsing
 * and redirect handling exercise the real JSoup HTTP path without any external network access.
 * The unreachable-host case stops the loopback server first and then connects to its (now closed)
 * port. Invalid-URL validation is checked directly against the {@code Validate.notNull} /
 * {@code Jsoup.connect} contract the production code actually exposes.
 *
 * @author LucasPiccoli
 */
class PSSiteImporterTest {

  private static final String USER_AGENT =
      "Mozilla/5.0 (Windows NT 6.1; WOW64; rv:12.0) Gecko/20100101 Firefox/12.0";

  private static final String PAGE_HTML =
      "<html><head><title>Local Fixture</title>"
          + "<link rel=\"stylesheet\" href=\"/site.css\">"
          + "<script src=\"/app.js\"></script>"
          + "<style>body { color: black; }</style></head>"
          + "<body><h1>Fixture</h1><p>Body text</p></body></html>";

  private HttpServer server;
  private ExecutorService serverExecutor;
  private String baseUrl;

  @BeforeEach
  void startLocalServer() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    serverExecutor = Executors.newCachedThreadPool();
    server.setExecutor(serverExecutor);
    server.createContext(
        "/",
        exchange -> {
          String path = exchange.getRequestURI().getPath();
          exchange.getResponseHeaders().set("Content-Type", "text/html; charset=UTF-8");
          if (path.equals("/redirect301") || path.equals("/redirect302")) {
            int status = path.endsWith("301") ? 301 : 302;
            exchange.getResponseHeaders().set("Location", baseUrl + "/target");
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
            return;
          }
          byte[] body = PAGE_HTML.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, body.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
          }
        });
    server.start();
    baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
  }

  @AfterEach
  void stopLocalServer() {
    if (server != null) {
      server.stop(0);
      server = null;
    }
    if (serverExecutor != null) {
      serverExecutor.shutdownNow();
      serverExecutor = null;
    }
  }

  private PSSiteImportCtx newContext(String url) {
    var context = new PSSiteImportCtx();
    context.setLogger(new PSSiteImportLogger(PSLogObjectType.SITE));
    context.setUserAgent(USER_AGENT);
    context.setSiteUrl(url);
    return context;
  }

  @Test
  void testParsingLocalDocumentExtractsTitleHeadAndBody() {
    PSSiteImportCtx importContext = newContext(baseUrl + "/");
    importContext.setLogger(new PSSiteImportLogger(PSLogObjectType.SITE));

    var doc = Jsoup.parse(PAGE_HTML, baseUrl + "/");
    var pageContent = PSSiteImporter.createPageContent(doc, importContext.getLogger());

    assertEquals("Local Fixture", pageContent.getTitle());
    assertNotNull(pageContent.getHeadContent());
    assertNotEquals("", pageContent.getHeadContent());
    assertTrue(pageContent.getHeadContent().contains("/site.css"));
    assertTrue(pageContent.getHeadContent().contains("/app.js"));
    assertNotNull(pageContent.getBodyContent());
    assertTrue(pageContent.getBodyContent().contains("Body text"));
  }

  @Test
  void testConnectToUrlFetchesLoopbackPage() throws IOException {
    String url = baseUrl + "/index.html";

    var pageContent = PSSiteImporter.getPageContentFromSite(newContext(url));

    assertEquals(url, pageContent.getPath());
    assertEquals("Local Fixture", pageContent.getTitle());
    assertNotEquals("", pageContent.getHeadContent());
    assertNotEquals("", pageContent.getBodyContent());
  }

  @Test
  void testConnectToUrlRejectsNullSiteUrl() {
    PSSiteImportCtx context = newContext(null);

    // getPageContentFromSite validates the site URL with Validate.notNull, which throws NPE.
    assertThrows(
        NullPointerException.class, () -> PSSiteImporter.getPageContentFromSite(context));
  }

  @Test
  void testConnectToUrlRejectsMalformedUrls() {
    String[] invalidUrls = {"", "#$%", "www.badurl-", "www.urlwithouthttp.com"};

    for (String url : invalidUrls) {
      PSSiteImportCtx context = newContext(url);
      assertThrows(
          IllegalArgumentException.class,
          () -> PSSiteImporter.getPageContentFromSite(context),
          "url: " + url);
    }
  }

  @Test
  void testConnectToUrlUnreachableHostThrowsIOException() {
    String url = baseUrl + "/gone";
    stopLocalServer();

    assertThrows(
        IOException.class, () -> PSSiteImporter.getPageContentFromSite(newContext(url)));
  }

  @Test
  void testGetRedirectedUrl301Response() throws IOException {
    var logger = new PSSiteImportLogger(PSLogObjectType.TEMPLATE);
    String url = baseUrl + "/redirect301";

    String redirectedUrl = PSSiteImporter.getRedirectedUrl(url, logger, USER_AGENT);

    assertRedirection(url, redirectedUrl, logger);
    assertEquals(baseUrl + "/target", redirectedUrl);
  }

  @Test
  void testGetRedirectedUrl302Response() throws IOException {
    var logger = new PSSiteImportLogger(PSLogObjectType.TEMPLATE);
    String url = baseUrl + "/redirect302";

    String redirectedUrl = PSSiteImporter.getRedirectedUrl(url, logger, USER_AGENT);

    assertRedirection(url, redirectedUrl, logger);
    assertEquals(baseUrl + "/target", redirectedUrl);
  }

  @Test
  void testGetRedirectedUrlNotRedirected() throws IOException {
    var logger = new PSSiteImportLogger(PSLogObjectType.TEMPLATE);
    String url = baseUrl + "/index.html";

    String redirectedUrl = PSSiteImporter.getRedirectedUrl(url, logger, USER_AGENT);

    assertEquals(url, redirectedUrl);
  }

  /**
   * Checks that the url was correctly changed and the logs reflect that situation.
   *
   * @param url the original url. Assumed not <code>null</code>.
   * @param redirectedUrl the url that the system will redirect the request.
   * @param logger to check the log messages. Assumed not <code>null</code>.
   */
  private void assertRedirection(String url, String redirectedUrl, IPSSiteImportLogger logger) {
    assertNotEquals(url, redirectedUrl, "The original site was not redirected.");

    String logLine = PSSiteImporter.REDIRECTED_FROM_URL.replace("{originalUrl}", url);
    int lineEnd = logLine.indexOf(url) + url.length();
    logLine = logLine.substring(0, lineEnd);
    assertTrue(
        logger.getLog().contains(logLine),
        "The logging messages should contain the log line indicating the redirection: "
            + logger.getLog());
  }
}
