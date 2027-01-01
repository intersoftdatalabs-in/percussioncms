/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { CreateWizard } from "@/home/create/CreateWizard";
import { AssetWizard } from "@/home/create/AssetWizard";
import { PageWizard } from "@/home/create/PageWizard";
import { ContentWizard } from "@/home/create/ContentWizard";
import * as homeApi from "@/api/home/homeApi";

vi.mock("@/contentExplorer/contentTypeChoices", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/contentExplorer/contentTypeChoices")>();
  return {
    ...actual,
    loadAllowedContentTypes: vi.fn().mockResolvedValue([
      { name: "percArticle", label: "Article" },
    ]),
  };
});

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

/**
 * Wait until a wizard's submit control is enabled (#9820). The wizards
 * render their form as soon as the type catalog lands while the site-folder
 * load is still settling (`busy` / empty folder path disables submit); under
 * full-suite load a click fired against the disabled button is a silent no-op
 * and the spec then burns its whole waitFor budget.
 */
async function awaitEnabledSubmit(
  testId: string,
): Promise<HTMLButtonElement> {
  let button: HTMLButtonElement | null = null;
  await waitFor(() => {
    button = screen.getByTestId(testId) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });
  return button as unknown as HTMLButtonElement;
}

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
    expect(screen.getByTestId("create-choose-content")).toBeDefined();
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

  it("opens content wizard from chooser with the type picker (issue #8174)", async () => {
    render(<CreateWizard />);
    await waitFor(() => screen.getByTestId("create-type-chooser"));
    fireEvent.click(screen.getByTestId("create-choose-content"));
    await waitFor(() => {
      expect(screen.getByTestId("content-wizard")).toBeDefined();
    });
    const select = screen.getByTestId("content-wizard-type") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).toContain("percArticle");
  });

  it("ContentWizard creates a generic item and opens the React editor host", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "99",
      folderPath: "/Sites/Demo",
      name: "stub",
      contentType: "percArticle",
    });
    const openCreated = vi.fn().mockResolvedValue(true);
    render(
      <ContentWizard
        onBack={() => undefined}
        createItem={createItem}
        openCreated={openCreated}
        loadTypes={() =>
          Promise.resolve([{ name: "percArticle", label: "Article" }])
        }
      />,
    );
    await waitFor(() => screen.getByTestId("content-wizard"));
    await awaitEnabledSubmit("content-wizard-submit");
    fireEvent.change(screen.getByTestId("content-wizard-type"), {
      target: { value: "percArticle" },
    });
    fireEvent.click(screen.getByTestId("content-wizard-submit"));
    await waitFor(() => {
      expect(createItem).toHaveBeenCalled();
      expect(openCreated).toHaveBeenCalled();
    });
    expect(createItem.mock.calls[0]?.[0]).toMatchObject({
      contentType: "percArticle",
      folderPath: "/Sites/Demo",
    });
    expect(openCreated.mock.calls[0]?.[0]).toMatchObject({ id: "99" });
  });

  it("drops the stale site folder when the new site fails to load", async () => {
    vi.mocked(homeApi.fetchSites).mockResolvedValueOnce([
      { name: "SiteA" },
      { name: "SiteB" },
    ]);
    render(
      <ContentWizard
        onBack={() => undefined}
        loadTypes={() => Promise.resolve([{ name: "percArticle", label: "A" }])}
      />,
    );
    await waitFor(() => screen.getByTestId("content-wizard"));
    // Load SiteA first so a stale folder exists to clear.
    fireEvent.change(screen.getByTestId("content-wizard-site"), {
      target: { value: "SiteA" },
    });
    await waitFor(() => {
      const folder = screen.getByTestId(
        "content-wizard-folder",
      ) as HTMLSelectElement;
      expect(
        Array.from(folder.options).some((o) => o.value === "/Sites/SiteA"),
      ).toBe(true);
    });
    expect(screen.getByTestId("content-wizard-submit")).toHaveProperty(
      "disabled",
      false,
    );
    // The next site load fails: no stale SiteA folder may survive.
    vi.mocked(homeApi.fetchFolderChildren).mockRejectedValue(
      new Error("boom"),
    );
    try {
      fireEvent.change(screen.getByTestId("content-wizard-site"), {
        target: { value: "SiteB" },
      });
      await waitFor(() => {
        expect(screen.getByTestId("content-wizard-error")).toBeDefined();
      });
      const folder = screen.getByTestId(
        "content-wizard-folder",
      ) as HTMLSelectElement;
      const values = Array.from(folder.options).map((o) => o.value);
      expect(values).not.toContain("/Sites/SiteA");
      expect(folder.value).toBe("");
      expect(screen.getByTestId("content-wizard-submit")).toHaveProperty(
        "disabled",
        true,
      );
    } finally {
      vi.mocked(homeApi.fetchFolderChildren).mockResolvedValue([]);
    }
  });

  it("ContentWizard surfaces the open-editor retry when the popup is blocked", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "101",
      folderPath: "/Sites/Demo",
      name: "stub",
      contentType: "percArticle",
    });
    const openCreated = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    render(
      <ContentWizard
        onBack={() => undefined}
        createItem={createItem}
        openCreated={openCreated}
        loadTypes={() => Promise.resolve([{ name: "percArticle", label: "A" }])}
      />,
    );
    await waitFor(() => screen.getByTestId("content-wizard"));
    await awaitEnabledSubmit("content-wizard-submit");
    fireEvent.change(screen.getByTestId("content-wizard-type"), {
      target: { value: "percArticle" },
    });
    fireEvent.click(screen.getByTestId("content-wizard-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("content-wizard-open-editor")).toBeDefined();
    });
    expect(openCreated).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("content-wizard-open-editor"));
    await waitFor(() => {
      expect(openCreated).toHaveBeenCalledTimes(2);
    });
    expect(openCreated.mock.calls[1]?.[0]).toMatchObject({ id: "101" });
    await waitFor(() => {
      expect(
        screen.queryByTestId("content-wizard-open-editor"),
      ).toBeNull();
    });
  });

  it("ContentWizard shows the empty state when no content types exist", async () => {
    render(
      <ContentWizard onBack={() => undefined} loadTypes={() => Promise.resolve([])} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("content-wizard-empty")).toBeDefined();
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
    await awaitEnabledSubmit("asset-wizard-submit");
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
    await awaitEnabledSubmit("page-wizard-submit");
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
