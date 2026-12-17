# Residual PercModernUI bridge embeds (delete list)

**Policy (unified-ui-plan rev 4.0):** Primary product navigation is the **SPA**.  
`window.PercModernUI.mount` is **legacy debt**. **Do not add new product mounts.**  
Prefer SPA routes/dialogs; when a surface is accepted in React, **delete** its residual host.

## Product SPA (no bridge)

|                      Surface                      |               Entry                |
|---------------------------------------------------|------------------------------------|
| Login                                             | `rxlogin.jsp` → `#perc-login-root` |
| Home / Publish / Workflow / Admin / WB / Explorer | path or `spa.jsp?entry=…`          |

## Still using the bridge (eliminate)

|              Host (cm/app, often mirrored under cm/pages/app)               |                   Component(s)                   |             Elimination path              |
|-----------------------------------------------------------------------------|--------------------------------------------------|-------------------------------------------|
| `adminWorkflow.jsp`                                                         | `ContentExplorerShell`                           | SPA workflow already; remove classic page |
| `editAsset.jsp`                                                             | `ContentExplorerShell`                           | Editor SPA wave                           |

## Retired (#8173, child of #4530 — no bridge, no host)

The six residual `PercModernUI.mount` dialog pilots are deleted (app +
`cm/pages/app` mirrors; `assetPickerModern.jsp` was app-tree only).
Bookmark URLs 301 to the Explorer SPA shell via
`PSRetiredJspRedirectServlet` (`PSRetiredExplorerBridgeRedirect`,
`?view=explorer`) + `PSWebUiSpaFallbackFilter.isRetiredExplorerBridgeJsp`;
the dispatcher maps `?view=explorer` to `spa.jsp?entry=explorer`.
Playwright coverage re-homed onto live SPA surfaces (all green on H2):
`us3-menus` → Explorer chrome, `us5-search` → Explorer search toggle,
`us7-advanced` / `us8-dependency` → Explorer view toggles,
`us2-content-browser` + `host-asset-picker` + `host-page-picker` →
Assembly slot-add `ContentBrowser`, `host-folder-picker` → Architecture
create-from-folder browser.

|              Retired host               |        SPA picker home (bookmarks 301 to `entry=explorer`)         |
|-----------------------------------------|--------------------------------------------|
| `actionMenuModern.jsp`                  | SPA Explorer (`entry=explorer`) |
| `assetPickerModern.jsp`                 | SPA Assembly slot-add (`entry=assembly`) |
| `folderPickerModern.jsp`                | SPA Architecture create-from-folder (`entry=architecture`) |
| `pagePickerModern.jsp`                  | SPA Assembly slot-add (`entry=assembly`) |
| `searchModern.jsp`                      | SPA Explorer (`entry=explorer`) |
| `us7AdvancedModern.jsp`                 | SPA Explorer (`entry=explorer`) |
| `folderSecurityModern.jsp` (#8075)      | SPA Explorer (`entry=explorer`) |

## Retired (#8074 — no bridge, no host)

The six primary `PercModernUI.mount` bridges are deleted (app + pages + war
trees). Bookmark URLs 301 to native SPA routes via `PSRetiredJspRedirectServlet`
+ `PSWebUiSpaFallbackFilter`; `?view=` aliases (`dashboard`, `users`,
`webmgt`, `editTemplate`) route to SPA entries in `cm/app/index.jsp`.

|              Retired host               |        SPA landing         |
|-----------------------------------------|----------------------------|
| `admin.jsp` / `editTemplate.jsp`        | SPA Design (`entry=design`) |
| `publish.jsp`                           | SPA Publish (`entry=publish`) |
| `dashboard.jsp`                         | SPA Home (`entry=home`)     |
| `users.jsp`                             | SPA Admin (`entry=admin`)    |
| `webmgt.jsp`                            | SPA Editor (`entry=editor`)  |

## Retired (#8344, child of #4530 — no bridge, no host)

Dead/broken legacy JSPs are deleted from every shipped tree (`cm/app`,
`cm/pages/app`, and the `WebUI/war` mirror): the uncompilable
`ui/admin/AdminAuthentication.jsp`, the dead `WEB-INF/tags/layout` +
`tags/nav` tag files and `ui/header.jsp` (its stylesheet links are inlined
into the surviving `ui/banner.jsp` / `ui/error.jsp` / `ui/userstatus.jsp`),
the eleven Dojo `ui/content/*.jsp` dialogs (**except** `MetaDataTable.jsp`,
still referenced by `sys_Templates.xsl`), the AA `UserStatus.jsp` /
`aboutaahelp.jsp` fragments, the unused classic includes
(`header`/`mainnav`/`finder`/`finder_js`/`content_toolbar`,
`minuetCommonTemplates/*`, `serverEditors/*`), and
`popups/PercProcessMonitor.jsp`. (`dialogs/perc_newSiteDialog.jsp` was
already retired by #8226.) The unvalidated `view=popup` redirect branch in
`cm/app/index.jsp` (and its pages/war mirrors) is removed. Bookmark URLs
301 to native SPA routes via `PSRetiredJspRedirectServlet` +
`PSWebUiSpaFallbackFilter`:

|              Retired host               |        SPA landing         |
|-----------------------------------------|----------------------------|
| `ui/admin/AdminAuthentication.jsp`      | SPA Admin (`entry=admin`) |
| `ui/content/*.jsp` (Dojo, excl. `MetaDataTable.jsp`) | SPA Explorer (`entry=explorer`) |
| `cm/app/popups/PercProcessMonitor.jsp` (+ pages mirror) | SPA Home gadgets (`entry=home&section=gadgets`) |
| `ui/activeassembly/UserStatus.jsp`, `help/aboutaahelp.jsp` | SPA Assembly (`entry=assembly`) |

Playwright: `legacy-webui-retirement-redirect.spec.js`.

## Eliminated (#8075 slice 1, #8173 slice 2)

- `folderSecurityModern.jsp` (app + `cm/pages/app` mirror) **retired**:
  `FolderSecurityPanel` ships in the Explorer SPA shell
  (`spa.jsp?entry=explorer` → view-tools security toggle,
  `explorer-security-panel` / `explorer-security-hint`), covered by
  `us4-acl.spec.js` SPA tests + `FolderSecurityPanel.test.tsx`.
  Residual pilot host `FolderSecurityHost.tsx`, its Vitest suite, and the
  registry entry were removed with the JSPs (#8092). #8173 added the
  `?view=explorer` 301 for its dead bookmarks alongside the six pilots below.

## CSS contract

- Stable stylesheet: `/cm/modern/assets/perc-modern-ui.css`
- Entry JS may inject via `ensureModernStyles()` if a residual host omitted the link

