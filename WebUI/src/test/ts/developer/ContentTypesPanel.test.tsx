/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeveloperShellProvider } from "../../../main/ts/developer/DeveloperShellContext";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as contentTypesApi from "../../../main/ts/api/developer/contentTypesApi";
import { ContentTypesPanel } from "../../../main/ts/developer/ContentTypesPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import * as preferencesApi from "../../../main/ts/api/developer/preferencesApi";

vi.mock("../../../main/ts/api/developer/preferencesApi", () => ({
  loadUserPreference: vi.fn().mockResolvedValue(null),
  saveUserPreference: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return {
    ...actual,
    listContentTypes: vi.fn(),
    getContentTypeDetail: vi.fn().mockResolvedValue({
      name: "percPage",
      label: "Page",
      guid: { stringValue: "0-2-301" },
      fields: [],
    }),
    getContentTypeItemExits: vi.fn().mockResolvedValue({
      inputTranslations: [],
      outputTranslations: [],
      validations: [],
      preExits: [],
      postExits: [],
    }),
    getContentTypeAllowedTemplates: vi.fn().mockResolvedValue([]),
    getFieldControlProperties: vi.fn().mockResolvedValue({ properties: [] }),
    createContentType: vi.fn(),
    copyContentType: vi.fn(),
    deleteContentType: vi.fn(),
    lockContentType: vi.fn().mockResolvedValue({ locker: "Admin", remainingTime: 30 }),
    unlockContentType: vi.fn().mockResolvedValue(undefined),
    includeContentTypeField: vi.fn(),
    getContentTypeIcon: vi.fn().mockResolvedValue({ source: "none" }),
    setContentTypeIcon: vi.fn().mockResolvedValue({ source: "none" }),
  };
});

vi.mock("../../../main/ts/api/developer/contentTypeFieldRules", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypeFieldRules")>();
  return {
    ...actual,
    getContentTypeFieldRuleExpressions: vi.fn().mockResolvedValue({
      fieldName: "",
      validation: [],
      visibility: [],
      inputTranslation: [],
      outputTranslation: [],
    }),
  };
});

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/workflowsApi")>();
  return {
    ...actual,
    listWorkflows: vi.fn().mockResolvedValue([]),
  };
});

vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/assemblyApi")>();
  return {
    ...actual,
    listCommunities: vi.fn().mockResolvedValue([]),
  };
});

vi.mock("../../../main/ts/developer/ObjectAclSection", () => ({
  ObjectAclSection: (props: {
    objectGuid?: string | null;
    objectKind?: string | null;
    testIdPrefix?: string;
  }) => (
    <div
      data-testid={`${props.testIdPrefix ?? "developer-acl"}-stub`}
      data-object-guid={props.objectGuid ?? ""}
      data-object-kind={props.objectKind ?? ""}
    />
  ),
}));

const listContentTypes = contentTypesApi.listContentTypes as ReturnType<typeof vi.fn>;
const createContentType = contentTypesApi.createContentType as ReturnType<typeof vi.fn>;
const copyContentType = contentTypesApi.copyContentType as ReturnType<typeof vi.fn>;
const getContentTypeDetail = contentTypesApi.getContentTypeDetail as ReturnType<typeof vi.fn>;
const loadUserPreference = preferencesApi.loadUserPreference as ReturnType<typeof vi.fn>;

describe("ContentTypesPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    sessionStorage.clear();
    listContentTypes.mockReset();
    createContentType.mockReset();
    copyContentType.mockReset();
    loadUserPreference.mockReset();
    loadUserPreference.mockResolvedValue(null);
  });

  it("lists content types on success", async () => {
    listContentTypes.mockResolvedValue([
      {
        name: "percPage",
        label: "Page",
        description: "Page type",
        guid: { stringValue: "0-1-2", longValue: 2 },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("Page");
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
  });

  it("applies the saved Object Sorter name Z-A order to the catalog", async () => {
    loadUserPreference.mockResolvedValue({
      name: "developer.objectSorter.contentTypes",
      value: JSON.stringify({ version: 1, mode: "name-desc", customOrder: [] }),
      category: "sys_preferences",
      context: "private",
      userName: "Admin",
    });
    listContentTypes.mockResolvedValue([
      { name: "alphaType", label: "Zulu" },
      { name: "zetaType", label: "Alpha" },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-row-0").getAttribute("data-ct-name")).toBe(
        "zetaType",
      );
    });
    expect(screen.getByTestId("developer-ct-row-1").getAttribute("data-ct-name")).toBe(
      "alphaType",
    );
  });

  it("shows empty state when API returns no content types", async () => {
    listContentTypes.mockResolvedValue([]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-new")).toBeTruthy();
    // #7346: named empty copy + actionable create CTA hook.
    expect(screen.getByTestId("developer-ct-empty").textContent).toBe(DEV_MSG.CT_EMPTY);
    const hint = screen.getByTestId("developer-ct-empty-hint");
    expect(hint.textContent).toBe(DEV_MSG.CT_EMPTY_HINT);
    expect(hint.textContent).toContain("New");
    fireEvent.click(screen.getByTestId("developer-ct-empty-new"));
    expect(screen.getByTestId("developer-ct-create")).toBeTruthy();
    // Save lives on the details step; the identity step gates Continue.
    expect(screen.queryByTestId("developer-ct-create-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-ct-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    expect(next.disabled).toBe(false);
  });

  it("opens create chrome from New content type", async () => {
    listContentTypes.mockResolvedValue([]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-new"));
    expect(screen.getByTestId("developer-ct-create")).toBeTruthy();
    // Save lives on the details step; the identity step gates Continue.
    expect(screen.queryByTestId("developer-ct-create-save")).toBeNull();
    expect(
      screen.getByTestId("developer-ct-create-wizard-next"),
    ).toBeTruthy();
  });

  it("create opens the new type detail", async () => {
    listContentTypes.mockResolvedValue([]);
    createContentType.mockResolvedValue({
      name: "qaType",
      label: "QA",
      guid: { stringValue: "0-2-99" },
    });
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-new"));
    fireEvent.change(screen.getByTestId("developer-ct-create-name"), {
      target: { value: "qaType" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-ct-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
    expect(createContentType).toHaveBeenCalledWith(
      expect.objectContaining({ name: "qaType" }),
    );
    await waitFor(() => {
      expect(getContentTypeDetail).toHaveBeenCalledWith("qaType");
    });
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listContentTypes.mockRejectedValue(new SessionRedirectError());
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-ct-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listContentTypes.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-error").textContent).toBe(
      `${DEV_MSG.CT_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    listContentTypes.mockRejectedValue(new Error("network down"));
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-error").textContent).toBe(
      `${DEV_MSG.CT_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-ct-table")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    listContentTypes.mockRejectedValue("boom");
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-error").textContent).toBe(DEV_MSG.CT_ERROR);
  });

  it("unwraps ContentTypeList envelope instead of throwing into the section boundary (#3706)", async () => {
    listContentTypes.mockResolvedValue({
      ContentTypeList: {
        ContentType: [
          {
            name: "percPage",
            label: "Page",
            description: "Page type",
            guid: { stringValue: "0-2-301", type: 2, uuid: 301 },
          },
        ],
      },
    });
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("Page");
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
    expect(screen.queryByTestId("developer-section-error")).toBeNull();
    expect(screen.queryByText(/Unable to load/i)).toBeNull();
  });

  it("does not crash when a row label is a non-string object (#3706)", async () => {
    listContentTypes.mockResolvedValue([
      {
        name: "percPage",
        label: { value: "Page" },
        description: { $: "nested" },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
    expect(screen.queryByTestId("developer-section-error")).toBeNull();
  });

  it("shows empty state for empty-collection beans instead of throwing (#3706)", async () => {
    listContentTypes.mockResolvedValue({ empty: true });
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-section-error")).toBeNull();
  });

  it("exposes Open when name is a JAXB wrap and guid is present (#3810)", async () => {
    listContentTypes.mockResolvedValue([
      {
        name: { value: "percPage" },
        label: { $: "Page" },
        guid: { hostId: 0, type: 2, uuid: 301 },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-open")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-open").getAttribute("data-ct-name")).toBe(
      "percPage",
    );
    expect(screen.getByTestId("developer-ct-open").getAttribute("aria-label")).toMatch(
      /Open Page/i,
    );
  });

  it("exposes Open from guid when name is empty (#3810)", async () => {
    listContentTypes.mockResolvedValue([
      {
        label: "Untitled",
        guid: { stringValue: "0-2-9" },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-open")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-open").getAttribute("data-ct-name")).toBe(
      "0-2-9",
    );
  });

  it("hides Open when name and guid are both missing (#3810)", async () => {
    listContentTypes.mockResolvedValue([{ label: "Broken" }]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ct-open")).toBeNull();
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("Broken");
  });

  it("Open mounts content-type detail and Object ACL (#3810)", async () => {
    listContentTypes.mockResolvedValue([
      {
        name: "percPage",
        label: "Page",
        guid: { stringValue: "0-2-301" },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-acl-stub")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-2-301",
    );
    expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-kind")).toBe(
      "content-type",
    );
  });

  it("names the load failure and offers Retry instead of an empty catalog (#5993)", async () => {
    listContentTypes.mockRejectedValue(new Error("network down"));
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-error").textContent).toBe(
      `${DEV_MSG.CT_ERROR} network down`,
    );
    expect(screen.getByTestId("developer-ct-retry")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-retry").textContent).toBe(DEV_MSG.CT_RETRY);
    expect(screen.queryByTestId("developer-ct-empty")).toBeNull();
    expect(screen.queryByTestId("developer-ct-table")).toBeNull();
  });

  it("Retry reloads the catalog after a load failure (#5993)", async () => {
    listContentTypes
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce([
        {
          name: "percPage",
          label: "Page",
          description: "Page type",
          guid: { stringValue: "0-1-2", longValue: 2 },
        },
      ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-retry")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(listContentTypes).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("developer-ct-error")).toBeNull();
    expect(screen.queryByTestId("developer-ct-empty")).toBeNull();
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
  });

  it("shows import wizard on the catalog (#4034)", async () => {
    listContentTypes.mockResolvedValue([
      {
        name: "percPage",
        label: "Page",
        guid: { stringValue: "0-2-301" },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-import")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-import-file")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-import-submit")).toBeTruthy();
  });

  async function openCopyForm() {
    listContentTypes.mockResolvedValue([
      {
        name: "percPage",
        label: "Page",
        guid: { stringValue: "0-2-301" },
      },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-form")).toBeTruthy();
    });
  }

  it("review step discloses deep-copy scope before posting (#6480)", async () => {
    await openCopyForm();
    expect(screen.getByTestId("developer-ct-copy-review")).toBeDisabled();
    expect(screen.getByTestId("developer-ct-copy-scope").textContent).toContain(
      "Deep copy",
    );
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "bad name" },
    });
    expect(screen.getByTestId("developer-ct-copy-review")).toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-review"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-confirm")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-copy-confirm").textContent).toContain(
      "percPageCopy",
    );
    expect(screen.getByTestId("developer-ct-copy-scope").textContent).toContain(
      "Deep copy",
    );
    expect(copyContentType).not.toHaveBeenCalled();
  });

  it("cancel dismisses the clone without posting (#6480)", async () => {
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-copy-form")).toBeNull();
    });
    expect(copyContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
  });

  it("focuses the copy-name input when the copy form opens (#7344)", async () => {
    await openCopyForm();
    expect(screen.getByTestId("developer-ct-copy-name")).toHaveFocus();
  });

  it("Escape cancels the copy without posting (#7344)", async () => {
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ct-copy-name"), {
      key: "Escape",
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-copy-form")).toBeNull();
    });
    expect(copyContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
  });

  it("returns focus to the catalog Copy button after Escape (#7344)", async () => {
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ct-copy-name"), {
      key: "Escape",
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-copy-form")).toBeNull();
    });
    expect(screen.getByTestId("developer-ct-copy")).toHaveFocus();
  });

  it("returns focus to the catalog Copy button after Cancel (#7344)", async () => {
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-copy-form")).toBeNull();
    });
    expect(copyContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-copy")).toHaveFocus();
  });

  it("back returns to the name step without posting (#6480)", async () => {
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-review"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-form")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-ct-copy-name") as HTMLInputElement).value,
    ).toBe("percPageCopy");
    // #7354: Back from the confirm step re-shows the name step, so the
    // deterministic autofocus effect re-runs and focus returns to the input.
    expect(screen.getByTestId("developer-ct-copy-name")).toHaveFocus();
    expect(copyContentType).not.toHaveBeenCalled();
  });

  it("cancel from the confirm step dismisses without posting (#6480)", async () => {
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-review"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-copy-confirm")).toBeNull();
    });
    expect(screen.queryByTestId("developer-ct-copy-form")).toBeNull();
    expect(copyContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
  });

  it("confirm posts the clone and opens the new detail (#6480)", async () => {
    copyContentType.mockResolvedValue({
      name: "percPageCopy",
      label: "Page Copy",
      guid: { stringValue: "0-2-302" },
    });
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPageCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-review"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-submit"));
    await waitFor(() => {
      expect(copyContentType).toHaveBeenCalledWith("percPage", "percPageCopy");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
  });

  it("failed clone keeps the name step with a named error and no new row (#6480)", async () => {
    copyContentType.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    await openCopyForm();
    fireEvent.change(screen.getByTestId("developer-ct-copy-name"), {
      target: { value: "percPage" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-review"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-copy-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-copy-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-copy-error").textContent).toBe(
      `${DEV_MSG.CT_COPY_ERROR} (409)`,
    );
    // Back at the name step with the typed name preserved; no detail opened.
    expect(screen.getByTestId("developer-ct-copy-form")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-ct-copy-name") as HTMLInputElement).value,
    ).toBe("percPage");
    expect(screen.queryByTestId("developer-ct-detail")).toBeNull();
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("percPage");
  });

  it("filters content types client-side via developer-ct-search without refetching", async () => {
    listContentTypes.mockResolvedValue([
      { name: "percPage", label: "Page", description: "Standard page", id: 301 },
      { name: "percEvent", label: "Event", description: "Calendar event", id: 302 },
    ]);
    render(<ContentTypesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-table")).toBeTruthy();
    });
    expect(listContentTypes).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByTestId("developer-ct-search"), {
      target: { value: "event" },
    });
    expect(screen.getByTestId("developer-ct-table").textContent).toContain("Event");
    expect(screen.getByTestId("developer-ct-table").textContent).not.toContain("Standard page");
    expect(listContentTypes).toHaveBeenCalledTimes(1);
  });

  it("auto-opens the deep-link target object (#8179)", async () => {
    listContentTypes.mockResolvedValue([
      { name: "percPage", label: "Page", description: "Standard page", id: 301 },
    ]);
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "content-types", objectId: "percPage" }}
      >
        <ContentTypesPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    });
  });

  it("surfaces a missing-object notice when the target is gone (#8179)", async () => {
    listContentTypes.mockResolvedValue([
      { name: "percPage", label: "Page", description: "Standard page", id: 301 },
    ]);
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "content-types", objectId: "percGone" }}
      >
        <ContentTypesPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-object-target-notice")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-object-target-notice").textContent,
    ).toContain("percGone");
    expect(screen.queryByTestId("developer-ct-detail")).toBeNull();
  });
});
