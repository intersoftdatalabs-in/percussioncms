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
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { AssemblyRevisionCompare } from "../../../main/ts/api/contentExplorer/assemblyCompareApi";
import type { ItemRevisionsSummary } from "../../../main/ts/api/contentExplorer/itemRevisionsApi";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
    { name: "page_title", value: "Home page" },
    { name: "page_description", value: "Welcome home" },
    { name: "page_noindex", value: "no" },
  ],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
  { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
  {
    name: "page_title",
    label: "Browser title",
    control: "sys_EditBox",
    required: true,
  },
  {
    name: "page_description",
    label: "Description",
    control: "sys_TextArea",
  },
  {
    name: "page_noindex",
    label: "No index",
    control: "sys_SingleCheckBox",
    dataType: "boolean",
  },
];

const templates: MenuAction[] = [
  {
    name: "rffPgGeneric",
    label: "Generic Page",
    url: "../assembler/render?sys_template=7",
    sortRank: 0,
    menuType: "MENUITEM",
  },
];

const revisions: ItemRevisionsSummary = {
  restorable: true,
  currentRevision: 2,
  revisions: [
    {
      revId: 1,
      lastModifiedDate: "2026-12-01T00:00:00Z",
      lastModifier: "editor",
      status: "Draft",
    },
    {
      revId: 2,
      lastModifiedDate: "2026-12-02T00:00:00Z",
      lastModifier: "editor",
      status: "Draft",
    },
  ],
  comments: [],
};

const comparePayload: AssemblyRevisionCompare = {
  contentId: 42,
  templateId: 7,
  rev1: 1,
  rev2: 2,
  leftPreviewUrl: "",
  rightPreviewUrl: "",
  fields: [
    {
      name: "sys_title",
      label: "sys_title",
      leftValue: "Home",
      rightValue: "Home v2",
      changed: true,
    },
  ],
  slots: [],
};

function baseProps(
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  return {
    fetchPreview: vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    }),
    loadTemplates: vi.fn().mockResolvedValue(templates),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    saveFields: vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    ),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(null),
    getPreviewDocument: () => null,
    ...overrides,
  };
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost>,
): void {
  render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function awaitTitleField(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
  });
}

async function openMetadataPanel(): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
  await waitFor(() => {
    expect(screen.getByTestId("assembly-metadata-panel")).toBeTruthy();
  });
}

describe("AssemblyHost page editor chrome (spec 998 T016 / #8968)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("edits and saves page metadata/SEO through the shared EditorPageMetadataPanel", async () => {
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    );
    renderHost("?contentId=42&templateId=7", baseProps({ saveFields }));
    await awaitTitleField();
    await openMetadataPanel();
    // Classic groups render; Page Summary is open, SEO is collapsed.
    expect(screen.getByTestId("editor-metadata-group-page-summary")).toBeTruthy();
    expect(screen.queryByTestId("editor-metadata-group-body-seo")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    const browserTitle = screen.getByTestId(
      "assembly-metadata-field-page_title",
    ) as HTMLInputElement;
    expect(browserTitle.value).toBe("Home page");
    const noIndex = screen.getByTestId(
      "assembly-metadata-field-page_noindex",
    ) as HTMLSelectElement;
    expect(noIndex.value).toBe("no");

    fireEvent.change(browserTitle, { target: { value: "SEO title" } });
    fireEvent.change(noIndex, { target: { value: "yes" } });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(saved.fields.find((f) => f.name === "page_title")?.value).toBe(
      "SEO title",
    );
    expect(saved.fields.find((f) => f.name === "page_noindex")?.value).toBe(
      "yes",
    );
    expect(saved.fields.find((f) => f.name === "page_noindex")?.dataType).toBe(
      "boolean",
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-field-notice").textContent).toMatch(
        /saved/i,
      );
    });
  });

  it("refuses a blank required metadata field before any write", async () => {
    const saveFields = vi.fn();
    renderHost("?contentId=42&templateId=7", baseProps({ saveFields }));
    await awaitTitleField();
    await openMetadataPanel();
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-field-notice").getAttribute("role")).toBe(
        "alert",
      );
    });
    expect(screen.getByTestId("assembly-field-notice").textContent).toMatch(
      /required/i,
    );
    expect(screen.getByTestId("assembly-metadata-error-page_title")).toBeTruthy();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("refuses a metadata value containing a NUL character before any write", async () => {
    const saveFields = vi.fn();
    renderHost("?contentId=42&templateId=7", baseProps({ saveFields }));
    await awaitTitleField();
    await openMetadataPanel();
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(
      screen.getByTestId("assembly-metadata-field-page_description"),
      { target: { value: "bad\u0000description" } },
    );
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-field-notice").getAttribute("role")).toBe(
        "alert",
      );
    });
    expect(screen.getByTestId("assembly-field-notice").textContent).toMatch(
      /cannot be saved/i,
    );
    expect(
      screen.getByTestId("assembly-metadata-error-page_description"),
    ).toBeTruthy();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("wires EditorWorkflowPanel into the workflow bar with the ad-hoc assignee editor", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: ["Approve"] })
      .mockResolvedValue({ stateName: "Pending", transitionTriggers: [] });
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadTransitions,
      runWorkflowTransition,
    });
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Approve")).toBeTruthy();
    });
    // #9321 enables the shared assignee editor + confirm dialog in the visual editor.
    expect(screen.getByTestId("editor-workflow-assignees")).toBeTruthy();
    expect(screen.getByTestId("editor-workflow-assignee-input")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Approve"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith("42", "Approve", "");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-workflow-state").textContent).toContain(
        "Pending",
      );
    });
    expect(screen.getByTestId("assembly-workflow-notice").textContent).toMatch(
      /completed/i,
    );
  });

  it("requires a comment for comment-gated transitions through the shared panel", async () => {
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadTransitions: vi.fn().mockResolvedValue({
        stateName: "Draft",
        transitionTriggers: ["Reject"],
        commentRequiredTriggers: ["Reject"],
      }),
      runWorkflowTransition,
    });
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Reject"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-workflow-notice").textContent).toMatch(
        /enter a comment/i,
      );
    });
    expect(runWorkflowTransition).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "Rework" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Reject"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith("42", "Reject", "Rework");
    });
  });

  it("confirms Publish Now with EditorPublishNowDialog and reports success", async () => {
    const publishPage = vi.fn().mockResolvedValue(true);
    renderHost("?contentId=42&templateId=7", baseProps({ publishPage }));
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-publish-now")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-publish-now"));
    expect(screen.getByTestId("editor-publish-now-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-publish-now-confirm"));
    await waitFor(() => {
      expect(publishPage).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-publish-now-dialog")).toBeNull();
    });
    expect(screen.getByTestId("assembly-publish-notice").textContent).toMatch(
      /publish started/i,
    );
  });

  it("keeps the Publish Now dialog open on failure and sends nothing on cancel", async () => {
    const publishPage = vi.fn().mockRejectedValue(new Error("publish down"));
    renderHost("?contentId=42&templateId=7", baseProps({ publishPage }));
    await awaitTitleField();
    fireEvent.click(screen.getByTestId("assembly-publish-now"));
    fireEvent.click(screen.getByTestId("editor-publish-now-cancel"));
    expect(screen.queryByTestId("editor-publish-now-dialog")).toBeNull();
    expect(publishPage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("assembly-publish-now"));
    fireEvent.click(screen.getByTestId("editor-publish-now-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-now-error").textContent).toMatch(
        /publish down/i,
      );
    });
    expect(screen.getByTestId("editor-publish-now-dialog")).toBeTruthy();
  });

  it("opens the embedded AssemblyCompareHost from chrome and closes it", async () => {
    const loadCompare = vi.fn().mockResolvedValue(comparePayload);
    const loadRevisions = vi.fn().mockResolvedValue(revisions);
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadCompare,
      loadRevisions,
    });
    await awaitTitleField();
    expect(screen.queryByTestId("assembly-compare-overlay")).toBeNull();
    const compareOpener = screen.getByTestId("assembly-compare-open");
    compareOpener.focus();
    fireEvent.click(compareOpener);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-overlay")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-compare-fields")).toBeTruthy();
    });
    // Explicit embedded ids win over the URL query.
    expect(loadCompare).toHaveBeenCalledWith(42, 7, 1, 2);
    expect(loadRevisions).toHaveBeenCalledWith(42);
    fireEvent.click(screen.getByTestId("assembly-compare-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-compare-overlay")).toBeNull();
    });
    // Shared focusManagement returns focus to the compare opener (#9069).
    expect(document.activeElement).toBe(compareOpener);
  });

  it("hides the page metadata chrome for non-page items", async () => {
    const assetFields: ItemEditorFields = {
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "Admin",
      fields: [{ name: "displaytitle", value: "Hero image" }],
    };
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(assetFields),
        loadType: vi.fn().mockResolvedValue({
          fields: [{ name: "displaytitle", label: "Title", control: "sys_EditBox" }],
        }),
      }),
    );
    await awaitTitleField();
    expect(screen.queryByTestId("assembly-metadata-section")).toBeNull();
  });
});
