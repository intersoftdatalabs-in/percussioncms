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
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import type { SpaBootstrap } from "../../../main/ts/app/bootstrap/types";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { ContentExplorerShell } from "../../../main/ts/contentExplorer/ContentExplorerShell";
import { EXPLORER_SHELL_TEST_TIMEOUT, mockFetch } from "./setup";

const adminBootstrap: SpaBootstrap = {
  userName: "Admin",
  locale: "en-us",
  entry: "explorer",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

function renderShell(ui: ReactElement) {
  return render(
    <BootstrapProvider value={adminBootstrap}>{ui}</BootstrapProvider>,
  );
}

const WRITABLE: PSPathItem = {
  id: "a-9714",
  path: "/Assets/Home",
  name: "Home",
  type: "percSimpleTextAsset",
  category: "ASSET",
  accessLevel: "WRITE",
  leaf: true,
};

const READONLY: PSPathItem = {
  ...WRITABLE,
  id: "a-ro",
  path: "/Assets/Locked",
  name: "Locked",
  accessLevel: "READ",
};

function mockFolderListing(items: PSPathItem[]): void {
  mockFetch(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    if (url.includes("paginatedFolder") || url.includes("/folder/")) {
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: items,
            childrenCount: items.length,
            startIndex: 0,
          },
          PathItem: items,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

async function renderLoadedShell(
  items: PSPathItem[],
  initialPath = "/Assets",
): Promise<{ container: HTMLElement }> {
  mockFolderListing(items);
  const rendered = renderShell(
    <ContentExplorerShell
      initialPath={initialPath}
      loadDisplayFormats={async () => []}
      loadMenuActions={async () => []}
      loadWorkflowMenuActions={async () => null}
      listViews={async () => []}
    />,
  );
  await screen.findByTestId(`detail-row-${items[0].id}`, undefined, {
    timeout: 10_000,
  });
  return rendered;
}

async function selectRow(item: PSPathItem): Promise<void> {
  fireEvent.click(await screen.findByTestId(`detail-row-${item.id}`));
  await waitFor(() => {
    expect(
      screen
        .getByTestId("content-explorer-shell")
        .getAttribute("data-selected-item-id"),
    ).toBe(String(item.id));
  });
}

describe("ContentExplorerShell keyboard shortcuts (#9714)", () => {
  it(
    "F2 opens the rename prompt for the selected writable item",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([WRITABLE]);
      await selectRow(WRITABLE);

      fireEvent.keyDown(document.body, { key: "F2" });

      const prompt = await screen.findByTestId("explorer-rename-item-prompt");
      expect(prompt).toBeTruthy();
      expect(prompt.getAttribute("role")).toBe("dialog");
      fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-cancel"));
      await waitFor(() => {
        expect(
          screen.queryByTestId("explorer-rename-item-prompt"),
        ).not.toBeInTheDocument();
      });
    },
  );

  it(
    "Delete opens the confirm dialog for the selected writable item",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([WRITABLE]);
      await selectRow(WRITABLE);

      fireEvent.keyDown(document.body, { key: "Delete" });

      const confirm = await screen.findByTestId("explorer-delete-confirm");
      expect(confirm).toBeTruthy();
      fireEvent.click(screen.getByTestId("explorer-delete-confirm-cancel"));
      await waitFor(() => {
        expect(
          screen.queryByTestId("explorer-delete-confirm"),
        ).not.toBeInTheDocument();
      });
    },
  );

  it(
    "F5 refreshes the open folder list and tree",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([WRITABLE]);
      const nav = screen.getByTestId("explorer-nav");
      expect(nav.getAttribute("data-list-epoch")).toBe("0");

      fireEvent.keyDown(document.body, { key: "F5" });

      await waitFor(() => {
        expect(
          Number(
            screen.getByTestId("explorer-nav").getAttribute("data-list-epoch"),
          ),
        ).toBeGreaterThan(0);
      });
      expect(
        Number(
          screen.getByTestId("explorer-nav").getAttribute("data-folder-tree-epoch"),
        ),
      ).toBeGreaterThan(0);
    },
  );

  it(
    "Ctrl+F and Cmd+F open search and focus the query input",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([WRITABLE]);

      fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });

      const input = await screen.findByTestId("search-panel-input");
      await waitFor(() => {
        expect(document.activeElement).toBe(input);
      });
      expect(input.getAttribute("aria-keyshortcuts")).toContain("Control+F");
      expect(input.getAttribute("aria-keyshortcuts")).toContain("Meta+F");

      // Blur, then Cmd+F focuses the already-open input again.
      (input as HTMLInputElement).blur();
      fireEvent.keyDown(document.body, { key: "f", metaKey: true });
      await waitFor(() => {
        expect(document.activeElement).toBe(input);
      });
    },
  );

  it(
    "does not hijack typing inside the search input",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([WRITABLE]);
      await selectRow(WRITABLE);
      fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
      const input = await screen.findByTestId("search-panel-input");

      fireEvent.keyDown(input, { key: "Delete" });
      fireEvent.keyDown(input, { key: "F2" });
      fireEvent.keyDown(input, { key: "F5" });
      fireEvent.keyDown(input, { key: "f", ctrlKey: true });

      expect(screen.queryByTestId("explorer-delete-confirm")).toBeNull();
      expect(screen.queryByTestId("explorer-rename-item-prompt")).toBeNull();
      expect(
        Number(
          screen.getByTestId("explorer-nav").getAttribute("data-list-epoch"),
        ),
      ).toBe(0);
    },
  );

  it(
    "suspends shortcuts while a modal dialog is open",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([WRITABLE]);
      await selectRow(WRITABLE);
      fireEvent.keyDown(document.body, { key: "Delete" });
      await screen.findByTestId("explorer-delete-confirm");

      // F2 on the dialog's Cancel button must not open a rename prompt
      // behind the focus-trapped confirm; Ctrl+F must not open search.
      fireEvent.keyDown(screen.getByTestId("explorer-delete-confirm-cancel"), {
        key: "F2",
      });
      fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });

      expect(screen.queryByTestId("explorer-rename-item-prompt")).toBeNull();
      expect(screen.queryByTestId("search-panel-input")).toBeNull();
    },
  );

  it(
    "does nothing for F2/Delete without a writable selection",
    { timeout: EXPLORER_SHELL_TEST_TIMEOUT },
    async () => {
      await renderLoadedShell([READONLY]);
      await selectRow(READONLY);

      fireEvent.keyDown(document.body, { key: "F2" });
      fireEvent.keyDown(document.body, { key: "Delete" });

      expect(screen.queryByTestId("explorer-rename-item-prompt")).toBeNull();
      expect(screen.queryByTestId("explorer-delete-confirm")).toBeNull();
    },
  );
});
