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
| `assetPickerModern.jsp` / `pagePickerModern.jsp` / `folderPickerModern.jsp` | `ContentBrowser`                                 | SPA dialogs from openers                  |
| `searchModern.jsp`                                                          | `SearchPanel`                                    | SPA search                                |
| `actionMenuModern.jsp`                                                      | `ActionToolbar`, `ContextMenu`                   | SPA explorer chrome                       |
| `us7AdvancedModern.jsp`                                                     | Clipboard / wizards / dependency / relationships | SPA advanced tools                        |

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

## Eliminated (#8075 slice 1)

- `folderSecurityModern.jsp` (app + `cm/pages/app` mirror) **retired**:
  `FolderSecurityPanel` ships in the Explorer SPA shell
  (`spa.jsp?entry=explorer` → view-tools security toggle,
  `explorer-security-panel` / `explorer-security-hint`), covered by
  `us4-acl.spec.js` SPA tests + `FolderSecurityPanel.test.tsx`.
  Residual pilot host `FolderSecurityHost.tsx`, its Vitest suite, and the
  registry entry were removed with the JSPs. Remaining rows above keep
  their bridges until their own SPA-home slices land.

## CSS contract

- Stable stylesheet: `/cm/modern/assets/perc-modern-ui.css`
- Entry JS may inject via `ensureModernStyles()` if a residual host omitted the link

