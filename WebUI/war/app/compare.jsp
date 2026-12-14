<%--
  Copyright (c) 2026 Intersoft Data Labs, Inc.

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

  See the License for the specific language governing permissions and
  limitations under the License.
--%>
<%--
  Retired revision-compare window (#8117, spec 996 T012 / FR-008).

  cm/app/compare.jsp used to render two revisions of an assembled page and run
  a client-side htmldiff. Compare is now the React Assembly Compare view
  (spa.jsp?entry=assembly&mode=compare) backed by
  GET /services/assembly/revision-compare. This page only translates the legacy
  query contract (sys_contentid1 / sys_revision1 / sys_siteid / sys_folderid)
  into the SPA deep link so old DCE links and bookmarks keep working.

  Legacy callers passed either a numeric content id or a CMS GUID such as
  16777215-101-505; the GUID form keeps the trailing positive content id.
  Only positive ids are echoed into the redirect target.
--%>
<%@ page contentType="text/html;charset=UTF-8" language="java" %>
<%@ page import="java.util.regex.Pattern" %>
<%!
  private static final Pattern POSITIVE_ID = Pattern.compile("[1-9][0-9]{0,17}");
  private static final Pattern GUID_CONTENT_ID =
      Pattern.compile("[0-9]+-[0-9]+-[1-9][0-9]{0,17}");

  private static String trimmedParam(
      jakarta.servlet.http.HttpServletRequest request, String name) {
    String value = request.getParameter(name);
    return value == null ? null : value.trim();
  }

  private static String firstPositiveParam(
      jakarta.servlet.http.HttpServletRequest request, String... names) {
    for (String name : names) {
      String value = trimmedParam(request, name);
      if (value != null && POSITIVE_ID.matcher(value).matches()) {
        return value;
      }
    }
    return null;
  }

  private static String firstContentId(jakarta.servlet.http.HttpServletRequest request) {
    for (String name : new String[] {"sys_contentid1", "sys_contentid"}) {
      String value = trimmedParam(request, name);
      if (value == null) {
        continue;
      }
      if (POSITIVE_ID.matcher(value).matches()) {
        return value;
      }
      if (GUID_CONTENT_ID.matcher(value).matches()) {
        return value.substring(value.lastIndexOf('-') + 1);
      }
    }
    return null;
  }
%>
<%
  String contentId = firstContentId(request);
  if (contentId == null) {
    response.sendError(jakarta.servlet.http.HttpServletResponse.SC_BAD_REQUEST,
        "A content item id is required to compare revisions.");
    return;
  }
  StringBuilder target = new StringBuilder(request.getContextPath())
      .append("/cm/app/spa.jsp?entry=assembly&mode=compare&contentId=")
      .append(contentId);
  String rev1 = firstPositiveParam(request, "sys_revision1", "sys_revision");
  if (rev1 != null) {
    target.append("&rev1=").append(rev1);
  }
  String rev2 = firstPositiveParam(request, "sys_revision2");
  if (rev2 != null) {
    target.append("&rev2=").append(rev2);
  }
  String templateId = firstPositiveParam(request, "sys_template", "sys_variantid");
  if (templateId != null) {
    target.append("&templateId=").append(templateId);
  }
  response.sendRedirect(target.toString());
%>
