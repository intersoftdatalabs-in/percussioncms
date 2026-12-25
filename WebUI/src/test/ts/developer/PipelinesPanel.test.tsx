/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  getApplicationDetail,
  getPipelineIr,
  importPipelineNativeIr,
  listApplications,
} from "../../../main/ts/api/developer/pipelinesApi";
import * as pipeImportExport from "../../../main/ts/api/developer/pipelineImportExport";
import type { ApplicationDetail } from "../../../main/ts/api/developer/types";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  PipelinesPanel,
  retainCatalogOnListError,
} from "../../../main/ts/developer/PipelinesPanel";

vi.mock("../../../main/ts/api/developer/pipelinesApi", () => ({
  createPipelineApplication: vi.fn(),
  importPipelineNativeIr: vi.fn(),
  updatePipelineApplicationMetadata: vi.fn(),
  promotePipelineToNativeIr: vi.fn(),
  listApplications: vi.fn(),
  getApplicationDetail: vi.fn(),
  startApplication: vi.fn(),
  stopApplication: vi.fn(),
  getPipelineIr: vi.fn(),
  getPipelineOpenApi: vi.fn().mockResolvedValue('openapi: "3.0.3"\npaths: {}\n'),
  openApiDownloadFilename: (app: string) => `${app}.openapi.yaml`,
  executeResource: vi.fn(),
  putHttpBackendTank: vi.fn(),
  putWebhookHooks: vi.fn(),
  putFilterGroup: vi.fn(),
  putBinaryResource: vi.fn(),
  retrieveBinaryResource: vi.fn(),
  putResultPage: vi.fn(),
  putTracing: vi.fn(),
  getTracing: vi.fn(),
  getLastTrace: vi.fn(),
  getApplicationValidation: vi.fn().mockRejectedValue({
    status: 404,
    statusText: "Not Found",
    body: null,
  }),
}));

const listApplicationsMock = vi.mocked(listApplications);
const importPipelineNativeIrMock = vi.mocked(importPipelineNativeIr);
const getApplicationDetailMock = vi.mocked(getApplicationDetail);
const getPipelineIrMock = vi.mocked(getPipelineIr);

describe("PipelinesPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listApplicationsMock.mockReset();
    importPipelineNativeIrMock.mockReset();
    getApplicationDetailMock.mockReset();
    getPipelineIrMock.mockReset();
    getPipelineIrMock.mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders catalog rows when applications load", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    });
    expect(screen.getAllByText("sys_cmpDocuments").length).toBeGreaterThan(0);
    expect(screen.getByText("CONTENT_EDITOR")).toBeTruthy();
    expect(screen.getByTestId("developer-pipe-open").getAttribute("data-pipe-name")).toBe(
      "sys_cmpDocuments",
    );
  });

  it("imports Native IR JSON from the catalog (#8406)", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    importPipelineNativeIrMock.mockResolvedValue({
      id: 2,
      name: "native_app",
      description: "Native desc",
      enabled: true,
      hidden: false,
    } as ApplicationDetail);
    renderAsAdmin();
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir-import-json")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-pipe-ir-import-json"), {
      target: { value: '{"irVersion":"1.0","app":{"name":"native_app"}}' },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-ir-import-submit"));
    await waitFor(() => {
      expect(importPipelineNativeIrMock).toHaveBeenCalledWith(
        '{"irVersion":"1.0","app":{"name":"native_app"}}',
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir-import-notice").textContent).toMatch(
        /native_app/,
      );
    });
  });

  it("opens read-only application detail from catalog row", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    getApplicationDetailMock.mockResolvedValue({
      id: 1,
      name: "sys_cmpDocuments",
      description: "System content editor app",
      enabled: true,
      hidden: false,
      appType: "CONTENT_EDITOR",
      appRoot: "sys_cmpDocuments",
      version: "8.2",
      dataSets: [
        {
          name: "contenteditor",
          kind: "DATASET",
          requestPage: "contenteditor.html",
          description: "CE",
        },
      ],
      designGaps: [{ message: "IR write / graph editor not exposed" }],
    });

    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    });

    const openBtn = screen.getByTestId("developer-pipe-open");
    expect(openBtn.getAttribute("data-pipe-name")).toBe("sys_cmpDocuments");
    fireEvent.click(openBtn);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-detail")).toBeTruthy();
    });
    expect(getApplicationDetailMock).toHaveBeenCalledWith("sys_cmpDocuments");
    expect(getPipelineIrMock).toHaveBeenCalledWith("sys_cmpDocuments");
    expect(screen.getByTestId("developer-pipe-detail-title").textContent).toBe(
      "sys_cmpDocuments",
    );
    expect(screen.getByTestId("developer-pipe-datasets-table")).toBeTruthy();
    expect(screen.getByText("contenteditor.html")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-ir")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-gaps")).toBeTruthy();

    fireEvent.click(screen.getByTestId("developer-pipe-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    });
  });

  it("shows empty state when API returns no applications", async () => {
    listApplicationsMock.mockResolvedValue([]);
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-empty")).toBeTruthy();
    });
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listApplicationsMock.mockRejectedValue(new SessionRedirectError());
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
    expect(screen.queryByTestId("developer-pipe-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listApplicationsMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-error").textContent).toBe(
      `${DEV_MSG.PIPE_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    listApplicationsMock.mockRejectedValue(new Error("network down"));
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-error").textContent).toBe(
      `${DEV_MSG.PIPE_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-pipe-table")).toBeNull();
  });

  it("retainCatalogOnListError keeps rows instead of wiping to empty (#4384)", () => {
    const prev = [{ id: 1, name: "sys_cmpDocuments" }];
    expect(retainCatalogOnListError(prev)).toEqual(prev);
    expect(retainCatalogOnListError(null)).toEqual([]);
  });

  it("shows fallback when rejection has no message", async () => {
    listApplicationsMock.mockRejectedValue("boom");
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-error").textContent).toBe(DEV_MSG.PIPE_ERROR);
  });

  function renderAsAdmin() {
    return render(
      <BootstrapProvider
        value={{
          userName: "admin",
          locale: "en-us",
          entry: "developer",
          isAdmin: true,
          isDesigner: true,
          isWidgetBuilderActive: false,
          allowExternalAvatarFetch: true,
        }}
      >
        <PipelinesPanel />
      </BootstrapProvider>,
    );
  }

  it("Admin sees the create-only import section; non-Admin does not", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    renderAsAdmin();
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-import")).toBeTruthy();
    expect(screen.getByTestId("developer-pipe-import-wizard")).toBeTruthy();
    // Save lives on the name step — the file step offers gated Continue.
    expect(screen.queryByTestId("developer-pipe-import-submit")).toBeNull();
    expect(
      (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    // Honest empty state: no file chosen, no notice, no error.
    expect(screen.queryByTestId("developer-pipe-import-error")).toBeNull();
    expect(screen.queryByTestId("developer-pipe-import-notice")).toBeNull();
    cleanup();

    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    render(<PipelinesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-pipe-import")).toBeNull();
  });

  it("Admin import with no file cannot advance past the file step", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    const importMock = vi
      .spyOn(pipeImportExport, "importPipelineApplication")
      .mockResolvedValue({ name: "sys_cmpDocuments" } as ApplicationDetail);
    try {
      renderAsAdmin();
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-wizard-next")).toBeTruthy();
      });
      // No file staged: Continue stays disabled and the name step never mounts.
      expect(
        (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      expect(screen.queryByTestId("developer-pipe-import-submit")).toBeNull();
      fireEvent.click(screen.getByTestId("developer-pipe-import-wizard-next"));
      expect(screen.getByTestId("developer-pipe-import-wizard-step-0")).toBeTruthy();
      expect(importMock).not.toHaveBeenCalled();
      expect(screen.queryByTestId("developer-pipe-import-error")).toBeNull();
    } finally {
      importMock.mockRestore();
    }
  });

  it("Admin duplicate import surfaces 409 and keeps the catalog", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    const importMock = vi
      .spyOn(pipeImportExport, "importPipelineApplication")
      .mockRejectedValue({
        status: 409,
        statusText: "Conflict",
        body: { message: "Application already exists: sys_cmpDocuments" },
      });
    try {
      renderAsAdmin();
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-file")).toBeTruthy();
      });
      const xml =
        '<PSXApplication id="9914" version="2.0"><name>sys_cmpDocuments</name>' +
        "<requestRoot>sys_cmpDocuments</requestRoot></PSXApplication>";
      const file = new File([xml], "sys_cmpDocuments.xml", { type: "application/xml" });
      fireEvent.change(screen.getByTestId("developer-pipe-import-file"), {
        target: { files: [file] },
      });
      // The staged file gates Continue; submit lives on the name step.
      await waitFor(() => {
        expect(
          (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
            .disabled,
        ).toBe(false);
      });
      fireEvent.click(screen.getByTestId("developer-pipe-import-wizard-next"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-submit")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("developer-pipe-import-submit"));
      await waitFor(() => {
        expect(importMock).toHaveBeenCalled();
      });
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-error")).toBeTruthy();
      });
      expect(screen.getByTestId("developer-pipe-import-error").textContent).toContain(
        DEV_MSG.PIPE_IMPORT_DUPLICATE,
      );
      // Catalog is retained (create-only 409 mutates nothing).
      expect(screen.getByTestId("developer-pipe-table")).toBeTruthy();
    } finally {
      importMock.mockRestore();
    }
  });

  it("Admin bundle zip import prefills the name and posts bytes", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    const bundleMock = vi
      .spyOn(pipeImportExport, "importPipelineBundle")
      .mockResolvedValue({ name: "pw_clone" } as ApplicationDetail);
    try {
      renderAsAdmin();
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-file")).toBeTruthy();
      });
      const zipBytes = new Uint8Array([0x50, 0x4b, 3, 4]);
      const file = new File([zipBytes as unknown as BlobPart], "pw_clone.zip", {
        type: "application/zip",
      });
      fireEvent.change(screen.getByTestId("developer-pipe-import-file"), {
        target: { files: [file] },
      });
      await waitFor(() => {
        expect(
          (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
            .disabled,
        ).toBe(false);
      });
      fireEvent.click(screen.getByTestId("developer-pipe-import-wizard-next"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-submit")).toBeTruthy();
      });
      // Bundle filename prefilled the rename field.
      expect(
        (screen.getByTestId("developer-pipe-import-name") as HTMLInputElement).value,
      ).toBe("pw_clone");
      fireEvent.click(screen.getByTestId("developer-pipe-import-submit"));
      await waitFor(() => {
        expect(bundleMock).toHaveBeenCalled();
      });
      const [sent, sentName] = bundleMock.mock.calls[0] as unknown as [
        Uint8Array,
        string | undefined,
      ];
      expect(Array.from(sent)).toEqual([0x50, 0x4b, 3, 4]);
      expect(sentName).toBe("pw_clone");
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-notice")).toBeTruthy();
      });
      expect(screen.getByTestId("developer-pipe-import-notice").textContent).toContain(
        "pw_clone",
      );
    } finally {
      bundleMock.mockRestore();
    }
  });

  it("walks the import wizard: file then name then back", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    renderAsAdmin();
    await waitFor(() => {
      expect(screen.getByTestId("developer-pipe-import-wizard-next")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-pipe-import-wizard-step-0")).toBeTruthy();
    expect(screen.queryByTestId("developer-pipe-import-name")).toBeNull();
    const xml =
      '<PSXApplication id="9914" version="2.0"><name>sys_cmpDocuments</name>' +
      "<requestRoot>sys_cmpDocuments</requestRoot></PSXApplication>";
    const file = new File([xml], "sys_cmpDocuments.xml", { type: "application/xml" });
    fireEvent.change(screen.getByTestId("developer-pipe-import-file"), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-pipe-import-wizard-next"));
    expect(screen.getByTestId("developer-pipe-import-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-pipe-import-wizard-steps")).toBeTruthy();
    expect(screen.getByTestId("developer-pipe-import-name")).toBeTruthy();
    expect(screen.queryByTestId("developer-pipe-import-wizard-next")).toBeNull();
    // The staged file name survives the step change.
    expect(screen.getByTestId("developer-pipe-import-filename").textContent).toContain(
      "sys_cmpDocuments.xml",
    );
    fireEvent.click(screen.getByTestId("developer-pipe-import-wizard-prev"));
    expect(screen.getByTestId("developer-pipe-import-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-pipe-import-file")).toBeTruthy();
  });

  it("Escape exits the import wizard and clears the staged file", async () => {
    listApplicationsMock.mockResolvedValue([
      {
        id: 1,
        name: "sys_cmpDocuments",
        description: "System content editor app",
        enabled: true,
        appType: "CONTENT_EDITOR",
        appRoot: "sys_cmpDocuments",
      },
    ]);
    const importMock = vi
      .spyOn(pipeImportExport, "importPipelineApplication")
      .mockResolvedValue({ name: "sys_cmpDocuments" } as ApplicationDetail);
    try {
      renderAsAdmin();
      await waitFor(() => {
        expect(screen.getByTestId("developer-pipe-import-wizard-next")).toBeTruthy();
      });
      const xml =
        '<PSXApplication id="9914" version="2.0"><name>sys_cmpDocuments</name>' +
        "<requestRoot>sys_cmpDocuments</requestRoot></PSXApplication>";
      const file = new File([xml], "sys_cmpDocuments.xml", { type: "application/xml" });
      fireEvent.change(screen.getByTestId("developer-pipe-import-file"), {
        target: { files: [file] },
      });
      await waitFor(() => {
        expect(
          (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
            .disabled,
        ).toBe(false);
      });
      fireEvent.click(screen.getByTestId("developer-pipe-import-wizard-next"));
      expect(screen.getByTestId("developer-pipe-import-wizard-step-1")).toBeTruthy();
      fireEvent.keyDown(screen.getByTestId("developer-pipe-import-wizard"), {
        key: "Escape",
      });
      // Exit returns to the file step with the staged file cleared.
      expect(screen.getByTestId("developer-pipe-import-wizard-step-0")).toBeTruthy();
      expect(
        (screen.getByTestId("developer-pipe-import-wizard-next") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
      expect(screen.queryByTestId("developer-pipe-import-filename")).toBeNull();
      expect(importMock).not.toHaveBeenCalled();
    } finally {
      importMock.mockRestore();
    }
  });
});
