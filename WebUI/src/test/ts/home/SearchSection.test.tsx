/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  formatSearchResultCount,
  SearchSection,
} from "@/home/sections/SearchSection";
import * as homeApi from "@/api/home/homeApi";

vi.mock("@/api/home/homeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/home/homeApi")>();
  return {
    ...actual,
    searchContent: vi.fn(),
    fetchMyContent: vi.fn().mockResolvedValue([]),
    addToMyPages: vi.fn(),
    removeFromMyPages: vi.fn(),
  };
});

describe("SearchSection", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.mocked(homeApi.searchContent).mockReset();
    vi.mocked(homeApi.fetchMyContent).mockResolvedValue([]);
  });

  it("formatSearchResultCount", () => {
    expect(formatSearchResultCount(0)).toBe("0 results");
    expect(formatSearchResultCount(1)).toBe("1 result");
    expect(formatSearchResultCount(3)).toBe("3 results");
  });

  it("shows result count after a successful search", async () => {
    vi.mocked(homeApi.searchContent).mockResolvedValue([
      { id: "1", name: "Page A", path: "/Sites/Demo/a" },
      { id: "2", name: "Page B", path: "/Sites/Demo/b" },
    ]);
    render(<SearchSection />);
    fireEvent.change(screen.getByTestId("home-search-input"), {
      target: { value: "Page" },
    });
    fireEvent.click(screen.getByTestId("home-search-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("home-search-count").textContent).toContain(
        "2 results",
      );
    });
    expect(screen.getByTestId("home-search-results")).toBeDefined();
  });

  it("forwards workflow/state/type/folder filters to searchContent (#8543)", async () => {
    vi.mocked(homeApi.searchContent).mockResolvedValue([]);
    render(<SearchSection />);
    fireEvent.change(screen.getByTestId("home-search-input"), {
      target: { value: "Page" },
    });
    fireEvent.change(screen.getByTestId("home-search-filter-workflow"), {
      target: { value: "Default Workflow" },
    });
    fireEvent.change(screen.getByTestId("home-search-filter-state"), {
      target: { value: "Draft" },
    });
    fireEvent.change(screen.getByTestId("home-search-filter-content-type"), {
      target: { value: "percPage" },
    });
    fireEvent.change(screen.getByTestId("home-search-filter-folder"), {
      target: { value: "/Sites/Demo" },
    });
    fireEvent.click(screen.getByTestId("home-search-submit"));
    await waitFor(() => {
      expect(homeApi.searchContent).toHaveBeenCalledWith(
        expect.objectContaining({
          query: "Page",
          folderPath: "/Sites/Demo",
          searchFields: {
            sys_workflowname: "Default Workflow",
            sys_statename: "Draft",
            sys_contenttypename: "percPage",
          },
        }),
      );
    });
  });

  it("row actions call preview/copy/delete seams and refresh after delete (#8543)", async () => {
    vi.mocked(homeApi.searchContent).mockResolvedValue([
      { id: "1", name: "Page A", path: "/Sites/Demo/a" },
    ]);
    const onPreviewItem = vi.fn().mockResolvedValue(undefined);
    const onCopyItem = vi.fn().mockResolvedValue(undefined);
    const onDeleteItem = vi.fn().mockResolvedValue(undefined);
    render(
      <SearchSection
        onPreviewItem={onPreviewItem}
        onCopyItem={onCopyItem}
        onDeleteItem={onDeleteItem}
      />,
    );
    fireEvent.change(screen.getByTestId("home-search-input"), {
      target: { value: "Page" },
    });
    fireEvent.click(screen.getByTestId("home-search-submit"));
    await waitFor(() => screen.getByTestId("home-search-results"));

    fireEvent.click(screen.getByTestId("home-search-preview"));
    await waitFor(() => expect(onPreviewItem).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId("home-search-copy"));
    await waitFor(() => expect(onCopyItem).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId("home-search-row-action-notice")).toBeDefined(),
    );

    // Delete requires inline confirmation; cancel does not call through.
    fireEvent.click(screen.getByTestId("home-search-delete"));
    fireEvent.click(screen.getByTestId("home-search-delete-cancel"));
    expect(onDeleteItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("home-search-delete"));
    fireEvent.click(screen.getByTestId("home-search-delete-confirm"));
    await waitFor(() => expect(onDeleteItem).toHaveBeenCalledTimes(1));
    // Refresh re-runs the last search (initial + copy refresh + delete refresh).
    await waitFor(() => {
      expect(vi.mocked(homeApi.searchContent).mock.calls.length).toBeGreaterThan(1);
    });
  });

  it("shows empty state with query when no hits", async () => {
    vi.mocked(homeApi.searchContent).mockResolvedValue([]);
    render(<SearchSection />);
    fireEvent.change(screen.getByTestId("home-search-input"), {
      target: { value: "zzz-none" },
    });
    fireEvent.click(screen.getByTestId("home-search-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("home-search-empty")).toBeDefined();
    });
    expect(screen.getByTestId("home-search-empty-query").textContent).toContain(
      "zzz-none",
    );
  });
});
