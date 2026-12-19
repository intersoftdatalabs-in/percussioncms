/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeveloperShellProvider } from "../../../main/ts/developer/DeveloperShellContext";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import { TemplatesPanel } from "../../../main/ts/developer/TemplatesPanel";
import { TemplateCreatePanel } from "../../../main/ts/developer/TemplateCreatePanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { TemplateDetailPanel } from "../../../main/ts/developer/TemplateDetailPanel";

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  copyTemplate: vi.fn(),
  listTemplates: vi.fn(),
  listVariantTemplates: vi.fn(),
}));

vi.mock("../../../main/ts/developer/TemplateDetailPanel", () => ({
  TemplateDetailPanel: vi.fn(),
}));

vi.mock("../../../main/ts/developer/TemplateCreatePanel", () => ({
  TemplateCreatePanel: vi.fn(),
}));

const TemplateDetailPanelMock = TemplateDetailPanel as unknown as ReturnType<
  typeof vi.fn
>;
const TemplateCreatePanelMock = TemplateCreatePanel as unknown as ReturnType<
  typeof vi.fn
>;

const copyTemplate = assemblyApi.copyTemplate as ReturnType<typeof vi.fn>;
const listTemplates = assemblyApi.listTemplates as ReturnType<typeof vi.fn>;
const listVariantTemplates = assemblyApi.listVariantTemplates as ReturnType<
  typeof vi.fn
>;

describe("TemplatesPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    copyTemplate.mockReset();
    listTemplates.mockReset();
    listVariantTemplates.mockReset();
    listVariantTemplates.mockResolvedValue([]);
    TemplateDetailPanelMock.mockReset();
    TemplateDetailPanelMock.mockImplementation(
      (props: { idOrName: string; onBack: () => void }) => (
        <div data-testid="developer-tpl-detail">
          <button type="button" data-testid="developer-tpl-back" onClick={props.onBack}>
            back
          </button>
          {props.idOrName}
        </div>
      ),
    );
    TemplateCreatePanelMock.mockReset();
    TemplateCreatePanelMock.mockImplementation(
      (props: {
        onBack: () => void;
        onCreated?: (detail: { name?: string }) => void;
      }) => (
        <div data-testid="developer-tpl-create">
          <button
            type="button"
            data-testid="developer-tpl-create-back"
            onClick={props.onBack}
          >
            back
          </button>
          <button
            type="button"
            data-testid="developer-tpl-create-done"
            onClick={() => props.onCreated?.({ name: "new.tpl" })}
          >
            done
          </button>
        </div>
      ),
    );
  });

  it("lists templates on success", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Page template",
      },
    ]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-table").textContent).toContain("Page");
    expect(screen.getByTestId("developer-tpl-table").textContent).toContain("perc.page");
    expect(screen.getByTestId("developer-tpl-row-0").getAttribute("data-tpl-name")).toBe(
      "perc.page",
    );
    expect(
      screen.getByTestId("developer-tpl-catalog-description").getAttribute("data-tpl-description"),
    ).toBe("Page template");
    expect(screen.getByTestId("developer-tpl-catalog-label").getAttribute("data-tpl-label")).toBe(
      "Page",
    );
    expect(screen.getByTestId("developer-tpl-import")).toBeTruthy();
  });

  it("shows empty state when API returns no templates", async () => {
    listTemplates.mockResolvedValue([]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-import")).toBeTruthy();
    // #8345: the catalog now exposes New template, which opens the create wizard.
    expect(screen.getByTestId("developer-tpl-empty").textContent).toBe(DEV_MSG.TPL_EMPTY);
    expect(screen.queryByTestId("developer-tpl-empty-hint")).toBeNull();
    expect(screen.queryByTestId("developer-tpl-empty-new")).toBeNull();
    expect(screen.getByTestId("developer-tpl-new")).toBeTruthy();
  });

  it("opens the create wizard from New template and the created detail on finish", async () => {
    listTemplates.mockResolvedValue([]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-new"));
    expect(screen.getByTestId("developer-tpl-create")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-tpl-create-done"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail").textContent).toContain("new.tpl");
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listTemplates.mockRejectedValue(new SessionRedirectError());
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-tpl-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listTemplates.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-error").textContent).toBe(
      `${DEV_MSG.TPL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    listTemplates.mockRejectedValue(new Error("network down"));
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-error").textContent).toBe(
      `${DEV_MSG.TPL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-tpl-table")).toBeNull();
  });

  it("names the load failure and offers Retry instead of an empty catalog (#5994)", async () => {
    listTemplates.mockRejectedValue(new Error("network down"));
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-error").textContent).toBe(
      `${DEV_MSG.TPL_ERROR} network down`,
    );
    expect(screen.getByTestId("developer-tpl-retry")).toBeTruthy();
    expect(screen.getByTestId("developer-tpl-retry").textContent).toBe(DEV_MSG.TPL_RETRY);
    expect(screen.queryByTestId("developer-tpl-empty")).toBeNull();
    expect(screen.queryByTestId("developer-tpl-table")).toBeNull();
  });

  it("Retry reloads the catalog after a load failure (#5994)", async () => {
    listTemplates
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce([
        {
          templateId: 42,
          templateName: "perc.page",
          templateLabel: "Page",
          templateDescription: "Page template",
        },
      ]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-retry")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(listTemplates).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("developer-tpl-error")).toBeNull();
    expect(screen.queryByTestId("developer-tpl-empty")).toBeNull();
    expect(screen.getByTestId("developer-tpl-table").textContent).toContain("perc.page");
  });

  it("shows fallback when rejection has no message", async () => {
    listTemplates.mockRejectedValue("boom");
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-error").textContent).toBe(DEV_MSG.TPL_ERROR);
  });

  it("keeps a TemplateDetailPanel render throw inside the panel (#3377)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
      },
    ]);
    TemplateDetailPanelMock.mockImplementation(() => {
      throw new Error("Cannot read properties of undefined (reading 'workflowName')");
    });
    render(
      <div>
        <div data-testid="developer-chrome">Developer chrome</div>
        <TemplatesPanel />
      </div>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    const openBtn = screen.getByRole("button", { name: /Open Page/i });
    openBtn.click();
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-panel-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-chrome")).toBeTruthy();
    expect(screen.queryByTestId("route-error")).toBeNull();
    expect(screen.queryByText(/Unable to load Developer/i)).toBeNull();
    spy.mockRestore();
  });

  it("toggles to the legacy-variant list with badges (#7494)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Page template",
        variant: false,
      },
    ]);
    listVariantTemplates.mockResolvedValue([
      {
        templateId: 43,
        templateName: "perc.variant.page",
        templateLabel: "Variant Page",
        templateDescription: "Legacy variant",
        variant: true,
      },
    ]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    // Full catalog: no variant badge on the non-variant row.
    expect(screen.queryByTestId("developer-tpl-variant-badge")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-tpl-variants-only"));
    await waitFor(() => {
      expect(listVariantTemplates).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-table").textContent).toContain(
      "perc.variant.page",
    );
    expect(screen.getByTestId("developer-tpl-variant-badge").textContent).toBe(
      DEV_MSG.TPL_VARIANT_BADGE,
    );

    // Unchecking returns to the full catalog.
    fireEvent.click(screen.getByTestId("developer-tpl-variants-only"));
    await waitFor(() => {
      expect(listTemplates).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-table").textContent).toContain("perc.page");
  });

  it("shows the named variants empty state when no legacy variants exist (#7494)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
      },
    ]);
    listVariantTemplates.mockResolvedValue([]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-variants-only"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-variants-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-variants-empty").textContent).toBe(
      DEV_MSG.TPL_VARIANTS_EMPTY,
    );
    expect(screen.queryByTestId("developer-tpl-empty")).toBeNull();
  });

  it("shows the variants load error with Retry (#7494)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
      },
    ]);
    listVariantTemplates.mockRejectedValueOnce(new Error("network down"));
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-variants-only"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-error").textContent).toBe(
      `${DEV_MSG.TPL_ERROR} network down`,
    );
  });

  it("filters templates client-side via developer-tpl-search without refetching", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 1,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Standard page",
      },
      {
        templateId: 2,
        templateName: "perc.banner",
        templateLabel: "Banner",
        templateDescription: "Hero banner",
      },
    ]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(listTemplates).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByTestId("developer-tpl-search"), {
      target: { value: "banner" },
    });
    expect(screen.getByTestId("developer-tpl-table").textContent).toContain("Banner");
    expect(screen.getByTestId("developer-tpl-table").textContent).not.toContain("Standard page");
    expect(listTemplates).toHaveBeenCalledTimes(1);
  });

  it("auto-opens the deep-link target object (#8179)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 1,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Standard page",
      },
    ]);
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "templates", objectId: "perc.page" }}
      >
        <TemplatesPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-detail").textContent).toContain(
      "perc.page",
    );
  });

  it("surfaces a missing-object notice when the target is gone (#8179)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 1,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Standard page",
      },
    ]);
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "templates", objectId: "perc.gone" }}
      >
        <TemplatesPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-object-target-notice")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-object-target-notice").textContent,
    ).toContain("perc.gone");
    expect(screen.queryByTestId("developer-tpl-detail")).toBeNull();
  });

  it("ignores a hand-off targeting another section (#8179)", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 1,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Standard page",
      },
    ]);
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "slots", objectId: "perc.page" }}
      >
        <TemplatesPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-tpl-detail")).toBeNull();
    expect(screen.queryByTestId("developer-object-target-notice")).toBeNull();
  });

  it("copies a template from a catalog row and opens the copy", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
        templateDescription: "Page template",
      },
    ]);
    copyTemplate.mockResolvedValue({
      templateId: 43,
      name: "perc.page.copy",
      label: "Page copy",
    });
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-copy"));
    expect(screen.getByTestId("developer-tpl-copy-dialog")).toBeTruthy();
    const confirm = screen.getByTestId(
      "developer-tpl-copy-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-tpl-copy-name"), {
      target: { value: "perc.page.copy" },
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(copyTemplate).toHaveBeenCalledWith("perc.page", "perc.page.copy");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-detail").textContent).toContain(
        "perc.page.copy",
      );
    });
    expect(screen.queryByTestId("developer-tpl-copy-dialog")).toBeNull();
  });

  it("rejects invalid copy names and cancels without posting", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
      },
    ]);
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-copy"));
    const nameInput = screen.getByTestId("developer-tpl-copy-name");
    const confirm = screen.getByTestId(
      "developer-tpl-copy-confirm",
    ) as HTMLButtonElement;
    for (const bad of ["", "has space", "1bad", "perc.page"]) {
      fireEvent.change(nameInput, { target: { value: bad } });
      expect(confirm.disabled).toBe(true);
    }
    fireEvent.click(screen.getByTestId("developer-tpl-copy-cancel"));
    expect(screen.queryByTestId("developer-tpl-copy-dialog")).toBeNull();
    expect(copyTemplate).not.toHaveBeenCalled();
  });

  it("keeps catalog copy errors inside the dialog", async () => {
    listTemplates.mockResolvedValue([
      {
        templateId: 42,
        templateName: "perc.page",
        templateLabel: "Page",
      },
    ]);
    copyTemplate.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Template already exists: perc.page.copy" },
    });
    render(<TemplatesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-copy"));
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
    expect(screen.getByTestId("developer-tpl-table")).toBeTruthy();
  });
});
