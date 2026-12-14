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

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LifecycleAnalysisPanel } from "../../../main/ts/contentExplorer/LifecycleAnalysisPanel";

const SUMMARY = {
  restorable: false,
  currentRevision: 2,
  revisions: [
    {
      revId: 1,
      lastModifiedDate: "2026-01-01",
      lastModifier: "Admin",
      status: "Draft",
    },
    {
      revId: 2,
      lastModifiedDate: "2026-01-02",
      lastModifier: "editor",
      status: "Live",
    },
  ],
  comments: [
    {
      comment: "Looks good",
      commenter: "Admin",
      commentType: "Approve",
      commentDate: "2026-01-02",
    },
  ],
};

const PUBHISTORY = [
  {
    contentId: 42,
    revisionId: 2,
    server: "preview",
    location: "/Sites/Demo/Home",
    publishedDate: "2026-01-03",
    operation: "publish",
    status: "success",
  },
];

function loaders(overrides: {
  revisions?: unknown;
  publishing?: unknown;
} = {}) {
  return {
    loadRevisions:
      "revisions" in overrides
        ? vi.fn().mockResolvedValue(overrides.revisions)
        : vi.fn().mockResolvedValue(SUMMARY),
    loadPublishingHistory:
      "publishing" in overrides
        ? vi.fn().mockResolvedValue(overrides.publishing)
        : vi.fn().mockResolvedValue(PUBHISTORY),
  };
}

describe("LifecycleAnalysisPanel (#8116)", () => {
  it("renders revision, workflow, and publishing sections together", async () => {
    render(<LifecycleAnalysisPanel itemId="42" itemLabel="Home" {...loaders()} />);
    const panel = await screen.findByTestId("explorer-lifecycle-panel");
    expect(panel).toHaveAttribute("data-testid-state", "ok");
    expect(
      await screen.findByTestId("lifecycle-revision-row-2"),
    ).toHaveTextContent("Live");
    expect(
      await screen.findByTestId("lifecycle-revisions-current"),
    ).toBeTruthy();
    expect(await screen.findByTestId("lifecycle-audit-row-0")).toHaveTextContent(
      "Looks good",
    );
    expect(await screen.findByTestId("lifecycle-audit-user-0")).toHaveTextContent(
      "Admin",
    );
    expect(
      await screen.findByTestId("lifecycle-pubhistory-row-0"),
    ).toHaveTextContent("preview");
  });

  it("shows empty messages instead of blank tables", async () => {
    render(
      <LifecycleAnalysisPanel
        itemId="42"
        {...loaders({
          revisions: { restorable: false, revisions: [], comments: [] },
          publishing: [],
        })}
      />,
    );
    expect(
      await screen.findByTestId("lifecycle-revisions-empty"),
    ).toBeTruthy();
    expect(await screen.findByTestId("lifecycle-audit-empty")).toBeTruthy();
    expect(await screen.findByTestId("lifecycle-pubhistory-empty")).toBeTruthy();
    expect(screen.queryByTestId("lifecycle-revisions-table")).toBeNull();
    expect(screen.queryByTestId("lifecycle-audit-table")).toBeNull();
    expect(screen.queryByTestId("lifecycle-pubhistory-table")).toBeNull();
  });

  it("keeps a section error inline without failing the whole panel", async () => {
    render(
      <LifecycleAnalysisPanel
        itemId="42"
        loadRevisions={vi.fn().mockResolvedValue(SUMMARY)}
        loadPublishingHistory={vi.fn().mockRejectedValue(new Error("nope"))}
      />,
    );
    const panel = await screen.findByTestId("explorer-lifecycle-panel");
    expect(panel).toHaveAttribute("data-testid-state", "ok");
    expect(await screen.findByTestId("lifecycle-pubhistory-error")).toBeTruthy();
    expect(await screen.findByTestId("lifecycle-revision-row-1")).toBeTruthy();
  });

  it("reports when both sections fail", async () => {
    render(
      <LifecycleAnalysisPanel
        itemId="42"
        loadRevisions={vi.fn().mockRejectedValue(new Error("revs down"))}
        loadPublishingHistory={vi.fn().mockRejectedValue(new Error("pub down"))}
      />,
    );
    const panel = await screen.findByTestId("explorer-lifecycle-panel");
    expect(panel).toHaveAttribute("data-testid-state", "error");
    expect(await screen.findByTestId("lifecycle-load-error")).toBeTruthy();
  });
});
