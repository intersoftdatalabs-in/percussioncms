/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  copyTemplate,
  deleteTemplate,
  getTemplateDetail,
  listSlots,
  lockTemplate,
  unlockTemplate,
  updateTemplateDetail,
} from "../../../main/ts/api/developer/assemblyApi";
import * as importExportApi from "../../../main/ts/api/developer/templateImportExport";
import { TemplateDetailPanel } from "../../../main/ts/developer/TemplateDetailPanel";
import type { LabelSaveEntryState } from "../../../main/ts/developer/TemplateDetailPanel";
import {
  isLabelSaveBlocked,
  shouldReportLabelLockError,
} from "../../../main/ts/developer/TemplateDetailPanel";
import { TPL_DESC_MSG } from "../../../main/ts/developer/templateDescriptionMessages";
import { TPL_LABEL_MSG } from "../../../main/ts/developer/templateLabelMessages";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import * as sourceViewer from "../../../main/ts/developer/templateSourceViewer";

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  copyTemplate: vi.fn(),
  getTemplateDetail: vi.fn(),
  listSlots: vi.fn().mockResolvedValue([]),
  updateTemplateDetail: vi.fn(),
  deleteTemplate: vi.fn(),
  lockTemplate: vi.fn(),
  unlockTemplate: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/velocitySnippetsApi", () => ({
  listVelocitySnippets: vi.fn().mockResolvedValue([
    {
      id: "misc.inner",
      title: "inner",
      category: "misc",
      insertText: "#inner()",
    },
  ]),
}));

vi.mock("../../../main/ts/api/developer/templateImportExport", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/templateImportExport")>();
  return {
    ...actual,
    exportTemplate: vi.fn(),
    downloadXmlFile: vi.fn(),
  };
});

// ObjectAclSection loads ACL via separate API; stub so detail-load stays isolated.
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

const copyTemplateMock = vi.mocked(copyTemplate);
const getTemplateDetailMock = vi.mocked(getTemplateDetail);
const listSlotsMock = vi.mocked(listSlots);
const updateTemplateDetailMock = vi.mocked(updateTemplateDetail);
const deleteTemplateMock = vi.mocked(deleteTemplate);
const lockTemplateMock = vi.mocked(lockTemplate);
const unlockTemplateMock = vi.mocked(unlockTemplate);
const exportTemplate = importExportApi.exportTemplate as ReturnType<typeof vi.fn>;
const downloadXmlFile = importExportApi.downloadXmlFile as ReturnType<typeof vi.fn>;

const multiLineSource = "<html>\n<body>$sys.variables\n</body>\n</html>";

const sampleDetail = {
  name: "perc.page",
  label: "Page",
  description: "Page template",
  templateSource: multiLineSource,
  bindings: [{ executionOrder: 1, variable: "$x", expression: "1" }],
  slots: [{ name: "target", label: "Target" }],
  designGaps: [{ message: "read-only" }],
};

describe("TemplateDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    copyTemplateMock.mockReset();
    getTemplateDetailMock.mockReset();
    listSlotsMock.mockReset();
    listSlotsMock.mockResolvedValue([]);
    updateTemplateDetailMock.mockReset();
    deleteTemplateMock.mockReset();
    lockTemplateMock.mockReset();
    unlockTemplateMock.mockReset();
    lockTemplateMock.mockResolvedValue({ locker: "Admin", remainingTime: 30 });
    unlockTemplateMock.mockResolvedValue(undefined);
    updateTemplateDetailMock.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      ...body,
    }));
    exportTemplate.mockReset();
    downloadXmlFile.mockReset();
    exportTemplate.mockResolvedValue({
      xml: "<assembly-template><name>perc.page</name></assembly-template>",
      filename: "perc.page.xml",
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as { I18N?: unknown }).I18N;
  });

  it("loads detail on success with bindings slots and source", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
    ]);
    const onBack = vi.fn();
    render(<TemplateDetailPanel idOrName="perc.page" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-title").textContent).toContain("Page");
    expect(screen.getByTestId("developer-tpl-bindings")).toBeTruthy();
    const bindingsTable = screen.getByTestId("developer-tpl-bindings-table");
    expect(bindingsTable.tagName).toBe("TABLE");
    expect(
      Array.from(bindingsTable.querySelectorAll("thead th")).map((th) => th.textContent),
    ).toEqual([
      DEV_MSG.TPL_COL_ORDER,
      DEV_MSG.TPL_COL_VARIABLE,
      DEV_MSG.TPL_COL_EXPRESSION,
      DEV_MSG.TPL_COL_ACTIONS,
    ]);
    expect(screen.getByTestId("developer-tpl-binding-row-0")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-slots")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-lines")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-ln-1")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-ln-4")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-copy")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-snippet-open")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-tpl-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("hides the decorative line-number gutter from assistive tech", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-source-lines")).toBeTruthy();
    });
    const gutter = screen.getByTestId("developer-tpl-source-lines");
    expect(gutter.getAttribute("aria-hidden")).toBe("true");
    expect(gutter.hasAttribute("aria-label")).toBe(false);
  });

  it("opens snippet library and inserts catalog text into source", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      templateSource: "PREFIX",
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
    });
    const ta = screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement;
    ta.setSelectionRange(6, 6);
    fireEvent.click(screen.getByTestId("developer-tpl-snippet-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-snippet-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-snippet-row-misc.inner"));
    fireEvent.click(screen.getByTestId("developer-tpl-snippet-insert"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement).value,
      ).toBe("PREFIX#inner()");
    });
    expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(
      /Snippet inserted/i,
    );
    expect(screen.queryByTestId("developer-tpl-snippet-dialog")).toBeNull();
  });

  it("shows Show more for long binding expressions and toggles expand", async () => {
    const longExpr =
      "$sys.item.fields.title + $sys.item.fields.summary + $sys.variables.site + $sys.page";
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      templateSource: multiLineSource,
      bindings: [
        { executionOrder: 1, variable: "$short", expression: "1" },
        { executionOrder: 2, variable: "$long", expression: longExpr },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-expr-1")).toBeTruthy();
    });

    // Short expression: no expand control
    expect(screen.queryByTestId("developer-tpl-binding-expr-expand-0")).toBeNull();

    // Long expression: Show more present, aria-expanded false
    const expandBtn = screen.getByTestId("developer-tpl-binding-expr-expand-1");
    expect(expandBtn.textContent).toMatch(/Show more/i);
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");

    const expr = screen.getByTestId("developer-tpl-binding-expr-1") as HTMLTextAreaElement;
    expect(expr.value).toBe(longExpr);
    expect(expr.style.maxWidth).toBe("320px");
    expect(expr.style.overflow).toBe("hidden");

    fireEvent.click(expandBtn);
    expect(expandBtn.getAttribute("aria-expanded")).toBe("true");
    expect(expandBtn.textContent).toMatch(/Show less/i);
    expect(expr.style.overflow).toBe("auto");

    fireEvent.click(expandBtn);
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");
    expect(expandBtn.textContent).toMatch(/Show more/i);
  });

  it("shows empty bindings slots and source sections when detail has none", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.empty",
      label: "Empty",
      bindings: [],
      slots: [],
      templateSource: "",
      designGaps: [],
    });
    listSlotsMock.mockResolvedValue([]);
    render(<TemplateDetailPanel idOrName="perc.empty" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-title")).toBeTruthy();
    });
    const bindings = screen.getByTestId("developer-tpl-bindings");
    expect(bindings.textContent).toContain(DEV_MSG.TPL_NONE);
    expect(screen.queryByTestId("developer-tpl-bindings-table")).toBeNull();

    const slots = screen.getByTestId("developer-tpl-slots");
    expect(slots.textContent).toContain(DEV_MSG.TPL_NONE);
    expect(screen.queryByTestId("developer-tpl-slots-table")).toBeNull();

    expect(screen.getByTestId("developer-tpl-source")).toBeTruthy();
    const sourceEdit = screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement;
    expect(sourceEdit.value).toBe("");
  });

  it("renders the editable Database publishing tab for $db.* bindings (#8068)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.db",
      label: "DB template",
      templateSource: multiLineSource,
      bindings: [
        { executionOrder: 1, variable: "$sys.template", expression: "t" },
        { executionOrder: 2, variable: "$db.database", expression: "pubdb" },
        { executionOrder: 3, variable: "$DB.RESOURCE", expression: "res" },
      ],
      slots: [],
      designGaps: [],
    });
    render(<TemplateDetailPanel idOrName="perc.db" onBack={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-tab-db-targets")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-db-targets"));
    const section = screen.getByTestId("developer-tpl-db-targets");
    expect(section.textContent).toContain(DEV_MSG.TPL_DB_CONNECTION_HEADING);
    const dbTargetsTable = screen.getByTestId("developer-tpl-db-targets-table");
    expect(dbTargetsTable.tagName).toBe("TABLE");
    expect(dbTargetsTable.querySelectorAll("thead th")).toHaveLength(4);
    expect(dbTargetsTable.querySelectorAll("tbody tr")).toHaveLength(2);
    // Exactly the $db.* rows: non-DB bindings stay out of the DB targets table.
    expect(screen.getByTestId("developer-tpl-db-target-row-0").textContent).toContain(
      "$db.database",
    );
    expect(screen.getByTestId("developer-tpl-db-target-row-1").textContent).toContain(
      "$DB.RESOURCE",
    );
    expect(screen.queryByTestId("developer-tpl-db-target-row-2")).toBeNull();
    expect(section.textContent).not.toContain("$sys.template");
    expect(
      (screen.getByTestId("developer-tpl-db-field-database") as HTMLInputElement).value,
    ).toBe("pubdb");
  });

  it("allows adding and editing DB target tables in the Database publishing tab (#8068)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      templateSource: multiLineSource,
      bindings: [{ executionOrder: 1, variable: "$x", expression: "1" }],
      slots: [],
      designGaps: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => {}} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-tab-db-targets")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-db-targets"));
    expect(screen.getByTestId("developer-tpl-db-targets").textContent).toContain(
      DEV_MSG.TPL_DB_TABLES_NONE,
    );

    // Add parent table ($db.parent), then edit its value
    fireEvent.click(screen.getByTestId("developer-tpl-db-target-add"));
    expect(screen.getByTestId("developer-tpl-db-target-row-0").textContent).toContain("$db.parent");
    fireEvent.change(screen.getByTestId("developer-tpl-db-field-parent"), {
      target: { value: "'RXS_CT_ARTICLE'" },
    });
    expect(
      (screen.getByTestId("developer-tpl-db-target-expr-0") as HTMLInputElement).value,
    ).toBe("'RXS_CT_ARTICLE'");
  });

  it("shows live highlight alongside the editor with no toggle, plus copy feedback (#8004)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      templateSource: multiLineSource,
    });
    const copySpy = vi.spyOn(sourceViewer, "copyTextToClipboard").mockResolvedValue(true);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
    });

    // Highlighting is active automatically: preview mirror and first
    // highlighted line render together with the always-mounted editor.
    expect(screen.queryByTestId("developer-tpl-source-mode")).toBeNull();
    expect(screen.getByTestId("developer-tpl-source-preview")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-hl-1")).toBeTruthy();

    fireEvent.click(screen.getByTestId("developer-tpl-source-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-source-copy-feedback").textContent).toMatch(
        /Copied/i,
      );
    });
    expect(copySpy).toHaveBeenCalledWith(multiLineSource);

    // Editing keeps the highlight mirror mounted and in sync.
    const ta = screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: "$newVar" } });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-source-hl-1").textContent).toContain(
        "$newVar",
      );
    });
    expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
  });

  it("labels the source editor and hides the highlight mirror from assistive tech (#5626, #8004)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      templateSource: multiLineSource,
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
    });

    // Edit textarea carries the visible section heading as its accessible name.
    const editBox = screen.getByRole("textbox", { name: "Template source" });
    expect(editBox.getAttribute("data-testid")).toBe("developer-tpl-source-edit");

    // The highlight mirror duplicates the textarea value, so it stays
    // decorative: hidden from assistive tech, never a labelled region.
    const preview = screen.getByTestId("developer-tpl-source-preview");
    expect(preview.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("region", { name: "Template source" })).toBeNull();
  });

  it("mounts ObjectAclSection with template kind and object guid (#3319)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: { stringValue: "0-4-42" },
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-acl-stub")).toBeTruthy();
    });
    const acl = screen.getByTestId("developer-tpl-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("template");
    expect(acl.getAttribute("data-object-guid")).toBe("0-4-42");
    expect(screen.getByTestId("developer-tpl-detail-guid").textContent).toBe("0-4-42");
  });

  it("uses catalogGuid fallback when detail guid has no stringValue (#3319)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
    });
    render(
      <TemplateDetailPanel
        idOrName="perc.page"
        catalogGuid="0-4-7"
        onBack={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-guid").textContent).toBe("0-4-7");
    expect(screen.getByTestId("developer-tpl-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-4-7",
    );
  });

  it("uses guidString when nested guid is absent (#3319)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: "0-4-19",
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-guid").textContent).toBe("0-4-19");
    expect(screen.getByTestId("developer-tpl-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-4-19",
    );
  });

  it("synthesizes object guid from templateId when guid is omitted (#3319)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: undefined,
      templateId: 12,
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-guid").textContent).toBe("0-4-12");
    expect(screen.getByTestId("developer-tpl-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-4-12",
    );
  });

  it("passes empty guid to ObjectAclSection when none can be resolved (#3319)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.empty",
      label: "Empty",
      guid: undefined,
      guidString: undefined,
    });
    render(<TemplateDetailPanel idOrName="perc.empty" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-guid").textContent).toBe("—");
    expect(screen.getByTestId("developer-tpl-acl-stub").getAttribute("data-object-guid")).toBe("");
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getTemplateDetailMock.mockRejectedValue(new SessionRedirectError());
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-tpl-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-tpl-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getTemplateDetailMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-error").textContent).toBe(
      `${DEV_MSG.TPL_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getTemplateDetailMock.mockRejectedValue(new Error("network down"));
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-error").textContent).toBe(
      `${DEV_MSG.TPL_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-tpl-detail-title")).toBeNull();
  });

  it("shows fallback for non-Error rejection", async () => {
    getTemplateDetailMock.mockRejectedValue("boom");
    render(<TemplateDetailPanel idOrName="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-error").textContent).toBe(
      DEV_MSG.TPL_DETAIL_ERROR,
    );
  });

  it("keeps load errors inside the detail panel (#3377)", async () => {
    getTemplateDetailMock.mockRejectedValue(new Error("missing field"));
    render(
      <div>
        <div data-testid="developer-chrome">Developer chrome</div>
        <TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />
      </div>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-chrome")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-detail")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-back")).toBeTruthy();
    expect(screen.queryByTestId("route-error")).toBeNull();
    expect(screen.queryByText(/Unable to load Developer/i)).toBeNull();
  });

  it("shows one Jackson binding object as a binding row (#5409)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      templateSource: "<p/>",
      bindings: { executionOrder: 0, variable: "$qa", expression: 1 },
      slots: [],
    } as never);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-var-0")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value,
    ).toBe("$qa");
    expect(
      (screen.getByTestId("developer-tpl-binding-expr-0") as HTMLTextAreaElement).value,
    ).toBe("1");
  });

  it("unwraps envelope bindings/slots and stringifies source without crashing (#3377)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      templateSource: { wrapped: true },
      bindings: {
        TemplateBinding: [{ executionOrder: 1, variable: "$x", expression: "1" }],
      },
      slots: { Slot: [{ name: "target", label: "Target" }] },
    } as never);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-bindings-table")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-source-edit")).toBeTruthy();
    expect(screen.queryByTestId("developer-tpl-detail-error")).toBeNull();
    // Dirty check must compare asSourceText(templateSource), not raw envelope
    // (object !== string would incorrectly enable Save).
    expect((screen.getByTestId("developer-tpl-lock-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("does not mark dirty when templateSource is a non-string envelope (#3389 review)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      name: "perc.page",
      label: "Page",
      description: "",
      templateSource: { TemplateSource: "<html/>" },
      bindings: [],
      slots: [],
    } as never);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-save")).toBeTruthy();
    });
    const save = screen.getByTestId("developer-tpl-lock-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const sourceEdit = screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement;
    fireEvent.change(sourceEdit, { target: { value: "<html>edited</html>" } });
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(lockTemplateMock).toHaveBeenCalledWith("perc.page");
    });
    expect(save.disabled).toBe(false);
  });

  it("locks, saves while held, and unlocks (#4454)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-toolbar")).toBeTruthy();
    });
    const save = screen.getByTestId("developer-tpl-lock-save") as HTMLButtonElement;
    const unlock = screen.getByTestId("developer-tpl-lock-cancel") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(unlock.disabled).toBe(true);
    expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Not locked/i);

    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Page template locked" },
    });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(/saved/i);
    });
    fireEvent.click(unlock);
    await waitFor(() => {
      expect(unlockTemplateMock).toHaveBeenCalledWith("perc.page");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Not locked/i);
    });
  });

  it("surfaces lock 409 without enabling save (#4454)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    lockTemplateMock.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Locked by another user" },
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "stolen" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Not locked/i);
    expect((screen.getByTestId("developer-tpl-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("exports design XML from detail (#4057)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-export")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-export"));
    await waitFor(() => {
      expect(exportTemplate).toHaveBeenCalledWith("perc.page");
    });
    expect(downloadXmlFile).toHaveBeenCalledWith(
      "<assembly-template><name>perc.page</name></assembly-template>",
      "perc.page.xml",
    );
  });

  it("surfaces export 404 in the detail banner (#4057)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    exportTemplate.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: { message: "Template not found: missing" },
    });
    render(<TemplateDetailPanel idOrName="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-export")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-export"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error").textContent).toContain(
        DEV_MSG.TPL_EXPORT_NOT_FOUND,
      );
    });
    expect(downloadXmlFile).not.toHaveBeenCalled();
  });

  it("surfaces export 403 non-Admin (#4057)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    exportTemplate.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Forbidden" },
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-export")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-export"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error").textContent).toContain(
        DEV_MSG.TPL_EXPORT_FORBIDDEN,
      );
    });
    expect(downloadXmlFile).not.toHaveBeenCalled();
  });

  it("lists associated sites with name and guid, read-only (#5742)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [
        {
          name: "EI",
          label: "Enterprise Investments",
          guid: { stringValue: "0-4-7", uuid: 7 },
        },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites")).toBeTruthy();
    });
    const sitesTable = screen.getByTestId("developer-tpl-sites-table");
    expect(sitesTable.tagName).toBe("TABLE");
    expect(sitesTable.querySelectorAll("thead th")).toHaveLength(4);
    expect(screen.getByTestId("developer-tpl-sites-row-0")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-sites-name-0").textContent).toContain("EI");
    expect(screen.getByTestId("developer-tpl-sites-guid-0").textContent).toContain("0-4-7");
  });

  it("shows sites empty state when no site uses the template (#5742)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-sites-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-tpl-sites-table")).toBeNull();
  });

  it("save PUT omits associatedSites when unchanged (#8177)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [{ name: "EI", label: "EI", guid: { stringValue: "0-4-7", uuid: 7 } }],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toContain("percImage");
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls[0][1] as Record<string, unknown>;
    expect("associatedSites" in body).toBe(false);
  });

  it("adding a site sends associatedSites on save PUT (#8177)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-sites-input"), {
      target: { value: "EI" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-sites-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites-name-0").textContent).toContain("EI");
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls[0][1] as Record<string, unknown>;
    expect(body["associatedSites"]).toEqual([{ name: "EI" }]);
  });

  it("removing a site sends the reduced list on save PUT (#8177)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [
        { name: "EI", label: "EI", guid: { stringValue: "0-4-7", uuid: 7 } },
        { name: "Corp", label: "Corp", guid: { stringValue: "0-4-9", uuid: 9 } },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-sites-remove-0"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-sites-name-1")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls[0][1] as Record<string, unknown>;
    const sites = body["associatedSites"] as Array<Record<string, unknown>>;
    expect(sites).toHaveLength(1);
    expect(sites[0]["name"]).toBe("Corp");
  });

  it("disables site editing when associations failed to load (#8177)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [],
      designGaps: [{ code: "TPL_SITE_ASSOC_LOAD", message: "load failed" }],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites-gap")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    expect(
      (screen.getByTestId("developer-tpl-sites-input") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-tpl-sites-add") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("duplicate site names are rejected in the add box (#8177)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedSites: [{ name: "EI", label: "EI", guid: { stringValue: "0-4-7", uuid: 7 } }],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-sites-input"), {
      target: { value: "ei" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-sites-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-sites-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-tpl-sites-name-1")).toBeNull();
  });

  it("lists associated content types with name and guid (#4461)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [
        {
          name: "percPage",
          label: "Page",
          guid: { stringValue: "0-6-311", uuid: 311 },
        },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    const ctTable = screen.getByTestId("developer-tpl-ct-table");
    expect(ctTable.tagName).toBe("TABLE");
    expect(ctTable.querySelectorAll("thead th")).toHaveLength(4);
    expect(screen.getByTestId("developer-tpl-ct-row-0")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toContain("percPage");
    expect(screen.getByTestId("developer-tpl-ct-guid-0").textContent).toContain("0-6-311");
    expect((screen.getByTestId("developer-tpl-ct-add") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-tpl-ct-remove-0") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("locks then add/remove content types and save keeps lock (#4461)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-name-1").textContent).toContain("percImage");
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-remove-0"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-ct-name-1")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      associatedContentTypes?: { name?: string }[];
    };
    expect(body.associatedContentTypes).toEqual([{ name: "percImage" }]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toBe("Not locked");
    });
  });

  it("remove after add+save PUTs remaining associatedContentTypes without removed type (#4465)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
    });
    updateTemplateDetailMock.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      ...body,
      associatedContentTypes: (body.associatedContentTypes || []).map((r: { name?: string }) => ({
        name: r.name,
        label: r.name,
        guid: r.name === "percPage" ? { stringValue: "0-6-311", uuid: 311 } : { stringValue: "0-6-312", uuid: 312 },
      })),
    }));
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "percImageAsset" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-add"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toBe("Not locked");
    });
    // Save releases the lock (#8000): re-acquire before the second edit/save.
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-name-1").textContent).toContain("percImageAsset");
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-remove-1"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-ct-name-1")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      associatedContentTypes?: { name?: string }[];
    };
    expect(body.associatedContentTypes).toBeDefined();
    expect(body.associatedContentTypes?.map((r) => r.name)).toEqual(["percPage"]);
  });

  it("remove last content type PUTs empty associatedContentTypes (#4465)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-remove-0"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      associatedContentTypes?: { name?: string }[];
    };
    expect(body.associatedContentTypes).toEqual([]);
  });

  it("guid-only add omits name from PUT payload (#4464)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "0-6-312" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-guid-0").textContent).toContain("0-6-312");
    });
    expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toBe("—");
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      associatedContentTypes?: { name?: string; guid?: { stringValue?: string } }[];
    };
    expect(body.associatedContentTypes).toEqual([{ guid: { stringValue: "0-6-312" } }]);
  });

  it("Escape clears the content-type add draft without staging (#7391)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "stale-draft" },
    });
    expect((screen.getByTestId("developer-tpl-ct-input") as HTMLInputElement).value).toBe(
      "stale-draft",
    );
    fireEvent.keyDown(screen.getByTestId("developer-tpl-ct-input"), {
      key: "Escape",
    });
    expect((screen.getByTestId("developer-tpl-ct-input") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("developer-tpl-ct-table")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Escape clears a duplicate content-type error without staging (#7391)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "percPage" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-error")).toBeTruthy();
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-ct-input"), {
      key: "Escape",
    });
    expect((screen.getByTestId("developer-tpl-ct-input") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("developer-tpl-ct-error")).toBeNull();
    expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toContain("percPage");
    expect(screen.queryByTestId("developer-tpl-ct-name-1")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Escape returns focus to the content-type add input (#7391)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    const input = screen.getByTestId("developer-tpl-ct-input");
    (input as HTMLInputElement).focus();
    fireEvent.change(input, { target: { value: "stale-draft" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect((input as HTMLInputElement).value).toBe("");
    expect(input).toHaveFocus();
  });

  it("Enter still stages the content-type draft (#7391)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      associatedContentTypes: [],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-assoc")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-content-types"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-ct-input"), {
      target: { value: "percImage" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-ct-input"), {
      key: "Enter",
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toContain("percImage");
    });
    expect((screen.getByTestId("developer-tpl-ct-input") as HTMLInputElement).value).toBe("");
  });

  it("sets the description only after success and leaves label, source, bindings, slots, and content types", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5409tpl",
      label: "QA template",
      description: "Folder list",
      assembler: "Java/global/percussion/assembly/htmlAssembler",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...userDetail, description: "note" });
    const onSaved = vi.fn();
    render(
      <TemplateDetailPanel idOrName="qa5409tpl" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
        "Folder list",
      );
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-save"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-tpl-set-description-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: " note " },
    });
    expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
      "Folder list",
    );
    expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-cancel"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
      "Folder list",
    );

    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateTemplateDetailMock).toHaveBeenCalledWith("qa5409tpl", { description: "note" });
    const sent = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("templateSource");
    expect(sent).not.toHaveProperty("bindings");
    expect(sent).not.toHaveProperty("slots");
    expect(sent).not.toHaveProperty("associatedContentTypes");
    expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
      "note",
    );
    expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe("note");
    expect(screen.getByTestId("developer-tpl-set-description-notice").textContent).toBe(
      TPL_DESC_MSG.SAVED,
    );
    expect(screen.getByTestId("developer-tpl-detail-name").textContent).toBe("qa5409tpl");
    expect((screen.getByTestId("developer-tpl-label") as HTMLInputElement).value).toBe("QA template");
    expect((screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement).value).toBe(
      "<p>stay</p>",
    );
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe("$qa");
    expect(
      (screen.getByTestId("developer-tpl-slot-check-name:target") as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toBe("percPage");
  });

  it("clears a blank description and keeps the previous description on 400, 403, and 409", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5409tpl",
      label: "QA template",
      description: "Folder list",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
      associatedContentTypes: [{ name: "percPage", guid: { stringValue: "0-6-311" } }],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...userDetail, description: "" });
    render(<TemplateDetailPanel idOrName="qa5409tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-tpl-set-description-save")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-notice").textContent).toBe(
        TPL_DESC_MSG.CLEARED,
      );
    });
    expect(updateTemplateDetailMock).toHaveBeenCalledWith("qa5409tpl", { description: "" });
    expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
      "",
    );
    expect((screen.getByTestId("developer-tpl-label") as HTMLInputElement).value).toBe("QA template");

    for (const status of [400, 403, 409]) {
      updateTemplateDetailMock.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
      fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-tpl-set-description-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-tpl-set-description-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
        "",
      );
      expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe("$qa");
      fireEvent.click(screen.getByTestId("developer-tpl-set-description-cancel"));
    }
  });

  it("does not show a description when the update changes the label or drops bindings", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5409tpl",
      label: "QA template",
      description: "Folder list",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({
      ...userDetail,
      description: "note",
      label: "Renamed",
      bindings: [],
    });
    render(<TemplateDetailPanel idOrName="qa5409tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-error").textContent).toContain(
        TPL_DESC_MSG.ERROR,
      );
    });
    expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
      "Folder list",
    );
    expect((screen.getByTestId("developer-tpl-label") as HTMLInputElement).value).toBe("QA template");
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe("$qa");
  });

  it("sets the label only after success and leaves description, source, bindings, slots, and content types", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5407tpl",
      label: "QA template",
      description: "Folder list",
      assembler: "Java/global/percussion/assembly/htmlAssembler",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...userDetail, label: "note" });
    const onSaved = vi.fn();
    render(
      <TemplateDetailPanel idOrName="qa5407tpl" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
        "QA template",
      );
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-save"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: " note " },
    });
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "QA template",
    );
    expect((screen.getByTestId("developer-tpl-label") as HTMLInputElement).value).toBe("QA template");
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-cancel"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "QA template",
    );

    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateTemplateDetailMock).toHaveBeenCalledWith("qa5407tpl", { label: "note" });
    const sent = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("name");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("templateSource");
    expect(sent).not.toHaveProperty("bindings");
    expect(sent).not.toHaveProperty("slots");
    expect(sent).not.toHaveProperty("associatedContentTypes");
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "note",
    );
    expect((screen.getByTestId("developer-tpl-label") as HTMLInputElement).value).toBe("note");
    expect(screen.getByTestId("developer-tpl-set-label-notice").textContent).toBe(TPL_LABEL_MSG.SAVED);
    expect(screen.getByTestId("developer-tpl-detail-name").textContent).toBe("qa5407tpl");
    expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );
    expect(screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description")).toBe(
      "Folder list",
    );
    expect((screen.getByTestId("developer-tpl-source-edit") as HTMLTextAreaElement).value).toBe(
      "<p>stay</p>",
    );
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe("$qa");
    expect(
      (screen.getByTestId("developer-tpl-slot-check-name:target") as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByTestId("developer-tpl-ct-name-0").textContent).toBe("percPage");
  });

  it("blocks a blank label save with a named required alert and keeps the stored label", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5407tpl",
      label: "QA template",
      description: "Folder list",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
      associatedContentTypes: [{ name: "percPage", guid: { stringValue: "0-6-311" } }],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...userDetail, label: "qa5407tpl" });
    render(<TemplateDetailPanel idOrName="qa5407tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-tpl-set-label-save")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    // #7392: a blank draft blocks the PUT before it fires — the stored
    // label is kept and a named required-field alert shows (#7345 pattern).
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-error")).toHaveTextContent(
        TPL_LABEL_MSG.REQUIRED,
      );
    });
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-set-label-error")).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "QA template",
    );
    expect(screen.getByTestId("developer-tpl-detail-name").textContent).toBe("qa5407tpl");
    expect((screen.getByTestId("developer-tpl-label") as HTMLInputElement).value).toBe(
      "QA template",
    );
    expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );
    // The editor stays open so the operator can fix the draft; Escape
    // cancels without writing (#7390).
    expect(screen.getByTestId("developer-tpl-set-label-editor")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("developer-tpl-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "QA template",
    );
  });

  it("keeps the name on 400, 403, and 409 label saves", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5407tpl",
      label: "QA template",
      description: "Folder list",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
      associatedContentTypes: [{ name: "percPage", guid: { stringValue: "0-6-311" } }],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...userDetail, label: "qa5407tpl" });
    render(<TemplateDetailPanel idOrName="qa5407tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-tpl-set-label-save")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "later" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-cancel"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();

    for (const status of [400, 403, 409]) {
      updateTemplateDetailMock.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
      fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-tpl-set-label-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-tpl-set-label-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
        "QA template",
      );
      expect(screen.getByTestId("developer-tpl-detail-name").textContent).toBe("qa5407tpl");
      expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe(
        "Folder list",
      );
      fireEvent.click(screen.getByTestId("developer-tpl-set-label-cancel"));
    }
  });

  it("does not show a label when the update clears the name or changes the description", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5407tpl",
      label: "QA template",
      description: "Folder list",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    updateTemplateDetailMock.mockResolvedValue({
      ...userDetail,
      label: "note",
      name: "",
      description: "changed",
      bindings: [],
    });
    render(<TemplateDetailPanel idOrName="qa5407tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-error").textContent).toContain(
        TPL_LABEL_MSG.ERROR,
      );
    });
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "QA template",
    );
    expect(screen.getByTestId("developer-tpl-detail-name").textContent).toBe("qa5407tpl");
    expect((screen.getByTestId("developer-tpl-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe("$qa");
  });

  it("disables Save without a PUT when the lock is lost mid-edit (#7399)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa7399tpl",
      label: "QA template",
      description: "Folder list",
      templateSource: "<p>stay</p>",
      bindings: [{ executionOrder: 1, variable: "$qa", expression: "1" }],
      slots: [{ name: "target", label: "Target" }],
    };
    getTemplateDetailMock.mockResolvedValue(userDetail);
    render(<TemplateDetailPanel idOrName="qa7399tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "later" },
    });
    // Lose the lock mid-edit via Cancel (#8000): Cancel releases the lock,
    // discards the draft, and returns to read-only with no PUT.
    fireEvent.click(screen.getByTestId("developer-tpl-lock-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Not locked/i);
    });
    expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "QA template",
    );
  });

  describe("label save entry guards (#7399)", () => {
    const openState: LabelSaveEntryState = {
      hasDetail: true,
      labelEditing: true,
      heldLock: true,
      labelBusy: false,
      labelInflight: false,
      descriptionInflight: false,
      descriptionEditing: false,
      inflight: false,
      busy: false,
    };

    it("allows the save when editing with a held lock and nothing busy", () => {
      expect(isLabelSaveBlocked(openState)).toBe(false);
    });

    it("blocks the save when detail, editing, or lock state forbids it", () => {
      expect(isLabelSaveBlocked({ ...openState, hasDetail: false })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, labelEditing: false })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, heldLock: false })).toBe(true);
    });

    it("blocks the save while any label, description, or main work is in flight", () => {
      expect(isLabelSaveBlocked({ ...openState, labelBusy: true })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, labelInflight: true })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, descriptionInflight: true })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, descriptionEditing: true })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, inflight: true })).toBe(true);
      expect(isLabelSaveBlocked({ ...openState, busy: true })).toBe(true);
    });

    it("reports the lock error only for a mid-edit lock loss", () => {
      const editing = {
        heldLock: false,
        labelEditing: true,
        labelBusy: false,
        descriptionEditing: false,
      };
      expect(shouldReportLabelLockError(editing)).toBe(true);
      expect(shouldReportLabelLockError({ ...editing, heldLock: true })).toBe(false);
      expect(shouldReportLabelLockError({ ...editing, labelEditing: false })).toBe(false);
      expect(shouldReportLabelLockError({ ...editing, labelBusy: true })).toBe(false);
      expect(shouldReportLabelLockError({ ...editing, descriptionEditing: true })).toBe(false);
    });
  });

  it("assigns one catalog slot via checkbox and saves slots on PUT (#5786)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      slots: [{ name: "target", label: "Target" }],
    });
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
      { name: "extra", label: "Extra", description: "Spare slot" },
    ]);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    const save = screen.getByTestId("developer-tpl-lock-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    // Checking one unassigned slot dirties only the slots section.
    fireEvent.click(screen.getByTestId("developer-tpl-slot-check-name:extra"));
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      slots?: Array<{ name?: string }>;
    };
    expect(Array.isArray(body.slots)).toBe(true);
    const names = (body.slots ?? []).map((s) => s.name).sort();
    expect(names).toEqual(["extra", "target"]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(/saved/i);
    });
  });

  it("keeps a lone bare-object slot checked and preserves it on assign (#5786)", async () => {
    // Jackson emits one slot as the object itself, not a one-element array.
    // Dropping it here used to wipe the member on the next full-replace save.
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      slots: {
        name: "target",
        label: "Target",
        guid: { stringValue: "0-5-522" },
      },
    });
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
      { name: "extra", label: "Extra", description: "Spare slot" },
    ]);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    // The lone member must render checked even in bare-object form.
    expect(
      (screen.getByTestId("developer-tpl-slot-check-name:target") as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-slot-check-name:extra"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      slots?: Array<{ name?: string }>;
    };
    const names = (body.slots ?? []).map((s) => s.name).sort();
    // Full replace must keep the pre-existing member, not wipe it.
    expect(names).toEqual(["extra", "target"]);
  });

  it("omits slots from PUT when no slot checkbox changed (#5786)", async () => {    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      slots: [{ name: "target", label: "Target" }],
    });
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
    ]);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Page template locked" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      slots?: unknown;
    };
    // Omit preserves: description-only save must not touch slot membership.
    expect("slots" in body).toBe(false);
  });

  it("unassigns one slot via confirm and renders assigned until success (#6067)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      slots: [
        { name: "target", label: "Target" },
        { name: "extra", label: "Extra" },
      ],
    });
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
      { name: "extra", label: "Extra", description: "Spare slot" },
    ]);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    const targetCheck = () =>
      screen.getByTestId("developer-tpl-slot-check-name:target") as HTMLInputElement;
    expect(targetCheck().checked).toBe(true);

    // Opening the dialog must not unassign: the region still renders assigned.
    fireEvent.click(screen.getByTestId("developer-tpl-slot-unassign-name:target"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    expect(targetCheck().checked).toBe(true);

    // Cancel writes nothing and keeps the mapping.
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(targetCheck().checked).toBe(true);

    // Confirm removes only that slot; the other member stays.
    fireEvent.click(screen.getByTestId("developer-tpl-slot-unassign-name:target"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as {
      slots?: Array<{ name?: string }>;
    };
    expect((body.slots ?? []).map((s) => s.name).sort()).toEqual(["extra"]);
    await waitFor(() => {
      expect(targetCheck().checked).toBe(false);
    });
    expect(
      (screen.getByTestId("developer-tpl-slot-check-name:extra") as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(/saved/i);
  });

  it("keeps the slot mapping when the unassign PUT fails with 409 (#6067)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      slots: [
        { name: "target", label: "Target" },
        { name: "extra", label: "Extra" },
      ],
    });
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
      { name: "extra", label: "Extra", description: "Spare slot" },
    ]);
    updateTemplateDetailMock.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-slot-unassign-name:target"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    // Dialog closed, error surfaced, mapping untouched: still assigned.
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(
      (screen.getByTestId("developer-tpl-slot-check-name:target") as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("restores the slot mapping when a checkbox unassign save fails (#6067)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      slots: [{ name: "target", label: "Target" }],
    });
    listSlotsMock.mockResolvedValue([
      { name: "target", label: "Target", description: "Main slot" },
    ]);
    updateTemplateDetailMock.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    const targetCheck = () =>
      screen.getByTestId("developer-tpl-slot-check-name:target") as HTMLInputElement;
    fireEvent.click(targetCheck());
    expect(targetCheck().checked).toBe(false);
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    // Failed save restores the server membership instead of rendering unassigned.
    expect(targetCheck().checked).toBe(true);
  });

  it("focuses the label input when the editor opens (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    expect(screen.getByTestId("developer-tpl-set-label-input")).toHaveFocus();
  });

  it("Escape cancels the label edit without calling save (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-set-label-text").getAttribute("data-tpl-label")).toBe(
      "Page",
    );
  });

  it("focuses the description input when the editor opens (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-input")).toHaveFocus();
    });
  });

  it("Escape cancels the description edit without calling save (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-tpl-set-description-editor")).toBeNull();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-tpl-set-description-text").getAttribute("data-tpl-description"),
    ).toBe("Page template");
  });

  it("returns focus to the label edit button after Escape (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-tpl-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after Cancel (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-cancel"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-tpl-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after save (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...sampleDetail, label: "note" });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-label-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-set-label-editor")).toBeNull();
    });
    expect(updateTemplateDetailMock).toHaveBeenCalledWith("perc.page", { label: "note" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-label-edit")).toHaveFocus();
    });
    expect(screen.getByTestId("developer-tpl-set-label-notice")).toHaveAttribute("role", "status");
  });

  it("returns focus to the description edit button after Escape (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-tpl-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-tpl-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after Cancel (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-cancel"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-tpl-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-tpl-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after save (#7390)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    updateTemplateDetailMock.mockResolvedValue({ ...sampleDetail, description: "note" });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-tpl-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-description-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-set-description-editor")).toBeNull();
    });
    expect(updateTemplateDetailMock).toHaveBeenCalledWith("perc.page", { description: "note" });
    expect(screen.getByTestId("developer-tpl-set-description-edit")).toHaveFocus();
    expect(screen.getByTestId("developer-tpl-set-description-notice")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("Add binding autofocuses the new row variable input (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-bindings-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-bindings"));
    fireEvent.click(screen.getByTestId("developer-tpl-binding-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-var-1")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-binding-var-1")).toHaveFocus();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Escape reverts a stored binding row without writing (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-var-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-tpl-binding-var-0"), {
      target: { value: "$edited" },
    });
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe(
      "$edited",
    );
    fireEvent.keyDown(screen.getByTestId("developer-tpl-binding-var-0"), {
      key: "Escape",
    });
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe(
      "$x",
    );
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Escape in the expression reverts the row without writing (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-expr-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-tpl-binding-expr-0"), {
      target: { value: "edited" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-binding-expr-0"), {
      key: "Escape",
    });
    expect((screen.getByTestId("developer-tpl-binding-expr-0") as HTMLTextAreaElement).value).toBe(
      "1",
    );
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Escape discards a never-saved row and returns focus to Add (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-bindings-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-bindings"));
    fireEvent.click(screen.getByTestId("developer-tpl-binding-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-var-1")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-tpl-binding-var-1"), {
      target: { value: "$draft" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-binding-var-1"), {
      key: "Escape",
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-binding-var-1")).toBeNull();
    });
    expect(screen.queryByTestId("developer-tpl-binding-row-1")).toBeNull();
    expect(screen.getByTestId("developer-tpl-binding-add")).toHaveFocus();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Remove returns focus to the Add binding button without writing (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-remove-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-bindings"));
    fireEvent.click(screen.getByTestId("developer-tpl-binding-remove-0"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-binding-row-0")).toBeNull();
    });
    expect(screen.getByTestId("developer-tpl-binding-add")).toHaveFocus();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Escape after a sibling removal reverts the surviving row to its own stored values (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      bindings: [
        { executionOrder: 1, variable: "$a", expression: "1" },
        { executionOrder: 2, variable: "$b", expression: "2" },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-remove-1")).toBeTruthy();
    });
    // Remove the first stored row without saving: the survivor shifts to
    // index 0 but must keep its own ($b) stored snapshot, not row A's.
    fireEvent.click(screen.getByTestId("developer-tpl-binding-remove-0"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-binding-expr-1")).toBeNull();
    });
    fireEvent.change(screen.getByTestId("developer-tpl-binding-var-0"), {
      target: { value: "$edited" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-tpl-binding-var-0"), {
      key: "Escape",
    });
    expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe(
      "$b",
    );
    expect((screen.getByTestId("developer-tpl-binding-expr-0") as HTMLTextAreaElement).value).toBe(
      "2",
    );
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("Remove of a non-final row returns focus to the Add binding button (#7425)", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      bindings: [
        { executionOrder: 1, variable: "$a", expression: "1" },
        { executionOrder: 2, variable: "$b", expression: "2" },
      ],
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-binding-remove-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-bindings"));
    // Stable row keys unmount the removed row's own controls, so focus is
    // lost to <body> and returns to Add instead of landing on the next
    // row's Remove button.
    (screen.getByTestId("developer-tpl-binding-remove-0") as HTMLButtonElement).focus();
    fireEvent.click(screen.getByTestId("developer-tpl-binding-remove-0"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-tpl-binding-var-0") as HTMLInputElement).value).toBe(
        "$b",
      );
    });
    expect(screen.getByTestId("developer-tpl-binding-add")).toHaveFocus();
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("defaults to Source tab when non-variant has source, and General when empty or variant", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    const { unmount } = render(
      <TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-tab-source")).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
    unmount();

    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      templateSource: "",
    });
    const { unmount: unmountEmpty } = render(
      <TemplateDetailPanel idOrName="perc.empty" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-tab-general")).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
    unmountEmpty();

    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      variant: true,
    });
    render(<TemplateDetailPanel idOrName="perc.variant" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-tab-general")).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
    expect(screen.queryByTestId("developer-tpl-tab-source")).toBeNull();
    expect(screen.queryByTestId("developer-tpl-tab-bindings")).toBeNull();
  });

  it("filters slots table via developer-tpl-slot-filter", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-slots"));
    const filter = screen.getByTestId("developer-tpl-slot-filter");
    fireEvent.change(filter, { target: { value: "does-not-exist" } });
    expect(screen.getByTestId("developer-tpl-slot-slush-available-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-slot-slush-selected-empty")).toBeTruthy();
    fireEvent.change(filter, { target: { value: "target" } });
    expect(screen.queryByTestId("developer-tpl-slot-slush-selected-empty")).toBeNull();
    expect(screen.getByTestId("developer-tpl-slots-table")).toBeTruthy();
  });

  it("extracts a 409 locker from a string body and retries to lock (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    lockTemplateMock
      .mockRejectedValueOnce({
        status: 409,
        statusText: "Conflict",
        body: "Locked by Mallory at 2026-01-01",
      })
      .mockResolvedValueOnce({
        locker: "Admin",
        lockAcquiredTime: "2026-01-01T00:00:00.000Z",
      });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error").textContent).toContain(
        "Mallory",
      );
    });
    expect(
      (screen.getByTestId("developer-tpl-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("developer-tpl-lock-retry")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-tpl-lock-retry"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    expect(screen.queryByTestId("developer-tpl-lock-retry")).toBeNull();
  });

  it("lock toast shows locker, lock time, and last save (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    lockTemplateMock.mockResolvedValue({
      locker: "Admin",
      lockAcquiredTime: "2026-01-01T00:00:00.000Z",
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-icon"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-toast")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-lock-toast-user").textContent).toContain(
      "Admin",
    );
    expect(screen.getByTestId("developer-tpl-lock-toast-at")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-lock-toast-saved").textContent).toContain(
      "Not saved yet",
    );
    fireEvent.click(screen.getByTestId("developer-tpl-lock-toast-close"));
    // Save, then re-lock: the toast remembers the last save.
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Page template locked" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(
        /saved/i,
      );
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-icon"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-toast-saved").textContent).toContain(
        "Last saved",
      );
    });
  });

  it("save-release 404 is treated as released (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    unlockTemplateMock.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Page template locked" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toBe(
        "Not locked",
      );
    });
    expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_RELEASED,
    );
  });

  it("save-release failure keeps edit mode and surfaces unlock error (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    unlockTemplateMock.mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: null,
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Page template locked" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error").textContent).toContain(
        DEV_MSG.TPL_UNLOCK_ERROR,
      );
    });
    // Still holds the lock so Cancel can retry the release.
    expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toMatch(
      /Locked by/i,
    );
    expect(
      (screen.getByTestId("developer-tpl-lock-cancel") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("cancel discards description drafts with notice (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Dirty description" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-cancel"));
    await waitFor(() => {
      expect(unlockTemplateMock).toHaveBeenCalledWith("perc.page");
    });
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("developer-tpl-description") as HTMLInputElement).value,
    ).toBe("Page template");
    expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED,
    );
    expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toBe(
      "Not locked",
    );
  });

  it("Save stays disabled while the inline label editor is open (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-set-label-edit"));
    // Dirty via the main description, but the open inline editor folds Save off.
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Page template locked" },
    });
    expect(
      (screen.getByTestId("developer-tpl-lock-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("switching templates resets stale lock and conflict state (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    lockTemplateMock.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { locker: "Mallory" },
    });
    const { rerender } = render(
      <TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-retry")).toBeTruthy();
    });
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      name: "perc.other",
      label: "Other",
    });
    rerender(<TemplateDetailPanel idOrName="perc.other" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-tpl-label") as HTMLInputElement).value,
      ).toBe("Other");
    });
    // Stale conflict is gone: Retry hidden, Edit enabled, icon unlocked.
    expect(screen.queryByTestId("developer-tpl-lock-retry")).toBeNull();
    expect(
      (screen.getByTestId("developer-tpl-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.getByTestId("developer-tpl-lock-icon").getAttribute("title")).toBe(
      "Not locked",
    );
  });

  it("save after server rename unlocks with saved identity and does not treat 404 as released (#8008)", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    updateTemplateDetailMock.mockResolvedValueOnce({
      ...sampleDetail,
      name: "perc.page.renamed",
      guid: { stringValue: "0-4-999" },
      description: "Updated",
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Updated" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(unlockTemplateMock).toHaveBeenCalledWith("0-4-999");
    });
    expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_RELEASED,
    );

    // Re-lock and simulate 404 on unlock after rename: must NOT treat 404 as released.
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    updateTemplateDetailMock.mockResolvedValueOnce({
      ...sampleDetail,
      name: "perc.page.renamed2",
      guid: undefined,
      guidString: undefined,
      description: "Updated 2",
    });
    unlockTemplateMock.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    fireEvent.change(screen.getByTestId("developer-tpl-description"), {
      target: { value: "Updated 2" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(unlockTemplateMock).toHaveBeenCalledWith("perc.page.renamed2");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
    ).toMatch(/Locked by/i);
  });

  it("renders lock-gated assembly and publishing property controls and saves changes", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      assembler: "Java/global/percussion/assembly/htmlAssembler",
      templateType: "Shared",
      outputFormat: "Snippet",
      aaType: "Normal",
      mimeType: "text/html",
      charset: "UTF-8",
      locationPrefix: "/a/",
      locationSuffix: ".html",
      publishWhen: "Default",
      globalTemplateUsage: "Defined",
      globalTemplate: { stringValue: "0-4-42", uuid: 42 },
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    const output = screen.getByTestId(
      "developer-tpl-prop-output-format",
    ) as HTMLSelectElement;
    expect(output.disabled).toBe(true);
    expect(output.value).toBe("Snippet");
    expect(
      (screen.getByTestId("developer-tpl-prop-global-template") as HTMLInputElement)
        .value,
    ).toBe("0-4-42");

    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    expect(output.disabled).toBe(false);
    fireEvent.change(output, { target: { value: "Page" } });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-template-type"), {
      target: { value: "Local" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-aa-type"), {
      target: { value: "AutoIndex" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-mime-type"), {
      target: { value: "application/xhtml+xml" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-charset"), {
      target: { value: "ISO-8859-1" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-location-prefix"), {
      target: { value: "/p/" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-location-suffix"), {
      target: { value: ".htm" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-publish-when"), {
      target: { value: "Never" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-global-usage"), {
      target: { value: "None" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-global-template"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(body.outputFormat).toBe("Page");
    expect(body.templateType).toBe("Local");
    expect(body.aaType).toBe("AutoIndex");
    expect(body.mimeType).toBe("application/xhtml+xml");
    expect(body.charset).toBe("ISO-8859-1");
    expect(body.locationPrefix).toBe("/p/");
    expect(body.locationSuffix).toBe(".htm");
    expect(body.publishWhen).toBe("Never");
    expect(body.globalTemplateUsage).toBe("None");
    expect(body.globalTemplate).toEqual({ stringValue: "" });
  });

  it("Cancel discards edited assembly and publishing properties", async () => {
    getTemplateDetailMock.mockResolvedValue({
      ...sampleDetail,
      templateType: "Shared",
      outputFormat: "Snippet",
      aaType: "Normal",
      mimeType: "text/html",
      charset: "UTF-8",
      locationPrefix: "/a/",
      locationSuffix: ".html",
      publishWhen: "Default",
      globalTemplateUsage: "Defined",
      globalTemplate: { stringValue: "0-4-42", uuid: 42 },
    });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-tab-general"));
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-output-format"), {
      target: { value: "Page" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-template-type"), {
      target: { value: "Local" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-mime-type"), {
      target: { value: "application/xhtml+xml" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-charset"), {
      target: { value: "ISO-8859-1" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-prop-global-template"), {
      target: { value: "0-4-99" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-cancel"));
    await waitFor(() => {
      expect(unlockTemplateMock).toHaveBeenCalledWith("perc.page");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-tpl-prop-output-format") as HTMLSelectElement)
          .value,
      ).toBe("Snippet");
    });
    expect(
      (screen.getByTestId("developer-tpl-prop-template-type") as HTMLSelectElement)
        .value,
    ).toBe("Shared");
    expect(
      (screen.getByTestId("developer-tpl-prop-mime-type") as HTMLInputElement).value,
    ).toBe("text/html");
    expect(
      (screen.getByTestId("developer-tpl-prop-charset") as HTMLInputElement).value,
    ).toBe("UTF-8");
    expect(
      (screen.getByTestId("developer-tpl-prop-global-template") as HTMLInputElement)
        .value,
    ).toBe("0-4-42");
    expect(updateTemplateDetailMock).not.toHaveBeenCalled();
  });

  it("confirms delete and notifies catalog on success", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    deleteTemplateMock.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <TemplateDetailPanel
        idOrName="perc.page"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-delete"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(deleteTemplateMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-tpl-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deleteTemplateMock).toHaveBeenCalledWith("perc.page");
    });
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it("unlocks a held design lock before deleting", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    deleteTemplateMock.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <TemplateDetailPanel
        idOrName="perc.page"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    fireEvent.click(screen.getByTestId("developer-tpl-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deleteTemplateMock).toHaveBeenCalledWith("perc.page");
    });
    expect(unlockTemplateMock).toHaveBeenCalledWith("perc.page");
    expect(
      unlockTemplateMock.mock.invocationCallOrder[0],
    ).toBeLessThan(deleteTemplateMock.mock.invocationCallOrder[0]);
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it("does not delete when releasing the held lock fails", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    deleteTemplateMock.mockResolvedValue(undefined);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
      ).toMatch(/Locked by/i);
    });
    unlockTemplateMock.mockRejectedValueOnce({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    fireEvent.click(screen.getByTestId("developer-tpl-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(deleteTemplateMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-detail-error").textContent).toContain(
      DEV_MSG.TPL_DELETE_ERROR,
    );
    expect(
      screen.getByTestId("developer-tpl-lock-icon").getAttribute("title"),
    ).toMatch(/Locked by/i);
  });

  it("surfaces 403 on delete", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    deleteTemplateMock.mockRejectedValue({ status: 403, statusText: "Forbidden", body: null });
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail-error").textContent).toContain(
      DEV_MSG.TPL_WRITE_FORBIDDEN,
    );
  });

  it("shows legacy variant assemblyUrl/styleSheet only for variants and saves them", async () => {
    const variantDetail = {
      ...sampleDetail,
      name: "perc.variant.page",
      variant: true,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
      assemblyUrl: "../assembler/render",
      styleSheet: "page.xsl",
    };
    getTemplateDetailMock.mockResolvedValue(variantDetail);
    updateTemplateDetailMock.mockImplementation(async (_id, body) => ({
      ...variantDetail,
      ...body,
    }));
    render(<TemplateDetailPanel idOrName="perc.variant.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-prop-assembly-url")).toBeTruthy();
    });
    const urlInput = screen.getByTestId(
      "developer-tpl-prop-assembly-url",
    ) as HTMLInputElement;
    const sheetInput = screen.getByTestId(
      "developer-tpl-prop-style-sheet",
    ) as HTMLInputElement;
    expect(urlInput.value).toBe("../assembler/render");
    expect(sheetInput.value).toBe("page.xsl");
    expect(urlInput.disabled).toBe(true);
    expect(sheetInput.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("developer-tpl-lock-edit"));
    await waitFor(() => {
      expect(urlInput.disabled).toBe(false);
    });
    fireEvent.change(urlInput, { target: { value: "  /qa/render  " } });
    fireEvent.change(sheetInput, { target: { value: "  qa-page.xsl  " } });
    fireEvent.click(screen.getByTestId("developer-tpl-lock-save"));
    await waitFor(() => {
      expect(updateTemplateDetailMock).toHaveBeenCalled();
    });
    const body = updateTemplateDetailMock.mock.calls.at(-1)?.[1] as Record<
      string,
      unknown
    >;
    expect(body.assemblyUrl).toBe("/qa/render");
    expect(body.styleSheet).toBe("qa-page.xsl");
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail-notice").textContent).toMatch(
        /saved/i,
      );
    });
  });

  it("hides legacy variant assemblyUrl/styleSheet fields on modern templates", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    render(<TemplateDetailPanel idOrName="perc.page" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-props")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-tpl-prop-assembly-url")).toBeNull();
    expect(screen.queryByTestId("developer-tpl-prop-style-sheet")).toBeNull();
  });

  it("copies a template from detail through the dialog and opens the copy", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    copyTemplateMock.mockResolvedValue({
      ...sampleDetail,
      name: "perc.page.copy",
      label: "Page copy",
    });
    const onCopied = vi.fn();
    render(
      <TemplateDetailPanel
        idOrName="perc.page"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-copy-action"));
    expect(screen.getByTestId("developer-tpl-copy-dialog")).toBeTruthy();
    const confirm = screen.getByTestId(
      "developer-tpl-copy-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-tpl-copy-name"), {
      target: { value: "  perc.page.copy  " },
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(copyTemplateMock).toHaveBeenCalledWith("perc.page", "perc.page.copy");
    });
    expect(onCopied).toHaveBeenCalledWith(
      expect.objectContaining({ name: "perc.page.copy" }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId("developer-tpl-copy-dialog")).toBeNull();
    });
  });

  it("keeps detail copy errors inside the dialog and leaves the source open", async () => {
    getTemplateDetailMock.mockResolvedValue(sampleDetail);
    copyTemplateMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Template already exists: perc.page.copy" },
    });
    const onCopied = vi.fn();
    render(
      <TemplateDetailPanel
        idOrName="perc.page"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-copy-action"));
    fireEvent.change(screen.getByTestId("developer-tpl-copy-name"), {
      target: { value: "perc.page.copy" },
    });
    fireEvent.click(screen.getByTestId("developer-tpl-copy-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-copy-error").textContent).toContain(
        "Template already exists",
      );
    });
    expect(screen.getByTestId("developer-tpl-copy-dialog")).toBeTruthy();
    expect(onCopied).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-tpl-detail-title").textContent).toContain(
      "Page",
    );
  });
});
