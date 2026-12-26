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
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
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

const STORED = {
  itemId: "42",
  startDate: "09/18/2026 09:00 am",
  endDate: "09/19/2026 10:00 am",
  comments: "",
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

function NavProbe(): React.ReactElement {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-testid="nav-probe"
      onClick={() => navigate("/assembly?contentId=43&templateId=7")}
    >
      Navigate to another item
    </button>
  );
}

async function awaitTitleField(): Promise<void> {
  await waitFor(() => {
    expect(
      screen.getByTestId("assembly-overlay-field-displaytitle"),
    ).toBeTruthy();
  });
}

async function awaitTransitionsToggleEnabled(): Promise<HTMLElement> {
  await waitFor(() => {
    const toggle = screen.getByTestId(
      "assembly-scheduled-transitions-toggle",
    ) as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
  });
  return screen.getByTestId("assembly-scheduled-transitions-toggle");
}

async function openTransitionsPanel(): Promise<void> {
  const toggle = await awaitTransitionsToggleEnabled();
  fireEvent.click(toggle);
  await waitFor(() => {
    expect(screen.getByTestId("editor-scheduled-transitions")).toBeTruthy();
  });
}

describe("AssemblyHost scheduled transitions chrome (#9196)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens the panel from the workflow bar toggle and lists embargo and expiry", async () => {
    const loadScheduleDates = vi.fn(async () => ({ ...STORED }));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadScheduleDates }),
    );
    await awaitTitleField();
    const toggle = await awaitTransitionsToggleEnabled();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe(
      "editor-scheduled-transitions-panel",
    );
    expect(loadScheduleDates).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-scheduled-transitions")).toBeNull();

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-list"),
      ).toBeTruthy();
    });
    expect(loadScheduleDates).toHaveBeenCalledWith("42");
    expect(
      screen.getByTestId("assembly-scheduled-transitions-toggle")
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      screen.getByTestId("editor-scheduled-transition-embargo-date")
        .textContent,
    ).toBe("09/18/2026 09:00 am");
    expect(
      screen.getByTestId("editor-scheduled-transition-expiry-date").textContent,
    ).toBe("09/19/2026 10:00 am");

    // Toggling again hides the panel without refetching.
    fireEvent.click(
      screen.getByTestId("assembly-scheduled-transitions-toggle"),
    );
    await waitFor(() => {
      expect(screen.queryByTestId("editor-scheduled-transitions")).toBeNull();
    });
    expect(loadScheduleDates).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state when no dates are scheduled", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates: vi
          .fn()
          .mockResolvedValue({ itemId: "42", startDate: "", endDate: "" }),
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-empty"),
      ).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-scheduled-transitions-list")).toBeNull();
  });

  it("shows a load error instead of an empty panel and retries", async () => {
    const loadScheduleDates = vi
      .fn()
      .mockRejectedValueOnce({ status: 403, message: "forbidden" })
      .mockResolvedValueOnce({ ...STORED });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadScheduleDates }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-load-error"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-scheduled-transitions-load-error").textContent,
    ).toMatch(/could not load the scheduled transitions/i);
    expect(
      screen.queryByTestId("editor-scheduled-transitions-empty"),
    ).toBeNull();
    fireEvent.click(
      screen.getByTestId("editor-retry-scheduled-transitions-load"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-list"),
      ).toBeTruthy();
    });
    expect(loadScheduleDates).toHaveBeenCalledTimes(2);
  });

  it("Set opens the schedule dialog, saves through setitemdates seams, refreshes the panel, and preserves dirty edits", async () => {
    let stored = { ...STORED };
    const loadScheduleDates = vi.fn(async () => ({ ...stored }));
    const saveScheduleDates = vi.fn(async (dates) => {
      stored = { ...dates };
    });
    const loadFields = vi.fn().mockResolvedValue(pageFields);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadScheduleDates, saveScheduleDates, loadFields }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });

    // Dirty the unified session before scheduling: the date save must not
    // reload fields or clear the unsaved draft.
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "SEO home title" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    expect(screen.getByTestId("explorer-schedule-start")).toHaveValue(
      "2026-09-18T09:00",
    );
    fireEvent.change(screen.getByTestId("explorer-schedule-start"), {
      target: { value: "2026-09-20T09:00" },
    });
    fireEvent.change(screen.getByTestId("explorer-schedule-end"), {
      target: { value: "2026-09-21T10:00" },
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-schedule-done")).toBeTruthy();
    });
    expect(saveScheduleDates).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: "42",
        startDate: "09/20/2026 09:00 am",
        endDate: "09/21/2026 10:00 am",
      }),
    );
    expect(screen.queryByTestId("explorer-schedule-dialog")).toBeNull();
    expect(
      screen.getByTestId("editor-scheduled-transition-embargo-date")
        .textContent,
    ).toBe("09/20/2026 09:00 am");
    // Dirty-state hook: unsaved Content edits survive the schedule refresh.
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("SEO home title");
  });

  it("refreshes workflow and checkout chrome after schedule writes while preserving the dirty draft", async () => {
    let stored = { ...STORED };
    const loadScheduleDates = vi.fn(async () => ({ ...stored }));
    const saveScheduleDates = vi.fn(async (dates) => {
      stored = { ...dates };
    });
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: [] })
      .mockResolvedValueOnce({ stateName: "Live", transitionTriggers: [] })
      .mockResolvedValue({ stateName: "Archived", transitionTriggers: [] });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({ ...pageFields, checkoutUser: "" });
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "Admin",
      currentUser: "Admin",
      itemName: "Home",
      assignmentType: "Assignee",
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates,
        saveScheduleDates,
        loadTransitions,
        loadFields,
        checkout,
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-workflow-state").textContent,
      ).toContain("Draft");
    });
    expect(
      screen.getByTestId("assembly-checkout-owner").textContent,
    ).toContain("Admin");
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Draft survives scheduling" },
    });

    // Set schedule: setitemdates can auto-approve/check-in the item.
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-schedule-done")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-workflow-state").textContent,
      ).toContain("Live");
    });
    expect(
      screen.getByTestId("assembly-checkout-owner").textContent,
    ).not.toContain("Admin");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft survives scheduling");

    // Clear schedule refreshes the same chrome again.
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-clear"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-clear-schedule-confirm"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-clear-schedule-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-clear-schedule-done")).toBeTruthy();
    });
    expect(
      screen.getByTestId("assembly-workflow-state").textContent,
    ).toContain("Archived");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });

  it("merges the refreshed tip revision so a Content save after scheduling uses the new token", async () => {
    let stored = { ...STORED };
    const loadScheduleDates = vi.fn(async () => ({ ...stored }));
    const saveScheduleDates = vi.fn(async (dates) => {
      stored = { ...dates };
    });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({ ...pageFields, checkoutUser: "", revision: 5 });
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 6 }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates,
        saveScheduleDates,
        loadFields,
        saveFields,
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Edited after scheduling" },
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-schedule-done")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const body = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(body.revision).toBe(5);
    expect(
      body.fields.find((field) => field.name === "page_title")?.value,
    ).toBe("Edited after scheduling");
    await waitFor(() => {
      expect(screen.getByTestId("assembly-field-notice").textContent).toMatch(
        /saved/i,
      );
    });
  });

  it("rebases untouched fields onto the post-schedule refresh while keeping local edits", async () => {
    let stored = { ...STORED };
    const loadScheduleDates = vi.fn(async () => ({ ...stored }));
    const saveScheduleDates = vi.fn(async (dates) => {
      stored = { ...dates };
    });
    const refreshedFields: ItemEditorFields = {
      ...pageFields,
      checkoutUser: "",
      revision: 5,
      fields: pageFields.fields.map((field) =>
        field.name === "displaytitle"
          ? { ...field, value: "Other author title" }
          : field,
      ),
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue(refreshedFields);
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 6 }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates,
        saveScheduleDates,
        loadFields,
        saveFields,
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Local edit" },
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-schedule-done")).toBeTruthy();
    });
    // Untouched field adopts the server value in the field bar; local draft survives.
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-overlay-field-displaytitle",
          ) as HTMLInputElement
        ).value,
      ).toBe("Other author title");
    });
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Local edit");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();

    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const body = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(body.revision).toBe(5);
    expect(
      body.fields.find((field) => field.name === "displaytitle")?.value,
    ).toBe("Other author title");
    expect(body.fields.find((field) => field.name === "page_title")?.value).toBe(
      "Local edit",
    );
  });

  it("keeps Content Save disabled until the post-schedule refresh settles", async () => {
    let resolveRefreshFields: ((value: ItemEditorFields) => void) | null =
      null;
    let resolveRefreshState:
      | ((value: { stateName: string; transitionTriggers: string[] }) => void)
      | null = null;
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: [] })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRefreshState = resolve;
          }),
      );
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRefreshFields = resolve;
          }),
      );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates: vi.fn().mockResolvedValue({ ...STORED }),
        saveScheduleDates: vi.fn().mockResolvedValue(undefined),
        loadTransitions,
        loadFields,
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Draft during refresh" },
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-field-save") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    expect(screen.queryByTestId("assembly-schedule-done")).toBeNull();
    await act(async () => {
      resolveRefreshState?.({ stateName: "Live", transitionTriggers: [] });
      resolveRefreshFields?.({
        ...pageFields,
        checkoutUser: "",
        revision: 5,
      });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-schedule-done")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-field-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft during refresh");
  });

  it("surfaces a failed post-schedule refresh and retries while keeping the draft", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: [] })
      .mockRejectedValueOnce(new Error("transitions down"))
      .mockResolvedValue({ stateName: "Live", transitionTriggers: [] });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockRejectedValueOnce(new Error("fields down"))
      .mockResolvedValue({ ...pageFields, checkoutUser: "", revision: 7 });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates: vi.fn().mockResolvedValue({ ...STORED }),
        saveScheduleDates: vi.fn().mockResolvedValue(undefined),
        loadTransitions,
        loadFields,
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Keep me" },
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-schedule-refresh-error"),
      ).toBeTruthy();
    });
    expect(
      (screen.getByTestId("assembly-field-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Keep me");
    fireEvent.click(screen.getByTestId("assembly-schedule-refresh-retry"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-schedule-refresh-error"),
      ).toBeNull();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-field-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    expect(
      screen.getByTestId("assembly-workflow-state").textContent,
    ).toContain("Live");
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Keep me");
  });

  it("keeps the schedule dialog open on a save refusal and sends nothing on cancel", async () => {
    const saveScheduleDates = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden", body: {} });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates: vi.fn().mockResolvedValue({ ...STORED }),
        saveScheduleDates,
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-cancel"));
    expect(saveScheduleDates).not.toHaveBeenCalled();
    expect(screen.queryByTestId("explorer-schedule-dialog")).toBeNull();

    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-schedule-dialog-error").textContent,
      ).toMatch(/forbidden/i);
    });
    expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
    expect(screen.queryByTestId("assembly-schedule-done")).toBeNull();
  });

  it("Clear opens the confirmation dialog and refreshes the panel to the empty state", async () => {
    let stored = { ...STORED };
    const loadScheduleDates = vi.fn(async () => ({ ...stored }));
    const saveScheduleDates = vi.fn(async (dates) => {
      stored = { ...dates };
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadScheduleDates, saveScheduleDates }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-clear"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-clear"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-clear-schedule-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-clear-schedule-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-clear-schedule-done")).toBeTruthy();
    });
    expect(saveScheduleDates).toHaveBeenCalledWith({
      itemId: "42",
      startDate: "",
      endDate: "",
      comments: "",
    });
    expect(screen.queryByTestId("editor-clear-schedule-dialog")).toBeNull();
    expect(
      screen.getByTestId("editor-scheduled-transitions-empty"),
    ).toBeTruthy();
    expect(screen.queryByTestId("editor-scheduled-transitions-list")).toBeNull();
  });

  it("does not claim the schedule was cleared when the refresh still has dates", async () => {
    const saveScheduleDates = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates: vi.fn().mockResolvedValue({ ...STORED }),
        saveScheduleDates,
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-clear"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-clear"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-clear-schedule-confirm"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-clear-schedule-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-clear-schedule-error").textContent,
      ).toMatch(/still has dates/i);
    });
    expect(screen.getByTestId("editor-clear-schedule-dialog")).toBeTruthy();
    expect(screen.queryByTestId("assembly-clear-schedule-done")).toBeNull();
  });

  it("hides Set and Clear for items outside the publish-kind permission gate", async () => {
    const nonPublishable: ItemEditorFields = {
      contentId: "42",
      contentType: "percTemplate",
      name: "Generic",
      checkoutUser: "Admin",
      fields: [{ name: "sys_title", value: "Generic" }],
    };
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadFields: vi.fn().mockResolvedValue(nonPublishable),
        loadType: vi.fn().mockResolvedValue({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
          ],
        }),
        loadScheduleDates: vi.fn().mockResolvedValue({ ...STORED }),
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-sys_title")).toBeTruthy();
    });
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-list"),
      ).toBeTruthy();
    });
    expect(
      screen.queryByTestId("editor-scheduled-transitions-actions"),
    ).toBeNull();
    expect(screen.queryByTestId("assembly-publish-now")).toBeNull();
  });

  it("drops a stale schedule load response after navigating to another item", async () => {
    let resolveFor42: ((dates: typeof STORED) => void) | null = null;
    const loadScheduleDates = vi
      .fn()
      .mockResolvedValueOnce({ ...STORED })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFor42 = resolve;
          }),
      )
      .mockResolvedValue({
        itemId: "43",
        startDate: "10/01/2026 10:00 am",
        endDate: "",
        comments: "",
      });
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "42" ? "Home" : "About",
    }));
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({ loadScheduleDates, loadFields })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(loadScheduleDates).toHaveBeenCalledTimes(2);
    });

    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await act(async () => {
      resolveFor42?.({ ...STORED });
      await Promise.resolve();
    });
    expect(screen.queryByTestId("explorer-schedule-dialog")).toBeNull();
    expect(screen.queryByTestId("assembly-schedule-error")).toBeNull();
  });

  it("disables schedule actions while a field save is in flight", async () => {
    let resolveSave: ((value: ItemEditorFields) => void) | null = null;
    const saveFields = vi.fn(
      (_id: string, payload: ItemEditorFields) =>
        new Promise<ItemEditorFields>((resolve) => {
          resolveSave = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        saveFields,
        loadScheduleDates: vi.fn().mockResolvedValue({ ...STORED }),
        loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
      }),
    );
    await awaitTitleField();
    await openTransitionsPanel();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Pending save title" },
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const setButton = screen.getByTestId(
      "editor-scheduled-transitions-set",
    ) as HTMLButtonElement;
    const clearButton = screen.getByTestId(
      "editor-scheduled-transitions-clear",
    ) as HTMLButtonElement;
    expect(setButton.disabled).toBe(true);
    expect(clearButton.disabled).toBe(true);
    resolveSave?.({
      ...pageFields,
      fields: pageFields.fields.map((field) =>
        field.name === "page_title"
          ? { ...field, value: "Pending save title" }
          : field,
      ),
      revision: 4,
    });
    await waitFor(() => {
      expect(setButton.disabled).toBe(false);
    });
  });
});
