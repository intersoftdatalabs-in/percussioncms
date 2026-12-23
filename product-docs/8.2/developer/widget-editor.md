---
id: developer-widget-editor
title: Form widget rich-text editor
description: TipTap editor bundle shipped inside the form and comments-form widgets
version: "8.2"
order: 53
tags: [developer, widgets, form]
---

# Form widget rich-text editor

The **form** (`perc.widget.form`) and **comments form**
(`perc.widget.commentForm`) widgets edit their descriptive-text labels with a
rich-text editor. As of 8.2 this editor is a prebuilt vanilla (no-React)
**TipTap** bundle that ships *inside each widget package* — delivered sites
no longer fetch any CMS-served TinyMCE script.

This page covers the shipped files, the script and API contract, the
`TinymceConfig.js` translator, site customization, limits, troubleshooting,
and how to rebuild the bundle.

## What ships where

Each widget package carries, under
`rx_resources/widgets/<form|commentsForm>/js/`:

- `perc-tiptap-editor.bundle.min.js` — prebuilt TipTap 3 vendor bundle
  (MIT `@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/extension-underline`),
  exposes `window.__PercTipTap`.
- `PercWidgetEditor.js` — toolbar UI, config translator, editor lifecycle.
  This is a byte-identical copy of
  `modules/perc-packages/widget-editor/src/PercWidgetEditor.js`.
- `TinymceConfig.js` — site-customizable configuration (see below).

The widget controls (`formWidgetControl`, `commentsFormWidgetControl`) load
these three scripts from `rx_resources`, which publishes with the site. There
is no `sys_resources/tinymce` dependency left in either package, so published
forms and comment forms keep working now that the CMS TinyMCE bundle is
removed (#5734).

### Runtime wiring

- The control XSL declares the three editor scripts before the widget's own
  controller/view scripts (`PercFormController.js` / `PercFormView.js` for the
  form widget; `PercCommentsFormController.js` for the comments form).
- The label editor mounts on `textarea#elm1`. When the editor dialog opens,
  the widget calls `window.PercWidgetEditor.addEditor("elm1")`; when the
  dialog closes it calls `removeEditor("elm1")`. Both call sites are
  null-guarded, so a missing `PercWidgetEditor` leaves the plain textarea
  usable instead of throwing.
- `addEditor` inserts the `.pwe-toolbar` and `.pwe-editor` mount after the
  textarea, adds `pwe-hidden` to the textarea (its value still posts with the
  form), and syncs editor HTML back into the textarea. `removeEditor` syncs
  once more, destroys the TipTap instance, removes the toolbar/mount, and
  restores the textarea's previous display state.
- Settings may be assigned before or after `PercWidgetEditor.js` loads:
  plain-object settings assigned earlier on `tinymce.EditorManager.settings`
  are preserved as pending settings and adopted at install time.

## Classic `sys_tinymce` control retired and renamed (#6637, #6834)

The classic `sys_tinymce` ControlMeta definition and the `perc_tinymce_init`
runtime template were removed from `sys_Templates.xsl` after the #5734 bundle
removal (#6637, superseding the #5874 freeze). The emitted control name was
then renamed to `sys_default_richtext_editor` (#6834, owner decision
2026-11-24): new widget-builder `RICH_TEXT` fields and the shipped packages
declare `sys_default_richtext_editor` ControlRefs. For widget and template authors:

- Stored content types may still declare `sys_tinymce` ControlRefs; the CMS
  renders those fields through the TipTap surface (the same mapping the React
  Content Editor uses), so no content change is needed. The `sys_tinymce`
  name remains a supported legacy alias until the installer upgrade task
  migrates stored types.
- The legacy `InlineLinkTitleField` control setting keeps working through
  that mapping.
- Do not re-add `sys_resources/tinymce` or `rx_resources/tinymce`
  references: no `sys_resources/tinymce` tree ships anymore (upgrades delete
  the stale shipped tree; customer `rx_resources/tinymce` overrides stay
  preserved by the installer backup).

## Customizing per site (`TinymceConfig.js`)

Keep editing the same `TinymceConfig.js` assignment shape. The translator
reads `tinymce.EditorManager.settings` and honors:

- `toolbar` — any subset of
  `bold italic underline undo redo styleselect` (string or string array;
  tokens split on whitespace, `|`, or `,`; case-insensitive; unknown tokens
  are ignored and enable nothing). When no toolbar tokens are supplied
  (`toolbar` absent or an empty array), the shipped default subset (all six
  entries) is enabled; a supplied `toolbar` enables only its recognized
  tokens, so a toolbar listing only unknown tokens renders no toolbar
  buttons.
- `content_css` — site stylesheet URL. It is applied to the editing surface
  **and** harvested for `styleselect` site-style entries (classes from your
  CSS appear under “Site styles”). Use a site-relative URL that resolves on
  the delivered site; CMS-hosted `/sys_resources/…` URLs no longer resolve.
  `javascript:` and `data:` URLs are rejected (treated as empty).
- `auto_focus` — editor id to focus when the text editor opens (`elm1`).
  Focus is applied only when the configured value equals the textarea id and
  is best-effort.
- `setup(fn)` — called with an editor facade exposing
  `on("click" | "change" | "input")`, `getContent()`, and `setContent()`.
  `change`/`input` handlers fire from TipTap update events; `click` handlers
  listen on the editor element. A throwing handler cannot break editor
  startup.
- `branding: false` — inherent to the engine (TipTap ships no branding).

Other TinyMCE-shaped keys in the shipped config (`selector`, `theme`,
`plugins`, `menubar`, `autosave_ask_before_unload`) are accepted and ignored.

### Toolbar and style menu behavior

- Toolbar buttons are rendered in the order bold, italic, underline, undo,
  redo, followed by the **Styles** select. Buttons carry `aria-pressed`
  state refreshed on selection/transaction updates. Undo and redo are
  disabled when the engine does not expose working history commands.
- The **Styles** select always offers **Paragraph**, **Heading 1**,
  **Heading 2**, **Heading 3**, and **Clear formatting**. When site classes
  are harvested from `content_css`, a **Site styles** optgroup appends them.
- Applying a site class wraps the selection in
  `<span class="…" data-perc-site-class="1">`. Class names are sanitized to
  `[A-Za-z0-9_-]` before application; if the engine cannot create the site
  mark, the editor inserts a classed span around the selected text.
- Every keystroke syncs the underlying field, marks it dirty
  (`data-perc-dirty="true"`), and fires bubbling `input`/`change`, so
  save/submit flows behave as before. The initial sync runs when the editor
  is created.
- Toolbar and style commands swallow engine errors so a failed command never
  breaks the host form.

### Site stylesheet harvesting

`content_css` is injected once as a `<link rel="stylesheet">` in the host
`<head>` (deduplicated by `data-perc-widget-editor-css`). The same URL is
fetched as text with same-origin credentials and parsed with a regular
expression for selector-position class names (pseudo-classes and
file-extension-like tokens are skipped). The harvest fails closed to the
built-in formats when the fetch fails or is cross-origin; results are cached
per URL for the page lifetime and capped at 100 classes.

## Direct JavaScript API and TinyMCE facade

`PercWidgetEditor.js` exposes `window.PercWidgetEditor`:

| Member | Behavior |
|--------|----------|
| `engine`, `engineVersion` | `"tiptap"`, pinned engine version `3.33.0` |
| `addEditor(id)` | Mounts the editor on the textarea with that id; returns `true` when active (including an already-active id) and `false` when the element is missing, is not a textarea, or the vendor bundle is absent |
| `removeEditor(id)` | Syncs, destroys, and restores the textarea; `false` for unknown ids |
| `get(id)` | Returns `{ id, getContent(), setContent(html) }` or `null` |
| `isActive(id)` | `true` when an editor is mounted for that id |
| `translateConfig(settings)`, `parseClassSelectors(cssText)`, `sanitizeCssUrl(url)` | Pure helpers (safe for unit tests) |

For backwards compatibility the bundle installs a minimal
`window.tinymce.EditorManager` facade only when no real TinyMCE
`EditorManager` exists (a real TinyMCE always wins). The facade exposes
`settings` (getter/setter backed by pending settings),
`execCommand("mceAddEditor" | "mceRemoveEditor", ui, id)`, and `get(id)` for
customized site configs and legacy call sites. New code should call
`window.PercWidgetEditor` directly.

## Security, limits, and compatibility

- `content_css` values beginning with `javascript:` or `data:` are rejected.
  The stylesheet URL is assigned as a link `href` property (never as markup),
  and class harvesting reads CSS text with a regex rather than the foreign
  CSSOM, so cross-origin stylesheets cannot inject entries.
- At most 100 site classes are harvested per stylesheet URL.
- Editors are keyed by textarea id; adding an already-active id does not
  create a second editor.
- If the vendor bundle failed to load, `addEditor` logs a console warning and
  leaves the plain textarea in place. The bundle ships as a package
  dependency of both widgets, so this is a broken-deployment signal, not a
  supported editing mode.
- A real TinyMCE `EditorManager` is never replaced by the facade.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Label field shows a plain textarea and console warns `TipTap vendor bundle (__PercTipTap) not loaded` | `perc-tiptap-editor.bundle.min.js` not published/loaded for the site | Re-publish or reinstall the widget package; check Network for both `js/` files |
| Site classes missing under **Site styles** | `content_css` empty, points at `/sys_resources/…`, cross-origin, or CSS fetch blocked | Use a site-relative URL served by the delivered site; reload the page after changing the CSS (harvest is cached per page load) |
| Toolbar button or style option ignored / toolbar empty | Token not in the six supported toolbar entries (unknown tokens enable nothing), or select had no matching option | Use only `bold italic underline undo redo styleselect`; block formats are the built-in Paragraph/Heading 1–3 entries |
| `setup(fn)` handler never runs | Handler was assigned to an ignored TinyMCE key, or handler threw | Use `setup(fn)` with `editor.on("click" \| "change" \| "input")`; handler errors are swallowed by design |
| Undo/redo appear disabled | Engine history commands unavailable in the loaded bundle | Verify both package `js/` files come from the same build |
| Site CSS request 404s after upgrade | Config still points at a retired CMS TinyMCE stylesheet | Point `content_css` at a site stylesheet; no CMS TinyMCE bundle ships |

## Verifying a site

1. Publish a page with a form or comments-form widget.
2. Open browser devtools → Network, filter `tinymce`: expect **zero**
   requests.
3. Open the label editor: expect the toolbar and the `.pwe-editor` surface,
   with console warnings/errors absent.
4. Edit a descriptive-text label: toolbar, styles dropdown (including your
   site classes when `content_css` is set), and save must work with no
   console errors. The textarea value updates on each change and carries
   `data-perc-dirty="true"`.
5. Close and reopen the label editor (or reorder controls): the editor should
   remount without a duplicate toolbar and the textarea should remain hidden
   while the editor is open.

## Rebuilding the bundle

The committed bundles are built from
`modules/perc-packages/widget-editor` (Node 26+, esbuild, IIFE, minified,
target es2019):

```bash
cd modules/perc-packages/widget-editor
npm ci          # first time only (needs npm registry access)
npm run build   # writes the vendor bundle + controller copy to both widget packages
```

- Pinned npm sources: `@tiptap/core`, `@tiptap/starter-kit`, and
  `@tiptap/extension-underline` at `3.33.0`; `esbuild` at `0.28.2` (dev).
  This matches the WebUI TipTap 3 line so the delivered-site widgets and the
  CM1 editor share one engine version.
- `npm run build:clean` removes only the two committed vendor bundles; the
  controller copies remain as source for review.
- Rebuild only when the pinned TipTap sources change; the output is committed
  byte-identical into both widget packages (`PercWidgetEditor.js` is mirrored
  from `src/`). No Maven wiring is required to consume them — the
  perc-packages build copies `SupportFile-*` trees verbatim.

## Related

- [Widget Builder](id:developer-widget-builder)
- [Product page packages](id:developer-page-packages)
- [Extensions & packages](id:developer-extensions)
- [Developer shell](id:developer-shell-ia)
