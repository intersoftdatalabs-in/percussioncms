/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteDef } from "../../../main/ts/api/developer/types";
import * as sitesApi from "../../../main/ts/api/developer/sitesApi";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { SiteDetailPanel } from "../../../main/ts/developer/SiteDetailPanel";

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

vi.mock("../../../main/ts/developer/VirtualSiteSourcePanel", () => ({
  VirtualSiteSourcePanel: (props: { siteName: string }) => (
    <div data-testid="developer-site-virtual-stub" data-site-name={props.siteName} />
  ),
}));

vi.mock("../../../main/ts/developer/SiteNavSections", () => ({
  SiteNavSections: () => <div data-testid="developer-site-nav-stub" />,
}));

vi.mock("../../../main/ts/api/developer/workflowsApi", () => ({
  listWorkflows: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/sitesApi", async () => {
  const actual = await vi.importActual<typeof sitesApi>(
    "../../../main/ts/api/developer/sitesApi",
  );
  return {
    ...actual,
    getSite: vi.fn(),
    updateSite: vi.fn(),
    deleteSite: vi.fn(),
    renameSite: vi.fn(),
  };
});

const getSite = sitesApi.getSite as ReturnType<typeof vi.fn>;

const updateSite = sitesApi.updateSite as ReturnType<typeof vi.fn>;
const deleteSite = sitesApi.deleteSite as ReturnType<typeof vi.fn>;
const renameSite = sitesApi.renameSite as ReturnType<typeof vi.fn>;
const listWorkflows = workflowsApi.listWorkflows as ReturnType<typeof vi.fn>;

const sampleSite: SiteDef = {
  name: "Corporate",
  description: "Main site",
  baseUrl: "https://example.com",
  siteProtocol: "https",
  defaultDocument: "index.html",
  defaultFileExtention: "html",
  pageBasedSite: true,
  guid: { stringValue: "0-10-1" },
  designGaps: [{ code: "SITE_CUSTOM_GAP", message: "gap-a" }],
};

describe("SiteDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getSite.mockReset();
    getSite.mockResolvedValue({ ...sampleSite, associatedTemplates: [] });
    updateSite.mockReset();
    deleteSite.mockReset();
    renameSite.mockReset();
    listWorkflows.mockReset();
    listWorkflows.mockResolvedValue([
      { workflowName: "Default Workflow" },
      { workflowName: "Simple Workflow" },
    ]);
  });

  it("renders site detail from list payload and supports back", () => {
    const onBack = vi.fn();
    render(<SiteDetailPanel site={sampleSite} onBack={onBack} />);
    expect(screen.getByTestId("developer-site-detail")).toBeTruthy();
    expect(screen.getByTestId("developer-site-detail-title").textContent).toContain("Corporate");
    const siteGaps = screen.getByTestId("developer-site-gaps");
    expect(siteGaps.textContent).toContain("gap-a");
    expect(siteGaps.querySelector('li[data-gap-code="SITE_CUSTOM_GAP"]')).toBeTruthy();
    expect(
      (screen.getByTestId("developer-site-base-url-input") as HTMLInputElement).value,
    ).toBe("https://example.com");
    const acl = screen.getByTestId("developer-site-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("site");
    expect(acl.getAttribute("data-object-guid")).toBe("0-10-1");
    expect(screen.getByTestId("developer-site-detail-guid").textContent).toBe("0-10-1");
    const virt = screen.getByTestId("developer-site-virtual-stub");
    expect(virt.getAttribute("data-site-name")).toBe("Corporate");
    const back = screen.getByTestId("developer-site-back");
    expect(back.getAttribute("aria-label")).toBe("Back to list");
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalled();
  });

  it("shows remaining design gaps when site has none", () => {
    const site: SiteDef = {
      name: "Bare",
      description: "",
      designGaps: [],
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    const gaps = screen.getByTestId("developer-site-gaps");
    expect(gaps.textContent).toContain(DEV_MSG.SITE_GAP_PUBLISH);
    expect(gaps.querySelector('li[data-gap-code="SITE_PUBLISH_OUTSIDE_CATALOG"]')).toBeTruthy();
    expect(gaps.textContent).not.toContain("Workflow association is browsed");
    expect(gaps.textContent).not.toContain("not supported from this Developer surface");
  });

  it("renders em-dash placeholders for missing optional fields", () => {
    const site: SiteDef = {
      name: "Minimal",
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-detail-title").textContent).toContain("Minimal");
    const detail = screen.getByTestId("developer-site-detail");
    expect(detail.textContent).toMatch(/—/);
  });

  it("synthesizes object guid from host/type/uuid parts for Object ACL (#3203)", () => {
    const site: SiteDef = {
      name: "PartsOnly",
      guid: { hostId: 0, type: 20, uuid: 99 },
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-detail-guid").textContent).toBe("0-20-99");
    expect(screen.getByTestId("developer-site-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-20-99",
    );
  });

  it("omits object guid when the list payload has none (#3203)", () => {
    const site: SiteDef = { name: "NoGuid" };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-detail-guid").textContent).toBe("—");
    expect(screen.getByTestId("developer-site-acl-stub").getAttribute("data-object-guid")).toBe(
      "",
    );
  });

  it("saves description and base URL", async () => {
    updateSite.mockResolvedValue({
      name: "Corporate",
      description: "New",
      baseUrl: "https://n.example",
    });
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "New" },
    });
    fireEvent.change(screen.getByTestId("developer-site-base-url-input"), {
      target: { value: "https://n.example" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith("Corporate", {
        name: "Corporate",
        description: "New",
        baseUrl: "https://n.example",
      });
    });
    expect(screen.getByTestId("developer-site-save-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_LOCAL,
    );
  });

  it("shows a loading state until workflow options resolve (#6574)", async () => {
    let resolveList!: (rows: { workflowName: string }[]) => void;
    listWorkflows.mockImplementationOnce(
      () =>
        new Promise<{ workflowName: string }[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    const select = screen.getByTestId("developer-site-workflow") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.getAttribute("aria-busy")).toBe("true");
    expect(select.getAttribute("aria-describedby")).toBe(
      "developer-site-workflow-loading",
    );
    const loading = screen.getByTestId("developer-site-workflow-loading");
    expect(loading.getAttribute("role")).toBe("status");
    expect(loading.textContent).toContain(DEV_MSG.SITE_WF_LOADING);
    resolveList([{ workflowName: "Default Workflow" }]);
    await screen.findByRole("option", { name: "Default Workflow" });
    expect(
      (screen.getByTestId("developer-site-workflow") as HTMLSelectElement).disabled,
    ).toBe(false);
    expect(screen.queryByTestId("developer-site-workflow-loading")).toBeNull();
  });

  it("clears the loading state and shows the error when workflows fail (#6574)", async () => {
    listWorkflows.mockRejectedValueOnce(new Error("boom"));
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(screen.getByTestId("developer-site-workflow-loading")).toBeTruthy();
    await screen.findByTestId("developer-site-workflow-error");
    expect(screen.queryByTestId("developer-site-workflow-loading")).toBeNull();
    expect(
      screen.getByTestId("developer-site-workflow-error").textContent,
    ).toContain(DEV_MSG.SITE_WF_LOAD_ERROR);
    expect(
      (screen.getByTestId("developer-site-workflow") as HTMLSelectElement).disabled,
    ).toBe(false);
  });

  it("saves a chosen workflow and shows it after reload payload", async () => {
    updateSite.mockResolvedValue({
      name: "Corporate",
      description: "Main site",
      baseUrl: "https://example.com",
      workflowName: "Simple Workflow",
    });
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    // Wait for the async workflow options to load before interacting: a
    // change event for a value with no matching <option> resolves to "" in
    // jsdom, which drops workflowName from the save payload (#6572 — flaked
    // under full-suite Maven CPU contention when the options lost the race).
    await screen.findByRole("option", { name: "Simple Workflow" });
    fireEvent.change(screen.getByTestId("developer-site-workflow"), {
      target: { value: "Simple Workflow" },
    });
    expect(
      (screen.getByTestId("developer-site-workflow") as HTMLSelectElement).value,
    ).toBe("Simple Workflow");
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ workflowName: "Simple Workflow" }),
      );
    });
    expect(
      (screen.getByTestId("developer-site-workflow") as HTMLSelectElement).value,
    ).toBe("Simple Workflow");
  });

  it("maps unknown workflow 400 without claiming a save", async () => {
    updateSite.mockRejectedValue({ status: 400, statusText: "Bad Request", body: "Unknown workflow: Nope" });
    const site = { ...sampleSite, workflowName: "Nope" };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "Changed" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-save-error").textContent).toContain(
        DEV_MSG.SITE_UNKNOWN_WORKFLOW,
      );
    });
  });

  it("confirms delete then calls API", async () => {
    deleteSite.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <SiteDetailPanel site={sampleSite} onBack={() => undefined} onDeleted={onDeleted} />,
    );
    fireEvent.click(screen.getByTestId("developer-site-delete"));
    expect(deleteSite).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deleteSite).toHaveBeenCalledWith("Corporate");
    });
    expect(onDeleted).toHaveBeenCalled();
  });

  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-description-input")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(screen.getByTestId("developer-site-description-input")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-site-lock-icon"));
    expect(screen.getByTestId("developer-site-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "Temporary Desc" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-cancel"));
    expect(screen.getByTestId("developer-site-description-input")).toHaveValue("Main site");
    expect(screen.getByTestId("developer-site-description-input")).toBeDisabled();
  });

  it("handles 409 lock conflict on Save and allows Retry (#8045)", async () => {
    updateSite
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ ...sampleSite, description: "After Retry" });

    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "After Retry" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-site-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-site-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-site-lock-retry"));
    expect(screen.getByTestId("developer-site-description-input")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-site-description-input")).toBeDisabled();
  });

  it("preserves unsaved edits across parent prop refresh while locked and resets on siteKey change", () => {
    const { rerender } = render(
      <SiteDetailPanel site={sampleSite} onBack={() => undefined} />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "Unsaved local edit" },
    });

    rerender(
      <SiteDetailPanel
        site={{ ...sampleSite, description: "Parent refreshed desc" }}
        onBack={() => undefined}
      />,
    );
    expect(screen.getByTestId("developer-site-description-input")).toHaveValue(
      "Unsaved local edit",
    );

    rerender(
      <SiteDetailPanel
        site={{ ...sampleSite, siteId: 99, name: "OtherSite", description: "Other desc" }}
        onBack={() => undefined}
      />,
    );
    expect(screen.getByTestId("developer-site-description-input")).toHaveValue("Other desc");
    expect(screen.getByTestId("developer-site-description-input")).toBeDisabled();
  });

  it("renames the site and reports the renamed site (#8125)", async () => {
    renameSite.mockResolvedValue({ ...sampleSite, name: "RenamedSite" });
    const onUpdated = vi.fn();
    render(
      <SiteDetailPanel site={sampleSite} onBack={() => undefined} onUpdated={onUpdated} />,
    );
    const input = screen.getByTestId("developer-site-rename-name") as HTMLInputElement;
    expect(input.value).toBe("Corporate");
    expect(screen.getByTestId("developer-site-rename-save")).toBeDisabled();
    fireEvent.change(input, { target: { value: "RenamedSite" } });
    fireEvent.click(screen.getByTestId("developer-site-rename-save"));
    await waitFor(() => {
      expect(renameSite).toHaveBeenCalledWith("Corporate", "RenamedSite");
    });
    await waitFor(() => {
      expect(onUpdated).toHaveBeenCalledWith(
        expect.objectContaining({ name: "RenamedSite" }),
      );
    });
    expect(screen.getByTestId("developer-site-rename-notice").textContent).toContain(
      DEV_MSG.SITE_RENAMED,
    );
  });

  it("cancels site rename without a network call (#8125)", () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    const input = screen.getByTestId("developer-site-rename-name") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "DraftSite" } });
    expect(screen.getByTestId("developer-site-detail-title").textContent).toContain(
      "Corporate",
    );
    fireEvent.click(screen.getByTestId("developer-site-rename-cancel"));
    expect(
      (screen.getByTestId("developer-site-rename-name") as HTMLInputElement).value,
    ).toBe("Corporate");
    expect(renameSite).not.toHaveBeenCalled();
  });

  it("lists associated templates and shows empty state (#8177)", () => {
    const site = {
      ...sampleSite,
      associatedTemplates: [
        { name: "site.base", guid: { stringValue: "0-10-42", uuid: 42 } },
      ],
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-templates")).toBeTruthy();
    expect(screen.getByTestId("developer-site-templates-table")).toBeTruthy();
    expect(screen.getByTestId("developer-site-templates-name-0").textContent).toContain(
      "site.base",
    );
    expect(screen.getByTestId("developer-site-templates-guid-0").textContent).toContain(
      "0-10-42",
    );
  });

  it("shows templates empty state when none associated (#8177)", () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-templates-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-site-templates-table")).toBeNull();
  });

  it("adds a template and sends associatedTemplates on save (#8177)", async () => {
    const siteWithoutTemplates = { ...sampleSite, associatedTemplates: [] };
    updateSite.mockResolvedValue({
      ...sampleSite,
      associatedTemplates: [{ name: "site.base" }],
    });
    render(<SiteDetailPanel site={siteWithoutTemplates} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-templates-input"), {
      target: { value: "site.base" },
    });
    fireEvent.click(screen.getByTestId("developer-site-templates-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-templates-name-0").textContent).toContain(
        "site.base",
      );
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({
          associatedTemplates: [{ name: "site.base" }],
        }),
      );
    });
  });

  it("removes a template and clears with an empty list on save (#8177)", async () => {
    const site = {
      ...sampleSite,
      associatedTemplates: [
        { name: "site.base", guid: { stringValue: "0-10-42", uuid: 42 } },
        { name: "other.base", guid: { stringValue: "0-10-43", uuid: 43 } },
      ],
    };
    updateSite.mockResolvedValue({ ...sampleSite, associatedTemplates: [] });
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-site-templates-remove-0"));
    fireEvent.click(screen.getByTestId("developer-site-templates-remove-0"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-templates-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ associatedTemplates: [] }),
      );
    });
  });

  it("rejects duplicate template names in the add box (#8177)", () => {
    const site = {
      ...sampleSite,
      associatedTemplates: [{ name: "site.base" }],
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-templates-input"), {
      target: { value: "SITE.BASE" },
    });
    fireEvent.click(screen.getByTestId("developer-site-templates-add"));
    expect(screen.getByTestId("developer-site-templates-error")).toBeTruthy();
    expect(screen.queryByTestId("developer-site-templates-row-1")).toBeNull();
  });

  it("treats digit-hyphen template names as names, not GUIDs (#8177)", async () => {
    const siteWithoutTemplates = { ...sampleSite, associatedTemplates: [] };
    updateSite.mockResolvedValue({
      ...sampleSite,
      associatedTemplates: [{ name: "2026-01-hero" }],
    });
    render(<SiteDetailPanel site={siteWithoutTemplates} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-templates-input"), {
      target: { value: "2026-01-hero" },
    });
    fireEvent.click(screen.getByTestId("developer-site-templates-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-templates-name-0").textContent).toContain(
        "2026-01-hero",
      );
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({
          associatedTemplates: [{ name: "2026-01-hero" }],
        }),
      );
    });
  });

  it("disables template editing when associations failed to load (#8177)", () => {
    const site = {
      ...sampleSite,
      associatedTemplates: [],
      associatedTemplatesGap: "Could not load template associations",
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-templates-gap")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(
      (screen.getByTestId("developer-site-templates-input") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-site-templates-add") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(updateSite).not.toHaveBeenCalled();
  });

  it("loads associated templates from site detail when the catalog row omits them (#8177)", async () => {
    const { associatedTemplates: _omitted, ...catalogRow } = sampleSite;
    getSite.mockResolvedValue({
      ...sampleSite,
      associatedTemplates: [{ name: "site.base", guid: { stringValue: "0-10-42", uuid: 42 } }],
    });
    render(<SiteDetailPanel site={catalogRow} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-templates-loading")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-templates-name-0").textContent).toContain(
        "site.base",
      );
    });
    expect(getSite).toHaveBeenCalledWith("Corporate");
    expect(screen.queryByTestId("developer-site-templates-loading")).toBeNull();
  });

  it("disables template editing when the detail load fails (#8177)", async () => {
    const { associatedTemplates: _omitted, ...catalogRow } = sampleSite;
    getSite.mockRejectedValueOnce(new Error("db down"));
    render(<SiteDetailPanel site={catalogRow} onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-templates-gap")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(
      (screen.getByTestId("developer-site-templates-input") as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it("renders injection/protocol controls gated behind Edit (#9407)", () => {
    const site: SiteDef = {
      ...sampleSite,
      siteAdditionalHeadContent: "<meta name=\"head\">",
      siteAfterBodyOpenContent: "<div id=\"open\">",
      siteBeforeBodyCloseContent: "<div id=\"close\">",
      overrideSystemJQuery: true,
      overrideSystemJQueryUI: false,
    };
    render(<SiteDetailPanel site={site} onBack={() => undefined} />);
    expect(
      (screen.getByTestId("developer-site-protocol-input") as HTMLInputElement).value,
    ).toBe("https");
    expect(
      (screen.getByTestId("developer-site-default-document-input") as HTMLInputElement).value,
    ).toBe("index.html");
    expect(
      (screen.getByTestId("developer-site-default-file-extension-input") as HTMLInputElement)
        .value,
    ).toBe("html");
    expect(
      (screen.getByTestId("developer-site-override-jquery") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-site-override-jquery-ui") as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (screen.getByTestId("developer-site-additional-head-input") as HTMLTextAreaElement).value,
    ).toBe("<meta name=\"head\">");
    expect(screen.getByTestId("developer-site-protocol-input")).toBeDisabled();
    expect(screen.getByTestId("developer-site-protocol-input").getAttribute("aria-label")).toBe(
      DEV_MSG.SITE_COL_PROTOCOL,
    );
    expect(
      screen
        .getByTestId("developer-site-default-document-input")
        .getAttribute("aria-label"),
    ).toBe(DEV_MSG.SITE_COL_DEFAULT_DOC);
    expect(
      screen
        .getByTestId("developer-site-default-file-extension-input")
        .getAttribute("aria-label"),
    ).toBe(DEV_MSG.SITE_COL_EXT);
    expect(screen.getByTestId("developer-site-override-jquery")).toBeDisabled();
    expect(screen.getByTestId("developer-site-after-body-open-input")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(screen.getByTestId("developer-site-protocol-input")).not.toBeDisabled();
    expect(screen.getByTestId("developer-site-before-body-close-input")).not.toBeDisabled();
  });

  it("saves changed injection/protocol fields and omits untouched ones (#9407)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      siteProtocol: "http",
      defaultDocument: "home.html",
      overrideSystemJQueryUI: true,
      siteAfterBodyOpenContent: "<div>banner</div>",
    });
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-protocol-input"), {
      target: { value: "http" },
    });
    fireEvent.change(screen.getByTestId("developer-site-default-document-input"), {
      target: { value: "home.html" },
    });
    fireEvent.click(screen.getByTestId("developer-site-override-jquery-ui"));
    fireEvent.change(screen.getByTestId("developer-site-after-body-open-input"), {
      target: { value: "<div>banner</div>" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({
          siteProtocol: "http",
          defaultDocument: "home.html",
          overrideSystemJQueryUI: true,
          siteAfterBodyOpenContent: "<div>banner</div>",
        }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("defaultFileExtention");
    expect(payload).not.toHaveProperty("overrideSystemJQuery");
    expect(payload).not.toHaveProperty("siteAdditionalHeadContent");
    expect(payload).not.toHaveProperty("siteBeforeBodyCloseContent");
    expect(screen.getByTestId("developer-site-save-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_LOCAL,
    );
    expect(
      (screen.getByTestId("developer-site-protocol-input") as HTMLInputElement).value,
    ).toBe("http");
  });

  it("blocks saving an invalid protocol and shows the error (#9407)", async () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-protocol-input"), {
      target: { value: "ftp" },
    });
    expect(screen.getByTestId("developer-site-protocol-error").textContent).toContain(
      DEV_MSG.SITE_PROTOCOL_INVALID,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    expect(screen.getByTestId("developer-site-save-error").textContent).toContain(
      DEV_MSG.SITE_PROTOCOL_INVALID,
    );
    expect(updateSite).not.toHaveBeenCalled();
  });

  it("blocks saving a default document with a path separator (#9407)", async () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-default-document-input"), {
      target: { value: "pages/index.html" },
    });
    expect(
      screen.getByTestId("developer-site-default-document-error").textContent,
    ).toContain(DEV_MSG.SITE_DEFAULT_DOC_INVALID);
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    expect(updateSite).not.toHaveBeenCalled();
  });

  it("restores injection fields on Cancel (#9407)", () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-site-override-jquery"));
    fireEvent.change(screen.getByTestId("developer-site-before-body-close-input"), {
      target: { value: "<script>late</script>" },
    });
    fireEvent.change(screen.getByTestId("developer-site-protocol-input"), {
      target: { value: "http" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-cancel"));
    expect(
      (screen.getByTestId("developer-site-override-jquery") as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (screen.getByTestId("developer-site-before-body-close-input") as HTMLTextAreaElement)
        .value,
    ).toBe("");
    expect(
      (screen.getByTestId("developer-site-protocol-input") as HTMLInputElement).value,
    ).toBe("https");
  });

  it("maps a backend protocol 400 to the protocol message (#9407)", async () => {
    updateSite.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "siteProtocol must be http or https",
    });
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-protocol-input"), {
      target: { value: "http" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-save-error").textContent).toContain(
        DEV_MSG.SITE_PROTOCOL_INVALID,
      );
    });
    expect(screen.getByTestId("developer-site-save-error").textContent).not.toContain(
      DEV_MSG.SITE_UNKNOWN_WORKFLOW,
    );
  });

  it("renders canonical checkbox from wire flag and gates it behind Edit (#9851)", () => {
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonical: false }}
        onBack={() => undefined}
      />,
    );
    const box = screen.getByTestId("developer-site-canonical") as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box).toBeDisabled();
    expect(box.getAttribute("aria-label")).toBe(DEV_MSG.SITE_FLAG_CANONICAL);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(box).not.toBeDisabled();
  });

  it("prefers isCanonical over canonical fallback for the checkbox (#9851)", () => {
    const { unmount } = render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonical: false, isCanonical: true }}
        onBack={() => undefined}
      />,
    );
    expect(
      (screen.getByTestId("developer-site-canonical") as HTMLInputElement).checked,
    ).toBe(true);
    unmount();
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, isCanonical: false }}
        onBack={() => undefined}
      />,
    );
    expect(
      (screen.getByTestId("developer-site-canonical") as HTMLInputElement).checked,
    ).toBe(false);
  });

  it("saves toggled canonical flag and omits untouched fields (#9851)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      canonical: false,
      associatedTemplates: [],
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonical: true }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-site-canonical"));
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ canonical: false }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("siteProtocol");
    expect(payload).not.toHaveProperty("overrideSystemJQuery");
    expect(payload).not.toHaveProperty("canonicalReplace");
    expect(
      (screen.getByTestId("developer-site-canonical") as HTMLInputElement).checked,
    ).toBe(false);
  });

  it("omits untouched canonical flag when saving other fields (#9851)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      description: "changed",
      canonical: true,
      associatedTemplates: [],
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonical: true }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "changed" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ description: "changed" }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("canonical");
    expect(
      (screen.getByTestId("developer-site-canonical") as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("restores canonical checkbox on Cancel (#9851)", () => {
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonical: true }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-site-canonical"));
    expect(
      (screen.getByTestId("developer-site-canonical") as HTMLInputElement).checked,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("developer-site-lock-cancel"));
    expect(
      (screen.getByTestId("developer-site-canonical") as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("renders canonical distribution and replace gated behind Edit (#9921)", () => {
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: "sections", canonicalReplace: true }}
        onBack={() => undefined}
      />,
    );
    const dist = screen.getByTestId("developer-site-canonical-dist") as HTMLSelectElement;
    const replace = screen.getByTestId(
      "developer-site-canonical-replace",
    ) as HTMLInputElement;
    expect(dist.value).toBe("sections");
    expect(dist).toBeDisabled();
    expect(dist.getAttribute("aria-label")).toBe(DEV_MSG.SITE_COL_CANONICAL_DIST);
    expect(replace.checked).toBe(true);
    expect(replace).toBeDisabled();
    expect(replace.getAttribute("aria-label")).toBe(DEV_MSG.SITE_FLAG_CANONICAL_REPLACE);
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(dist).not.toBeDisabled();
    expect(replace).not.toBeDisabled();
  });

  it("normalizes a stored canonical distribution case/space-insensitively (#9921)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      description: "changed",
      canonicalDist: "sections",
      associatedTemplates: [],
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: " Sections " }}
        onBack={() => undefined}
      />,
    );
    expect(
      (screen.getByTestId("developer-site-canonical-dist") as HTMLSelectElement).value,
    ).toBe("sections");
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "changed" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ description: "changed" }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("canonicalDist");
    expect(payload).not.toHaveProperty("canonicalReplace");
  });

  it("saves changed canonicalDist and canonicalReplace and adopts the readback (#9921)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      canonicalDist: "sections",
      canonicalReplace: false,
      associatedTemplates: [],
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: "pages", canonicalReplace: true }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-canonical-dist"), {
      target: { value: "sections" },
    });
    fireEvent.click(screen.getByTestId("developer-site-canonical-replace"));
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ canonicalDist: "sections", canonicalReplace: false }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("canonical");
    expect(payload).not.toHaveProperty("siteProtocol");
    expect(
      (screen.getByTestId("developer-site-canonical-dist") as HTMLSelectElement).value,
    ).toBe("sections");
    expect(
      (screen.getByTestId("developer-site-canonical-replace") as HTMLInputElement).checked,
    ).toBe(false);
    // Readback became the baseline: re-entering Edit starts clean (Save disabled).
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(screen.getByTestId("developer-site-lock-save")).toBeDisabled();
  });

  it("omits untouched canonicalDist and canonicalReplace when saving other fields (#9921)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      description: "changed",
      canonicalDist: "sections",
      canonicalReplace: false,
      associatedTemplates: [],
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: "sections", canonicalReplace: false }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "changed" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ description: "changed" }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("canonicalDist");
    expect(payload).not.toHaveProperty("canonicalReplace");
  });

  it("shows an unknown stored canonicalDist and preserves it on an unrelated save (#9921)", async () => {
    updateSite.mockResolvedValue({
      ...sampleSite,
      description: "changed",
      canonicalDist: "files",
      associatedTemplates: [],
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: "files" }}
        onBack={() => undefined}
      />,
    );
    expect(
      (screen.getByTestId("developer-site-canonical-dist") as HTMLSelectElement).value,
    ).toBe("files");
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-description-input"), {
      target: { value: "changed" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(updateSite).toHaveBeenCalledWith(
        "Corporate",
        expect.objectContaining({ description: "changed" }),
      );
    });
    const payload = updateSite.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("canonicalDist");
  });

  it("restores canonicalDist and canonicalReplace on Cancel (#9921)", () => {
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: "pages", canonicalReplace: true }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-canonical-dist"), {
      target: { value: "sections" },
    });
    fireEvent.click(screen.getByTestId("developer-site-canonical-replace"));
    fireEvent.click(screen.getByTestId("developer-site-lock-cancel"));
    expect(
      (screen.getByTestId("developer-site-canonical-dist") as HTMLSelectElement).value,
    ).toBe("pages");
    expect(
      (screen.getByTestId("developer-site-canonical-replace") as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByTestId("developer-site-canonical-dist")).toBeDisabled();
  });

  it("maps a backend canonicalDist 400 to the canonical distribution message (#9921)", async () => {
    updateSite.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "canonicalDist must be pages or sections",
    });
    render(
      <SiteDetailPanel
        site={{ ...sampleSite, canonicalDist: "pages" }}
        onBack={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-site-canonical-dist"), {
      target: { value: "sections" },
    });
    fireEvent.click(screen.getByTestId("developer-site-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-site-save-error").textContent).toContain(
        DEV_MSG.SITE_CANONICAL_DIST_INVALID,
      );
    });
    expect(screen.getByTestId("developer-site-save-error").textContent).not.toContain(
      DEV_MSG.SITE_UNKNOWN_WORKFLOW,
    );
  });

  it("pins client-only localEditMode: /services/sites has no lock endpoint (#9072)", () => {
    render(<SiteDetailPanel site={sampleSite} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-site-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-edit"));
    expect(screen.getByTestId("developer-site-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-site-lock-icon"));
    expect(screen.getByTestId("developer-site-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
