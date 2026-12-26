---
id: admin-content-editor
title: Content Editor
description: React Content Editor — opening items, checkout and save, field validation, TipTap rich text, autosave drafts, workflow, and revisions
version: "8.2"
order: 42
tags: [admin, content editor, ui, rich text, tiptap, workflow]
---

# Content Editor

The **Content Editor** is the React editor host for a single page, asset,
or generic Rhythmyx content item.
It renders the fields of the item's content type, checks the item out to
you, and saves edits back through the itemmanagement services. It replaces
the leftover classic editor pages (`?view=editor`, `editAsset.jsp`,
`checkoutedit.xml`): bookmarks to those forms land on this host instead.

For browsing, folders, and the full action catalog, see
[Content Explorer](id:admin-content-explorer). For arranging content inside
an assembled page, see [Active Assembly](id:admin-active-assembly).

## Opening the editor

From the product Explorer (`spa.jsp?entry=explorer`), select a **page or
asset** row and use **Edit**, **Quick Edit**, **View content**, **Open**, or
**New Item**. **Edit** and **Quick Edit** open the editor in edit mode and
check the item out to you. **View content** opens the same host read-only.
**Open** on a folder browses into the folder instead of opening the editor,
and folders are never editable. **Home → Create** also creates the item and
opens it here, as does **Open in Editor** on the
[Action Page](id:admin-action-page).

You can bookmark the host directly:

```
/cm/app/spa.jsp?entry=editor&contentId=<id>&mode=edit
/cm/app/spa.jsp?entry=editor&contentId=<id>&mode=view
```

After the SPA boots, the query form rewrites to the pretty `/cm/app/editor`
route and stays there on reload. `mode` accepts:

| Mode | Behavior |
|------|----------|
| `edit` (default) | Checkout, edit, save, workflow, and revision controls are available |
| `view` | Read-only fields; no save, check-in, or workflow buttons |
| `promote` | A revision-promotion form only: pick a stored revision and promote it to current |

With no `contentId`, the host shows the create form instead: choose a
content type and destination folder, name the item, and (for pages) pick a
template. **Edit Metadata** on a page opens this same host with the page
metadata fields grouped under **Page Summary**, **SEO**, **Tags And
Categories**, **Calendar**, and **Additional Code**, plus a **Site Impact**
section listing pages and templates that reference the page.

### Generic Rhythmyx items

A workflowed item that is neither a CM1 Page (`percPage`) nor a shared
asset opens in this same React editor host. Nothing assumes `percPage`
fields exist: the page-template picker, grouped page metadata, and Site
Impact section are page-only and stay hidden, while the content type's
fields, child tables, workflow, revisions, and translations work as for
any item. **Preview**, **Publish Now**, **Stage**, and **Take Down** for a
generic item go to the page/render endpoint affinity — the same fallback
Explorer uses for an item with no page or asset endpoint — so a generic
item never invents an `/Assets/...` view URL. Design templates are not
content items; edit them in [Design templates](id:admin-design-templates)
instead. No legacy `?view=editor` form is used for any of these classes.

## Checkout, save, and close

Opening an item in **edit** mode checks it out to you; the host shows
**Checked out to** with the checkout owner. If another user holds the
checkout, the form is locked and says so — you cannot save over their work.
**View content** never checks the item out.

The everyday loop is:

1. Edit fields in the form. Field rows follow the content type's field
   sequence; system fields the type declares hidden render no row but their
   stored values still round-trip on save, and required/read-only field
   rules from the content type apply to the draft live.
2. **Save** writes the draft. Scalar, HTML, and repeatable child-table
   values persist through `PUT /services/itemmanagement/item/fields/{id}`;
   file and image picks upload through the item binary endpoint
   (`PUT /services/itemmanagement/item/binary/{id}/{field}`), and
   **Download** on a file/image control fetches the stored binary
   (`GET /services/itemmanagement/item/binary/{id}/{field}/content`),
   including in read-only **View content**.
3. **Check In** ends your checkout, optionally with a **Revision comment**.
   A comment containing a character that cannot be stored is refused
   before the request is sent. **Force Check-in** is offered only where
   your role allows it.
4. **Close** with unsaved edits asks first: **Save & close** writes and
   then closes, **Discard** closes without writing. **Revert changes**
   restores the loaded values in place.

A successful save reloads the form from the server, so what you see is
what is stored. HTTP **400**, **403**, and **409** on save or check-out
stay in the host as errors — they are never shown as a successful save.

### Validation

Validation runs before anything is sent, and again on the server:

- A blank required field blocks the save. The error summary names each
  problem field, focus moves to the first invalid field, and a group
  holding an error (page metadata groups, child tables) expands on its
  own. Invalid dates and numbers get their own field messages.
- Edited fields also get a debounced advisory server check while you
  type; a rejection shows inline on that field and clears once corrected.
  The advisory check never saves — only **Save** writes.
- Keyword fields offer only the catalog choices loaded for that field.
  A value that is not a loaded choice blocks the save and names the
  field; clearing the keyword to empty is still allowed. **Clear
  keyword** empties the choice locally — **Save** then writes the empty
  value, and **Close** without saving writes nothing.
- HTML containing script tags, inline event handlers, or `javascript:`
  URLs is blocked on the client, and an HTTP **400** from the fields PUT
  is mapped back onto the HTML field rather than treated as success.
- Values containing a NUL character cannot be saved in text, long-text,
  HTML, link, keyword, numeric, date, yes/no, or child-table cells. A
  child-table cell that cannot be saved names the table, row, and field,
  and no fields PUT is sent.

### Autosave drafts and Review changes

While the edit form is dirty, your text edits are mirrored to a browser
draft. If you reload or return later, the host offers **Restore draft** /
**Discard draft**. Restoring only refills the local form — it never
writes to the server, so it cannot clobber a newer save by someone else.
A successful save (or returning to a clean form) clears the stored
draft. Staged file picks are not part of the draft: pick the file again
after restoring.

**Review changes** lists everything that differs from the loaded item —
scalar edits, child-row edits, additions, and deletions named by table,
row, and changed cell — and each entry can be reverted on its own,
client-side, without a server call.

Repeatable child field sets render as one grid per set below the scalar
fields. Rows keep their server row ids through **Add row**, **Move row
up**, **Move row down**, and **Remove row**; **Save** persists the rows,
in grid order on sequenced sets, through the same fields PUT. Taxonomy
fields (`sys_CheckBoxTree`) render the category tree with one checkbox
per selectable category and persist checked ids in the legacy
semicolon-delimited format.

## Rich text (TipTap)

HTML fields render in the TipTap widget (ProseMirror) with the
Percussion toolbar. Formatting saves as ordinary HTML through the same
fields PUT as every other field, so rich text round-trips through the
stored markup. Pasted Word/Office HTML is reduced to the allowed-element
contract before it enters the document.

The **Formatting toolbar** groups:

| Group | Controls |
|-------|----------|
| History | Undo, Redo |
| Text formatting | Bold, Italic, Underline, Strikethrough, text style (Paragraph, headings), Blockquote |
| Style | Text alignment (left, center, right, justify) |
| Lists | Bullet list, numbered list, indent, outdent |
| Links | Link (address editor), Remove link; the Percussion bar adds inline link, image, and template pickers |
| Color | Text color and highlight color pickers, **Clear text styling**, **Bookmark** dialog |
| Code | Inline code, code block |
| Tables | Insert table, add/remove column, merge and split cells, delete table, table caption, table properties |

**Text color** and **Highlight color** apply a styled span to the
selection and save with the field. **Clear text styling** removes that
styling from the selection. **Bookmark** opens a small editor for an
anchor name at the caret: applying creates or replaces the bookmark, and
entering an empty name removes the bookmark under the caret. Unsafe link
or bookmark values are refused with an explanation in the dialog.

The Percussion bar beside the standard toolbar adds the CMS-native
inserts: inline link and image pickers, template insertion, insert HTML,
global variables, more-link, and source view. Managed-link fields keep
manual entry and add the same Content Picker (**Browse** over Sites and
Assets) with a resolved target preview.

Keyboard contract: the toolbar is a single Tab stop with roving
tabindex — **Left**/**Right**/**Home**/**End** move across controls,
**Enter**/**Space** activate, and **Escape** in the link, bookmark, or
table dialogs closes the dialog and returns focus to the invoking
button. In **View content** the rich-text field renders as a static
read-only view with no live editor surface.

## Workflow in the editor

In edit mode the host lists the transitions the item's current workflow
state allows (`GET /services/itemmanagement/workflow/getTransitions/{id}`)
and runs a chosen trigger with an optional comment
(`GET …/workflow/transitionWithComments/{id}/{trigger}`). Triggers that
are not in that allowlist do not run. Comment-required triggers are
marked **(requires comment)** before you click; a missing comment moves
focus to the comment box and sends nothing. When a transition needs
ad-hoc assignees, the **Choose assignees** dialog confirms the run. The
workflow dialogs follow the Explorer keyboard contract: focus is trapped
inside, **Escape** or **Cancel** closes without sending, and a server
failure stays in the dialog where the fix happens. HTTP **400**, **403**,
and **409** stay in the workflow panel and do not change the state label.

Saving or clearing a publish schedule (**Schedule** / **Clear schedule** in
the header) can auto-approve the item on the server, advancing its workflow
state and revision and checking it in. The editor refreshes the workflow
panel, check-out owner, and revision after the write: untouched fields take
the server's newer values, your unsaved edits stay in place, and the item is
checked out to you again so you can keep editing. Save stays disabled while
that refresh runs or if it fails; retry the refresh from the notice in the
header to re-enable saving without losing your edits.

## Revisions

The editor keeps the item's revisions one click away. You can:

- **Compare revisions** side by side: pick two revisions, optionally
  limit to **Show changed fields only**, and step through changed fields
  with word-level differences highlighted. Each compared value can be
  restored individually from the compare grid.
- **Restore** a prior revision, which promotes it to the current
  revision.
- Open the host in `mode=promote` to run just the promotion form.

HTTP **403** (not authorized) and **404** (item or revision not found)
are shown as errors in the revisions panel — never as a successful
restore.

## Translations

With an item open, the host lists its locale variants
(`GET /rest/content-explorer/translations/{contentId}`). **Open locale
copy** switches the editor to that variant; creating a target locale
(`POST /rest/content-explorer/translations`) opens the new copy. HTTP
**403** and **409** (locale already exists) stay in the translations
panel and do not blank the editor.

## Visual page editing and asset workflows

This form host edits the item's own fields, metadata, workflow, and revisions.
For **visual page editing**, open the page in
[Active Assembly](id:admin-active-assembly): its **Content**, **Layout**, and
**Style** modes cover inline widget/field editing, page-level region and CSS
overrides in unlocked template regions, metadata/SEO chrome, workflow,
scheduled transitions, revision compare, and **Publish Now**. The workflow
bar's **Show scheduled transitions** toggle opens the same embargo/expiry
panel as this host's header (**Set schedule** / **Clear schedule** reuse the
same Schedule and Clear-schedule dialogs, and unsaved edits survive the
dates refresh). Layout mode also owns the shared vs.
local asset workflow — Shared/Local badges on each widget asset, **Promote**
to copy a local asset into `Assets/`, **Detach to local** to copy a shared
asset for this page only, and **Usage** to list the pages and templates
referencing a shared asset. **Upload or replace binary** on an editable widget
whose asset content type has image or file fields opens the inline upload
panel right in Layout mode: picking an image or file saves it through the
item binary endpoint, shows inline validation errors (wrong image type, a
filename with an unstorable character, or over the 50 MiB upload limit) and
lock state without changing the page working copy, and refreshes the canvas
preview immediately. A shared asset shows a warning that editing affects every
page using it before the upload proceeds, with **Detach to local** one click
away to switch to the local detach workflow first. Shared assets are browsable
in [Content Explorer](id:admin-content-explorer) and can be dragged onto an
unlocked page region.

To change a page template's own layout (regions, widgets, theme/CSS,
responsive preview, undo/redo, HTML metadata), use the **Page templates** tab
of [Design templates](id:admin-design-templates), not this single-item form.

## Related

- [Content Explorer](id:admin-content-explorer)
- [Active Assembly](id:admin-active-assembly)
- [Design templates](id:admin-design-templates)
- [Action Page](id:admin-action-page)
- [Publishing](id:admin-publishing)
