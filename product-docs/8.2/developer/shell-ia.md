---
id: developer-shell-ia
title: Developer shell
description: 3-pane Developer shell navigation, density, and detail rail in Percussion CMS 8.2
version: "8.2"
order: 52
tags: [developer, ui]
---

# Developer shell

The **Developer** module (`/cm/app/developer`, entry `spa.jsp?entry=developer&section=<slug>`)
uses a 3-pane shell: a left **domain tree**, a center **catalog** pane, and a right
**detail rail**.

## Panes

| Pane | Contents |
|------|----------|
| **Domain tree** | Design objects grouped as Content, Assembly, UI, Security, System, plus Pipeline Apps. A filter box narrows sections by name. |
| **Catalog** | The existing per-section catalog table (content types, templates, slots, and so on). Deep links (`section=<slug>`) and catalog selectors are unchanged. |
| **Detail rail** | Section context (domain breadcrumb) plus navigator panels. Database Explorer, Problems, and Object Sorter are full catalog sections in the center pane; the rail itself shows section context and navigator panels. The rail auto-collapses when an object detail editor opens so editors get full width, and can be toggled manually from the toolbar (**Show / Hide context rail**). |

## Keyboard

- **Up / Down** move between visible tree items; **Home / End** jump to the first / last item.
- **Left / Right** collapse or expand a domain group; **Enter** or **Space** selects.
- **Escape** returns focus to whatever held it before the tree took focus.
- Inside tabbed object editors (such as Templates), **Left / Right / Home / End** move between editor tabs.

## Density

The catalog toolbar carries a **density** switch. **Comfortable** is the default;
**Compact** tightens cell padding and section spacing for dense review sessions.
Detail panels render grouped sections and tabs, with a sticky toolbar shared with
the catalog surface.

## Related

- [REST API](id:developer-rest)
- [Extensions & packages](id:developer-extensions)
