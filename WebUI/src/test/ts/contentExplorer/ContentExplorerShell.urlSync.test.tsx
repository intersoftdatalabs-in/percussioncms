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

/** Stub the explorer tree/list REST; optionally expose a Sites child site. */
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
  mockFetch(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    const pathPart = url.split("?")[0] ?? url;
    if (withSitesChild) {
      if (pathPart.endsWith("/pathmanagement/path/folder/Sites")) {
        return jsonResponse({ PathItem: [site] });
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
            childrenInPage: [site],
            childrenCount: 1,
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
              initialPath={parseExplorerUrlState(entries[0] ?? "").path ?? "/"}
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

    fireEvent.click(screen.getByTestId("harness-back"));
    await waitFor(() => {
      expect(urlParam("path")).toBe("/Sites");
      expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
        "data-selected-folder-path",
        "/Sites",
      );
    });

    fireEvent.click(screen.getByTestId("harness-forward"));
    await waitFor(() => {
      expect(urlParam("path")).toBe(navigatedPath);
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
