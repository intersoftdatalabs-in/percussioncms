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
import React from "react";
import { describe, expect, it, vi } from "vitest";
import type { UnusedAssetWire } from "../../../main/ts/api/assetmanagement/orphanAssetsApi";
import { UnusedAssetsInspector } from "../../../main/ts/assembly/UnusedAssetsInspector";
import { PageRegionOverridesPanel } from "../../../main/ts/assembly/PageRegionOverridesPanel";

const ASSET_A: UnusedAssetWire = {
  id: "a1",
  title: "Hero Image",
  label: "Image",
  type: "percImageAsset",
  icon: "/rx_resources/widgets/image/images/icon.png",
  widgetId: "42",
  relationshipId: 11,
  folderPaths: ["//Folders/$System$/Assets/Hero"],
};

const ASSET_B: UnusedAssetWire = {
  id: "a2",
  title: "Promo Text",
  label: "Text",
  type: "percTextAsset",
  widgetId: "43",
  relationshipId: 12,
  folderPaths: [],
};

function renderInspector(
  overrides: Partial<React.ComponentProps<typeof UnusedAssetsInspector>> = {},
) {
  const loadUnusedAssets = vi.fn(async () => [ASSET_A, ASSET_B]);
  const clearOrphanAssets = vi.fn(async () => ({
    result: { clearedCount: 0, failedCount: 0, results: [] },
    skipped: [],
  }));
  render(
    <UnusedAssetsInspector
      pageId="page-1"
      loadUnusedAssets={loadUnusedAssets}
      clearOrphanAssets={clearOrphanAssets}
      {...overrides}
    />,
  );
  return { loadUnusedAssets, clearOrphanAssets };
}

async function openAndLoad(): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-orphan-assets-toggle"));
  await screen.findByTestId("assembly-orphan-asset-a1-11");
}

describe("UnusedAssetsInspector (#9843)", () => {
  it("loads lazily on first open and shows the count badge, titles, and meta", async () => {
    const { loadUnusedAssets } = renderInspector();

    // Mounting alone never fetches: the inspector is collapsed by default.
    expect(loadUnusedAssets).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-orphan-assets-count")).toBeNull();

    await openAndLoad();

    expect(loadUnusedAssets).toHaveBeenCalledWith("page-1");
    expect(screen.getByTestId("assembly-orphan-assets-count").textContent).toBe("2");
    const row = screen.getByTestId("assembly-orphan-asset-a1-11");
    expect(row.textContent).toContain("Hero Image");
    expect(row.textContent).toContain("Image");
    expect(row.textContent).toContain("//Folders/$System$/Assets/Hero");
    expect(row.querySelector("img")?.getAttribute("src")).toContain(
      "/rx_resources/widgets/image/images/icon.png",
    );
    // Nothing selected yet: the clear action stays disabled.
    expect(
      (screen.getByTestId("assembly-orphan-assets-clear") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("shows the empty state when the page has no unused assets", async () => {
    renderInspector({ loadUnusedAssets: vi.fn(async () => []) });

    fireEvent.click(screen.getByTestId("assembly-orphan-assets-toggle"));

    expect(await screen.findByTestId("assembly-orphan-assets-empty")).toBeTruthy();
    expect(screen.getByTestId("assembly-orphan-assets-count").textContent).toBe("0");
    expect(screen.queryByTestId("assembly-orphan-assets-clear")).toBeNull();
  });

  it("surfaces a load failure as an alert instead of an empty list", async () => {
    renderInspector({
      loadUnusedAssets: vi.fn(async () => {
        throw new Error("boom");
      }),
    });

    fireEvent.click(screen.getByTestId("assembly-orphan-assets-toggle"));

    expect(await screen.findByTestId("assembly-orphan-assets-load-error")).toBeTruthy();
    expect(screen.queryByTestId("assembly-orphan-assets-empty")).toBeNull();
    expect(
      (screen.getByTestId("assembly-orphan-assets-refresh") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("gates clearing behind confirmation and honors cancel", async () => {
    const { clearOrphanAssets } = renderInspector();
    await openAndLoad();

    fireEvent.click(screen.getByLabelText(/Select Hero Image/));
    expect(
      (screen.getByTestId("assembly-orphan-assets-clear") as HTMLButtonElement).disabled,
    ).toBe(false);

    fireEvent.click(screen.getByTestId("assembly-orphan-assets-clear"));
    expect(screen.getByTestId("assembly-orphan-assets-confirm").textContent).toContain("1");

    fireEvent.click(screen.getByTestId("assembly-orphan-assets-confirm-cancel"));
    expect(screen.queryByTestId("assembly-orphan-assets-confirm")).toBeNull();
    expect(clearOrphanAssets).not.toHaveBeenCalled();
  });

  it("clears the selection, announces the count, and refreshes the list", async () => {
    const loadUnusedAssets = vi
      .fn()
      .mockResolvedValueOnce([ASSET_A, ASSET_B])
      .mockResolvedValueOnce([ASSET_B]);
    const clearOrphanAssets = vi.fn(async () => ({
      result: {
        clearedCount: 1,
        failedCount: 0,
        results: [
          { assetId: "a1", ownerId: "page-1", widgetId: 42, relationshipId: 11, success: true },
        ],
      },
      skipped: [],
    }));
    renderInspector({ loadUnusedAssets, clearOrphanAssets });
    await openAndLoad();

    fireEvent.click(screen.getByLabelText(/Select Hero Image/));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-clear"));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-confirm-execute"));

    await waitFor(() =>
      expect(screen.getByTestId("assembly-orphan-assets-notice").textContent).toContain(
        "Cleared 1 orphan asset relationship(s).",
      ),
    );
    expect(clearOrphanAssets).toHaveBeenCalledWith("page-1", [ASSET_A]);
    // The refreshed list no longer shows the cleared asset.
    await waitFor(() =>
      expect(screen.queryByTestId("assembly-orphan-asset-a1-11")).toBeNull(),
    );
    expect(screen.getByTestId("assembly-orphan-assets-count").textContent).toBe("1");
    expect(screen.queryByTestId("assembly-orphan-assets-failed-list")).toBeNull();
  });

  it("reports partial failures per item and keeps failed assets listed", async () => {
    const loadUnusedAssets = vi
      .fn()
      .mockResolvedValueOnce([ASSET_A, ASSET_B])
      .mockResolvedValueOnce([ASSET_A]);
    const clearOrphanAssets = vi.fn(async () => ({
      result: {
        clearedCount: 1,
        failedCount: 1,
        results: [
          {
            assetId: "a1",
            ownerId: "page-1",
            widgetId: 42,
            relationshipId: 11,
            success: false,
            error: "owner locked",
          },
          {
            assetId: "a2",
            ownerId: "page-1",
            widgetId: 43,
            relationshipId: 12,
            success: true,
          },
        ],
      },
      skipped: [],
    }));
    renderInspector({ loadUnusedAssets, clearOrphanAssets });
    await openAndLoad();

    fireEvent.click(screen.getByLabelText(/Select Hero Image/));
    fireEvent.click(screen.getByLabelText(/Select Promo Text/));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-clear"));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-confirm-execute"));

    await waitFor(() =>
      expect(screen.getByTestId("assembly-orphan-assets-notice").textContent).toContain(
        "Cleared 1 orphan asset relationship(s).",
      ),
    );
    const notice = screen.getByTestId("assembly-orphan-assets-notice");
    expect(notice.textContent).toContain(
      "1 orphan asset relationship(s) could not be cleared.",
    );
    const failed = screen.getByTestId("assembly-orphan-assets-failed-list");
    expect(failed.textContent).toContain("Hero Image");
    expect(failed.textContent).toContain("owner locked");
    // Refreshed list keeps only the failed asset.
    await waitFor(() =>
      expect(screen.queryByTestId("assembly-orphan-asset-a2-12")).toBeNull(),
    );
    expect(screen.getByTestId("assembly-orphan-asset-a1-11")).toBeTruthy();
  });

  it("reports locally skipped assets (unidentifiable widget) as failures", async () => {
    const clearOrphanAssets = vi.fn(async () => ({
      result: { clearedCount: 0, failedCount: 0, results: [] },
      skipped: [ASSET_A],
    }));
    renderInspector({
      loadUnusedAssets: vi.fn(async () => [ASSET_A]),
      clearOrphanAssets,
    });
    await openAndLoad();

    fireEvent.click(screen.getByLabelText(/Select Hero Image/));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-clear"));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-confirm-execute"));

    await waitFor(() =>
      expect(screen.getByTestId("assembly-orphan-assets-notice").textContent).toContain(
        "1 orphan asset relationship(s) could not be cleared.",
      ),
    );
    expect(screen.getByTestId("assembly-orphan-assets-failed-list").textContent).toContain(
      "widget could not be identified",
    );
  });

  it("announces a request failure without losing the listed assets", async () => {
    const clearOrphanAssets = vi.fn(async () => {
      throw new Error("network down");
    });
    renderInspector({ clearOrphanAssets });
    await openAndLoad();

    fireEvent.click(screen.getByLabelText(/Select Hero Image/));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-clear"));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-confirm-execute"));

    await waitFor(() =>
      expect(screen.getByTestId("assembly-orphan-assets-notice").textContent).toContain(
        "Could not clear the orphan relationships.",
      ),
    );
    expect(
      screen.getByTestId("assembly-orphan-assets-notice").getAttribute("role"),
    ).toBe("alert");
    expect(screen.getByTestId("assembly-orphan-assets-failed-list").textContent).toContain(
      "Hero Image",
    );
    // The post-clear refresh re-listed the same assets (nothing was cleared).
    expect(screen.getByTestId("assembly-orphan-asset-a1-11")).toBeTruthy();
  });

  it("ignores a clear completion that lands after the page changed (Codex P2)", async () => {
    let resolveClear: (value: {
      result: { clearedCount: number; failedCount: number; results: never[] };
      skipped: never[];
    }) => void = () => {};
    const clearPromise = new Promise<{
      result: { clearedCount: number; failedCount: number; results: never[] };
      skipped: never[];
    }>((resolve) => {
      resolveClear = resolve;
    });
    const loadUnusedAssets = vi.fn(async (pageId: string) =>
      pageId === "page-1" ? [ASSET_A] : [ASSET_B],
    );
    const clearOrphanAssets = vi.fn(() => clearPromise);
    const { rerender } = render(
      <UnusedAssetsInspector
        pageId="page-1"
        loadUnusedAssets={loadUnusedAssets}
        clearOrphanAssets={clearOrphanAssets}
      />,
    );
    await openAndLoad();

    fireEvent.click(screen.getByLabelText(/Select Hero Image/));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-clear"));
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-confirm-execute"));

    // Author switches pages while the clear is still in flight.
    rerender(
      <UnusedAssetsInspector
        pageId="page-2"
        loadUnusedAssets={loadUnusedAssets}
        clearOrphanAssets={clearOrphanAssets}
      />,
    );
    resolveClear({
      result: { clearedCount: 1, failedCount: 0, results: [] },
      skipped: [],
    });

    // The stale completion must not announce or refresh into the new page:
    // inspector is collapsed again with no notice and no rows from page-1.
    await waitFor(() =>
      expect(
        screen.getByTestId("assembly-orphan-assets-toggle").getAttribute("aria-expanded"),
      ).toBe("false"),
    );
    expect(screen.queryByTestId("assembly-orphan-assets-notice")).toBeNull();
    expect(screen.queryByTestId("assembly-orphan-asset-a1-11")).toBeNull();

    // Opening the new page's inspector loads page-2 rows only.
    fireEvent.click(screen.getByTestId("assembly-orphan-assets-toggle"));
    expect(await screen.findByTestId("assembly-orphan-asset-a2-12")).toBeTruthy();
    expect(loadUnusedAssets).toHaveBeenLastCalledWith("page-2");
  });

  it("resets when the page changes", async () => {
    const loadUnusedAssets = vi.fn(async () => [ASSET_A]);
    const { rerender } = render(
      <UnusedAssetsInspector pageId="page-1" loadUnusedAssets={loadUnusedAssets} />,
    );
    await openAndLoad();
    expect(screen.getByTestId("assembly-orphan-assets-count")).toBeTruthy();

    rerender(<UnusedAssetsInspector pageId="page-2" loadUnusedAssets={loadUnusedAssets} />);

    expect(screen.queryByTestId("assembly-orphan-assets-count")).toBeNull();
    expect(
      screen
        .getByTestId("assembly-orphan-assets-toggle")
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect(loadUnusedAssets).toHaveBeenCalledTimes(1);
  });
});

describe("PageRegionOverridesPanel orphan wiring (#9843)", () => {
  function renderPanel(orphanPageId?: string) {
    render(
      <PageRegionOverridesPanel
        regions={null}
        widgetOptions={[]}
        saving={false}
        dirty={false}
        notice={null}
        noticeRole="status"
        onMove={vi.fn()}
        onRemove={vi.fn()}
        onAdd={vi.fn()}
        onSave={vi.fn()}
        onDiscard={vi.fn()}
        orphanPageId={orphanPageId}
      />,
    );
  }

  it("renders the inspector toggle only when a page id is wired", () => {
    renderPanel("page-1");
    expect(screen.getByTestId("assembly-orphan-assets-toggle")).toBeTruthy();
  });

  it("renders no inspector for panel-only callers without a page id", () => {
    renderPanel(undefined);
    expect(screen.queryByTestId("assembly-orphan-assets-toggle")).toBeNull();
  });
});
