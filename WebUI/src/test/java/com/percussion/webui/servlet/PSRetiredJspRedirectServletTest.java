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

import static org.junit.Assert.assertEquals;

import jakarta.servlet.http.HttpServletResponse;
import org.junit.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** Behavioral tests for {@link PSRetiredJspRedirectServlet} appendQuery handling (#8074). */
public class PSRetiredJspRedirectServletTest {

  private static PSRetiredJspRedirectServlet servletWith(String view, String appendQuery) {
    PSRetiredJspRedirectServlet servlet =
        new PSRetiredJspRedirectServlet() {
          @Override
          public String getInitParameter(String name) {
            if (PSRetiredJspRedirectServlet.PARAM_VIEW.equals(name)) {
              return view;
            }
            if (PSRetiredJspRedirectServlet.PARAM_APPEND_QUERY.equals(name)) {
              return appendQuery;
            }
            return null;
          }
        };
    servlet.init();
    return servlet;
  }

  private static MockHttpServletRequest get(String queryString, String contextPath) {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/cm/app/dashboard.jsp");
    request.setQueryString(queryString);
    if (contextPath != null) {
      request.setContextPath(contextPath);
    }
    return request;
  }

  @Test
  public void doGetAppliesAppendQueryDefaultWhenAbsent() throws Exception {
    PSRetiredJspRedirectServlet servlet = servletWith("home", "section=gadgets");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servlet.doGet(get(null, null), response);
    assertEquals(HttpServletResponse.SC_MOVED_PERMANENTLY, response.getStatus());
    assertEquals("/cm/app/?view=home&section=gadgets", response.getHeader("Location"));
  }

  @Test
  public void doGetPreservesExplicitParamOverAppendQueryDefault() throws Exception {
    PSRetiredJspRedirectServlet servlet = servletWith("home", "section=gadgets");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servlet.doGet(get("section=library", null), response);
    assertEquals(HttpServletResponse.SC_MOVED_PERMANENTLY, response.getStatus());
    assertEquals("/cm/app/?view=home&section=library", response.getHeader("Location"));
  }

  @Test
  public void doGetUsersBridgeDefaultsToUsersTab() throws Exception {
    PSRetiredJspRedirectServlet servlet = servletWith("admin", "tab=users");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servlet.doGet(get(null, null), response);
    assertEquals("/cm/app/?view=admin&tab=users", response.getHeader("Location"));

    MockHttpServletResponse explicit = new MockHttpServletResponse();
    servlet.doGet(get("tab=roles", null), explicit);
    assertEquals("/cm/app/?view=admin&tab=roles", explicit.getHeader("Location"));
  }

  @Test
  public void doHeadMatchesDoGetAndPrefixesContextPath() throws Exception {
    PSRetiredJspRedirectServlet servlet = servletWith("home", "section=gadgets");
    MockHttpServletRequest request = get(null, "/Rhythmyx");
    request.setMethod("HEAD");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servlet.doHead(request, response);
    assertEquals(HttpServletResponse.SC_MOVED_PERMANENTLY, response.getStatus());
    assertEquals(
        "/Rhythmyx/cm/app/?view=home&section=gadgets", response.getHeader("Location"));
  }

  @Test
  public void initIgnoresMissingOrMalformedAppendQuery() throws Exception {
    PSRetiredJspRedirectServlet noDefault = servletWith("editor", null);
    MockHttpServletResponse response = new MockHttpServletResponse();
    noDefault.doGet(get(null, null), response);
    assertEquals("/cm/app/?view=editor", response.getHeader("Location"));

    PSRetiredJspRedirectServlet malformed = servletWith("editor", "section");
    MockHttpServletResponse malformedResponse = new MockHttpServletResponse();
    malformed.doGet(get(null, null), malformedResponse);
    assertEquals("/cm/app/?view=editor", malformedResponse.getHeader("Location"));

    PSRetiredJspRedirectServlet blankView = servletWith("  ", "tab=users");
    MockHttpServletResponse blankResponse = new MockHttpServletResponse();
    blankView.doGet(get(null, null), blankResponse);
    assertEquals("/cm/app/?view=home&tab=users", blankResponse.getHeader("Location"));
  }

  @Test
  public void doGetForcesViewParamFromInit() throws Exception {
    PSRetiredJspRedirectServlet servlet = servletWith("admin", "tab=users");
    MockHttpServletResponse response = new MockHttpServletResponse();
    servlet.doGet(get("view=users&site=Site1", null), response);
    assertEquals(
        "/cm/app/?view=admin&tab=users&site=Site1", response.getHeader("Location"));
  }
}
