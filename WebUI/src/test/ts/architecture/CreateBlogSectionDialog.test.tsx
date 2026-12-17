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
import { CreateBlogSectionDialog } from "../../../main/ts/architecture/CreateBlogSectionDialog";
import * as homeApi from "../../../main/ts/api/home/homeApi";

describe("CreateBlogSectionDialog (#8396)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N =
      {
        message: (key: string) => {
          const at = key.indexOf("@");
          return at >= 0 ? key.slice(at + 1) : key;
        },
      };
    vi.spyOn(homeApi, "fetchBlogListTemplates").mockResolvedValue([
      { id: "tpl-index", name: "Blog Index" },
    ]);
    vi.spyOn(homeApi, "fetchBlogPostTemplates").mockResolvedValue([
      { id: "tpl-post", name: "Blog Post" },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders template pickers and autofills names from the title", async () => {
    const onSubmit = vi.fn();
    render(
      <CreateBlogSectionDialog
        open
        siteName="Demo"
        parentTitle="Home"
        busy={false}
        onCancel={() => undefined}
        onSubmit={onSubmit}
      />,
    );
    expect(await screen.findByRole("dialog")).toBeTruthy();
    await waitFor(() => {
      expect(
        (screen.getByTestId(
          "architecture-create-blog-index-template",
        ) as HTMLSelectElement).value,
      ).toBe("tpl-index");
      expect(
        (screen.getByTestId(
          "architecture-create-blog-post-template",
        ) as HTMLSelectElement).value,
      ).toBe("tpl-post");
    });
    fireEvent.change(screen.getByTestId("architecture-create-blog-title"), {
      target: { value: "Company News" },
    });
    expect(
      (screen.getByTestId("architecture-create-blog-url") as HTMLInputElement)
        .value,
    ).toBe("company-news");
    expect(
      (screen.getByTestId(
        "architecture-create-blog-page-name",
      ) as HTMLInputElement).value,
    ).toBe("company-news.html");
    fireEvent.click(screen.getByTestId("architecture-create-blog-submit"));
    expect(onSubmit).toHaveBeenCalledWith({
      title: "Company News",
      urlName: "company-news",
      pageName: "company-news.html",
      blogIndexTemplateId: "tpl-index",
      blogPostTemplateId: "tpl-post",
    });
  });

  it("links to Design provisioning and disables submit when no templates", async () => {
    vi.spyOn(homeApi, "fetchBlogListTemplates").mockResolvedValue([]);
    vi.spyOn(homeApi, "fetchBlogPostTemplates").mockResolvedValue([]);
    render(
      <CreateBlogSectionDialog
        open
        siteName="Demo"
        parentTitle="Home"
        busy={false}
        onCancel={() => undefined}
        onSubmit={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("architecture-create-blog-no-templates"),
      ).toBeTruthy();
    });
    expect(
      (
        screen.getByTestId(
          "architecture-create-blog-submit",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    const link = screen.getByTestId(
      "architecture-create-blog-open-design",
    ) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toContain(
      "/cm/app/design/templates?blogBase=1",
    );
  });

  it("Escape closes when not busy and busy blocks close", async () => {
    const onCancel = vi.fn();
    const { rerender } = render(
      <CreateBlogSectionDialog
        open
        siteName="Demo"
        parentTitle="Home"
        busy={false}
        onCancel={onCancel}
        onSubmit={() => undefined}
      />,
    );
    await screen.findByRole("dialog");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <CreateBlogSectionDialog
        open
        siteName="Demo"
        parentTitle="Home"
        busy
        onCancel={onCancel}
        onSubmit={() => undefined}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
