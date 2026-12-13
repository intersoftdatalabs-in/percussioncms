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
package com.percussion.webui.servlet;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import jakarta.servlet.ServletContext;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockServletContext;

/**
 * Behavioral tests for {@link PSRxResourcesServlet} (#8129): RxDir-backed static serving of
 * {@code rx_resources} / {@code sys_resources} with traversal guards.
 */
public class PSRxResourcesServletTest {

  @Rule public TemporaryFolder rxDir = new TemporaryFolder();

  private static final byte[] PNG_BYTES = {
    (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01, 0x02
  };

  private PSRxResourcesServlet servletFor(Path root) throws Exception {
    ServletContext context = new MockServletContext();
    Path rootCopy = root;
    PSRxResourcesServlet servlet =
        new PSRxResourcesServlet() {
          @Override
          public String getInitParameter(String name) {
            if (PSRxResourcesServlet.PARAM_RX_DIR.equals(name)) {
              return rootCopy.toString();
            }
            return null;
          }

          @Override
          public ServletContext getServletContext() {
            return context;
          }
        };
    servlet.init();
    return servlet;
  }

  private Path stage(String tree, String relative, byte[] bytes) throws Exception {
    Path file = rxDir.getRoot().toPath().resolve(tree).resolve(relative);
    Files.createDirectories(file.getParent());
    Files.write(file, bytes);
    return file;
  }

  private static MockHttpServletRequest get(String servletPath, String pathInfo) {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", servletPath);
    request.setServletPath(servletPath);
    request.setPathInfo(pathInfo);
    return request;
  }

  @Test
  public void getRxResourcesPngServesBytesAndContentType() throws Exception {
    stage("rx_resources", "images/ContentTypeIcons/filetypeIconsArchiveList.png", PNG_BYTES);
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath())
        .doGet(get("/rx_resources", "/images/ContentTypeIcons/filetypeIconsArchiveList.png"),
            response);
    assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    assertEquals("image/png", response.getContentType());
    assertEquals(PNG_BYTES.length, response.getContentAsByteArray().length);
    assertArrayEquals(PNG_BYTES, response.getContentAsByteArray());
    assertTrue(response.getHeader("Last-Modified") != null);
  }

  @Test
  public void getSysResourcesCssServesTextCss() throws Exception {
    byte[] css = "body { color: red; }".getBytes(StandardCharsets.UTF_8);
    stage("sys_resources", "css/templates.css", css);
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/sys_resources", "/css/templates.css"),
        response);
    assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    assertEquals("text/css", response.getContentType());
    assertArrayEquals(css, response.getContentAsByteArray());
  }

  @Test
  public void getPrefixedRhythmyxServletPathServes() throws Exception {
    stage("rx_resources", "images/ContentTypeIcons/page.gif", new byte[] {0x47, 0x49, 0x46});
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath())
        .doGet(get("/Rhythmyx/rx_resources", "/images/ContentTypeIcons/page.gif"), response);
    assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    assertEquals("image/gif", response.getContentType());
  }

  @Test
  public void headReturnsHeadersWithoutBody() throws Exception {
    stage("rx_resources", "images/a.png", PNG_BYTES);
    MockHttpServletRequest request = get("/rx_resources", "/images/a.png");
    request.setMethod("HEAD");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doHead(request, response);
    assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    assertEquals("image/png", response.getContentType());
    assertEquals(0, response.getContentAsByteArray().length);
    assertEquals(
        String.valueOf(PNG_BYTES.length), response.getHeader("Content-Length"));
  }

  @Test
  public void missingFileReturns404() throws Exception {
    stage("rx_resources", "images/present.png", PNG_BYTES);
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/rx_resources", "/images/absent.png"),
        response);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());
  }

  @Test
  public void emptyRelativePathReturns404() throws Exception {
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/rx_resources", null), response);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());
  }

  @Test
  public void traversalOutsideTreeReturns404() throws Exception {
    Path secret = rxDir.getRoot().toPath().resolve("secret.txt");
    Files.write(secret, "top-secret".getBytes(StandardCharsets.UTF_8));
    stage("rx_resources", "images/a.png", PNG_BYTES);
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath())
        .doGet(get("/rx_resources", "/images/../../secret.txt"), response);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());
  }

  @Test
  public void doubleSlashAbsolutePathReturns404() throws Exception {
    stage("rx_resources", "images/a.png", PNG_BYTES);
    Path realBase = rxDir.getRoot().toPath().toRealPath();
    String oraclePath = "//" + realBase + "/rx_resources/images/a.png";
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/rx_resources", oraclePath), response);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());

    // Portable double-slash shape: rejected by the same guard on every OS.
    MockHttpServletResponse slashes = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/rx_resources", "//images/a.png"), slashes);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, slashes.getStatus());
  }

  @Test
  public void unnormalizedRxDirStillServes() throws Exception {
    stage("rx_resources", "images/a.png", PNG_BYTES);
    Path dotted = rxDir.getRoot().toPath().resolve(".");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(dotted).doGet(get("/rx_resources", "/images/a.png"), response);
    assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    assertArrayEquals(PNG_BYTES, response.getContentAsByteArray());
  }

  @Test
  public void symlinkEscapingTreeReturns404() throws Exception {
    Path outside = rxDir.getRoot().toPath().resolve("outside.txt");
    Files.write(outside, "outside".getBytes(StandardCharsets.UTF_8));
    Path linkDir = rxDir.getRoot().toPath().resolve("rx_resources").resolve("images");
    try {
      Files.createDirectories(linkDir);
      Files.createSymbolicLink(linkDir.resolve("link.txt"), outside);
    } catch (IOException | UnsupportedOperationException | SecurityException unsupported) {
      org.junit.Assume.assumeTrue("symlinks unsupported: " + unsupported, false);
      return;
    }
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/rx_resources", "/images/link.txt"),
        response);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());
  }

  @Test
  public void backslashAndColonSpellingsAreRejected() throws Exception {
    stage("rx_resources", "images/a.png", PNG_BYTES);
    PSRxResourcesServlet servlet = servletFor(rxDir.getRoot().toPath());

    MockHttpServletResponse backslash = new MockHttpServletResponse();
    servlet.doGet(get("/rx_resources", "/images\\..\\secret.txt"), backslash);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, backslash.getStatus());

    MockHttpServletResponse ads = new MockHttpServletResponse();
    servlet.doGet(get("/rx_resources", "/images/a.png:evil"), ads);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, ads.getStatus());
  }

  @Test
  public void directoryRequestReturns404() throws Exception {
    stage("rx_resources", "images/a.png", PNG_BYTES);
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/rx_resources", "/images"), response);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());
  }

  @Test
  public void jspSourceIsNeverServed() throws Exception {
    stage("rx_resources", "images/evil.jsp", "<% out.print(1); %>".getBytes(
        StandardCharsets.UTF_8));
    stage("rx_resources", "images/evil.jspx", "<x/>".getBytes(StandardCharsets.UTF_8));
    stage("rx_resources", "images/evil.JSP", "<% out.print(1); %>".getBytes(
        StandardCharsets.UTF_8));
    PSRxResourcesServlet servlet = servletFor(rxDir.getRoot().toPath());

    for (String name : new String[] {"evil.jsp", "evil.jspx", "evil.JSP"}) {
      MockHttpServletResponse response = new MockHttpServletResponse();
      servlet.doGet(get("/rx_resources", "/images/" + name), response);
      assertEquals(HttpServletResponse.SC_NOT_FOUND, response.getStatus());
    }

    Path images = rxDir.getRoot().toPath().resolve("rx_resources").resolve("images");
    try {
      Files.createSymbolicLink(images.resolve("alias.png"), images.resolve("evil.jsp"));
    } catch (IOException | UnsupportedOperationException | SecurityException unsupported) {
      org.junit.Assume.assumeTrue("symlinks unsupported: " + unsupported, false);
      return;
    }
    MockHttpServletResponse alias = new MockHttpServletResponse();
    servlet.doGet(get("/rx_resources", "/images/alias.png"), alias);
    assertEquals(HttpServletResponse.SC_NOT_FOUND, alias.getStatus());
  }

  @Test
  public void unknownExtensionFallsBackToOctetStream() throws Exception {
    byte[] data = {0x01, 0x02, 0x03};
    stage("sys_resources", "data/blob.blob", data);
    MockHttpServletResponse response = new MockHttpServletResponse();
    servletFor(rxDir.getRoot().toPath()).doGet(get("/sys_resources", "/data/blob.blob"),
        response);
    assertEquals(HttpServletResponse.SC_OK, response.getStatus());
    assertEquals("application/octet-stream", response.getContentType());
    assertArrayEquals(data, response.getContentAsByteArray());
  }

  @Test
  public void ifModifiedSinceReturns304WhenFresh() throws Exception {
    Path file = stage("rx_resources", "images/a.png", PNG_BYTES);
    long lastModified = Files.getLastModifiedTime(file).toMillis();
    PSRxResourcesServlet servlet = servletFor(rxDir.getRoot().toPath());

    MockHttpServletResponse freshResponse = new MockHttpServletResponse();
    servlet.doGet(requestWithDate("/rx_resources", "/images/a.png", lastModified),
        freshResponse);
    assertEquals(HttpServletResponse.SC_NOT_MODIFIED, freshResponse.getStatus());
    assertEquals(0, freshResponse.getContentAsByteArray().length);
    assertNull(freshResponse.getContentType());
    assertNull(freshResponse.getHeader("Content-Length"));

    MockHttpServletResponse staleResponse = new MockHttpServletResponse();
    servlet.doGet(requestWithDate("/rx_resources", "/images/a.png", lastModified - 3_600_000),
        staleResponse);
    assertEquals(HttpServletResponse.SC_OK, staleResponse.getStatus());
    assertArrayEquals(PNG_BYTES, staleResponse.getContentAsByteArray());

    MockHttpServletRequest noHeader = get("/rx_resources", "/images/a.png");
    MockHttpServletResponse noHeaderResponse = new MockHttpServletResponse();
    servlet.doGet(noHeader, noHeaderResponse);
    assertEquals(HttpServletResponse.SC_OK, noHeaderResponse.getStatus());
    assertArrayEquals(PNG_BYTES, noHeaderResponse.getContentAsByteArray());
  }

  private static MockHttpServletRequest requestWithDate(
      String servletPath, String pathInfo, long dateHeader) {
    MockHttpServletRequest request =
        new MockHttpServletRequest("GET", servletPath) {
          @Override
          public long getDateHeader(String name) {
            if ("If-Modified-Since".equalsIgnoreCase(name)) {
              return dateHeader;
            }
            return -1;
          }
        };
    request.setServletPath(servletPath);
    request.setPathInfo(pathInfo);
    return request;
  }
}
