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
package com.percussion.webui.filter;

import com.percussion.webui.util.PSEditorHostRedirect;
import com.percussion.webui.util.PSLegacyViewRedirect;
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.FilterConfig;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;

/**
 * PR-9: internal forward for path-based SPA client routes so BrowserRouter refresh does not 404
 * under Jetty.
 *
 * <p>GET {@code /cm/app/{entry}[/**]} and {@code /cm/pages/app/{entry}[/**]} → forward to the
 * tree's {@code spa.jsp} with an allowlisted {@code entry} (and section/tab when present). Real
 * JSPs, static assets, and non-SPA first segments pass through unchanged.
 *
 * <p>Retired Architecture hosts {@code /cm/app/siteArchitecture.jsp} and {@code
 * /cm/pages/app/siteArchitecture.jsp} are not shipped (#3587). GET bookmarks 301 to SPA {@code
 * ?view=arch} so operators keep the old URL. Retired {@code editAsset.jsp} hosts (#3473) 301 to
 * {@code ?view=editor}, which the dispatcher maps to {@code spa.jsp?entry=editor}. Retired primary
 * mount bridges (#8074) — {@code admin.jsp}/{@code editTemplate.jsp} to design, {@code
 * publish.jsp} to publish, {@code dashboard.jsp} to home, {@code users.jsp} to admin, {@code
 * webmgt.jsp} to editor — 301 the same way via exact servlet mappings plus this filter. Retired
 * residual Explorer bridge dialogs (#8173, plus the #8075 folderSecurity pilot) — the six
 * {@code *Modern.jsp} pilot hosts — 301 to {@code ?view=explorer}, which the dispatcher maps to
 * {@code spa.jsp?entry=explorer}. Retired legacy WebUI fragments (#8344, child of #4530) — the
 * uncompilable {@code AdminAuthentication.jsp} to SPA Admin, the Dojo {@code ui/content/*.jsp}
 * dialogs (except the still-referenced {@code MetaDataTable.jsp}) to SPA Explorer, {@code
 * PercProcessMonitor.jsp} to SPA Home gadgets, and the AA {@code UserStatus.jsp} /
 * {@code aboutaahelp.jsp} fragments to SPA Assembly — 301 the same way.
 *
 * <p>Misplaced editor/chrome images under {@code /cm/app/images/**} or {@code
 * /cm/pages/app/images/**} are remapped to {@code /cm/images/**} so those URLs return 200 instead
 * of 404 (#3332).
 *
 * <p>Server deep links and login return remain the query contract ({@code spa.jsp?entry=…}); this
 * filter only supports clean client path URLs after first paint.
 */
public class PSWebUiSpaFallbackFilter implements Filter {

  /** Default constructor for servlet container instantiation. */
  public PSWebUiSpaFallbackFilter() {}

  /** SPA entry tokens (lockstep with TS SPA_ENTRIES). */
  static final Set<String> SPA_ENTRIES =
      Set.of(
          "home",
          "publish",
          "workflow",
          "admin",
          "widget-builder",
          "developer",
          "design",
          "architecture",
          "explorer",
          "profile",
          "assembly",
          "editor",
          "actionpage",
          "unavailable");

  private static final String APP_PREFIX = "/cm/app";
  private static final String PAGES_PREFIX = "/cm/pages/app";
  /** Canonical static image tree (not under the SPA mount). */
  private static final String CANONICAL_IMAGES = "/cm/images";
  /**
   * Retired legacy Swagger-UI 2.x API-doc viewer directory (#5672). The webapp welcome-file list
   * only covers {@code index.jsp}, so a directory request for {@code /cm/api/} would 404 even
   * though the dependency-free retirement redirect ({@code index.html} → {@code /openapi/}) ships
   * in the WAR. Forward directory requests at the static page instead of widening the global
   * welcome-file list (which would also expose vendored library test pages).
   */
  private static final String RETIRED_API_DIR = "/cm/api";
  /** Static retirement redirect page for the legacy API-doc viewer (#5672). */
  private static final String RETIRED_API_INDEX = "/cm/api/index.html";

  @Override
  public void init(FilterConfig filterConfig) {
    // no-op
  }

  @Override
  public void destroy() {
    // no-op
  }

  @Override
  public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
      throws IOException, ServletException {
    if (!(request instanceof HttpServletRequest) || !(response instanceof HttpServletResponse)) {
      chain.doFilter(request, response);
      return;
    }
    HttpServletRequest httpReq = (HttpServletRequest) request;
    String method = httpReq.getMethod();
    if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
      chain.doFilter(request, response);
      return;
    }

    String pathWithinContext = pathWithinContext(httpReq);
    String retiredLocation =
        buildRetiredJspRedirectLocation(pathWithinContext, httpReq.getQueryString());
    if (retiredLocation != null) {
      HttpServletResponse httpResp = (HttpServletResponse) response;
      httpResp.setStatus(HttpServletResponse.SC_MOVED_PERMANENTLY);
      httpResp.setHeader(
          "Location", withContextPath(httpReq.getContextPath(), retiredLocation));
      return;
    }

    String imageRemap = buildStaticImageRemapPath(pathWithinContext);
    if (imageRemap != null) {
      RequestDispatcher remapDispatcher = request.getRequestDispatcher(imageRemap);
      if (remapDispatcher != null) {
        remapDispatcher.forward(request, response);
        return;
      }
    }

    String retirementForward = buildRetirementForwardPath(pathWithinContext);
    if (retirementForward != null) {
      RequestDispatcher retirementDispatcher = request.getRequestDispatcher(retirementForward);
      if (retirementDispatcher != null) {
        retirementDispatcher.forward(request, response);
        return;
      }
    }

    String forward = buildSpaForwardPath(pathWithinContext, httpReq.getQueryString());
    if (forward == null) {
      chain.doFilter(request, response);
      return;
    }

    RequestDispatcher dispatcher = request.getRequestDispatcher(forward);
    if (dispatcher == null) {
      chain.doFilter(request, response);
      return;
    }
    dispatcher.forward(request, response);
  }

  /**
   * Path inside the webapp (context path stripped). Never null; starts with {@code /} when
   * non-empty.
   */
  static String pathWithinContext(HttpServletRequest request) {
    String uri = request.getRequestURI();
    if (uri == null) {
      return "";
    }
    String context = request.getContextPath();
    if (context != null && !context.isEmpty() && uri.startsWith(context)) {
      uri = uri.substring(context.length());
    }
    // Decode is left to the container for path info; strip semicolon matrix params
    int semi = uri.indexOf(';');
    if (semi >= 0) {
      uri = uri.substring(0, semi);
    }
    if (uri.isEmpty()) {
      return "/";
    }
    return uri;
  }

  /**
   * 301 Location for retired classic JSP bookmarks (#3587 Architecture, #3473 editAsset, #6095
   * legacy workflow/admin hosts, #6140 scheduler console, #6139 workflow dialog panes, #8074
   * primary mount bridges, #8344 legacy WebUI fragments).
   *
   * <p>The JSP hosts are no longer in the WAR. Bookmarks still land on the SPA via {@link
   * PSLegacyViewRedirect}. Other JSPs return {@code null} (pass through).
   *
   * @param pathWithinContext webapp path (context may still be present if the container did not
   *     strip it); may be null
   * @param queryString raw query without {@code ?}; may be null
   * @return SPA Location starting with {@code /cm/app/?view=}, or {@code null}
   */
  static String buildRetiredJspRedirectLocation(String pathWithinContext, String queryString) {
    if (pathWithinContext == null || pathWithinContext.isEmpty()) {
      return null;
    }
    String lower = pathWithinContext.toLowerCase(Locale.ROOT);
    if (PSEditorHostRedirect.isRetiredArchitectureJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("arch", queryString);
    }
    if (PSEditorHostRedirect.isRetiredEditAssetJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("editor", queryString);
    }
    if (PSEditorHostRedirect.isRetiredWorkflowAdminJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("admin", queryString);
    }
    if (PSEditorHostRedirect.isRetiredSchedulerAdminJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("admin", queryString);
    }
    if (PSEditorHostRedirect.isRetiredWorkflowDialogJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("editor", queryString);
    }
    if (PSEditorHostRedirect.isRetiredDesignJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("design", queryString);
    }
    if (PSEditorHostRedirect.isRetiredPublishJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("publish", queryString);
    }
    if (PSEditorHostRedirect.isRetiredDashboardJsp(lower)) {
      // PR-7: gadgets live on Home; default section=gadgets when the bookmark
      // carries no section (mirrors the ?view=dash dispatcher branch, #8074).
      return PSLegacyViewRedirect.buildLocation(
          "home", withDefaultParam(queryString, "section", "gadgets"));
    }
    if (PSEditorHostRedirect.isRetiredUsersJsp(lower)) {
      // #8074: users live in AdminShell; default tab=users when absent.
      return PSLegacyViewRedirect.buildLocation(
          "admin", withDefaultParam(queryString, "tab", "users"));
    }
    if (PSEditorHostRedirect.isRetiredWebmgtJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("editor", queryString);
    }
    if (PSEditorHostRedirect.isRetiredExplorerBridgeJsp(lower)) {
      return PSLegacyViewRedirect.buildLocation("explorer", queryString);
    }
    if (PSEditorHostRedirect.isRetiredContentJsp(lower)) {
      // #8344: Dojo ui/content fragments are deleted (except MetaDataTable.jsp,
      // which is not in the retired set and passes through); content browsing,
      // search, and creation live in the Explorer SPA shell.
      return PSLegacyViewRedirect.buildLocation("explorer", queryString);
    }
    if (PSEditorHostRedirect.isRetiredProcessMonitorJsp(lower)) {
      // #8344: the Process Monitor popup host is deleted; the monitor lives on
      // SPA Home gadgets (ProcessMonitorWidget). Default section=gadgets when
      // the bookmark carries no section (mirrors the dashboard 301, #8074).
      return PSLegacyViewRedirect.buildLocation(
          "home", withDefaultParam(queryString, "section", "gadgets"));
    }
    if (PSEditorHostRedirect.isRetiredActiveAssemblyJsp(lower)) {
      // #8344: AA UserStatus / about-help fragments are deleted; stragglers
      // land on the SPA Assembly entry instead of the CMS 404 page.
      return PSLegacyViewRedirect.buildLocation("assembly", queryString);
    }
    return null;
  }

  /**
   * Query string with a {@code name=value} default prepended when no {@code name=} parameter is
   * present. Preserves an explicit caller value (e.g. a {@code section=} the bookmark already
   * carries); never null.
   *
   * @param queryString raw query without {@code ?}; may be null
   * @param name parameter name to default; never null
   * @param value default value; never null
   * @return defaulted query string
   */
  public static String withDefaultParam(String queryString, String name, String value) {
    String extra = name + "=" + value;
    if (queryString == null || queryString.isEmpty()) {
      return extra;
    }
    for (String pair : queryString.split("&")) {
      int eq = pair.indexOf('=');
      String key = eq < 0 ? pair : pair.substring(0, eq);
      if (key.equalsIgnoreCase(name)) {
        return queryString;
      }
    }
    return extra + "&" + queryString;
  }

  /**
   * True when {@code lowerPath} is a retired Architecture JSP bookmark (app or pages tree). Accepts
   * an optional leading context prefix such as {@code /rhythmyx} when {@link
   * #pathWithinContext(HttpServletRequest)} could not strip it.
   */
  static boolean isRetiredArchitectureJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredArchitectureJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired legacy workflow/admin host JSP (#6095, FR-002).
   * Accepts an optional leading context prefix such as {@code /rhythmyx} when {@link
   * #pathWithinContext(HttpServletRequest)} could not strip it.
   */
  static boolean isRetiredWorkflowAdminJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredWorkflowAdminJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired primary mount-bridge Design JSP (#8074): {@code
   * admin.jsp} or {@code editTemplate.jsp} in the app or pages tree. Bookmarks 301 to SPA Design.
   */
  static boolean isRetiredDesignJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredDesignJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is the retired {@code publish.jsp} bridge JSP (#8074, app or pages
   * tree). Bookmarks 301 to SPA Publish.
   */
  static boolean isRetiredPublishJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredPublishJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is the retired {@code dashboard.jsp} bridge JSP (#8074, app or
   * pages tree). Gadgets live on SPA Home (PR-7); bookmarks 301 to {@code ?view=home}.
   */
  static boolean isRetiredDashboardJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredDashboardJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is the retired {@code users.jsp} bridge JSP (#8074, app or pages
   * tree). User/role management lives in SPA Admin; bookmarks 301 to {@code ?view=admin}.
   */
  static boolean isRetiredUsersJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredUsersJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is the retired {@code webmgt.jsp} bridge JSP (#8074, app or pages
   * tree). Page editing lives in the SPA Editor host; bookmarks 301 to {@code ?view=editor}.
   */
  static boolean isRetiredWebmgtJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredWebmgtJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired residual Explorer bridge dialog JSP (#8173, child of
   * #4530, plus the #8075 folderSecurity pilot): the six {@code *Modern.jsp} pilot hosts whose
   * components mount in the Explorer SPA shell. Bookmarks 301 to {@code ?view=explorer}.
   */
  static boolean isRetiredExplorerBridgeJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredExplorerBridgeJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired scheduler-console bookmark (#6140, FR-002): a
   * deleted {@code ui/admin} scheduler page or {@code ui/admin/tools} ConsistencyChecker page
   * in {@code .jsp} or {@code .faces} spelling.
   */
  static boolean isRetiredSchedulerAdminJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredSchedulerAdminJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired workflow dialog-pane bookmark (#6139, FR-002): a
   * deleted {@code ui/activeassembly/workflow} dialog fragment.
   */
  static boolean isRetiredWorkflowDialogJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredWorkflowDialogJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired Dojo {@code ui/content} dialog JSP
   * (#8344, child of #4530). {@code MetaDataTable.jsp} is not retired and
   * passes through.
   */
  static boolean isRetiredContentJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredContentJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is the retired {@code PercProcessMonitor.jsp}
   * popup host (#8344, app or pages tree). Bookmarks 301 to SPA Home gadgets.
   */
  static boolean isRetiredProcessMonitorJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredProcessMonitorJsp(lowerPath);
  }

  /**
   * True when {@code lowerPath} is a retired AA status/help JSP (#8344):
   * {@code UserStatus.jsp} or {@code help/aboutaahelp.jsp}. Bookmarks 301 to
   * the SPA Assembly entry.
   */
  static boolean isRetiredActiveAssemblyJsp(String lowerPath) {
    return PSEditorHostRedirect.isRetiredActiveAssemblyJsp(lowerPath);
  }

  /**
   * Prefix a root-relative Location with the servlet context path when the container deploys the
   * WAR under a non-empty context ({@code /Rhythmyx}).
   *
   * @param contextPath {@code request.getContextPath()}; may be null or empty
   * @param location root-relative Location from {@link PSLegacyViewRedirect}; never rewritten when
   *     null/empty or already context-prefixed
   * @return never null when {@code location} is non-null
   */
  public static String withContextPath(String contextPath, String location) {
    if (location == null || location.isEmpty()) {
      return location;
    }
    if (contextPath == null || contextPath.isEmpty() || "/".equals(contextPath)) {
      return location;
    }
    String ctx = contextPath;
    if (ctx.endsWith("/")) {
      ctx = ctx.substring(0, ctx.length() - 1);
    }
    if (!location.startsWith("/")
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6145,
        // same as #5898/#5910/#5927) — slashes join the servlet context path and a
        // root-relative URL Location header, never a filesystem path.
        || location.startsWith(ctx + "/")
        || location.equals(ctx)) {
      return location;
    }
    // mkd-code-review[paths.hardcoded_sep]: URL join, not a filesystem path — see adjudication above (issue #6145).
    return ctx + location;
  }

  /**
   * Remap misplaced SPA-mount image URLs onto the real {@code /cm/images} tree.
   *
   * <p>Editor chrome historically requested {@code /cm/pages/app/images/icons/editor/*.png} (and
   * {@code /cm/app/images/...}) after a dual-tree rewrite. Those paths 404 because assets live at
   * {@code /cm/images/...}. Returning a forward path here serves the file without waiting on JSP
   * callers to be updated.
   *
   * @return canonical {@code /cm/images/...} path, or {@code null} when this is not a remappable
   *     image request
   */
  static String buildStaticImageRemapPath(String pathWithinContext) {
    if (pathWithinContext == null || pathWithinContext.isEmpty()) {
      return null;
    }
    String lower = pathWithinContext.toLowerCase(Locale.ROOT);
    String misplacedPrefix;
    if (lower.startsWith(PAGES_PREFIX + "/images/")) {
      misplacedPrefix = PAGES_PREFIX + "/images";
    } else if (lower.startsWith(APP_PREFIX + "/images/")) {
      misplacedPrefix = APP_PREFIX + "/images";
    } else {
      return null;
    }
    if (!isRemappableImageExtension(lower)) {
      return null;
    }
    String rest = pathWithinContext.substring(misplacedPrefix.length());
    if (rest.isEmpty() || "/".equals(rest)) {
      return null;
    }
    String[] segments = rest.split("/");
    for (String seg : segments) {
      if (seg.isEmpty()) {
        continue;
      }
      if (isUnsafePathSegment(seg)) {
        return null;
      }
    }
    return CANONICAL_IMAGES + rest;
  }

  private static boolean isRemappableImageExtension(String lowerPath) {
    return lowerPath.endsWith(".png")
        || lowerPath.endsWith(".gif")
        || lowerPath.endsWith(".jpg")
        || lowerPath.endsWith(".jpeg")
        || lowerPath.endsWith(".svg")
        || lowerPath.endsWith(".ico")
        || lowerPath.endsWith(".webp");
  }

  /**
   * Forward path for the retired legacy API-doc viewer directory (#5672).
   *
   * <p>Directory requests for {@code /cm/api} (with or without trailing slash) forward to the
   * static retirement redirect ({@code /cm/api/index.html} → {@code /openapi/}). Suffix matching
   * tolerates an unstripped context prefix such as {@code /Rhythmyx} (same convention as {@link
   * PSEditorHostRedirect#isRetiredArchitectureJsp}). The index page itself and any other path
   * return {@code null} (pass through).
   *
   * @param pathWithinContext e.g. {@code /cm/api/} or {@code /Rhythmyx/cm/api}; may be null
   * @return {@code /cm/api/index.html}, or {@code null} when this is not the retirement directory
   */
  static String buildRetirementForwardPath(String pathWithinContext) {
    if (pathWithinContext == null || pathWithinContext.isEmpty()) {
      return null;
    }
    String lower = pathWithinContext.toLowerCase(Locale.ROOT);
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6145,
    // same as #5898/#5910/#5927) — slashes separate URL/webapp path segments for
    // request-URI matching, never a filesystem path.
    String retiredApiDirSlash = RETIRED_API_DIR + "/";
    if (lower.equals(RETIRED_API_DIR)
        || lower.equals(retiredApiDirSlash)
        || lower.endsWith(RETIRED_API_DIR)
        || lower.endsWith(retiredApiDirSlash)) {
      return RETIRED_API_INDEX;
    }
    return null;
  }

  /**
   * Build an internal forward path to {@code spa.jsp?entry=…} when {@code pathWithinContext} is a
   * path-based SPA client route; otherwise {@code null} (pass through).
   *
   * @param pathWithinContext e.g. {@code /cm/app/home/library} or {@code /Rhythmyx}-stripped form
   * @param queryString raw query without {@code ?}, may be null
   */
  static String buildSpaForwardPath(String pathWithinContext, String queryString) {
    if (pathWithinContext == null || pathWithinContext.isEmpty()) {
      return null;
    }
    // Never rewrite explicit resources
    String lower = pathWithinContext.toLowerCase(Locale.ROOT);
    if (lower.endsWith(".jsp")
        || lower.endsWith(".js")
        || lower.endsWith(".css")
        || lower.endsWith(".map")
        || lower.endsWith(".png")
        || lower.endsWith(".gif")
        || lower.endsWith(".jpg")
        || lower.endsWith(".jpeg")
        || lower.endsWith(".svg")
        || lower.endsWith(".ico")
        || lower.endsWith(".woff")
        || lower.endsWith(".woff2")
        || lower.endsWith(".ttf")
        || lower.contains("/cm/modern/")) {
      return null;
    }

    String prefix;
    String remainder;
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6145,
    // same as #5898/#5910/#5927) — slashes separate URL/webapp path segments for
    // request-URI matching, never a filesystem path.
    if (pathWithinContext.equals(APP_PREFIX) || pathWithinContext.startsWith(APP_PREFIX + "/")) {
      prefix = APP_PREFIX;
      remainder =
          pathWithinContext.length() == APP_PREFIX.length()
              ? ""
              : pathWithinContext.substring(APP_PREFIX.length());
    } else if (pathWithinContext.equals(PAGES_PREFIX)
        // mkd-code-review[paths.hardcoded_sep]: URL prefix join, not a filesystem path — see adjudication above (issue #6145).
        || pathWithinContext.startsWith(PAGES_PREFIX + "/")) {
      prefix = PAGES_PREFIX;
      remainder =
          pathWithinContext.length() == PAGES_PREFIX.length()
              ? ""
              : pathWithinContext.substring(PAGES_PREFIX.length());
    } else {
      return null;
    }

    // /cm/app or /cm/app/ alone → index.jsp / dispatcher, not SPA path route
    if (remainder.isEmpty() || "/".equals(remainder)) {
      return null;
    }
    if (!remainder.startsWith("/")) {
      return null;
    }

    // Split path segments (ignore empty from trailing slash)
    String trimmed = remainder;
    while (trimmed.startsWith("/")) {
      trimmed = trimmed.substring(1);
    }
    while (trimmed.endsWith("/")) {
      trimmed = trimmed.substring(0, trimmed.length() - 1);
    }
    if (trimmed.isEmpty()) {
      return null;
    }
    // split on non-empty trimmed path always yields length >= 1
    String[] segments = trimmed.split("/");

    // Reject path traversal / odd segments (decoded + encoded forms — Kilo #1542)
    for (String seg : segments) {
      if (isUnsafePathSegment(seg)) {
        return null;
      }
    }

    String entry = segments[0].toLowerCase(Locale.ROOT);
    if ("widgetbuilder".equals(entry)) {
      entry = "widget-builder";
    }
    if ("arch".equals(entry) || "navigation".equals(entry)) {
      entry = "architecture";
    }
    if (!SPA_ENTRIES.contains(entry)) {
      return null;
    }

    StringBuilder forward = new StringBuilder(prefix).append("/spa.jsp?entry=");
    forward.append(urlEncode(entry));

    if (segments.length >= 2) {
      String second = segments[1];
      if ("home".equals(entry)
          || "publish".equals(entry)
          || "developer".equals(entry)
          || "design".equals(entry)) {
        forward.append("&section=").append(urlEncode(second));
      } else if ("workflow".equals(entry) || "admin".equals(entry)) {
        forward.append("&tab=").append(urlEncode(second));
      } else if ("architecture".equals(entry)) {
        // Site name path segment (#3094) → query site=
        forward.append("&site=").append(urlEncode(second));
      }
      // explorer / widget-builder / unavailable: ignore extra path segments
    }

    if (queryString != null && !queryString.isBlank()) {
      // Preserve allowlisted deep-link params (path, siteId, serverId, section, tab, …)
      // without duplicating entry if already present.
      String[] pairs = queryString.split("&");
      for (String pair : pairs) {
        if (pair.isEmpty()) {
          continue;
        }
        int eq = pair.indexOf('=');
        String key = eq >= 0 ? pair.substring(0, eq) : pair;
        if ("entry".equalsIgnoreCase(key)) {
          continue;
        }
        forward.append('&').append(pair);
      }
    }
    return forward.toString();
  }

  private static String urlEncode(String raw) {
    return URLEncoder.encode(raw, StandardCharsets.UTF_8);
  }

  /**
   * True when a path segment must not be forwarded as an SPA route segment. Rejects empty segments,
   * {@code ..}, backslashes, embedded slashes after decode, and URL-encoded dot sequences ({@code
   * %2e%2e}) for defense-in-depth when the container leaves encoding in {@code getRequestURI()}.
   */
  static boolean isUnsafePathSegment(String segment) {
    if (segment == null || segment.isEmpty()) {
      return true;
    }
    if (segment.indexOf('\\') >= 0) {
      return true;
    }
    // Raw encoded traversal (case-insensitive), before or without decode
    String lower = segment.toLowerCase(Locale.ROOT);
    if (lower.contains("%2e") || lower.contains("%252e")) {
      return true;
    }
    if ("..".equals(segment) || ".".equals(segment)) {
      return true;
    }
    String decoded = segment;
    try {
      decoded = URLDecoder.decode(segment, StandardCharsets.UTF_8);
      // Double-encoded payloads
      if (decoded.contains("%")) {
        decoded = URLDecoder.decode(decoded, StandardCharsets.UTF_8);
      }
    } catch (IllegalArgumentException ex) {
      // Malformed escape — do not forward
      return true;
    }
    if ("..".equals(decoded) || ".".equals(decoded)) {
      return true;
    }
    // Reject decode that introduces path separators (encoded slash in segment)
    if (decoded.indexOf('/') >= 0 || decoded.indexOf('\\') >= 0) {
      return true;
    }
    return false;
  }
}
