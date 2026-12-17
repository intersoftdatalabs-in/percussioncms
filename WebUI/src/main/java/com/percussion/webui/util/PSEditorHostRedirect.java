/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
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
package com.percussion.webui.util;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Builds React Content Editor SPA redirects for leftover {@code ?view=editor} /
 * {@code perc_linkback_id} / {@code editAsset.jsp} bookmarks (#3473).
 *
 * <p>Does not open leftover Data Flow CE HTML. Data Flow Server remains platform I/O.
 */
public final class PSEditorHostRedirect {

  /** SPA document path (query contract). */
  public static final String SPA_EDITOR = "/cm/app/spa.jsp";

  private PSEditorHostRedirect() {}

  /**
   * Parse a numeric content id from a raw id or GUID {@code host-type-uuid} (last segment).
   *
   * @param raw may be null
   * @return decimal content id, or {@code null} when missing/invalid
   */
  public static String parseContentId(String raw) {
    if (raw == null) {
      return null;
    }
    String s = raw.trim();
    if (s.isEmpty() || "null".equalsIgnoreCase(s)) {
      return null;
    }
    if (s.chars().allMatch(Character::isDigit)) {
      return positiveIntToken(s);
    }
    int last = s.lastIndexOf('-');
    if (last >= 0 && last < s.length() - 1) {
      return parseContentId(s.substring(last + 1));
    }
    return null;
  }

  /**
   * Map leftover editor mode tokens onto the React host ({@code edit|view|promote}).
   *
   * @param raw may be null
   * @return never null
   */
  public static String normalizeMode(String raw) {
    if (raw == null) {
      return "edit";
    }
    String n = raw.trim().toLowerCase(Locale.ROOT);
    if (n.isEmpty()) {
      return "edit";
    }
    if ("view".equals(n)
        || "readonly".equals(n)
        || "read-only".equals(n)
        || "read_only".equals(n)) {
      return "view";
    }
    if ("promote".equals(n)) {
      return "promote";
    }
    return "edit";
  }

  /**
   * {@code spa.jsp?entry=editor} Location (optional contentId/mode). Never null.
   *
   * @param proxyURL proxy prefix; may be null
   * @param contentId parsed content id; may be null
   * @param mode already-normalized or raw mode; may be null
   * @return SPA Location starting with {@code /cm/app/spa.jsp?entry=editor}
   */
  public static String buildSpaRedirect(String proxyURL, String contentId, String mode) {
    return buildSpaRedirect(proxyURL, contentId, mode, null);
  }

  /**
   * {@code spa.jsp?entry=editor} Location with optional linkback warning. Never null.
   *
   * @param proxyURL proxy prefix; may be null
   * @param contentId parsed content id; may be null
   * @param mode already-normalized or raw mode; may be null
   * @param warningMessage failed linkback lookup text; omitted when blank
   * @return SPA Location starting with {@code /cm/app/spa.jsp?entry=editor}
   */
  public static String buildSpaRedirect(
      String proxyURL, String contentId, String mode, String warningMessage) {
    StringBuilder qs = new StringBuilder("entry=editor");
    String cid = parseContentId(contentId);
    if (cid != null) {
      qs.append("&contentId=").append(urlEncode(cid));
    }
    String normalized = normalizeMode(mode);
    qs.append("&mode=").append(urlEncode(normalized));
    if (warningMessage != null && !warningMessage.isBlank()) {
      qs.append("&warningMessage=").append(urlEncode(warningMessage.trim()));
    }
    String prefix = proxyURL == null ? "" : proxyURL;
    return prefix + SPA_EDITOR + "?" + qs;
  }

  /**
   * True when {@code lowerPath} is a retired {@code editAsset.jsp} bookmark (app or pages tree).
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages {@code editAsset.jsp}
   */
  public static boolean isRetiredEditAssetJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "editasset.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired {@code siteArchitecture.jsp} bookmark.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages architecture JSP
   */
  public static boolean isRetiredArchitectureJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "sitearchitecture.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired primary {@code PercModernUI.mount} bridge JSP
   * (#8074): {@code admin.jsp} or {@code editTemplate.jsp} in the app or pages tree. Both land on
   * SPA Design — {@code admin.jsp} already hard-redirected there (#3306) and the visual template
   * editor surface is owned by the Design SPA shell.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages retired Design JSP
   */
  public static boolean isRetiredDesignJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "admin.jsp")
        || isRetiredAppJsp(lowerPath, "edittemplate.jsp");
  }

  /**
   * True when {@code lowerPath} is the retired {@code publish.jsp} bridge JSP (#8074) in the app
   * or pages tree. Lands on SPA Publish (the stub already hard-redirected to {@code ?view=publish}).
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages retired Publish JSP
   */
  public static boolean isRetiredPublishJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "publish.jsp");
  }

  /**
   * True when {@code lowerPath} is the retired {@code dashboard.jsp} bridge JSP (#8074) in the app
   * or pages tree. Dashboard gadgets live on SPA Home (PR-7), so bookmarks land on {@code ?view=home}.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages retired Dashboard JSP
   */
  public static boolean isRetiredDashboardJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "dashboard.jsp");
  }

  /**
   * True when {@code lowerPath} is the retired {@code users.jsp} bridge JSP (#8074) in the app or
   * pages tree. User/role management lives in the unified SPA Admin shell (#6095 FR-002), so
   * bookmarks land on {@code ?view=admin}.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages retired Users JSP
   */
  public static boolean isRetiredUsersJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "users.jsp");
  }

  /**
   * True when {@code lowerPath} is the retired {@code webmgt.jsp} bridge JSP (#8074) in the app or
   * pages tree. Page editing lives in the SPA Editor host (#3473), so bookmarks land on {@code
   * ?view=editor}.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages retired WebMgt JSP
   */
  public static boolean isRetiredWebmgtJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "webmgt.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired residual {@code PercModernUI.mount} bridge dialog JSP
   * (#8173, child of #4530): the six {@code *Modern.jsp} pilot hosts — {@code actionMenuModern.jsp},
   * {@code assetPickerModern.jsp} (app tree only), {@code folderPickerModern.jsp}, {@code
   * pagePickerModern.jsp}, {@code searchModern.jsp}, {@code us7AdvancedModern.jsp} — plus the
   * {@code folderSecurityModern.jsp} pilot retired in #8075. The Explorer feature components live
   * in {@code ContentExplorerShell} ({@code spa.jsp?entry=explorer}); the retired picker dialogs
   * hosted {@code ContentBrowser}, which now mounts in the Assembly/Architecture SPA entries ({@code
   * entry=assembly} / {@code entry=architecture}). Retired bookmarks 301 to {@code ?view=explorer}.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages retired Explorer bridge JSP
   */
  public static boolean isRetiredExplorerBridgeJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "actionmenumodern.jsp")
        || isRetiredAppJsp(lowerPath, "assetpickermodern.jsp")
        || isRetiredAppJsp(lowerPath, "folderpickermodern.jsp")
        || isRetiredAppJsp(lowerPath, "foldersecuritymodern.jsp")
        || isRetiredAppJsp(lowerPath, "pagepickermodern.jsp")
        || isRetiredAppJsp(lowerPath, "searchmodern.jsp")
        || isRetiredAppJsp(lowerPath, "us7advancedmodern.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired legacy workflow/admin host JSP (#6095, FR-002): {@code
   * adminWorkflow.jsp}, {@code percWorkflow.jsp}, {@code percRoles.jsp}, {@code percUsers.jsp}, or
   * {@code percCategories.jsp} in the app or pages tree.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is an app or pages legacy workflow/admin JSP
   */
  public static boolean isRetiredWorkflowAdminJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "adminworkflow.jsp")
        || isRetiredAppJsp(lowerPath, "percworkflow.jsp")
        || isRetiredAppJsp(lowerPath, "percroles.jsp")
        || isRetiredAppJsp(lowerPath, "percusers.jsp")
        || isRetiredAppJsp(lowerPath, "perccategories.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired scheduler-console JSF bookmark (#6140, #6160,
   * #8175, FR-002): one of the deleted {@code ui/admin/*.jsp} scheduler pages ({@code
   * ScheduledTask}, {@code ScheduledTaskList}, {@code RemoveConfirmation}, {@code TaskLogs},
   * {@code DeleteAllTaskLogWarning}, {@code NoTaskLogSelectionWarning}, {@code
   * TaskNotificationEditor}, {@code TaskNotificationList}, {@code TaskDetailLog} — the last
   * replaced by the TaskLogs per-row detail affordance in #6160), the retired {@code console} /
   * {@code index} command-console hosts (React Server Console panel owns the surface in #8175),
   * or the deleted {@code ui/admin/tools/ConsistencyChecker*} trio, in either the {@code .jsp}
   * or the {@code .faces} spelling (JSF views bookmark as {@code .faces}).
   *
   * <p>Retired: the {@code console} / {@code index} command-console hosts (React
   * Server Console panel owns the surface in #8175), the former tool survivors
   * — {@code ConvertVariant*} and {@code RxFix*} — retired as of #8176 (React
   * Admin &rarr; System Tools), and {@code AdminAuthentication} as of #8344: the
   * JSF auth include imported the deleted {@code PSTopNavigation} bean (so it
   * could not compile if hit) and had zero JSP callers; bookmarks 301 to SPA
   * Admin via this predicate.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is a deleted scheduler-console bookmark
   */
  public static boolean isRetiredSchedulerAdminJsp(String lowerPath) {
    if (lowerPath == null) {
      return false;
    }
    return isRetiredSchedulerAdminFile(lowerPath, "adminauthentication")
        || isRetiredSchedulerAdminFile(lowerPath, "scheduledtask")
        || isRetiredSchedulerAdminFile(lowerPath, "scheduledtasklist")
        || isRetiredSchedulerAdminFile(lowerPath, "removeconfirmation")
        || isRetiredSchedulerAdminFile(lowerPath, "tasklogs")
        || isRetiredSchedulerAdminFile(lowerPath, "taskdetaillog")
        || isRetiredSchedulerAdminFile(lowerPath, "deletealltasklogwarning")
        || isRetiredSchedulerAdminFile(lowerPath, "notasklogselectionwarning")
        || isRetiredSchedulerAdminFile(lowerPath, "tasknotificationeditor")
        || isRetiredSchedulerAdminFile(lowerPath, "tasknotificationlist")
        || isRetiredSchedulerAdminFile(lowerPath, "console")
        || isRetiredSchedulerAdminFile(lowerPath, "index")
        || isRetiredSchedulerAdminTool(lowerPath, "consistencychecker")
        || isRetiredSchedulerAdminTool(lowerPath, "consistencycheckerreport")
        || isRetiredSchedulerAdminTool(lowerPath, "consistencycheckerreview")
        || isRetiredSchedulerAdminTool(lowerPath, "rxfix")
        || isRetiredSchedulerAdminTool(lowerPath, "rxfixpreview")
        || isRetiredSchedulerAdminTool(lowerPath, "convertvariant")
        || isRetiredSchedulerAdminTool(lowerPath, "convertvariantresult");
  }

  /** Scheduler-console bookmark under {@code /ui/admin/} in {@code .jsp}/{@code .faces} form. */
  private static boolean isRetiredSchedulerAdminFile(String lowerPath, String base) {
    return lowerPath.endsWith("/ui/admin/" + base + ".jsp")
        || lowerPath.endsWith("/ui/admin/" + base + ".faces");
  }

  /** Scheduler-console tool bookmark under {@code /ui/admin/tools/} in both spellings. */
  private static boolean isRetiredSchedulerAdminTool(String lowerPath, String base) {
    return lowerPath.endsWith("/ui/admin/tools/" + base + ".jsp")
        || lowerPath.endsWith("/ui/admin/tools/" + base + ".faces");
  }

  /**
   * True when {@code lowerPath} is a retired Active Assembly workflow dialog-pane JSP (#6139,
   * FR-002): one of the deleted {@code ui/activeassembly/workflow/} fragments ({@code
   * workflowactions.jsp}, {@code adhocsearch.jsp}, {@code adhocresults.jsp}). These were Dojo
   * dialog-pane fragments loaded by the legacy {@code WorkflowActions.js} editrc flow — never
   * bookmarkable pages (a direct GET without the assembler request context errors) — but the
   * predicate keeps any straggler on the bookmark-safe SPA-editor 301 instead of the CMS 404.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is a deleted workflow dialog-pane JSP
   */
  public static boolean isRetiredWorkflowDialogJsp(String lowerPath) {
    if (lowerPath == null) {
      return false;
    }
    return lowerPath.endsWith("/ui/activeassembly/workflow/workflowactions.jsp")
        || lowerPath.endsWith("/ui/activeassembly/workflow/adhocsearch.jsp")
        || lowerPath.endsWith("/ui/activeassembly/workflow/adhocresults.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired Dojo {@code ui/content} dialog JSP
   * (#8344, child of #4530): the eleven Dojo 0.4.3 fragments under {@code
   * ui/content} (all but {@code MetaDataTable.jsp}, which {@code
   * sys_Templates.xsl} still references and which keeps shipping). The
   * fragments loaded the deleted {@code dojo/dojo.js}, so they could not run;
   * content browsing/search/creation now live in the SPA Explorer shell and
   * template/snippet picking in the SPA Assembly host. Bookmarks 301 to
   * {@code ?view=explorer}.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is a deleted Dojo ui/content JSP
   */
  public static boolean isRetiredContentJsp(String lowerPath) {
    if (lowerPath == null) {
      return false;
    }
    return lowerPath.endsWith("/ui/content/contentbrowserdialog.jsp")
        || lowerPath.endsWith("/ui/content/createitem.jsp")
        || lowerPath.endsWith("/ui/content/addressbarpanel.jsp")
        || lowerPath.endsWith("/ui/content/commandpanel.jsp")
        || lowerPath.endsWith("/ui/content/filteringtable.jsp")
        || lowerPath.endsWith("/ui/content/filterpanel.jsp")
        || lowerPath.endsWith("/ui/content/searchpanel.jsp")
        || lowerPath.endsWith("/ui/content/selecttemplate.jsp")
        || lowerPath.endsWith("/ui/content/sitefolderparam.jsp")
        || lowerPath.endsWith("/ui/content/sitesfolderpanel.jsp")
        || lowerPath.endsWith("/ui/content/snippetpicker.jsp");
  }

  /**
   * True when {@code lowerPath} is the retired {@code PercProcessMonitor.jsp}
   * popup host (#8344, child of #4530) in the app or pages tree. The process
   * monitor now lives on SPA Home gadgets ({@code ProcessMonitorWidget}), so
   * bookmarks 301 to {@code ?view=home} (gadgets section).
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is the app or pages retired Process Monitor JSP
   */
  public static boolean isRetiredProcessMonitorJsp(String lowerPath) {
    return isRetiredAppJsp(lowerPath, "popups/percprocessmonitor.jsp");
  }

  /**
   * True when {@code lowerPath} is a retired Active Assembly status/help JSP
   * (#8344, child of #4530): {@code ui/activeassembly/UserStatus.jsp} (only
   * referenced by the legacy {@code ps/UserInfo.js}) and {@code
   * ui/activeassembly/help/aboutaahelp.jsp} (only referenced by the legacy
   * {@code ps/aa/controller.js}). These were dialog/help fragments, never
   * bookmarkable pages, but the predicate keeps any straggler on the
   * bookmark-safe SPA-assembly 301 instead of the CMS 404.
   *
   * @param lowerPath already lower-cased webapp path; may be null
   * @return true when the path is a deleted AA status/help JSP
   */
  public static boolean isRetiredActiveAssemblyJsp(String lowerPath) {
    if (lowerPath == null) {
      return false;
    }
    return lowerPath.endsWith("/ui/activeassembly/userstatus.jsp")
        || lowerPath.endsWith("/ui/activeassembly/help/aboutaahelp.jsp");
  }

  /**
   * Product-tree JSP bookmark: {@code …/cm/app/<file>} or {@code …/cm/pages/app/<file>}. Uses
   * suffix match so {@code /cm/app-editasset.jsp} is not a false positive.
   */
  static boolean isRetiredAppJsp(String lowerPath, String jspFile) {
    if (lowerPath == null || jspFile == null || jspFile.isBlank()) {
      return false;
    }
    String file = jspFile.toLowerCase(Locale.ROOT);
    return lowerPath.endsWith("/cm/app/" + file)
        || lowerPath.endsWith("/cm/pages/app/" + file);
  }

  private static String positiveIntToken(String digits) {
    try {
      long n = Long.parseLong(digits);
      if (n <= 0L || n > Integer.MAX_VALUE) {
        return null;
      }
      return Long.toString(n);
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static String urlEncode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }
}
