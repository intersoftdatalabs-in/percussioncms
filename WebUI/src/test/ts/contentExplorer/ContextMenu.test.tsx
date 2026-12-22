/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import { ContextMenu } from "../../../main/ts/contentExplorer/ContextMenu";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { renderA11yGate } from "./a11y";

/**
 * Single wall-clock budget for every polling gate in this file (#7226).
 * Each round trip here is purely microtask-driven (mocked promises
 * resolve, then setState, then render) with no real timers involved,
 * so the gates are deterministic in outcome; the budget is strictly a
 * backstop for loaded-worker scheduling lag. Every {@code findBy} and
 * {@code waitFor} uses it explicitly: the 1s/5s testing-library
 * defaults are the most-tripped cliffs when hundreds of suite files
 * share the worker host (same rationale as {@code RETRY_ROUND_TRIP_TIMEOUT}
 * in #7122 and the #7147 bin-lifecycle slice).
 */
const CONTEXT_MENU_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const CONTEXT_MENU_TEST_TIMEOUT = 30_000;

const ACTIONS: MenuAction[] = [
  { name: "open", label: "Open", sortRank: 10, menuType: "MENUITEM" },
  { name: "delete", label: "Delete", sortRank: 20, menuType: "MENUITEM" },
  { name: "edit", label: "Edit", sortRank: 5, menuType: "MENUITEM" },
];

/**
 * Vanilla DOM assertions (no jest-dom matchers) — kept portable so this
 * test runs identically whether vitest.setup.ts auto-loads
 * @testing-library/jest-dom or not (see WebUI/src/test/ts/setup.ts note
 * in the b013222f14 commit).
 */
function isInDocument(el: HTMLElement | null): boolean {
  return el !== null && document.body.contains(el);
}

describe("ContextMenu", () => {
  it("renders one menuitem per action with the action label", () => {
    render(<ContextMenu actions={ACTIONS} />);
    const menu = screen.getByRole("menu");
    expect(menu).toBeTruthy();
    expect(menu.getAttribute("data-testid")).toBe("context-menu");
    expect(screen.getByTestId("context-menu-item-open").textContent).toBe(
      "Open",
    );
    expect(screen.getByTestId("context-menu-item-edit").textContent).toBe(
      "Edit",
    );
    expect(screen.getByTestId("context-menu-item-delete").textContent).toBe(
      "Delete",
    );
  });

  it("uses an empty-state element when there are no actions", () => {
    render(<ContextMenu actions={[]} />);
    expect(screen.getByTestId("context-menu-empty")).toBeTruthy();
  });

  it("clicking a leaf action invokes onInvoke with the action name", () => {
    const onInvoke = vi.fn();
    render(<ContextMenu actions={ACTIONS} onInvoke={onInvoke} />);
    fireEvent.click(screen.getByTestId("context-menu-item-delete"));
    expect(onInvoke).toHaveBeenCalledTimes(1);
    expect(onInvoke.mock.calls[0]?.[0]).toBe("delete");
  });

  it("Escape key fires onClose", () => {
    const onClose = vi.fn();
    render(<ContextMenu actions={ACTIONS} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uses the ariaLabel prop when supplied", () => {
    render(<ContextMenu actions={ACTIONS} ariaLabel="Item actions" />);
    expect(screen.getByRole("menu").getAttribute("aria-label")).toBe(
      "Item actions",
    );
  });

  it("defaults aria-label to the catalogued Context menu label when not supplied (#8900)", () => {
    render(<ContextMenu actions={ACTIONS} />);
    expect(screen.getByRole("menu").getAttribute("aria-label")).toBe(
      "Context menu",
    );
    expect(EXPLORER_MSG.CONTEXT_MENU_ARIA).toBe(
      "perc.ui.explorer@Context menu",
    );
  });

  it("routes the default menu aria-label through the TMX catalog (#8900)", () => {
    window.I18N = {
      message: (key: string) =>
        key === EXPLORER_MSG.CONTEXT_MENU_ARIA
          ? "CATALOG_CONTEXT_MENU"
          : key.slice(key.lastIndexOf("@") + 1),
    };
    render(<ContextMenu actions={ACTIONS} />);
    const label = screen.getByRole("menu").getAttribute("aria-label");
    delete window.I18N;
    expect(label).toBe("CATALOG_CONTEXT_MENU");
  });

  it("renders the menu in the document (vanilla DOM check)", () => {
    render(<ContextMenu actions={ACTIONS} />);
    expect(isInDocument(screen.getByRole("menu"))).toBe(true);
  });

  it("Enter key activates a leaf menu item via onInvoke", () => {
    const onInvoke = vi.fn();
    render(<ContextMenu actions={ACTIONS} onInvoke={onInvoke} />);
    const item = screen.getByTestId("context-menu-item-delete");
    fireEvent.keyDown(item, { key: "Enter" });
    expect(onInvoke).toHaveBeenCalledTimes(1);
    expect(onInvoke.mock.calls[0]?.[0]).toBe("delete");
  });

  it("Space key activates a leaf menu item via onInvoke", () => {
    const onInvoke = vi.fn();
    render(<ContextMenu actions={ACTIONS} onInvoke={onInvoke} />);
    const item = screen.getByTestId("context-menu-item-delete");
    fireEvent.keyDown(item, { key: " " });
    expect(onInvoke).toHaveBeenCalledTimes(1);
    expect(onInvoke.mock.calls[0]?.[0]).toBe("delete");
  });

  it("Enter on a cascade pivot toggles aria-expanded rather than invoking", () => {
    const onInvoke = vi.fn();
    const pivots: MenuAction[] = [
      {
        name: "file",
        label: "File",
        sortRank: 0,
        menuType: "MENU",
        children: [
          { name: "save", label: "Save", sortRank: 0, menuType: "MENUITEM" },
        ],
      },
    ];
    render(<ContextMenu actions={pivots} onInvoke={onInvoke} />);
    const pivot = screen.getByTestId("context-menu-item-file");
    fireEvent.keyDown(pivot, { key: "Enter" });
    expect(onInvoke).not.toHaveBeenCalled();
    expect(pivot.getAttribute("aria-expanded")).toBe("true");
    expect(pivot.getAttribute("aria-controls")).toMatch(/-submenu$/);
  });

  it("cascading submenu ul has an id that matches the pivot's aria-controls", () => {
    const pivots: MenuAction[] = [
      {
        name: "file",
        label: "File",
        sortRank: 0,
        menuType: "MENU",
        children: [
          { name: "save", label: "Save", sortRank: 0, menuType: "MENUITEM" },
        ],
      },
    ];
    render(<ContextMenu actions={pivots} />);
    // First click the pivot to open the submenu.
    fireEvent.click(screen.getByTestId("context-menu-item-file"));
    const sub = document.querySelector("ul[aria-label='File submenu']");
    expect(sub).toBeTruthy();
    const pivot = screen.getByTestId("context-menu-item-file");
    expect(sub?.id).toBe(pivot.getAttribute("aria-controls"));
  });

  it("javascript: URL is rejected; onInvoke fires as the fallback (no window assignment)", () => {
    const onInvoke = vi.fn();
    const malicious: MenuAction[] = [
      {
        name: "open",
        label: "Open",
        url: "javascript:alert(1)",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ];
    render(<ContextMenu actions={malicious} onInvoke={onInvoke} />);
    fireEvent.click(screen.getByTestId("context-menu-item-open"));
    expect(onInvoke).toHaveBeenCalledTimes(1);
    expect(onInvoke.mock.calls[0]?.[0]).toBe("open");
  });

  it("javascript: URL with mixed case is rejected the same way", () => {
    const onInvoke = vi.fn();
    const mixed: MenuAction[] = [
      {
        name: "open",
        label: "Open",
        url: "JaVaScRiPt:alert(1)",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ];
    render(<ContextMenu actions={mixed} onInvoke={onInvoke} />);
    fireEvent.click(screen.getByTestId("context-menu-item-open"));
    expect(onInvoke).toHaveBeenCalledTimes(1);
  });

  it("data: URL is rejected; fallback fires", () => {
    const onInvoke = vi.fn();
    const data: MenuAction[] = [
      {
        name: "open",
        label: "Open",
        url: "data:text/html,<script>alert(1)</script>",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ];
    render(<ContextMenu actions={data} onInvoke={onInvoke} />);
    fireEvent.click(screen.getByTestId("context-menu-item-open"));
    expect(onInvoke).toHaveBeenCalledTimes(1);
  });

  it("same-origin http URL still invokes the host dispatcher (no auto-navigate)", () => {
    const onInvoke = vi.fn();
    const ok: MenuAction[] = [
      {
        name: "open",
        label: "Open",
        url: "/Rhythmyx/cm/app/foo.jsp",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ];
    render(<ContextMenu actions={ok} onInvoke={onInvoke} />);
    fireEvent.click(screen.getByTestId("context-menu-item-open"));
    expect(onInvoke).toHaveBeenCalledTimes(1);
    expect(onInvoke.mock.calls[0]?.[0]).toBe("open");
  });

  it("passes the zero serious/critical axe-core gate (default-rendered with menuitems)", { timeout: CONTEXT_MENU_TEST_TIMEOUT }, async () => {
    const { baseElement } = render(<ContextMenu actions={ACTIONS} />);
    await renderA11yGate(baseElement);
  });

  it("unwraps envelope children so MENU parents stay nested (#3629)", () => {
    const envelope = {
      name: "View",
      label: "View",
      sortRank: 0,
      menuType: "MENU",
      children: {
        ActionMenuList: [
          {
            name: "View_Properties",
            label: "View Properties",
            sortRank: 0,
            menuType: "MENUITEM",
          },
        ],
      },
    } as unknown as MenuAction;
    render(
      <ContextMenu
        actions={[
          envelope,
          {
            name: "View_Properties",
            label: "View Properties",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
      />,
    );
    const pivot = screen.getByTestId("context-menu-item-View");
    expect(pivot.getAttribute("aria-haspopup")).toBe("menu");
    expect(screen.queryByTestId("context-menu-item-View_Properties")).toBeNull();
    fireEvent.click(pivot);
    expect(screen.getByTestId("context-menu-submenu-View")).toBeTruthy();
    expect(screen.getByTestId("context-menu-item-View_Properties")).toBeTruthy();
  });

  it("renders icon+label for mapped actions and label-only for unmapped (#6603)", () => {
    render(
      <ContextMenu
        actions={[
          ...ACTIONS,
          {
            name: "lifecycle_analysis",
            label: "Lifecycle analysis",
            sortRank: 30,
            menuType: "MENUITEM",
          },
        ]}
      />,
    );
    // Mapped actions render exactly one decorative, aria-hidden icon and
    // keep their visible label.
    for (const action of ACTIONS) {
      const item = screen.getByTestId(`context-menu-item-${action.name}`);
      expect(item.textContent).toContain(action.label);
      const icons = item.querySelectorAll(
        '[data-testid="context-menu-icon"]',
      );
      expect(icons.length, `${action.name} renders one icon`).toBe(1);
      const svg = icons[0]?.querySelector("svg");
      expect(svg).toBeTruthy();
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
    }
    // Unmapped actions stay label-only (text-first clarity).
    const unmapped = screen.getByTestId(
      "context-menu-item-lifecycle_analysis",
    );
    expect(unmapped.textContent).toContain("Lifecycle analysis");
    expect(
      unmapped.querySelector('[data-testid="context-menu-icon"]'),
    ).toBeNull();
  });

  it("renders icons on cascade pivots and submenu children (#6603)", () => {
    const nested: MenuAction[] = [
      {
        name: "Paste",
        label: "Paste",
        sortRank: 0,
        menuType: "MENU",
        children: [
          {
            name: "Paste_As_Link",
            label: "Paste as Link",
            sortRank: 0,
            menuType: "MENUITEM",
          },
        ],
      },
    ];
    render(<ContextMenu actions={nested} />);
    const pivot = screen.getByTestId("context-menu-item-Paste");
    expect(
      pivot.querySelector('[data-testid="context-menu-icon"]'),
    ).toBeTruthy();
    fireEvent.click(pivot);
    const child = screen.getByTestId("context-menu-item-Paste_As_Link");
    expect(
      child.querySelector('[data-testid="context-menu-icon"]'),
    ).toBeTruthy();
    expect(child.textContent).toContain("Paste as Link");
  });

  it("empty state stays text-only with no icons (#6603)", () => {
    render(<ContextMenu actions={[]} />);
    const empty = screen.getByTestId("context-menu-empty");
    // Same i18n key as the toolbar empty text (locale-resolved, not
    // hardcoded English) — and still text-first with no icon.
    expect(empty.textContent).toMatch(/no actions/i);
    expect(
      empty.querySelector('[data-testid="context-menu-icon"]'),
    ).toBeNull();
  });

  it("passes the axe-core gate with icons and an open submenu (#6603)", { timeout: CONTEXT_MENU_TEST_TIMEOUT }, async () => {
    const { baseElement } = render(
      <ContextMenu
        actions={[
          ...ACTIONS,
          {
            name: "Paste",
            label: "Paste",
            sortRank: 40,
            menuType: "MENU",
            children: [
              {
                name: "Paste_As_Link",
                label: "Paste as Link",
                sortRank: 0,
                menuType: "MENUITEM",
              },
            ],
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByTestId("context-menu-item-Paste"));
    await renderA11yGate(baseElement);
  });

  it("failed catalog load shows the error with Retry, not the empty text (#6874)", () => {
    render(
      <ContextMenu
        actions={[]}
        loadError="Could not load the available actions."
        onRetry={() => undefined}
      />,
    );
    const error = screen.getByTestId("context-menu-error");
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.textContent).toMatch(/could not load/i);
    expect(screen.getByTestId("context-menu-retry").textContent).toMatch(
      /retry/i,
    );
    // A failure is not an empty catalog.
    expect(screen.queryByTestId("context-menu-empty")).toBeNull();
    expect(screen.queryByTestId("context-menu-loading")).toBeNull();
  });

  it("loading still wins while a retry is in flight (#6874)", () => {
    render(
      <ContextMenu
        actions={[]}
        pending
        loadError="Could not load the available actions."
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByTestId("context-menu-loading")).toBeTruthy();
    expect(screen.queryByTestId("context-menu-error")).toBeNull();
  });

  it("Retry click calls onRetry; native button so keyboard activates it (#6874)", () => {
    const onRetry = vi.fn();
    render(
      <ContextMenu
        actions={[]}
        loadError="Could not load the available actions."
        onRetry={onRetry}
      />,
    );
    const retry = screen.getByTestId("context-menu-retry");
    expect(retry.tagName).toBe("BUTTON");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("error without onRetry shows text-only with no Retry button (#6874)", () => {
    render(
      <ContextMenu actions={[]} loadError="Could not load the available actions." />,
    );
    expect(screen.getByTestId("context-menu-error")).toBeTruthy();
    expect(screen.queryByTestId("context-menu-retry")).toBeNull();
    expect(screen.queryByTestId("context-menu-empty")).toBeNull();
  });

  it("passes the axe-core gate on the error state with Retry (#6874)", { timeout: CONTEXT_MENU_TEST_TIMEOUT }, async () => {
    const { baseElement } = render(
      <ContextMenu
        actions={[]}
        loadError="Could not load the available actions."
        onRetry={() => undefined}
      />,
    );
    await renderA11yGate(baseElement);
  });

  it("keeps the error and returns focus to Retry when the retry fails (#6874)", { timeout: CONTEXT_MENU_TEST_TIMEOUT }, async () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <ContextMenu
        actions={[]}
        loadError="Could not load the available actions."
        onRetry={onRetry}
      />,
    );
    const retry = screen.getByTestId("context-menu-retry");
    retry.focus();
    expect(retry).toHaveFocus();
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    // The retried load is pending: Retry unmounts for the loading text.
    rerender(
      <ContextMenu
        actions={[]}
        pending
        loadError="Could not load the available actions."
        onRetry={onRetry}
      />,
    );
    expect(screen.queryByTestId("context-menu-retry")).toBeNull();
    // The retry failed again: the error re-renders and focus returns.
    rerender(
      <ContextMenu
        actions={[]}
        loadError="Could not load the available actions."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByTestId("context-menu-error")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("context-menu-retry")).toHaveFocus();
    },
      { timeout: CONTEXT_MENU_ROUND_TRIP_TIMEOUT },
    );
  });

  describe("slot-less Arrange disabled parity (#6950)", () => {
    const ARRANGE_MENU: MenuAction[] = [
      {
        name: "Arrange",
        label: "Arrange",
        sortRank: 0,
        menuType: "MENU",
        children: [
          {
            name: "Arrange_MoveUpLeft",
            label: "Move Up",
            sortRank: 0,
            menuType: "MENUITEM",
          },
          {
            name: "Arrange_MoveDownRight",
            label: "Move Down",
            sortRank: 1,
            menuType: "MENUITEM",
          },
          {
            name: "Arrange_ChangeTemplateSlot",
            label: "Change Template",
            sortRank: 2,
            menuType: "MENUITEM",
          },
          {
            name: "Arrange_Remove",
            label: "Remove from Slot",
            sortRank: 3,
            menuType: "MENUITEM",
          },
        ],
      },
      { name: "Slot_Add", label: "Slot Add", sortRank: 1, menuType: "MENUITEM" },
      { name: "open", label: "Open", sortRank: 2, menuType: "MENUITEM" },
    ];

    const ARRANGE_CHILDREN = [
      "Arrange_MoveUpLeft",
      "Arrange_MoveDownRight",
      "Arrange_ChangeTemplateSlot",
      "Arrange_Remove",
    ];

    function openArrangePivot(): void {
      fireEvent.click(screen.getByTestId("context-menu-item-Arrange"));
      expect(screen.getByTestId("context-menu-submenu-Arrange")).toBeTruthy();
    }

    it("renders Arrange children aria-disabled with a slot tooltip when no slot is selected", () => {
      render(<ContextMenu actions={ARRANGE_MENU} slot={null} />);
      openArrangePivot();
      for (const child of ARRANGE_CHILDREN) {
        const el = screen.getByTestId(`context-menu-item-${child}`);
        expect(el.getAttribute("aria-disabled")).toBe("true");
        expect(el.getAttribute("title")).toMatch(/slot/i);
        expect(el.getAttribute("aria-label")).toMatch(/slot/i);
        // Disabled children stay focusable so keyboard/SR discovery is
        // unchanged (same contract as the toolbar #6915 state).
        expect(el.getAttribute("tabindex")).toBe("0");
      }
      // The Arrange pivot stays enabled so the submenu stays discoverable.
      expect(
        screen.getByTestId("context-menu-item-Arrange").getAttribute(
          "aria-disabled",
        ),
      ).toBeNull();
      // Flat slot actions answer the same contract.
      expect(
        screen.getByTestId("context-menu-item-Slot_Add").getAttribute(
          "aria-disabled",
        ),
      ).toBe("true");
      // Non-slot leaves are unaffected.
      expect(
        screen.getByTestId("context-menu-item-open").getAttribute(
          "aria-disabled",
        ),
      ).toBeNull();
    });

    it("disabled activation is a no-op for click and keyboard", () => {
      const onInvoke = vi.fn();
      render(
        <ContextMenu actions={ARRANGE_MENU} slot={null} onInvoke={onInvoke} />,
      );
      openArrangePivot();
      const move = screen.getByTestId("context-menu-item-Arrange_MoveUpLeft");
      fireEvent.click(move);
      fireEvent.keyDown(move, { key: "Enter" });
      fireEvent.keyDown(move, { key: " " });
      expect(onInvoke).not.toHaveBeenCalled();
      // The submenu stays open after the no-op activation.
      expect(screen.getByTestId("context-menu-submenu-Arrange")).toBeTruthy();
      // Flat disabled leaves are a no-op too.
      fireEvent.click(screen.getByTestId("context-menu-item-Slot_Add"));
      expect(onInvoke).not.toHaveBeenCalled();
    });

    it("slot without a snippet names the missing item but enables Slot_Add", () => {
      render(
        <ContextMenu
          actions={ARRANGE_MENU}
          slot={{ ownerId: 42, slotId: 3 }}
        />,
      );
      openArrangePivot();
      const remove = screen.getByTestId("context-menu-item-Arrange_Remove");
      expect(remove.getAttribute("aria-disabled")).toBe("true");
      expect(remove.getAttribute("title")).toMatch(/item in the slot/i);
      expect(
        screen.getByTestId("context-menu-item-Slot_Add").getAttribute(
          "aria-disabled",
        ),
      ).toBeNull();
    });

    it("snippet selection enables every Arrange child and invokes", () => {
      const onInvoke = vi.fn();
      render(
        <ContextMenu
          actions={ARRANGE_MENU}
          slot={{ ownerId: 42, slotId: 3, relationshipId: 88 }}
          onInvoke={onInvoke}
        />,
      );
      openArrangePivot();
      for (const child of ARRANGE_CHILDREN) {
        expect(
          screen.getByTestId(`context-menu-item-${child}`).getAttribute(
            "aria-disabled",
          ),
        ).toBeNull();
      }
      fireEvent.click(screen.getByTestId("context-menu-item-Arrange_Remove"));
      expect(onInvoke).toHaveBeenCalledWith(
        "Arrange_Remove",
        expect.objectContaining({
          name: "Arrange_Remove",
          parentName: "Arrange",
        }),
      );
    });

    it("passes the zero serious/critical axe-core gate with slot-less disabled children", { timeout: CONTEXT_MENU_TEST_TIMEOUT }, async () => {
      const { baseElement } = render(
        <ContextMenu actions={ARRANGE_MENU} slot={null} />,
      );
      openArrangePivot();
      await renderA11yGate(baseElement);
    });
  });
});
