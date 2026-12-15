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

## Cross-panel object deep links

**Problems → Open source** and the **Community Visibility** navigator's per-row
**Open** button hand a targeted `(section, objectId)` selection to the peer
catalog: the shell switches tabs and the peer panel auto-selects and opens the
referenced object. The hand-off is consumed once — if the object was renamed or
deleted, the peer tab shows a notice naming it instead of opening anything, and
revisiting the tab later shows the plain catalog. Manually picking another
section in the domain tree drops a pending hand-off.

The same behavior is available as a URL: `/cm/app/developer/<section>?object=<token>`
(or `spa.jsp?entry=developer&section=<slug>&object=<token>`), which survives
login returns. Blank or unsafe tokens are ignored. Community Visibility maps
its object types to peer sections (content types, templates, slots, display
formats, searches, views, sites, workflows, action menus, item filters); types
without a peer catalog render no Open button.

## Related

- [REST API](id:developer-rest)
- [Extensions & packages](id:developer-extensions)
