---
id: admin-active-assembly
title: Active Assembly
description: React Active Assembly — preview-first page assembly with Content/Layout/Style modes over one editing session, in-canvas slot selection, drag-and-drop reordering, inline field editing (including image alt text and choice fields), page metadata/SEO chrome, workflow transitions, item lifecycle actions (rename, move, copy, new copy, promotable version, recycle), scheduled transitions, revision restore/promote and force check-in, autosave draft recovery, RichTextToolbar, preview-only mode, embedded Assembly Compare, Publish Now, Stage, Remove from staging, Take down, and Publishing history
version: "8.2"
order: 43
tags: [admin, active assembly, assembling, slots, ui, preview]
---

# Active Assembly

**Active Assembly** is the preview-first assembly window: it renders the
selected page, snippet, generic Rhythmyx item, or snippet template in an iframe and layers slot and field
editing over the assembled result. Changes save through the same
itemmanagement and slot-relationship services as the
[Content Editor](id:admin-content-editor) — there is no separate draft
store and no Data Flow HTML involved.

For browsing to an item, see [Content Explorer](id:admin-content-explorer).
For the email/linkback entry point that offers both editors, see the
[Action Page](id:admin-action-page).

## Opening Active Assembly

Open it from Explorer's **Active Assembly** server action, from
**Active Assembly** on the Action Page, or directly:

```
/cm/app/spa.jsp?entry=assembly&contentId=<id>&templateId=<id>
```

`templateId` is optional. When omitted, the host loads the item's allowed
page/snippet templates; the Action Page passes the default template (the
template whose publish mode is **Default**, otherwise the first **Always**,
then **Page**, then **Snippet** template by name). The window is
chrome-less — no BrandBar or top navigation — and the SPA rewrites the
query form to `/cm/app/assembly` after boot, which stays bookmarkable.

If the item has no usable template, the host says **No page or snippet
template is available for this item**; if you asked for a template that is
not in the allowed list it says so instead of silently assembling with
the wrong template. A failed assembly shows **Could not load the
assembled preview** and renders no editable chrome.

### Changing the page template (persisted)

The header's **Preview template** selector only changes the template the
preview is assembled with — it never changes the page itself. For a page
(`percPage`) item, **Change page template** next to it persistently
reassigns the page to a different page template:

- The dialog lists the page templates allowed for the page's content
  type (marked with the current template) and warns before you confirm
  when the page carries **page-owned overrides** — widgets saved on the
  page in unlocked regions — that may not map onto the target template.
  When the target template's regions can be loaded, the warning names
  only the regions with no counterpart there; when they cannot, it lists
  every override region; and if the saved page overrides themselves
  cannot be loaded, it warns that they could not be checked. Overrides
  stay on the page either way — check the layout after switching.
- The switch is **Save or discard first**: with unsaved Content, Layout,
  or Style edits it refuses and asks you to save or discard them; it is
  also unavailable in **Preview only**, while another action is writing
  the page, or while the page is checked out to someone else. A failed
  save leaves the dialog open with an error and the page's template
  unchanged.
- After a successful switch the editor reloads the page fields, page
  layout/style overrides, and assembled preview on the new template. If
  that refresh fails it says so instead of claiming success — reload the
  editor to see the new template.

### Creating a template from this page

Next to **Change page template**, **Create template from page** turns the
open page into its own reusable page template:

1. Choose **Create template from page**. Like the persisted template
   switch, the action is **Save or discard first**: unsaved edits,
   Preview only, an in-progress write, or a check-out held by someone
   else refuse with a notice.
2. Enter the **New template name** (starts with a letter; then letters,
   digits, `.`, `_`, or `-`; no spaces) and choose **Create template**.
   A name that already exists for the site — or any other server
   rejection — keeps the dialog open with the reason.
3. The server clones the page's current template under the new name,
   moves this page's page-owned head content into the new template —
   the additional head content (stored as the template's head/header
   markup), the after-body-start and before-body-close content, and
   the description — clears those values from the page, and switches
   this page to the new template. Page-owned Layout/Style overrides
   stay on the page.
4. On success the editor confirms that the new template was created and
   that this page now uses it, and offers **Open template in Design**,
   which opens the new template in the Design Page Templates section.

Creating a template from a page uses
`POST /services/sitemanage/sitetemplates/createFromPage` with the page id,
the site name, and the new template name.

## Slots: select, add, arrange

The assembled preview carries the template's slot markers, and the host
chrome lists the same slots as chips (dependent title and template label
where the server resolves them, numeric ids otherwise).

- **Select a slot in the canvas.** Clicking a slot or snippet marker
  inside the preview iframe selects that slot in the host; hovering a
  marker highlights the matching slot chip. Selecting in the host
  highlights the same slot. **Edit outlines** toggles the contenteditable
  outlines that make the slots obvious while editing. The preview runs a
  small same-origin sender bridge: click and hover post origin-checked
  `canvas/select` / `canvas/hover` protocol messages back to the host
  editor, targeted at the exact editor origin (never `*`). The same
  bridge also receives the host's messages: selecting or hovering a slot
  in the host chrome outlines the matching marker inside the preview
  (selection and hover outlines are independent and clear when the host
  clears them), and the host's viewport preset is stamped on the preview
  document's root element as `data-perc-viewport-*` attributes and
  `--perc-viewport-*` CSS custom properties so preview content can react
  to the chosen width. Inline field
  edits post `canvas/inline-commit` and the host answers with
  `host/inline-ack` (saved or rejected, with a short in-frame status
  badge); drags over annotated canvas targets post `canvas/drop-target`
  and `canvas/drop`. Every message is exact-origin and source-window
  checked and schema-validated, and a preview frame that is cross-origin
  or cannot be verified is ignored (fails closed), so only validated
  same-origin preview content can drive host selection, inline saves, or
  drops.
- **Preview only.** The **Preview only** toggle hides the edit outlines
  and contenteditable chrome so the page reads as a visitor sees it.
  Unsaved field-bar edits are kept — toggling preview only and back does
  not lose them.
- **Add** links an existing item into the selected slot through the
  Content Browser. **Create** offers the slot's allowed content types and
  snippet templates plus a destination folder; **Cancel** creates
  nothing. Applying creates the item and adds it to the slot.
- **Change template** re-templates the selected snippet (or retargets it
  to another slot where the host offers that move).
- **Remove** deletes the selected snippet from the slot.
- **Preview snippet** opens the snippet's own assembled preview.
  **Edit item** opens that snippet in the
  [Content Editor](id:admin-content-editor).

Working with no slot selected, or no item selected in the slot, names
what is missing (**Select a slot first**, **Select an item in the slot
first**) and sends nothing. A failed slot update shows **Could not update
the slot** and leaves the previous arrangement in place.

### Drag-and-drop reordering

Snippet chips are draggable (**Drag to reorder**):

- Drag a chip within its slot to reorder the slot's snippets — the same
  move the **Move up** / **Move down** buttons make.
- Drag a chip onto another slot's chip (**Drag to another slot to move**)
  to move the snippet across slots. The preview-only toggle and the
  on-canvas selection keep working while you arrange; drop targets are
  the slot chips themselves, so the destination is never ambiguous.
- **In-frame drag/drop protocol.** The preview iframe reports the
  annotated drop target while a drag is over the canvas
  (`canvas/drop-target`) and the dropped item on release (`canvas/drop`).
  The host accepts drops only on **unlocked** page regions: a widget drop
  on an unlocked page region adds, reorders, or moves the widget across
  regions, and a shared-asset drop places the asset, in the Layout
  working copy (saved with **Save layout overrides**), while
  a drop on a **locked** template region is refused with the locked hint
  and changes nothing. A drag from a foreign payload or an unverified
  frame is ignored.

## Content, Layout, and Style modes

The host chrome carries three mode tabs — **Content**, **Layout**, and
**Style** — over one shared editing session (checkout, unsaved-changes
tracking, autosave, save, and discard behave identically in every mode;
switching tabs never loses an unsaved edit):

- **Content** shows the field bar: inline field editing (below) over the
  assembled preview.
- **Layout** shows the slot bar: select, add, create, arrange, and remove
  slot items (see [Slots](#slots-select-add-arrange) above). Below the
  slot bar, **Page regions** lists the page's regions from its Page
  Template: **unlocked** regions (page-owned, or template regions with no
  template widgets) let you add a widget from the catalog, drag a widget
  row onto another widget to reorder it (a visible drop indicator outlines
  the target row), move widgets up/down with the keyboard-accessible
  **Move up** / **Move down** buttons (the keyboard equivalent of the
  drag), and remove widgets. You can also drag a widget row onto a widget
  in **another unlocked region** to move the widget across regions
  (dropping on the region itself appends it there), or use the
  keyboard-accessible **Move to region** destination picker on the row —
  locked regions are never offered as destinations and reject every
  drop. The **Duplicate** button copies a widget inside its region
  (immediately after the original, with a fresh instance identity) —
  cross-region moves and duplicates record the same layout undo step as
  reordering (**Undo**/**Redo**, or Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z) and
  every completed move or duplicate is announced to screen readers. The
  **Copy widget** button on each editable widget row copies it to an
  internal clipboard, and **Paste widget** on a region appends a fresh
  copy (new instance identity, properties and CSS class preserved) to
  the same or another **unlocked** region; **Ctrl/Cmd+C** copies the
  focused widget and **Ctrl/Cmd+V** pastes into its region (the
  shortcuts never fire while typing in a text field). Pasting into a
  **locked** region is refused with the locked-region notice and
  changes nothing. Pastes record the same layout undo step as
  duplicates, and every copy or paste is announced to screen readers.
  On Page Templates, the layout editor's widget cards carry the same
  **Duplicate widget** action next to Move/Remove. Each editable widget
  in an unlocked region also has a **Widget properties** inspector:
  open it to edit the widget's name and description, add or remove
  key/value **Properties** and **CSS properties** (values are JSON —
  for example `"wide"` or `42`), and edit the region's CSS class next
  to the region name. The saved region CSS class is rendered on that
  region's wrapper in preview and published output; locked template
  regions keep their template markup and class unchanged. Each unlocked
  region also carries a **Column span** select next to its CSS class:
  choose **Full width (no span)** or a width from 1 to 12 columns. The
  width is stored as an `hspan_1`–`hspan_12` token inside the region CSS
  class (the same 12-column grid the page-template layout editor uses),
  so changing the span rewrites only that token and leaves every custom
  class untouched; a region with no span token renders full width.
  Focus the region itself and press **Alt+[ / Alt+]** to shrink or
  grow it by one column. Span edits are announced, join the same Layout
  undo/redo history, show in the live preview sketch, and save with
  **Save layout overrides**; locked template regions show their column
  span read-only. Inspector edits join the same Layout undo/redo
  history and save with **Save layout overrides**; renaming a widget
  keeps its asset content linked. A widget name is required and must
  be unique on the page, property names are required and unique within
  their list, and property values must be valid JSON — while an edited
  widget is invalid, saving is blocked and the inspector shows why.
  Locked template regions show their CSS class read-only and never
  open an inspector. **Save layout overrides** persists those
  page-level changes on the page itself. Dragging a widget row and using
  **Move up** / **Move down** both record the same layout undo step, and
  widget reorder drags never conflict with shared-asset drops. **Locked**
  regions — template regions with content — show a **Locked** badge and the
  read-only hint, list their widgets without edit controls, reject drag
  reorder and shared-asset drops, and are never changed by a page save:
  page overrides never mutate the parent Page Template. The
  Layout and Style panels load and save through the author-authorized
  scoped `GET`/`PUT /rest/pages/{id}/layout-style-overrides` contract, so
  any user with page edit permission (assignee or administrator workflow
  assignment) can use them. Saves are refused while another user has the
  page checked out (HTTP 409), locked template regions are re-enforced on
  the server, and all other page metadata is preserved (see
  [REST API](id:developer-rest)).
- **Style** edits the page-level CSS override: type CSS, preview it live
  over the page template's theme at Desktop/Tablet/Mobile/Custom
  viewport widths (the override applies last, over the theme), then
  **Save style overrides**. The CSS is stored in a marked style block in
  the page's head content (`Page.code.head`), so it saves with the page
  only — the template is untouched. CSS carrying script-breakout
  constructs is refused with an explanation before anything is saved.
  Clearing the CSS and saving removes the override block. The live
  preview sketch and the host target list stay in sync for regions and
  widgets: clicking or hovering a region or widget inside the preview
  sketch highlights the matching host target row, and selecting or
  hovering a host target posts origin-checked `host/select` /
  `host/hover` messages to the preview iframe, which outlines the
  matching sketch region or widget inside the iframe (the same same-origin
  sender bridge the assembled preview uses — click and hover in the
  sketch post `canvas/select` / `canvas/hover` back to the host, the
  viewport switcher posts `host/viewport`, and
  invalid, cross-origin, or unknown targets are ignored). Selection and
  hover are viewing aids only — they never change the CSS override,
  dirty state, or saved page.

### Non-page items: slots without page-only controls

The mode tabs follow the item class. A CM1 Page (`percPage`) gets
**Content**, **Layout**, and **Style**. A non-page item — a shared asset, a
snippet item, or a generic Rhythmyx content type — gets **Content** and
**Layout** only:

- **Layout** keeps the slot bar (select, add, create, arrange, change
  template, remove) and any snippet slot authoring, but never renders
  **Page regions** or calls the page layout-style override REST read.
- **Style**, the **Metadata** toggle, and page-region overrides are
  page-only and are not offered for a non-page item; a deep link with
  `&mode=style` lands on **Content**.
- A generic Rhythmyx item opens here the same way as a page or asset —
  nothing assumes `percPage` fields exist, and no legacy Active Assembly
  dialog is invoked.

### Shared and local assets in Layout mode

Widgets on a page can carry one of two kinds of asset, shown as a badge on
the widget row in **Page regions**:

- **Local asset** — content owned by this page alone, edited inline with
  the widget. Changing it affects only this page.
- **Shared asset** — a reusable item under the repository's `Assets/`
  folders that this widget (and possibly other pages) references. Editing
  it can affect every page that uses it, so the row offers **Usage** to
  list the pages and templates referencing the asset first; when a shared
  asset is used elsewhere the usage drawer warns about the impact.

Two scope actions convert between the kinds. Both require page edit
permission, refuse while another user has the page checked out (HTTP 409),
and ask you to save or discard unsaved Layout edits first:

- **Promote** (local assets): enter the shared asset name and folder
  (for example `Assets/<site>/shared`). The server copies the local asset
  to that shared location and re-points the widget at the shared copy.
  Promotion is refused if a shared asset already exists at the target
  path.
- **Detach to local** (shared assets): the server copies the shared asset
  to a new local asset for this widget only. The shared original is left
  untouched for every other page that uses it.

When a promote or detach completes, the page's Layout and Style overrides
reload with the new asset scope. If you switch to another item before the
request completes, that late reload is ignored: the item you moved to keeps
its own overrides and the previous item's result notice is not shown there.

To place an existing shared asset on the page, drag it from the Content
Browser / Explorer (rows under `Assets/`) onto an unlocked region, or use
**Browse shared assets** in the region's add row and pick the asset — the
keyboard equivalent of the drag. Placement creates an asset-backed widget
in the region (matched to the asset type, for example an image asset gets
an image widget) as part of your unsaved Layout edits; **Save layout
overrides** persists it with the other region changes. Locked template
regions refuse drops, and assets with no compatible widget are refused
with an explanation.

Placement is checked against the server's widget drop criteria for the
page (`GET
/services/assetmanagement/asset/assetWidgetDropCriteria/{pageId}/true`,
the criteria each widget definition on the page declares for asset drop
support), not just the editor's local type matching: the shared asset
is placed only when at least one widget on the page accepts the asset's
content type. A drop the server criteria do not accept is refused with
an explanation that no widget on the page is compatible with the asset,
and if the criteria lookup cannot be completed the drop fails closed —
nothing is placed and the notice says the asset could not be verified
against the page's drop criteria. Retrying after the page reloads (or
once the criteria service is reachable again) re-runs the check.

API clients use the scoped, author-authorized widget asset operations
under the public Pages REST resource: `POST
/rest/pages/{id}/widgets/{widgetId}/asset/promote`, `POST
/rest/pages/{id}/widgets/{widgetId}/asset/detach`, and `GET
/rest/pages/{id}/widgets/{widgetId}/asset/usage` (see
[REST API](id:developer-rest)).

The session strip above the tabs shows **Unsaved changes** (with a count)
or **No unsaved changes**, and keeps **Save fields** and **Cancel**
reachable from every mode. **Cancel** discards every unsaved edit and
restores the loaded values. While edits are unsaved, **Review changes**
opens a review drawer listing each changed Content field with its loaded
value and new value side by side: **Revert {field}** on a row restores
just that field (in the preview, the field bar, and the autosave draft),
and **Revert changes** in the drawer restores every unsaved Content
field at once. Reverts are local only — nothing is written to the server
until you save — and **Close review** (or Escape) leaves every edit
untouched. One exception: if a changed field belongs to a snippet and
its original value was not recorded when the page was first shown (the
snippet node appeared after the host recorded the original values),
per-field revert refuses and says the change was left unchanged —
the host never guesses a restore value from the page's own field of
the same name. Layout and Style override edits are not reverted by the
drawer; use their panels' own save/discard flow for those. Unsaved edits are mirrored to a per-item
autosave draft in the browser as you type: after a reload the host offers
the draft with **Restore draft** / **Discard draft**; restoring only fills
the form — nothing is written until you save. Closing the tab or
navigating away with unsaved changes prompts first, and **Check In** is
refused while edits are unsaved (**Save or discard your edits before
checking in**) so a check-in refresh cannot lose them. A save that meets
HTTP **409** says the item changed since you opened it and asks you to
reload before saving again. The mode can be deep-linked with
`&mode=content|layout|style` on the assembly URL. Layout region and
Style CSS edits persist through their own **Save layout overrides** /
**Save style overrides** panel buttons (scoped override save); they also count
as unsaved changes for the close-tab prompt and the check-in guard until
saved or discarded. Because a page save also checks the page in on the
server, an override save is refused while Content edits are unsaved —
save or discard the field edits first; after a successful override save
the host refreshes the check-out state so the workflow bar stays honest.

### Unused / orphan assets

Removing a widget from a page, or switching the page to a different
template, can leave behind widget–asset relationships that no longer
belong to anything on the page. These leftovers are reported as the
page's **Unused / orphan assets**: at the bottom of the **Page regions**
panel in Layout mode, open the **Unused / orphan assets** section to see
the count badge and the list for the page you are editing (the list loads
when you first open the section; **Refresh** reloads it). Each row shows
the asset's icon, title, content-type label, and folder — the same tray
the classic editor showed.

To clean up, select one or more assets and choose **Clear orphan
relationships**, then confirm. Clearing is confirmation-gated and reports
the result per asset: how many relationships were cleared and, for any
that could not be cleared, the server's reason — cleared assets disappear
from the list and failed ones stay listed so you can retry or investigate.
Two things clearing does **not** do:

- It never deletes the asset itself. Only the orphaned relationship is
  removed; the asset remains in the asset library and can be re-placed on
  any page.
- It does not change your unsaved Layout edits. The list reflects the
  saved page, so save or discard pending layout overrides first if you
  have just removed widgets.

Clearing follows the same page-editing permissions as editing the page
itself: you must be authorized to modify the page in its current state
(for example, its check-out assignee or an administrator), and attempted
clears by other users are reported as failures rather than applied.

### Responsive preview viewport

Directly above the assembled preview, the **Preview viewport** switcher
sizes the live preview frame — the rendered page you are editing, not
just the Style sketch — exactly as a visitor's browser would:

- **Desktop** (1280px), **Tablet** (768px), and **Mobile** (375px) are
  fixed widths. Choosing one resizes the preview frame cleanly (wider
  presets scroll horizontally inside the preview area) so responsive
  `@media` rules in the assembled page evaluate at the chosen width,
  and the host tells the preview which viewport is active.
- **Custom** accepts a whole-number width in pixels between **320 and
  3840**. A valid width resizes the frame immediately. An out-of-range
  or non-numeric width shows **Custom width must be a whole number
  between 320 and 3840** and leaves the frame at its last valid width
  until you enter a valid one; clearing the box falls back to 1024px.

Changing the viewport never changes content: it is a viewing size only,
applies in every mode (Content, Layout, and Style), and nothing is
saved by switching. The Style panel keeps its own independent viewport
switcher for the theme/CSS sketch.

### Undo and redo for Layout/Style overrides

Layout region edits (add, drag/move, remove, or drop a widget) and Style CSS
edits are recorded on bounded undo histories (up to 100 steps each;
Layout and Style histories are separate, so undoing in one mode never
rewrites the other mode's work):

- The **Undo** and **Redo** buttons in the Layout and Style panels walk
  the active panel's history. They are disabled when there is nothing
  to undo or redo, and while a save is in flight. A new edit clears the
  redo future. Typing CSS in quick succession counts as one editing
  burst — one **Undo** returns to the text before the burst, not one
  character at a time.
- **Ctrl+Z** / **Cmd+Z** undoes and **Ctrl+Shift+Z** / **Cmd+Shift+Z**
  (or **Ctrl+Y**) redoes the active mode's last override edit.
  Shortcuts never take over a focused text field: inside the CSS box,
  a Content field, or any other input, the browser's own text undo
  wins, so you can always undo typing there first. Move focus to a
  button or a non-editing part of the host chrome to use the override
  shortcuts.
- Undo/redo only ever change the unsaved working copy — nothing is
  written to the server until **Save layout overrides** / **Save style
  overrides**. Undoing all the way back to the saved state makes the
  panel clean again. **Cancel** (discard) returns to the saved baseline
  and starts a fresh history, and so does every successful save and
  every asset promote/detach reload, so undo can never resurrect a
  superseded saved version. Content field edits are not part of these
  histories; they keep their usual **Save fields** / **Cancel** flow.

## Page metadata and SEO

For a Page (`percPage`), the chrome carries a **Metadata** toggle that
opens the same grouped metadata panel the Content Editor uses.
Groups follow the classic page dialog — **Page Summary**, **SEO**, **Tags
And Categories**, **Calendar**, and **Additional Code** — with the first
group open and the rest collapsed. The header row of a group toggles its
body; a group holding a refused field expands automatically.

The panel edits the page's metadata fields directly from the visual editor:
**Browser title**, **Description**, the **No index** yes/no selector, and
the other grouped page fields. Edits join the unified editing session — the
session strip counts them as **Unsaved changes**, they mirror into the same
autosave draft, and **Save fields** persists them through the same
itemmanagement fields PUT as inline edits (the **Save fields** and
**Cancel** actions stay enabled while any metadata row is present). A
required field edited to blank, or any edited value containing a character
that cannot be saved, is refused before anything is written and the field
shows its error. Items that are not pages do not show the metadata toggle.

## Inline field editing

Known scalar fields on the assembled item edit inline on the preview (or
in the host field bar): single-line text, long text, HTML (rich regions
edit visually with the [RichTextToolbar](#richtexttoolbar); the field bar
textarea stays the raw-HTML editor), link, whole-number and
decimal-number, calendar date and datetime, keyword (catalog choice),
yes-no, single-choice and multi-choice custom-widget fields, and image
**alt text** for image fields whose content type defines the companion
`<field>_alt` text entry. **Save fields** persists the edits
through `PUT /services/itemmanagement/item/fields/{id}` — the same write
the Content Editor uses (alt text saves through its sibling entry; the
image binary is not part of that fields PUT: image and file binaries upload
inline on a widget asset in **Layout** mode (#9197), with the same checks as
the Content Editor binary field, or through the Content Editor upload path)
— and the
preview reloads from the server values. **Cancel** restores the assembled
values and sends nothing. Editing a field inline on the preview and leaving
it also commits that field: the preview posts `canvas/inline-commit`, the
host validates and saves the single field through the same fields PUT, and
replies with `host/inline-ack` — a **saved** or **rejected** badge appears
inside the preview frame and the session notice mirrors the result; a
rejected commit leaves the stored value in place. If the owning item's
content-type schema cannot be loaded, the editor fails closed instead of
validating payload-only: the inline commit is rejected (**Could not save
fields**) and the stored value stays, and on load the field bar shows no
editable fields rather than guessing field kinds.

Validation refuses the save before anything is written:

- A required field left blank (including a whitespace-only HTML field)
  cannot be saved; a blank *optional* date also cannot silently clear a
  stored date. A required choice field must select a value, and a
  required image with a managed alt-text entry cannot save with blank
  alt text.
- A keyword with no catalog choice, or a value containing a character
  that cannot be saved (NUL), is refused and the previous value stays.
  The same NUL rule applies to choice selections and alt text.
- Numbers must be whole or decimal as the field requires; dates must be
  one calendar day (or one date-time); yes-no fields save **yes**/**no**.
- HTTP **400**, **403**, and **409** keep the edit on screen as an error —
  they never claim **Fields saved**.

### RichTextToolbar

When an inline HTML region has focus, a floating rich-text toolbar
appears for that region:

| Control | Effect |
|---------|--------|
| Paragraph / H2 / H3 / H4 | Switches the block at the cursor (or every block the selection spans) between a paragraph and a level-2, level-3, or level-4 heading; bare inline text is wrapped in the chosen block |
| Blockquote | Toggles a blockquote around the current block; toggling again unwraps it, and the block keeps its paragraph/heading format inside the quote |
| Undo, Redo | Steps the region markup back or forward through the edits made in this field (toolbar commands, typing bursts, and managed picks); enabled only while a step exists in that direction |
| Bold, Italic, Underline | Toggle inline emphasis on the selection |
| Strikethrough, Subscript, Superscript | Toggle struck-through, lowered, or raised text on the selection |
| Align left, Align center, Align right, Justify | Sets the text alignment of the block at the cursor (or every block the selection spans); the active alignment is pressed, and choosing it again removes the alignment |
| Inline code | Toggles `<code>` formatting on the selection; inside a code block it does nothing, since code-block text is already code |
| Code block | Converts the block at the cursor (or every block the selection spans) into a `<pre><code>` block; choosing it again unwraps the block back to ordinary text |
| Bulleted list, Numbered list | Toggle list formatting |
| Indent, Outdent | Indents the block or list item at the cursor one level: a list item nests under the previous item (the first item, which cannot nest, gains start padding instead), a plain block gains start padding, and Outdent lifts the item back out or removes one padding step |
| Horizontal rule | Inserts a divider line at the cursor (replacing any selected text) |
| Insert table | Inserts a 3×3 table at the cursor — a header row plus two body rows — and leaves the cursor in the first body cell |
| Add row, Delete row, Add column, Delete column | Grows or shrinks the table the cursor is in; enabled only while the cursor is inside a table. Deleting the last row or column removes the whole table |
| Delete table | Removes the table the cursor is in; enabled only while the cursor is inside a table |
| Merge cells | Merges the selected cells of the table the cursor is in into one cell (the selection must form a complete rectangle in the table grid); enabled only while the cursor is inside a table. The merged cell spans the combined rows and columns and keeps the combined cell text |
| Split cell | Splits the spanned cell at the cursor back into single cells — the original cell keeps the text and the split cells are added beside and below it; enabled only while the cursor is inside a table. Deleting or adding rows/columns is disabled while a table holds merged cells — split them first |
| Table caption | Opens a caption editor for the table the cursor is in; **Apply caption** (or Enter) stores the caption above the table, and leaving the caption empty removes it. Enabled only while the cursor is inside a table |
| Link | Applies the typed address; only `http`, `https`, `mailto`, or a site path is accepted — anything else shows **That link address cannot be used** |
| Browse managed link | Opens the content picker; picking a managed page or asset links the current selection to it (with its dependent-id reference) without leaving the editor |
| Insert image | Opens the content picker; picking a managed image inserts it at the cursor/selection with its alt text and dependent-id reference |
| Unlink | Removes the link at the cursor/selection, keeping the linked text; enabled only while the cursor or selection is inside a link |
| Insert HTML fragment | Opens a panel for a raw HTML snippet; on insert the snippet is sanitized — script/style/frame elements, inline event handlers, and `javascript:`/`data:`/`vbscript:` addresses are stripped or refused, and a snippet that is entirely unsafe leaves the region unchanged |
| Insert global variable | Opens a panel listing the CMS global variables (the REST `percglobalvariables` table, falling back to manual name entry when the table cannot load); inserting writes the stored `perc-global-variable-marker` span with the variable's value |
| Insert inline template | Opens a panel that browses to a CMS item and loads its allowed snippet-template variants; choosing a variant and **Apply** writes an inline-template link (`rxinlineslot="105"`, `inlinetype="rxvariant"`, with the item's `sys_dependentid` and the variant's `sys_dependentvariantid`) at the cursor. The link text stays editable after the pick; editing the path clears the picked item and variant so **Apply** disables again until another item is browsed. **Apply** stays disabled until an item and variant resolve, and an unsafe path such as `javascript:` is never inserted |
| Clear formatting | Removes inline formatting from the selection |

The toolbar is one Tab stop with arrow-key travel (the block-format
selector travels with the buttons; open its dropdown with the keyboard or
mouse to change the format); toggle buttons report their pressed state,
**Escape** returns focus to the edited region, and applying a link with an
empty address moves focus to the address field.
Closing or canceling a browse picker restores focus and the text
selection to the region; a picked item whose resolved address uses an
unsafe scheme (`javascript:`, `data:`, …) is refused with a notice and
leaves the region markup unchanged.
Formatting edits the region markup in place, so the normal **Save
fields** persists it and it is still there after reload. Alignment is
stored as an inline `text-align` style on the block (only `left`,
`center`, `right`, and `justify` survive sanitization), indent padding as
a bounded `padding-inline-start`, and code as `<code>` /
`<pre><code>` markup — all of which round-trip through save and reload
unchanged. Any inline HTML
edit that still carries script or event markup, or a `javascript:` address,
is refused before the save with **That HTML contains script or event markup
that cannot be saved** and the stored value stays. (The full
TipTap toolbar with text/highlight color and bookmarks lives in the
Content Editor — see [Content Editor](id:admin-content-editor).)

#### Pasting into an inline HTML region

Pasting into an inline rich-text region runs the clipboard payload
through the same cleanup the Content Editor applies on paste, before
anything reaches the assembled page:

- **Word / Docs / Office HTML** keeps its meaning and loses its wrapper:
  Office namespaced markup (`o:`/`w:`/`m:`…), `mso-*` classes and styles,
  style/XML metadata blocks, and conditional comments are removed;
  Word list paragraphs become real bulleted or numbered lists (nested
  levels included); tables stay tables with header cells and merged
  (`colspan`/`rowspan`) cells intact; links keep safe addresses.
- **Any paste** loses unsafe markup either way: `script`, style, frame,
  and similar elements, inline event handlers (`onclick`, `onerror`, …),
  `srcdoc`, and `javascript:` / `data:` / `vbscript:` addresses are
  stripped while the surrounding text is kept.
- **Plain-text pastes** insert as text — line breaks are preserved and
  markup-looking text stays literal. When a paste's HTML cleans up to
  nothing (for example it held only a script), the clipboard's plain-text
  rendition is used instead; a paste that is unsafe-only changes nothing.

The cleaned markup lands at the cursor (replacing the selection), marks
the session dirty like any other inline edit, and is what **Save fields**
persists — reload the assembly host and the saved region still shows the
sanitized HTML. This interceptor covers inline HTML regions in Active
Assembly; single-line text, long-text, and number regions keep their
plain native paste behavior.
### Undo and redo in the inline rich-text region

The inline toolbar keeps a bounded history of the region's markup for
the field being edited. Every toolbar command, a burst of direct typing
(one step per burst, not per character), and a managed link or image
pick can be undone with the **Undo** button or **Ctrl+Z** (same on
macOS, **Cmd+Z**) while the cursor is in the region, and redone with
**Redo**, **Ctrl+Shift+Z**, or **Ctrl+Y**. A new edit clears the redo
steps. Restoring a step keeps the cursor at the same text position and
updates the pending field draft, so **Save fields** persists the undone
or redone markup exactly like a fresh edit. The history is per field:
switching to another field, or a save/reload repaint of the region,
starts it again from the current markup, so an undo can never bring
back another field's text. The link-address field keeps its own native
text undo.

## Page workflow and check-out

The host chrome carries the page's workflow bar even while you assemble:
the current **State**, the transitions that state allows, and the
check-out controls. The **Workflow** panel above the session strip is the
same reusable workflow panel the Content Editor shows: allowed transitions
render as buttons, **requires comment** marks transitions that need a
comment, and the **Transition comment** box feeds the selected run. A
missing comment blocks the run with an explanation, and a comment
containing a character that cannot be saved is refused before the call.
**Check Out** / **Check In** manage the checkout
(**Checked out to** names the owner, **Not checked out** when free);
checking out an item another user holds, or checking in an item that is
not checked out to you, shows a conflict message instead of succeeding,
and a permission refusal says so directly. **Check In** first asks you to
save or discard unsaved field edits (see
[Content, Layout, and Style modes](#content-layout-and-style-modes)).
A completed transition shows **Workflow transition completed** and
refreshes the state; failures stay in the bar and change nothing.

### Ad-hoc assignees, quick Approve/Reject, and incremental queue

The workflow panel also carries the same ad-hoc assignee editor and
confirm dialogs as the [Content Editor](id:admin-content-editor):

- **Ad-hoc assignees** — the workflow panel lists staged assignees under
  **Ad-hoc assignees** with **Remove assignee**, and adds a typed name
  with **Add assignee**. When the chosen transition requires assignees
  (`assigneeRequiredTriggers` from the workflow transitions read), the
  panel does not run it directly: a **Choose assignees** confirm dialog
  opens showing the staged names. **Run transition** runs the transition
  with those names; an empty list keeps the dialog open with an
  explanation and sends nothing, **Cancel** (or Escape) closes it without
  calling the server, and a server refusal stays on the dialog with the
  reason. Once the transition completes, the staged assignee list clears
  and a transition may change the delegation, so an open **Show
  delegation** panel reloads the persisted names.
- **Approve / Reject** — when the loaded allowlist names an Approve-style
  or reject-style transition, the session strip carries a quick
  **Approve** / **Reject** button. Each opens a comment confirm; a
  reject-style transition (including an **Approve** the server marks
  comment-required) keeps confirm disabled until a comment is entered,
  and a comment containing a character that cannot be saved is refused
  before the call. An assignee-required quick action hands off to the
  assignee confirm with the typed comment. Success is announced (**Item
  approved.** / **Item rejected.**); failures (HTTP 400, 403, 409, or an
  application error) stay on the dialog and never claim the item moved.
  A completed transition refreshes workflow state, checkout owner, and
  tip revision while preserving unsaved Content, Layout, and Style edits.
- **Incremental queue** — the session strip carries **Approve for
  incremental**, **Unapprove from incremental**, and **Remove from
  incremental**. Each opens its own confirm dialog and calls the existing
  incremental-queue endpoint; **Cancel** sends nothing. Only pages and
  assets can be queued — a template or other item keeps the dialog open
  with the "only a page or asset" message, HTTP 400/403/409 stay on the
  dialog, and the completion notices (**Approved onto the incremental
  queue** / **Unapproved from the incremental queue** / **Removed from
  the incremental queue**) appear only after the server accepts. These
  actions never reload your field edits, so unsaved drafts survive.
- All of these actions follow the same edit-session gates: **Preview
  only** hides the quick Approve/Reject bar, the incremental buttons, and
  the assignee editor; unsaved edits are preserved across workflow
  writes; and **Check In** still asks you to save or discard unsaved
  edits first.

## Item lifecycle actions

The session strip also carries the same item file/lifecycle actions the
[Content Editor](id:admin-content-editor) offers, under the same
edit-session gates and with the same REST endpoints:

- **Move to folder** opens the shared move destination picker, prefilled with
  the item's current parent folder. Choosing a different folder moves the
  item (`POST /rest/folders/move/item`), updates the active item path and
  keeps you on the same item; choosing the current folder is refused without
  calling the server (**Choose a different folder. This item is already
  there.**). Cancelling the picker sends nothing. Unsaved field edits survive
  the move.
- **Rename** submits the listing name (`POST /rest/folders/rename/item`) and
  reloads the item's fields so the active name, path and overlay refresh. A
  name containing a character that cannot be saved (NUL), a blank name, or a
  name with a slash or backslash is refused before the lookup or POST; a
  successful rename confirms with **Renamed**.
- **Copy to folder** opens the shared copy destination picker, prefilled
  with the parent folder, and copies the saved item into the chosen folder
  (`POST /rest/folders/copy/item`) while leaving this editor on the original
  item (**Copied into the chosen folder. This editor stays on the original
  item.** with the target name). Permission (HTTP 403) and destination
  conflict (HTTP 409) failures keep the picker open with the named error and
  the attempted folder; HTTP 400 and 404 show the error notice and no success.
- **New copy** and **Promotable version** confirm in an in-app dialog (never
  a browser prompt), create the copy through `itemmanagement newCopy` /
  `promotableVersion`, and switch the editor to the new copy's content id.
  Cancelling sends nothing; HTTP 400, 403, 404, and 409 surface as failure
  notices and leave the original item open.
- **Recycle** asks for confirmation in an in-app dialog, refuses folders,
  deletes the non-folder item through `DELETE /rest/folders/item/{path}`, and
  navigates cleanly to the item's former parent folder in
  [Content Explorer](id:admin-content-explorer). HTTP 403, 404, and 409 remain
  on the editor with the named item in the error. Cancelling sends nothing.

These actions follow the session gates: they are hidden while **Preview
only** is on (the host's read-only view session), disabled while a field or
override save is in flight, and a dirty unified session (unsaved Content,
Layout, or Style edits) is guarded by an in-app confirm before any action
that reloads or leaves the item; **Cancel** keeps the draft and sends
nothing, **OK** discards the draft and continues. The server repeats every
permission and checkout check, so another user's checkout or a missing right
is reported as the matching forbidden/conflict error instead of success.
While a recycle is being processed the field controls lock and a newer draft
is rechecked before deletion, so an edit made during the request is never
dropped silently; leaving the visual editor cancels any in-flight lifecycle
continuation's navigation.

## Scheduled transitions

The workflow bar also carries the same **Show scheduled transitions**
toggle the Content Editor header uses for an open item. It is collapsed by
default and loads the item's dates (`GET
/services/itemmanagement/item/getitemdates/{id}`) only when opened:

- The panel lists the item's embargo (**Embargo (publish from)**, the
  publish start date) and expiry (**Expiry (until)**, the removal end date)
  — the two triggers that arm the workflow's scheduled (aging) transitions.
  An item with neither date shows **No embargo or expiry dates are
  scheduled for this item** instead of a blank panel.
- A dates load failure (for example HTTP **403** or **404**) is shown as an
  error with **Retry** — it is never treated as an empty schedule. While
  the dates load, a polite live region announces the loading status, and
  the toggle exposes its open state to assistive technology.
- **Set schedule** opens the same Schedule dialog (publish start, removal
  end, optional comments, `POST
  /services/itemmanagement/item/setitemdates`) and a save refreshes the
  panel rows; **Clear schedule** opens the same clear-schedule confirm, and
  a clear only reports success after the refreshed dates are empty. Save
  refusals (HTTP **400**, **403**, **409**, or an application-level
  failure) stay on the dialog with the reason.
- **Set schedule** and **Clear schedule** follow the same permission gate
  as **Publish Now** (pages and assets only; not templates, folders, or
  unsaved items) and are disabled while a field or override save is in
  flight. The panel refresh only updates the scheduled dates, so unsaved
  Content, Layout, and Style edits — and the close-tab / **Check In** dirty
  guards — are preserved across a schedule save.

## Delegation, workflow history, related content, site impact, and translations

The workflow bar also carries the same collapse toggles the
[Content Editor](id:admin-content-editor) header uses for an open item, so
authors in the visual editor no longer have to leave the canvas to inspect
them. Each panel is collapsed by default, loads only when opened, and
never reloads your field edits — unsaved Content, Layout, and Style edits
survive opening, using, and closing every panel below.

- **Show delegation** (pencil/edit sessions only; hidden while **Preview
  only** is on) opens the assignee panel: the **Currently assigned** list
  loads from `GET /services/itemmanagement/workflow/assignees/{id}` when the
  panel opens. Add a name with **Add assignee**, remove one from the draft,
  and **Save assignees** replaces the list (`POST` to the same endpoint)
  and reloads the persisted names — the saved notice only appears after
  the server confirms. A name containing a character that cannot be saved
  is refused before anything is sent, an unchanged draft sends nothing,
  and HTTP **400**, **403**, and **409** keep the draft with the reason. A
  load failure shows an error with **Retry** instead of a misleading
  "nobody assigned". Switching to another item closes and clears the
  panel, so a staged draft can never be saved against the wrong item.
- **Show workflow history** lists the recorded transition comments for the
  item (date, user, transition, and comment) from the same revisions read
  the compare panel uses. An item with no recorded comments shows **No
  workflow comments are recorded for this item**; a load failure shows an
  error with **Retry** and is never treated as an empty history. The panel
  is read-only — it never runs a transition or restores a revision.
- **Related content** opens the same related-content panel the Content
  Editor shows: the item's slot and local relationships, with insert,
  remove, reorder, quick-add, bulk attach, and template/slot moves in edit
  sessions. **Preview only** switches it to the read-only list. Related
  changes refresh the host slot list through the same slot-relationship
  services; the assembled preview keeps your unsaved inline edits and
  re-renders from the server on the next save or reload.
- **Show site impact** (pages only) lists the pages and templates that
  reference this page — **Page Name**, **Site**, and **Status** for pages —
  from `GET /services/itemmanagement/item/siteimpact/page/{id}`. Nothing
  else linking to the page shows **Nothing else links to this page**; a
  load failure shows an error with **Retry**.
- **Translations** opens the same translations panel the Content Editor
  shows for the open item: the item's current locale and its translation
  variants (locale, role, and content id) from `GET
  /rest/content-explorer/translations/{itemId}`, plus a create form listing
  the content-usable target locales that do not have a copy yet. **Open
  locale copy** switches the visual editor to that variant in the current
  mode (Content, Layout, Style, or Preview only); creating variants posts
  to `POST /rest/content-explorer/translations`, and when exactly one copy
  is created the editor lands on it. Switching away with unsaved edits asks
  through the same discard confirmation as other item switches — cancelling
  keeps the item and every draft, and approving discards them. The panel
  closes whenever you switch items, and it is available in edit sessions
  and Preview only alike.

## Compare revisions and Publish Now

The session strip carries **Compare revisions** and **Publish Now** next
to **Save fields** and **Cancel**:

- **Compare revisions** opens the assembly-aware side-by-side compare
  (fields, slot contents, and rendered previews of two revisions) inside
  the editor chrome without leaving the page you are editing, so unsaved
  edits survive the trip. **Close compare** returns to the editor. The
  standalone compare window and deep link are described in
  [Assembly Compare](#assembly-compare) below.
- **Publish Now** opens a confirmation dialog that demand-publishes the
  current page (or asset) through the sitemanage publish endpoint.
  **Cancel** sends nothing; **Publish** reports **Publish started.** when
  the request is accepted, and a refusal (HTTP 400/403/409 or a publish
  preflight failure) stays on the dialog with the reason instead of
  claiming success. **Publish Now** is offered for saved pages and assets —
  not templates, folders, or unsaved items — and is unavailable while a
  field save is in flight.

## Stage, Remove from staging, Take down, and Publishing history

The session strip also carries the same item-level publishing actions the
[Content Editor](id:admin-content-editor) offers for the open item, reusing
the shared publish handlers and the Publishing history dialog. Each action
confirms through the in-app dialog (**Cancel** or **Escape** sends nothing)
and never reloads or clears your field edits, so unsaved Content, Layout,
and Style drafts — and the close-tab / **Check In** dirty guards — survive:

- **Stage** asks first, then copies the open page or asset to staging
  (`GET /services/sitemanage/publish/page/staging/{id}` or
  `/resource/staging/{id}`). Success announces **Item staged.**; HTTP
  **400** / **403** and application-level `FORBIDDEN` / `BADCONFIG` /
  `INVALID` responses stay on the host as failures (**Could not stage
  this item.**) and never claim success. Stage does not publish live.
- **Remove from staging** asks first, then removes the open page or asset
  from staging (`GET
  /services/sitemanage/publish/takedown/page/staging/{id}` or
  `/takedown/resource/staging/{id}`). Success announces **Item removed
  from staging.**; HTTP failures stay on the host. It does not unpublish
  the live site or delete the CMS item.
- **Take down** (unpublish) asks first; the confirm lists the pages that
  link to the item (`GET
  /services/itemmanagement/item/findLinkedItems/{id}`, up to ten), then
  calls `GET /services/sitemanage/publish/takedown/page/{id}` or
  `/takedown/resource/{id}` (or `PUT` of the linked-page list when that
  list is non-empty). Success announces **Item taken down.**; HTTP
  **400** / **403** and application-level refusals stay on the host and
  never claim success. Take down does not delete the CMS item.
- **Publishing history** opens the read-only item history dialog (`GET
  /services/itemmanagement/item/pubhistory/{id}`) listing server,
  location, revision, date, operation, and status rows newest first. It
  never publishes or takes down; an item that has never been published
  shows an empty-history message, and HTTP **404** / **403** are errors in
  the dialog rather than empty success. **Close** (or **Escape**) closes it
  and returns focus to the button that opened it.

**Stage**, **Remove from staging**, and **Take down** are offered for saved
pages and assets — not templates, folders, or unsaved items — and only in
the edit session (**Preview only** hides them, while **Publishing history**
stays readable in both edit and **Preview only**). The buttons are disabled
while a field or override save is in flight or an item-level publish action
is already running, and a refresh after switching to another item clears
in-flight completion/error notices and closes the history dialog.

## Revision history, restore, and force check-in

The visual editor also carries the same revision and lock actions the
[Content Editor](id:admin-content-editor) offers, so authors and admins do
not have to leave the canvas for them:

- **Show revisions** (edit sessions only; hidden while **Preview only** is
  on) opens the restore panel, which lists the item's revisions from
  `GET /services/itemmanagement/item/revisions/{id}` only when opened. Pick
  a revision and choose **Restore prior revision**: the in-app confirm
  names the revision and warns that unsaved edits will be lost (**Cancel**
  sends nothing), then the chosen revision is promoted as the current
  version (`GET
  /services/itemmanagement/item/restoreRevision/{revision-guid}`) and the
  editor refreshes fields, preview, workflow state, and page
  Layout/Style overrides from the restored item. Success announces
  **Prior revision restored.** and closes the panel. History stays
  append-only — a restore writes a new head revision, it never rewrites
  the past. An item with nothing to restore shows **No prior revisions
  are available to restore.**; a load failure shows **Could not load the
  revisions for this item.**; HTTP **403** / **404** and other failures
  stay on the panel (**You are not allowed to restore a revision of
  this item.**) and never claim success. The same panel also carries the
  Content Editor's **Promote revision** form, which promotes the selected
  revision through the same restore endpoint behind the same confirm and
  refreshes the editor on success.
- **Force Check-in** appears next to **Check In** only while another user
  holds the checkout. The in-app confirm names the lock owner and warns
  that other users will lose their checkout (**Cancel** sends nothing),
  then the lock is released through `GET
  /services/itemmanagement/workflow/forceCheckIn/{id}` and **Checked in**
  is announced; the button then disappears until the item is checked out
  again. HTTP **403** (**You are not allowed to force check-in this
  item.**), **404**, and **409** (the item is no longer checked out) stay
  on the host as failures. Force check-in only releases the lock — it
  does not save or discard unsaved drafts, which keep their normal
  save/discard lifecycle.

Restore, promote, and force check-in serialize with field saves,
publishing actions, and item lifecycle writes on the same item, and
switching to another item drops any in-flight completion so a late
response can never refresh or announce success for the wrong item.

## Assembly Compare

**Compare revisions** opens the assembly-aware side-by-side compare of
two revisions of the assembled item:

```
/cm/app/spa.jsp?entry=assembly&mode=compare&contentId=<id>&rev1=<id>&rev2=<id>&templateId=<id>
```

The legacy `cm/app/compare.jsp` htmldiff window redirects here, and the
Explorer **Compare** action opens it directly. The view has three tabs:

| Tab | What it shows |
|-----|---------------|
| **Fields** | Editable field values of both revisions — **Changed** vs **Same**, with **Show changed fields only** to hide untouched fields |
| **Slots** | Slot contents per revision: **Added**, **Removed**, **Moved**, **Template changed**, **Unchanged** snippet ids |
| **Rendered** | The assembler render of each revision side by side |

On the **Fields** tab, changed values default to an inline token diff:
tokens removed from revision 1 are struck through and tokens added in
revision 2 are highlighted, while surrounding text is left untouched.
The **Diff** / **Raw** toggle switches the same cells back to plain
strings; the diff renders field values as inert text, so HTML or script
markup in a value is never interpreted as markup. Unchanged rows always
show raw text.

On the **Rendered** tab, the **Preview viewport** switcher applies a
responsive preset to both revision previews at once — **Desktop**
(1280×800), **Tablet** (768×1024), **Mobile** (375×812), or **Custom**
with an explicit width (320–3840 px) — so `@media` queries in the
assembled page evaluate at the same size on both sides. Each pane
scrolls horizontally when the chosen preview is wider than its column;
an invalid custom width keeps the last valid size and shows the
cataloged width-range notice.

Revision pickers list revisions newest first, **Swap revisions**
exchanges the sides, and the template picker chooses which template
renders the pair. **Compare draft vs. published** selects the current
draft revision and the published (public) revision in one click, with
**Published** on the left and the current draft on the right; the revision
picker labels, the Fields and Slots column headers, and the Rendered pane
headers display **Draft** / **Published** badges for the selected sides.
The button is disabled with an inline reason when the item has never been
published, has fewer than two revisions, reports a published revision
that is not in its revision history, or when draft and published are the
same revision. An item with fewer than two revisions says it has
nothing to compare; a compare load failure shows **Could not compare
these revisions**. This is distinct from the Explorer field compare: the
data comes from `GET /services/assembly/revision-compare`, which returns
the field diff, the per-revision slot contents, and each side's render
URL (only same-origin assembler renders are framed), and
`GET /services/itemmanagement/item/revisions/{id}` reports
`currentRevision` plus `publishedRevision` (`0` when never published).
To make one of the
compared revisions current instead of only inspecting it, use **Show
revisions** above.

## Legacy bookmarks

The retired Active Assembly dialog panes
(`ui/activeassembly/workflow/workflowactions.jsp`, `adhocsearch.jsp`,
`adhocresults.jsp`) return HTTP 301 to the SPA editor shell — in-context
workflow transitions live in the editor workflow panel and the workflow
bar above. `ui/activeassembly/UserStatus.jsp` and
`ui/activeassembly/help/aboutaahelp.jsp` redirect to the SPA Assembly
shell. None of the legacy JSP files ship in 8.2.

## Related

- [Content Editor](id:admin-content-editor)
- [Content Explorer](id:admin-content-explorer)
- [Action Page](id:admin-action-page)
- [Design templates](id:admin-design-templates)
