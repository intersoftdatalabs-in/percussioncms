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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import { EditorSiteImpactPanel } from "../../../main/ts/editor/EditorSiteImpactPanel";
import type { PageSiteImpact } from "../../../main/ts/editor/editorPageMetadata";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";
import { message } from "../../../main/ts/i18n/message";

const IMPACT: PageSiteImpact = {
  pages: [
    {
      id: "7",
      name: "Home",
      path: "/Sites/Demo/Home",
      site: "Demo",
      status: "Live",
      type: "Page",
    },
  ],
  templates: [{ name: "Base", site: "Demo" }],
};

describe("EditorSiteImpactPanel (#5739)", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows a live loading status then renders pages and templates tables", async () => {
    let resolveLoad: (value: PageSiteImpact) => void = () => undefined;
    const pending = new Promise<PageSiteImpact>((resolve) => {
      resolveLoad = resolve;
    });
    const loadSiteImpact = vi.fn(() => pending);
    render(<EditorSiteImpactPanel itemId="42" loadSiteImpact={loadSiteImpact} />);

    expect(screen.getByTestId("editor-site-impact-heading").textContent).toBe(
      message(EDITOR_MSG.SITE_IMPACT_TITLE),
    );
    const loading = screen.getByTestId("editor-site-impact-loading");
    expect(loading).toHaveAttribute("role", "status");
    expect(loading.textContent).toBe(message(EDITOR_MSG.SITE_IMPACT_LOADING));

    await act(async () => {
      resolveLoad(IMPACT);
    });

    await waitFor(() => {
      expect(screen.getByTestId("editor-site-impact-pages-table")).toBeTruthy();
    });
    expect(loadSiteImpact).toHaveBeenCalledWith("42");
    expect(screen.queryByTestId("editor-site-impact-loading")).toBeNull();
    expect(screen.getByTestId("editor-site-impact-page-row").textContent).toContain(
      "Home",
    );
    expect(screen.getByTestId("editor-site-impact-page-row").textContent).toContain(
      "Demo",
    );
    expect(
      screen.getByTestId("editor-site-impact-templates-table").textContent,
    ).toContain("Base");
  });

  it("renders the explicit empty state and no-templates note when nothing references the page", async () => {
    render(
      <EditorSiteImpactPanel
        itemId="42"
        loadSiteImpact={async () => ({ pages: [], templates: [] })}
      />,
    );
    expect(await screen.findByTestId("editor-site-impact-empty")).toHaveTextContent(
      message(EDITOR_MSG.SITE_IMPACT_EMPTY),
    );
    expect(
      screen.getByTestId("editor-site-impact-templates-empty").textContent,
    ).toBe(message(EDITOR_MSG.SITE_IMPACT_NO_TEMPLATES));
    expect(screen.queryByTestId("editor-site-impact-pages-table")).toBeNull();
    expect(screen.queryByTestId("editor-site-impact-templates-table")).toBeNull();
  });

  it("renders templates without a pages table when only templates reference the page", async () => {
    render(
      <EditorSiteImpactPanel
        itemId="42"
        loadSiteImpact={async () => ({
          pages: [],
          templates: [{ name: "Base", site: "Demo" }],
        })}
      />,
    );
    expect(
      await screen.findByTestId("editor-site-impact-templates-table"),
    ).toBeTruthy();
    expect(screen.queryByTestId("editor-site-impact-pages")).toBeNull();
    expect(screen.queryByTestId("editor-site-impact-empty")).toBeNull();
  });

  it("shows a named error alert with detail and retries the same item", async () => {
    let calls = 0;
    const loadSiteImpact = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("boom");
      }
      return IMPACT;
    });
    render(<EditorSiteImpactPanel itemId="42" loadSiteImpact={loadSiteImpact} />);
    const alert = await screen.findByTestId("editor-site-impact-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert.textContent).toContain(message(EDITOR_MSG.SITE_IMPACT_FAILED));
    expect(alert.textContent).toContain("boom");

    fireEvent.click(screen.getByTestId("editor-retry-site-impact"));
    expect(
      await screen.findByTestId("editor-site-impact-pages-table"),
    ).toBeTruthy();
    expect(screen.queryByTestId("editor-site-impact-error")).toBeNull();
    expect(loadSiteImpact).toHaveBeenCalledTimes(2);
    expect(loadSiteImpact).toHaveBeenLastCalledWith("42");
  });

  it("returns focus to the panel heading after a successful retry (#6786)", async () => {
    let calls = 0;
    render(
      <EditorSiteImpactPanel
        itemId="42"
        loadSiteImpact={async () => {
          calls += 1;
          if (calls === 1) {
            throw new Error("boom");
          }
          return IMPACT;
        }}
      />,
    );
    const retry = await screen.findByTestId("editor-retry-site-impact");
    fireEvent.click(retry);
    await waitFor(() => {
      expect(screen.getByTestId("editor-site-impact-heading")).toHaveFocus();
    });
  });

  it("returns focus to the Retry button when the retried load fails again (#6786)", async () => {
    const loadSiteImpact = vi.fn(async () => {
      throw new Error("still down");
    });
    render(<EditorSiteImpactPanel itemId="42" loadSiteImpact={loadSiteImpact} />);
    const retry = await screen.findByTestId("editor-retry-site-impact");
    fireEvent.click(retry);
    await waitFor(() => {
      expect(screen.getByTestId("editor-site-impact-error")).toBeTruthy();
      expect(screen.getByTestId("editor-retry-site-impact")).toHaveFocus();
    });
  });

  it("silently ignores a terminal session redirect and clears loading", async () => {
    render(
      <EditorSiteImpactPanel
        itemId="42"
        loadSiteImpact={async () => {
          throw new SessionRedirectError();
        }}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("editor-site-impact-loading")).toBeNull();
    });
    expect(screen.queryByTestId("editor-site-impact-error")).toBeNull();
  });
});
