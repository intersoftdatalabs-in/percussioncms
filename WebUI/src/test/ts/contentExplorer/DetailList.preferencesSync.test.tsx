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

/**
 * Detail-list server-backed view preferences sync (#9920, parent #4530).
 *
 * <p>Verifies hydration precedence (server over stale localStorage, absent
 * server keeps the local cache), debounced coalesced writes to
 * `/services/preferences`, offline fallback without blocking the grid, and
 * the "Reset to default" action clearing both server and local keys.</p>
 */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import { DEFAULT_SPA_BOOTSTRAP } from "../../../main/ts/app/bootstrap/types";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import {
  DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
  DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
  DETAIL_DENSITY_STORAGE_KEY,
  DETAIL_PREFERENCE_SAVE_DEBOUNCE_MS,
  DetailList,
} from "../../../main/ts/contentExplorer/DetailList";
import {
  EXPLORER_COLUMN_WIDTHS_PREF,
  EXPLORER_DENSITY_PREF,
  EXPLORER_HIDDEN_COLUMNS_PREF,
  EXPLORER_VIEW_PREF_CATEGORY,
  EXPLORER_VIEW_PREF_CONTEXT,
} from "../../../main/ts/api/contentExplorer/preferencesApi";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

const ROUND_TRIP_TIMEOUT = 15_000;
const SYNC_TEST_TIMEOUT = 30_000;

function item(id: string, name: string, type = "percPage"): PSPathItem {
  return {
    id,
    path: `/Sites/Demo/${name}`,
    name,
    type,
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  } as PSPathItem;
}

const ROWS: PSPathItem[] = [
  item("c-3", "Cherry"),
  item("a-1", "apple"),
  item("b-2", "Banana"),
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function listingResponse(): Response {
  return jsonResponse({
    PagedItemList: {
      childrenInPage: ROWS,
      childrenCount: ROWS.length,
      startIndex: 0,
    },
  });
}

type PreferenceWrite = {
  name?: string;
  value?: string;
  category?: string;
  context?: string;
  userName?: string;
};

type ServerOptions = {
  failGet?: boolean;
  failPut?: boolean;
};

function installServer(
  seed: Record<string, string> = {},
  options: ServerOptions = {},
) {
  const stored = new Map<string, string>(Object.entries(seed));
  const puts: PreferenceWrite[] = [];
  const deletes: PreferenceWrite[] = [];
  let prefGets = 0;

  const fetchMock = mockFetch(async (...args: unknown[]) => {
    const input = args[0] as RequestInfo | URL;
    const init = (args[1] ?? {}) as RequestInit;
    const url =
      typeof input === "string"
        ? input
        : input instanceof Request
          ? input.url
          : String(input);
    const method = (init.method ?? "GET").toUpperCase();
    if (url.includes("paginatedFolder")) {
      return listingResponse();
    }
    if (/\/preferences(\?|$)/.test(url)) {
      if (method === "GET") {
        prefGets += 1;
        if (options.failGet) {
          return jsonResponse({ message: "offline" }, 500);
        }
        return jsonResponse({
          UserPreferenceList: {
            UserPreference: [...stored.entries()].map(([name, value]) => ({
              name,
              value,
              category: EXPLORER_VIEW_PREF_CATEGORY,
              context: EXPLORER_VIEW_PREF_CONTEXT,
            })),
          },
        });
      }
      if (method === "PUT") {
        const parsed = JSON.parse(String(init.body ?? "{}")) as {
          UserPreference?: PreferenceWrite;
        };
        const pref = parsed.UserPreference ?? {};
        puts.push(pref);
        if (options.failPut) {
          return jsonResponse({ message: "offline" }, 500);
        }
        if (pref.name) {
          stored.set(pref.name, String(pref.value ?? ""));
        }
        return jsonResponse(parsed);
      }
      if (method === "DELETE") {
        const parsed = JSON.parse(String(init.body ?? "{}")) as {
          UserPreference?: PreferenceWrite;
        };
        const pref = parsed.UserPreference ?? {};
        deletes.push(pref);
        const existed = pref.name ? stored.delete(pref.name) : false;
        return existed
          ? jsonResponse({ status: 200, message: "OK" })
          : jsonResponse({ message: "not found" }, 404);
      }
    }
    return jsonResponse({});
  });

  return {
    fetchMock,
    stored,
    puts,
    deletes,
    prefGets: () => prefGets,
  };
}

function renderList(): { container: HTMLElement } {
  return render(
    <BootstrapProvider
      value={{ ...DEFAULT_SPA_BOOTSTRAP, userName: "Admin" }}
    >
      <DetailList
        folderPath="/Sites/Demo"
        selectedItemId={null}
        onSelectItem={() => undefined}
      />
    </BootstrapProvider>,
  );
}

async function waitForRows(): Promise<void> {
  await waitFor(
    () => expect(screen.getByTestId("detail-row-c-3")).toBeInTheDocument(),
    { timeout: ROUND_TRIP_TIMEOUT },
  );
}

describe("DetailList server-backed view preferences (#9920)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it(
    "hydrates server preferences over a stale localStorage cache",
    { timeout: SYNC_TEST_TIMEOUT },
    async () => {
      localStorage.setItem(
        DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
        JSON.stringify(["path"]),
      );
      localStorage.setItem(DETAIL_DENSITY_STORAGE_KEY, JSON.stringify("comfortable"));
      localStorage.setItem(
        DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
        JSON.stringify({ name: 100 }),
      );
      const server = installServer({
        [EXPLORER_HIDDEN_COLUMNS_PREF]: JSON.stringify(["type"]),
        [EXPLORER_DENSITY_PREF]: JSON.stringify("compact"),
        [EXPLORER_COLUMN_WIDTHS_PREF]: JSON.stringify({ name: 222 }),
      });

      const { container } = renderList();
      await waitForRows();
      await waitFor(
        () =>
          expect(
            screen.queryByTestId("detail-col-header-type"),
          ).not.toBeInTheDocument(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );

      expect(server.prefGets()).toBe(1);
      expect(screen.getByTestId("detail-col-header-path")).toBeInTheDocument();
      expect(screen.getByTestId("detail-col-header-name")).toHaveAttribute(
        "data-column-width",
        "222",
      );
      expect(screen.getByTestId("detail-list")).toHaveAttribute(
        "data-density",
        "compact",
      );
      // Local cache mirrors the hydrated server values.
      expect(
        JSON.parse(
          localStorage.getItem(DETAIL_COLUMN_VISIBILITY_STORAGE_KEY) ?? "null",
        ),
      ).toEqual(["type"]);
      expect(
        JSON.parse(localStorage.getItem(DETAIL_DENSITY_STORAGE_KEY) ?? "null"),
      ).toBe("compact");
      expect(
        JSON.parse(
          localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY) ?? "null",
        ),
      ).toEqual({ name: 222 });
      // Hydration alone must not write the server values back.
      expect(server.puts).toHaveLength(0);
      await renderA11yGate(container);
    },
  );

  it(
    "keeps the localStorage cache when the server has no stored preferences",
    { timeout: SYNC_TEST_TIMEOUT },
    async () => {
      localStorage.setItem(
        DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
        JSON.stringify(["path"]),
      );
      localStorage.setItem(DETAIL_DENSITY_STORAGE_KEY, JSON.stringify("compact"));
      localStorage.setItem(
        DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
        JSON.stringify({ type: 140 }),
      );
      const server = installServer();

      renderList();
      await waitForRows();
      await waitFor(() => expect(server.prefGets()).toBe(1), {
        timeout: ROUND_TRIP_TIMEOUT,
      });
      await waitFor(() =>
        expect(
          screen.queryByTestId("detail-col-header-path"),
        ).not.toBeInTheDocument(),
      );

      expect(screen.getByTestId("detail-col-header-type")).toHaveAttribute(
        "data-column-width",
        "140",
      );
      expect(screen.getByTestId("detail-list")).toHaveAttribute(
        "data-density",
        "compact",
      );
      expect(server.puts).toHaveLength(0);
    },
  );

  it(
    "debounces and coalesces operator changes into server writes",
    { timeout: SYNC_TEST_TIMEOUT },
    async () => {
      const server = installServer();
      renderList();
      await waitForRows();
      await waitFor(() => expect(server.prefGets()).toBe(1), {
        timeout: ROUND_TRIP_TIMEOUT,
      });

      fireEvent.click(screen.getByTestId("detail-density-compact"));
      fireEvent.click(screen.getByTestId("detail-columns-toggle"));
      fireEvent.click(screen.getByTestId("detail-column-toggle-type"));

      // Local storage updates immediately; the server write waits for the debounce.
      expect(
        JSON.parse(localStorage.getItem(DETAIL_DENSITY_STORAGE_KEY) ?? "null"),
      ).toBe("compact");
      expect(server.puts).toHaveLength(0);

      await waitFor(() => expect(server.puts).toHaveLength(3), {
        timeout: 5_000,
      });
      const byName = Object.fromEntries(
        server.puts.map((put) => [String(put.name), String(put.value)]),
      );
      expect(JSON.parse(byName[EXPLORER_HIDDEN_COLUMNS_PREF] ?? "null")).toEqual([
        "type",
      ]);
      expect(JSON.parse(byName[EXPLORER_DENSITY_PREF] ?? "null")).toBe(
        "compact",
      );
      expect(
        JSON.parse(byName[EXPLORER_COLUMN_WIDTHS_PREF] ?? "null"),
      ).toEqual({});
      for (const put of server.puts) {
        expect(put.category).toBe(EXPLORER_VIEW_PREF_CATEGORY);
        expect(put.context).toBe(EXPLORER_VIEW_PREF_CONTEXT);
        expect(put.userName).toBe("Admin");
      }
      // Still exactly one debounced batch (3 keys), not one per click.
      expect(server.puts).toHaveLength(3);
    },
  );

  it(
    "degrades gracefully to localStorage when preference calls fail",
    { timeout: SYNC_TEST_TIMEOUT },
    async () => {
      const server = installServer({}, { failGet: true, failPut: true });
      renderList();
      await waitForRows();
      await waitFor(() => expect(server.prefGets()).toBe(1), {
        timeout: ROUND_TRIP_TIMEOUT,
      });

      // Grid stays usable after the failed read; choices still apply locally.
      fireEvent.click(screen.getByTestId("detail-density-compact"));
      await waitFor(() =>
        expect(screen.getByTestId("detail-list")).toHaveAttribute(
          "data-density",
          "compact",
        ),
      );
      expect(
        JSON.parse(localStorage.getItem(DETAIL_DENSITY_STORAGE_KEY) ?? "null"),
      ).toBe("compact");

      // The debounced PUT attempt fails silently; the list stays mounted.
      await waitFor(() => expect(server.puts.length).toBeGreaterThan(0), {
        timeout: 5_000,
      });
      expect(screen.getByTestId("detail-row-c-3")).toBeInTheDocument();
      expect(screen.getByTestId("detail-list")).toHaveAttribute(
        "data-density",
        "compact",
      );
    },
  );

  it(
    "reset view defaults clears server keys and local cache",
    { timeout: SYNC_TEST_TIMEOUT },
    async () => {
      localStorage.setItem(
        DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
        JSON.stringify(["type"]),
      );
      localStorage.setItem(DETAIL_DENSITY_STORAGE_KEY, JSON.stringify("compact"));
      localStorage.setItem(
        DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
        JSON.stringify({ name: 222 }),
      );
      const server = installServer({
        [EXPLORER_HIDDEN_COLUMNS_PREF]: JSON.stringify(["type"]),
        [EXPLORER_DENSITY_PREF]: JSON.stringify("compact"),
        [EXPLORER_COLUMN_WIDTHS_PREF]: JSON.stringify({ name: 222 }),
      });

      const { container } = renderList();
      await waitForRows();
      await waitFor(() => expect(server.prefGets()).toBe(1), {
        timeout: ROUND_TRIP_TIMEOUT,
      });
      expect(
        screen.queryByTestId("detail-col-header-type"),
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId("detail-reset-view-defaults"));

      await waitFor(() =>
        expect(screen.getByTestId("detail-col-header-type")).toBeInTheDocument(),
      );
      expect(screen.getByTestId("detail-list")).toHaveAttribute(
        "data-density",
        "comfortable",
      );
      expect(
        screen.getByTestId("detail-col-header-name"),
      ).not.toHaveAttribute("data-column-width");

      await waitFor(() => expect(server.deletes).toHaveLength(3), {
        timeout: ROUND_TRIP_TIMEOUT,
      });
      expect(new Set(server.deletes.map((entry) => entry.name))).toEqual(
        new Set([
          EXPLORER_HIDDEN_COLUMNS_PREF,
          EXPLORER_DENSITY_PREF,
          EXPLORER_COLUMN_WIDTHS_PREF,
        ]),
      );
      for (const deleted of server.deletes) {
        expect(deleted.category).toBe(EXPLORER_VIEW_PREF_CATEGORY);
        expect(deleted.context).toBe(EXPLORER_VIEW_PREF_CONTEXT);
        expect(deleted.userName).toBe("Admin");
      }
      await waitFor(() => {
        expect(
          localStorage.getItem(DETAIL_COLUMN_VISIBILITY_STORAGE_KEY),
        ).toBeNull();
        expect(localStorage.getItem(DETAIL_DENSITY_STORAGE_KEY)).toBeNull();
        expect(
          localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY),
        ).toBeNull();
      });

      // Reset must not write default values back through the debounced PUT path.
      await new Promise((resolve) =>
        setTimeout(resolve, DETAIL_PREFERENCE_SAVE_DEBOUNCE_MS + 100),
      );
      expect(server.puts).toHaveLength(0);
      await renderA11yGate(container);
    },
  );
});
