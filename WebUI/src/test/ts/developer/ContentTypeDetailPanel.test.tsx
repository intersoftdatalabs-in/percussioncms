/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as contentTypesApi from "../../../main/ts/api/developer/contentTypesApi";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import * as fieldRulesApi from "../../../main/ts/api/developer/contentTypeFieldRules";
import * as importExportApi from "../../../main/ts/api/developer/contentTypeImportExport";
import { catalogColors } from "../../../main/ts/developer/catalogStyles";
import { CT_DESC_MSG } from "../../../main/ts/developer/contentTypeDescriptionMessages";
import { CT_FIELD_REQUIRED_MSG } from "../../../main/ts/developer/contentTypeFieldRequiredMessages";
import { CT_FIELD_SEARCHABLE_MSG } from "../../../main/ts/developer/contentTypeFieldSearchableMessages";
import { CT_LABEL_MSG } from "../../../main/ts/developer/contentTypeLabelMessages";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { ContentTypeDetailPanel } from "../../../main/ts/developer/ContentTypeDetailPanel";

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return {
    ...actual,
    getContentTypeDetail: vi.fn(),
    updateContentTypeDetail: vi.fn(),
    setContentTypeEnabled: vi.fn(),
    setContentTypeHideFromMenu: vi.fn(),
    getContentTypeSearchIndexing: vi.fn(),
    setContentTypeSearchIndexing: vi.fn(),
    getContentTypeIcon: vi.fn(),
    setContentTypeIcon: vi.fn(),
    setContentTypeAllowedWorkflows: vi.fn(),
    lockContentType: vi.fn(),
    unlockContentType: vi.fn(),
    getContentTypeAllowedTemplates: vi.fn(),
    replaceContentTypeAllowedTemplates: vi.fn(),
    getFieldControlProperties: vi.fn(),
    replaceFieldControlProperties: vi.fn(),
    getContentTypeItemExits: vi.fn(),
    replaceContentTypeItemExits: vi.fn(),
    deleteContentType: vi.fn(),
    includeContentTypeField: vi.fn(),
    addLocalContentTypeField: vi.fn(),
    deleteLocalContentTypeField: vi.fn(),
    createContentTypeFieldSet: vi.fn(),
    updateContentTypeFieldSet: vi.fn(),
    renameContentTypeFieldSet: vi.fn(),
    deleteContentTypeFieldSet: vi.fn(),
    renameContentType: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/contentTypeImportExport", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../main/ts/api/developer/contentTypeImportExport")
    >();
  return {
    ...actual,
    exportContentType: vi.fn(),
    downloadXmlFile: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/contentTypeFieldRules", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypeFieldRules")>();
  return {
    ...actual,
    getContentTypeFieldRuleExpressions: vi.fn(),
    replaceContentTypeFieldRuleExpressions: vi.fn(),
  };
});

// WorkflowAssociationDialog loads the catalog via workflowsApi when the panel
// does not inject a loader; stub it so dialog round-trips stay isolated.
vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/workflowsApi")>();
  return {
    ...actual,
    listWorkflows: vi.fn(),
  };
});

// ObjectAclSection loads ACL via separate API; stub so detail success path stays isolated.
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

const getContentTypeDetail = contentTypesApi.getContentTypeDetail as ReturnType<typeof vi.fn>;
const updateContentTypeDetail = contentTypesApi.updateContentTypeDetail as ReturnType<
  typeof vi.fn
>;
const setContentTypeEnabled = contentTypesApi.setContentTypeEnabled as ReturnType<typeof vi.fn>;
const setContentTypeHideFromMenu = contentTypesApi.setContentTypeHideFromMenu as ReturnType<
  typeof vi.fn
>;
const getContentTypeSearchIndexing = contentTypesApi.getContentTypeSearchIndexing as ReturnType<
  typeof vi.fn
>;
const setContentTypeSearchIndexing = contentTypesApi.setContentTypeSearchIndexing as ReturnType<
  typeof vi.fn
>;
const getContentTypeIcon = contentTypesApi.getContentTypeIcon as ReturnType<typeof vi.fn>;
const setContentTypeIcon = contentTypesApi.setContentTypeIcon as ReturnType<typeof vi.fn>;
const setContentTypeAllowedWorkflows = contentTypesApi.setContentTypeAllowedWorkflows as ReturnType<
  typeof vi.fn
>;
const lockContentType = contentTypesApi.lockContentType as ReturnType<typeof vi.fn>;
const unlockContentType = contentTypesApi.unlockContentType as ReturnType<typeof vi.fn>;
const getContentTypeAllowedTemplates =
  contentTypesApi.getContentTypeAllowedTemplates as ReturnType<typeof vi.fn>;
const replaceContentTypeAllowedTemplates =
  contentTypesApi.replaceContentTypeAllowedTemplates as ReturnType<typeof vi.fn>;
const getFieldControlProperties = contentTypesApi.getFieldControlProperties as ReturnType<
  typeof vi.fn
>;
const replaceFieldControlProperties =
  contentTypesApi.replaceFieldControlProperties as ReturnType<typeof vi.fn>;
const getContentTypeItemExits = contentTypesApi.getContentTypeItemExits as ReturnType<typeof vi.fn>;
const replaceContentTypeItemExits =
  contentTypesApi.replaceContentTypeItemExits as ReturnType<typeof vi.fn>;
const deleteContentType = contentTypesApi.deleteContentType as ReturnType<typeof vi.fn>;
const includeContentTypeField = contentTypesApi.includeContentTypeField as ReturnType<
  typeof vi.fn
>;
const addLocalContentTypeField = contentTypesApi.addLocalContentTypeField as ReturnType<
  typeof vi.fn
>;
const deleteLocalContentTypeField = contentTypesApi.deleteLocalContentTypeField as ReturnType<
  typeof vi.fn
>;
const createContentTypeFieldSet = contentTypesApi.createContentTypeFieldSet as ReturnType<
  typeof vi.fn
>;
const updateContentTypeFieldSet = contentTypesApi.updateContentTypeFieldSet as ReturnType<
  typeof vi.fn
>;
const renameContentTypeFieldSet = contentTypesApi.renameContentTypeFieldSet as ReturnType<
  typeof vi.fn
>;
const deleteContentTypeFieldSet = contentTypesApi.deleteContentTypeFieldSet as ReturnType<
  typeof vi.fn
>;
const renameContentType = contentTypesApi.renameContentType as ReturnType<typeof vi.fn>;
const getContentTypeFieldRuleExpressions =
  fieldRulesApi.getContentTypeFieldRuleExpressions as ReturnType<typeof vi.fn>;
const replaceContentTypeFieldRuleExpressions =
  fieldRulesApi.replaceContentTypeFieldRuleExpressions as ReturnType<typeof vi.fn>;
const exportContentType = importExportApi.exportContentType as ReturnType<typeof vi.fn>;
const downloadXmlFile = importExportApi.downloadXmlFile as ReturnType<typeof vi.fn>;
const listWorkflows = workflowsApi.listWorkflows as ReturnType<typeof vi.fn>;

const emptyItemExits = {
  inputTranslations: [] as Array<{ extension?: string; parameters?: Array<{ value?: string }> }>,
  outputTranslations: [] as Array<{ extension?: string }>,
  validations: [] as Array<{ extension?: string }>,
  preExits: [] as Array<{ extension?: string }>,
  postExits: [] as Array<{ extension?: string }>,
};

const sampleDetail = {
  name: "percPage",
  label: "Page",
  description: "Page type",
  enabled: true,
  hideFromMenu: false,
  appName: "rx_cm",
  guid: { stringValue: "0-2-301" },
  fields: [],
  allowedWorkflows: [],
  allowedTemplates: [],
  designGaps: [] as Array<string | { code?: string; message?: string }>,
};

describe("ContentTypeDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getContentTypeDetail.mockReset();
    updateContentTypeDetail.mockReset();
    setContentTypeEnabled.mockReset();
    setContentTypeHideFromMenu.mockReset();
    getContentTypeSearchIndexing.mockReset();
    setContentTypeSearchIndexing.mockReset();
    getContentTypeIcon.mockReset();
    setContentTypeIcon.mockReset();
    setContentTypeAllowedWorkflows.mockReset();
    lockContentType.mockReset();
    unlockContentType.mockReset();
    getContentTypeAllowedTemplates.mockReset();
    replaceContentTypeAllowedTemplates.mockReset();
    getFieldControlProperties.mockReset();
    replaceFieldControlProperties.mockReset();
    getContentTypeItemExits.mockReset();
    replaceContentTypeItemExits.mockReset();
    deleteContentType.mockReset();
    includeContentTypeField.mockReset();
    addLocalContentTypeField.mockReset();
    deleteLocalContentTypeField.mockReset();
    createContentTypeFieldSet.mockReset();
    updateContentTypeFieldSet.mockReset();
    renameContentTypeFieldSet.mockReset();
    deleteContentTypeFieldSet.mockReset();
    renameContentType.mockReset();
    getContentTypeFieldRuleExpressions.mockReset();
    replaceContentTypeFieldRuleExpressions.mockReset();
    exportContentType.mockReset();
    downloadXmlFile.mockReset();
    listWorkflows.mockReset();
    exportContentType.mockResolvedValue({
      xml: "<ItemDefData><PSXItemDefSummary name=\"percPage\" /></ItemDefData>",
      filename: "percPage.xml",
    });
    lockContentType.mockResolvedValue({ locker: "Admin", remainingTime: 30 });
    unlockContentType.mockResolvedValue(undefined);
    deleteContentType.mockResolvedValue(undefined);
    createContentTypeFieldSet.mockImplementation(async (_id: string, body: { name: string; label?: string; errorLabel?: string; repeatability?: string; count?: number }) => ({
      ...sampleDetail,
      childFieldSets: [body.name],
      fieldSets: [
        {
          name: body.name,
          label: body.label ? (body.label.endsWith(":") ? body.label : `${body.label}:`) : `${body.name}:`,
          errorLabel: body.errorLabel,
          repeatability: body.repeatability || "zeroOrMore",
          count: body.count,
          sequence: 0,
        },
      ],
    }));
    updateContentTypeFieldSet.mockImplementation(async (_id: string, fieldSetName: string, body: Record<string, unknown>) => ({
      ...sampleDetail,
      childFieldSets: [fieldSetName],
      fieldSets: [{ name: fieldSetName, label: `${fieldSetName}:`, ...body }],
    }));
    renameContentTypeFieldSet.mockImplementation(async (_id: string, _old: string, newName: string) => ({
      ...sampleDetail,
      childFieldSets: [newName],
      fieldSets: [{ name: newName, label: `${newName}:`, repeatability: "zeroOrMore", sequence: 0 }],
    }));
    deleteContentTypeFieldSet.mockResolvedValue(undefined);
    includeContentTypeField.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      fields: [
        ...(sampleDetail.fields ?? []),
        { name: body.name, fieldType: body.fieldType, label: body.name },
      ],
    }));
    renameContentType.mockImplementation(async (_id: string, newName: string) => ({
      ...sampleDetail,
      name: newName,
    }));
    updateContentTypeDetail.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      ...body,
    }));
    setContentTypeEnabled.mockImplementation(async (_id, enabled: boolean) => ({
      ...sampleDetail,
      enabled,
    }));
    setContentTypeHideFromMenu.mockImplementation(async (_id, hideFromMenu: boolean) => ({
      ...sampleDetail,
      hideFromMenu,
    }));
    getContentTypeSearchIndexing.mockResolvedValue({ searchIndexing: true });
    getContentTypeIcon.mockResolvedValue({ source: "none" });
    setContentTypeIcon.mockImplementation(async (_id, source: string, value?: string | null) =>
      source === "none" || source.toLowerCase() === "none"
        ? { source: "none" }
        : { source, value: value ?? "" },
    );
    setContentTypeSearchIndexing.mockImplementation(async (_id, searchIndexing: boolean) => ({
      searchIndexing,
    }));
    setContentTypeAllowedWorkflows.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      allowedWorkflows: body.allowedWorkflows,
      defaultWorkflow: body.defaultWorkflow ?? null,
    }));
    replaceContentTypeAllowedTemplates.mockImplementation(async (_id, templates) => templates);
    getContentTypeAllowedTemplates.mockImplementation(async () => []);
    getFieldControlProperties.mockResolvedValue({ properties: [] });
    replaceFieldControlProperties.mockImplementation(async (_id, _field, properties) => ({
      properties,
    }));
    getContentTypeItemExits.mockResolvedValue({ ...emptyItemExits });
    replaceContentTypeItemExits.mockImplementation(async (_id, body) => body);
    getContentTypeFieldRuleExpressions.mockResolvedValue({
      fieldName: "sys_title",
      validation: [],
      visibility: [],
      inputTranslation: [],
      outputTranslation: [],
    });
    replaceContentTypeFieldRuleExpressions.mockImplementation(async (_id, fieldName, body) => ({
      fieldName,
      validation: body.validation ?? [],
      visibility: body.visibility ?? [],
      inputTranslation: body.inputTranslation ?? [],
      outputTranslation: body.outputTranslation ?? [],
      applyWhen: body.applyWhen ?? [],
      applyWhenIfFieldEmpty: Boolean(body.applyWhenIfFieldEmpty),
      readOnlyRules: body.readOnlyRules ?? [],
    }));
  });

  it("renders lock toolbar while detail is loading so workflow lock is findable (#3835)", async () => {
    let resolveDetail: (value: typeof sampleDetail) => void = () => undefined;
    getContentTypeDetail.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDetail = resolve;
        }),
    );
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ct-lock-toolbar")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-control-props")).toBeTruthy();
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-cp-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.queryByTestId("developer-ct-wf-add-name")).toBeNull();
    resolveDetail({
      ...sampleDetail,
      allowedWorkflows: [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
      defaultWorkflow: { name: "Simple Workflow", isDefault: true },
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-wf-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-wf-add") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect(screen.getByTestId("developer-ct-export")).toBeTruthy();
  });

  it("loads detail on success and supports back", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-title").textContent).toContain("Page");
    expect(screen.getByTestId("developer-ct-detail-name").textContent).toBe("percPage");
    expect(screen.getByTestId("developer-ct-fields-table")).toBeTruthy();
    // #8426: horizontally scrollable Fields table wrapper must be
    // keyboard-focusable (axe scrollable-region-focusable) as a named region.
    const fieldsScrollRegion = screen.getByTestId("developer-ct-fields-scroll-region");
    expect(fieldsScrollRegion.getAttribute("role")).toBe("region");
    expect(fieldsScrollRegion.getAttribute("tabindex")).toBe("0");
    expect(fieldsScrollRegion.getAttribute("aria-label")).toBe(DEV_MSG.CT_FIELDS_TABLE_REGION);
    expect(fieldsScrollRegion.contains(screen.getByTestId("developer-ct-fields-table"))).toBe(true);
    fieldsScrollRegion.focus();
    expect(document.activeElement).toBe(fieldsScrollRegion);
    expect(screen.getByTestId("developer-ct-wf-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-tpl-empty")).toBeTruthy();
    const back = screen.getByTestId("developer-ct-back");
    expect(back.getAttribute("aria-label")).toBe("Back to list");
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalled();
  });

  it("shows empty workflows and templates when detail has none", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedWorkflows: [],
      allowedTemplates: [],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-wf-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-tpl-empty")).toBeTruthy();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getContentTypeDetail.mockRejectedValue(new SessionRedirectError());
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-ct-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-ct-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getContentTypeDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toBe(
      `${DEV_MSG.CT_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getContentTypeDetail.mockRejectedValue(new Error("network down"));
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toBe(
      `${DEV_MSG.CT_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-ct-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getContentTypeDetail.mockRejectedValue("boom");
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toBe(
      DEV_MSG.CT_DETAIL_ERROR,
    );
  });

  it("mounts ObjectAclSection immediately with catalogGuid before GET (#3810)", () => {
    const hang = () => new Promise(() => undefined);
    getContentTypeDetail.mockImplementation(hang);
    getContentTypeItemExits.mockImplementation(hang);
    getContentTypeAllowedTemplates.mockImplementation(hang);
    getFieldControlProperties.mockImplementation(hang);
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        catalogGuid="0-2-301"
        onBack={() => undefined}
      />,
    );
    expect(screen.getByTestId("developer-ct-detail")).toBeTruthy();
    const acl = screen.getByTestId("developer-ct-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("content-type");
    expect(acl.getAttribute("data-object-guid")).toBe("0-2-301");
  });

  it("mounts ObjectAclSection with content-type kind and object guid (#3319)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-guid")).toBe(
        "0-2-301",
      );
    });
    const acl = screen.getByTestId("developer-ct-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("content-type");
    expect(screen.getByTestId("developer-ct-detail-guid").textContent).toBe("0-2-301");
  });

  it("uses catalogGuid fallback when detail guid has no stringValue (#3319)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
    });
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        catalogGuid="0-2-9"
        onBack={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-guid")).toBe(
        "0-2-9",
      );
    });
    expect(screen.getByTestId("developer-ct-detail-guid").textContent).toBe("0-2-9");
  });

  it("uses guidString when nested guid is absent (#3319)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: "0-2-88",
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-guid")).toBe(
        "0-2-88",
      );
    });
    expect(screen.getByTestId("developer-ct-detail-guid").textContent).toBe("0-2-88");
  });

  it("synthesizes object guid from host/type/uuid parts on detail (#3319)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      guid: { hostId: 0, type: 2, uuid: 301 },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-guid")).toBe(
        "0-2-301",
      );
    });
    expect(screen.getByTestId("developer-ct-detail-guid").textContent).toBe("0-2-301");
  });

  it("passes empty guid to ObjectAclSection when none can be resolved (#3319)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: undefined,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-guid").textContent).toBe("—");
    });
    expect(screen.getByTestId("developer-ct-acl-stub").getAttribute("data-object-guid")).toBe("");
  });

  it("renders structured designGaps message with data-gap-code (REST-GAPS-01)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      designGaps: [
        { code: "CT_ITEM_EXITS", message: "Item-level pre/post exits not exposed" },
        "legacy free-text gap",
      ],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-gaps")).toBeTruthy();
    });
    const gaps = screen.getByTestId("developer-ct-gaps");
    expect(gaps.textContent).toContain("Item-level pre/post exits not exposed");
    expect(gaps.textContent).toContain("legacy free-text gap");
    const coded = gaps.querySelector('[data-gap-code="CT_ITEM_EXITS"]');
    expect(coded).toBeTruthy();
    expect(coded?.textContent).toBe("Item-level pre/post exits not exposed");
  });

  it("hides retired design-gap codes for shipped SPA surfaces (#5741)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      designGaps: [
        { code: "CT_SEARCH_INDEXING", message: "stale search indexing gap" },
        { code: "CT_IMPORT_EXPORT", message: "stale import/export gap" },
        { code: "CT_SHARED_FIELD_INCLUSION", message: "stale include picker gap" },
        { code: "CT_ICON_STRATEGY", message: "binary upload remains Workbench" },
        { code: "CT_ITEM_EXITS", message: "Item-level pre/post exits not exposed" },
      ],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-gaps")).toBeTruthy();
    });
    const gaps = screen.getByTestId("developer-ct-gaps");
    expect(gaps.textContent).not.toContain("stale search indexing gap");
    expect(gaps.textContent).not.toContain("stale import/export gap");
    expect(gaps.textContent).not.toContain("stale include picker gap");
    expect(gaps.querySelector('[data-gap-code="CT_SEARCH_INDEXING"]')).toBeNull();
    expect(gaps.querySelector('[data-gap-code="CT_IMPORT_EXPORT"]')).toBeNull();
    expect(gaps.querySelector('[data-gap-code="CT_SHARED_FIELD_INCLUSION"]')).toBeNull();
    expect(gaps.textContent).toContain("binary upload remains Workbench");
    expect(gaps.textContent).toContain("Item-level pre/post exits not exposed");
  });

  it("unwraps singleton association objects and JAXB DesignGap envelope (#3712)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      name: "percArchiveList",
      label: "Archive",
      fields: { empty: false },
      childFieldSets: "rx_shared",
      allowedWorkflows: { name: "Simple Workflow", label: "Simple Workflow", isDefault: true },
      allowedTemplates: {
        NamedObjectRef: { name: "perc.page", label: "Page" },
      },
      designGaps: {
        DesignGap: { code: "CT_ITEM_EXITS", message: "Item-level pre/post exits not exposed" },
      },
    });
    render(<ContentTypeDetailPanel idOrName="percArchiveList" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-title").textContent).toContain("Archive");
    expect(screen.getByTestId("developer-ct-wf-row-0").textContent).toContain("Simple Workflow");
    expect(screen.getByTestId("developer-ct-tpl-row-0").textContent).toContain("perc.page");
    expect(screen.getByTestId("developer-ct-child-sets").textContent).toContain("rx_shared");
    expect(screen.getByTestId("developer-ct-gaps").textContent).toContain(
      "Item-level pre/post exits not exposed",
    );
    expect(
      screen.getByTestId("developer-ct-gaps").querySelector('[data-gap-code="CT_ITEM_EXITS"]'),
    ).toBeTruthy();
    expect(screen.queryByTestId("developer-ct-detail-error")).toBeNull();
  });

  it("does not crash when designGaps is a Jackson empty-collection bean (#3712)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: { empty: false },
      allowedWorkflows: { empty: true },
      allowedTemplates: { empty: true },
      designGaps: { empty: true },
    });
    render(<ContentTypeDetailPanel idOrName="percArchiveList" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-wf-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-tpl-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-ct-gaps")).toBeNull();
    expect(screen.queryByTestId("developer-ct-detail-error")).toBeNull();
  });

  it("keeps description read-only and save disabled until lock (#3744)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-description")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-cancel") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect(screen.getByTestId("developer-ct-lock-edit").getAttribute("aria-label")).toBe("Edit");
    expect(screen.getByTestId("developer-ct-lock-cancel").getAttribute("aria-label")).toBe("Cancel");
    expect(screen.getByTestId("developer-ct-lock-save").getAttribute("aria-label")).toBe("Save");
  });

  it("locks, saves a description, then unlocks without wrapping PUT (#3744)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(lockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Updated description" },
    });
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(updateContentTypeDetail).toHaveBeenCalled();
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith(
      "percPage",
      expect.objectContaining({ description: "Updated description" }),
    );
    const saveBody = updateContentTypeDetail.mock.calls.at(-1)?.[1] as {
      enabled?: boolean;
      allowedTemplates?: unknown;
    };
    expect(saveBody.enabled).toBeUndefined();
    expect(saveBody.allowedTemplates).toBeUndefined();
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    expect(replaceContentTypeAllowedTemplates).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-cancel"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    });
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("surfaces lock errors and does not enable save (#3744)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    lockContentType.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not lock content type.",
      );
    });
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    fireEvent.click(screen.getByTestId("developer-ct-enabled"));
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-search-indexing"));
    expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked).toBe(
      true,
    );
  });

  it("clears the held lock when save returns 409 (#3744)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    updateContentTypeDetail.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Will fail" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("locks, replaces allowed templates via dedicated PUT then GET (#3783)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
    });
    replaceContentTypeAllowedTemplates.mockResolvedValueOnce([]);
    getContentTypeAllowedTemplates.mockResolvedValueOnce([]);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-0")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-tpl-remove-0"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-empty")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeAllowedTemplates).toHaveBeenCalledWith("percPage", []);
    });
    expect(getContentTypeAllowedTemplates).toHaveBeenCalledWith("percPage");
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("adds an existing template id after lock and PUTs the new set (#3783)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
    });
    const next = [
      { name: "perc.page" },
      { name: "perc.page.summary", label: "perc.page.summary" },
    ];
    replaceContentTypeAllowedTemplates.mockResolvedValueOnce(next);
    getContentTypeAllowedTemplates.mockResolvedValueOnce(next);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-tpl-add-name"), {
      target: { value: "perc.page.summary" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-tpl-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeAllowedTemplates).toHaveBeenCalled();
    });
    expect(replaceContentTypeAllowedTemplates).toHaveBeenCalledWith(
      "percPage",
      expect.arrayContaining([
        expect.objectContaining({ name: "perc.page" }),
        expect.objectContaining({ name: "perc.page.summary" }),
      ]),
    );
    expect(getContentTypeAllowedTemplates).toHaveBeenCalledWith("percPage");
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-1").textContent).toContain(
        "perc.page.summary",
      );
    });
  });

  it("clears the held lock when allowedTemplates PUT returns 409 (#3783)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
    });
    replaceContentTypeAllowedTemplates.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-tpl-remove-0") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-tpl-remove-0"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("renders name, disabled template add, and lock toolbar while detail is loading (#3836)", async () => {
    let resolveDetail: (value: typeof sampleDetail) => void = () => undefined;
    getContentTypeDetail.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDetail = resolve;
        }),
    );
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ct-lock-toolbar")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-detail-name").textContent).toBe("percPage");
    expect(screen.getByTestId("developer-ct-templates")).toBeTruthy();
    expect(screen.queryByTestId("developer-ct-tpl-empty")).toBeNull();
    const toolbarBg = (screen.getByTestId("developer-ct-lock-toolbar") as HTMLElement).style
      .background;
    expect(
      toolbarBg === catalogColors.surface ||
        /rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)/i.test(toolbarBg),
    ).toBe(true);
    expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-tpl-add") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(true);
    resolveDetail({
      ...sampleDetail,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    expect(screen.getByTestId("developer-ct-tpl-row-0")).toBeTruthy();
    expect(screen.queryByTestId("developer-ct-tpl-empty")).toBeNull();
    expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("ignores template add/remove while unlocked (#3836)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-tpl-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ct-tpl-add-name"), {
      target: { value: "perc.page.summary" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-tpl-add"));
    fireEvent.click(screen.getByTestId("developer-ct-tpl-remove-0"));
    expect(screen.queryByTestId("developer-ct-tpl-row-1")).toBeNull();
    expect(screen.getByTestId("developer-ct-tpl-row-0").textContent).toContain("perc.page");
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps template editors disabled after 409 lock and does not steal (#3836)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedTemplates: [{ name: "perc.page", label: "Page" }],
    });
    lockContentType.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: null });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not lock content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-tpl-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("unlocks on back when the session holds the lock (#3744)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={onBack} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(lockContentType).toHaveBeenCalled();
    });
    fireEvent.click(screen.getByTestId("developer-ct-back"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    expect(onBack).toHaveBeenCalled();
  });

  it("renders lock toolbar and disabled enabled chrome while detail is loading (#3834)", async () => {
    let resolveDetail: (value: typeof sampleDetail) => void = () => undefined;
    getContentTypeDetail.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDetail = resolve;
        }),
    );
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ct-lock-toolbar")).toBeTruthy();
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-hide-from-menu") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(
      (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    resolveDetail(sampleDetail);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).disabled).toBe(true);
  });

  it("keeps the enabled toggle disabled until lock (#3781)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-enabled")).toBeTruthy();
    });
    const box = screen.getByTestId("developer-ct-enabled") as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(box.checked).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("saves enabled via dedicated PUT after lock (#3781)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-enabled"));
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeEnabled).toHaveBeenCalledWith("percPage", false);
    });
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("keeps the hide-from-menu toggle disabled until lock (#6935)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-hide-from-menu")).toBeTruthy();
    });
    const box = screen.getByTestId("developer-ct-hide-from-menu") as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(box.checked).toBe(false);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(setContentTypeHideFromMenu).not.toHaveBeenCalled();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("saves hide-from-menu via dedicated PUT after lock (#6935)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-hide-from-menu") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-hide-from-menu"));
    expect((screen.getByTestId("developer-ct-hide-from-menu") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeHideFromMenu).toHaveBeenCalledWith("percPage", true);
    });
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("saves enabled with dedicated PUT first then description with bulk PUT (#3781)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Updated description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-enabled"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeEnabled).toHaveBeenCalledWith("percPage", false);
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith(
      "percPage",
      expect.objectContaining({ description: "Updated description" }),
    );
    const saveBody = updateContentTypeDetail.mock.calls.at(-1)?.[1] as {
      enabled?: boolean;
    };
    expect(saveBody.enabled).toBeUndefined();
    expect(setContentTypeEnabled.mock.invocationCallOrder[0]).toBeLessThan(
      updateContentTypeDetail.mock.invocationCallOrder[0],
    );
  });

  it("does not bulk PUT when enabled PUT fails (#3781)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    setContentTypeEnabled.mockRejectedValueOnce({
      status: 500,
      statusText: "Error",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Updated description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-enabled"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(setContentTypeEnabled).toHaveBeenCalled();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("keeps enabled from dedicated PUT when bulk PUT fails (#3781)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    updateContentTypeDetail.mockRejectedValueOnce({
      status: 500,
      statusText: "Error",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Updated description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-enabled"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(setContentTypeEnabled).toHaveBeenCalledWith("percPage", false);
    expect(updateContentTypeDetail).toHaveBeenCalled();
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Updated description",
    );
  });

  it("clears the held lock when enabled PUT returns 409 (#3781)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    setContentTypeEnabled.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-enabled"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).disabled).toBe(true);
  });

  it("keeps the search indexing toggle disabled until lock (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-search-indexing")).toBeTruthy();
    });
    const box = screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(setContentTypeSearchIndexing).not.toHaveBeenCalled();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("loads type-level search indexing from GET (default on) (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeSearchIndexing.mockResolvedValue({ searchIndexing: false });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked,
      ).toBe(false);
    });
    expect(getContentTypeSearchIndexing).toHaveBeenCalledWith("percPage");
  });

  it("saves search indexing via dedicated PUT after lock (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-search-indexing"));
    expect(
      (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked,
    ).toBe(false);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeSearchIndexing).toHaveBeenCalledWith("percPage", false);
    });
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("does not bulk PUT when search indexing PUT fails (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    setContentTypeSearchIndexing.mockRejectedValueOnce({
      status: 500,
      statusText: "Error",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Updated description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-search-indexing"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save search indexing.",
      );
    });
    expect(setContentTypeSearchIndexing).toHaveBeenCalled();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("reverts search indexing after a failed PUT (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeSearchIndexing.mockResolvedValue({ searchIndexing: true });
    setContentTypeSearchIndexing.mockRejectedValueOnce({
      status: 500,
      statusText: "Error",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-search-indexing"));
    expect(
      (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save search indexing.",
      );
    });
    expect(
      (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("surfaces a non-blocking notice when GET searchIndexing fails (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeSearchIndexing.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-search-indexing-load-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-search-indexing-load-error").textContent).toContain(
      DEV_MSG.CT_SI_LOAD_ERROR,
    );
    expect(
      (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.queryByTestId("developer-ct-detail-error")).toBeNull();
  });

  it("clears the held lock when search indexing PUT returns 409 (#4035 CD-10)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    setContentTypeSearchIndexing.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-search-indexing"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save search indexing.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect(
      (screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it("ignores workflow add/remove while unlocked (#3835)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedWorkflows: [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
      defaultWorkflow: { name: "Simple Workflow", isDefault: true },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-wf-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ct-wf-add-name"), {
      target: { value: "Standard Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-wf-add"));
    fireEvent.click(screen.getByTestId("developer-ct-wf-remove-0"));
    expect(screen.queryByTestId("developer-ct-wf-row-1")).toBeNull();
    expect(screen.getByTestId("developer-ct-wf-row-0").textContent).toContain("Simple Workflow");
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("dialog re-associate restores row text after remove (label is name, #6289)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      // Two server-sorted edges with the default FIRST: removing index 0
      // and re-associating must restore order, label, and default flag.
      allowedWorkflows: [
        { name: "Simple Workflow", label: "Simple Workflow", isDefault: true },
        { name: "Standard Workflow", label: "Standard Workflow", isDefault: false },
      ],
      defaultWorkflow: { name: "Simple Workflow", isDefault: true },
    });
    // The catalog description differs from the workflow name on purpose: the
    // staged edge must keep the server-reported label (the name) so a
    // remove-then-re-associate round-trip renders identical row text.
    listWorkflows.mockResolvedValue([
      { workflowName: "Simple Workflow", workflowDescription: "Review chain for pages" },
      { workflowName: "Standard Workflow", workflowDescription: "Publish chain" },
    ]);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-wf-remove-0") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    const initialRowTexts = [
      screen.getByTestId("developer-ct-wf-row-0").textContent,
      screen.getByTestId("developer-ct-wf-row-1").textContent,
    ];
    expect(initialRowTexts[0]).toContain("Simple Workflow");

    fireEvent.click(screen.getByTestId("developer-ct-wf-remove-0"));
    expect(screen.queryByTestId("developer-ct-wf-row-1")).toBeNull();
    expect(screen.getByTestId("developer-ct-wf-row-0").textContent).toContain(
      "Standard Workflow",
    );

    fireEvent.click(screen.getByTestId("developer-ct-wf-browse"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-assoc-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-assoc-pick-Simple Workflow")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-assoc-pick-Simple Workflow"));
    expect(
      (screen.getByTestId("developer-wf-assoc-confirm") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("developer-wf-assoc-confirm"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-assoc-dialog")).toBeNull();
    });
    // Order, label, and default flag all round-trip: no staged draft remains.
    expect(screen.getByTestId("developer-ct-wf-row-0").textContent).toBe(initialRowTexts[0]);
    expect(screen.getByTestId("developer-ct-wf-row-1").textContent).toBe(initialRowTexts[1]);
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps workflow editors disabled until lock (#3782)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedWorkflows: [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
      defaultWorkflow: { name: "Simple Workflow", isDefault: true },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-wf-row-0")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-wf-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-wf-add") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-wf-remove-0") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves allowed workflows via CD-08 PUT without bulk PUT and releases the lock (#3782)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedWorkflows: [{ name: "Simple Workflow", label: "Simple Workflow", isDefault: true }],
      defaultWorkflow: { name: "Simple Workflow", isDefault: true },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-wf-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-wf-add-name"), {
      target: { value: "Standard Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-wf-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-wf-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeAllowedWorkflows).toHaveBeenCalled();
    });
    expect(setContentTypeAllowedWorkflows).toHaveBeenCalledWith(
      "percPage",
      expect.objectContaining({
        allowedWorkflows: expect.arrayContaining([
          expect.objectContaining({ name: "Simple Workflow" }),
          expect.objectContaining({ name: "Standard Workflow" }),
        ]),
        defaultWorkflow: expect.objectContaining({ name: "Simple Workflow" }),
      }),
    );
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("blocks save without a held lock (#3782)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    expect(setContentTypeAllowedWorkflows).not.toHaveBeenCalled();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(lockContentType).not.toHaveBeenCalled();
  });

  it("clears the held lock when allowedWorkflows PUT returns 409 (#3782)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      allowedWorkflows: [{ name: "Simple Workflow", isDefault: true }],
    });
    setContentTypeAllowedWorkflows.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-wf-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-wf-add-name"), {
      target: { value: "Standard Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-wf-add"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect(lockContentType).toHaveBeenCalledTimes(1);
  });

  it("renders control property chrome while detail is loading (#3894)", async () => {
    let resolveDetail: (value: typeof sampleDetail) => void = () => undefined;
    getContentTypeDetail.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDetail = resolve;
        }),
    );
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ct-control-props")).toBeTruthy();
    expect((screen.getByTestId("developer-ct-cp-field") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-cp-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-cp-add") as HTMLButtonElement).disabled).toBe(true);
    resolveDetail({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title", control: "sys_EditBox" }],
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    await waitFor(() => {
      expect(getFieldControlProperties).toHaveBeenCalledWith("percPage", "sys_title");
    });
    expect((screen.getByTestId("developer-ct-cp-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("keeps a control-properties GET 404 in the section, not the panel banner (#3894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-cp-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-cp-error").textContent).toContain(
      "Could not load control property values.",
    );
    expect(screen.queryByTestId("developer-ct-detail-error")).toBeNull();
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps control property editors disabled until lock (#3894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties.mockResolvedValue({
      fieldName: "sys_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-cp-row-0")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-cp-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-cp-add") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-cp-remove-0") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("ignores control property edits while unlocked (#3894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties.mockResolvedValue({
      properties: [{ name: "height", value: "200" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-cp-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-value-0"), {
      target: { value: "201" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-add-name"), {
      target: { value: "width" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-cp-add"));
    fireEvent.click(screen.getByTestId("developer-ct-cp-remove-0"));
    expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).value).toBe("200");
    expect(screen.queryByTestId("developer-ct-cp-row-1")).toBeNull();
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves control property values via CD-07 PUT then GET without bulk PUT (#3894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties
      .mockResolvedValueOnce({
        fieldName: "sys_title",
        control: "sys_EditBox",
        properties: [{ name: "height", value: "200" }],
      })
      .mockResolvedValueOnce({
        fieldName: "sys_title",
        control: "sys_EditBox",
        properties: [{ name: "height", value: "201" }],
      });
    replaceFieldControlProperties.mockResolvedValueOnce({
      properties: [{ name: "height", value: "201" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-cp-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-value-0"), {
      target: { value: "201" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceFieldControlProperties).toHaveBeenCalledWith("percPage", "sys_title", [
        { name: "height", value: "201" },
      ]);
    });
    expect(getFieldControlProperties).toHaveBeenCalledWith("percPage", "sys_title");
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).value).toBe("201");
  });

  it("adds a control property after lock and PUTs the new set (#3894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties
      .mockResolvedValueOnce({ properties: [{ name: "height", value: "200" }] })
      .mockResolvedValueOnce({
        properties: [
          { name: "height", value: "200" },
          { name: "width", value: "400" },
        ],
      });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-cp-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-cp-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-add-name"), {
      target: { value: "width" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-add-value"), {
      target: { value: "400" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-cp-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-cp-row-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceFieldControlProperties).toHaveBeenCalledWith("percPage", "sys_title", [
        { name: "height", value: "200" },
        { name: "width", value: "400" },
      ]);
    });
  });

  it("clears the held lock when controlProperties PUT returns 409 (#3894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties.mockResolvedValue({
      properties: [{ name: "height", value: "200" }],
    });
    replaceFieldControlProperties.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-value-0"), {
      target: { value: "201" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(lockContentType).toHaveBeenCalledTimes(1);
  });

  it("keeps choice catalog editors disabled until lock (#4046)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties.mockResolvedValue({
      properties: [{ name: "height", value: "200" }],
      choices: { type: "local", entries: [{ value: "open", label: "Open" }] },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).value).toBe("local");
    });
    expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ct-ch-entry-add-value") as HTMLInputElement).disabled).toBe(
      true,
    );
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), { target: { value: "none" } });
    expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).value).toBe("local");
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("omits choices on a properties-only save so the catalog is not wiped (#4046)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties
      .mockResolvedValueOnce({
        properties: [{ name: "height", value: "200" }],
        choices: { type: "local", entries: [{ value: "open", label: "Open" }] },
      })
      .mockResolvedValueOnce({
        properties: [{ name: "height", value: "201" }],
        choices: { type: "local", entries: [{ value: "open", label: "Open" }] },
      });
    replaceFieldControlProperties.mockResolvedValueOnce({
      properties: [{ name: "height", value: "201" }],
      choices: { type: "local", entries: [{ value: "open", label: "Open" }] },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-ch-entry-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-cp-value-0") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-cp-value-0"), {
      target: { value: "201" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceFieldControlProperties).toHaveBeenCalledWith("percPage", "sys_title", [
        { name: "height", value: "201" },
      ]);
    });
    expect(replaceFieldControlProperties.mock.calls[0]).toHaveLength(3);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).value).toBe("local");
    });
  });

  it("saves a local choice catalog after lock and GET round-trips (#4046)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties
      .mockResolvedValueOnce({ properties: [] })
      .mockResolvedValueOnce({
        properties: [],
        choices: {
          type: "local",
          entries: [{ value: "open", label: "Open" }],
          nullEntry: { value: "", label: "None", includeWhen: "always", sortOrder: "first" },
          defaultSelected: [{ type: "nullEntry" }],
        },
      });
    replaceFieldControlProperties.mockResolvedValueOnce({
      properties: [],
      choices: {
        type: "local",
        entries: [{ value: "open", label: "Open" }],
      },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).disabled).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), { target: { value: "local" } });
    fireEvent.change(screen.getByTestId("developer-ct-ch-entry-add-value"), {
      target: { value: "open" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-entry-add-label"), {
      target: { value: "Open" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ch-entry-add"));
    fireEvent.click(screen.getByTestId("developer-ct-ch-null"));
    fireEvent.change(screen.getByTestId("developer-ct-ch-ds-add-type"), {
      target: { value: "nullEntry" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ch-ds-add"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceFieldControlProperties).toHaveBeenCalled();
    });
    const args = replaceFieldControlProperties.mock.calls[0];
    expect(args[0]).toBe("percPage");
    expect(args[1]).toBe("sys_title");
    expect(args[2]).toEqual([]);
    expect(args[3]).toEqual({
      type: "local",
      sortOrder: "ascending",
      entries: [{ value: "open", label: "Open" }],
      nullEntry: { value: "", label: "None", includeWhen: "always", sortOrder: "first" },
      defaultSelected: [{ type: "nullEntry" }],
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).value).toBe("local");
    });
  });

  it("sends type none to clear the catalog (#4046)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties
      .mockResolvedValueOnce({
        properties: [],
        choices: { type: "local", entries: [{ value: "open", label: "Open" }] },
      })
      .mockResolvedValueOnce({ properties: [] });
    replaceFieldControlProperties.mockResolvedValueOnce({ properties: [] });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-ch-entry-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).disabled).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), { target: { value: "none" } });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceFieldControlProperties).toHaveBeenCalledWith("percPage", "sys_title", [], {
        type: "none",
      });
    });
  });

  it("clears the held lock when a choices PUT returns 409 (#4046)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", label: "Title" }],
    });
    getFieldControlProperties.mockResolvedValue({
      properties: [],
      choices: { type: "local", entries: [{ value: "open", label: "Open" }] },
    });
    replaceFieldControlProperties.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-ch-entry-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).disabled).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), { target: { value: "none" } });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement).disabled).toBe(true);
    expect(lockContentType).toHaveBeenCalledTimes(1);
  });

  it("shows item-level exits chrome while loading and keeps editors disabled until lock (#3895)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ct-item-exits")).toBeTruthy();
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-ie-in-add") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("developer-ct-ie-in-empty")).toBeTruthy();
  });

  it("ignores item-exit add/remove while unlocked (#3895)", async () => {
    getContentTypeItemExits.mockResolvedValue({
      ...emptyItemExits,
      inputTranslations: [
        { extension: "Java/global/percussion/generic/sys_ToUpperCase", parameters: [{ value: "sys_title" }] },
      ],
    });
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-ie-in-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-add-fqn"), {
      target: { value: "Java/global/percussion/generic/sys_ToLowerCase" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-add"));
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-remove-0"));
    expect(screen.queryByTestId("developer-ct-ie-in-row-1")).toBeNull();
    expect(screen.getByTestId("developer-ct-ie-in-row-0").textContent).toContain("sys_ToUpperCase");
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(replaceContentTypeItemExits).not.toHaveBeenCalled();
  });

  it("locks, replaces item-level exits via dedicated PUT (#3895)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeItemExits.mockResolvedValue({ ...emptyItemExits });
    const next = {
      ...emptyItemExits,
      inputTranslations: [
        {
          extension: "Java/global/percussion/generic/sys_ToUpperCase",
          parameters: [{ value: "sys_title" }],
        },
      ],
    };
    replaceContentTypeItemExits.mockResolvedValueOnce(next);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-add-fqn"), {
      target: { value: "Java/global/percussion/generic/sys_ToUpperCase" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-add-param"), {
      target: { value: "sys_title" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-ie-in-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeItemExits).toHaveBeenCalled();
    });
    const putBody = replaceContentTypeItemExits.mock.calls.at(-1)?.[1] as {
      inputTranslations?: Array<{ extension?: string }>;
    };
    expect(putBody.inputTranslations?.[0]?.extension).toBe(
      "Java/global/percussion/generic/sys_ToUpperCase",
    );
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("locks, writes item-exit apply-when, save releases the lock (#4447)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeItemExits.mockResolvedValue({
      ...emptyItemExits,
      inputTranslations: [
        {
          extension: "Java/global/percussion/content/sys_cleanReservedHtmlClasses",
          parameters: [{ value: "sys_title" }],
          applyWhen: [],
        },
      ],
    });
    replaceContentTypeItemExits.mockImplementation(async (_id, body) => body);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-ie-in-apply-when-0") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-ie-in-apply-when-0") as HTMLTextAreaElement).disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-apply-when-0"), {
      target: { value: "sys_communityid = 1001" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeItemExits).toHaveBeenCalled();
    });
    const putBody = replaceContentTypeItemExits.mock.calls.at(-1)?.[1] as {
      inputTranslations?: Array<{ applyWhenText?: string }>;
    };
    expect(putBody.inputTranslations?.[0]?.applyWhenText).toBe("sys_communityid = 1001");
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("clears the held lock when itemExits PUT returns 409 (#3895)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    replaceContentTypeItemExits.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-add-fqn"), {
      target: { value: "Java/global/percussion/generic/sys_ToUpperCase" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-add"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  const sampleWithField = {
    ...sampleDetail,
    fields: [{ name: "sys_title", label: "Title", fieldType: "system" }],
  };

  it("keeps field-rule expression editors disabled until lock (#3896)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-rule-expressions")).toBeTruthy();
    });
    await waitFor(() => {
      expect(getContentTypeFieldRuleExpressions).toHaveBeenCalledWith("percPage", "sys_title");
    });
    const validation = screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement;
    expect(validation.disabled).toBe(true);
    fireEvent.change(validation, { target: { value: 'sys_title <> "#nope"' } });
    expect(validation.value).toBe("");
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(replaceContentTypeFieldRuleExpressions).not.toHaveBeenCalled();
    expect((screen.getByTestId("developer-ct-fr-apply-when") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
    expect(
      (screen.getByTestId("developer-ct-fr-apply-when-if-empty") as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByTestId("developer-ct-fr-readonly-add") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("saves field-rule expressions via dedicated PUT after lock (#3896)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(getContentTypeFieldRuleExpressions).toHaveBeenCalledWith("percPage", "sys_title");
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: 'sys_title <> "#3896-field-rule"' },
    });
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeFieldRuleExpressions).toHaveBeenCalled();
    });
    const call = replaceContentTypeFieldRuleExpressions.mock.calls.at(-1);
    expect(call?.[0]).toBe("percPage");
    expect(call?.[1]).toBe("sys_title");
    expect(call?.[2].validation?.[0].conditionals?.[0].value).toBe("#3896-field-rule");
    expect(call?.[2].applyWhen).toEqual([]);
    expect(call?.[2].applyWhenIfFieldEmpty).toBe(false);
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("saves field-rule apply-when after lock (#4446)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-fr-apply-when") as HTMLTextAreaElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-apply-when"), {
      target: { value: "sys_workflowid = 5" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-fr-apply-when-if-empty"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeFieldRuleExpressions).toHaveBeenCalled();
    });
    const call = replaceContentTypeFieldRuleExpressions.mock.calls.at(-1);
    expect(call?.[2].applyWhen?.[0].conditionals?.[0]).toEqual({
      variable: "sys_workflowid",
      operator: "=",
      value: "5",
    });
    expect(call?.[2].applyWhenIfFieldEmpty).toBe(true);
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
  });

  it("adds, edits, reorders, validates, removes, and saves read-only rules (#8210)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    getContentTypeFieldRuleExpressions.mockResolvedValue({
      fieldName: "sys_title",
      validation: [],
      visibility: [],
      inputTranslation: [],
      outputTranslation: [],
      applyWhen: [],
      applyWhenIfFieldEmpty: false,
      readOnlyRules: [
        {
          type: "conditional",
          conditionals: [{ variable: "sys_workflowid", operator: "=", value: "5" }],
        },
      ],
      readOnlyRulesExpression: "sys_workflowid = 5",
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value).toBe(
      "sys_workflowid = 5",
    );

    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-add"));
    fireEvent.change(screen.getByTestId("developer-ct-fr-readonly-input-1"), {
      target: { value: "ref:sharedRequired" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-readonly-error-1").textContent).toMatch(
        /reference/i,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-readonly-input-1"), {
      target: { value: "sys_communityid = 10" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-add"));
    fireEvent.change(screen.getByTestId("developer-ct-fr-readonly-input-2"), {
      target: { value: "ext:Java/global/percussion/generic/sys_ToUpperCase" },
    });
    // Move the extension row above the community row, then remove the first row.
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-up-2"));
    expect((screen.getByTestId("developer-ct-fr-readonly-input-1") as HTMLInputElement).value).toBe(
      "ext:Java/global/percussion/generic/sys_ToUpperCase",
    );
    expect((screen.getByTestId("developer-ct-fr-readonly-input-2") as HTMLInputElement).value).toBe(
      "sys_communityid = 10",
    );
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-remove-0"));
    expect((screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value).toBe(
      "ext:Java/global/percussion/generic/sys_ToUpperCase",
    );
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeFieldRuleExpressions).toHaveBeenCalled();
    });
    const call = replaceContentTypeFieldRuleExpressions.mock.calls.at(-1);
    expect(call?.[2].readOnlyRules).toHaveLength(2);
    expect(call?.[2].readOnlyRules?.[0].type).toBe("extension");
    expect(call?.[2].readOnlyRules?.[1].conditionals?.[0].variable).toBe("sys_communityid");
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    // Reload persistence: the saved order stays in the row editors.
    expect((screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value).toBe(
      "ext:Java/global/percussion/generic/sys_ToUpperCase",
    );
    expect((screen.getByTestId("developer-ct-fr-readonly-input-1") as HTMLInputElement).value).toBe(
      "sys_communityid = 10",
    );
  });

  it("clears a blank read-only row after saving a cleared list and on Cancel (#8210)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    getContentTypeFieldRuleExpressions.mockResolvedValue({
      fieldName: "sys_title",
      validation: [],
      visibility: [],
      inputTranslation: [],
      outputTranslation: [],
      applyWhen: [],
      applyWhenIfFieldEmpty: false,
      readOnlyRules: [
        {
          type: "conditional",
          conditionals: [{ variable: "sys_workflowid", operator: "=", value: "5" }],
        },
      ],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-readonly-input-0"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(replaceContentTypeFieldRuleExpressions).toHaveBeenCalled();
    });
    const call = replaceContentTypeFieldRuleExpressions.mock.calls.at(-1);
    expect(call?.[2].readOnlyRules).toEqual([]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-readonly-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ct-fr-readonly-input-0")).toBeNull();

    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-fr-readonly-add") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-add"));
    expect(screen.getByTestId("developer-ct-fr-readonly-input-0")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ct-lock-cancel"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-readonly-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ct-fr-readonly-input-0")).toBeNull();
  });

  it("clears the held lock when field-rule PUT returns 409 (#3896)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    replaceContentTypeFieldRuleExpressions.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Locked by another user" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: 'sys_title <> "#3896"' },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-error").textContent).toMatch(
        /Could not save field rule expressions/i,
      );
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
      /Could not save content type/i,
    );
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
  });

  it("disables delete until a lock is held and does not call DELETE", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-delete")).toBeTruthy();
    });
    const delBtn = screen.getByTestId("developer-ct-delete") as HTMLButtonElement;
    expect(delBtn.disabled).toBe(true);
    fireEvent.click(delBtn);
    expect(deleteContentType).not.toHaveBeenCalled();
    expect(lockContentType).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("deletes after lock and confirm", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    });
    fireEvent.click(screen.getByTestId("developer-ct-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteContentType).toHaveBeenCalledWith("percPage");
    expect(unlockContentType).not.toHaveBeenCalled();
  });

  it("closes type-delete confirm if lock is released before submit", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    });
    fireEvent.click(screen.getByTestId("developer-ct-delete"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ct-lock-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    });
    expect(deleteContentType).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_LOCK_REQUIRED,
    );
  });

  it("unlocked DELETE 409 does not steal the lock", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    deleteContentType.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Design lock required" },
    });
    const onDeleted = vi.fn();
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-delete") as HTMLButtonElement).disabled).toBe(false);
    });
    lockContentType.mockClear();
    fireEvent.click(screen.getByTestId("developer-ct-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(deleteContentType).toHaveBeenCalledTimes(1);
    expect(lockContentType).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_DELETE_LOCK_REQUIRED,
    );
  });

  it("surfaces 403 non-Admin on delete", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    deleteContentType.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-delete") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_FORBIDDEN,
    );
  });

  it("exports design XML without a lock (#4034)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-export")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-export"));
    await waitFor(() => {
      expect(exportContentType).toHaveBeenCalledWith("percPage");
    });
    expect(downloadXmlFile).toHaveBeenCalledWith(
      "<ItemDefData><PSXItemDefSummary name=\"percPage\" /></ItemDefData>",
      "percPage.xml",
    );
    expect(lockContentType).not.toHaveBeenCalled();
  });

  it("surfaces export 404 in the detail banner (#4034)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    exportContentType.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: { message: "Content type not found: missing" },
    });
    render(<ContentTypeDetailPanel idOrName="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-export")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-export"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        DEV_MSG.CT_EXPORT_NOT_FOUND,
      );
    });
    expect(downloadXmlFile).not.toHaveBeenCalled();
  });

  it("disables include picker until lock (#4036 CD-04)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-include")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-include-origin") as HTMLSelectElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-include-submit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(includeContentTypeField).not.toHaveBeenCalled();
  });

  it("includes a system field after lock and keeps origin system (#4036 CD-04)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-origin"), {
      target: { value: "system" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-name"), {
      target: { value: "sys_suffix" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-include-submit"));
    await waitFor(() => {
      expect(includeContentTypeField).toHaveBeenCalledWith("percPage", {
        name: "sys_suffix",
        fieldType: "system",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/included/i);
    });
    expect(screen.getByTestId("developer-ct-field-origin-sys_suffix").textContent).toBe("system");
    expect(unlockContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
  });

  it("includes a shared field after lock and keeps origin shared (#4036 CD-04)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    includeContentTypeField.mockResolvedValueOnce({
      ...sampleDetail,
      fields: [{ name: "displaytitle", fieldType: "shared", label: "Display title" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-origin"), {
      target: { value: "shared" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-name"), {
      target: { value: "displaytitle" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-include-submit"));
    await waitFor(() => {
      expect(includeContentTypeField).toHaveBeenCalledWith("percPage", {
        name: "displaytitle",
        fieldType: "shared",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-origin-displaytitle").textContent).toBe(
        "shared",
      );
    });
  });

  it("surfaces duplicate include 409 without dropping the lock (#4036 CD-04)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", fieldType: "system" }],
    });
    includeContentTypeField.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Field already included: sys_title" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-name"), {
      target: { value: "sys_title" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-include-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
        /Could not include field/i,
      );
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
      /already included/i,
    );
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    expect((screen.getByTestId("developer-ct-include-submit") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("surfaces unknown include 404 and keeps the lock (#4036 CD-04)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    includeContentTypeField.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: { message: "Unknown system field: nope_field" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-name"), {
      target: { value: "nope_field" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-include-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
        /Could not include field/i,
      );
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(/Unknown system field/i);
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
  });

  it("surfaces unlocked include 409 and clears the local lock (#4036 CD-04)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    includeContentTypeField.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Could not include content type field; design lock required" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-include-name"), {
      target: { value: "sys_suffix" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-include-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
        /Could not include field/i,
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-include-name") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("keeps local field add/delete disabled until lock and does not POST (#4045)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "rx_note", label: "Note", fieldType: "local" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fields")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-field-add-name") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-field-add") as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByTestId("developer-ct-field-delete-rx_note") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ct-field-add-name"), {
      target: { value: "rx_other" },
    });
    expect((screen.getByTestId("developer-ct-field-add-name") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByTestId("developer-ct-field-add"));
    fireEvent.click(screen.getByTestId("developer-ct-field-delete-rx_note"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(addLocalContentTypeField).not.toHaveBeenCalled();
    expect(deleteLocalContentTypeField).not.toHaveBeenCalled();
  });

  it("POSTs a local field after lock and shows it in the catalog (#4045)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    addLocalContentTypeField.mockResolvedValueOnce({
      ...sampleDetail,
      fields: [
        {
          name: "rx_note",
          label: "Note",
          fieldType: "local",
          dataType: "text",
          control: "sys_EditBox",
        },
      ],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-field-add-name"), {
      target: { value: "rx_note" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-field-add-label"), {
      target: { value: "Note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-add"));
    await waitFor(() => {
      expect(addLocalContentTypeField).toHaveBeenCalledWith("percPage", {
        name: "rx_note",
        label: "Note",
        dataType: "text",
        control: "sys_EditBox",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-delete-rx_note")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/Local field added/i);
    expect(unlockContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
  });

  it("surfaces unlocked/lock 409 on POST and does not persist the field (#4045)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    addLocalContentTypeField.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Could not add content type field; design lock required" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-field-add-name"), {
      target: { value: "rx_note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not add local field.",
      );
    });
    expect(screen.queryByTestId("developer-ct-field-delete-rx_note")).toBeNull();
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("surfaces duplicate name 409 without dropping the held lock (#4045)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "rx_note", label: "Note", fieldType: "local" }],
    });
    addLocalContentTypeField.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Field already exists: rx_note" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-add-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-field-add-name"), {
      target: { value: "rx_note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
        /already exists/i,
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    expect(screen.getAllByTestId("developer-ct-field-delete-rx_note")).toHaveLength(1);
  });

  it("DELETEs a local field after lock and omits it from the catalog (#4045)", async () => {
    getContentTypeDetail
      .mockResolvedValueOnce({
        ...sampleDetail,
        fields: [
          { name: "rx_note", label: "Note", fieldType: "local" },
          { name: "sys_title", label: "Title", fieldType: "system" },
        ],
      })
      .mockResolvedValueOnce({
        ...sampleDetail,
        fields: [{ name: "sys_title", label: "Title", fieldType: "system" }],
      });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-delete-rx_note")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-field-delete-rx_note") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-delete-rx_note"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deleteLocalContentTypeField).toHaveBeenCalledWith("percPage", "rx_note");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-field-delete-rx_note")).toBeNull();
    });
    expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(
      /Local field deleted/i,
    );
    expect(unlockContentType).not.toHaveBeenCalled();
  });

  it("closes field-delete confirm if lock is released before submit", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "rx_note", label: "Note", fieldType: "local" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-delete-rx_note")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-field-delete-rx_note") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-delete-rx_note"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ct-lock-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    });
    expect(deleteLocalContentTypeField).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_LOCK_REQUIRED,
    );
  });

  it("keeps icon strategy disabled until lock (#4047)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-icon-source")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-icon-value") as HTMLInputElement).disabled).toBe(true);
    expect(setContentTypeIcon).not.toHaveBeenCalled();
    // No load failure: no describedby reference dangles (#7084 CD-11 polish).
    expect(screen.getByTestId("developer-ct-icon-source").getAttribute("aria-describedby")).toBeNull();
    expect(screen.getByTestId("developer-ct-icon-value").getAttribute("aria-describedby")).toBeNull();
  });

  it("saves specified icon via dedicated PUT after lock (#4047)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-source"), {
      target: { value: "specified" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-value"), {
      target: { value: "rx_resources/images/page.gif" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeIcon).toHaveBeenCalledWith(
        "percPage",
        "specified",
        "rx_resources/images/page.gif",
      );
    });
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
  });

  it("none clears the icon value on save (#4047)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeIcon.mockResolvedValue({
      source: "specified",
      value: "rx_resources/images/page.gif",
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).value).toBe(
        "specified",
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-source"), {
      target: { value: "none" },
    });
    expect((screen.getByTestId("developer-ct-icon-value") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(setContentTypeIcon).toHaveBeenCalledWith("percPage", "none", "");
    });
  });

  it("blank non-none is 400 and does not PUT (#4047)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-source"), {
      target: { value: "specified" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toMatch(
        /value is required when source is not none/i,
      );
    });
    expect(setContentTypeIcon).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
  });

  it("clears the held lock when icon PUT returns 409 (#4047)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    setContentTypeIcon.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-source"), {
      target: { value: "fromFileField" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-value"), {
      target: { value: "item_file_attachment" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save icon strategy.",
      );
    });
    expect(setContentTypeIcon).toHaveBeenCalledWith(
      "percPage",
      "fromFileField",
      "item_file_attachment",
    );
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
      true,
    );
  });

  it("surfaces a non-blocking notice when GET icon fails (#7084 CD-11)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    getContentTypeIcon.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-icon-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-icon-error").textContent).toContain(
      "Could not load icon strategy.",
    );
    expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).value).toBe(
      "none",
    );
    expect(screen.queryByTestId("developer-ct-detail-error")).toBeNull();
    // Screen-reader context (#7084 CD-11 polish): both editors name the load
    // notice so the fallback-to-none state is announced on focus.
    expect(
      screen.getByTestId("developer-ct-icon-source").getAttribute("aria-describedby"),
    ).toBe("developer-ct-icon-load-error-text");
    expect(
      screen.getByTestId("developer-ct-icon-value").getAttribute("aria-describedby"),
    ).toBe("developer-ct-icon-load-error-text");
    expect(screen.getByTestId("developer-ct-icon-error").getAttribute("id")).toBe(
      "developer-ct-icon-load-error-text",
    );
  });

  it("shows a keyed error and keeps edits when icon PUT fails without 409 (#7084 CD-11)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    setContentTypeIcon.mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: null,
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-source"), {
      target: { value: "specified" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-icon-value"), {
      target: { value: "rx_resources/images/page.gif" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not save icon strategy.",
      );
    });
    // No data loss: the failed save keeps the user's edits and the held lock.
    expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).value).toBe(
      "specified",
    );
    expect((screen.getByTestId("developer-ct-icon-value") as HTMLInputElement).value).toBe(
      "rx_resources/images/page.gif",
    );
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    expect((screen.getByTestId("developer-ct-icon-source") as HTMLSelectElement).disabled).toBe(
      false,
    );
  });

  it("disables rename until a lock is held and does not call PUT name", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-name")).toBeTruthy();
    });
    const renameBtn = screen.getByTestId("developer-ct-rename") as HTMLButtonElement;
    expect(renameBtn.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "percRenamedPage" },
    });
    expect(renameBtn.disabled).toBe(true);
    fireEvent.click(renameBtn);
    expect(renameContentType).not.toHaveBeenCalled();
    expect(lockContentType).not.toHaveBeenCalled();
  });

  it("name-only edit does not enable Save (bulk PUT does not rename)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    });
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "percRenamedPage" },
    });
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-rename") as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("disables rename for blank or spaced names", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    const renameBtn = screen.getByTestId("developer-ct-rename") as HTMLButtonElement;
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "   " },
    });
    expect(renameBtn.disabled).toBe(true);
    fireEvent.click(renameBtn);
    expect(renameContentType).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "bad name" },
    });
    expect(renameBtn.disabled).toBe(true);
    fireEvent.click(renameBtn);
    expect(renameContentType).not.toHaveBeenCalled();
  });

  it("renames after lock with a unique name", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    const onRenamed = vi.fn();
    render(
      <ContentTypeDetailPanel
        idOrName="percPage"
        onBack={() => undefined}
        onRenamed={onRenamed}
      />,
    );
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    });
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "percRenamedPage" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-rename"));
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalled();
    });
    expect(renameContentType).toHaveBeenCalledWith("percPage", "percRenamedPage");
    expect(screen.getByTestId("developer-ct-detail-notice").textContent).toBe(
      DEV_MSG.CT_RENAMED,
    );
    expect(screen.getByTestId("developer-ct-detail-name").textContent).toContain(
      "percRenamedPage",
    );
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
    expect(lockContentType).toHaveBeenCalledTimes(1);
  });

  it("unlocked rename 409 does not steal the lock", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    renameContentType.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Design lock required" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "percRenamedPage" },
    });
    lockContentType.mockClear();
    fireEvent.click(screen.getByTestId("developer-ct-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(renameContentType).toHaveBeenCalledTimes(1);
    expect(lockContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_RENAME_LOCK_REQUIRED,
    );
  });

  it("surfaces 409 duplicate or reserved name", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    renameContentType.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Content type name already exists: Folder" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "Folder" },
    });
    lockContentType.mockClear();
    fireEvent.click(screen.getByTestId("developer-ct-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(renameContentType).toHaveBeenCalledWith("percPage", "Folder");
    expect(lockContentType).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_DUPLICATE,
    );
  });

  it("surfaces 400 blank or spaces from REST", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    renameContentType.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Content type name must not contain spaces" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "percRenamedPage" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_INVALID_NAME,
    );
  });

  it("surfaces 403 non-Admin on rename", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    renameContentType.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-name"), {
      target: { value: "percRenamedPage" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
      DEV_MSG.CT_FORBIDDEN,
    );
  });

  it("keeps local field display labels read-only until lock (#4463)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "rx_note", fieldType: "local", label: "Note:", searchable: true }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-label-rx_note")).toBeTruthy();
    });
    const input = screen.getByTestId("developer-ct-field-label-rx_note") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.value).toBe("Note:");
    fireEvent.change(input, { target: { value: "Headline" } });
    expect(input.value).toBe("Note:");
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("saves a local field display label after lock and releases the lock (#4463)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "rx_note", fieldType: "local", label: "Note:", searchable: true }],
    });
    updateContentTypeDetail.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      ...body,
      fields: [{ name: "rx_note", fieldType: "local", label: "Headline:", searchable: true }],
    }));
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-field-label-rx_note") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-field-label-rx_note"), {
      target: { value: "Headline" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(updateContentTypeDetail).toHaveBeenCalledWith(
        "percPage",
        expect.objectContaining({
          fields: [expect.objectContaining({ name: "rx_note", label: "Headline" })],
        }),
      );
    });
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/saved/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect(
      (screen.getByTestId("developer-ct-field-label-rx_note") as HTMLInputElement).value,
    ).toBe("Headline:");
  });

  it("rejects a blank local field display label before PUT (#4463)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "rx_note", fieldType: "local", label: "Note:", searchable: true }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-field-label-rx_note") as HTMLInputElement).disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-field-label-rx_note"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        DEV_MSG.CT_FIELD_LABEL_BLANK,
      );
    });
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
  });

  it("does not expose an editable label on system fields (#4463)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title", fieldType: "system", label: "Title:", searchable: true }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-origin-sys_title").textContent).toBe("system");
    });
    expect(screen.queryByTestId("developer-ct-field-label-sys_title")).toBeNull();
  });

  it("reorders parent fields on save and reset does not write (#4894)", async () => {
    const fields = [
      { name: "sys_title", fieldType: "system", label: "Title:", searchable: true },
      { name: "rx_note", fieldType: "local", label: "Note:", searchable: true },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-down-sys_title") as HTMLButtonElement).disabled).toBe(
        true,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-down-sys_title") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    const names = () =>
      screen.getAllByTestId("developer-ct-field-row").map((row) => row.getAttribute("data-field-name"));
    expect(names()).toEqual(["sys_title", "rx_note"]);
    fireEvent.click(screen.getByTestId("developer-ct-field-down-sys_title"));
    expect(names()).toEqual(["rx_note", "sys_title"]);
    fireEvent.click(screen.getByTestId("developer-ct-field-order-reset"));
    expect(names()).toEqual(["sys_title", "rx_note"]);
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("developer-ct-field-down-sys_title"));
    updateContentTypeDetail.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      fields: [
        { name: "rx_note", fieldType: "local", label: "Note:", sequence: 0 },
        { name: "sys_title", fieldType: "system", label: "Title:", sequence: 1 },
      ],
      label: body.label,
      description: body.description,
    }));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(updateContentTypeDetail).toHaveBeenCalled();
    });
    const body = updateContentTypeDetail.mock.calls[0][1] as {
      fields: Array<{ name: string; sequence?: number }>;
    };
    const sequences = Object.fromEntries(body.fields.map((f) => [f.name, f.sequence]));
    expect(sequences.rx_note).toBe(0);
    expect(sequences.sys_title).toBe(1);
    await waitFor(() => {
      expect(names()).toEqual(["rx_note", "sys_title"]);
    });
  });

  it("keeps a 403 on the panel and does not revert unsaved field order (#4894)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [
        { name: "sys_title", fieldType: "system", label: "Title:" },
        { name: "rx_note", fieldType: "local", label: "Note:" },
      ],
    });
    updateContentTypeDetail.mockRejectedValue({ status: 403, statusText: "Forbidden", body: null });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-down-sys_title") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-down-sys_title"));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain("403");
    });
    expect(
      screen.getAllByTestId("developer-ct-field-row").map((row) => row.getAttribute("data-field-name")),
    ).toEqual(["rx_note", "sys_title"]);
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
  });

  it("reorders child field-set fields on save with fieldSet sequences (#6464)", async () => {
    const fields = [
      { name: "rx_body", fieldType: "local", label: "Body:", searchable: true },
      {
        name: "rx_ka",
        fieldType: "local",
        fieldSet: "kid",
        label: "Ka:",
        searchable: true,
        sequence: 0,
      },
      {
        name: "rx_kb",
        fieldType: "local",
        fieldSet: "kid",
        label: "Kb:",
        searchable: true,
        sequence: 1,
      },
    ];
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields,
      childFieldSets: ["kid"],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-child-field-down-rx_ka") as HTMLButtonElement).disabled,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-child-field-down-rx_ka") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    const names = () =>
      screen
        .getAllByTestId("developer-ct-field-row")
        .map((row) => row.getAttribute("data-field-name"));
    expect(names()).toEqual(["rx_body", "rx_ka", "rx_kb"]);
    fireEvent.click(screen.getByTestId("developer-ct-child-field-down-rx_ka"));
    expect(names()).toEqual(["rx_body", "rx_kb", "rx_ka"]);
    fireEvent.click(screen.getByTestId("developer-ct-field-order-reset"));
    expect(names()).toEqual(["rx_body", "rx_ka", "rx_kb"]);
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("developer-ct-child-field-down-rx_ka"));
    updateContentTypeDetail.mockImplementation(async (_id, body) => ({
      ...sampleDetail,
      fields: [
        { name: "rx_body", fieldType: "local", label: "Body:", sequence: 0 },
        { name: "rx_kb", fieldType: "local", fieldSet: "kid", label: "Kb:", sequence: 0 },
        { name: "rx_ka", fieldType: "local", fieldSet: "kid", label: "Ka:", sequence: 1 },
      ],
      childFieldSets: ["kid"],
      label: body.label,
      description: body.description,
    }));
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(updateContentTypeDetail).toHaveBeenCalled();
    });
    const body = updateContentTypeDetail.mock.calls[0][1] as {
      fields: Array<{ name: string; fieldSet?: string; sequence?: number }>;
    };
    const byName = Object.fromEntries(body.fields.map((f) => [f.name, f]));
    expect(byName.rx_kb.sequence).toBe(0);
    expect(byName.rx_kb.fieldSet).toBe("kid");
    expect(byName.rx_ka.sequence).toBe(1);
    expect(byName.rx_ka.fieldSet).toBe("kid");
    expect(byName.rx_body.sequence).toBe(0);
    expect(byName.rx_body.fieldSet).toBeUndefined();
    await waitFor(() => {
      expect(names()).toEqual(["rx_body", "rx_kb", "rx_ka"]);
    });
  });

  it("sets the description only after success and leaves label and enabled (#5433)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title" }, { name: "title" }],
    });
    const onSaved = vi.fn();
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe(
        "Page type",
      );
    });
    expect((screen.getByTestId("developer-ct-set-description-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    expect(screen.queryByTestId("developer-ct-set-description-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-set-description-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-set-description-save"));
    expect(screen.queryByTestId("developer-ct-set-description-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: "later" },
    });
    expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe(
      "Page type",
    );
    fireEvent.click(screen.getByTestId("developer-ct-set-description-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe(
      "Page type",
    );
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);

    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      description: "note",
      fields: [{ name: "sys_title" }, { name: "title" }],
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-description-notice").textContent).toBe(CT_DESC_MSG.SAVED);
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", { description: "note" });
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe(
      "note",
    );
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe("note");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("clears a blank description and keeps the previous description on 400, 403, and 409 (#5433)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    updateContentTypeDetail.mockResolvedValue({ ...sampleDetail, description: "" });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-set-description-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-description-notice").textContent).toBe(CT_DESC_MSG.CLEARED);
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", { description: "" });
    expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe("");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);

    for (const status of [400, 403, 409]) {
      updateContentTypeDetail.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
      fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-ct-set-description-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-set-description-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.queryByTestId("developer-ct-set-description-notice")).toBeNull();
      expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe(
        "",
      );
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
      fireEvent.click(screen.getByTestId("developer-ct-set-description-cancel"));
    }
  });

  it("does not show a description when the update changes the label or drops fields (#5433)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title" }, { name: "title" }],
    });
    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      description: "note",
      label: "Pages",
      fields: [{ name: "sys_title" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-set-description-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-description-error").textContent).toContain(
        CT_DESC_MSG.ERROR,
      );
    });
    expect(screen.queryByTestId("developer-ct-set-description-notice")).toBeNull();
    expect(screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description")).toBe(
      "Page type",
    );
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);
  });

  it("sets the label only after success and leaves description and enabled (#5464)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title" }, { name: "title" }],
    });
    const onSaved = vi.fn();
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe(
        "Page",
      );
    });
    expect((screen.getByTestId("developer-ct-set-label-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    expect(screen.queryByTestId("developer-ct-set-label-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-set-label-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-set-label-save"));
    expect(screen.queryByTestId("developer-ct-set-label-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: "later" },
    });
    expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe("Page");
    fireEvent.click(screen.getByTestId("developer-ct-set-label-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe("Page");
    expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).value).toBe("percPage");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);

    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      label: "Pages",
      fields: [{ name: "sys_title" }, { name: "title" }],
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: " Pages " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-label-notice").textContent).toBe(CT_LABEL_MSG.SAVED);
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", { label: "Pages" });
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe("Pages");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Pages");
    expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).value).toBe("percPage");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("shows the name for a blank label and keeps it on 400, 403, and 409 (#5464)", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    updateContentTypeDetail.mockResolvedValue({ ...sampleDetail, label: "" });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-set-label-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-label-notice").textContent).toBe(CT_LABEL_MSG.CLEARED);
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", { label: "" });
    expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe(
      "percPage",
    );
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("percPage");
    expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).value).toBe("percPage");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);

    for (const status of [400, 403, 409]) {
      updateContentTypeDetail.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
      fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-ct-set-label-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-set-label-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.queryByTestId("developer-ct-set-label-notice")).toBeNull();
      expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe(
        "percPage",
      );
      expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).value).toBe("percPage");
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
        "Page type",
      );
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
      fireEvent.click(screen.getByTestId("developer-ct-set-label-cancel"));
    }
  });

  it("does not show a label when the update changes the description or enabled flag (#5464)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ name: "sys_title" }, { name: "title" }],
    });
    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      label: "Pages",
      description: "changed",
      enabled: false,
      fields: [{ name: "sys_title" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-set-label-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: "Pages" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-label-error").textContent).toContain(CT_LABEL_MSG.ERROR);
    });
    expect(screen.queryByTestId("developer-ct-set-label-notice")).toBeNull();
    expect(screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label")).toBe("Page");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-name") as HTMLInputElement).value).toBe("percPage");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect((screen.getByTestId("developer-ct-enabled") as HTMLInputElement).checked).toBe(true);
  });

  it("does not give shared or system fields a required editor (#5465)", async () => {
    getContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [
        { name: "sys_title", fieldType: "system", label: "Title:", required: true },
        { name: "rx_shared", fieldType: "shared", label: "Shared:", required: false },
      ],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-required-none")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ct-field-required-edit")).toBeNull();
    expect(screen.queryByTestId("developer-ct-field-required-sys_title")).toBeNull();
    expect(screen.queryByTestId("developer-ct-field-required-rx_shared")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
  });

  it("marks one local field required only after success and leaves the other field, label, and description (#5465)", async () => {
    const fields = [
      { name: "sys_title", fieldType: "system", label: "Title:", required: true, occurrence: "required" },
      { name: "rx_shared", fieldType: "shared", label: "Shared:", required: false, occurrence: "optional" },
      { name: "rx_note", fieldType: "local", label: "Note:", required: false, occurrence: "optional" },
      { name: "rx_other", fieldType: "local", label: "Other:", required: false, occurrence: "optional" },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    const onSaved = vi.fn();
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-name")).toBe(
        "rx_note",
      );
    });
    expect(
      screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
    ).toBe("false");
    expect((screen.getByTestId("developer-ct-field-required-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
    expect(screen.queryByTestId("developer-ct-field-required-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-required-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
    const options = Array.from(
      (screen.getByTestId("developer-ct-field-required-field") as HTMLSelectElement).options,
    ).map((option) => option.value);
    expect(options).toEqual(["rx_note", "rx_other"]);
    fireEvent.click(screen.getByTestId("developer-ct-field-required-save"));
    expect(screen.queryByTestId("developer-ct-field-required-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-input"));
    expect(
      screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
    ).toBe("false");
    fireEvent.click(screen.getByTestId("developer-ct-field-required-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
    ).toBe("false");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );

    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [
        fields[0],
        fields[1],
        { ...fields[2], required: true, occurrence: "required" },
        fields[3],
      ],
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-input"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-required-notice").textContent).toBe(
        CT_FIELD_REQUIRED_MSG.SAVED,
      );
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", {
      fields: [{ name: "rx_note", required: true }],
    });
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
    ).toBe("true");
    expect((screen.getByTestId("developer-ct-field-required-rx_note") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-field-required-rx_other") as HTMLInputElement).checked).toBe(
      false,
    );
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("clears one local field required and keeps the previous flag on 400, 403, and 409 (#5465)", async () => {
    const fields = [
      { name: "rx_note", fieldType: "local", label: "Note:", required: true, occurrence: "required" },
      { name: "rx_other", fieldType: "local", label: "Other:", required: false, occurrence: "optional" },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [
        { ...fields[0], required: false, occurrence: "optional" },
        fields[1],
      ],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-required-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-input"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-required-notice").textContent).toBe(
        CT_FIELD_REQUIRED_MSG.CLEARED,
      );
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", {
      fields: [{ name: "rx_note", required: false }],
    });
    expect(
      screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
    ).toBe("false");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );

    for (const status of [400, 403, 409]) {
      updateContentTypeDetail.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
      fireEvent.click(screen.getByTestId("developer-ct-field-required-input"));
      fireEvent.click(screen.getByTestId("developer-ct-field-required-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-field-required-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.queryByTestId("developer-ct-field-required-notice")).toBeNull();
      expect(
        screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
      ).toBe("false");
      expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
        "Page type",
      );
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
      fireEvent.click(screen.getByTestId("developer-ct-field-required-cancel"));
    }
  });

  it("does not show a required flag when the update changes the label or another field (#5465)", async () => {
    const fields = [
      { name: "rx_note", fieldType: "local", label: "Note:", required: false, occurrence: "optional" },
      { name: "rx_other", fieldType: "local", label: "Other:", required: false, occurrence: "optional" },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      label: "Pages",
      description: "changed",
      fields: [{ ...fields[0], required: true, occurrence: "required" }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-required-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-required-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-input"));
    fireEvent.click(screen.getByTestId("developer-ct-field-required-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-required-error").textContent).toContain(
        CT_FIELD_REQUIRED_MSG.ERROR,
      );
    });
    expect(screen.queryByTestId("developer-ct-field-required-notice")).toBeNull();
    expect(
      screen.getByTestId("developer-ct-field-required-text").getAttribute("data-field-required"),
    ).toBe("false");
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
  });

  it("does not offer a searchable editor when the content type has no fields (#5466)", async () => {
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields: [] });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-searchable-none")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ct-field-searchable-edit")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(setContentTypeSearchIndexing).not.toHaveBeenCalled();
  });

  it("marks one field searchable only after success and leaves the other field and search indexing (#5466)", async () => {
    const fields = [
      {
        name: "sys_title",
        fieldType: "system",
        label: "Title:",
        searchable: true,
        required: true,
        occurrence: "required",
      },
      {
        name: "rx_shared",
        fieldType: "shared",
        label: "Shared:",
        searchable: false,
        required: false,
        occurrence: "optional",
      },
      {
        name: "rx_note",
        fieldType: "local",
        label: "Note:",
        searchable: false,
        required: false,
        occurrence: "optional",
      },
      {
        name: "rx_other",
        fieldType: "local",
        label: "Other:",
        searchable: true,
        required: false,
        occurrence: "optional",
      },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    const onSaved = vi.fn();
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-name")).toBe(
        "sys_title",
      );
    });
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("true");
    expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-field-searchable-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    expect(screen.queryByTestId("developer-ct-field-searchable-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-searchable-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    const options = Array.from(
      (screen.getByTestId("developer-ct-field-searchable-field") as HTMLSelectElement).options,
    ).map((option) => option.value);
    expect(options).toEqual(["sys_title", "rx_shared", "rx_note", "rx_other"]);
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-save"));
    expect(screen.queryByTestId("developer-ct-field-searchable-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(setContentTypeSearchIndexing).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-field-searchable-field"), {
      target: { value: "rx_note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-input"));
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("false");
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-name"),
    ).toBe("rx_note");
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("false");

    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-field-searchable-field"), {
      target: { value: "rx_note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-input"));
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("false");
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();

    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [fields[0], fields[1], { ...fields[2], searchable: true }, fields[3]],
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-field-searchable-field"), {
      target: { value: "rx_note" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-input"));
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-searchable-notice").textContent).toBe(
        CT_FIELD_SEARCHABLE_MSG.SAVED,
      );
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", {
      fields: [{ name: "rx_note", searchable: true }],
    });
    expect(setContentTypeSearchIndexing).not.toHaveBeenCalled();
    expect(setContentTypeEnabled).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("true");
    expect((screen.getByTestId("developer-ct-field-search-rx_note") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-field-search-rx_other") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-field-search-rx_shared") as HTMLInputElement).checked).toBe(
      false,
    );
    expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("clears one field searchable and keeps the previous flag on 400, 403, and 409 (#5466)", async () => {
    const fields = [
      {
        name: "rx_note",
        fieldType: "local",
        label: "Note:",
        searchable: true,
        required: false,
        occurrence: "optional",
      },
      {
        name: "rx_other",
        fieldType: "local",
        label: "Other:",
        searchable: false,
        required: false,
        occurrence: "optional",
      },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [{ ...fields[0], searchable: false }, fields[1]],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-searchable-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-input"));
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-searchable-notice").textContent).toBe(
        CT_FIELD_SEARCHABLE_MSG.CLEARED,
      );
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", {
      fields: [{ name: "rx_note", searchable: false }],
    });
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("false");
    expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked).toBe(
      true,
    );
    expect(setContentTypeSearchIndexing).not.toHaveBeenCalled();

    for (const status of [400, 403, 409]) {
      updateContentTypeDetail.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
      fireEvent.click(screen.getByTestId("developer-ct-field-searchable-input"));
      fireEvent.click(screen.getByTestId("developer-ct-field-searchable-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-field-searchable-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.queryByTestId("developer-ct-field-searchable-notice")).toBeNull();
      expect(
        screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
      ).toBe("false");
      expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked).toBe(
        true,
      );
      expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
        "Page type",
      );
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by Admin/i);
      fireEvent.click(screen.getByTestId("developer-ct-field-searchable-cancel"));
    }
  });

  it("does not show a searchable flag when the update changes search indexing companions (#5466)", async () => {
    const fields = [
      {
        name: "rx_note",
        fieldType: "local",
        label: "Note:",
        searchable: false,
        required: false,
        occurrence: "optional",
      },
      {
        name: "rx_other",
        fieldType: "local",
        label: "Other:",
        searchable: true,
        required: false,
        occurrence: "optional",
      },
    ];
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields });
    updateContentTypeDetail.mockResolvedValue({
      ...sampleDetail,
      label: "Pages",
      description: "changed",
      fields: [{ ...fields[0], searchable: true }, { ...fields[1], searchable: false }],
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-field-searchable-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-edit"));
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-input"));
    fireEvent.click(screen.getByTestId("developer-ct-field-searchable-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-field-searchable-error").textContent).toContain(
        CT_FIELD_SEARCHABLE_MSG.ERROR,
      );
    });
    expect(screen.queryByTestId("developer-ct-field-searchable-notice")).toBeNull();
    expect(
      screen.getByTestId("developer-ct-field-searchable-text").getAttribute("data-field-searchable"),
    ).toBe("false");
    expect((screen.getByTestId("developer-ct-field-search-rx_other") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-search-indexing") as HTMLInputElement).checked).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe("Page");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
    expect(setContentTypeSearchIndexing).not.toHaveBeenCalled();
  });

  async function openLockedCtPanel() {
    getContentTypeDetail.mockResolvedValue({ ...sampleDetail, fields: [] });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-label-text")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-set-label-edit") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-ct-tab-properties"));
  }

  it("focuses the label input when the editor opens (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    expect(screen.getByTestId("developer-ct-set-label-input")).toHaveFocus();
  });

  it("Escape cancels the label edit without calling save (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ct-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-ct-set-label-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-ct-set-label-text").getAttribute("data-ct-label"),
    ).toBe("Page");
  });

  it("returns focus to the label edit button after Escape (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ct-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-ct-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-ct-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after Cancel (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-ct-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-ct-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after Save (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-label-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-label-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-set-label-editor")).toBeNull();
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", { label: "note" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-label-edit")).toHaveFocus();
    });
    expect(screen.getByTestId("developer-ct-set-label-notice")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("focuses the description input when the editor opens (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    expect(screen.getByTestId("developer-ct-set-description-input")).toHaveFocus();
  });

  it("Escape cancels the description edit without calling save (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ct-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-ct-set-description-editor")).toBeNull();
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-ct-set-description-text").getAttribute("data-ct-description"),
    ).toBe("Page type");
  });

  it("returns focus to the description edit button after Escape (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ct-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-ct-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-ct-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after Cancel (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-cancel"));
    expect(updateContentTypeDetail).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-ct-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-ct-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after Save (#6747)", async () => {
    await openLockedCtPanel();
    fireEvent.click(screen.getByTestId("developer-ct-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-ct-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-ct-set-description-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ct-set-description-editor")).toBeNull();
    });
    expect(updateContentTypeDetail).toHaveBeenCalledWith("percPage", {
      description: "note",
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-set-description-edit")).toHaveFocus();
    });
    expect(screen.getByTestId("developer-ct-set-description-notice")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("defaults to Fields tab and preserves unsaved edits across tab switches", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fields-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-tab-fields")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("developer-ct-tab-field-config")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-tab-child-sets")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-tab-associations")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-tab-properties")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-tab-security")).toBeTruthy();

    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(/Locked by /i);
    });

    fireEvent.click(screen.getByTestId("developer-ct-tab-properties"));
    const labelInput = screen.getByTestId("developer-ct-label") as HTMLInputElement;
    fireEvent.change(labelInput, { target: { value: "Edited Label" } });

    fireEvent.click(screen.getByTestId("developer-ct-tab-fields"));
    expect(screen.getByTestId("developer-ct-tabpanel-fields")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-ct-tabpanel-properties")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("developer-ct-tab-properties"));
    expect((screen.getByTestId("developer-ct-label") as HTMLInputElement).value).toBe(
      "Edited Label",
    );
  });

  describe("child field-set authoring (#8545)", () => {
    async function openChildSetsTab() {
      render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
      await waitFor(() => {
        expect(
          (screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled,
        ).toBe(false);
      });
      fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
          /Locked by /i,
        );
      });
      fireEvent.click(screen.getByTestId("developer-ct-tab-child-sets"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-fieldset-section")).toBeTruthy();
      });
    }

    const detailWithFieldSets = {
      ...sampleDetail,
      childFieldSets: ["kid", "other"],
      fieldSets: [
        {
          name: "kid",
          label: "Kids:",
          errorLabel: "Kids error",
          repeatability: "zeroOrMore",
          sequence: 0,
        },
        {
          name: "other",
          label: "Others:",
          repeatability: "oneOrMore",
          sequence: 1,
        },
      ],
    };

    it("creates a child field set from the Child sets tab", async () => {
      getContentTypeDetail.mockResolvedValue(sampleDetail);
      await openChildSetsTab();
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-add-name"), {
        target: { value: "kid" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-add-label"), {
        target: { value: "Kids" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-add-error"), {
        target: { value: "Kids error" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-add-field-name"), {
        target: { value: "rx_kid_seed" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-add-repeatability"), {
        target: { value: "oneOrMore" },
      });
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-add"));
      await waitFor(() => {
        expect(createContentTypeFieldSet).toHaveBeenCalledWith("percPage", {
          name: "kid",
          label: "Kids",
          errorLabel: "Kids error",
          repeatability: "oneOrMore",
          count: undefined,
          initialFieldName: "rx_kid_seed",
        });
      });
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-fieldset-row-kid")).toBeTruthy();
      });
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toBe(
        DEV_MSG.CT_FIELDSET_ADDED,
      );
    });

    it("allows selecting a target child field set when adding a local field", async () => {
      getContentTypeDetail.mockResolvedValue(detailWithFieldSets);
      addLocalContentTypeField.mockResolvedValue({
        ...detailWithFieldSets,
        fields: [
          {
            name: "rx_kid_note",
            fieldType: "local",
            label: "Kid Note:",
            fieldSet: "kid",
            sequence: 0,
          },
        ],
      });
      render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
      await waitFor(() => {
        expect(
          (screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled,
        ).toBe(false);
      });
      fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
          /Locked by /i,
        );
      });
      const select = screen.getByTestId(
        "developer-ct-field-add-fieldset",
      ) as HTMLSelectElement;
      expect(Array.from(select.options).map((o) => o.value)).toEqual(["", "kid", "other"]);
      fireEvent.change(screen.getByTestId("developer-ct-field-add-name"), {
        target: { value: "rx_kid_note" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-field-add-label"), {
        target: { value: "Kid Note" },
      });
      fireEvent.change(select, { target: { value: "kid" } });
      fireEvent.click(screen.getByTestId("developer-ct-field-add"));
      await waitFor(() => {
        expect(addLocalContentTypeField).toHaveBeenCalledWith(
          "percPage",
          expect.objectContaining({
            name: "rx_kid_note",
            label: "Kid Note",
            fieldSet: "kid",
          }),
        );
      });
      expect(select.value).toBe("");
    });

    it("updates child field-set metadata and moves it in parent-mapper order", async () => {
      getContentTypeDetail.mockResolvedValue(detailWithFieldSets);
      await openChildSetsTab();
      const label = screen.getByTestId("developer-ct-fieldset-label-kid") as HTMLInputElement;
      fireEvent.change(label, { target: { value: "Children" } });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-error-kid"), {
        target: { value: "Children error" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-repeatability-kid"), {
        target: { value: "count" },
      });
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-count-kid"), {
        target: { value: "2" },
      });
      updateContentTypeFieldSet.mockResolvedValueOnce({
        ...detailWithFieldSets,
        fieldSets: [
          { ...detailWithFieldSets.fieldSets[0], label: "Children:", count: 2 },
          detailWithFieldSets.fieldSets[1],
        ],
      });
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-save-kid"));
      await waitFor(() => {
        expect(updateContentTypeFieldSet).toHaveBeenCalledWith("percPage", "kid", {
          label: "Children",
          errorLabel: "Children error",
          repeatability: "count",
          count: 2,
        });
      });
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toBe(
        DEV_MSG.CT_FIELDSET_UPDATED,
      );
      updateContentTypeFieldSet.mockClear();
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-down-kid"));
      await waitFor(() => {
        expect(updateContentTypeFieldSet).toHaveBeenCalledWith("percPage", "kid", {
          sequence: 1,
        });
      });
    });

    it("renames and deletes a child field set with confirmation", async () => {
      getContentTypeDetail.mockResolvedValue(detailWithFieldSets);
      await openChildSetsTab();
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-rename-input-kid"), {
        target: { value: "kid_renamed" },
      });
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-rename-kid"));
      await waitFor(() => {
        expect(renameContentTypeFieldSet).toHaveBeenCalledWith(
          "percPage",
          "kid",
          "kid_renamed",
        );
      });
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toBe(
        DEV_MSG.CT_FIELDSET_RENAMED,
      );
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-delete-kid_renamed"));
      expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
        DEV_MSG.CT_FIELDSET_DELETE_CONFIRM,
      );
      getContentTypeDetail.mockResolvedValueOnce({
        ...sampleDetail,
        childFieldSets: ["other"],
        fieldSets: [detailWithFieldSets.fieldSets[1]],
      });
      fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
      await waitFor(() => {
        expect(deleteContentTypeFieldSet).toHaveBeenCalledWith("percPage", "kid_renamed");
      });
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-detail-notice").textContent).toBe(
          DEV_MSG.CT_FIELDSET_DELETED,
        );
      });
      expect(screen.queryByTestId("developer-ct-fieldset-row-kid_renamed")).toBeNull();
    });

    it("resets the selected field when deleting a set removes the selected member field", async () => {
      const withMemberField = {
        ...sampleDetail,
        childFieldSets: ["kid"],
        fieldSets: [
          {
            name: "kid",
            label: "Kids:",
            repeatability: "zeroOrMore",
            sequence: 0,
          },
        ],
        fields: [
          {
            name: "rx_kid_note",
            fieldType: "local",
            label: "Kid Note:",
            fieldSet: "kid",
            sequence: 0,
          },
        ],
      };
      getContentTypeDetail.mockResolvedValueOnce(withMemberField);
      await openChildSetsTab();
      await waitFor(() => {
        expect(getFieldControlProperties).toHaveBeenCalledWith("percPage", "rx_kid_note");
      });
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-delete-kid"));
      expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
        DEV_MSG.CT_FIELDSET_DELETE_CONFIRM,
      );
      getContentTypeDetail.mockResolvedValueOnce({
        ...sampleDetail,
        childFieldSets: [],
        fieldSets: [],
        fields: [{ name: "sys_title", fieldType: "system", label: "Title" }],
      });
      fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
      await waitFor(() => {
        expect(deleteContentTypeFieldSet).toHaveBeenCalledWith("percPage", "kid");
      });
      await waitFor(() => {
        expect(getFieldControlProperties).toHaveBeenLastCalledWith("percPage", "sys_title");
      });
      const fieldCalls = getFieldControlProperties.mock.calls.map((c) => c[1]);
      expect(fieldCalls[fieldCalls.length - 1]).toBe("sys_title");
    });

    it("keeps the lock when a child field-set mutation returns a duplicate-name 409", async () => {
      getContentTypeDetail.mockResolvedValue(detailWithFieldSets);
      createContentTypeFieldSet.mockRejectedValueOnce({
        status: 409,
        statusText: "Conflict",
        body: { message: "Child field set already exists: kid" },
      });
      await openChildSetsTab();
      fireEvent.change(screen.getByTestId("developer-ct-fieldset-add-name"), {
        target: { value: "kid" },
      });
      fireEvent.click(screen.getByTestId("developer-ct-fieldset-add"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ct-detail-error").textContent).toBeTruthy();
      });
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
        /Locked by /i,
      );
    });
  });
});

describe("ContentTypeDetailPanel Edit / Save / Cancel workflow (#8000)", () => {
  it("surfaces the lock holder, disables Edit, and retries after conflict", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    lockContentType.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Locked by editor2" },
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain("editor2");
    });
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByTestId("developer-ct-lock-retry")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ct-lock-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
        /Locked by Admin/i,
      );
    });
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.queryByTestId("developer-ct-lock-retry")).toBeNull();
  });

  it("shows lock user, lock time, and last save in the icon toast", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    lockContentType.mockResolvedValueOnce({
      locker: "Admin",
      remainingTime: 30,
      lockAcquiredTime: "2026-12-10T04:00:00Z",
    });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
        /Locked by Admin/i,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-icon"));
    expect(screen.getByTestId("developer-ct-lock-toast-user").textContent).toContain("Admin");
    expect(screen.getByTestId("developer-ct-lock-toast-at").textContent).toContain("2026");
    expect(screen.getByTestId("developer-ct-lock-toast-saved").textContent).toContain(
      "Not saved yet",
    );
  });

  it("releases the lock on Save and records the save in the toast", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Saved description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(
        /Saved\. Lock released/i,
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
        /Locked by Admin/i,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-icon"));
    expect(screen.getByTestId("developer-ct-lock-toast-saved").textContent).not.toContain(
      "Not saved yet",
    );
  });

  it("discards unsaved edits and releases the lock on Cancel", async () => {
    getContentTypeDetail.mockResolvedValue(sampleDetail);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Discarded description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-cancel"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/discarded/i);
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toBe("Not locked");
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).value).toBe(
      "Page type",
    );
  });
});

describe("ContentTypeDetailPanel Cancel/save-release follow-ups (#8000)", () => {
  const sampleWithField = {
    ...{
      name: "percPage",
      label: "Page",
      description: "Page type",
      enabled: true,
      hideFromMenu: false,
      appName: "rx_cm",
      guid: { stringValue: "0-2-301" },
      fields: [{ name: "sys_title", fieldType: "local", label: "Title", searchable: true }],
      allowedWorkflows: [],
      allowedTemplates: [],
      designGaps: [],
    },
  };

  it("discards field-rule drafts on Cancel via the section reset", async () => {
    getContentTypeDetail.mockResolvedValue(sampleWithField);
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: 'sys_title <> "#discarded"' },
    });
    expect(
      (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
    ).toBe('sys_title <> "#discarded"');
    fireEvent.click(screen.getByTestId("developer-ct-lock-cancel"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-notice").textContent).toMatch(/discarded/i);
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).disabled,
      ).toBe(false);
    });
    expect((screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value).toBe(
      "",
    );
  });

  it("stays in edit mode with a retry path when unlock fails after save", async () => {
    getContentTypeDetail.mockResolvedValue({
      name: "percPage",
      label: "Page",
      description: "Page type",
      enabled: true,
      hideFromMenu: false,
      appName: "rx_cm",
      guid: { stringValue: "0-2-301" },
      fields: [],
      allowedWorkflows: [],
      allowedTemplates: [],
      designGaps: [],
    });
    unlockContentType.mockRejectedValueOnce({ status: 500, body: null });
    render(<ContentTypeDetailPanel idOrName="percPage" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-edit"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
        false,
      );
    });
    fireEvent.change(screen.getByTestId("developer-ct-description"), {
      target: { value: "Kept description" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-save"));
    await waitFor(() => {
      expect(unlockContentType).toHaveBeenCalledWith("percPage");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-detail-error").textContent).toContain(
        "Could not unlock content type.",
      );
    });
    expect(screen.getByTestId("developer-ct-lock-icon").getAttribute("title")).toMatch(
      /Locked by Admin/i,
    );
    expect((screen.getByTestId("developer-ct-description") as HTMLInputElement).disabled).toBe(
      false,
    );
  });
});
