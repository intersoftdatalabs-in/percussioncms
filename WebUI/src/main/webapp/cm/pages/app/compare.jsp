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
  into the SPA deep link so old DCE bookmarks and links keep working.

  Numeric ids are passed through only when they are digits; anything else is
  dropped rather than echoed into the redirect target.
--%>
<%@ page contentType="text/html;charset=UTF-8" language="java" %>
<%@ page import="java.util.regex.Pattern" %>
<%!
  private static final Pattern POSITIVE_ID = Pattern.compile("[0-9]{1,18}");

  private static String firstParam(jakarta.servlet.http.HttpServletRequest request, String... names) {
    for (String name : names) {
      String value = request.getParameter(name);
      if (value != null && POSITIVE_ID.matcher(value.trim()).matches()) {
        return value.trim();
      }
    }
    return null;
  }
%>
<%
  String contentId = firstParam(request, "sys_contentid1", "sys_contentid");
  if (contentId == null) {
    response.sendError(jakarta.servlet.http.HttpServletResponse.SC_BAD_REQUEST,
        "A content item id is required to compare revisions.");
    return;
  }
  StringBuilder target = new StringBuilder(request.getContextPath())
      .append("/cm/app/spa.jsp?entry=assembly&mode=compare&contentId=")
      .append(contentId);
  String rev1 = firstParam(request, "sys_revision1", "sys_revision");
  if (rev1 != null) {
    target.append("&rev1=").append(rev1);
  }
  String rev2 = firstParam(request, "sys_revision2");
  if (rev2 != null) {
    target.append("&rev2=").append(rev2);
  }
  String templateId = firstParam(request, "sys_template", "sys_variantid");
  if (templateId != null) {
    target.append("&templateId=").append(templateId);
  }
  response.sendRedirect(target.toString());
%>
