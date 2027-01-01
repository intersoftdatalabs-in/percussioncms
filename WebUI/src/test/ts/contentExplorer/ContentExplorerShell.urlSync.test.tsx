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

/**
 * Content Explorer URL deep-linking & browser history sync (#9849, parent #4530).
 *
 * <p>Drives the shell through a router-like harness (entries + index) that
 * mirrors {@code ExplorerRoute}: the shell seeds from the location, writes
 * navigation changes with push/replace, and restores Back/Forward state.</p>
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import type { SpaBootstrap } from "../../../main/ts/app/bootstrap/types";
import { ContentExplorerShell } from "../../../main/ts/contentExplorer/ContentExplorerShell";
import {
  parseExplorerUrlState,
  serializeExplorerUrlState,
  type ExplorerUrlState,
  type ExplorerUrlSync,
  type ExplorerUrlSyncMode,
} from "../../../main/ts/contentExplorer/explorerUrlState";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

const adminBootstrap: SpaBootstrap = {
  userName: "Admin",
  locale: "en-us",
  entry: "explorer",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

interface HarnessApi {
  pushExternal: (search: string) => void;
}

/** Router-like location harness: entries + index with push/replace/back/forward. */
function UrlSyncHarness({
  entries: initialEntries,
  children,
}: {
  entries: string[];
  children: (sync: ExplorerUrlSync, api: HarnessApi) => ReactElement;
}): ReactElement {
  const [entries, setEntries] = useState<string[]>(initialEntries);
  const [index, setIndex] = useState(0);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const indexRef = useRef(index);
  indexRef.current = index;
  const state = useMemo<ExplorerUrlState>(
    () => parseExplorerUrlState(entries[index] ?? ""),
    [entries, index],
  );
  const onChange = useCallback(
    (next: ExplorerUrlState, mode: ExplorerUrlSyncMode) => {
      const query = serializeExplorerUrlState(next);
      const search = query ? `?${query}` : "";
      const current = entriesRef.current;
      const i = indexRef.current;
      if (mode === "replace") {
        const copied = [...current];
        copied[i] = search;
        setEntries(copied);
      } else {
        const nextEntries = [...current.slice(0, i + 1), search];
        setEntries(nextEntries);
        setIndex(nextEntries.length - 1);
      }
    },
    [],
  );
  const api = useMemo<HarnessApi>(
    () => ({
      pushExternal: (search: string) => {
        const current = entriesRef.current;
        const i = indexRef.current;
        const nextEntries = [...current.slice(0, i + 1), search];
        setEntries(nextEntries);
        setIndex(nextEntries.length - 1);
      },
    }),
    [],
  );
  const sync = useMemo<ExplorerUrlSync>(
    () => ({ state, onChange }),
    [state, onChange],
  );
  return (
    <>
      <div data-testid="harness-search">{entries[index] ?? ""}</div>
      <div data-testid="harness-history">{entries.join("|")}</div>
      <div data-testid="harness-index">{String(index)}</div>
      <button
        data-testid="harness-back"
        aria-label="Harness back"
        onClick={() =>
          setIndex((i) => Math.max(0, i - 1))
        }
      />
      <button
        data-testid="harness-forward"
        aria-label="Harness forward"
        onClick={() =>
          setIndex((i) => Math.min(entriesRef.current.length - 1, i + 1))
        }
      />
      {children(sync, api)}
    </>
  );
}

function currentUrlSearch(): string {
  return screen.getByTestId("harness-search").textContent ?? "";
}

function urlParam(name: string): string | null {
  return new URLSearchParams(
    currentUrlSearch().replace(/^\?/, ""),
  ).get(name);
}

function historyEntries(): string[] {
  const raw = screen.getByTestId("harness-history").textContent ?? "";
  return raw === "" ? [] : raw.split("|");
}

const EMPTY_LIST = {
  PagedItemList: { childrenInPage: [], childrenCount: 0, startIndex: 0 },
  PathItem: [],
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** Stub the explorer tree/list REST; optionally expose Sites child sites. */
function stubExplorerFetch(withSitesChild = false) {
  const site = {
    id: "site-ci",
    name: "Corporate_Investments",
    path: "/Sites/Corporate_Investments/",
    folderPath: "//Sites/CorporateInvestments",
    type: "site",
    leaf: false,
    hasFolderChildren: true,
    accessLevel: "READ" as const,
  };
  // Sibling of the navigated-into site (#9849 erlang-fix P1): re-rooting
  // the tree at the selected folder would drop this row (and the selected
  // node itself) from the rendered tree.
  const siblingSite = {
    id: "site-demo",
    name: "Demo_Site",
    path: "/Sites/Demo_Site/",
    folderPath: "//Sites/DemoSite",
    type: "site",
    leaf: false,
    hasFolderChildren: true,
    accessLevel: "READ" as const,
  };
  mockFetch(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    const pathPart = url.split("?")[0] ?? url;
    if (withSitesChild) {
      if (pathPart.endsWith("/pathmanagement/path/folder/Sites")) {
        return jsonResponse({ PathItem: [site, siblingSite] });
      }
      if (pathPart.includes("/paginatedFolder/Sites/Corporate_Investments")) {
        return jsonResponse({
          PagedItemList: {
            childrenInPage: [],
            childrenCount: 0,
            startIndex: 0,
          },
          PathItem: [site],
        });
      }
      if (pathPart.endsWith("/paginatedFolder/Sites") || pathPart.endsWith("/paginatedFolder/Sites/")) {
        return jsonResponse({
          PagedItemList: {
            childrenInPage: [site, siblingSite],
            childrenCount: 2,
            startIndex: 0,
          },
          PathItem: [],
        });
      }
      if (pathPart.includes("/folder/Sites/CorporateInvestments")) {
        return jsonResponse({ PathItem: [] });
      }
    }
    return jsonResponse(EMPTY_LIST);
  });
}

function renderShell(
  entries: string[],
  options?: {
    listViews?: () => Promise<unknown[]>;
    executeView?: (idOrName: string, request?: unknown) => Promise<unknown>;
    search?: (criteria: unknown) => Promise<unknown>;
    withSitesChild?: boolean;
  },
) {
  stubExplorerFetch(options?.withSitesChild === true);
  let capturedApi: HarnessApi | null = null;
  const utils = render(
    <BootstrapProvider value={adminBootstrap}>
      <UrlSyncHarness entries={entries}>
        {(sync, api) => {
          capturedApi = api;
          return (
            <ContentExplorerShell
              // Mirror ExplorerRoute: initialPath follows the CURRENT
              // location. A shell that feeds this straight back into the
              // tree root re-roots on every folder click (#9849 P1).
              initialPath={sync.state.path ?? "/"}
              urlSync={sync}
              loadDisplayFormats={async () => []}
              loadMenuActions={async () => []}
              listViews={
                (options?.listViews as (() => Promise<never[]>) | undefined) ??
                (async () => [])
              }
              executeView={
                (options?.executeView as never) ??
                (async () => ({
                  children: [],
                  totalCount: 0,
                  startIndex: 1,
                }))
              }
              search={
                (options?.search as never) ??
                (async () => ({ children: [], totalCount: 0, startIndex: 0 }))
              }
              listSavedSearches={async () => []}
            />
          );
        }}
      </UrlSyncHarness>
    </BootstrapProvider>,
  );
  return { ...utils, api: capturedApi as HarnessApi | null };
}

describe("Explorer URL deep-linking & history sync (#9849)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("seeds folder, view, and panels from the deep link and runs the view", async () => {
    const executeView = vi.fn(async () => ({
      children: [
        { id: "77", title: "Hit", folderPath: "/Sites", type: "page" },
      ],
      totalCount: 1,
      startIndex: 1,
      viewName: "View_All",
    }));
    const listViews = vi.fn(async () => [
      { name: "View_All", label: "All Content", parentCategory: 1, standardView: true },
    ]);
    const { container } = renderShell(
      ["?path=%2FSites&view=View_All&panel=recent"],
      { listViews, executeView },
    );
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
        "data-selected-folder-path",
        "/Sites",
      );
      expect(screen.getByTestId("explorer-recent-panel")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("View_All", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-results")).toBeInTheDocument();
    });
    // Canonical URL already matches the seeded state — no normalization write.
    expect(currentUrlSearch()).toBe(
      "?path=%2FSites&view=View_All&panel=recent",
    );
    expect(historyEntries()).toHaveLength(1);
    await renderA11yGate(container);
  });

  it("pushes folder navigation and Back/Forward restores explorer states", async () => {
    renderShell(["?path=%2FSites"], { withSitesChild: true });
    const node = await screen.findByTestId(
      "tree-node-/Sites/Corporate_Investments/",
    );
    fireEvent.click(node.querySelector('[role="treeitem"]') ?? node);
    await waitFor(() => {
      expect(urlParam("path")).toMatch(/Corporate/);
    });
    expect(historyEntries()).toHaveLength(2);
    const navigatedPath = urlParam("path");
    expect(navigatedPath).not.toBeNull();

    // #9849 erlang-fix P1: folder navigation updates ?path= and the
    // selection, but must NOT re-root the tree — the selected node (an
    // empty folder here) and its sibling stay rendered under /Sites.
    await waitFor(() => {
      expect(
        screen.getByTestId("tree-node-/Sites/Corporate_Investments/"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("tree-node-/Sites/Demo_Site/"),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("harness-back"));
    await waitFor(() => {
      expect(urlParam("path")).toBe("/Sites");
      expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
        "data-selected-folder-path",
        "/Sites",
      );
    });
    expect(
      screen.getByTestId("tree-node-/Sites/Corporate_Investments/"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("tree-node-/Sites/Demo_Site/"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("harness-forward"));
    await waitFor(() => {
      expect(urlParam("path")).toBe(navigatedPath);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("tree-node-/Sites/Corporate_Investments/"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("tree-node-/Sites/Demo_Site/"),
      ).toBeInTheDocument();
    });
  });

  it("writes panel toggles to ?panel= and Back closes the panel", async () => {
    renderShell(["?path=%2FSites"]);
    await waitFor(() =>
      expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument(),
    );
    expect(urlParam("panel")).toBeNull();

    fireEvent.click(screen.getByTestId("explorer-view-tool-recent"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-recent-panel")).toBeInTheDocument();
      expect(urlParam("panel")).toBe("recent");
    });
    expect(historyEntries()).toHaveLength(2);

    fireEvent.click(screen.getByTestId("harness-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-recent-panel")).toBeNull();
      expect(urlParam("panel")).toBeNull();
    });

    fireEvent.click(screen.getByTestId("harness-forward"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-recent-panel")).toBeInTheDocument();
      expect(urlParam("panel")).toBe("recent");
    });
  });

  it("types ?search= with replace (no history spam) and back restores the query", async () => {
    const search = vi.fn(async () => ({
      children: [],
      totalCount: 0,
      startIndex: 0,
    }));
    const { api } = renderShell(["?path=%2FSites&panel=search"], { search });
    const input = await screen.findByTestId("search-panel-input");
    expect(input).toHaveValue("");
    expect(historyEntries()).toHaveLength(1);

    fireEvent.change(input, { target: { value: "home" } });
    await waitFor(
      () => {
        expect(urlParam("search")).toBe("home");
        expect(urlParam("panel")).toBe("search");
      },
      { timeout: 5000 },
    );
    // Replace: one history entry only, and typing never executes a search.
    expect(historyEntries()).toHaveLength(1);
    expect(search).not.toHaveBeenCalled();

    // External location change (a shared link) seeds the query and re-runs it.
    api?.pushExternal("?path=%2FSites&panel=search&search=other");
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-input")).toHaveValue("other");
      expect(search).toHaveBeenCalledWith(
        expect.objectContaining({ query: "other" }),
      );
    });

    // Back restores the previous query state and re-seeds the panel.
    fireEvent.click(screen.getByTestId("harness-back"));
    await waitFor(() => {
      expect(urlParam("search")).toBe("home");
      expect(screen.getByTestId("search-panel-input")).toHaveValue("home");
    });
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ query: "home" }),
    );
  });

  it("typing a space within the debounce window still debounced-replaces (#9849 erlang-fix round 2)", async () => {
    const search = vi.fn(async () => ({
      children: [],
      totalCount: 0,
      startIndex: 0,
    }));
    renderShell(["?path=%2FSites&panel=search"], { search });
    const input = await screen.findByTestId("search-panel-input");
    expect(historyEntries()).toHaveLength(1);

    // Synchronous back-to-back edits: the trailing-space draft serializes
    // (trimmed) to the same key as "home", and no timer can fire between
    // the two fireEvents. Pre-fix this compared the already-updated
    // previous derived key, classified as not-search-only, and pushed a
    // history entry; classifying against the last synchronized URL keeps
    // the whole typing burst a debounced replace.
    fireEvent.change(input, { target: { value: "home" } });
    fireEvent.change(input, { target: { value: "home " } });
    await waitFor(
      () => {
        expect(urlParam("search")).toBe("home");
        expect(urlParam("panel")).toBe("search");
      },
      { timeout: 5000 },
    );
    expect(historyEntries()).toHaveLength(1);
    expect(search).not.toHaveBeenCalled();

    // Completing the second word in the same burst also replaces only.
    fireEvent.change(input, { target: { value: "home page" } });
    await waitFor(
      () => {
        expect(urlParam("search")).toBe("home page");
      },
      { timeout: 5000 },
    );
    expect(historyEntries()).toHaveLength(1);
  });

  it("Reveal in folder writes only the final entry and Back does not resurrect Search in the destination (#9849 erlang-fix round 2)", async () => {
    const search = vi.fn(async () => ({
      children: [
        { id: "91", title: "Hit", folderPath: "/Sites/Demo", type: "page" },
      ],
      totalCount: 1,
      startIndex: 0,
    }));
    renderShell(["?path=%2FSites&panel=search"], { search });
    const input = await screen.findByTestId("search-panel-input");

    fireEvent.change(input, { target: { value: "home" } });
    await waitFor(
      () => {
        expect(urlParam("search")).toBe("home");
      },
      { timeout: 5000 },
    );
    expect(historyEntries()).toHaveLength(1);

    fireEvent.click(screen.getByTestId("search-panel-submit"));
    const reveal = await screen.findByTestId("search-panel-reveal-91");
    fireEvent.click(reveal);

    await waitFor(
      () => {
        expect(urlParam("path")).toBe("/Sites/Demo");
        expect(urlParam("search")).toBeNull();
        expect(urlParam("panel")).toBeNull();
        expect(screen.queryByTestId("explorer-search-panel")).toBeNull();
      },
      { timeout: 5000 },
    );
    // Exactly one push for the reveal: pre-fix the stale query produced an
    // intermediate destination+?search= entry and a second push (3 total).
    await waitFor(
      () => {
        expect(historyEntries()).toHaveLength(2);
      },
      { timeout: 5000 },
    );
    expect(historyEntries()[1]).not.toContain("search=");
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Sites/Demo",
    );

    // Back returns to the pre-reveal search state in the ORIGINAL folder —
    // not Search reopened in the destination folder (the intermediate
    // entry pre-fix).
    fireEvent.click(screen.getByTestId("harness-back"));
    await waitFor(
      () => {
        expect(urlParam("path")).toBe("/Sites");
        expect(urlParam("search")).toBe("home");
        expect(screen.getByTestId("search-panel-input")).toHaveValue("home");
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Sites",
    );
  });

  it("restores a search-only deep link by opening the search panel and running it", async () => {
    const search = vi.fn(async () => ({
      children: [],
      totalCount: 0,
      startIndex: 0,
    }));
    renderShell(["?path=%2FSites&search=welcome"], { search });
    await waitFor(() => {
      expect(screen.getByTestId("explorer-search-panel")).toBeInTheDocument();
      expect(screen.getByTestId("search-panel-input")).toHaveValue("welcome");
      expect(search).toHaveBeenCalledWith(
        expect.objectContaining({ query: "welcome" }),
      );
    });
  });

  it("restores the synthesized Inbox ?view= when the REST catalog omits Inbox (#9849 erlang-fix P2)", async () => {
    const executeView = vi.fn(async () => ({
      children: [
        { id: "88", title: "Inbox hit", folderPath: "/Sites", type: "page" },
      ],
      totalCount: 1,
      startIndex: 1,
      viewName: "Inbox",
    }));
    // Catalog without Inbox: the Views tree synthesizes the Inbox leaf, so
    // selecting it writes ?view=Inbox — reload/Back must resolve that key
    // against the same normalized catalog, not the raw REST rows.
    const listViews = vi.fn(async () => [
      { name: "View_All", label: "All Content", parentCategory: 1, standardView: true },
    ]);
    const { api } = renderShell(["?path=%2FSites&view=Inbox"], {
      listViews,
      executeView,
    });
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("Inbox", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-results")).toBeInTheDocument();
    });
    // The synthesized Inbox key survives restore: no force-replace drops it.
    expect(urlParam("view")).toBe("Inbox");
    expect(historyEntries()).toHaveLength(1);
    expect(
      screen.getByTestId("explorer-views-leaf-Inbox"),
    ).toBeInTheDocument();

    // Navigating away (external entry without ?view=) clears the run, and
    // Back restores ?view=Inbox and re-runs the synthesized view.
    api?.pushExternal("?path=%2FSites");
    await waitFor(() => {
      expect(urlParam("view")).toBeNull();
      expect(screen.queryByTestId("explorer-view-results")).toBeNull();
    });
    const callsBeforeBack = executeView.mock.calls.length;
    fireEvent.click(screen.getByTestId("harness-back"));
    await waitFor(() => {
      expect(urlParam("view")).toBe("Inbox");
      expect(screen.getByTestId("explorer-view-results")).toBeInTheDocument();
    });
    expect(executeView.mock.calls.length).toBeGreaterThan(callsBeforeBack);
    expect(executeView).toHaveBeenLastCalledWith("Inbox", {
      startIndex: 1,
      maxResults: 50,
    });
  });

  it("falls back to folder browse for an unknown view key without failing", async () => {
    const executeView = vi.fn();
    const listViews = vi.fn(async () => [
      { name: "View_All", label: "All Content", parentCategory: 1, standardView: true },
    ]);
    renderShell(["?path=%2FSites&view=GhostView"], {
      listViews,
      executeView,
    });
    await waitFor(() => {
      expect(listViews).toHaveBeenCalled();
      expect(urlParam("view")).toBeNull();
    });
    expect(executeView).not.toHaveBeenCalled();
    expect(screen.queryByTestId("explorer-view-results")).toBeNull();
    // URL normalized in place (replace) — still the single history entry.
    expect(historyEntries()).toHaveLength(1);
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Sites",
    );
  });

  it("drops invalid URL parameters and keeps the root browse usable", async () => {
    renderShell(["?path=%2F..%2Fetc&view=bad%2Fview&panel=bogus&search=x%00y"]);
    await waitFor(() =>
      expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/",
    );
    expect(screen.queryByTestId("explorer-search-panel")).toBeNull();
    expect(screen.queryByTestId("explorer-recent-panel")).toBeNull();
    // Hostile values never reach shell state or a normalized write.
    expect(historyEntries()).toHaveLength(1);
  });
});
