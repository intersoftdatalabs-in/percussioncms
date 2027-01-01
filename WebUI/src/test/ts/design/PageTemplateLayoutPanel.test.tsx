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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as layoutApi from "../../../main/ts/api/design/pageTemplateLayoutApi";
import {
  filterVisibleTemplates,
  layoutListEmptyKind,
  PageTemplateLayoutPanel,
  resolvePageTemplateFocusId,
} from "../../../main/ts/design/PageTemplateLayoutPanel";
import { SAMPLE_TEMPLATE_XML } from "./pageTemplateLayoutFixture";

vi.mock("../../../main/ts/api/design/pageTemplateLayoutApi", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../main/ts/api/design/pageTemplateLayoutApi")
    >();
  return {
    ...actual,
    listPageTemplates: vi.fn(),
    createPageTemplateFromSource: vi.fn(),
    deletePageTemplate: vi.fn(),
    downloadPageTemplateXml: vi.fn(),
    listPageTemplateSites: vi.fn(),
    listPageTemplateSiteIds: vi.fn(),
    assignPageTemplateToSites: vi.fn(),
    importPageTemplateXml: vi.fn(),
    loadPageTemplateHtmlMetadata: vi.fn(),
    savePageTemplateHtmlMetadata: vi.fn(),
    loadPageTemplateLayout: vi.fn(),
    listLayoutThemes: vi.fn(),
    listLayoutWidgets: vi.fn(),
  };
});

const listPageTemplates = layoutApi.listPageTemplates as ReturnType<typeof vi.fn>;
const createPageTemplateFromSource =
  layoutApi.createPageTemplateFromSource as ReturnType<typeof vi.fn>;
const deletePageTemplate = layoutApi.deletePageTemplate as ReturnType<
  typeof vi.fn
>;
const downloadPageTemplateXml = layoutApi.downloadPageTemplateXml as ReturnType<
  typeof vi.fn
>;
const listPageTemplateSites = layoutApi.listPageTemplateSites as ReturnType<
  typeof vi.fn
>;
const listPageTemplateSiteIds = layoutApi.listPageTemplateSiteIds as ReturnType<
  typeof vi.fn
>;
const assignPageTemplateToSites =
  layoutApi.assignPageTemplateToSites as ReturnType<typeof vi.fn>;
const importPageTemplateXml = layoutApi.importPageTemplateXml as ReturnType<
  typeof vi.fn
>;
const loadPageTemplateHtmlMetadata =
  layoutApi.loadPageTemplateHtmlMetadata as ReturnType<typeof vi.fn>;
const savePageTemplateHtmlMetadata =
  layoutApi.savePageTemplateHtmlMetadata as ReturnType<typeof vi.fn>;
const loadPageTemplateLayout = layoutApi.loadPageTemplateLayout as ReturnType<
  typeof vi.fn
>;
const listLayoutThemes = layoutApi.listLayoutThemes as ReturnType<typeof vi.fn>;
const listLayoutWidgets = layoutApi.listLayoutWidgets as ReturnType<
  typeof vi.fn
>;

const SOURCE_ROW = {
  id: "src-1",
  name: "perc.base.Box",
  label: "Box",
  description: "base",
  readOnly: true,
};

// Site-filed user template: writable, so the Sites action stays enabled
// (issue #9105 - read-only base rows disable it).
const WRITABLE_ROW = {
  id: "user-1",
  name: "qa.user",
  label: "QA User",
  description: "user template",
  readOnly: false,
};

describe("PageTemplateLayoutPanel lifecycle (#8540)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listPageTemplates.mockReset().mockResolvedValue([SOURCE_ROW]);
    createPageTemplateFromSource.mockReset().mockResolvedValue({
      id: "new-1",
      name: "qa.clone",
      readOnly: false,
    });
    deletePageTemplate.mockReset().mockResolvedValue(undefined);
    downloadPageTemplateXml.mockReset().mockReturnValue("perc.base.Box.xml");
    listPageTemplateSites
      .mockReset()
      .mockResolvedValue([
        { id: "Demo", name: "Demo" },
        { id: "Other", name: "Other" },
      ]);
    listPageTemplateSiteIds.mockReset().mockResolvedValue(["Demo"]);
    assignPageTemplateToSites
      .mockReset()
      .mockResolvedValue([{ id: "src-1", name: "perc.base.Box" }]);
    importPageTemplateXml.mockReset().mockResolvedValue("qa.imported");
    loadPageTemplateHtmlMetadata.mockReset().mockResolvedValue({
      id: "src-1",
      additionalHeadContent: "",
      afterBodyStartContent: "",
      beforeBodyCloseContent: "",
      protectedRegion: "",
      protectedRegionText: "",
      description: "",
      // Real server shape (PSMetadataDocTypeUtils): selected is the option
      // KEY; option values carry the doctype markup.
      docType: {
        selected: "html5",
        options: [
          {
            option: "xhtml",
            value: '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0">',
          },
          { option: "html5", value: "<!DOCTYPE html>" },
          { option: "custom", value: "" },
        ],
      },
    });
    savePageTemplateHtmlMetadata.mockReset().mockResolvedValue(undefined);
    loadPageTemplateLayout.mockReset().mockResolvedValue({
      id: "src-1",
      name: "perc.base.Box",
      label: "Box",
      description: "",
      theme: "",
      cssOverride: "",
      cssRegion: "",
      bodyMarkup: "",
      htmlHeader: "",
      readOnly: false,
      rootRegion: {
        kind: "region",
        regionId: "root",
        startTag: "",
        endTag: "",
        cssClass: "",
        attributes: [],
        children: [],
      },
      regionWidgets: [],
      sourceXml: "",
    });
    listLayoutThemes.mockReset().mockResolvedValue([]);
    listLayoutWidgets.mockReset().mockResolvedValue([]);
  });

  it("renders rows with create/import toolbar and lifecycle row actions", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "perc.base.Box",
      );
    });
    expect(screen.getByTestId("design-layout-create")).toBeTruthy();
    expect(screen.getByTestId("design-layout-import")).toBeTruthy();
    // SimpleCatalogTable conversion (#8770): six catalog columns and the
    // indexed row/name/id cell identity are preserved.
    expect(
      screen.getByTestId("design-layout-table").querySelectorAll("th"),
    ).toHaveLength(6);
    expect(screen.getByTestId("design-layout-row-0")).toBeTruthy();
    expect(screen.getByTestId("design-layout-row-id-0").textContent).toBe(
      "src-1",
    );
    expect(screen.getByTestId("design-layout-open-0")).toBeTruthy();
    expect(screen.getByTestId("design-layout-clone-0")).toBeTruthy();
    expect(screen.getByTestId("design-layout-sites-0")).toBeTruthy();
    expect(
      (screen.getByTestId("design-layout-sites-0") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByTestId("design-layout-metadata-0")).toBeTruthy();
    expect(screen.getByTestId("design-layout-export-0")).toBeTruthy();
    expect(screen.getByTestId("design-layout-delete-0")).toBeTruthy();
  });

  it("export row action loads the template, downloads its XML, and notices (#9246)", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-export-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-export-0"));
    await waitFor(() => {
      expect(downloadPageTemplateXml).toHaveBeenCalledTimes(1);
    });
    expect(loadPageTemplateLayout).toHaveBeenCalledWith("src-1");
    expect(downloadPageTemplateXml.mock.calls[0]?.[0]).toMatchObject({
      id: "src-1",
      name: "perc.base.Box",
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toContain(
        "perc.base.Box.xml",
      );
    });
    expect(screen.queryByTestId("design-layout-export-error")).toBeNull();
  });

  it("export row action shows an error when the template cannot load (#9246)", async () => {
    loadPageTemplateLayout.mockReset().mockRejectedValue(new Error("boom"));
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-export-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-export-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-export-error")).toBeTruthy();
    });
    expect(downloadPageTemplateXml).not.toHaveBeenCalled();
  });

  it("disables Sites for read-only base templates and never loads assignments", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-sites-0")).toBeTruthy();
    });
    const sitesButton = screen.getByTestId(
      "design-layout-sites-0",
    ) as HTMLButtonElement;
    expect(sitesButton.disabled).toBe(true);
    expect(sitesButton.getAttribute("title")).toContain(
      "Clone the template",
    );
    fireEvent.click(sitesButton);
    expect(listPageTemplateSites).not.toHaveBeenCalled();
    expect(listPageTemplateSiteIds).not.toHaveBeenCalled();
    expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
    // Clone stays available on a read-only base row.
    expect(
      (screen.getByTestId("design-layout-clone-0") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("creates a template from a source through the dialog and reloads", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-create")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-create"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-create-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-create-name"), {
      target: { value: "qa.clone" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-create-site") as HTMLSelectElement)
          .options.length,
      ).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    await waitFor(() => {
      expect(createPageTemplateFromSource).toHaveBeenCalledWith(
        "qa.clone",
        "src-1",
      );
    });
    // Clone is filed under the chosen site so it appears in the list.
    await waitFor(() => {
      expect(assignPageTemplateToSites).toHaveBeenCalledWith(
        "new-1",
        "qa.clone",
        ["Demo"],
      );
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-create-dialog")).toBeNull();
      // Initial load + reload after create.
      expect(listPageTemplates).toHaveBeenCalledTimes(2);
    });
  });

  it("clone action prefills name and source in the create dialog", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-clone-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-clone-0"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-create-name") as HTMLInputElement)
          .value,
      ).toBe("perc.base.Box.copy");
      expect(
        (screen.getByTestId("design-layout-create-source") as HTMLSelectElement)
          .value,
      ).toBe("src-1");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-create-site") as HTMLSelectElement)
          .options.length,
      ).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    await waitFor(() => {
      expect(createPageTemplateFromSource).toHaveBeenCalledWith(
        "perc.base.Box.copy",
        "src-1",
      );
    });
  });

  it("shows a local error for a spaced create name and does not call the API", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-create")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-create"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-create-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-create-name"), {
      target: { value: "bad name" },
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    expect(screen.getByTestId("design-layout-create-error")).toBeTruthy();
    expect(createPageTemplateFromSource).not.toHaveBeenCalled();
  });

  it("deletes only after confirmation, then reloads", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-delete-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-delete-0"));
    expect(screen.getByTestId("design-layout-delete-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("design-layout-delete-cancel"));
    expect(deletePageTemplate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("design-layout-delete-0"));
    fireEvent.click(screen.getByTestId("design-layout-delete-submit"));
    await waitFor(() => {
      expect(deletePageTemplate).toHaveBeenCalledWith("src-1");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-delete-dialog")).toBeNull();
      expect(listPageTemplates).toHaveBeenCalledTimes(2);
    });
  });

  it("loads current site assignment, toggles, and saves the replacement set", async () => {
    listPageTemplates.mockReset().mockResolvedValue([WRITABLE_ROW]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-sites-0")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-sites-0") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("design-layout-sites-0"));
    await waitFor(() => {
      expect(listPageTemplateSites).toHaveBeenCalled();
      expect(listPageTemplateSiteIds).toHaveBeenCalledWith("user-1");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-site-0") as HTMLInputElement)
          .checked,
      ).toBe(true);
      expect(
        (screen.getByTestId("design-layout-site-1") as HTMLInputElement)
          .checked,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("design-layout-site-1"));
    fireEvent.click(screen.getByTestId("design-layout-sites-save"));
    await waitFor(() => {
      expect(assignPageTemplateToSites).toHaveBeenCalledWith("user-1", "qa.user", [
        "Demo",
        "Other",
      ]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toContain(
        "QA User",
      );
    });
  });

  it("traps keyboard focus in the editor Sites dialog and restores it on close (#9663)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([WRITABLE_ROW]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-open-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-open-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor-sites")).toBeTruthy();
    });
    const sitesButton = screen.getByTestId(
      "design-layout-editor-sites",
    ) as HTMLButtonElement;
    await waitFor(() => {
      expect(sitesButton.disabled).toBe(false);
    });
    sitesButton.focus();
    fireEvent.click(sitesButton);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-site-0") as HTMLInputElement)
          .disabled,
      ).toBe(false);
    });

    // Background editor is inert while the modal is open, and initial
    // focus lands inside the dialog once the site load settles.
    expect(
      screen.getByTestId("design-layout-editor").closest("[inert]"),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-site-0")).toHaveFocus();
    });

    // Tab from the dialog's last control wraps to its first instead of
    // reaching the live background editor Save behind the dialog.
    const dialog = screen.getByTestId("design-layout-sites-dialog");
    screen.getByTestId("design-layout-sites-save").focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(screen.getByTestId("design-layout-site-0")).toHaveFocus();
    expect(screen.getByTestId("design-layout-save")).not.toHaveFocus();

    // Shift+Tab from the first control wraps back to the dialog Save.
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByTestId("design-layout-sites-save")).toHaveFocus();

    // Escape closes the dialog and focus returns to the Sites opener.
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
    });
    expect(sitesButton).toHaveFocus();
  });

  it("disables site-assignment save when no sites loaded (no accidental wipe)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([WRITABLE_ROW]);
    listPageTemplateSites.mockReset().mockResolvedValue([]);
    listPageTemplateSiteIds.mockReset().mockResolvedValue(["Demo"]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-sites-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-sites-0"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-sites-save") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    expect(assignPageTemplateToSites).not.toHaveBeenCalled();
  });

  it("edits and saves HTML metadata from the metadata panel", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-0"));
    await waitFor(() => {
      expect(loadPageTemplateHtmlMetadata).toHaveBeenCalledWith("src-1");
      expect(
        screen.getByTestId("design-layout-metadata-head"),
      ).toBeTruthy();
    });
    // Server selected="html5" (key) preselects the html5 kind, not custom.
    expect(
      (screen.getByTestId("design-layout-metadata-doctype") as HTMLSelectElement)
        .value,
    ).toBe("html5");
    const headMarker = "<meta name=\"qa-8540\">";
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: headMarker },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() => {
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "src-1",
          additionalHeadContent: headMarker,
          docType: {
            selected: "html5",
            options: [
              {
                option: "xhtml",
                value: '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0">',
              },
              { option: "html5", value: "<!DOCTYPE html>" },
              { option: "custom", value: "" },
            ],
          },
        }),
      );
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-metadata-notice"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-table")).toBeTruthy();
    });
  });

  it("opens the layout editor from the list metadata panel Edit layout action (#9803)", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-0"));
    await screen.findByTestId("design-layout-metadata-edit-layout");
    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
  });

  it("guards unsaved metadata when navigating to the layout editor (#9803)", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-0"));
    await screen.findByTestId("design-layout-metadata-description");
    fireEvent.change(screen.getByTestId("design-layout-metadata-description"), {
      target: { value: "unsaved description" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await screen.findByTestId("design-layout-metadata-confirm");
    expect(screen.queryByTestId("design-layout-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-cancel"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("design-layout-metadata-confirm"),
      ).toBeNull(),
    );
    expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();
    expect(
      screen.getByTestId("design-layout-metadata-description"),
    ).toHaveValue("unsaved description");

    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await screen.findByTestId("design-layout-metadata-confirm");
    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
  });

  it("imports a template XML file for the chosen site and reloads", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-import")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-import"));
    await waitFor(() => {
      expect(listPageTemplateSites).toHaveBeenCalled();
      expect(screen.getByTestId("design-layout-import-file")).toBeTruthy();
    });
    const file = new File([SAMPLE_TEMPLATE_XML], "qa-import.xml", {
      type: "application/xml",
    });
    fireEvent.change(screen.getByTestId("design-layout-import-file"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("design-layout-import-submit"));
    await waitFor(() => {
      expect(importPageTemplateXml).toHaveBeenCalledWith("Demo", file);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toContain(
        "qa.imported",
      );
    });
  });

  it("filters the library by search text on name and id (#9663)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([SOURCE_ROW, WRITABLE_ROW]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "perc.base.Box",
      );
      expect(screen.getByTestId("design-layout-row-name-1").textContent).toBe(
        "qa.user",
      );
    });
    expect(screen.getByTestId("design-layout-search")).toBeTruthy();
    expect(screen.getByTestId("design-layout-type-filter")).toBeTruthy();

    // Name fragment, case-insensitive.
    fireEvent.change(screen.getByTestId("design-layout-search"), {
      target: { value: "QA.USER" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "qa.user",
      );
    });
    expect(screen.queryByTestId("design-layout-row-name-1")).toBeNull();

    // Id fragment.
    fireEvent.change(screen.getByTestId("design-layout-search"), {
      target: { value: "SRC-1" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "perc.base.Box",
      );
    });
    expect(screen.queryByTestId("design-layout-row-name-1")).toBeNull();

    // Clearing the search restores every row.
    fireEvent.change(screen.getByTestId("design-layout-search"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-1").textContent).toBe(
        "qa.user",
      );
    });
  });

  it("filters the library by template type All / Custom / Read-only Base (#9663)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([SOURCE_ROW, WRITABLE_ROW]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-1").textContent).toBe(
        "qa.user",
      );
    });

    fireEvent.change(screen.getByTestId("design-layout-type-filter"), {
      target: { value: "custom" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "qa.user",
      );
    });
    expect(screen.queryByTestId("design-layout-row-name-1")).toBeNull();

    fireEvent.change(screen.getByTestId("design-layout-type-filter"), {
      target: { value: "readonly-base" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "perc.base.Box",
      );
    });
    expect(screen.queryByTestId("design-layout-row-name-1")).toBeNull();

    fireEvent.change(screen.getByTestId("design-layout-type-filter"), {
      target: { value: "all" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-1").textContent).toBe(
        "qa.user",
      );
    });
  });

  it("shows a clear empty-filter state and recovers when the filter clears (#9663)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([SOURCE_ROW, WRITABLE_ROW]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("design-layout-search"), {
      target: { value: "no-such-template" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-filter-empty")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-layout-filter-empty").textContent,
    ).toContain("No page templates match your search and filter.");
    expect(screen.queryByTestId("design-layout-table")).toBeNull();
    expect(screen.queryByTestId("design-layout-row-0")).toBeNull();
    // The never-loaded empty state is distinct from the filter empty state.
    expect(screen.queryByTestId("design-layout-empty")).toBeNull();

    // Combined search + type filter can also land on the empty state.
    fireEvent.change(screen.getByTestId("design-layout-search"), {
      target: { value: "box" },
    });
    fireEvent.change(screen.getByTestId("design-layout-type-filter"), {
      target: { value: "custom" },
    });
    expect(screen.getByTestId("design-layout-filter-empty")).toBeTruthy();

    fireEvent.change(screen.getByTestId("design-layout-search"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("design-layout-type-filter"), {
      target: { value: "all" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-table")).toBeTruthy();
      expect(screen.queryByTestId("design-layout-filter-empty")).toBeNull();
    });
  });

  it("keeps the library empty state (not filter-empty) when no templates exist (#9663)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([]);
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-layout-filter-empty")).toBeNull();
    expect(screen.getByTestId("design-layout-search")).toBeTruthy();
  });

  it("opens the layout editor for the focus template name (jump target)", async () => {
    render(<PageTemplateLayoutPanel initialSelectedName="PERC.BASE.BOX" />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(loadPageTemplateLayout).toHaveBeenCalledWith("src-1");
  });

  it("opens the template with the focus id when another site owns the same name (#9802)", async () => {
    listPageTemplates.mockResolvedValue([
      { id: "site-a-1", name: "DupTpl", label: "Site A copy", readOnly: false },
      { id: "site-b-2", name: "DupTpl", label: "Site B copy", readOnly: false },
    ]);
    render(
      <PageTemplateLayoutPanel
        initialSelectedName="DupTpl"
        initialSelectedId="site-b-2"
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(loadPageTemplateLayout).toHaveBeenCalledWith("site-b-2");
  });

  it("does not open a same-named template on name alone when the name is ambiguous (#9802)", async () => {
    listPageTemplates.mockResolvedValue([
      { id: "site-a-1", name: "DupTpl", label: "Site A copy", readOnly: false },
      { id: "site-b-2", name: "DupTpl", label: "Site B copy", readOnly: false },
    ]);
    render(<PageTemplateLayoutPanel initialSelectedName="DupTpl" />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "DupTpl",
      );
    });
    expect(screen.queryByTestId("design-layout-editor")).toBeNull();
    expect(loadPageTemplateLayout).not.toHaveBeenCalled();
  });

  it("does not fall back to a name match when the focus id is unknown (#9802)", async () => {
    render(
      <PageTemplateLayoutPanel
        initialSelectedName="perc.base.Box"
        initialSelectedId="missing-id"
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
        "perc.base.Box",
      );
    });
    expect(screen.queryByTestId("design-layout-editor")).toBeNull();
    expect(loadPageTemplateLayout).not.toHaveBeenCalled();
  });
});

describe("filterVisibleTemplates / layoutListEmptyKind (#9731 extraction)", () => {
  const base = { id: "0-4-1", name: "perc.base.Box", label: "Box", readOnly: true };
  const user = { id: "user-1", name: "qa.user", label: "QA User", readOnly: false };

  it("returns [] while the list is still loading (items null)", () => {
    expect(filterVisibleTemplates(null, "", "all")).toEqual([]);
  });

  it("matches case-insensitively on name, id, and label", () => {
    expect(filterVisibleTemplates([base, user], "box", "all")).toEqual([base]);
    expect(filterVisibleTemplates([base, user], "USER-1", "all")).toEqual([user]);
    expect(filterVisibleTemplates([base, user], "qa user", "all")).toEqual([user]);
    expect(filterVisibleTemplates([base, user], "  ", "all")).toEqual([base, user]);
  });

  it("applies the custom / readonly-base type filters", () => {
    expect(filterVisibleTemplates([base, user], "", "custom")).toEqual([user]);
    expect(filterVisibleTemplates([base, user], "", "readonly-base")).toEqual([
      base,
    ]);
  });

  it("classifies empty vs filter-empty vs populated", () => {
    expect(layoutListEmptyKind([], [])).toBe("empty");
    expect(layoutListEmptyKind([base], [])).toBe("filter-empty");
    expect(layoutListEmptyKind([base], [base])).toBeNull();
  });

  it("resolvePageTemplateFocusId selects by id, then by unique name only (#9802)", () => {
    const dupA = { id: "site-a-1", name: "DupTpl", label: "A", readOnly: false };
    const dupB = { id: "site-b-2", name: "DupTpl", label: "B", readOnly: false };
    // Id wins over an ambiguous name.
    expect(resolvePageTemplateFocusId([dupA, dupB], "site-b-2", "DupTpl")).toBe(
      "site-b-2",
    );
    // Id matching is case-insensitive (GUID casing varies by source).
    expect(resolvePageTemplateFocusId([dupA, dupB], "SITE-A-1", null)).toBe(
      "site-a-1",
    );
    // Unknown id never falls back to the name.
    expect(resolvePageTemplateFocusId([dupA, dupB], "missing", "DupTpl")).toBe(
      null,
    );
    // Name-only focus requires exactly one match.
    expect(resolvePageTemplateFocusId([dupA, dupB], null, "DupTpl")).toBe(null);
    expect(resolvePageTemplateFocusId([dupA, base], null, "dup")).toBe(null);
    expect(resolvePageTemplateFocusId([dupA, base], null, "DUPTPL")).toBe(
      "site-a-1",
    );
    expect(resolvePageTemplateFocusId([dupA], null, null)).toBe(null);
    expect(resolvePageTemplateFocusId([dupA], " ", " ")).toBe(null);
  });
});
