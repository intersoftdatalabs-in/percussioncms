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

package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.servlet.ServletConfig;
import jakarta.servlet.ServletContext;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Guards the {@code paths.hardcoded_sep} adjudication in {@link PSLoginServlet} (issue #9090): the
 * three {@code "/"} joins build servlet request-dispatcher URL paths (user {@code login.jsp} /
 * {@code error.jsp} / {@code logout.jsp} overrides or the {@code rxlogin.jsp} fallback), never OS
 * filesystem paths, so {@code '/'} is intentional on every platform.
 */
class PSLoginServletUrlPathsTest {

  @TempDir Path webapp;

  @Test
  void customUserPagesReturnedAsUrlPathsWithForwardSlashes() throws Exception {
    Path webInf = Files.createDirectories(webapp.resolve("WEB-INF"));
    Path userDir = Files.createDirectories(webapp.resolve("user"));
    Files.writeString(userDir.resolve("error.jsp"), "");
    Files.writeString(userDir.resolve("login.jsp"), "");
    Files.writeString(userDir.resolve("logout.jsp"), "");
    PSLoginServlet servlet = servletWithRealPath(webInf);

    assertEquals("/user/error.jsp", invokePrivate(servlet, "getErrorPage"));
    assertEquals("/user/login.jsp", invokePrivate(servlet, "getLoginPage"));
    assertEquals("user/logout.jsp", invokePrivate(servlet, "getLogoutPage"));
  }

  @Test
  void absentUserPagesFallBackToRootJspUrlPaths() throws Exception {
    Path webInf = Files.createDirectories(webapp.resolve("WEB-INF"));
    Files.createDirectories(webapp.resolve("user"));
    PSLoginServlet servlet = servletWithRealPath(webInf);

    assertEquals("/rxlogin.jsp", invokePrivate(servlet, "getErrorPage"));
    assertEquals("/rxlogin.jsp", invokePrivate(servlet, "getLoginPage"));
    assertEquals("rxlogout.jsp", invokePrivate(servlet, "getLogoutPage"));
  }

  @Test
  void sourceKeepsHardcodedSepAdjudicationMarkers() throws Exception {
    // Issue #9090: the three "/" joins are HTTP request-dispatcher URL paths, not OS paths; pin
    // the in-source suppression markers next to their sinks so a portability sweep cannot strip
    // them and re-introduce the preexisting paths.hardcoded_sep rows.
    List<String> lines = Files.readAllLines(locateServletSource());
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int end = Math.min(i + 4, lines.size());
      String window = String.join("\n", lines.subList(i, end));
      assertTrue(
          window.contains("\"/\" + USER_DIR + \"/\" + ERROR_PAGE")
              || window.contains("\"/\" + USER_DIR + \"/\" + LOGIN_PAGE")
              || window.contains("USER_DIR + \"/\" + LOGOUT_PAGE"),
          "marker at line " + (i + 1) + " is not adjacent to a URL-path sink: " + window);
    }
    assertEquals(3, markers, "all three PSLoginServlet URL-path sinks must keep the marker");
  }

  private PSLoginServlet servletWithRealPath(Path webInf) throws Exception {
    ServletContext ctx = mock(ServletContext.class);
    when(ctx.getRealPath("/WEB-INF")).thenReturn(webInf.toString());
    ServletConfig config = mock(ServletConfig.class);
    when(config.getServletContext()).thenReturn(ctx);
    PSLoginServlet servlet = new PSLoginServlet();
    servlet.init(config);
    return servlet;
  }

  private static String invokePrivate(PSLoginServlet servlet, String name) throws Exception {
    Method m = PSLoginServlet.class.getDeclaredMethod(name);
    m.setAccessible(true);
    return (String) m.invoke(servlet);
  }

  private static Path locateServletSource() {
    Path moduleRel =
        Path.of(
            "src",
            "main",
            "java",
            "com",
            "percussion",
            "servlets",
            "PSLoginServlet.java");
    Path rootRel = Path.of("system").resolve(moduleRel);
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path moduleCandidate = dir.resolve(moduleRel);
      if (Files.isRegularFile(moduleCandidate)) {
        return moduleCandidate;
      }
      Path rootCandidate = dir.resolve(rootRel);
      if (Files.isRegularFile(rootCandidate)) {
        return rootCandidate;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PSLoginServlet.java not found under user.dir");
  }
}
