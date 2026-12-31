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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AssemblyCompareHost,
  defaultRevisionPair,
  draftPublishedPreset,
  publishedRevisionId,
  resolveComparePreviewHref,
  revisionBadges,
  revisionIds,
} from "../../../main/ts/assembly/AssemblyCompareHost";
import type { AssemblyRevisionCompare } from "../../../main/ts/api/contentExplorer/assemblyCompareApi";
import type { ItemRevisionsSummary } from "../../../main/ts/api/contentExplorer/itemRevisionsApi";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";

const TEMPLATES: MenuAction[] = [
  {
    name: "rffPgGeneric",
    label: "Generic Page",
    url: "../assembler/render?sys_template=7",
    sortRank: 0,
    menuType: "MENUITEM",
  },
];

function summary(
  revisions: number[],
  current: number = revisions[revisions.length - 1] ?? 0,
  published: number = 0,
): ItemRevisionsSummary {
  return {
    restorable: true,
    currentRevision: current,
    publishedRevision: published,
    revisions: revisions.map((revId) => ({
      revId,
      lastModifiedDate: "2026-12-01T00:00:00Z",
      lastModifier: "editor",
      status: "Draft",
    })),
    comments: [],
  };
}

function comparePayload(rev1: number, rev2: number): AssemblyRevisionCompare {
  return {
    contentId: 42,
    templateId: 7,
    rev1,
    rev2,
    leftPreviewUrl: `/Rhythmyx/assembler/render?sys_contentid=42&sys_template=7&sys_revision=${rev1}`,
    rightPreviewUrl: `/Rhythmyx/assembler/render?sys_contentid=42&sys_template=7&sys_revision=${rev2}`,
    fields: [
      {
        name: "sys_title",
        label: "sys_title",
        leftValue: "Title one",
        rightValue: "Title two",
        changed: true,
      },
      {
        name: "body",
        label: "body",
        leftValue: "same",
        rightValue: "same",
        changed: false,
      },
    ],
    slots: [
      {
        slotId: 5,
        name: "main",
        label: "Main",
        changed: true,
        leftItems: [
          { contentId: 201, name: "Snippet 201", templateId: 9, sortRank: 1 },
          { contentId: 202, name: "Snippet 202", templateId: 9, sortRank: 2 },
        ],
        rightItems: [
          { contentId: 202, name: "Snippet 202", templateId: 9, sortRank: 1 },
          { contentId: 203, name: "Snippet 203", templateId: 9, sortRank: 2 },
        ],
        added: [203],
        removed: [201],
        moved: [202],
        retemplated: [],
      },
    ],
  };
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyCompareHost> = {},
): void {
  render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyCompareHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AssemblyCompareHost", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("asks for an item when contentId is missing", () => {
    renderHost("");
    expect(screen.getByTestId("assembly-compare-error").textContent).toMatch(
      /content item/i,
    );
  });

  it("compares the default revision pair once templates and revisions load", async () => {
    const loadTemplates = vi.fn().mockResolvedValue(TEMPLATES);
    const loadRevisions = vi.fn().mockResolvedValue(summary([1, 2, 3]));
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("?contentId=42&mode=compare", {
      loadTemplates,
      loadRevisions,
      loadCompare,
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    // current revision 3 on the right, next older revision 2 on the left
    expect(loadCompare).toHaveBeenCalledWith(42, 7, 2, 3);
    expect(
      screen.getByTestId("assembly-compare-field-sys_title").getAttribute("data-changed"),
    ).toBe("true");
    expect(
      screen.getByTestId("assembly-compare-field-body").getAttribute("data-changed"),
    ).toBe("false");
    // #8732: migrated to SimpleCatalogTable — field name stays a row header.
    const fieldHead = screen
      .getByTestId("assembly-compare-field-sys_title")
      .querySelector("th");
    expect(fieldHead?.getAttribute("scope")).toBe("row");
    expect(fieldHead?.getAttribute("title")).toBe("sys_title");
  });

  it("honors requested rev1 and rev2 from the deep link", async () => {
    const loadTemplates = vi.fn().mockResolvedValue(TEMPLATES);
    const loadRevisions = vi.fn().mockResolvedValue(summary([1, 2, 3]));
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("?contentId=42&mode=compare&rev1=1&rev2=3", {
      loadTemplates,
      loadRevisions,
      loadCompare,
    });

    await waitFor(() => {
      expect(loadCompare).toHaveBeenCalledWith(42, 7, 1, 3);
    });
  });

  it("shows changed fields only when the toggle is checked", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-field-body")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-compare-changed-only"));
    expect(screen.queryByTestId("assembly-compare-field-body")).toBeNull();
    expect(screen.getByTestId("assembly-compare-field-sys_title")).toBeTruthy();
  });

  it("shows added, removed, and moved snippets in the slots tab", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-compare-tab-slots"));
    const slot = screen.getByTestId("assembly-compare-slot-5");
    expect(slot.getAttribute("data-changed")).toBe("true");
    expect(
      screen
        .getByTestId("assembly-compare-slot-5-right-item-203")
        .getAttribute("data-flagged"),
    ).toBe("true");
    expect(
      screen
        .getByTestId("assembly-compare-slot-5-left-item-201")
        .getAttribute("data-flagged"),
    ).toBe("true");
  });

  it("renders both revision previews on the rendered tab", async () => {
    renderHost("?contentId=42&mode=compare&rev1=1&rev2=2", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-compare-tab-rendered"));
    const left = screen.getByTestId("assembly-compare-frame-left");
    const right = screen.getByTestId("assembly-compare-frame-right");
    expect(left.getAttribute("src")).toContain("sys_revision=1");
    expect(right.getAttribute("src")).toContain("sys_revision=2");
  });

  it("sizes both rendered preview panes identically with the viewport preset (#9710)", async () => {
    renderHost("?contentId=42&mode=compare&rev1=1&rev2=2", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-compare-tab-rendered"));
    const bar = screen.getByTestId("assembly-compare-viewport-bar");
    expect(bar.querySelectorAll('[role="radio"]').length).toBe(4);
    const left = screen.getByTestId("assembly-compare-frame-left");
    const right = screen.getByTestId("assembly-compare-frame-right");
    // Desktop preset by default: 1280x800 on both frames.
    expect(left.getAttribute("data-viewport-width")).toBe("1280");
    expect(right.getAttribute("data-viewport-width")).toBe("1280");
    expect(left.getAttribute("data-viewport-height")).toBe("800");
    expect((left as HTMLIFrameElement).style.width).toBe("1280px");

    fireEvent.click(screen.getByTestId("assembly-compare-viewport-tablet"));
    expect(screen.getByTestId("assembly-compare-viewport-tablet").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(left.getAttribute("data-viewport-width")).toBe("768");
    expect(right.getAttribute("data-viewport-width")).toBe("768");
    expect(left.getAttribute("data-viewport-height")).toBe("1024");

    fireEvent.click(screen.getByTestId("assembly-compare-viewport-mobile"));
    expect(left.getAttribute("data-viewport-width")).toBe("375");
    expect(right.getAttribute("data-viewport-width")).toBe("375");
    expect(left.getAttribute("data-viewport-height")).toBe("812");

    fireEvent.click(screen.getByTestId("assembly-compare-viewport-custom"));
    const input = screen.getByTestId("assembly-compare-viewport-custom-width");
    fireEvent.change(input, { target: { value: "900" } });
    expect(left.getAttribute("data-viewport-width")).toBe("900");
    expect(right.getAttribute("data-viewport-width")).toBe("900");
    expect(left.getAttribute("data-viewport-height")).toBe("");

    // An invalid custom width keeps the last valid frame width and alerts.
    fireEvent.change(input, { target: { value: "12" } });
    expect(screen.getByTestId("assembly-compare-viewport-invalid")).toBeTruthy();
    expect(left.getAttribute("data-viewport-width")).toBe("900");
    expect(right.getAttribute("data-viewport-width")).toBe("900");
    expect(screen.getByTestId("assembly-compare-rendered-frames").getAttribute("data-viewport-width")).toBe(
      "900",
    );
  });

  it("renders inline token diff safely and toggles back to raw strings (#9710)", async () => {
    const payload = comparePayload(1, 2);
    payload.fields = [
      {
        name: "sys_title",
        label: "sys_title",
        leftValue: "Title <b>one</b>",
        rightValue: "Title <img src=x onerror=alert(1)> two",
        changed: true,
      },
      {
        name: "body",
        label: "body",
        leftValue: "same",
        rightValue: "same",
        changed: false,
      },
    ];
    renderHost("?contentId=42&mode=compare&rev1=1&rev2=2", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn(() => Promise.resolve(payload)),
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    const left = screen.getByTestId("assembly-compare-field-sys_title-left");
    const right = screen.getByTestId("assembly-compare-field-sys_title-right");
    expect(left.getAttribute("data-diff-mode")).toBe("diff");
    expect(left.querySelectorAll("del").length).toBeGreaterThan(0);
    expect(right.querySelectorAll("ins").length).toBeGreaterThan(0);
    // Markup in the field value stays inert text: no injected elements.
    expect(left.querySelector("b")).toBeNull();
    expect(right.querySelector("img")).toBeNull();
    expect(left.textContent).toBe("Title <b>one</b>");
    expect(right.textContent).toBe("Title <img src=x onerror=alert(1)> two");
    // Unchanged rows stay raw even in diff mode.
    expect(screen.getByTestId("assembly-compare-field-body-left").getAttribute("data-diff-mode")).toBe(
      "raw",
    );
    expect(screen.getByTestId("assembly-compare-field-body-left").querySelectorAll("del").length).toBe(
      0,
    );

    fireEvent.click(screen.getByTestId("assembly-compare-value-mode-raw"));
    expect(screen.getByTestId("assembly-compare-field-sys_title-left").getAttribute("data-diff-mode")).toBe(
      "raw",
    );
    expect(screen.getByTestId("assembly-compare-field-sys_title-left").querySelectorAll("del").length).toBe(
      0,
    );
    expect(screen.getByTestId("assembly-compare-field-sys_title-right").querySelectorAll("ins").length).toBe(
      0,
    );
    expect(screen.getByTestId("assembly-compare-field-sys_title-right").textContent).toBe(
      "Title <img src=x onerror=alert(1)> two",
    );

    fireEvent.click(screen.getByTestId("assembly-compare-value-mode-diff"));
    expect(screen.getByTestId("assembly-compare-field-sys_title-right").querySelectorAll("ins").length).toBeGreaterThan(
      0,
    );
  });

  it("keeps a compare failure in the view instead of showing a diff", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn().mockRejectedValue(new Error("403 forbidden")),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-compare-error")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-compare-compare-error").textContent).toMatch(
      /403 forbidden/,
    );
    expect(screen.queryByTestId("assembly-compare-fields")).toBeNull();
  });

  it("reports a template mismatch instead of silently switching templates", async () => {
    renderHost("?contentId=42&mode=compare&templateId=99", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-error").textContent).toMatch(
        /not in the available list/i,
      );
    });
  });

  it("does not compare a single-revision item", async () => {
    const loadCompare = vi.fn();
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1])),
      loadCompare,
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-error").textContent).toMatch(
        /fewer than two revisions/i,
      );
    });
    expect(loadCompare).not.toHaveBeenCalled();
  });

  it("swaps the revisions", async () => {
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("?contentId=42&mode=compare&rev1=1&rev2=2", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare,
    });

    await waitFor(() => {
      expect(loadCompare).toHaveBeenCalledWith(42, 7, 1, 2);
    });
    fireEvent.click(screen.getByTestId("assembly-compare-swap"));
    await waitFor(() => {
      expect(loadCompare).toHaveBeenCalledWith(42, 7, 2, 1);
    });
  });

  it("one-click preset compares published (left) vs. draft (right) and badges the panes", async () => {
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2, 3], 3, 2)),
      loadCompare,
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    const preset = screen.getByTestId(
      "assembly-compare-preset-draft-published",
    ) as HTMLButtonElement;
    expect(preset.disabled).toBe(false);
    expect(screen.queryByTestId("assembly-compare-preset-reason")).toBeNull();
    // Move off the preset pair first so the click proves the preset sets both.
    fireEvent.change(screen.getByTestId("assembly-compare-rev1"), {
      target: { value: "1" },
    });
    await waitFor(() => {
      expect(loadCompare).toHaveBeenLastCalledWith(42, 7, 1, 3);
    });
    fireEvent.click(preset);
    await waitFor(() => {
      expect(loadCompare).toHaveBeenLastCalledWith(42, 7, 2, 3);
    });
    expect(
      screen.getByTestId("assembly-compare-rev1-badge-published"),
    ).toBeTruthy();
    expect(screen.queryByTestId("assembly-compare-rev1-badge-draft")).toBeNull();
    expect(screen.getByTestId("assembly-compare-rev2-badge-draft")).toBeTruthy();
    expect(screen.queryByTestId("assembly-compare-rev2-badge-published")).toBeNull();
    expect(
      screen.getByTestId("assembly-compare-field-rev1-badge-published"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("assembly-compare-field-rev2-badge-draft"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-compare-tab-slots"));
    expect(
      screen.getByTestId("assembly-compare-slot-5-rev1-badge-published"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("assembly-compare-slot-5-rev2-badge-draft"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-compare-tab-rendered"));
    expect(
      screen.getByTestId("assembly-compare-frame-rev1-badge-published"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("assembly-compare-frame-rev2-badge-draft"),
    ).toBeTruthy();
  });

  it("disables the preset with an inline reason when the item was never published", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2], 2, 0)),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-preset-reason")).toBeTruthy();
    });
    const preset = screen.getByTestId(
      "assembly-compare-preset-draft-published",
    ) as HTMLButtonElement;
    expect(preset.disabled).toBe(true);
    expect(preset.getAttribute("aria-describedby")).toBe(
      "assembly-compare-preset-reason",
    );
    expect(
      screen.getByTestId("assembly-compare-preset-reason").textContent,
    ).toMatch(/never been published/i);
    expect(screen.queryByTestId("assembly-compare-rev1-badge-published")).toBeNull();
    expect(screen.queryByTestId("assembly-compare-rev2-badge-published")).toBeNull();
    expect(screen.getByTestId("assembly-compare-rev2-badge-draft")).toBeTruthy();
  });

  it("disables the preset with an inline reason when only one revision exists", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1], 1, 1)),
      loadCompare: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-preset-reason")).toBeTruthy();
    });
    const preset = screen.getByTestId(
      "assembly-compare-preset-draft-published",
    ) as HTMLButtonElement;
    expect(preset.disabled).toBe(true);
    expect(
      screen.getByTestId("assembly-compare-preset-reason").textContent,
    ).toMatch(/fewer than two revisions/i);
  });

  it("disables the preset when draft and published are the same revision and badges both", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2], 2, 2)),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    const preset = screen.getByTestId(
      "assembly-compare-preset-draft-published",
    ) as HTMLButtonElement;
    expect(preset.disabled).toBe(true);
    expect(
      screen.getByTestId("assembly-compare-preset-reason").textContent,
    ).toMatch(/same revision/i);
    expect(screen.getByTestId("assembly-compare-rev2-badge-draft")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-compare-rev2-badge-published"),
    ).toBeTruthy();
    expect(screen.queryByTestId("assembly-compare-rev1-badge-draft")).toBeNull();
    expect(
      screen.queryByTestId("assembly-compare-rev1-badge-published"),
    ).toBeNull();
  });

  it("disables the preset when the published revision is not in the revision history", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2], 2, 9)),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-preset-reason")).toBeTruthy();
    });
    expect(
      (screen.getByTestId(
        "assembly-compare-preset-draft-published",
      ) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      screen.getByTestId("assembly-compare-preset-reason").textContent,
    ).toMatch(/revision history/i);
  });
});

describe("compare revision helpers", () => {
  it("lists revision ids newest first without duplicates", () => {
    expect(revisionIds(summary([2, 1, 2]))).toEqual([2, 1]);
  });

  it("has no pair when the item has fewer than two revisions", () => {
    expect(defaultRevisionPair(summary([1]), null, null)).toEqual({
      rev1: null,
      rev2: null,
    });
    expect(defaultRevisionPair(summary([1]), 1, 1)).toEqual({
      rev1: null,
      rev2: null,
    });
  });

  it("never compares a revision with itself when only rev1 is requested", () => {
    expect(defaultRevisionPair(summary([1, 2, 3], 3), 3, null)).toEqual({
      rev1: 3,
      rev2: 2,
    });
  });

  it("prefers the current revision on the right and the next older on the left", () => {
    expect(defaultRevisionPair(summary([1, 2, 3], 2), null, null)).toEqual({
      rev1: 1,
      rev2: 2,
    });
  });

  it("resolves the published revision and draft/published badges", () => {
    const s = summary([1, 2, 3], 3, 2);
    expect(publishedRevisionId(s)).toBe(2);
    expect(publishedRevisionId(summary([1, 2], 2, 0))).toBeNull();
    expect(publishedRevisionId(summary([1, 2], 2, 9))).toBeNull();
    expect(revisionBadges(s, 2)).toEqual({ draft: false, published: true });
    expect(revisionBadges(s, 3)).toEqual({ draft: true, published: false });
    expect(revisionBadges(s, 1)).toEqual({ draft: false, published: false });
    expect(revisionBadges(null, 2)).toEqual({ draft: false, published: false });
  });

  it("builds the draft-vs-published preset or an inline reason", () => {
    expect(draftPublishedPreset(summary([1, 2, 3], 3, 2))).toEqual({
      enabled: true,
      rev1: 2,
      rev2: 3,
      reasonKey: null,
    });
    expect(draftPublishedPreset(summary([1], 1, 1)).enabled).toBe(false);
    expect(draftPublishedPreset(summary([1, 2], 2, 0)).reasonKey).toMatch(
      /never been published/i,
    );
    expect(draftPublishedPreset(summary([1, 2], 2, 2)).reasonKey).toMatch(
      /same revision/i,
    );
    expect(draftPublishedPreset(summary([1, 2], 2, 9)).reasonKey).toMatch(
      /revision history/i,
    );
    expect(draftPublishedPreset(null)).toEqual({
      enabled: false,
      rev1: null,
      rev2: null,
      reasonKey: null,
    });
  });

  it("keeps requested revisions that exist and ignores ones that do not", () => {
    expect(defaultRevisionPair(summary([1, 2]), 1, 9)).toEqual({
      rev1: 1,
      rev2: 2,
    });
  });

  it("resolves preview URLs and rejects non-assembler targets", () => {
    expect(
      resolveComparePreviewHref("/Rhythmyx/assembler/render?sys_revision=1"),
    ).toContain("/assembler/render");
    expect(resolveComparePreviewHref("/cm/app/not-a-preview")).toBeNull();
    expect(resolveComparePreviewHref("")).toBeNull();
  });

  it("rejects foreign, protocol-relative, and query-only preview URLs", () => {
    expect(
      resolveComparePreviewHref("https://evil.example/assembler/render"),
    ).toBeNull();
    expect(
      resolveComparePreviewHref("//evil.example/assembler/render"),
    ).toBeNull();
    expect(
      resolveComparePreviewHref("/cm/app/page?next=/assembler/render"),
    ).toBeNull();
    expect(
      resolveComparePreviewHref("https://evil.example/assembler/render#x"),
    ).toBeNull();
    const sameOrigin = `${window.location.origin}/assembler/render?sys_revision=1`;
    expect(resolveComparePreviewHref(sameOrigin)).toBe(sameOrigin);
  });

  it("clears the diff when a picker is set back to blank", async () => {
    renderHost("?contentId=42&mode=compare", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn((id, template, rev1, rev2) =>
        Promise.resolve(comparePayload(rev1, rev2)),
      ),
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("assembly-compare-template"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-compare-fields")).toBeNull();
    });
  });

  it("keeps a template error when only a revision changes", async () => {
    renderHost("?contentId=42&mode=compare&templateId=99", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare: vi.fn(),
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-error").textContent).toMatch(
        /not in the available list/i,
      );
    });
    fireEvent.change(screen.getByTestId("assembly-compare-template"), {
      target: { value: "7" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-compare-error")).toBeNull();
    });
  });

  it("clears a template mismatch once a valid template is selected", async () => {
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("?contentId=42&mode=compare&templateId=99", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-error").textContent).toMatch(
        /not in the available list/i,
      );
    });
    fireEvent.change(screen.getByTestId("assembly-compare-template"), {
      target: { value: "7" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-compare-error")).toBeNull();
    });
    expect(loadCompare).toHaveBeenCalledWith(42, 7, 1, 2);
  });

  it("offers a blank template option so the only template is pickable after a mismatch", async () => {
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("?contentId=42&mode=compare&templateId=99", {
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-error")).toBeTruthy();
    });
    const select = screen.getByTestId("assembly-compare-template") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["", "7"]);
    // The template error survives a revision change while no template is set.
    fireEvent.change(screen.getByTestId("assembly-compare-rev1"), {
      target: { value: "2" },
    });
    expect(screen.getByTestId("assembly-compare-error")).toBeTruthy();
  });

  it("uses explicit embedded ids and onClose without touching the document title (#8968)", async () => {
    document.title = "Page Visual Editor";
    const onClose = vi.fn();
    const loadCompare = vi.fn((id, template, rev1, rev2) =>
      Promise.resolve(comparePayload(rev1, rev2)),
    );
    renderHost("", {
      embedded: true,
      contentId: 42,
      templateId: 7,
      onClose,
      loadTemplates: vi.fn().mockResolvedValue(TEMPLATES),
      loadRevisions: vi.fn().mockResolvedValue(summary([1, 2])),
      loadCompare,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    expect(loadCompare).toHaveBeenCalledWith(42, 7, 1, 2);
    expect(document.title).toBe("Page Visual Editor");
    fireEvent.click(screen.getByTestId("assembly-compare-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
