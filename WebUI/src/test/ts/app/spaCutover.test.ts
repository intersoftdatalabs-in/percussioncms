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

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const webappRoot = resolve(__dirname, "../../../main/webapp");
const appIndex = resolve(webappRoot, "cm/app/index.jsp");
const pagesIndex = resolve(webappRoot, "cm/pages/app/index.jsp");

function read(path: string): string {
  // Normalize CRLF/LF so dual-tree equality is portable on Windows checkouts.
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walkFiles(full, acc);
    } else {
      acc.push(full);
    }
  }
  return acc;
}

/** Pull quoted entries from a JSP `String[] name = new String[]{ ... };` block. */
function extractStringArray(text: string, name: string): string[] {
  const re = new RegExp(
    `String\\[\\]\\s+${name}\\s*=\\s*new String\\[\\]\\{([\\s\\S]*?)\\};`,
  );
  const match = text.match(re);
  expect(match, `${name} array`).toBeTruthy();
  return [...match![1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]);
}

/** Product host JSPs deleted in PR-8 (SPA owns these surfaces). */
const DELETED_PRODUCT_HOSTS = [
  "cm/app/homeModern.jsp",
  "cm/app/publishModern.jsp",
  "cm/app/adminModern.jsp",
  "cm/app/adminWorkflowModern.jsp",
  "cm/app/widgetBuilderModern.jsp",
  "cm/app/unavailableModern.jsp",
  "cm/app/explorerModern.jsp",
  "cm/pages/app/homeModern.jsp",
  "cm/pages/app/publishModern.jsp",
  "cm/pages/app/widgetBuilderModern.jsp",
  "cm/pages/app/unavailableModern.jsp",
  "cm/pages/app/explorerModern.jsp",
  "cm/app/includes/retired_modern_redirect.jsp",
  "cm/pages/app/includes/retired_modern_redirect.jsp",
  "cm/app/includes/modern_shell_head.jsp",
  "rxlogin-classic.jsp",
  // #3587: leftover Architecture JSP host retired; filter 301 keeps bookmarks
  "cm/app/siteArchitecture.jsp",
  "cm/pages/app/siteArchitecture.jsp",
  // #3473: leftover Data Flow / CM1 asset editor JSP
  "cm/app/editAsset.jsp",
  "cm/pages/app/editAsset.jsp",
] as const;

/** Bridge retired in #8173 (child of #4530): all six residual *Modern.jsp pilot
 * hosts deleted; the Explorer SPA shell owns every mounted component
 * (ContentBrowser, SearchPanel, ActionToolbar/ContextMenu, ClipboardPanel,
 * wizards, DependencyViewer/RelationshipsView). assetPicker was app-tree only. */
const RETIRED_EXPLORER_BRIDGE_HOSTS = [
  "cm/app/actionMenuModern.jsp",
  "cm/app/assetPickerModern.jsp",
  "cm/app/pagePickerModern.jsp",
  "cm/app/folderPickerModern.jsp",
  "cm/app/searchModern.jsp",
  "cm/app/us7AdvancedModern.jsp",
  "cm/pages/app/pagePickerModern.jsp",
  "cm/pages/app/folderPickerModern.jsp",
  "cm/pages/app/searchModern.jsp",
  "cm/pages/app/actionMenuModern.jsp",
  "cm/pages/app/us7AdvancedModern.jsp",
] as const;

/** Bridge retired in #8075: FolderSecurityPanel ships in the Explorer SPA shell. */
const RETIRED_BRIDGE_HOSTS = [
  "cm/app/folderSecurityModern.jsp",
  "cm/pages/app/folderSecurityModern.jsp",
] as const;

describe("PR-5 aggressive index.jsp SPA cutover (retained)", () => {
  it("maps modern views to spa.jsp?entry= (not *Modern.jsp product hosts)", () => {
    for (const indexPath of [appIndex, pagesIndex]) {
      const text = read(indexPath);
      expect(text).toContain("buildSpaEntryRedirect");
      expect(text).toContain("/cm/app/spa.jsp?");
      // Intent: SPA Location query starts with entry= (avoid coupling to JSP format)
      expect(text).toMatch(/"entry="\s*\)|entry=\s*"\s*\+/);
      expect(text).toMatch(/URLEncoder\.encode\(\s*entry\b/);
      // Must not forward product modern views to *Modern.jsp
      expect(text).not.toMatch(
        /legacyViews\.put\("home",\s*"homeModern\.jsp"\)/,
      );
      expect(text).not.toMatch(
        /legacyViews\.put\("publish",\s*"publishModern\.jsp"\)/,
      );
      expect(text).not.toMatch(
        /views\.put\("publish",\s*"publishModern\.jsp"\)/,
      );
      expect(text).not.toMatch(
        /views\.put\("home",\s*"homeModern\.jsp"\)/,
      );
      // #3473: leftover editor / editAsset are SPA, not webmgt.jsp / editAsset.jsp
      expect(text).not.toMatch(/legacyViews\.put\("editor",\s*"webmgt\.jsp"\)/);
      expect(text).not.toMatch(/legacyViews\.put\("editAsset",\s*"editAsset\.jsp"\)/);
      expect(extractStringArray(text, "spaViews")).toContain("editor");
      expect(text).toContain("PSEditorHostRedirect");
      expect(text).toMatch(/editasset/i);
      expect(text).not.toContain('"/cm/app/?view=editor"');
      // #3306: Design template list is SPA entry, not legacyViews design → admin.jsp
      expect(text).not.toMatch(/legacyViews\.put\("design",\s*"admin\.jsp"\)/);
      expect(text).toMatch(/"design"/);
      expect(text).toMatch(/entry\s*=\s*"design"|entry = "design"/);
      // #3094 / #3099: Architecture is SPA entry, not legacyViews arch → siteArchitecture.jsp
      expect(text).not.toMatch(
        /legacyViews\.put\("arch",\s*"siteArchitecture\.jsp"\)/,
      );
      expect(text).toMatch(/"arch"/);
      expect(text).toMatch(/"architecture"/);
      expect(text).toMatch(/entry\s*=\s*"architecture"|entry = "architecture"/);
    }
  });

  it("primary mount bridges are retired; filter+servlet keep bookmark 301 (#8074)", () => {
    // Pure React SPA wave: admin/editTemplate → design, publish → publish,
    // dashboard → home, users → admin, webmgt → editor.
    const retired: Array<{ file: string; view: string }> = [
      { file: "admin.jsp", view: "design" },
      { file: "editTemplate.jsp", view: "design" },
      { file: "publish.jsp", view: "publish" },
      { file: "dashboard.jsp", view: "home" },
      { file: "users.jsp", view: "admin" },
      { file: "webmgt.jsp", view: "editor" },
    ];
    for (const { file } of retired) {
      for (const tree of ["cm/app", "cm/pages/app"]) {
        expect(existsSync(resolve(webappRoot, `${tree}/${file}`)), `${tree}/${file}`).toBe(
          false,
        );
      }
      expect(existsSync(resolve(__dirname, `../../../../war/app/${file}`)), `war/app/${file}`).toBe(
        false,
      );
    }
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    for (const name of [
      "isRetiredDesignJsp",
      "isRetiredPublishJsp",
      "isRetiredDashboardJsp",
      "isRetiredUsersJsp",
      "isRetiredWebmgtJsp",
    ]) {
      expect(filter).toContain(name);
    }
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    for (const token of [
      "admin.jsp",
      "edittemplate.jsp",
      "publish.jsp",
      "dashboard.jsp",
      "users.jsp",
      "webmgt.jsp",
    ]) {
      expect(redirect).toContain(token);
    }
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredJspRedirectServlet");
    for (const { file, view } of retired) {
      expect(webXml).toContain(`/cm/app/${file}`);
      expect(webXml).toContain(`/cm/pages/app/${file}`);
      expect(webXml).toContain(`<param-value>${view}</param-value>`);
    }
    // No legacy JSP forwards remain in the dispatcher.
    for (const indexPath of [appIndex, pagesIndex]) {
      const text = read(indexPath);
      expect(text).not.toMatch(/legacyViews\.put\(/);
    }
    // Retired-bridge ?view= aliases route to SPA entries.
    const appText = read(appIndex);
    for (const view of ["dashboard", "users", "webmgt", "editTemplate"]) {
      expect(appText).toContain(`"${view}"`);
    }
    expect(appText).toMatch(/"dashboard"\.equals\(view\)/);
    expect(appText).toMatch(/"users"\.equals\(view\)/);
    expect(appText).toMatch(/"webmgt"\.equals\(view\)/);
    expect(appText).toMatch(/"editTemplate"\.equals\(view\)/);
    // Destination fidelity (Codex review): dashboard shares the dash Home
    // gadgets branch, webmgt shares editor item-param forwarding, and users
    // defaults to the Admin users tab.
    expect(appText).toMatch(/"dash"\.equals\(view\) \|\| "dashboard"\.equals\(view\)/);
    expect(appText).toMatch(/"editor"\.equals\(view\) \|\| "webmgt"\.equals\(view\)/);
    expect(appText).toMatch(/"users"\.equals\(view\)\)[\s\S]*?tab = "users"/);
    // #8074 fix: no dead early `else if ("dashboard") entry="home"` branch —
    // dashboard must reach the shared dash gadgets section block below.
    expect(appText).toMatch(
      /if \("dash"\.equals\(view\) \|\| "dashboard"\.equals\(view\)\)[\s\S]*?gadgets/,
    );
    expect(appText.match(/"dashboard"\.equals\(view\)/g)).toHaveLength(2);
    // #8074 fix: the admin tab branch must also fire for ?view=users so the
    // users-tab default is reachable (not stranded inside admin-only code).
    expect(appText).toMatch(/"admin"\.equals\(view\) \|\| "users"\.equals\(view\)/);
    expect(appText.match(/"users"\.equals\(view\)/g)).toHaveLength(3);
    // #8074 fix: ?view=editTemplate preserves the selected template — the
    // legacy memento (or a direct templateId/id param) is translated to
    // ?entry=design&templateId= via PSDesignDeepLink so the SPA opens the
    // template instead of an unselected library.
    expect(appText).toContain("PSDesignDeepLink");
    expect(appText).toMatch(
      /"design"\.equals\(view\) \|\| "editTemplate"\.equals\(view\)/,
    );
    expect(appText).toMatch(/resolveDesignTemplateId/);
    expect(appText).toMatch(/"&templateId="\)/);
    // Exact servlet mappings carry the same defaults for direct bookmarks.
    expect(webXml).toContain("<param-name>appendQuery</param-name>");
    expect(webXml).toContain("<param-value>section=gadgets</param-value>");
    expect(webXml).toContain("<param-value>tab=users</param-value>");
  });

  it("siteArchitecture.jsp host is retired; filter keeps bookmark 301 (#3587)", () => {
    const hosts = [
      resolve(webappRoot, "cm/app/siteArchitecture.jsp"),
      resolve(webappRoot, "cm/pages/app/siteArchitecture.jsp"),
    ];
    for (const jsp of hosts) {
      expect(existsSync(jsp), jsp).toBe(false);
    }
    expect(
      existsSync(resolve(__dirname, "../../../../war/app/siteArchitecture.jsp")),
    ).toBe(false);
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("buildRetiredJspRedirectLocation");
    expect(filter).toContain("isRetiredArchitectureJsp");
    expect(filter).toContain("SC_MOVED_PERMANENTLY");
    expect(filter).toContain("PSLegacyViewRedirect");
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    expect(redirect).toContain("sitearchitecture.jsp");
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredJspRedirectServlet");
    expect(webXml).toContain("/cm/app/siteArchitecture.jsp");
    expect(webXml).toContain("<param-value>arch</param-value>");
    expect(webXml).toContain("/cm/app/editAsset.jsp");
    expect(webXml).toContain("/cm/pages/app/editAsset.jsp");
    expect(webXml).toContain("<param-value>editor</param-value>");
  });

  it("editAsset.jsp host is retired; filter keeps bookmark 301 (#3473)", () => {
    const hosts = [
      resolve(webappRoot, "cm/app/editAsset.jsp"),
      resolve(webappRoot, "cm/pages/app/editAsset.jsp"),
    ];
    for (const jsp of hosts) {
      expect(existsSync(jsp), jsp).toBe(false);
    }
    expect(
      existsSync(resolve(__dirname, "../../../../war/app/editAsset.jsp")),
    ).toBe(false);
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("isRetiredEditAssetJsp");
  });

  it("legacy workflow/admin JSP hosts are retired; filter+servlet keep bookmark 301 (#6095)", () => {
    // FR-002 React-only mandate: five legacy hosts removed from the distribution.
    const retired = [
      "adminWorkflow.jsp",
      "percWorkflow.jsp",
      "percRoles.jsp",
      "percUsers.jsp",
      "percCategories.jsp",
    ];
    for (const file of retired) {
      const hosts = [
        resolve(webappRoot, `cm/app/${file}`),
        resolve(webappRoot, `cm/pages/app/${file}`),
      ];
      for (const jsp of hosts) {
        expect(existsSync(jsp), jsp).toBe(false);
      }
      expect(
        existsSync(resolve(__dirname, `../../../../war/app/${file}`)),
        `war/app/${file}`,
      ).toBe(false);
    }
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("isRetiredWorkflowAdminJsp");
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    expect(redirect).toContain("isRetiredWorkflowAdminJsp");
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredWorkflowAdminRedirect");
    for (const file of retired) {
      expect(webXml).toContain(`/cm/app/${file}`);
      expect(webXml).toContain(`/cm/pages/app/${file}`);
    }
    expect(webXml).toContain("<param-value>admin</param-value>");
  });

  it("scheduler-console JSPs are retired; filter+servlet keep bookmark 301 (#6140)", () => {
    // FR-002 React-only mandate: TasksSection/TaskLogsSection/TaskNotifications/
    // ToolsSection own these surfaces. #6160: TaskDetailLog retired — the TaskLogs
    // per-row detail affordance is its React replacement. #8175: console + index
    // retired — the Server Console tool is their React replacement. #8176: the
    // last two MyFaces/JSF Admin tools (ConvertVariant/RxFix) retired to React
    // Admin Tools. #8344: AdminAuthentication retired (uncompilable JSF auth
    // include; bookmarks 301 to SPA Admin via the scheduler-admin servlet).
    const retiredTop = [
      "AdminAuthentication.jsp",
      "ScheduledTask.jsp",
      "ScheduledTaskList.jsp",
      "RemoveConfirmation.jsp",
      "TaskLogs.jsp",
      "TaskDetailLog.jsp",
      "DeleteAllTaskLogWarning.jsp",
      "NoTaskLogSelectionWarning.jsp",
      "TaskNotificationEditor.jsp",
      "TaskNotificationList.jsp",
      "console.jsp",
      "index.jsp",
    ];
    const retiredTools = [
      "ConsistencyChecker.jsp",
      "ConsistencyCheckerReport.jsp",
      "ConsistencyCheckerReview.jsp",
      "RxFix.jsp",
      "RxFixPreview.jsp",
      "ConvertVariant.jsp",
      "ConvertVariantResult.jsp",
    ];
    for (const file of retiredTop) {
      expect(existsSync(resolve(webappRoot, `ui/admin/${file}`)), file).toBe(false);
    }
    for (const file of retiredTools) {
      expect(existsSync(resolve(webappRoot, `ui/admin/tools/${file}`)), file).toBe(false);
    }
    // No scheduler-console pages remain in the distribution. (The former
    // AdminAuthentication shared include was retired in #8344 and the former
    // ConvertVariant/RxFix includers were retired in #8176; the retiredTop
    // loop above pins AdminAuthentication.jsp deleted, and the .faces
    // spellings are mapped below alongside the .jsp URLs.)
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("isRetiredSchedulerAdminJsp");
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    expect(redirect).toContain("isRetiredSchedulerAdminJsp");
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredSchedulerAdminRedirect");
    for (const file of retiredTop) {
      expect(webXml).toContain(`/ui/admin/${file}`);
    }
    for (const file of retiredTools) {
      expect(webXml).toContain(`/ui/admin/tools/${file}`);
    }
    expect(webXml).toContain("/ui/admin/ScheduledTaskList.faces");
    expect(webXml).toContain("/ui/admin/TaskDetailLog.faces");
    expect(webXml).toContain("/ui/admin/console.faces");
    expect(webXml).toContain("/ui/admin/index.faces");
    expect(webXml).toContain("/ui/admin/tools/ConsistencyChecker.faces");
    expect(webXml).toContain("/ui/admin/tools/RxFix.faces");
    expect(webXml).toContain("/ui/admin/tools/ConvertVariant.faces");
    // /Rhythmyx-prefixed spellings: PSDispatcherFilter only strips the prefix for
    // its resourcePaths (/cm/ but not /ui/), so prefixed bookmarks need exact mappings.
    expect(webXml).toContain("/Rhythmyx/ui/admin/ScheduledTaskList.faces");
    expect(webXml).toContain("/Rhythmyx/ui/admin/TaskLogs.jsp");
    expect(webXml).toContain("/Rhythmyx/ui/admin/tools/ConsistencyChecker.faces");
    expect(webXml).toContain("<param-value>admin</param-value>");
    // Filter covers the /ui/admin tree so bypassed bookmarks still 301.
    expect(webXml).toContain("<url-pattern>/ui/admin/*</url-pattern>");
  });

  it("workflow dialog-pane JSPs are retired; filter+servlet keep editor 301 (#6139)", () => {
    // FR-002 React-only mandate: EditorWorkflowPanel (EditorHost edit mode) owns
    // in-context transitions, comment enforcement, and ad-hoc assignees via REST
    // (us4-item-transitions asserts zero legacy-CE requests). The Dojo
    // WorkflowActions.js dialog panes are deleted; stragglers 301 to the SPA
    // editor shell. Sibling UserStatus.jsp / help pages were retired in
    // #8344 under the AA status/help predicate (see the #8344 test below).
    const panes = [
      "workflowactions.jsp",
      "adhocsearch.jsp",
      "adhocresults.jsp",
    ];
    for (const file of panes) {
      expect(
        existsSync(resolve(webappRoot, `ui/activeassembly/workflow/${file}`)),
        file,
      ).toBe(false);
      expect(
        existsSync(resolve(__dirname, `../../../../war/app/${file}`)),
        `war/app/${file}`,
      ).toBe(false);
    }
    for (const rel of [
      "ui/activeassembly/UserStatus.jsp",
      "ui/activeassembly/help/aboutaahelp.jsp",
    ]) {
      // Retired in #8344 (see below); no longer kept in the distribution.
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("isRetiredWorkflowDialogJsp");
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    expect(redirect).toContain("isRetiredWorkflowDialogJsp");
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredWorkflowDialogsRedirect");
    for (const file of panes) {
      expect(webXml).toContain(`/ui/activeassembly/workflow/${file}`);
      expect(webXml).toContain(`/Rhythmyx/ui/activeassembly/workflow/${file}`);
    }
    expect(webXml).toContain("<param-value>editor</param-value>");
    // Filter covers the /ui/activeassembly/workflow tree so bypassed bookmarks
    // still 301 (same belt-and-braces as /ui/admin/* in #6140).
    expect(webXml).toContain("<url-pattern>/ui/activeassembly/workflow/*</url-pattern>");
  });

  it("legacy WebUI fragments are retired; bookmarks 301 to SPA (#8344)", () => {
    // Child of #4530. The uncompilable AdminAuthentication include, dead
    // layout/nav tags, Dojo ui/content dialogs (except MetaDataTable.jsp,
    // still referenced by sys_Templates.xsl), AA status/help fragments, the
    // unused classic cm/app includes, and PercProcessMonitor.jsp are deleted
    // from every shipped tree (src app/pages + war mirror); bookmarks 301 to
    // SPA Admin/Explorer/Home-gadgets/Assembly via filter + exact servlets.
    // perc_newSiteDialog.jsp was already retired by #8226 (stays deleted,
    // pinned by retired-legacy-template-editor.test.ts).
    const contentRetired = [
      "ContentBrowserDialog.jsp",
      "CreateItem.jsp",
      "addressbarpanel.jsp",
      "commandpanel.jsp",
      "filteringtable.jsp",
      "filterpanel.jsp",
      "searchpanel.jsp",
      "selecttemplate.jsp",
      "sitefolderparam.jsp",
      "sitesfolderpanel.jsp",
      "snippetpicker.jsp",
    ];
    for (const file of contentRetired) {
      expect(
        existsSync(resolve(webappRoot, `ui/content/${file}`)),
        file,
      ).toBe(false);
    }
    // Kept: MetaDataTable.jsp still ships (sys_Templates.xsl:3779).
    expect(
      existsSync(resolve(webappRoot, "ui/content/MetaDataTable.jsp")),
      "ui/content/MetaDataTable.jsp",
    ).toBe(true);
    // Dead header/layout/nav fragments (ui/header.jsp consumers
    // banner/error/userstatus now inline its stylesheet links).
    for (const rel of [
      "ui/header.jsp",
      "WEB-INF/tags/layout/admin.tag",
      "WEB-INF/tags/layout/publishing.tag",
      "WEB-INF/tags/layout/pubruntime.tag",
      "WEB-INF/tags/nav/adminbreadcrumbs.tag",
      "WEB-INF/tags/nav/editorbreadcrumbs.tag",
      "WEB-INF/tags/nav/listbreadcrumbs.tag",
      "WEB-INF/tags/nav/runtimebreadcrumbs.tag",
    ]) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
    for (const rel of ["ui/banner.jsp", "ui/error.jsp", "ui/userstatus.jsp"]) {
      const text = read(resolve(webappRoot, rel));
      expect(text, rel).not.toContain('file="header.jsp"');
      expect(text, rel).toContain("/sys_resources/css/templates.css");
    }
    // Unused classic cm/app includes + Process Monitor popup (app, pages,
    // and war mirrors).
    const includesRetired = [
      "includes/header.jsp",
      "includes/mainnav.jsp",
      "includes/finder.jsp",
      "includes/finder_js.jsp",
      "includes/content_toolbar.jsp",
      "includes/minuetCommonTemplates/alertTemplates.jsp",
      "includes/minuetCommonTemplates/navigationTemplates.jsp",
      "includes/serverEditors/serverEditor.jsp",
      "includes/serverEditors/propEditor.jsp",
      "includes/serverEditors/propReadOnlyEditor.jsp",
      "popups/PercProcessMonitor.jsp",
    ];
    for (const rel of includesRetired) {
      expect(
        existsSync(resolve(webappRoot, `cm/app/${rel}`)),
        `cm/app/${rel}`,
      ).toBe(false);
      expect(
        existsSync(resolve(webappRoot, `cm/pages/app/${rel}`)),
        `cm/pages/app/${rel}`,
      ).toBe(false);
      expect(
        existsSync(resolve(__dirname, `../../../../war/app/${rel}`)),
        `war/app/${rel}`,
      ).toBe(false);
    }
    // Kept classic includes still ship (importTemplate.jsp hosts, #8226).
    for (const rel of ["includes/common_js.jsp", "includes/common_css.jsp"]) {
      expect(
        existsSync(resolve(webappRoot, `cm/app/${rel}`)),
        `cm/app/${rel}`,
      ).toBe(true);
    }
    // The unvalidated view=popup redirect branch is closed in every tree.
    for (const p of [
      read(appIndex),
      read(pagesIndex),
      read(resolve(__dirname, "../../../../war/app/index.jsp")),
    ]) {
      expect(p).not.toContain('view.equals("popup")');
      // The removal note sits inside the scriptlet: it must be a Java
      // comment, never a JSP comment (Jasper cannot compile `<%--` there).
      expect(p).not.toContain("<%-- #8344");
      expect(p).toContain("// #8344: the unvalidated view=popup");
    }
    // ?view=assembly must dispatch to entry=assembly (not unavailable):
    // both src trees list it in spaViews and map entry=view for it.
    for (const p of [read(appIndex), read(pagesIndex)]) {
      expect(p).toContain('"assembly"');
      expect(p).toContain('"assembly".equals(view)');
    }
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("isRetiredContentJsp");
    expect(filter).toContain("isRetiredProcessMonitorJsp");
    expect(filter).toContain("isRetiredActiveAssemblyJsp");
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    expect(redirect).toContain("isRetiredContentJsp");
    expect(redirect).toContain("isRetiredProcessMonitorJsp");
    expect(redirect).toContain("isRetiredActiveAssemblyJsp");
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredContentRedirect");
    expect(webXml).toContain("PSRetiredActiveAssemblyRedirect");
    expect(webXml).toContain("/cm/app/popups/PercProcessMonitor.jsp");
    expect(webXml).toContain("/cm/pages/app/popups/PercProcessMonitor.jsp");
    expect(webXml).toContain("/ui/content/ContentBrowserDialog.jsp");
    expect(webXml).toContain("/Rhythmyx/ui/content/snippetpicker.jsp");
    expect(webXml).toContain("/ui/activeassembly/UserStatus.jsp");
    expect(webXml).toContain("<url-pattern>/ui/content/*</url-pattern>");
    // MetaDataTable.jsp is not retired: no redirect mapping for it.
    expect(webXml).not.toContain("/ui/content/MetaDataTable.jsp");
  });

  it("does not pack retired perc_architecture bundles (#3099)", () => {
    const bundles = resolve(
      __dirname,
      "../../../main/resources/minify/static-bundles.json",
    );
    const text = read(bundles);
    expect(text).not.toContain("perc_architecture.packed");
  });

  it("uses proxyURL prefix on SPA redirects", () => {
    const text = read(appIndex);
    expect(text).toContain("proxyURL");
    expect(text).toMatch(
      /\(proxyURL == null \? "" : proxyURL\) \+ "\/cm\/app\/spa\.jsp\?"/,
    );
    // Never emit hash fragments on server redirects
    expect(text).not.toMatch(/spa\.jsp\?[^"'\n]*#/);
    expect(text).not.toContain("spa.jsp#");
  });

  it("allowlists home/publish/workflow/admin deep-link tokens", () => {
    const text = read(appIndex);
    expect(text).toContain("HOME_SECTIONS");
    expect(text).toContain("PUBLISH_SECTIONS");
    expect(text).toContain("WORKFLOW_TABS");
    expect(text).toContain("ADMIN_TABS");
    // #8978: server ADMIN_TABS stays in lockstep with the client allowlist (sso tab).
    expect(extractStringArray(text, "ADMIN_TABS")).toContain("sso");
    // #9029 Slice 1: configuration catalog tab stays in the same lockstep.
    expect(extractStringArray(text, "ADMIN_TABS")).toContain("configuration");
    expect(text).toContain('"widget-builder"');
    expect(text).toContain('"developer"');
    expect(text).toContain("DEVELOPER_SECTIONS");
    expect(text).toContain("DESIGN_SECTIONS");
    // PR-7: dash maps to Home gadgets, not legacy dashboard.jsp
    expect(text).toContain('"gadgets"');
    expect(text).toMatch(/"dash"/);
    expect(text).not.toMatch(/legacyViews\.put\("dash",\s*"dashboard\.jsp"\)/);
  });

  it("dual-tree index.jsp files stay aligned for SPA cutover", () => {
    expect(read(appIndex)).toBe(read(pagesIndex));
  });

  it("retired-bridge aliases stay behind the admin/designer role gates (#8074)", () => {
    for (const indexPath of [appIndex, pagesIndex]) {
      const text = read(indexPath);
      const spa = extractStringArray(text, "spaViews");
      const admin = extractStringArray(text, "adminViews");
      const designer = extractStringArray(text, "designerViews");
      // users/editTemplate are SPA entries but must stay role-gated so a
      // non-Admin cannot reach entry=admin via ?view=users and a Contributor
      // cannot reach entry=design via ?view=editTemplate.
      expect(spa).toContain("users");
      expect(spa).toContain("editTemplate");
      expect(admin).toContain("users");
      expect(admin).toContain("editTemplate");
      expect(designer).toContain("editTemplate");
      expect(designer).not.toContain("users");
      // home / dash stay ungated (issue #3536).
      expect(admin).not.toContain("home");
      expect(admin).not.toContain("dash");
    }
  });

  it("explorer is an ungated spaView (not adminViews) so Designer landings are not reset", () => {
    for (const indexPath of [appIndex, pagesIndex]) {
      const text = read(indexPath);
      const spa = extractStringArray(text, "spaViews");
      const admin = extractStringArray(text, "adminViews");
      const designer = extractStringArray(text, "designerViews");
      expect(spa).toContain("explorer");
      // Gate at isAdminView && !admin: explorer must stay off adminViews.
      // designerViews is only consulted inside that gate — listing explorer
      // there would be a no-op and would not authorize Contributors.
      expect(admin).not.toContain("explorer");
      expect(designer).not.toContain("explorer");
      // #3473: leftover editor landing is SPA, still ungated like Home
      expect(spa).toContain("editor");
      expect(admin).not.toContain("editor");
    }
  });
});

describe("PR-8 delete obsolete product host JSPs", () => {
  it("retired product *Modern.jsp shells and classic login are gone", () => {
    for (const rel of DELETED_PRODUCT_HOSTS) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
  });

  it("residual Explorer bridge hosts are retired; SPA shell owns every panel (#8173)", () => {
    for (const rel of RETIRED_EXPLORER_BRIDGE_HOSTS) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
    // No PercModernUI.mount bridge host remains in either tree.
    for (const file of walkFiles(resolve(webappRoot, "cm"))) {
      expect(file.endsWith("Modern.jsp"), file).toBe(false);
    }
    // Bookmarks 301 to the Explorer SPA entry via exact servlet mappings
    // (belt-and-braces filter branch covers bypassed dispatch).
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("PSRetiredExplorerBridgeRedirect");
    for (const rel of RETIRED_EXPLORER_BRIDGE_HOSTS) {
      expect(webXml).toContain(`/${rel}`);
    }
    expect(webXml).toContain("<param-value>explorer</param-value>");
    const filter = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
      ),
    );
    expect(filter).toContain("isRetiredExplorerBridgeJsp");
    const redirect = read(
      resolve(
        __dirname,
        "../../../main/java/com/percussion/webui/util/PSEditorHostRedirect.java",
      ),
    );
    expect(redirect).toContain("isRetiredExplorerBridgeJsp");
    expect(redirect).toContain("actionmenumodern.jsp");
    expect(redirect).toContain("assetpickermodern.jsp");
    expect(redirect).toContain("us7advancedmodern.jsp");
    // No bridge-only registry entries to prune: every retired pilot mounted
    // a shared component that stays registered for its live SPA mount
    // (ContentBrowser in assembly/architecture pickers, the rest in the
    // Explorer shell). The only pilot-only host (FolderSecurityHost) left
    // with its JSP in #8075.
    const registry = read(
      resolve(__dirname, "../../../main/ts/registry.ts"),
    );
    for (const name of [
      "ContentBrowser",
      "SearchPanel",
      "ActionToolbar",
      "ContextMenu",
      "ClipboardPanel",
      "SiteCopyWizard",
      "SubfolderCopyWizard",
      "DependencyViewer",
      "RelationshipsView",
    ]) {
      expect(registry).toContain(name);
    }
  });

  it("folderSecurityModern bridge is retired; Explorer SPA shell owns the panel (#8075)", () => {
    for (const rel of RETIRED_BRIDGE_HOSTS) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
    expect(
      existsSync(resolve(__dirname, "../../../main/ts/contentExplorer/FolderSecurityHost.tsx")),
      "FolderSecurityHost.tsx",
    ).toBe(false);
    expect(
      existsSync(resolve(__dirname, "../contentExplorer/FolderSecurityHost.test.tsx")),
      "FolderSecurityHost.test.tsx",
    ).toBe(false);
    // Registry no longer mounts the retired pilot host; the panel stays registered.
    const registry = read(
      resolve(__dirname, "../../../main/ts/registry.ts"),
    );
    expect(registry).not.toContain("FolderSecurityHost");
    expect(registry).toContain("FolderSecurityPanel");
  });

  it("spa.jsp remains the authenticated SPA document (dual-tree aligned)", () => {
    const appSpa = resolve(webappRoot, "cm/app/spa.jsp");
    const pagesSpa = resolve(webappRoot, "cm/pages/app/spa.jsp");
    expect(existsSync(appSpa)).toBe(true);
    expect(existsSync(pagesSpa)).toBe(true);
    expect(read(appSpa)).toBe(read(pagesSpa));
    // SPA boot root (index.ts accepts perc-spa-root / root / perc-app-root)
    expect(read(appSpa)).toContain("perc-spa-root");
    // Home and all SPA chrome need TMX before the modern bundle
    expect(read(appSpa)).toContain("tmx/tmx.jsp");
  });


  it("rxlogin.jsp remains the React login host", () => {
    const login = resolve(webappRoot, "rxlogin.jsp");
    expect(existsSync(login)).toBe(true);
    const text = read(login);
    expect(text).toContain("perc-login-root");
    // Classic host file is gone; comment may still mention the name historically
    expect(existsSync(resolve(webappRoot, "rxlogin-classic.jsp"))).toBe(false);
    // #3219: default sys_redirect is the dispatcher (homepage resolve), not Home
    expect(text.replace(/\s+/g, " ")).toMatch(
      /String defaultRedirect\s*=\s*"\/cm\/app\/"\s*;/,
    );
    expect(text).not.toMatch(
      /String defaultRedirect\s*=\s*"\/cm\/app\/spa\.jsp\?entry=home"/,
    );
  });

  it("security conf no longer grants anonymous to deleted classic login", () => {
    const conf = resolve(
      webappRoot,
      "WEB-INF/config/security/system-security-conf.xml",
    );
    const text = read(conf);
    expect(text).toContain("/rxlogin.jsp");
    expect(text).not.toContain("rxlogin-classic.jsp");
  });

  it("actionMenu pilot is retired: opener bookmarks land on the SPA explorer entry (#8173)", () => {
    // The pilot host (which opened spa.jsp?entry=explorer instead of the deleted
    // explorerModern.jsp) is itself deleted; the 301 mapping carries the bookmark.
    for (const rel of [
      "cm/app/actionMenuModern.jsp",
      "cm/pages/app/actionMenuModern.jsp",
    ]) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
    const webXml = read(resolve(webappRoot, "WEB-INF/web.xml"));
    expect(webXml).toContain("/cm/app/actionMenuModern.jsp");
    expect(webXml).toContain("/cm/pages/app/actionMenuModern.jsp");
    expect(webXml).toContain("<param-value>explorer</param-value>");
  });
});

describe("PR-9 path-based SPA URLs + fallback filter", () => {
  it("web.xml registers PSWebUiSpaFallbackFilter for app and pages trees", () => {
    const webXml = resolve(webappRoot, "WEB-INF/web.xml");
    const text = read(webXml);
    expect(text).toContain("PSWebUiSpaFallbackFilter");
    expect(text).toContain("com.percussion.webui.filter.PSWebUiSpaFallbackFilter");
    expect(text).toContain("/cm/app/*");
    expect(text).toContain("/cm/pages/app/*");
  });

  it("filter source allowlists SPA entries and spa.jsp forward", () => {
    const filter = resolve(
      __dirname,
      "../../../main/java/com/percussion/webui/filter/PSWebUiSpaFallbackFilter.java",
    );
    const text = read(filter);
    expect(text).toContain("spa.jsp?entry=");
    expect(text).toContain("widget-builder");
    expect(text).toContain("explorer");
    expect(text).toContain("profile");
    expect(text).not.toMatch(/sendRedirect/);
  });
});

describe("leftover Data Flow CE HTML retirement (#3473)", () => {
  it("product SPA TypeScript does not open leftover CE requestors", () => {
    const root = resolve(__dirname, "../../../main/ts");
    const leftover =
      /['"`][^'"`\n]*(editAsset\.jsp|[?&]view=editor|checkoutedit\.xml|contenteditorurls\.html|sys_ceSupport\/)/i;
    const offenders: string[] = [];
    for (const file of walkFiles(root)) {
      if (!/\.(ts|tsx)$/.test(file)) {
        continue;
      }
      const text = read(file);
      const hits = text.split("\n").filter((line) => {
        const t = line.trim();
        if (t.startsWith("*") || t.startsWith("//") || t.startsWith("/*")) {
          return false;
        }
        return leftover.test(line);
      });
      if (hits.length) {
        offenders.push(file);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});

