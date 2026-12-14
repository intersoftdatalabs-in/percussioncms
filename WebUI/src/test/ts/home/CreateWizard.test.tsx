/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { CreateWizard } from "@/home/create/CreateWizard";
import { AssetWizard } from "@/home/create/AssetWizard";
import { ItemWizard } from "@/home/create/ItemWizard";
import { PageWizard } from "@/home/create/PageWizard";
import * as homeApi from "@/api/home/homeApi";

vi.mock("@/contentExplorer/contentTypeChoices", () => ({
  loadAllowedContentTypes: vi.fn().mockResolvedValue([
    { name: "percArticle", label: "Article" },
    { name: "percGallery", label: "Gallery" },
  ]),
}));

vi.mock("@/api/home/homeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/home/homeApi")>();
  return {
    ...actual,
    fetchSites: vi.fn().mockResolvedValue([{ name: "Demo" }]),
    fetchAllBlogs: vi.fn().mockResolvedValue([
      {
        title: "News",
        folderPath: "/Sites/Demo/News",
        templateId: "tmpl-1",
        site: "Demo",
      },
    ]),
    fetchBlogsForSite: vi.fn().mockResolvedValue([
      {
        title: "News",
        folderPath: "/Sites/Demo/News",
        templateId: "tmpl-1",
        site: "Demo",
      },
    ]),
    fetchTemplatesForSite: vi.fn().mockResolvedValue([
      { id: "t1", name: "Base" },
    ]),
    fetchFolderChildren: vi.fn().mockResolvedValue([]),
    fetchAssetTypes: vi.fn().mockResolvedValue([
      {
        id: "percImage",
        name: "Image",
        label: "Image",
        contentTypeName: "percImageAsset",
      },
    ]),
    createPageAndPath: vi.fn().mockResolvedValue("/Sites/Demo/page.html"),
    createPageAndItem: vi.fn().mockResolvedValue({
      path: "/Sites/Demo/page.html",
      itemId: "55",
    }),
    formatApiError: vi.fn((_e: unknown, fallback: string) => fallback),
  };
});

describe("CreateWizard", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k) => k,
    };
  });

  it("shows type chooser with page asset blog and content item", async () => {
    render(<CreateWizard />);
    await waitFor(() => {
      expect(screen.getByTestId("create-type-chooser")).toBeDefined();
    });
    expect(screen.getByTestId("create-choose-page")).toBeDefined();
    expect(screen.getByTestId("create-choose-asset")).toBeDefined();
    expect(screen.getByTestId("create-choose-blog")).toBeDefined();
    expect(screen.getByTestId("create-choose-item")).toBeDefined();
  });

  it("opens page wizard from chooser", async () => {
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-page"));
    await waitFor(() => {
      expect(screen.getByTestId("page-wizard")).toBeDefined();
    });
  });

  it("opens asset wizard and lists widget ids as options", async () => {
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-asset"));
    await waitFor(() => {
      expect(screen.getByTestId("asset-wizard")).toBeDefined();
    });
    const select = screen.getByTestId("asset-wizard-type") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toContain("percImage");
    expect(homeApi.fetchAssetTypes).toHaveBeenCalled();
  });

  it("opens blog wizard", async () => {
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-blog"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard")).toBeDefined();
    });
    expect(homeApi.fetchAllBlogs).toHaveBeenCalled();
  });

  it("opens generic content-item wizard and lists catalog types", async () => {
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-item"));
    await waitFor(() => {
      expect(screen.getByTestId("item-wizard")).toBeDefined();
    });
    const select = screen.getByTestId("item-wizard-type") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toContain("percArticle");
    expect(values).toContain("percGallery");
  });

  it("ItemWizard creates the picked type and opens the React editor host", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "99",
      folderPath: "/Sites/Demo",
      name: "story",
      contentType: "percArticle",
    });
    const openCreated = vi.fn().mockResolvedValue(true);
    const loadTypes = vi.fn().mockResolvedValue([
      { name: "percArticle", label: "Article" },
    ]);
    render(
      <ItemWizard
        onBack={() => undefined}
        createItem={createItem}
        openCreated={openCreated}
        loadTypes={loadTypes}
      />,
    );
    await waitFor(() => screen.getByTestId("item-wizard"));
    fireEvent.change(screen.getByTestId("item-wizard-type") as HTMLSelectElement, {
      target: { value: "percArticle" },
    });
    await waitFor(() => {
      const folder = screen.getByTestId(
        "item-wizard-folder",
      ) as HTMLSelectElement;
      expect(folder.value).toContain("/Sites/Demo");
    });
    fireEvent.click(screen.getByTestId("item-wizard-submit"));
    await waitFor(() => {
      expect(createItem).toHaveBeenCalled();
      expect(openCreated).toHaveBeenCalled();
    });
    expect(createItem.mock.calls[0]?.[0]).toMatchObject({
      contentType: "percArticle",
    });
    expect(
      String(
        (createItem.mock.calls[0]?.[0] as { folderPath?: string })?.folderPath ??
          "",
      ),
    ).toContain("/Sites/Demo");
    expect(openCreated.mock.calls[0]?.[0]).toMatchObject({ id: "99" });
  });

  it("ItemWizard shows the no-sites state when no sites exist", async () => {
    const { fetchSites } = homeApi;
    // First call feeds CreateWizard's own site check; the second feeds ItemWizard.
    vi.mocked(fetchSites)
      .mockResolvedValueOnce([{ name: "Demo" }])
      .mockResolvedValueOnce([]);
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-item"));
    await waitFor(() => {
      expect(screen.getByTestId("item-wizard-no-sites")).toBeDefined();
    });
  });

  it("ItemWizard shows the init error instead of the no-sites state on load failure", async () => {
    const { fetchSites } = homeApi;
    vi.mocked(fetchSites)
      .mockResolvedValueOnce([{ name: "Demo" }])
      .mockRejectedValueOnce(new Error("down"));
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-item"));
    await waitFor(() => {
      expect(screen.getByTestId("item-wizard-init-error")).toBeDefined();
    });
    expect(screen.queryByTestId("item-wizard-no-sites")).toBeNull();
  });

  it("ItemWizard excludes page types owned by the Page wizard (issue #8174)", async () => {
    const loadTypes = vi.fn().mockResolvedValue([
      { name: "percPage", label: "Page" },
      { name: "percArticle", label: "Article" },
    ]);
    render(<ItemWizard onBack={() => undefined} loadTypes={loadTypes} />);
    await waitFor(() => screen.getByTestId("item-wizard"));
    const select = screen.getByTestId("item-wizard-type") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toContain("percArticle");
    expect(values).not.toContain("percPage");
  });

  it("ItemWizard shows the empty state when no content types are allowed", async () => {
    const loadTypes = vi.fn().mockResolvedValue([]);
    render(<ItemWizard onBack={() => undefined} loadTypes={loadTypes} />);
    await waitFor(() => {
      expect(screen.getByTestId("item-wizard-empty")).toBeDefined();
    });
  });

  it("AssetWizard opens the React editor host", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "77",
      folderPath: "//Assets",
      name: "stub",
      contentType: "percImageAsset",
    });
    const openCreated = vi.fn().mockResolvedValue(true);
    render(
      <AssetWizard
        onBack={() => undefined}
        createItem={createItem}
        openCreated={openCreated}
      />,
    );
    await waitFor(() => screen.getByTestId("asset-wizard"));
    fireEvent.click(screen.getByTestId("asset-wizard-submit"));
    await waitFor(() => {
      expect(createItem).toHaveBeenCalled();
      expect(openCreated).toHaveBeenCalled();
    });
    expect(createItem.mock.calls[0]?.[0]).toMatchObject({
      contentType: "percImageAsset",
      folderPath: "/Assets",
    });
    expect(openCreated.mock.calls[0]?.[0]).toMatchObject({ id: "77" });
  });

  it("page create opens the React editor host instead of leftover view=editor", async () => {
    const openCreated = vi.fn().mockResolvedValue(true);
    render(<PageWizard onBack={() => undefined} openCreated={openCreated} />);
    await waitFor(() => screen.getByTestId("page-wizard"));
    await waitFor(() => {
      const sel = document.getElementById("pw-template") as HTMLSelectElement;
      expect(Array.from(sel.options).some((o) => o.value === "t1")).toBe(true);
    });
    fireEvent.change(document.getElementById("pw-template") as HTMLSelectElement, {
      target: { value: "t1" },
    });
    fireEvent.change(document.getElementById("pw-title") as HTMLInputElement, {
      target: { value: "About" },
    });
    fireEvent.click(screen.getByTestId("page-wizard-submit"));
    await waitFor(() => {
      expect(homeApi.createPageAndItem).toHaveBeenCalled();
      expect(openCreated).toHaveBeenCalled();
    });
    expect(openCreated.mock.calls[0]?.[0]).toMatchObject({
      id: "55",
      path: "/Sites/Demo/page.html",
    });
  });

  it("shows no-blogs empty state when none configured", async () => {
    vi.mocked(homeApi.fetchAllBlogs).mockResolvedValueOnce([]);
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-blog"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-empty")).toBeDefined();
    });
  });
});
