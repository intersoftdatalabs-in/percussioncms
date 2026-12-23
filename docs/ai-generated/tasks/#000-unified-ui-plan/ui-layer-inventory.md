# UI Layer Inventory & Technical Research

**Created**: 2026-02-27
**Reconciled**: 2026-12-20 (#8686) — retired JSF Publishing, GWT `PCM-PkgMgtUI/`, and CUI layers marked retired; React component list aligned with `WebUI/src/main/ts/registry.ts`. Dojo footprint section refreshed for the #1197/#8344/#8541 removals (#8830, verified 2026-12-22)
**Purpose**: Detailed technical inventory supporting the [Unified UI Plan](unified-ui-plan.md)

---

## Table of Contents

- [Dojo 0.4.3 Footprint (retired)](#dojo-043-footprint-retired)
- [Layer 1: Desktop Content Explorer](#layer-1-desktop-content-explorer-swingjavafx)
- [Layer 2: Rhythmyx Admin — MyFaces/JSF](#layer-2-rhythmyx-admin--myfacesjsf)
- [Layer 3: Rhythmyx Publishing — MyFaces/JSF](#layer-3-rhythmyx-publishing--myfacesjsf)
- [Layer 4: Package Manager — GWT/SmartGWT](#layer-4-package-manager--gwtsmartgwt)
- [Layer 5: WebUI Legacy — jQuery/Backbone](#layer-5-webui-legacy--jquerybackbone)
- [Layer 6: Contributor UI — RequireJS/Knockout](#layer-6-contributor-ui--requirejsknockout)
- [Layer 7: React Modern](#layer-7-react-modern)
- [Layer 8: Eclipse Workbench](#layer-8-eclipse-workbench-external)
- [Feature-to-Layer Matrix](#feature-to-layer-matrix)
- [Dojo API Surface Catalog](#dojo-api-surface-catalog-track-a-reference)

---

## Dojo 0.4.3 Footprint (retired)

**Status (verified 2026-12-22, #8830): deleted.** The vendored Dojo 0.4.3 tree was removed
in #1197, the WebUI Dojo dialog fragments in #8344, and the `ps.*` Active Assembly runtime
in #8541. No Dojo runtime, `dojoType` markup, or `ps.*` module remains in the product tree;
the tables below are the historical record with per-path current status. Guards:
`PSLegacyUiRetirementTest` (`system` module — `dojoPsRuntimeFilesAreRemoved`,
`xslCallSitesHaveNoDojoReferences`, `javaHandlersHaveNoDojoReferences`),
`retired-dojo-ps-runtime.test.ts` (WebUI Vitest), and
`classic-import-template-xss.spec.js` (perc-qa-automation Playwright).

### Former vendor distribution (deleted #1197)

Root was `system/cms/content/applications/sys_resources/ApplicationFiles/dojo/` (~1,477
files). Its former contents, all deleted with the tree:

|              Former path               |                    Former description                    |
|----------------------------------------|----------------------------------------------------------|
| `dojo/dojo.js`                         | Compiled/minified bootstrap (declared version 0.4.3)     |
| `dojo/dojo.js.uncompressed.js`         | Uncompressed source                                      |
| `dojo/build.txt`                       | Build manifest listing baked-in modules                  |
| `dojo/src/`                            | Full source tree: widget/, dnd/, io/, lfx/, html/, lang/, event/, gfx/, data/, etc. |
| `dojo/src/widget/`                     | ~100+ widget source files (pre-1.0 structure)            |
| `dojo/src/crypto/`                     | Ancient Blowfish/Rijndael/MD5/SHA (scanner flagged)      |
| `dojo/tests/`                          | Test suite HTML/JS/XSL files                             |
| `dojo/demos/`                          | Demo HTML pages                                          |
| `dojo/release/dojo/`                   | Nested release build output (included SWF files)        |

The whole `dojo/` directory is absent from `origin/main`; nothing loads it.

### Former custom `ps.*` modules (deleted #8541)

Root was `system/cms/content/applications/sys_resources/ApplicationFiles/ps/` (~43 JS
files). The whole `ps/` directory is absent from `origin/main`.

|    Former package    |                                                                 Former key files                                                                 |          Former purpose          |
|----------------------|--------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------|
| `ps.aa`              | aa.js, controller.js, dnd.js, Field.js, Menu.js, Page.js, Tree.js, SnippetMove.js                                                                 | Active Assembly UI               |
| `ps.content`         | Browse.js, BrowseTabPanel.js, FoldersTabPanel.js, SitesTabPanel.js, SearchTabPanel.js, History.js, SelectTemplates.js, SnippetPicker.js, CreateItem.js | Content Browser                  |
| `ps.io`              | Actions.js, Response.js                                                                                                                          | AJAX/server communication        |
| `ps.widget`          | Tree.js, TreeSelector.js, TreeIcon.js, TreeDndController.js, PSButton.js, PSSplitContainer.js, PopupMenu.js, MenuBar2.js, ContentPaneProgress.js, ScrollableNodes.js, Autoscroller.js, PSImageGallery.js | Custom Dojo widgets              |
| `ps.workflow`        | WorkflowActions.js                                                                                                                               | Workflow action triggers         |
| `ps.util`            | util.js                                                                                                                                          | Utilities/constants              |
| `ps.UserInfo`        | UserInfo.js                                                                                                                                      | User session info                |
| `sos`                | manifest.js, charting/tooltip.js, charting/events.js                                                                                             | SOS charting module              |

#### Retirement audit — issue #8076 (2026-12-12) [historical]

Superseded by the #8541 audit below; retained as the pre-removal census.

The 40 `ps/*.js` files were audited for live references before any removal:

- **All 40 files were still live at audit time** — loaded by `sys_aaPageHeader.html`
  (production via the compressed `dojo.js` bundle; DEBUG_DOJO builds via explicit script
  tags), by `sys_rcSupport/.../rceditor.xsl`, by `js/editorinline.js` (`ps.io.Actions`,
  `ps.util`), and via `dojoType="ps:PSButton"` markup in
  `WebUI/src/main/webapp/ui/content/*.jsp` and `singleFieldEdit.xsl`. Wholesale deletion
  would then have broken Active Assembly / Content Explorer surfaces, so the files were
  kept at that time. (`ps/compat.js` and its `WebUI/src/test/js/compat.test.js` coverage
  were both deleted in #8541.)
- **Retired (dead) at audit time:** the `$appletparams` variable in
  `sys_Compare/.../leftframe.xsl` (defined but never consumed by any template) and the
  dangling `ps/widget/keyboard.js` script tag in `sys_aaPageHeader.html` (no such file
  existed in the repository). Guarded by `PSLegacyUiRetirementTest` (`system` module),
  which also asserted every `ps/*.js` script source declared by `sys_aaPageHeader.html`
  resolved to a file on disk (zero broken references).
- **Kept (live XML-app contracts) at audit time:** the `<AppletParams>` blocks in
  `cxpage.xsl`, `dependencytree.xsl`, and `itemassembly.xsl` are consumed by their
  `applet-body` templates and served by live XML applications (`sys_cx`,
  `sys_cxDependencyTree`, `sys_cxItemAssembly`). Removing them is a product decision for a
  follow-up, not a safe mechanical deletion.

#### Retirement audit — issue #8541 (2026-12-19)

Supersedes the #8076 "still live" verdict above: the vendor `dojo/dojo.js` was deleted in
#1197 and the WebUI Dojo dialog fragments were deleted in #8344, so the `ps/**` runtime,
`sos/widget/ImageGallery.js` (+ `sos/manifest.js`), the `sys_aaPageHeader/ActionBar/Footer`
fragments, `html/tests/testTest.html`, and `js/editorinline.js` could no longer run and are
deleted. Surviving call sites were cleaned instead of deleted: `rceditor.xsl` (legacy search
is now unconditional), `singleFieldEdit.xsl` / `activeEdit.xsl` (opener-page refresh fallback
only), `getQuery.xsl` (plain buttons), and `PSActionBar`/`PSPageTree` (no `dojoType` markup);
`PSAAStubUtil`/`PSAssemblyServlet` no longer load the AA header/action-bar/footer fragments.
The 4 dead `minuetPublishTemplates/*.jsp` files are deleted, and `importTemplate.jsp` (kept
until #8077 as the `common_js.jsp` Playwright host) escapes its reflected `message` parameter.
Guarded by `PSLegacyUiRetirementTest` (system), `retired-dojo-ps-runtime.test.ts` (WebUI
Vitest), and `classic-import-template-xss.spec.js` (perc-qa-automation).

### Former referencing files — current status (verified #8830, 2026-12-22)

#### XSL files

|                                                       File                                                       |                          Current status                          |
|------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------|
| `system/cms/content/applications/sys_rcSupport/ApplicationFiles/rceditor.xsl`                          | Survives; `dojo/dojo.js` script load and `ps.io.Actions`/`ps.util.` references removed (#8541). Guarded. |
| `system/cms/content/applications/sys_resources/ApplicationFiles/stylesheets/sys_Templates.xsl`       | Survives; no `dojo.js` file-descriptor reference remains (grep clean). Still references `MetaDataTable.jsp` (line 3779). |
| `system/cms/content/applications/sys_resources/ApplicationFiles/stylesheets/singleFieldEdit.xsl`     | Survives; `dojoType="ps:PSButton"` markup and `psDojoButtons` removed (#8541). Guarded. |
| `system/cms/content/applications/sys_searchSupport/ApplicationFiles/getQuery.xsl`                     | Survives; `dojoType="Button"` markup removed — plain buttons (#8541). Guarded. |
| `system/cms/content/applications/sys_resources/ApplicationFiles/stylesheets/activeEdit.xsl`            | Survives; `dojoType` / `ps.aa.controller` calls removed (#8541). Guarded. |
| `system/cms/content/applications/sys_resources/ApplicationFiles/vm/sys_assembly.vm`                    | Survives; `ps.aa.controller` / `DivActionHelper` references removed (#8541). Guarded. |

#### JSP files (all deleted #8344)

|                               Former file                               |                              Former nature                              |
|-------------------------------------------------------------------------|-----------------------------------------------------------------------|
| `ui/content/ContentBrowserDialog.jsp` (historical `system/ear/jsps` path) | Script loading + `dojo.hostenv.writeIncludes()`                     |
| `ui/content/snippetpicker.jsp`                                          | `dojoType="ContentPane"`, `dojoType="ps:PSButton"`                   |
| `ui/content/selecttemplate.jsp`                                         | `dojoType="LayoutContainer"`, `"ps:PSSplitContainer"`, `"ContentPane"` |
| `ui/activeassembly/workflow/workflowactions.jsp`                        | `dojoType="Button"`, `dojoType="ps:PSButton"`                        |
| `ui/activeassembly/workflow/adhocsearch.jsp`                            | `dojoType="ps:PSButton"`                                             |
| `ui/content/searchpanel.jsp`                                            | `dojoType="ps:PSSplitContainer"`, `"ContentPane"`                    |
| `ui/content/filterpanel.jsp`                                            | CSS class `PsDojoLabelText`                                          |
| `ui/content/commandpanel.jsp`                                           | `dojoType="ps:PSButton"`                                             |
| `ui/content/CreateItem.jsp`                                             | `dojoType="Select"`, `"PSImageGallery"`, `"ps:PSButton"`             |
| `ui/content/addressbarpanel.jsp`                                        | `dojoType="ContentPane"`, `"Button"`                                 |
| `ui/content/filteringtable.jsp`                                         | `dojoType="filteringTable"`                                          |
| `ui/content/sitesfolderpanel.jsp`                                       | `dojoType="ps:PSSplitContainer"`, `"ContentPane"`                    |

**Retirement (#8344, child of #4530):** the WebUI `ui/content/*.jsp` Dojo
fragments above (11 files; the table's `system/ear/jsps` paths are the
historical location) are deleted — they loaded the removed `dojo/dojo.js`
and could not run. Bookmarks 301 to the SPA Explorer shell via
`PSRetiredContentRedirect` + `PSWebUiSpaFallbackFilter.isRetiredContentJsp`.
`MetaDataTable.jsp` is **kept** at `WebUI/src/main/webapp/ui/content/MetaDataTable.jsp`
(still referenced by `sys_Templates.xsl`). The same slice deleted the uncompilable
`ui/admin/AdminAuthentication.jsp`, the dead layout/nav `.tag` files + `ui/header.jsp`
(stylesheet links inlined into the surviving `banner`/`error`/`userstatus` JSPs), the AA
`UserStatus.jsp` / `aboutaahelp.jsp` fragments, the unused classic
`cm/app` (+ `cm/pages/app` + `war`) includes cluster, and
`PercProcessMonitor.jsp` (301 to SPA Home gadgets); the unvalidated
`view=popup` redirect branch in `cm/app/index.jsp` is removed.

#### HTML files

|                                            Former file                                             |                              Current status                               |
|--------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------|
| `system/cms/content/applications/sys_resources/ApplicationFiles/html/sys_aaPageHeader.html` | Deleted (#8541) with `sys_aaPageActionBar.html` / `sys_aaPageFooter.html`; absence guarded by `PSLegacyUiRetirementTest.dojoPsRuntimeFilesAreRemoved`. |

#### Java files

|                                                 File                                                 |                          Current status                          |
|------------------------------------------------------------------------------------------------------|------------------------------------------------------------------|
| `system/services/src/com/percussion/services/aaclient/PSPageTree.java`                    | Survives; no longer emits `dojoType="TreeNodeV3"` (#8541). Guarded. |
| `system/services/src/com/percussion/services/aaclient/PSActionBar.java`                   | Survives; no longer emits `dojoType="MenuItem2"` (#8541). Guarded. |
| `modules/ContentUI/src/main/java/com/percussion/content/ui/search/PSSearchResult.java` (lines 64, 73) | Survives; only stale Javadoc wording ("dojo table widget" / "dojo filtering table") remains — comment residue, no runtime reference. Not guarded by the retirement test. |

#### CSS files

|                  File                  |                          Current status                          |
|----------------------------------------|------------------------------------------------------------------|
| `ps/widget/PSButton.css`               | Deleted with the `ps/` tree (#8541); its `.dojoButton` styles are gone. |
| `ps/widget/Tree.css`                   | Deleted with the `ps/` tree (#8541); its `TreeV3` image references are gone. |
| `css/aa/styles.css`                    | Survives with inert `.dojoButton` / `.PsDojoLabelText` / `.dojoMenuBar2` / `.dojoSplitPane` / `.dojoFloatingPaneTitleBar` / `.dojoTabPaneWrapper` overrides (lines 45, 72, 77, 82, 87, 91, 129). No Dojo runtime loads, so these selectors match nothing; residue only, not asserted by the retirement test. |

#### Build files

|                  File                  |                   Current status                    |
|----------------------------------------|-----------------------------------------------------|
| `system/ear/install-dojo.xml`          | Deleted; `system/ear/install.xml` no longer invokes it (grep clean, verified #8830). |
| `pom.xml`                              | No Dojo Spotless/Prettier exclusions remain (grep `dojo` clean, verified #8830). |

---

## Layer 1: Desktop Content Explorer (Swing/JavaFX)

**Module**: `modules/DesktopContentExplorer/`
**Technology**: Java AWT + Swing + JavaFX (WebView)
**Entry Point**: `PSContentExplorerApplication.java` (extends `javafx.application.Application`)

**Server Communication**: JAX-WS (SOAP) via CXF/Jakarta XML-WS

- Service stubs: `Content`, `Security` (Login/Logout), `System` (TransitionItems)
- Operations: CreateItems, LoadItems, SaveItems, CheckinItems, PrepareForEdit,
  ReleaseFromEdit, AddFolderTree, FindFolderChildren, TransitionItems
- Also uses `HttpURLConnection` for some direct HTTP calls

**Key classes** (~67 Java files in `com.percussion.cx`): PSActionBar, PSClipBoard,
PSSearchViewActionManager, PSSaveSearchDialog, PSContentExplorerMenuBar,
PSContentExplorerHeader, PSContentExplorerLoginPanel, etc.

**Exclusive Features**: Clipboard/copy-paste, desktop application experience

---

## Layer 2: Rhythmyx Admin — MyFaces/JSF

**Technology**: JSF (MyFaces) + Apache Trinidad components
**Config**: `system/ear/WEB-INF/admin-faces-config.xml`

**Admin JSP pages (12) — retired**: Layer 2 MyFaces/JSF admin pages are replaced by
the React Admin shell (`ToolsSection`, `TasksSection`, `TaskLogsSection`,
`TaskNotifications`). Scheduled-task/log/notification pages retired in #6140/#6160;
the `ConsistencyChecker*` trio in #6140; the command console + index in #8175; and
the final two tools — `RxFix*.jsp` and `ConvertVariant*.jsp` — in #8176.
`AdminAuthentication.jsp` was retired in #8344 (it imported the deleted
`PSTopNavigation` JSF bean, so it could not compile if hit, and had zero JSP
callers; bookmarks 301 to SPA Admin). With #8175, #8176, and #8344 landed,
**Layer 2 is 100% retired**.

|              Page               |              Feature              |
|---------------------------------|-----------------------------------|
| `console.jsp`                   | Rhythmyx Command Console          |
| `ScheduledTaskList.jsp`         | List scheduled tasks/timed events |
| `ScheduledTask.jsp`             | Edit scheduled task               |
| `TaskNotificationList.jsp`      | List task notification templates  |
| `TaskNotificationEditor.jsp`    | Edit notification template        |
| `TaskLogs.jsp`                  | View task logs                    |
| `TaskDetailLog.jsp`             | Detailed task log                 |
| `RemoveConfirmation.jsp`        | Delete confirmation dialog        |
| `DeleteAllTaskLogWarning.jsp`   | Warning before deleting all logs  |
| `NoTaskLogSelectionWarning.jsp` | Warning when no log selected      |
| `ConsistencyChecker.jsp`        | Content type consistency checker  |
| `RxFix.jsp`                     | Database fix utility (retired #8176) |
| `ConvertVariant.jsp`            | Variant migration (retired #8176) |

---

## Layer 3: Rhythmyx Publishing — MyFaces/JSF

**Status**: **Retired (100%)** — reconciled 2026-12-20 (#8686).
**Technology**: JSF (MyFaces) + Apache Trinidad components — removed from the tree.
**Config**: `system/ear/WEB-INF/publishing-faces-config.xml` — no longer present; dead commented
JSF/MyFaces/Trinidad bootstrap config in `WebUI/src/main/webapp/cm/WEB-INF/web.xml` and the
IE6-only `js/jsf/Utils.js` helper were deleted in #8686. Distribution cleanup of faces/Trinidad
config is guarded by `ObsoleteWebInfArtifactsCleanupTest` (`modules/perc-distribution-tree`).

**Publishing JSP pages — all deleted** (#1819 removed the deep Design pages and kept only redirect
stubs). The two remaining JSPs under `WebUI/src/main/webapp/ui/publishing/` and `ui/pubruntime/`
are 301 redirects (`/cm/app/?view=publish&section=design|runtime`) that resolve to the React
`PublishingShell` (`/cm/app/publish/{sites,status,logs,design,runtime}`):

|                  Former Page (deleted)                   |                                              Former feature                                              |
|----------------------------------------------------------|----------------------------------------------------------------------------------------------------------|
| `SiteList.jsp` / `SiteEditor.jsp`                        | Publishing site management — React `PublishingShell` (`sites`)                                           |
| `EditionList.jsp` / `EditionEditor.jsp`                  | Edition management — React `PublishingShell`                                                             |
| `ContentlistView.jsp` / `ContentlistEditor.jsp`          | Content list management — React `PublishingShell` (`design`)                                             |
| `ContextList.jsp` / `ContextEditor.jsp`                  | Publishing context management — React `PublishingShell` (`design`)                                       |
| `DeliveryTypeList.jsp` / `DeliveryTypeEditor.jsp`        | Delivery type management — React `PublishingShell` (`design`)                                            |
| `LocationSchemeEditor.jsp`                               | Location scheme configuration — React `PublishingShell` (`design`)                                       |
| `ActiveJobStatus.jsp`                                    | Active publishing job status — React `PublishingShell` (`status`)                                        |
| `RuntimeEdition.jsp` / `RuntimeEditionList.jsp`          | Runtime edition execution — React `PublishingShell` (`runtime`)                                          |
| `AllPubLogs.jsp` / `SitePubLogs.jsp`                     | Publishing logs — React `PublishingShell` (`logs`)                                                       |
| `JobPubLog.jsp` / `ItemPubLog.jsp`                       | Job/item level logs — `PSRunEdition` `$sys.editionLogUrl` → `/cm/app/?view=publish&section=logs`; JSP deleted |
| `DemandPublish.jsp`                                      | On-demand publishing — `PSDemandPublishServlet` → `/cm/app/?view=publish&section=status`; JSP deleted    |

---

## Layer 4: Package Manager — GWT/SmartGWT

**Status**: **Retired** — reconciled 2026-12-20 (#8686).

**Former module**: `PCM-PkgMgtUI/` — **deleted** (#8053 / PR #8058; the GWT entry point and all
key classes below are gone from the tree).
**Technology**: Google Web Toolkit (GWT) + SmartGWT — no GWT sources remain.

**Former key classes (deleted)**:

|              Class              |                Former purpose                 |
|---------------------------------|-----------------------------------------------|
| `PkgMgtUI.java`                 | Main entry point, data sources, layout        |
| `PSPackagesTab.java`            | Packages listing tab                          |
| `PSVisibilityTab.java`          | Package visibility configuration              |
| `PSCommPkgSelectionDialog.java` | Community package selection dialog            |
| `PSConvertToSourceDialog.java`  | Convert-to-source dialog                      |
| `PSUninstallPackageDialog.java` | Package uninstall dialog                      |

**Replacement**: React `AdminShell` → Packages tab (`WebUI/src/main/ts/admin/packages/`:
`PackagesSection.tsx`, `PackageBuilderView.tsx`, `PackageVisibilityView.tsx`) — package
install/uninstall, package visibility per community, and package builder.

---

## Layer 5: WebUI Legacy — jQuery/Backbone

**Module**: `WebUI/`
**Technology**: JSP + jQuery 3.6 + jQuery UI + Backbone + custom plugins

**Main entry**: `WebUI/src/main/webapp/cm/app/index.jsp` + `spa.jsp?entry=…`
(SPA redirect dispatcher; the legacy `?view=` JSP hosts are retired — #8074,
#8344, #8226).

|      View       |          JSP           |                     Feature                     |
|-----------------|------------------------|-------------------------------------------------|
| `dash`          | `dashboard.jsp`        | Retired (#8074) — SPA Home (`entry=home`)       |
| `home`          | `home.jsp`             | Retired — SPA Explorer                          |
| `editor`        | `webmgt.jsp`           | Retired (#8074) — SPA Editor (`entry=editor`)   |
| `design`        | `admin.jsp`            | Retired (#8074) — SPA Design (`entry=design`)   |
| `arch`          | `siteArchitecture.jsp` | Retired — SPA Architecture                      |
| `publish`       | `publish.jsp`          | Retired (#8074) — SPA Publish (`entry=publish`) |
| `workflow`      | `adminWorkflow.jsp`    | Retired — SPA Workflow                          |
| `editTemplate`  | `editTemplate.jsp`     | Retired (#8074) — SPA Design (`entry=design`)   |
| `editAsset`     | `editAsset.jsp`        | Retired (#3473) — SPA Editor (`entry=editor`)   |
| `widgetbuilder` | `widgetBuilder.jsp`    | Retired                                         |

**Dead classic Finder assets (#8394, child of #4530)**: `perc_finder.js`,
`perc_finder_buttons.js`, `perc_finder_root_display.js`, `PercFinderView.js`,
`PercFinderListView/`, the `shared-finder.js` intermediate bundle, and the six
retired `static-bundles.json` page packs (`perc_dashboard`, `perc_webmgt`,
`perc_publish`, `perc_users`, `perc_editTemplate`, `perc_admin`) are deleted;
`importTemplate.jsp` remains as the classic `common_js.jsp` test host without
the dead `perc_admin.packed.min.css` include.

**Service layer**: 31 JS service files in `WebUI/war/services/` — REST/JSON calls
**Controllers**: 11 JS files in `WebUI/war/controllers/`
**Views**: 36 JS view files in `WebUI/war/views/`

---

## Layer 6: Contributor UI — RequireJS/Knockout

**Status**: **Retired** — reconciled 2026-12-20 (#8686).

**Former entry**: `WebUI/war/cui/index.html` — **not present in the tree** (no `WebUI/war/cui/`
or `cm/cui/` tree exists; the former RequireJS/Knockout contributor assets are gone).
**Former technology**: RequireJS + Knockout.js + jQuery UI + widGEL + Bootstrap 3 — no
RequireJS/Knockout contributor sources remain.

**Former widgets (all replaced by React)**:

|      Former widget       |                    Replacement                     |
|--------------------------|----------------------------------------------------|
| `app/`                   | React SPA shell (`AppRoutes` / `TopNav`)           |
| `contentList/`           | React `HomeShell` sections + `ContentExplorerShell` |
| `search/`                | React `SearchPanel` (Explorer + slot-add picker)   |
| `pagewizard/`            | React `CreateSection` / page wizards                |
| `assetwizard/`           | React `CreateSection` / `ContentBrowser`            |
| `blogpostwizard/`        | React `ArchitectureShell` blog authoring            |
| `addwizard/`             | React Home `CreateSection`                          |
| `basedialog/`            | React dialogs (`GadgetSettingsModal`, `ContentBrowser`, …) |

---

## Layer 7: React Modern

**Entry**: `WebUI/src/main/ts/index.ts`
**Build**: Vite 8 + TypeScript (product `tsc` 7; lint parser side-by-side TS 6), React 19
**Bridge**: `window.PercModernUI.mount(elementId, componentName, props)` — legacy debt only; no
product page mounts new bridge islands (SPA entries live in `app/routes.tsx` / `allowlists.ts`).

**Registered components (31, `registry.ts:27-116`)**: `HelloWorld`, `Dashboard`,
`WorkflowStatusWidget`, `ActivityWidget`, `ProcessMonitorWidget`, `EffectivenessWidget`,
`AssetsStatusWidget`, `BulkUploadWidget`, `ReportsWidget`, `TrafficWidget`, `HomeShell`,
`PublishingShell`, `WidgetBuilderApp`, `ContentExplorerShell`,
`ContentBrowser`, `ClipboardPanel`, `SiteCopyWizard`, `SiteCreateWizard`, `SubfolderCopyWizard`,
`DependencyViewer`, `RelationshipsView`, `SearchPanel`, `FolderSecurityPanel`, `ActionToolbar`,
`ContextMenu`, `WorkflowAdminShell` (redirect → `AdminShell`), `AdminShell`, `DeveloperShell`,
`DesignShell`, `ArchitectureShell`, `ActionPageHost`.

**SPA entries** (`app/deepLinks/allowlists.ts`): `home`, `publish`, `workflow`, `admin`,
`widget-builder`, `developer`, `design`, `architecture`, `explorer`, `profile`, `assembly`,
`editor`, `actionpage`, `unavailable`.

**API client**: Typed Fetch wrapper with CSRF injection in `api/client.ts`

---

## Layer 8: Eclipse Workbench (External)

**Technology**: Eclipse RCP plugin (not in this repository)
**Documentation**: https://percussioncmshelp.intsof.com/percussion-cm1/developers/advanced/workbench/

**Views**:

|      View      |                      Purpose                      |
|----------------|---------------------------------------------------|
| Content Design | Content type editor, content editor configuration |
| System Design  | Widget definitions, web resources, themes         |
| XML Server     | XML Application editor (middleware data mapping)  |

---

## Feature-to-Layer Matrix

**Layer 2 (JSF Admin), Layer 3 (JSF Publishing), Layer 4 (GWT `PCM-PkgMgtUI/`), and Layer 6
(RequireJS/Knockout `war/cui/`) are retired** — no active code remains from those layers. React
shells own the product surfaces; legacy jQuery views remain only as delete-bound debt (Layer 5),
and Desktop CE (Layer 1) is out of band for 8.2 core admin.

| CMS Feature | React surface (`WebUI/src/main/ts/`) | Retired / legacy peer |
|---|---|---|
| Dashboard/Home | `HomeShell` `/home/*` (Recent, Bookmarks, Library, Search, Create, Gadgets) + `Dashboard` widgets | classic Home retired (#8074) |
| Content Browsing | `ContentExplorerShell` `/explorer` + `ContentBrowser` picker | classic Finder/DCE retired (#8394/#8173) |
| Content Editing | `EditorHost` `/editor` (TipTap fields, workflow, child tables) | JSF webmgt / legacy views retired (#8074/#8344) |
| Content Search | `SearchPanel` (Explorer + slot-add picker `enableSearch`) | legacy search host retired (#8173) |
| Workflow Transitions | `EditorWorkflowPanel`, `ActionPageHost` transitions | legacy AA actions retired (#8541) |
| Workflow Admin | `AdminShell` tabs `workflow`, `roles`, `users`, `categories` (`WorkflowAdminShell` redirect-only) | JSF Admin retired |
| Page/Asset Creation | `HomeShell` Create section + wizards | classic site/template JSPs retired (#8226) |
| Blog Post Creation | `ArchitectureShell` blog dialogs (`BlogPropertiesDialog`, `BlogPostsDialog`) | CUI retired |
| Template Design/Layout | `DesignShell` (`TemplateLibraryPanel`, `PageTemplateLayoutPanel`, layout CSS editor) | JSF Publishing design pages deleted (#1819) |
| Template Style/CSS | `DesignShell` `TemplateSourceEditor` + `ui-themes/` theme system | JSF Publishing retired (#1819) |
| Site Architecture/Nav | `ArchitectureShell` `/architecture` (`NavTree`, section dialogs) | `siteArchitecture.jsp` retired |
| User Management | `AdminShell` `users` tab | JSF Admin retired (#8175/#8176/#8344) |
| Role Management | `AdminShell` `roles` tab | JSF Admin retired (#8175/#8176/#8344) |
| Category/Taxonomy | `AdminShell` `categories` tab | JSF Admin retired (#8175/#8176/#8344) |
| Publishing Status/Logs | `PublishingShell` `status`, `logs` sections | JSF Publishing retired |
| Pub Server Config | `PublishingShell` server components (`ServerList`/`ServerEditor`) | JSF Publishing retired |
| Publishing Reports | `PublishingShell` runtime/status reporting panels | legacy jQuery reports — delete-bound debt |
| Widget Builder | `WidgetBuilderApp` `/widget-builder` | legacy `widgetBuilder.jsp` retired (#8074) |
| Revision Comparison | `AssemblyCompareHost` (`/assembly?mode=compare`) + `editorRevisions` | legacy `compare.jsp` retired (#8117) |
| Clipboard/Copy-Paste | `ClipboardPanel` (Explorer clipboard toggle) | DCE (Layer 1) out of band for 8.2 |
| Server Console | `AdminShell` → Tools → `ServerConsolePanel` | JSF `console.jsp` retired (#8175) |
| Scheduled Tasks | `AdminShell` `tasks` tab (`TasksSection`) | JSF `ScheduledTask*.jsp` retired (#6140) |
| Task Notifications | `AdminShell` `notifications` tab (`TaskNotifications`) | JSF `TaskNotification*.jsp` retired (#6140/#6160) |
| Consistency Checker | `AdminShell` → Tools → `DoctorPanel` (`check-consistency` + folded RxFix) | JSF `ConsistencyChecker*.jsp` retired (#6140/#8207) |
| DB Fix (RxFix) | `AdminShell` → Tools → `DoctorPanel` (legacy `rxfix` deep link → doctor) | JSF `RxFix*.jsp` retired (#8176/#8197) |
| Variant Migration | `AdminShell` → Tools → `VariantMigrationPanel` | JSF `ConvertVariant*.jsp` retired (#8176) |
| Pub Site CRUD | `PublishingShell` `sites` (`SitesSection`, `SiteWorkspace`) | JSF `Site*Editor.jsp` deleted (#1819) |
| Edition CRUD | `PublishingShell` `design` Editions (`EditionEditor`, schedule/priority/comment) | JSF `Edition*Editor.jsp` deleted (#1819) |
| Content List Design | `PublishingShell` `design` Content Lists (`ContentListEditor`) | JSF `Contentlist*Editor.jsp` deleted (#1819) |
| Pub Context Mgmt | `PublishingShell` `design` Contexts (`ContextsPanel`) | JSF `Context*Editor.jsp` deleted (#1819) |
| Delivery Type Mgmt | `PublishingShell` `design` Delivery Types (`DeliveryTypesPanel`) | JSF `DeliveryType*Editor.jsp` deleted (#1819) |
| Location Scheme Config | `PublishingShell` `design` Contexts (`ContextsPanel` location-scheme editor) | JSF `LocationSchemeEditor.jsp` deleted (#1819) |
| Pub Runtime (jobs) | `PublishingShell` `runtime` (`RuntimeSection`) | JSF `RuntimeEdition*.jsp` deleted (#1819) |
| Package Management | `AdminShell` `packages` (`PackagesSection`, `PackageBuilderView`) | GWT `PCM-PkgMgtUI/` deleted (#8058) |
| Package Visibility | `AdminShell` `packages` (`PackageVisibilityView`) | GWT `PCM-PkgMgtUI/` deleted (#8058) |
| Content Type Editor | `DeveloperShell` `content-types` (`ContentTypesPanel`) | Workbench/legacy |
| System Design | `DeveloperShell` `system-def` (`SystemDefPanel`) + object catalogs | Workbench/legacy |
| XML Application Editor | Workbench (external) — no SPA peer | Workbench (external) |
| Active Assembly | `AssemblyHost` `/assembly` + `ActionPageHost` | Dojo `ps.aa.*` retired (#8541) |
| Content Browser (AA) | `ContentBrowser` picker / slot-add (`AssemblyHost`) | Dojo `ps.content.*` retired (#8541) |
| Relationship Editor | `RelationshipsView` (Explorer relationships toggle) + AA relationship panels | legacy AA relationships retired (#8541) |

---

## Dojo API Surface Catalog (Track A Reference)

> **Retired historical reference (verified #8830, 2026-12-22).** The `ps.io.Actions` /
> `/contentui/aa?action=...` surface below was deleted with the `ps.*` runtime (#8541),
> and the Dojo→jQuery translation tables are the retired Track-A record — not current
> product direction. Replacement surfaces are React + typed REST (`WebUI/src/main/ts/`;
> unified plan KD-R2/KD-R7). Retained only so the removal scope stays auditable.

### `ps.io.Actions` — Server Communication Layer

All requests go to: `/contentui/aa?action=<ActionName>` (the `PSAAClientServlet`)

|            Action Name            |                        Method                         |              Purpose               |
|-----------------------------------|-------------------------------------------------------|------------------------------------|
| `Move`                            | `move()`                                              | Move slot item (up/down/reorder)   |
| `MoveToSlot`                      | `moveToSlot()`                                        | Move snippet between slots         |
| `GetUrl`                          | `getUrl()`                                            | Get URL for content editor actions |
| `GetActionVisibility`             | `getActionVisibility()`                               | Check action permissions           |
| `GetActionLabels`                 | `getActionLabels()`                                   | Get display labels                 |
| `GetAllowedContentTypeForSlot`    | `getAllowedContentTypeForSlot()`                      | Allowed content types for slot     |
| `GetContentTypeByContentId`       | `getContentTypeByContentId()`                         | Lookup content type by ID          |
| `GetTemplateImagesForContentType` | `getTemplateImagesForContentType()`                   | Template thumbnails                |
| `CreateItem`                      | `createItem()`                                        | Create new content item            |
| `GetItemPath`                     | `getItemPath()`                                       | Folder path for item               |
| `GetIdByPath`                     | `getIdByPath()`                                       | Resolve ID from path               |
| `GetAllowedSnippetTemplates`      | `getAllowedSnippetTemplates()`                        | Renderable template variations     |
| `GetItemTemplatesForSlot`         | `getItemTemplatesForSlot()`                           | Templates for slot                 |
| `GetFieldContent`                 | `getFieldContent()`                                   | Assembled field HTML               |
| `GetSlotContent`                  | `getSlotContent()`                                    | Assembled slot HTML                |
| `GetSnippetContent`               | `getSnippetContent()`                                 | Assembled snippet HTML             |
| `GetSnippetMimeType`              | `getSnippetMimeType()`                                | Snippet MIME type                  |
| `GetSnippetPickerSlotContent`     | `getRenderedSlotContent()`                            | Slot content for picker dialog     |
| `RemoveSnippet`                   | `removeSnippet()`                                     | Remove snippet relationship(s)     |
| `AddSnippet`                      | `addSnippet()`                                        | Add snippet to slot                |
| `Workflow`                        | `checkInItem()`, `checkOutItem()`, `transitionItem()` | Workflow operations                |
| `UpdateItem`                      | `getUpdateItemUrl()`                                  | URL for item update (form-based)   |
| `GetMaxTimeout`                   | `getMaxTimeout()`                                     | Session timeout value              |
| `GetLocaleCount`                  | `getLocaleCount()`                                    | Number of enabled locales          |
| `GetSearchResults`                | `getRcSearchUrl()`                                    | Related content search URL         |
| `Test`                            | `test()`                                              | Server connectivity test           |

### Dojo → jQuery API Translation Reference

|              Dojo 0.4.3 API               |                 jQuery Equivalent                 |
|-------------------------------------------|---------------------------------------------------|
| `dojo.byId(id)`                           | `$('#' + id)[0]` or `document.getElementById(id)` |
| `dojo.query(selector)`                    | `$(selector)`                                     |
| `dojo.event.connect(obj, event, handler)` | `$(obj).on(event, handler)`                       |
| `dojo.io.bind({ url, sync, mimetype })`   | `$.ajax({ url, async, dataType })`                |
| `dojo.lang.declare("Name", Base, {})`     | ES6 class or `$.extend()` pattern                 |
| `dojo.lang.extend(Class, mixin)`          | `$.extend(Class.prototype, mixin)`                |
| `dojo.provide()` / `dojo.require()`       | Script tags in load order                         |
| `dojo.hostenv.writeIncludes()`            | Remove — not needed                               |

### Dojo Widget → jQuery UI Translation Reference

|               Dojo Widget               |             jQuery Replacement             |
|-----------------------------------------|--------------------------------------------|
| `dojo.widget.Button` / `ps:PSButton`    | `<button>` + CSS, or jQuery UI Button      |
| `dojo.widget.Dialog`                    | jQuery UI Dialog                           |
| `dojo.widget.TabContainer`              | jQuery UI Tabs                             |
| `dojo.widget.ContentPane`               | `<div>` + `$.load()` for AJAX content      |
| `dojo.widget.SplitContainer`            | CSS flexbox + jQuery UI Resizable          |
| `dojo.widget.LayoutContainer`           | CSS flexbox/grid                           |
| `dojo.widget.FloatingPane`              | jQuery UI Dialog (draggable, resizable)    |
| `dojo.widget.Menu2`                     | jQuery UI Menu                             |
| `dojo.widget.FilteringTable`            | DataTables.js or plain table w/ filtering  |
| `dojo.widget.TreeV3` / `ps.widget.Tree` | FancyTree                                  |
| `dojo.dnd.*` / `ps.aa.dnd`              | jQuery UI Draggable + Droppable + Sortable |

---

## Security Scanning Context

|              Scanner               |              Scope               |                        JS Coverage                         |
|------------------------------------|----------------------------------|------------------------------------------------------------|
| CodeQL (GitHub Actions)            | Static analysis on push + weekly | Scans ALL JS/TS — flags vulnerable patterns in legacy code |
| OWASP Dependency-Check (Maven)     | Maven dependency CVE + RetireJS  | Can detect CVEs in vendored JS (Dojo, old jQuery)          |
| Dependabot (dependency-submission) | Maven dependency graph           | Maven deps only — no JS                                    |
| npm audit                          | Not configured in CI             | Would need to be added for WebUI `package.json`            |

Dojo 0.4.3 known CVE exposure: CVE-2018-6561, CVE-2020-4051, CVE-2021-23450.
**Closed by removal (#8830):** the vendored Dojo tree (including `src/crypto/` with ancient
Blowfish/Rijndael/MD5/SHA implementations) was deleted (#1197) and the `ps.*` runtime
followed (#8541); no Dojo code ships in 8.2.
