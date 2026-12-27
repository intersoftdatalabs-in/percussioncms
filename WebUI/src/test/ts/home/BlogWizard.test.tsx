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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlogWizard } from "../../../main/ts/home/create/BlogWizard";
import * as homeApi from "../../../main/ts/api/home/homeApi";
import { SessionRedirectError } from "../../../main/ts/api/client";
import type { BlogSummary } from "../../../main/ts/api/home/types";

vi.mock("../../../main/ts/api/home/homeApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/home/homeApi")>();
  return {
    ...actual,
    fetchAllBlogs: vi.fn(),
    createPageAndItem: vi.fn(),
    formatApiError: vi.fn((_e: unknown, fallback: string) => fallback),
  };
});

const DEMO_BLOG: BlogSummary = {
  title: "Demo Blog",
  folderPath: "/Sites/Demo/blog",
  templateId: "tmpl-post",
  site: "Demo",
};

const SECOND_BLOG: BlogSummary = {
  title: "News",
  folderPath: "/Sites/Demo/news",
  templateId: "tmpl-news",
  site: "Demo",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("BlogWizard (#9278)", () => {
  beforeEach(() => {
    vi.mocked(homeApi.fetchAllBlogs).mockResolvedValue([DEMO_BLOG]);
    vi.mocked(homeApi.createPageAndItem).mockResolvedValue({
      path: "/Sites/Demo/blog/my-post.html",
      itemId: "101",
    });
    vi.mocked(homeApi.formatApiError).mockImplementation(
      (_e: unknown, fallback: string) => fallback,
    );
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function renderReady() {
    const onBack = vi.fn();
    const openCreated = vi.fn().mockResolvedValue(true);
    render(<BlogWizard onBack={onBack} openCreated={openCreated} />);
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard")).toBeTruthy();
    });
    return { onBack, openCreated };
  }

  it("shows the loading state while blogs are in flight", () => {
    const pending = deferred<BlogSummary[]>();
    vi.mocked(homeApi.fetchAllBlogs).mockReturnValue(pending.promise);
    render(<BlogWizard onBack={() => undefined} />);
    expect(screen.getByTestId("blog-wizard-loading").textContent).toBe("Loading");
    expect(screen.queryByTestId("blog-wizard")).toBeNull();
  });

  it("shows the empty state with a working back action when no blogs exist", async () => {
    vi.mocked(homeApi.fetchAllBlogs).mockResolvedValue([]);
    const onBack = vi.fn();
    render(<BlogWizard onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("blog-wizard-empty").textContent).toContain(
      "No blogs are configured.",
    );
    expect(screen.queryByTestId("blog-wizard-error")).toBeNull();
    expect(screen.queryByTestId("blog-wizard-retry")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("shows the fetch error with a retry when loading blogs fails (#9288)", async () => {
    vi.mocked(homeApi.formatApiError).mockImplementation(
      (e: unknown, fallback: string) =>
        e instanceof Error && e.message ? e.message : fallback,
    );
    vi.mocked(homeApi.fetchAllBlogs)
      .mockRejectedValueOnce(new Error("Could not load blogs (500)"))
      .mockResolvedValueOnce([]);
    render(<BlogWizard onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-error").textContent).toBe(
        "Could not load blogs (500)",
      );
    });
    expect(screen.getByTestId("blog-wizard-empty").textContent).not.toContain(
      "No blogs are configured.",
    );
    expect(screen.getByTestId("blog-wizard-retry")).toBeTruthy();

    fireEvent.click(screen.getByTestId("blog-wizard-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-empty").textContent).toContain(
        "No blogs are configured.",
      );
    });
    expect(screen.queryByTestId("blog-wizard-error")).toBeNull();
    expect(homeApi.fetchAllBlogs).toHaveBeenCalledTimes(2);
  });

  it("stays silent (no inline error or retry) on a session-redirect fetch failure (#9288)", async () => {
    vi.mocked(homeApi.fetchAllBlogs).mockRejectedValueOnce(
      new SessionRedirectError(),
    );
    render(<BlogWizard onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("blog-wizard-error")).toBeNull();
    expect(screen.queryByTestId("blog-wizard-retry")).toBeNull();
  });

  it("auto-selects the only blog, disables the picker, and autofills the file name from the title", async () => {
    await renderReady();
    const select = screen.getByTestId("blog-wizard-blog") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.options[1].text).toBe("Demo / Demo Blog");

    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "My First Post" },
    });
    expect(
      (screen.getByTestId("blog-wizard-filename") as HTMLInputElement).value,
    ).toBe("my-first-post.html");
  });

  it("stops autofilling after the user edits the file name manually", async () => {
    await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "First Title" },
    });
    fireEvent.change(screen.getByTestId("blog-wizard-filename"), {
      target: { value: "custom-name.html" },
    });
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "Changed Title" },
    });
    expect(
      (screen.getByTestId("blog-wizard-filename") as HTMLInputElement).value,
    ).toBe("custom-name.html");
  });

  it("creates the page with the selected blog template/folder and opens the editor", async () => {
    const { onBack, openCreated } = await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "My Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));

    await waitFor(() => {
      expect(openCreated).toHaveBeenCalledTimes(1);
    });
    expect(homeApi.createPageAndItem).toHaveBeenCalledWith({
      name: "my-post.html",
      title: "My Post",
      linkTitle: "My Post",
      templateId: "tmpl-post",
      folderPath: "/Sites/Demo/blog",
    });
    expect(openCreated).toHaveBeenCalledWith({
      id: "101",
      path: "/Sites/Demo/blog/my-post.html",
    });
    expect(screen.queryByTestId("blog-wizard-error")).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("uses the operator's blog choice when several blogs exist", async () => {
    vi.mocked(homeApi.fetchAllBlogs).mockResolvedValue([DEMO_BLOG, SECOND_BLOG]);
    const { openCreated } = await renderReady();
    const select = screen.getByTestId("blog-wizard-blog") as HTMLSelectElement;
    expect(select.disabled).toBe(false);
    expect(select.options[0].text).toBe("Select");

    fireEvent.change(select, { target: { value: select.options[2].value } });
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "News Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));

    await waitFor(() => {
      expect(openCreated).toHaveBeenCalledTimes(1);
    });
    expect(homeApi.createPageAndItem).toHaveBeenCalledWith(
      expect.objectContaining({
        templateId: "tmpl-news",
        folderPath: "/Sites/Demo/news",
      }),
    );
  });

  it("rejects submission without a title or file name", async () => {
    await renderReady();
    fireEvent.submit(screen.getByTestId("blog-wizard"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-error").textContent).toBe(
        "Create Validation",
      );
    });
    expect(homeApi.createPageAndItem).not.toHaveBeenCalled();
  });

  it("rejects over-long file names before creating", async () => {
    await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "Post" },
    });
    fireEvent.change(screen.getByTestId("blog-wizard-filename"), {
      target: { value: `${"a".repeat(252)}.html` },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-error").textContent).toBe(
        "File Name Too Long",
      );
    });
    expect(homeApi.createPageAndItem).not.toHaveBeenCalled();
  });

  it("surfaces the generic error when the selected blog lacks template or folder", async () => {
    vi.mocked(homeApi.fetchAllBlogs).mockResolvedValue([
      { title: "Broken", folderPath: "", templateId: "" },
    ]);
    await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-error").textContent).toBe("Error");
    });
    expect(homeApi.createPageAndItem).not.toHaveBeenCalled();
  });

  it("reports when the created page's editor could not be opened", async () => {
    const openCreated = vi.fn().mockResolvedValue(false);
    render(<BlogWizard onBack={() => undefined} openCreated={openCreated} />);
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "My Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-error").textContent).toBe(
        "The page was created but the editor could not open.",
      );
    });
    expect(homeApi.createPageAndItem).toHaveBeenCalledTimes(1);
  });

  it("shows the not-authorized fallback when creation fails and re-enables submit", async () => {
    vi.mocked(homeApi.createPageAndItem).mockRejectedValue(new Error("denied"));
    await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "My Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));
    await waitFor(() => {
      expect(screen.getByTestId("blog-wizard-error").textContent).toBe(
        "Create Not Authorized",
      );
    });
    expect(
      (screen.getByTestId("blog-wizard-submit") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("disables submit while creation is in flight", async () => {
    const pending = deferred<{ path: string; itemId: string }>();
    vi.mocked(homeApi.createPageAndItem).mockReturnValue(pending.promise);
    const { openCreated } = await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "My Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));

    await waitFor(() => {
      expect(
        (screen.getByTestId("blog-wizard-submit") as HTMLButtonElement).disabled,
      ).toBe(true);
    });

    pending.resolve({ path: "/Sites/Demo/blog/my-post.html", itemId: "101" });
    await waitFor(() => {
      expect(openCreated).toHaveBeenCalledTimes(1);
    });
    expect(
      (screen.getByTestId("blog-wizard-submit") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("swallows session-redirect failures on submit without an inline error", async () => {
    vi.mocked(homeApi.createPageAndItem).mockRejectedValue(
      new SessionRedirectError(),
    );
    await renderReady();
    fireEvent.change(screen.getByTestId("blog-wizard-title"), {
      target: { value: "My Post" },
    });
    fireEvent.submit(screen.getByTestId("blog-wizard"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("blog-wizard-submit") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.queryByTestId("blog-wizard-error")).toBeNull();
  });

  it("calls onBack from the form's back button", async () => {
    const { onBack } = await renderReady();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
