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
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as homeApi from "../../../main/ts/api/home/homeApi";
import { SessionRedirectError } from "../../../main/ts/api/client";
import { BlogBaseTemplatesDialog } from "../../../main/ts/design/BlogBaseTemplatesDialog";
import {
  DEFAULT_BLOG_INDEX_TEMPLATE_NAME,
  DEFAULT_BLOG_POST_TEMPLATE_NAME,
} from "../../../main/ts/design/blogTemplates";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

vi.mock("../../../main/ts/api/home/homeApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/home/homeApi")>();
  return {
    ...actual,
    fetchSites: vi.fn(),
    fetchTemplatesForSite: vi.fn(),
    fetchReadonlyTemplateSummaries: vi.fn(),
    fetchBlogListTemplates: vi.fn(),
    fetchBlogPostTemplates: vi.fn(),
    provisionBlogBaseTemplates: vi.fn(),
  };
});

const fetchSites = vi.mocked(homeApi.fetchSites);
const fetchTemplatesForSite = vi.mocked(homeApi.fetchTemplatesForSite);
const fetchReadonlyTemplateSummaries = vi.mocked(
  homeApi.fetchReadonlyTemplateSummaries,
);
const fetchBlogListTemplates = vi.mocked(homeApi.fetchBlogListTemplates);
const fetchBlogPostTemplates = vi.mocked(homeApi.fetchBlogPostTemplates);
const provisionBlogBaseTemplates = vi.mocked(
  homeApi.provisionBlogBaseTemplates,
);

function mockCatalogs(props?: {
  sites?: { name: string }[];
  siteTemplates?: { id: string; name: string }[];
  readonlyTemplates?: { id: string; name: string }[];
  blogList?: { id: string; name: string }[];
  blogPost?: { id: string; name: string }[];
}): void {
  fetchSites.mockResolvedValue(props?.sites ?? [{ name: "Demo" }, { name: "Other" }]);
  fetchTemplatesForSite.mockResolvedValue(
    props?.siteTemplates ?? [{ id: "t1", name: "Site Layout" }],
  );
  fetchReadonlyTemplateSummaries.mockResolvedValue(
    props?.readonlyTemplates ?? [{ id: "t2", name: "Readonly Layout" }],
  );
  fetchBlogListTemplates.mockResolvedValue(props?.blogList ?? []);
  fetchBlogPostTemplates.mockResolvedValue(props?.blogPost ?? []);
  provisionBlogBaseTemplates.mockReset();
}

function renderDialog(props?: { open?: boolean }) {
  const onCancel = vi.fn();
  const onProvisioned = vi.fn();
  render(
    <BlogBaseTemplatesDialog
      open={props?.open ?? true}
      onCancel={onCancel}
      onProvisioned={onProvisioned}
    />,
  );
  return { onCancel, onProvisioned };
}

describe("BlogBaseTemplatesDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.clearAllMocks();
    mockCatalogs();
  });

  it("renders nothing and fetches nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-blog-base-dialog")).toBeNull();
    expect(fetchSites).not.toHaveBeenCalled();
  });

  it("loads sites, defaults to the first site/source, and merges site + readonly sources", async () => {
    mockCatalogs({
      siteTemplates: [{ id: "t1", name: "Site Layout" }],
      readonlyTemplates: [
        { id: "t1", name: "Duplicate Layout" },
        { id: "t2", name: "Readonly Layout" },
      ],
    });
    renderDialog();
    expect(await screen.findByTestId("design-blog-base-eligibility")).toBeTruthy();
    expect(screen.getByTestId("design-blog-base-dialog")).toBeTruthy();
    expect(screen.getByText(DESIGN_MSG.TPL_BLOG_BASE_TITLE)).toBeTruthy();
    expect(screen.getByTestId("design-blog-base-site")).toHaveValue("Demo");
    const siteOptions = screen.getByTestId("design-blog-base-site");
    expect(siteOptions.textContent).toContain("Other");
    const indexSource = screen.getByTestId(
      "design-blog-base-index-source",
    ) as HTMLSelectElement;
    // t1 appears once (site catalog wins) plus the readonly-only t2.
    expect(indexSource.options).toHaveLength(2);
    expect(indexSource.value).toBe("t1");
    expect(
      (screen.getByTestId("design-blog-base-post-source") as HTMLSelectElement)
        .value,
    ).toBe("t1");
    expect(screen.getByTestId("design-blog-base-index-name")).toHaveValue(
      DEFAULT_BLOG_INDEX_TEMPLATE_NAME,
    );
    expect(screen.getByTestId("design-blog-base-post-name")).toHaveValue(
      DEFAULT_BLOG_POST_TEMPLATE_NAME,
    );
  });

  it("shows the eligible-none note when no blog templates exist yet", async () => {
    renderDialog();
    expect(await screen.findByTestId("design-blog-base-eligibility")).toHaveTextContent(
      DESIGN_MSG.TPL_BLOG_BASE_ELIGIBLE_NONE,
    );
  });

  it("shows the eligible-some note when a blog template already exists", async () => {
    mockCatalogs({ blogList: [{ id: "b1", name: "Blog Index" }] });
    renderDialog();
    expect(await screen.findByTestId("design-blog-base-eligibility")).toHaveTextContent(
      DESIGN_MSG.TPL_BLOG_BASE_ELIGIBLE_SOME,
    );
  });

  it("disables source selects when no source templates are available", async () => {
    mockCatalogs({ siteTemplates: [], readonlyTemplates: [] });
    renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    await waitFor(() =>
      expect(screen.getByTestId("design-blog-base-index-source")).toBeDisabled(),
    );
    expect(screen.getByTestId("design-blog-base-post-source")).toBeDisabled();
  });

  it("surfaces a sites load failure in the alert region", async () => {
    fetchSites.mockRejectedValue(new Error("sites down"));
    renderDialog();
    expect(await screen.findByTestId("design-blog-base-error")).toHaveTextContent(
      "sites down",
    );
  });

  it("calls onCancel from the cancel button", async () => {
    const { onCancel } = renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    fireEvent.click(screen.getByTestId("design-blog-base-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("blocks submit locally when the index name is blanked", async () => {
    const { onProvisioned } = renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    fireEvent.change(screen.getByTestId("design-blog-base-index-name"), {
      target: { value: "has space" },
    });
    fireEvent.click(screen.getByTestId("design-blog-base-submit"));
    expect(screen.getByTestId("design-blog-base-error")).toHaveTextContent(
      DESIGN_MSG.TPL_BLOG_BASE_NAME_REQUIRED,
    );
    expect(provisionBlogBaseTemplates).not.toHaveBeenCalled();
    expect(onProvisioned).not.toHaveBeenCalled();
  });

  it("provisions with trimmed values and reports the created names", async () => {
    provisionBlogBaseTemplates.mockResolvedValue([
      { id: "new-1", name: "BlogIndexBase" },
      { id: "new-2", name: "" },
      { id: "new-3", name: "BlogPostBase" },
    ]);
    const { onProvisioned } = renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    fireEvent.change(screen.getByTestId("design-blog-base-index-name"), {
      target: { value: `  ${DEFAULT_BLOG_INDEX_TEMPLATE_NAME}  ` },
    });
    fireEvent.click(screen.getByTestId("design-blog-base-submit"));
    await waitFor(() =>
      expect(onProvisioned).toHaveBeenCalledWith([
        "BlogIndexBase",
        "BlogPostBase",
      ]),
    );
    expect(provisionBlogBaseTemplates).toHaveBeenCalledWith({
      siteId: "Demo",
      indexSourceTemplateId: "t1",
      postSourceTemplateId: "t1",
      indexTemplateName: DEFAULT_BLOG_INDEX_TEMPLATE_NAME,
      postTemplateName: DEFAULT_BLOG_POST_TEMPLATE_NAME,
    });
  });

  it("shows the API error on provision failure and re-enables submit", async () => {
    provisionBlogBaseTemplates.mockRejectedValue(new Error("provision down"));
    const { onProvisioned } = renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    fireEvent.click(screen.getByTestId("design-blog-base-submit"));
    expect(await screen.findByTestId("design-blog-base-error")).toHaveTextContent(
      "provision down",
    );
    expect(onProvisioned).not.toHaveBeenCalled();
    // Busy cleared: re-query after settlement (component re-rendered).
    expect(screen.getByTestId("design-blog-base-submit")).not.toBeDisabled();
    expect(screen.getByTestId("design-blog-base-cancel")).not.toBeDisabled();
  });

  it("disables controls and shows the busy label while provisioning is pending", async () => {
    let resolveProvision!: (v: { id: string; name: string }[]) => void;
    provisionBlogBaseTemplates.mockReturnValue(
      new Promise((resolve) => {
        resolveProvision = resolve;
      }),
    );
    const { onProvisioned } = renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    fireEvent.click(screen.getByTestId("design-blog-base-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("design-blog-base-submit")).toBeDisabled(),
    );
    expect(screen.getByTestId("design-blog-base-submit")).toHaveTextContent(
      DESIGN_MSG.TPL_BLOG_BASE_BUSY,
    );
    expect(screen.getByTestId("design-blog-base-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-blog-base-site")).toBeDisabled();
    resolveProvision([{ id: "new-1", name: "BlogIndexBase" }]);
    await waitFor(() =>
      expect(onProvisioned).toHaveBeenCalledWith(["BlogIndexBase"]),
    );
  });

  it("suppresses the alert for a session-redirect provision failure", async () => {
    provisionBlogBaseTemplates.mockRejectedValue(new SessionRedirectError());
    const { onProvisioned } = renderDialog();
    await screen.findByTestId("design-blog-base-eligibility");
    fireEvent.click(screen.getByTestId("design-blog-base-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("design-blog-base-submit")).not.toBeDisabled(),
    );
    expect(screen.queryByTestId("design-blog-base-error")).toBeNull();
    expect(onProvisioned).not.toHaveBeenCalled();
  });
});
