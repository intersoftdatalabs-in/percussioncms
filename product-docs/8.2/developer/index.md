---
id: developer
title: Developer
description: Developer guides for Percussion CMS 8.2
version: "8.2"
order: 50
tags: [developer]
---

# Developer

Extension points, REST, assemblers, Virtual Sites, and building Percussion CMS 8.2 from source.

## Topics

- [Developer shell](id:developer-shell-ia)
- [REST API](id:developer-rest)
- [Virtual Sites](id:developer-virtual-sites)
- [Extensions & packages](id:developer-extensions)
- [Product page packages](id:developer-page-packages)
- [Pilot product package walkthrough](id:developer-page-package-pilot)
- [Nav slots manifest authoring](id:developer-nav-slots-manifest)
- [Form widget rich-text editor](id:developer-widget-editor)
- [Widget Builder](id:developer-widget-builder)
- [Auto Translations](id:developer-auto-translations)
- [Developer Preferences](id:developer-preferences)
- [Community Visibility Navigator](id:developer-community-visibility)
- [Calendar 2.0 widget runtime](id:developer-calendar-widget)
- [Build from source](id:developer-build-source)

Operators using **Developer → Content types** lock/save/copy chrome: [Developer Content Types](id:admin-developer-content-types).

Operators using **Developer → Locales** create/save/delete chrome and the
auto-translation set editor: [Developer Locales](id:admin-developer-locales),
[Auto Translations](id:developer-auto-translations).

Operators using **Developer → Preferences** (default object ACL template):
[Developer Preferences](id:developer-preferences).

Operators using **Developer → Community Visibility** (read-only navigator by
community and object type): [Community Visibility Navigator](id:developer-community-visibility).

Operators using **Developer → Workflows** allowed content types, create / copy /
update / delete chrome: [Developer Workflows](id:admin-developer-workflows).

Operators using **Developer → Locales** create/save/delete chrome and the
auto-translation set editor: [Developer Locales](id:admin-developer-locales).

Operators using **Developer → Relationship Types** create/save/delete chrome
(user types; system types read-only): [Developer Relationship Types](id:admin-developer-relationship-types).

Operators using **Developer → Shared Fields** create/save/delete chrome: [Developer Shared Fields](id:admin-developer-shared-fields).

Operators using **Developer → System definition** field save/add/delete, control properties, stylesheet, and application-flow chrome: [Developer System Def](id:admin-developer-system-def).

Operators using **Developer → Slots** create/delete chrome: [Developer Slots](id:admin-developer-slots).

Operators using **Developer → Item Filters** create/save/delete chrome: [Developer Item Filters](id:admin-developer-item-filters).

Operators using **Developer → Searches** create/delete chrome: [Developer Searches](id:admin-developer-searches).

Operators using **Developer → Communities** create/delete chrome: [Developer Communities](id:admin-developer-communities).

Operators using **Developer → Roles** browse, create, add-one-user, remove-one-user, description-edit, and delete chrome: [Developer Roles](id:admin-developer-roles).

Operators using **Developer → Keywords** create, edit, and delete keyword
definitions, and add, relabel, or remove one choice on an existing keyword. The
list changes only after the existing keyword update succeeds. The keyword label,
description, sequence, and the other choices stay as they were. Changing a
choice label leaves that choice's value, description, and sequence. A blank
choice or label is not sent. Cancel does not write. A duplicate label or value
does not add a second row, and a duplicate label does not replace another
choice. Removing the last choice clears the list and does not delete the
keyword. HTTP 400, 403, and 409 leave the previous choices in place.
Deep link: `spa.jsp?entry=developer&section=keywords`. Contract:
[REST API](id:developer-rest).

Operators using **Developer → Views** create/delete chrome: [Developer Views](id:admin-developer-views).

Operators using **Developer → Display Formats** create/delete, column add/remove/reorder, and default sort chrome: [Developer Display Formats](id:admin-developer-display-formats).

Operators using **Developer → Action Menus** create/delete and usage/command/visibility chrome: [Developer Action Menus](id:admin-developer-action-menus).

Operators using **Developer → CE Controls** create/save/delete chrome: [Developer CE Controls](id:admin-developer-ce-controls).

Operators using **Developer → Server Configs** edit/save chrome:
[Developer Server Configs](id:admin-developer-server-configs).

Operators using **Developer → File Explorer** (allow-listed browse; not SY-05
application files, not SY-02 server configs):
[Developer File Explorer](id:admin-developer-file-explorer).

Operators using **Developer → Database Explorer** (allow-listed JDBC catalog
browse of datasources → tables/views; read-only; not File Explorer):
[Developer Database Explorer](id:admin-developer-database-explorer).

Operators using **Developer → Problems** (read-only session design/validation
list; navigate-to-source when a peer editor exists; not pipeline application
validation):
[Developer Problems](id:admin-developer-problems).

Operators using **Developer → Object Sorter** (session-only sort and custom
order of the current Content Types catalog; not persisted as a CMS user
preference):
[Developer Object Sorter](id:admin-developer-object-sorter).

Operators using **Developer → Pipelines** browse, Admin start/stop, pipe IR, and OpenAPI chrome:
[Developer Pipelines](id:admin-developer-pipelines).

Operators using **Developer → Application Files** browse/create/lock/save/unlock/folder/download/replace chrome (XML
application CMS/resource files; distinct from Server Configs):
[Developer Application Files](id:admin-developer-application-files).

## Accessibility — delete confirm

Destructive **Delete** on Developer catalog editors (Searches, Views, Display
Formats, Item Filters, Locales, Slots, Communities, Shared Fields, Keywords,
System definition fields, Content Types, Action Menus, CE Controls,
Workflows, and Application Files) uses an
**in-app confirm dialog**, not the browser `window.confirm` prompt. The dialog is a
modal with a title, message, **Cancel**, and **Delete**. Screen readers can
announce it; Escape cancels when the delete is not in progress.

## Architecture snapshot

```text
WebUI (SPA / editors)
        │
        ▼
Public REST (rest module: resources, DTOs, IXxxAdaptor)
        │
        ▼
sitemanage apibridge (implements adaptors)
        │
        ▼
system / design webservices / objectstore
```

Key rules for modern APIs:

- New public HTTP surfaces belong in the **`rest`** module.
- **`rest` must not depend on `sitemanage`** (reactor cycle).
- Adaptor implementations live in **sitemanage** and stay thin.

## Assemblers

8.2 continues assembler modernization (HTML-first and Markdown helpers). Product documentation
dogfoods Markdown assembly through Virtual Sites. **Legacy / XSL** (`legacyAssembler`) remains
supported for existing templates; it is not recommended for new work. Operator support
statement and cookbook: [XSL and legacyAssembler support](id:admin-xsl-legacy-assembler).
Assembler picker: [Design templates](id:admin-design-templates).

## Related engineering notes

Internal task docs for Virtual Sites live under repository
`docs/ai-generated/tasks/virtual-sites-git-docs/` (not part of this product site tree).
