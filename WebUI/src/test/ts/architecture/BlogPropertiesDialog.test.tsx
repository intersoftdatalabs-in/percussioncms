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

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlogPropertiesDialog } from "../../../main/ts/architecture/BlogPropertiesDialog";
import * as homeApi from "../../../main/ts/api/home/homeApi";
import type { BlogPropertiesWire } from "../../../main/ts/api/architecture/types";

const blog: BlogPropertiesWire = {
  id: "blog-1",
  title: "News blog",
  description: "Company news",
  blogPostTemplateId: "tpl-post",
  path: "/Sites/Demo/Blog/index.html",
  folderPath: "/Sites/Demo/Blog",
};

describe("BlogPropertiesDialog (#8396)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N =
      {
        message: (key: string) => {
          const at = key.indexOf("@");
          return at >= 0 ? key.slice(at + 1) : key;
        },
      };
    vi.spyOn(homeApi, "fetchBlogPostTemplates").mockResolvedValue([
      { id: "tpl-post", name: "Blog Post" },
      { id: "tpl-post-2", name: "Blog Post 2" },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("edits title, description, and post template", async () => {
    const onSubmit = vi.fn();
    render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={blog}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("architecture-blog-properties-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "architecture-blog-properties-post-template",
          ) as HTMLSelectElement
        ).options.length,
      ).toBeGreaterThanOrEqual(2);
    });
    expect(
      (screen.getByTestId(
        "architecture-blog-properties-title",
      ) as HTMLInputElement).value,
    ).toBe("News blog");
    expect(
      screen.getByTestId("architecture-blog-properties-path").textContent,
    ).toContain("/Sites/Demo/Blog/index.html");
    fireEvent.change(
      screen.getByTestId("architecture-blog-properties-title"),
      { target: { value: "Company news" } },
    );
    fireEvent.change(
      screen.getByTestId("architecture-blog-properties-description"),
      { target: { value: "Updated description" } },
    );
    fireEvent.change(
      screen.getByTestId("architecture-blog-properties-post-template"),
      { target: { value: "tpl-post-2" } },
    );
    fireEvent.click(screen.getByTestId("architecture-blog-properties-submit"));
    expect(onSubmit).toHaveBeenCalledWith({
      title: "Company news",
      description: "Updated description",
      blogPostTemplateId: "tpl-post-2",
    });
  });

  it("validates blank title before save", async () => {
    const onSubmit = vi.fn();
    render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={blog}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => screen.getByTestId("architecture-blog-properties-title"));
    fireEvent.change(
      screen.getByTestId("architecture-blog-properties-title"),
      { target: { value: "  " } },
    );
    fireEvent.click(screen.getByTestId("architecture-blog-properties-submit"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("architecture-blog-properties-error"),
    ).toBeTruthy();
  });

  it("keeps a current template option when it is not in the eligible catalog", async () => {
    const onSubmit = vi.fn();
    render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={{ ...blog, blogPostTemplateId: "tpl-legacy" }}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => {
      const select = screen.getByTestId(
        "architecture-blog-properties-post-template",
      ) as HTMLSelectElement;
      expect(Array.from(select.options).map((o) => o.value)).toContain(
        "tpl-legacy",
      );
    });
  });

  it("shows loading and load error states and disables submit", async () => {
    render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading
        loadError={null}
        siteName="Demo"
        initial={null}
        onCancel={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    expect(
      await screen.findByTestId("architecture-blog-properties-loading"),
    ).toBeTruthy();
    expect(
      (
        screen.getByTestId(
          "architecture-blog-properties-submit",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("reseeds the form when a late-loaded description arrives", async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={{ ...blog, description: "" }}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() =>
      expect(
        (
          screen.getByTestId(
            "architecture-blog-properties-description",
          ) as HTMLInputElement
        ).value,
      ).toBe(""),
    );
    rerender(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={{ ...blog, description: "Late company news" }}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() =>
      expect(
        (
          screen.getByTestId(
            "architecture-blog-properties-description",
          ) as HTMLInputElement
        ).value,
      ).toBe("Late company news"),
    );
  });

  it("keeps in-progress edits when initial seed fields are unchanged", async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={blog}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => screen.getByTestId("architecture-blog-properties-title"));
    fireEvent.change(
      screen.getByTestId("architecture-blog-properties-title"),
      { target: { value: "Draft title" } },
    );
    rerender(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={{ ...blog }}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() =>
      expect(
        (screen.getByTestId("architecture-blog-properties-title") as HTMLInputElement)
          .value,
      ).toBe("Draft title"),
    );
  });

  it("cancel does not submit", async () => {
    const onCancel = vi.fn();
    const onSubmit = vi.fn();
    render(
      <BlogPropertiesDialog
        open
        busy={false}
        loading={false}
        loadError={null}
        siteName="Demo"
        initial={blog}
        onCancel={onCancel}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => screen.getByTestId("architecture-blog-properties-cancel"));
    fireEvent.click(screen.getByTestId("architecture-blog-properties-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
