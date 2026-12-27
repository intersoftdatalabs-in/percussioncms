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

function transitions(
  stateName: string,
  transitionTriggers: string[],
  extra: {
    assigneeRequiredTriggers?: string[];
    commentRequiredTriggers?: string[];
  } = {},
) {
  return { stateName, transitionTriggers, ...extra };
}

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
    checkout: vi.fn().mockResolvedValue({
      checkOutUser: "Admin",
      currentUser: "Admin",
    }),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    saveFields: vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    ),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi
      .fn()
      .mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi
      .fn()
      .mockResolvedValue(transitions("Draft", [])),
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

async function awaitEnabled(testId: string): Promise<void> {
  await waitFor(() => {
    const button = screen.getByTestId(testId) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });
}

async function dirtyMetadataTitle(value: string): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
  fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
  fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
    target: { value },
  });
  await waitFor(() => {
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });
}

describe("AssemblyHost workflow assignee dialog (#9321)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the ad-hoc assignee editor and opens the assignee dialog for an assignee-required trigger", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(
        transitions("Draft", ["Submit"], {
          assigneeRequiredTriggers: ["Submit"],
        }),
      )
      .mockResolvedValue(transitions("Review", ["Approve"]));
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-assignees")).toBeTruthy();
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "reviewer2" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    expect(
      screen.getByTestId("editor-workflow-assignee-reviewer2"),
    ).toBeTruthy();

    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-dialog"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-workflow-assignee-chosen").textContent,
    ).toContain("reviewer2");
    expect(runWorkflowTransition).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "42",
        "Submit",
        undefined,
        ["reviewer2"],
      );
    });
    await waitFor(() => {
      expect(
        screen.queryByTestId("editor-workflow-assignee-dialog"),
      ).toBeNull();
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-workflow-state").textContent,
      ).toContain("Review");
    });
    expect(
      screen.getByTestId("assembly-workflow-notice").textContent,
    ).toMatch(/completed/i);
  });

  it("refuses an empty assignee confirm without calling the server", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(
        transitions("Draft", ["Submit"], {
          assigneeRequiredTriggers: ["Submit"],
        }),
      )
      .mockResolvedValue(transitions("Draft", ["Submit"]));
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-error").textContent,
      ).toMatch(/choose at least one assignee/i);
    });
    expect(runWorkflowTransition).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("editor-workflow-assignee-dialog"),
    ).toBeTruthy();
  });

  it("cancel and Escape close the assignee dialog without running the transition", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(
        transitions("Draft", ["Submit"], {
          assigneeRequiredTriggers: ["Submit"],
        }),
      )
      .mockResolvedValue(transitions("Draft", ["Submit"]));
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-cancel"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("editor-workflow-assignee-dialog"),
      ).toBeNull();
    });
    expect(runWorkflowTransition).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-dialog"),
      ).toBeTruthy();
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByTestId("editor-workflow-assignee-dialog"),
      ).toBeNull();
    });
    expect(runWorkflowTransition).not.toHaveBeenCalled();
  });

  it("keeps a server failure on the assignee dialog and does not claim success", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(
        transitions("Draft", ["Submit"], {
          assigneeRequiredTriggers: ["Submit"],
        }),
      )
      .mockResolvedValue(transitions("Draft", ["Submit"], {
        assigneeRequiredTriggers: ["Submit"],
      }));
    const runWorkflowTransition = vi
      .fn()
      .mockRejectedValue({ status: 409, statusText: "Conflict", body: {} });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "reviewer2" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-error").textContent,
      ).toMatch(/409/);
    });
    expect(
      screen.getByTestId("editor-workflow-assignee-dialog"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("assembly-workflow-state").textContent,
    ).toContain("Draft");
  });
});

describe("AssemblyHost quick Approve/Reject bar (#9321)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows Approve and Reject only when the allowlist names them", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadTransitions: vi.fn().mockResolvedValue(
          transitions("Draft", ["Submit", "Approve"]),
        ),
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-bar")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-approve-quick")).toBeTruthy();
    expect(screen.queryByTestId("editor-reject-quick")).toBeNull();
    expect(
      screen.getByTestId("editor-approve-quick").getAttribute("data-trigger"),
    ).toBe("Approve");
  });

  it("hides the bar when the allowlist names neither Approve nor a reject-style trigger", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadTransitions: vi
          .fn()
          .mockResolvedValue(transitions("Draft", ["Submit"])),
      }),
    );
    await awaitTitleField();
    expect(screen.queryByTestId("editor-approve-reject-bar")).toBeNull();
    expect(screen.queryByTestId("editor-approve-quick")).toBeNull();
    expect(screen.queryByTestId("editor-reject-quick")).toBeNull();
  });

  it("approve runs with an empty comment, refreshes workflow/checkout, and reports success", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(transitions("Draft", ["Submit", "Approve"]))
      .mockResolvedValue(transitions("Review", ["Approve"]));
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({
        ...pageFields,
        checkoutUser: "reviewer1",
        revision: 9,
      });
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, loadFields, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-quick")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-approve-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    expect(
      screen.queryByTestId("editor-approve-reject-required"),
    ).toBeNull();
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "42",
        "Approve",
        undefined,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-done")).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-approve-reject-done").textContent,
    ).toMatch(/approved/i);
    expect(
      screen.queryByTestId("editor-approve-reject-dialog"),
    ).toBeNull();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-workflow-state").textContent,
      ).toContain("Review");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-checkout-owner").textContent,
      ).toContain("reviewer1");
    });
    expect(
      (loadFields as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("reject blocks a blank comment and runs only with a comment", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(
        transitions("Draft", ["Submit", "Approve", "Reject"]),
      )
      .mockResolvedValue(transitions("Draft", ["Submit"]));
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-reject-quick")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-reject-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-approve-reject-required")).toBeTruthy();
    expect(
      (screen.getByTestId("editor-approve-reject-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    expect(runWorkflowTransition).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("editor-approve-reject-comment"), {
      target: { value: "Needs rework" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-approve-reject-confirm") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "42",
        "Reject",
        "Needs rework",
      );
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-approve-reject-done").textContent,
      ).toMatch(/rejected/i);
    });
  });

  it("a NUL comment never reaches the server", async () => {
    const loadTransitions = vi.fn().mockResolvedValue(
      transitions("Draft", ["Submit", "Approve", "Reject"]),
    );
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-reject-quick")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-reject-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-approve-reject-comment"), {
      target: { value: "bad\u0000comment" },
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-error")).toBeTruthy();
    });
    expect(runWorkflowTransition).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-approve-reject-done")).toBeNull();
  });

  it("a 409 stays on the quick dialog and claims no success", async () => {
    const loadTransitions = vi.fn().mockResolvedValue(
      transitions("Draft", ["Submit", "Approve", "Reject"]),
    );
    const runWorkflowTransition = vi
      .fn()
      .mockRejectedValue({ status: 409, statusText: "Conflict", body: {} });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-reject-quick")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-reject-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-approve-reject-comment"), {
      target: { value: "Nope" },
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-error")).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-approve-reject-error").textContent,
    ).toMatch(/409/);
    expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    expect(screen.queryByTestId("editor-approve-reject-done")).toBeNull();
  });

  it("hands an assignee-required quick approve to the assignee dialog", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(
        transitions("Draft", ["Approve"], {
          assigneeRequiredTriggers: ["Approve"],
        }),
      )
      .mockResolvedValue(transitions("Review", ["Approve"]));
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-quick")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "reviewer2" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-approve-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-workflow-assignee-dialog"),
      ).toBeTruthy();
    });
    expect(
      screen.queryByTestId("editor-approve-reject-dialog"),
    ).toBeNull();
    expect(runWorkflowTransition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "42",
        "Approve",
        undefined,
        ["reviewer2"],
      );
    });
  });

  it("cancels the quick dialog without calling the server", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValue(transitions("Draft", ["Approve", "Reject"]));
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, runWorkflowTransition }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-reject-quick")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-reject-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-cancel"));
    expect(runWorkflowTransition).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-approve-reject-dialog")).toBeNull();
    expect(screen.queryByTestId("editor-approve-reject-done")).toBeNull();
  });

  it("preserves unsaved edits across the quick transition refresh", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce(transitions("Draft", ["Approve", "Reject"]))
      .mockResolvedValue(transitions("Review", ["Approve"]));
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({ ...pageFields, revision: 9 });
    const runWorkflowTransition = vi.fn().mockResolvedValue({});
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions, loadFields, runWorkflowTransition }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft survives approve");
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-quick")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-approve-quick"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-done")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft survives approve");
  });

  it("hides the quick bar and incremental actions in Preview only", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValue(transitions("Draft", ["Approve", "Reject"]));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadTransitions }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-bar")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-incremental-approve")).toBeTruthy();
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-approve-reject-bar")).toBeNull();
    });
    expect(screen.queryByTestId("editor-incremental-approve")).toBeNull();
    expect(screen.queryByTestId("editor-incremental-unapprove")).toBeNull();
    expect(screen.queryByTestId("editor-incremental-remove")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-assignees")).toBeNull();
  });
});

describe("AssemblyHost incremental queue dialogs (#9321)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("approves an open page only after the server accepts, refreshes checkout/revision, and keeps unsaved edits", async () => {
    const approveIncremental = vi.fn(async () => true);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({
        ...pageFields,
        checkoutUser: "queueuser",
        revision: 7,
      });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ approveIncremental, loadFields }),
    );
    await awaitTitleField();
    await dirtyMetadataTitle("Draft survives incremental");
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-cancel"));
    expect(approveIncremental).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-incremental-approved")).toBeNull();

    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(approveIncremental).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approved").textContent,
      ).toMatch(/approved onto the incremental queue/i);
    });
    expect(
      screen.queryByTestId("editor-incremental-approve-dialog"),
    ).toBeNull();
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Draft survives incremental");
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-checkout-owner").textContent,
      ).toContain("queueuser");
    });
    expect(
      (loadFields as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("closes the approved dialog and offers a read-only refresh retry when the refresh fails", async () => {
    const approveIncremental = vi.fn(async () => true);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockRejectedValueOnce(new Error("fields down"))
      .mockResolvedValue(pageFields);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ approveIncremental, loadFields }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approved"),
      ).toBeTruthy();
    });
    expect(
      screen.queryByTestId("editor-incremental-approve-dialog"),
    ).toBeNull();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-schedule-refresh-error"),
      ).toBeTruthy();
    });
    expect(approveIncremental).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("assembly-schedule-refresh-retry"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-schedule-refresh-error"),
      ).toBeNull();
    });
    expect(approveIncremental).toHaveBeenCalledTimes(1);
  });

  it("disables incremental actions while a workflow transition is running", async () => {
    let resolveTransition: ((value: unknown) => void) | null = null;
    const runWorkflowTransition = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveTransition = resolve;
        }),
    );
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        runWorkflowTransition,
        loadTransitions: vi
          .fn()
          .mockResolvedValue(transitions("Draft", ["Approve"])),
      }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Approve"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "42",
        "Approve",
        "",
      );
    });
    expect(
      (screen.getByTestId("editor-incremental-approve") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("editor-incremental-unapprove") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("editor-incremental-remove") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await act(async () => {
      resolveTransition?.({});
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-incremental-approve") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it("drops a stale incremental approve response after navigating to another item", async () => {
    let resolveApprove: ((value: boolean) => void) | null = null;
    const approveIncremental = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveApprove = resolve;
        }),
    );
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));
    const loadTransitions = vi.fn(async (id: string) => ({
      stateName: id === "43" ? "Review" : "Draft",
      transitionTriggers: ["Submit", "Approve"],
    }));
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({
                    approveIncremental,
                    loadFields,
                    loadTransitions,
                  })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(approveIncremental).toHaveBeenCalledWith("42", "page");
    });

    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    expect(
      screen.queryByTestId("editor-incremental-approve-dialog"),
    ).toBeNull();
    await act(async () => {
      resolveApprove?.(true);
      await Promise.resolve();
    });
    expect(screen.queryByTestId("editor-incremental-approved")).toBeNull();
    expect(
      screen.queryByTestId("editor-incremental-approve-dialog"),
    ).toBeNull();
  });

  it("does not approve an item that cannot join the incremental queue", async () => {
    const approveIncremental = vi.fn(async () => true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        approveIncremental,
        loadFields: vi.fn().mockResolvedValue({
          ...pageFields,
          contentType: "percTemplate",
        }),
      }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-incremental-approve")).toBeTruthy();
    });
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-error").textContent,
      ).toMatch(/only a page or asset/i);
    });
    expect(approveIncremental).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-incremental-approved")).toBeNull();
  });

  it("keeps HTTP 400, 403, and 409 on the incremental approve dialog", async () => {
    const approveIncremental = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: {} })
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: {} })
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: {} });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ approveIncremental }),
    );
    await awaitTitleField();
    await waitFor(() => {
      expect(screen.getByTestId("editor-incremental-approve")).toBeTruthy();
    });
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-error").textContent,
      ).toMatch(/could not be queued/i);
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-error").textContent,
      ).toMatch(/not allowed/i);
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-error").textContent,
      ).toMatch(/blocked/i);
    });
    expect(
      screen.getByTestId("editor-incremental-approve-dialog"),
    ).toBeTruthy();
    expect(screen.queryByTestId("editor-incremental-approved")).toBeNull();
  });

  it("unapproves an open page and clears the approved status", async () => {
    const approveIncremental = vi.fn(async () => true);
    const unapproveIncremental = vi.fn(async () => true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ approveIncremental, unapproveIncremental }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-approve");
    fireEvent.click(screen.getByTestId("editor-incremental-approve"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-approve-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-incremental-approved")).toBeTruthy();
    });
    await awaitEnabled("editor-incremental-unapprove");
    fireEvent.click(screen.getByTestId("editor-incremental-unapprove"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-unapprove-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-unapprove-confirm"));
    await waitFor(() => {
      expect(unapproveIncremental).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-unapproved").textContent,
      ).toMatch(/unapproved from the incremental queue/i);
    });
    expect(screen.queryByTestId("editor-incremental-approved")).toBeNull();
    expect(
      screen.queryByTestId("editor-incremental-unapprove-dialog"),
    ).toBeNull();
  });

  it("keeps incremental unapprove failures on the dialog and cancel sends nothing", async () => {
    const unapproveIncremental = vi
      .fn()
      .mockRejectedValue({ status: 409, statusText: "Conflict", body: {} });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ unapproveIncremental }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-unapprove");
    fireEvent.click(screen.getByTestId("editor-incremental-unapprove"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-unapprove-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-unapprove-cancel"));
    expect(unapproveIncremental).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("editor-incremental-unapprove-dialog"),
    ).toBeNull();
    fireEvent.click(screen.getByTestId("editor-incremental-unapprove"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-unapprove-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-unapprove-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-unapprove-error").textContent,
      ).toMatch(/blocked/i);
    });
    expect(
      screen.getByTestId("editor-incremental-unapprove-dialog"),
    ).toBeTruthy();
    expect(screen.queryByTestId("editor-incremental-unapproved")).toBeNull();
  });

  it("removes an open page from the incremental queue with its own dialog", async () => {
    const removeIncremental = vi.fn(async () => true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ removeIncremental }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-remove");
    fireEvent.click(screen.getByTestId("editor-incremental-remove"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-remove-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-remove-confirm"));
    await waitFor(() => {
      expect(removeIncremental).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-removed").textContent,
      ).toMatch(/removed from the incremental queue/i);
    });
    expect(
      screen.queryByTestId("editor-incremental-remove-dialog"),
    ).toBeNull();
    expect(screen.queryByTestId("editor-incremental-approved")).toBeNull();
    expect(screen.queryByTestId("editor-incremental-unapproved")).toBeNull();
  });

  it("keeps remove failures on the dialog and never calls the server for a template", async () => {
    const removeIncremental = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden", body: {} });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ removeIncremental }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-remove");
    fireEvent.click(screen.getByTestId("editor-incremental-remove"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-remove-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-remove-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-remove-error").textContent,
      ).toMatch(/not allowed/i);
    });
    expect(
      screen.getByTestId("editor-incremental-remove-dialog"),
    ).toBeTruthy();
    expect(screen.queryByTestId("editor-incremental-removed")).toBeNull();

    cleanup();
    const templateRemove = vi.fn(async () => true);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        removeIncremental: templateRemove,
        loadFields: vi.fn().mockResolvedValue({
          ...pageFields,
          contentType: "percTemplate",
        }),
      }),
    );
    await awaitTitleField();
    await awaitEnabled("editor-incremental-remove");
    fireEvent.click(screen.getByTestId("editor-incremental-remove"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-remove-dialog"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-incremental-remove-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-incremental-remove-error").textContent,
      ).toMatch(/only a page or asset/i);
    });
    expect(templateRemove).not.toHaveBeenCalled();
  });
});
