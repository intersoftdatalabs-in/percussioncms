# Spec: React Active Assembly

**Status**: Preview-first host implemented (Explorer open + assembled iframe). Slot add / create / arrange use relationship REST from the AA canvas. Scalar contenteditable overlay on known assembled fields persists through itemmanagement (issue #3475).  
**Split from**: Explorer server actions (`specs/992-react-content-explorer/contracts/action-execution.md`)

## Why this is separate

Explorer **Active Assembly**, slot add/create, arrange (move / change template / remove), and related-content menus historically opened Data Flow HTML (`sys_cxSupport/variantlistwithslots.html`, `sys_cxItemAssembly/itemassembly.html`, `sys_rcSupport/updaterelateditems.html`). Those need an assembly host (preview + slot overlays + relationship ids). Explorer folder browse has no slot context.

Opening leftover Dojo AA JSPs or Data Flow HTML from Explorer is **not** an acceptable stand-in.

## Host decision

**New window** with assembler preview + light overlay (classic AA shape). Not an in-place Explorer chrome route.

- Deep link: `spa.jsp?entry=assembly&contentId=&templateId=` → `/cm/app/assembly?…`
- Named window `percAssembly_{contentId}`
- **No** BrandBar / TopNav — chrome-less so the assembled page is the canvas

## Preview first (this slice)

When Explorer **Active Assembly** runs we already know the content id and the page or snippet **template**. This slice:

1. Opens the assembly window
2. Resolves templates via `GET /actions/find/templates/{id}?isAA=true` (falls back to preview templates)
3. Loads `GET /services/assembly/preview-location`
4. Renders `/assembler/render` in an iframe
5. Shows a light overlay (title, content id, template select, note)

Field editing is **not** invented here. When the Content Editor (`specs/995-react-content-editor`) is wired, the overlay can use **contenteditable** against known content ids / types on the assembled output. Slot add / create / arrange use `GET /services/assembly/slot-relationships/canvas` plus add / move / template-slot / delete REST when a slot (and for arrange, a relationship) is selected on the AA canvas.

## In scope (later) — reconciled as SHIPPED 2026-12-20 (#8656)

- Contenteditable / content-type overlay for **rich** (HTML) assembled fields —
  **owned by spec 996, not #5622** (decision #6106, recorded 2026-11-12;
  evidence `checklists/closeout.md` R15). Originally deferred; **shipped in
  #8118 / PR #8194**: `WebUI/src/main/ts/assembly/RichTextToolbar.tsx` +
  `richTextCommands.ts` wired into `AssemblyHost.tsx`; Vitest
  `RichTextToolbar.test.tsx`, `richTextCommands.test.ts`,
  `AssemblyHost.richToolbar.test.tsx`; Playwright
  `assembly-richtext-toolbar.spec.js`; product-docs
  `8.2/admin/content-explorer.md`.
- Compare (`sys_Compare`): decision #6105 (2026-11-12; evidence
  `checklists/closeout.md` T012 via #6154) deferred it; **shipped in #8117 /
  PR #8185**. React `AssemblyCompareHost.tsx` at
  `spa.jsp?entry=assembly&mode=compare` (`AssemblyRoute.tsx:26-33`) backed by
  `assemblyCompareApi.ts` (`GET /services/assembly/revision-compare`); the
  Explorer Compare action routes to it (`actionDispatch.ts:538-556`), and the
  legacy `compare.jsp` windows are redirect shims. Vitest
  `AssemblyCompareHost.test.tsx`; Playwright `explorer-assembly-compare.spec.js`.

Scalar text overlay, slot add / create / arrange, and itemmanagement persist are implemented on the preview-first host.

## Out of scope here

- Explorer browse, Publish Now, revisions, translations, purge
- Implementing Arrange_* from folder browse with no slot selected
- Content Editor forms (`aa_table_editor` stays `specs/995-react-content-editor`)
- Dual-shipping leftover Dojo AA JSPs or Data Flow HTML

## Explorer behavior

| Action | Behavior |
|--------|----------|
| Item_ActiveAssembly / Enterprise / Corporate / Item_Assembly (and template children under those parents) | Open the assembly window |
| Slot add / create / arrange / change template / paste-as-link / move-to-slot | `rest` when AA has a selected slot (relationship id required for arrange). Folder browse without a slot does not invent Arrange_*. |
| Item_Preview template children | Unchanged: raw assembler preview window |
| Related-content per-row snippet preview (#6224, maintainer-directed 2026-11-12) | Each related-content row that has a snippet template (AA canvas selected snippet, RelationshipsView AA row, Editor Related Content slot row) offers **Preview snippet**. It resolves `GET /services/assembly/preview-location?contentId=&templateId=` for the row's item + snippet template and opens the returned assembler render URL in a **new popup window** (`percSnippetPreview_{contentId}`) — the classic `updaterelateditems.html` eye-icon shape and the same window shape as the Explorer template preview, **not** an in-place iframe (related rows are predominantly snippets with no page to frame). Rows without a snippet template (inline local links, template-less slot rows, translation/folder rows) have no preview affordance. Non-assembler preview URLs are rejected, not opened. |
