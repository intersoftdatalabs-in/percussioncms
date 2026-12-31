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
import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PageTemplateUsageResult } from "../../../main/ts/api/design/pageTemplateUsageApi";
import { PageTemplateUsagePanel } from "../../../main/ts/design/PageTemplateUsagePanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

function pageResult(
  overrides?: Partial<PageTemplateUsageResult>,
): PageTemplateUsageResult {
  return {
    totalCount: 12,
    startIndex: 1,
    pages: [
      { id: "101-1-901", name: "Grade School Home", path: "/Sites/GradeSchool/Home" },
      { id: "101-1-902", name: "About", path: "/Sites/GradeSchool/About" },
    ],
    ...overrides,
  };
}

describe("PageTemplateUsagePanel (#9709)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed and never calls the loader", () => {
    const loadPages = vi.fn(async () => pageResult());
    render(
      <PageTemplateUsagePanel
        open={false}
        templateId="101-1-55"
        onClose={vi.fn()}
        loadPages={loadPages}
      />,
    );
    expect(screen.queryByTestId("design-layout-usage-panel")).toBeNull();
    expect(loadPages).not.toHaveBeenCalled();
  });

  it("loads the first page and links rows into Active Assembly", async () => {
    const loadPages = vi.fn(async () => pageResult());
    render(
      <PageTemplateUsagePanel
        open
        templateId="101-1-55"
        templateLabel="Homepage Layout"
        onClose={vi.fn()}
        loadPages={loadPages}
      />,
    );
    expect(
      await screen.findByTestId("design-layout-usage-count"),
    ).toHaveTextContent(
      DESIGN_MSG.PT_USAGE_COUNT.split("{0}").join("12"),
    );
    expect(loadPages).toHaveBeenCalledWith("101-1-55", {
      startIndex: 1,
      maxResults: 10,
      sortColumn: "name",
      sortOrder: "asc",
    });
    const links = screen.getAllByTestId("design-layout-usage-page-link");
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute("href")).toContain("entry=assembly");
    expect(links[0].getAttribute("href")).toContain("contentId=901");
    expect(links[0]).toHaveTextContent("Grade School Home");
    expect(screen.getByText("/Sites/GradeSchool/Home")).toBeTruthy();
  });

  it("shows the empty state when no page uses the template", async () => {
    const loadPages = vi.fn(async () =>
      pageResult({ totalCount: 0, pages: [] }),
    );
    render(
      <PageTemplateUsagePanel
        open
        templateId="101-1-55"
        onClose={vi.fn()}
        loadPages={loadPages}
      />,
    );
    expect(
      await screen.findByTestId("design-layout-usage-empty"),
    ).toHaveTextContent(DESIGN_MSG.PT_USAGE_EMPTY);
    expect(screen.queryByTestId("design-layout-usage-next")).toBeNull();
  });

  it("shows the error state and Retry reloads the same page", async () => {
    const loadPages = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(pageResult());
    render(
      <PageTemplateUsagePanel
        open
        templateId="101-1-55"
        onClose={vi.fn()}
        loadPages={loadPages}
      />,
    );
    expect(await screen.findByTestId("design-layout-usage-error")).toBeTruthy();
    fireEvent.click(screen.getByTestId("design-layout-usage-retry"));
    expect(
      await screen.findByTestId("design-layout-usage-count"),
    ).toBeTruthy();
    expect(loadPages).toHaveBeenCalledTimes(2);
    expect(loadPages).toHaveBeenLastCalledWith(
      "101-1-55",
      expect.objectContaining({ startIndex: 1 }),
    );
  });

  it("paginates with Next/Prev using startIndex offsets", async () => {
    const loadPages = vi.fn(
      async (_id: string, params: { startIndex?: number }) => {
        const start = params.startIndex ?? 1;
        return pageResult({
          startIndex: start,
          pages: [
            {
              id: `101-1-${900 + start}`,
              name: `Page at ${start}`,
              path: `/Sites/P${start}`,
            },
          ],
        });
      },
    );
    render(
      <PageTemplateUsagePanel
        open
        templateId="101-1-55"
        onClose={vi.fn()}
        loadPages={loadPages}
        pageSize={10}
      />,
    );
    expect(await screen.findByText("Page at 1")).toBeTruthy();
    expect(screen.getByTestId("design-layout-usage-prev")).toBeDisabled();
    fireEvent.click(screen.getByTestId("design-layout-usage-next"));
    expect(await screen.findByText("Page at 11")).toBeTruthy();
    expect(loadPages).toHaveBeenLastCalledWith(
      "101-1-55",
      expect.objectContaining({ startIndex: 11, maxResults: 10 }),
    );
    expect(screen.getByTestId("design-layout-usage-prev")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("design-layout-usage-prev"));
    await waitFor(() =>
      expect(screen.getByText("Page at 1")).toBeTruthy(),
    );
  });

  it("closes on the close button and on Escape when idle", async () => {
    const onClose = vi.fn();
    const loadPages = vi.fn(async () => pageResult());
    render(
      <PageTemplateUsagePanel
        open
        templateId="101-1-55"
        onClose={onClose}
        loadPages={loadPages}
      />,
    );
    await screen.findByTestId("design-layout-usage-count");
    fireEvent.click(screen.getByTestId("design-layout-usage-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("moves initial focus into the dialog (Close button) once loading settles", async () => {
    const loadPages = vi.fn(async () => pageResult());
    render(
      <PageTemplateUsagePanel
        open
        templateId="101-1-55"
        onClose={vi.fn()}
        loadPages={loadPages}
      />,
    );
    await screen.findByTestId("design-layout-usage-count");
    expect(screen.getByTestId("design-layout-usage-close")).toHaveFocus();
  });

  it("cycles Tab/Shift+Tab within the dialog and never reaches the background", async () => {
    const loadPages = vi.fn(async () => pageResult());
    render(
      <>
        <button type="button" data-testid="background-save">
          background Save
        </button>
        <PageTemplateUsagePanel
          open
          templateId="101-1-55"
          onClose={vi.fn()}
          loadPages={loadPages}
        />
      </>,
    );
    await screen.findByTestId("design-layout-usage-count");
    const dialog = screen.getByTestId("design-layout-usage-panel");
    const background = screen.getByTestId("background-save");

    // Tab from the last control (Next) wraps to the first (Close),
    // instead of reaching the enabled background control behind the
    // aria-modal dialog.
    screen.getByTestId("design-layout-usage-next").focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(screen.getByTestId("design-layout-usage-close")).toHaveFocus();
    expect(background).not.toHaveFocus();

    // Shift+Tab from the first control wraps to the last (Next).
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByTestId("design-layout-usage-next")).toHaveFocus();
    expect(background).not.toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("pulls focus into the dialog when the async page load settles", async () => {
    let resolveLoad!: (result: PageTemplateUsageResult) => void;
    const loadPages = vi.fn(
      () =>
        new Promise<PageTemplateUsageResult>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    render(
      <>
        <button type="button" data-testid="background-opener">
          Usage
        </button>
        <PageTemplateUsagePanel
          open
          templateId="101-1-55"
          onClose={vi.fn()}
          loadPages={loadPages}
        />
      </>,
    );
    // While loading, the close control is disabled so the trap has
    // nothing to focus and focus remains on the background opener.
    screen.getByTestId("background-opener").focus();
    resolveLoad(pageResult());
    expect(
      await screen.findByTestId("design-layout-usage-count"),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId("design-layout-usage-close")).toHaveFocus(),
    );
  });

  it("restores focus to the opener on Escape close", async () => {
    const loadPages = vi.fn(async () => pageResult());
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            data-testid="usage-opener"
            onClick={() => setOpen(true)}
          >
            Usage
          </button>
          <PageTemplateUsagePanel
            open={open}
            templateId="101-1-55"
            onClose={() => setOpen(false)}
            loadPages={loadPages}
          />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByTestId("usage-opener");
    opener.focus();
    fireEvent.click(opener);
    await screen.findByTestId("design-layout-usage-count");
    expect(screen.getByTestId("design-layout-usage-close")).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("design-layout-usage-panel")).toBeNull();
    expect(opener).toHaveFocus();
  });
});
