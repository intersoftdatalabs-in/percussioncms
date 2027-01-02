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
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as layoutApi from "../../../main/ts/api/design/pageTemplateLayoutApi";
import * as themeApi from "../../../main/ts/api/design/themeManagementApi";
import * as regionCssApi from "../../../main/ts/api/design/themeRegionCssApi";
import {
  decodeLayoutDrag,
  NEW_REGION_DRAG_MIME,
  REGION_DRAG_MIME,
  WIDGET_DRAG_MIME,
  WIDGET_MOVE_DRAG_MIME,
} from "../../../main/ts/design/layoutDragDrop";
import { PageTemplateLayoutEditor } from "../../../main/ts/design/PageTemplateLayoutEditor";
import { PageTemplateLayoutPanel } from "../../../main/ts/design/PageTemplateLayoutPanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";
import {
  createCanvasMessage,
  normalizeOrigin,
} from "../../../main/ts/visualCanvas";
import { SAMPLE_TEMPLATE_XML } from "./pageTemplateLayoutFixture";

vi.mock("../../../main/ts/api/design/themeRegionCssApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/design/themeRegionCssApi")>();
  return {
    ...actual,
    prepareRegionCssForEdit: vi.fn(),
    getRegionCss: vi.fn(),
    saveRegionCss: vi.fn(),
    deleteRegionCss: vi.fn(),
    mergeRegionCss: vi.fn(),
    clearRegionCssCache: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/design/themeManagementApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/design/themeManagementApi")>();
  return {
    ...actual,
    listThemes: vi.fn(),
    loadThemeCss: vi.fn(),
    createTheme: vi.fn(),
    deleteTheme: vi.fn(),
    listRichTextCustomStyles: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/design/pageTemplateLayoutApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/design/pageTemplateLayoutApi")>();
  return {
    ...actual,
    listPageTemplates: vi.fn(),
    loadPageTemplateLayout: vi.fn(),
    savePageTemplateLayout: vi.fn(),
    downloadPageTemplateXml: vi.fn(),
    listLayoutThemes: vi.fn(),
    listLayoutWidgets: vi.fn(),
    // Editor -> metadata/sites jumps (#9663) exercise the panel-hosted
    // metadata panel and sites dialog alongside the editor.
    listPageTemplateSites: vi.fn(),
    listPageTemplateSiteIds: vi.fn(),
    assignPageTemplateToSites: vi.fn(),
    loadPageTemplateHtmlMetadata: vi.fn(),
    savePageTemplateHtmlMetadata: vi.fn(),
  };
});

const listPageTemplates = layoutApi.listPageTemplates as ReturnType<typeof vi.fn>;
const loadPageTemplateLayout = layoutApi.loadPageTemplateLayout as ReturnType<
  typeof vi.fn
>;
const savePageTemplateLayout = layoutApi.savePageTemplateLayout as ReturnType<
  typeof vi.fn
>;
const downloadPageTemplateXml = layoutApi.downloadPageTemplateXml as ReturnType<
  typeof vi.fn
>;
const listLayoutThemes = layoutApi.listLayoutThemes as ReturnType<typeof vi.fn>;
const listLayoutWidgets = layoutApi.listLayoutWidgets as ReturnType<typeof vi.fn>;
const listPageTemplateSites =
  layoutApi.listPageTemplateSites as ReturnType<typeof vi.fn>;
const listPageTemplateSiteIds =
  layoutApi.listPageTemplateSiteIds as ReturnType<typeof vi.fn>;
const assignPageTemplateToSites =
  layoutApi.assignPageTemplateToSites as ReturnType<typeof vi.fn>;
const loadPageTemplateHtmlMetadata =
  layoutApi.loadPageTemplateHtmlMetadata as ReturnType<typeof vi.fn>;
const savePageTemplateHtmlMetadata =
  layoutApi.savePageTemplateHtmlMetadata as ReturnType<typeof vi.fn>;
const prepareRegionCssForEdit =
  regionCssApi.prepareRegionCssForEdit as ReturnType<typeof vi.fn>;
const getRegionCss = regionCssApi.getRegionCss as ReturnType<typeof vi.fn>;
const saveRegionCss = regionCssApi.saveRegionCss as ReturnType<typeof vi.fn>;
const deleteRegionCss = regionCssApi.deleteRegionCss as ReturnType<typeof vi.fn>;
const mergeRegionCss = regionCssApi.mergeRegionCss as ReturnType<typeof vi.fn>;
const clearRegionCssCache =
  regionCssApi.clearRegionCssCache as ReturnType<typeof vi.fn>;
const listThemes = themeApi.listThemes as ReturnType<typeof vi.fn>;
const loadThemeCss = themeApi.loadThemeCss as ReturnType<typeof vi.fn>;
const createTheme = themeApi.createTheme as ReturnType<typeof vi.fn>;
const deleteTheme = themeApi.deleteTheme as ReturnType<typeof vi.fn>;
const listRichTextCustomStyles =
  themeApi.listRichTextCustomStyles as ReturnType<typeof vi.fn>;

function freshLayout() {
  return layoutApi.parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
}

async function openEditor(): Promise<void> {
  render(<PageTemplateLayoutPanel />);
  await waitFor(() => {
    expect(screen.getByTestId("design-layout-open-0")).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId("design-layout-open-0"));
  await waitFor(() => {
    expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    expect(screen.getByTestId("design-layout-region-0")).toBeTruthy();
  });
}

describe("PageTemplateLayoutPanel + Editor (#8395)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listPageTemplates.mockReset();
    loadPageTemplateLayout.mockReset();
    savePageTemplateLayout.mockReset();
    listLayoutThemes.mockReset();
    listLayoutWidgets.mockReset();
    listPageTemplates.mockResolvedValue([
      {
        id: "1-101-7",
        name: "sample.layout",
        label: "Sample Layout",
        description: "Sample page template",
        readOnly: false,
      },
    ]);
    loadPageTemplateLayout.mockImplementation(async () => freshLayout());
    listLayoutThemes.mockResolvedValue([
      {
        name: "perc-default",
        cssFilePath: "perc-default/perc-default.css",
      },
      { name: "perc-alt" },
    ]);
    listLayoutWidgets.mockResolvedValue([
      { id: "percWidgetOne", name: "Widget One" },
      { id: "percWidgetTwo", name: "Widget Two" },
      { id: "percWidgetThree", name: "Widget Three" },
    ]);
    savePageTemplateLayout.mockImplementation(async (layout) => ({
      ...layout,
      sourceXml: layout.sourceXml,
    }));
    downloadPageTemplateXml.mockReset().mockReturnValue("sample.layout.xml");
    prepareRegionCssForEdit.mockReset().mockResolvedValue(undefined);
    getRegionCss.mockReset().mockResolvedValue({
      outerRegionName: "percRoot",
      regionName: "container",
      properties: [{ name: "color", value: "red" }],
    });
    saveRegionCss.mockReset().mockResolvedValue(undefined);
    deleteRegionCss.mockReset().mockResolvedValue(undefined);
    mergeRegionCss.mockReset().mockResolvedValue(undefined);
    clearRegionCssCache.mockReset().mockResolvedValue(undefined);
    listThemes.mockReset().mockResolvedValue([
      { name: "perc-default", cssFilePath: "perc-default/perc.css" },
      { name: "perc-alt" },
    ]);
    loadThemeCss.mockReset().mockResolvedValue({
      theme: "perc-default",
      css: "body { color: red; }",
    });
    createTheme.mockReset().mockResolvedValue({ name: "qa-new" });
    deleteTheme.mockReset().mockResolvedValue(undefined);
    listRichTextCustomStyles
      .mockReset()
      .mockResolvedValue([
        { className: "perc-body-text-1", classLabel: "Body text 1" },
      ]);
    listPageTemplateSites.mockReset().mockResolvedValue([
      { id: "Demo", name: "Demo" },
      { id: "Other", name: "Other" },
    ]);
    listPageTemplateSiteIds.mockReset().mockResolvedValue(["Demo"]);
    assignPageTemplateToSites.mockReset().mockResolvedValue([
      { id: "1-101-7", name: "sample.layout" },
    ]);
    loadPageTemplateHtmlMetadata.mockReset().mockResolvedValue({
      id: "1-101-7",
      additionalHeadContent: "",
      afterBodyStartContent: "",
      beforeBodyCloseContent: "",
      protectedRegion: "",
      protectedRegionText: "",
      description: "",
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
  });

  it("exports the open layout as downloadable XML (#9246)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-export"));
    expect(downloadPageTemplateXml).toHaveBeenCalledTimes(1);
    expect(downloadPageTemplateXml.mock.calls[0]?.[0]).toMatchObject({
      id: "1-101-7",
      name: "sample.layout",
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toContain(
        "sample.layout.xml",
      );
    });
    expect(screen.queryByTestId("design-layout-error")).toBeNull();
  });

  it("lists page templates and opens the layout editor", async () => {
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-row-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-layout-row-name-0").textContent).toBe(
      "sample.layout",
    );
    fireEvent.click(screen.getByTestId("design-layout-open-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-title").textContent).toBe(
        "Sample Layout",
      );
    });
    expect(loadPageTemplateLayout).toHaveBeenCalledWith("1-101-7");
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-default");
    expect(
      (screen.getByTestId("design-layout-css-override") as HTMLTextAreaElement)
        .value,
    ).toBe(".sample { color: red; }");
    expect((screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("edits theme, CSS, region tree, widgets, properties and saves", async () => {
    await openEditor();

    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.change(screen.getByTestId("design-layout-css-override"), {
      target: { value: ".qa { margin: 0; }" },
    });
    fireEvent.change(screen.getByTestId("design-layout-region-cssclass-0"), {
      target: { value: "container-updated" },
    });

    // Add child region under "content" (flat index 1).
    fireEvent.click(screen.getByTestId("design-layout-region-add-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Add a widget to the new region (index 2).
    fireEvent.change(screen.getByTestId("design-layout-add-widget-select-2"), {
      target: { value: "percWidgetThree" },
    });
    fireEvent.click(screen.getByTestId("design-layout-add-widget-2"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-widget-2-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-widget-name-2-0"), {
      target: { value: "Third Widget" },
    });

    // Add a property and configure it.
    fireEvent.click(screen.getByTestId("design-layout-widget-prop-add-2-0"));
    fireEvent.change(screen.getByTestId("design-layout-widget-prop-name-2-0-0"), {
      target: { value: "heading" },
    });
    fireEvent.change(screen.getByTestId("design-layout-widget-prop-value-2-0-0"), {
      target: { value: '"Welcome"' },
    });

    // Reorder content widgets: move first (Hero) down below Sidebar.
    fireEvent.click(screen.getByTestId("design-layout-widget-down-1-0"));

    const saveBtn = screen.getByTestId("design-layout-save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    expect(saved.theme).toBe("perc-alt");
    expect(saved.cssOverride).toBe(".qa { margin: 0; }");
    expect(saved.regionWidgets.find((r) => r.regionId === "content")?.widgets.map(
      (w) => w.definitionId,
    )).toEqual(["percWidgetTwo", "percWidgetOne"]);
    expect(saved.rootRegion.children[1]?.kind).toBe("region");
    const container =
      saved.rootRegion.children[1]?.kind === "region"
        ? saved.rootRegion.children[1].region
        : null;
    expect(container?.cssClass).toBe("container-updated");
    const content =
      container?.children.find((child) => child.kind === "region") ?? null;
    const newRegion =
      content?.kind === "region"
        ? content.region.children.find(
            (child) => child.kind === "region",
          )
        : null;
    expect(newRegion?.kind === "region" ? newRegion.region.regionId : "").toBe(
      "region1",
    );
    const newWidget = saved.regionWidgets.find(
      (r) => r.regionId === "region1",
    )?.widgets?.[0];
    expect(newWidget?.definitionId).toBe("percWidgetThree");
    expect(newWidget?.name).toBe("Third Widget");
    expect(newWidget?.properties).toEqual([
      { name: "heading", valueJson: '"Welcome"' },
    ]);

    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toBe(
        DESIGN_MSG.LAYOUT_SAVED,
      );
    });
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("renames a region id atomically, rejects collisions/invalid ids (#9570)", async () => {
    await openEditor();

    // "content" is flat region 1 (widgets Hero/Sidebar); its rename button
    // stays disabled until the draft differs from the current id.
    const renameInput = screen.getByTestId(
      "design-layout-region-rename-input-1",
    ) as HTMLInputElement;
    const renameButton = screen.getByTestId(
      "design-layout-region-rename-1",
    ) as HTMLButtonElement;
    expect(renameInput.value).toBe("content");
    expect(renameButton.disabled).toBe(true);
    expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
      "content",
    );
    // Select the region first so selection preservation is observable.
    fireEvent.click(screen.getByTestId("design-layout-region-select-1"));

    // Collision with "container": role="alert" feedback, no mutation.
    fireEvent.change(renameInput, { target: { value: "container" } });
    expect(renameButton.disabled).toBe(false);
    fireEvent.click(renameButton);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-rename-error-1").textContent,
      ).toContain("Duplicate region id 'container'.");
    });
    expect(
      screen.getByTestId("design-layout-region-rename-error-1").getAttribute("role"),
    ).toBe("alert");
    expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
      "content",
    );
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    // Invalid characters: same rejection path, still no mutation.
    fireEvent.change(renameInput, { target: { value: "bad id!" } });
    fireEvent.click(renameButton);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-rename-error-1").textContent,
      ).toContain("must start with a letter");
    });
    expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
      "content",
    );
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    // Valid rename (surrounding whitespace trimmed): id, selection and
    // widget associations move together; success is announced.
    fireEvent.change(renameInput, { target: { value: "  mainContent  " } });
    fireEvent.click(renameButton);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "mainContent",
      );
    });
    expect(
      screen.queryByTestId("design-layout-region-rename-error-1"),
    ).toBeNull();
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_REGION_RENAMED.replace("{0}", "content").replace(
        "{1}",
        "mainContent",
      ),
    );
    expect(
      screen.getByTestId("design-layout-region-1").getAttribute("data-selected"),
    ).toBe("true");
    expect(
      (screen.getByTestId("design-layout-region-rename-input-1") as HTMLInputElement)
        .value,
    ).toBe("mainContent");

    // The saved layout carries the new id in the widget map and the tree.
    const saveBtn = screen.getByTestId("design-layout-save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    expect(
      saved.regionWidgets.find((r: { regionId: string }) => r.regionId === "mainContent")
        ?.widgets.map((w: { name: string }) => w.name),
    ).toEqual(["Hero", "Sidebar"]);
    expect(
      saved.regionWidgets.some((r: { regionId: string }) => r.regionId === "content"),
    ).toBe(false);
    expect(JSON.stringify(saved.rootRegion)).toContain("mainContent");
    expect(JSON.stringify(saved.rootRegion)).not.toContain(
      '"regionId":"content"',
    );
  });

  it("undo/redo restores the previous region id after a rename (#9570)", async () => {
    await openEditor();

    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-1"), {
      target: { value: "mainContent" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "mainContent",
      );
    });

    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "content",
      );
    });
    expect(
      (screen.getByTestId("design-layout-region-rename-input-1") as HTMLInputElement)
        .value,
    ).toBe("content");

    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "mainContent",
      );
    });
  });

  it("keeps a rename draft attached to its region across structural edits (#9570 review)", async () => {
    await openEditor();

    // Generated region under "container" (flat index 2, id region1, sibling
    // of "content") — removing "content" next must not take it along.
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Type (but do not commit) a rename draft for region1...
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-2"), {
      target: { value: "followedRegion" },
    });
    // ...then structurally remove "content" (flat 1): region1 shifts from
    // flat index 2 / its old tree path to flat index 1. A path-keyed draft
    // would be stranded; the region-id-keyed draft must follow region1.
    fireEvent.click(screen.getByTestId("design-layout-region-remove-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    expect(
      (screen.getByTestId("design-layout-region-rename-input-1") as HTMLInputElement)
        .value,
    ).toBe("followedRegion");

    // Committing now renames region1 — not whichever region inherited its
    // old path (that would have been "content"'s slot, now gone).
    fireEvent.click(screen.getByTestId("design-layout-region-rename-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "followedRegion",
      );
    });
  });

  it("prunes rename draft/error on keyboard Delete so a reused id starts clean (#9585 Erlang BLOCK)", async () => {
    await openEditor();

    // Generated region under "container" (flat index 2, id region1).
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Uncommitted invalid draft + a commit attempt leaves BOTH a stale
    // draft ("bad id!") and a stale error keyed by "region1".
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-2"), {
      target: { value: "bad id!" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-rename-error-2").textContent,
      ).toContain("must start with a letter");
    });
    expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
      "region1",
    );

    // Keyboard Delete removes region1 (applyKeyMutation remove path).
    fireEvent.keyDown(screen.getByTestId("design-layout-region-2"), {
      key: "Delete",
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-id-2")).toBeNull();
    });

    // A new region reuses the freed id region1 (nextRegionId) under
    // "container" at the same flat index 2...
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
    // ...and must show its own id — not the deleted region's draft/error.
    expect(
      (screen.getByTestId("design-layout-region-rename-input-2") as HTMLInputElement)
        .value,
    ).toBe("region1");
    expect(
      screen.queryByTestId("design-layout-region-rename-error-2"),
    ).toBeNull();
  });

  it("prunes descendant rename drafts/errors when an ancestor is removed via the remove button (#9585 Erlang BLOCK)", async () => {
    await openEditor();

    // Generated region under "content" (flat index 2, id region1,
    // descendant of content at flat index 1).
    fireEvent.click(screen.getByTestId("design-layout-region-add-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Seed a stale draft + error for the descendant region1.
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-2"), {
      target: { value: "bad id!" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-rename-error-2").textContent,
      ).toContain("must start with a letter");
    });

    // Removing "content" removes its whole subtree (including region1)
    // via the tree remove button -> shared handleRemoveRegion wrapper.
    fireEvent.click(screen.getByTestId("design-layout-region-remove-1"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-id-1")).toBeNull();
      expect(screen.getByTestId("design-layout-region-id-0").textContent).toBe(
        "container",
      );
    });

    // The next generated region reuses the freed descendant id region1,
    // now directly under "container" at flat index 1, with no stale state.
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    expect(
      (screen.getByTestId("design-layout-region-rename-input-1") as HTMLInputElement)
        .value,
    ).toBe("region1");
    expect(
      screen.queryByTestId("design-layout-region-rename-error-1"),
    ).toBeNull();
  });

  it("prunes rename draft/error on undo of a region addition so a reused id starts clean (#9585 Erlang round 3)", async () => {
    await openEditor();

    // Generated region under "container" (flat index 2, id region1).
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Uncommitted invalid draft + a commit attempt leaves BOTH a stale
    // draft ("bad id!") and a stale error keyed by "region1".
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-2"), {
      target: { value: "bad id!" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-rename-error-2").textContent,
      ).toContain("must start with a letter");
    });

    // Undo the addition (applyHistory path, not patchLayout): region1 is
    // removed, so its draft/error must be pruned here too.
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-id-2")).toBeNull();
    });

    // A new region reuses the freed id region1 (nextRegionId) under
    // "container" at the same flat index 2...
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
    // ...and must show its own id — not the undone region's draft/error.
    expect(
      (screen.getByTestId("design-layout-region-rename-input-2") as HTMLInputElement)
        .value,
    ).toBe("region1");
    expect(
      screen.queryByTestId("design-layout-region-rename-error-2"),
    ).toBeNull();
  });

  it("prunes rename draft/error on redo of a region removal so a reused id starts clean (#9585 Erlang round 3)", async () => {
    await openEditor();

    // Generated region under "container" (flat index 2, id region1).
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Remove region1, then undo the removal to restore it.
    fireEvent.click(screen.getByTestId("design-layout-region-remove-2"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-id-2")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Seed a stale draft + error for the restored region1.
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-2"), {
      target: { value: "bad id!" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-rename-error-2").textContent,
      ).toContain("must start with a letter");
    });

    // Redo the removal (applyHistory path, not patchLayout): region1 is
    // gone again, so its draft/error must be pruned here too.
    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-id-2")).toBeNull();
    });

    // A new region reuses the freed id region1 (nextRegionId) under
    // "container" at the same flat index 2, clean of the redone
    // removal's draft/error.
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
    expect(
      (screen.getByTestId("design-layout-region-rename-input-2") as HTMLInputElement)
        .value,
    ).toBe("region1");
    expect(
      screen.queryByTestId("design-layout-region-rename-error-2"),
    ).toBeNull();
  });

  it("renames a region to a prototype-named id without crashing (#9570 round 2)", async () => {
    await openEditor();

    // "constructor" is a valid region id (starts with a letter), but a
    // plain-object draft record lookup must not fall through to
    // Object.prototype and read the inherited constructor function.
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-1"), {
      target: { value: "constructor" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "constructor",
      );
    });
    expect(
      (screen.getByTestId("design-layout-region-rename-input-1") as HTMLInputElement)
        .value,
    ).toBe("constructor");
    // No widget was ever chosen for this region, so the own-property-safe
    // widget-choice lookup must stay empty: Add-widget stays disabled and
    // the select does not receive the inherited Object constructor
    // function as its value (#9585 Erlang BLOCK).
    expect(
      (screen.getByTestId("design-layout-add-widget-select-1") as HTMLSelectElement)
        .value,
    ).toBe("");
    expect(
      (screen.getByTestId("design-layout-add-widget-1") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "content",
      );
    });
    expect(
      (screen.getByTestId("design-layout-add-widget-1") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    // Redo re-applies the rename; the widget-choice lookup must remain
    // own-property-safe in that direction too.
    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "constructor",
      );
    });
    expect(
      (screen.getByTestId("design-layout-add-widget-select-1") as HTMLSelectElement)
        .value,
    ).toBe("");
    expect(
      (screen.getByTestId("design-layout-add-widget-1") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("keeps the widget selection when clicking the rename input (#9585 Erlang BLOCK)", async () => {
    await openEditor();

    // Select Hero (content widget 0): its properties drawer opens.
    fireEvent.click(screen.getByTestId("design-layout-widget-select-1-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-drawer")).toBeTruthy();
    });
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "content",
    );
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement)
        .value,
    ).toBe("Hero");

    // Clicking into the rename field must not bubble to the region
    // treeitem's onClick -> selectRegion, which clears the widget
    // selection and closes the drawer before the rename can commit.
    fireEvent.click(screen.getByTestId("design-layout-region-rename-input-1"));
    expect(screen.getByTestId("design-layout-drawer")).toBeTruthy();
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "content",
    );

    // The preserved selection also survives the rename commit itself and
    // follows the region to its new id.
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-1"), {
      target: { value: "mainContent" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "mainContent",
      );
    });
    expect(screen.getByTestId("design-layout-drawer")).toBeTruthy();
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "mainContent",
    );
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement)
        .value,
    ).toBe("Hero");
  });

  it("pastes a copied widget after rename + undo restores its region (#9570 round 2)", async () => {
    await openEditor();

    // Copy "Hero" (content widget 0); clipboard + selection point at content.
    fireEvent.click(screen.getByTestId("design-layout-widget-copy-1-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toContain(
        "copied",
      );
    });

    // Rename content -> mainContent, then undo the rename. Undo must remap
    // the clipboard source and the selection back to "content" by tree
    // path, otherwise Ctrl+V has no resolvable paste destination.
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-1"), {
      target: { value: "mainContent" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "mainContent",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "content",
      );
    });
    expect(screen.queryByTestId("design-layout-widget-1-2")).toBeNull();

    // Ctrl+V with no re-selection: paste resolves to the restored region.
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-widget-1-2")).toBeTruthy();
    });
  });

  it("reverses move-destination and widget-choice remaps on rename undo/redo (#9570 round 3)", async () => {
    await openEditor();

    // Choose "container" as the move destination for content widget 0,
    // then rename container -> outer (destination must follow)...
    const destinationSelect = screen.getByTestId(
      "design-layout-widget-move-region-1-0",
    ) as HTMLSelectElement;
    fireEvent.change(destinationSelect, { target: { value: "container" } });
    fireEvent.change(screen.getByTestId("design-layout-region-rename-input-0"), {
      target: { value: "outer" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-rename-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-0").textContent).toBe(
        "outer",
      );
    });
    expect(destinationSelect.value).toBe("outer");

    // ...undo must reverse the destination back to "container" (not leave
    // the select blank/stale pointing at the nonexistent "outer")...
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-0").textContent).toBe(
        "container",
      );
    });
    expect(destinationSelect.value).toBe("container");

    // ...and redo re-applies the forward remap.
    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-0").textContent).toBe(
        "outer",
      );
    });
    expect(destinationSelect.value).toBe("outer");
  });

  it("does not retarget the clipboard to a sibling on deletion redo (#9570 round 3)", async () => {
    await openEditor();

    // Sibling region1 under container, then copy Hero from content
    // (clipboard source = content).
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-widget-copy-1-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toContain(
        "copied",
      );
    });

    // Delete content (region1 slides into content's old path), undo the
    // deletion, then redo it. The redo is a structural deletion, not a
    // rename: the clipboard source must stay "content" (absent), so
    // Ctrl+V is a no-op instead of pasting into region1.
    fireEvent.click(screen.getByTestId("design-layout-region-remove-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "content",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });

    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    expect(screen.queryByTestId("design-layout-widget-1-0")).toBeNull();
  });

  it("moves a widget to another region via the keyboard destination control (#8964 round 3)", async () => {
    await openEditor();

    // Destination region (flat index 2) under "container".
    fireEvent.click(screen.getByTestId("design-layout-region-add-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // "Hero" is content widget 0 (flat region 1); the move button stays
    // disabled until a destination region is chosen.
    const moveBtn = screen.getByTestId(
      "design-layout-widget-move-to-region-1-0",
    ) as HTMLButtonElement;
    expect(moveBtn.disabled).toBe(true);
    fireEvent.change(
      screen.getByTestId("design-layout-widget-move-region-1-0"),
      { target: { value: "region1" } },
    );
    expect(moveBtn.disabled).toBe(false);
    fireEvent.click(moveBtn);

    // Widget now lives in region1 (flat 2), preserving definition/name/id;
    // content keeps only "Sidebar".
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-widget-2-0")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-layout-widget-def-label-2-0").textContent,
    ).toContain("percWidgetOne");
    expect(screen.queryByTestId("design-layout-widget-1-1")).toBeNull();
    expect(
      screen.getByTestId("design-layout-widget-def-label-1-0").textContent,
    ).toContain("percWidgetTwo");
    // Announced via the role=status notice.
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_MOVED_TO_REGION.replace("{0}", "Hero").replace(
        "{1}",
        "region1",
      ),
    );

    // Post-move focus restoration (#9543) must not clear the moved
    // widget's selection: the properties drawer stays open on the moved
    // widget in its new region, so the copy/duplicate/paste shortcuts
    // keep acting on it instead of silently doing nothing.
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "region1",
    );
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement)
        .value,
    ).toBe("Hero");

    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toBe(
        DESIGN_MSG.LAYOUT_WIDGET_COPIED.replace("{0}", "Hero"),
      );
    });

    fireEvent.keyDown(document.body, { key: "d", ctrlKey: true });
    await waitFor(() => {
      expect(
        screen.queryAllByTestId(/^design-layout-widget-def-label-2-/),
      ).toHaveLength(2);
    });
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_DUPLICATED.replace("{0}", "Hero"),
    );

    // Paste still resolves to the moved widget's (new) region.
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(
        screen.queryAllByTestId(/^design-layout-widget-def-label-2-/),
      ).toHaveLength(3);
    });
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_PASTED.replace("{0}", "Hero").replace(
        "{1}",
        "region1",
      ),
    );

    const saveBtn = screen.getByTestId("design-layout-save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    expect(
      saved.regionWidgets
        .find((r: { regionId: string }) => r.regionId === "content")
        ?.widgets.map((w: { definitionId: string }) => w.definitionId),
    ).toEqual(["percWidgetTwo"]);
    const moved = saved.regionWidgets.find(
      (r: { regionId: string }) => r.regionId === "region1",
    )?.widgets?.[0];
    expect(moved?.id).toBe("957627309");
    expect(moved?.name).toBe("Hero");
    expect(moved?.definitionId).toBe("percWidgetOne");
    expect(moved?.properties).toEqual([
      { name: "title", valueJson: '{"text":"Hello"}' },
      { name: "count", valueJson: "3" },
    ]);
  });

  it("duplicates a widget via its keyboard-accessible button, announced in the notice (#9370)", async () => {
    await openEditor();

    // "Hero" is content widget 0 (flat region 1); content starts as
    // [Hero, Sidebar]. The duplicate button carries both the visible
    // "Duplicate widget" text and an accessible name with the widget name.
    const duplicateBtn = screen.getByTestId(
      "design-layout-widget-duplicate-1-0",
    ) as HTMLButtonElement;
    expect(duplicateBtn.disabled).toBe(false);
    expect(duplicateBtn.getAttribute("aria-label")).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_DUPLICATE_ARIA.replace("{0}", "Hero"),
    );
    fireEvent.click(duplicateBtn);

    // Copy lands immediately after the source with the same definition,
    // a fresh id, and a uniquified name; announced via role=status notice.
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-widget-def-label-1-1").textContent,
      ).toContain("percWidgetOne");
    });
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_DUPLICATED.replace("{0}", "Hero"),
    );
    const saveBtn = screen.getByTestId("design-layout-save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    const contentWidgets =
      saved.regionWidgets.find(
        (r: { regionId: string }) => r.regionId === "content",
      )?.widgets ?? [];
    expect(contentWidgets.map((w: { name: string }) => w.name)).toEqual([
      "Hero",
      "Hero 2",
      "Sidebar",
    ]);
    expect(contentWidgets[1].id).not.toBe("957627309");
    expect(contentWidgets[1].definitionId).toBe("percWidgetOne");
  });

  it("restores focus to the duplicated widget after duplicate (#9572)", async () => {
    await openEditor();
    const duplicateBtn = screen.getByTestId(
      "design-layout-widget-duplicate-1-0",
    ) as HTMLButtonElement;
    act(() => duplicateBtn.focus());
    expect(document.activeElement).toBe(duplicateBtn);
    fireEvent.click(duplicateBtn);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-widget-select-1-1")).toBeTruthy();
    });
    // Focus lands on the copy's select control — never document.body.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("design-layout-widget-select-1-1"),
      );
    });
    expect(
      screen.getByTestId("design-layout-widget-def-label-1-1").textContent,
    ).toContain("percWidgetOne");
  });

  it("restores focus to the moved widget after move down and move up (#9572)", async () => {
    await openEditor();
    const downBtn = screen.getByTestId(
      "design-layout-widget-down-1-0",
    ) as HTMLButtonElement;
    act(() => downBtn.focus());
    fireEvent.click(downBtn);
    // Hero moved from index 0 to 1; focus follows it there.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("design-layout-widget-select-1-1"),
      );
    });
    expect(
      screen.getByTestId("design-layout-widget-def-label-1-1").textContent,
    ).toContain("percWidgetOne");

    const upBtn = screen.getByTestId(
      "design-layout-widget-up-1-1",
    ) as HTMLButtonElement;
    act(() => upBtn.focus());
    fireEvent.click(upBtn);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("design-layout-widget-select-1-0"),
      );
    });
    expect(
      screen.getByTestId("design-layout-widget-def-label-1-0").textContent,
    ).toContain("percWidgetOne");
  });

  it("restores focus to the adjacent widget on remove, and to the region treeitem when the region empties (#9572)", async () => {
    await openEditor();
    // Remove the last widget first: focus falls to the new last widget.
    const removeLastBtn = screen.getByTestId(
      "design-layout-widget-remove-1-1",
    ) as HTMLButtonElement;
    act(() => removeLastBtn.focus());
    fireEvent.click(removeLastBtn);
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("design-layout-widget-select-1-0"),
      );
    });
    expect(
      screen.getByTestId("design-layout-widget-def-label-1-0").textContent,
    ).toContain("percWidgetOne");

    // Remove the region's final widget: focus lands on the region
    // treeitem (data-region-id="content"), which becomes the selection.
    const removeOnlyBtn = screen.getByTestId(
      "design-layout-widget-remove-1-0",
    ) as HTMLButtonElement;
    act(() => removeOnlyBtn.focus());
    fireEvent.click(removeOnlyBtn);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-widgets-empty-1")).toBeTruthy();
    });
    const regionItem = screen.getByTestId("design-layout-region-1");
    await waitFor(() => {
      expect(document.activeElement).toBe(regionItem);
    });
    expect((document.activeElement as HTMLElement).dataset.regionId).toBe(
      "content",
    );
    expect(regionItem.getAttribute("aria-selected")).toBe("true");
  });

  it("copies and pastes a widget via its tree buttons onto undo/redo history (#9489)", async () => {
    await openEditor();
    const defLabels = () =>
      screen.queryAllByTestId(/^design-layout-widget-def-label-1-/);
    expect(defLabels()).toHaveLength(2);

    const copyBtn = screen.getByTestId(
      "design-layout-widget-copy-1-0",
    ) as HTMLButtonElement;
    expect(copyBtn.disabled).toBe(false);
    expect(copyBtn.getAttribute("aria-label")).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_COPY_ARIA.replace("{0}", "Hero"),
    );
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toBe(
        DESIGN_MSG.LAYOUT_WIDGET_COPIED.replace("{0}", "Hero"),
      );
    });

    const pasteBtn = screen.getByTestId(
      "design-layout-widget-paste-1-0",
    ) as HTMLButtonElement;
    expect(pasteBtn.disabled).toBe(false);
    fireEvent.click(pasteBtn);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-widget-def-label-1-2").textContent,
      ).toContain("percWidgetOne");
    });
    expect(
      (
        screen.getByTestId(
          "design-layout-widget-name-1-2",
        ) as HTMLInputElement
      ).value,
    ).toBe("Hero 2");
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_PASTED.replace("{0}", "Hero").replace(
        "{1}",
        "content",
      ),
    );

    // Paste is a single undoable LayoutHistory step.
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(defLabels()).toHaveLength(2);
    });
    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(defLabels()).toHaveLength(3);
    });
  });

  it("pastes a copied widget into another region from that region's Paste button (#9489)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-widget-copy-1-0"));
    const pasteRegionBtn = screen.getByTestId(
      "design-layout-widget-paste-region-0",
    ) as HTMLButtonElement;
    expect(pasteRegionBtn.disabled).toBe(false);
    // Focusing the button bubbles focus into the region treeitem; that must
    // not re-select the region and close the selected widget's drawer.
    fireEvent.focus(pasteRegionBtn);
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "content",
    );
    fireEvent.click(pasteRegionBtn);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-widget-def-label-0-0").textContent,
      ).toContain("percWidgetOne");
    });
    expect(
      (screen.getByTestId("design-layout-widget-name-0-0") as HTMLInputElement)
        .value,
    ).toBe("Hero 2");
    // The pasted widget stays selected (its drawer is open) even though the
    // click originated inside the region treeitem.
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "container",
    );
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_PASTED.replace("{0}", "Hero").replace(
        "{1}",
        "container",
      ),
    );
    // Source region keeps its two widgets.
    expect(
      screen.queryAllByTestId(/^design-layout-widget-def-label-1-/),
    ).toHaveLength(2);
  });

  it("supports Ctrl/Cmd+C, V, D shortcuts on the selected widget and guards text fields (#9489)", async () => {
    await openEditor();
    const contentLabels = () =>
      screen.queryAllByTestId(/^design-layout-widget-def-label-1-/);
    expect(contentLabels()).toHaveLength(2);

    // No widget selected: copy/paste chords do nothing and stay native.
    fireEvent.click(screen.getByTestId("design-layout-region-select-1"));
    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    expect(screen.queryByTestId("design-layout-notice")).toBeNull();
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    expect(contentLabels()).toHaveLength(2);

    // Select Hero, copy, paste into its region, then duplicate the copy.
    fireEvent.click(screen.getByTestId("design-layout-widget-select-1-0"));
    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toBe(
        DESIGN_MSG.LAYOUT_WIDGET_COPIED.replace("{0}", "Hero"),
      );
    });
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(3);
    });
    fireEvent.keyDown(document.body, { key: "d", metaKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(4);
    });

    // Undo/redo still work from the chord path.
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(3);
    });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true, shiftKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(4);
    });

    // Inside a text field the chords keep their native meaning: no paste,
    // no duplicate, and no layout change.
    const nameInput = screen.getByTestId(
      "design-layout-widget-name-1-0",
    ) as HTMLInputElement;
    nameInput.focus();
    const before = contentLabels().length;
    fireEvent.keyDown(nameInput, { key: "v", ctrlKey: true });
    fireEvent.keyDown(nameInput, { key: "d", ctrlKey: true });
    fireEvent.keyDown(nameInput, { key: "c", ctrlKey: true });
    expect(contentLabels()).toHaveLength(before);
  });

  it("suspends widget shortcuts while the discard-confirmation modal is open (#9489)", async () => {
    await openEditor();
    const contentLabels = () =>
      screen.queryAllByTestId(/^design-layout-widget-def-label-1-/);
    expect(contentLabels()).toHaveLength(2);

    // Select Hero, copy it (so paste can act), then duplicate once so the
    // layout is dirty and Back opens the discard confirmation.
    fireEvent.click(screen.getByTestId("design-layout-widget-select-1-0"));
    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toBe(
        DESIGN_MSG.LAYOUT_WIDGET_COPIED.replace("{0}", "Hero"),
      );
    });
    fireEvent.keyDown(document.body, { key: "d", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(3);
    });
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();

    // Open the discard confirmation; initial focus is on Cancel.
    fireEvent.click(screen.getByTestId("design-layout-back"));
    await screen.findByTestId("design-layout-confirm");
    const cancelBtn = screen.getByTestId("design-layout-confirm-cancel");
    expect(cancelBtn).toHaveFocus();

    // While the modal is open, Ctrl+D / Ctrl+V / Ctrl+Z fired at the
    // focused Cancel button must not mutate the layout behind the modal.
    fireEvent.keyDown(cancelBtn, { key: "d", ctrlKey: true });
    fireEvent.keyDown(cancelBtn, { key: "v", ctrlKey: true });
    fireEvent.keyDown(cancelBtn, { key: "z", ctrlKey: true });
    expect(contentLabels()).toHaveLength(3);
    expect(screen.getByTestId("design-layout-confirm")).toBeTruthy();
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_DUPLICATED.replace("{0}", "Hero"),
    );

    // Cancel closes the modal and keeps the pre-modal layout untouched.
    fireEvent.click(cancelBtn);
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
    });
    expect(contentLabels()).toHaveLength(3);
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();

    // Shortcuts are live again after the modal closes.
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(4);
    });
    fireEvent.keyDown(document.body, { key: "d", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(5);
    });
  });

  it("renders a selected-widget Duplicate/Copy/Paste toolbar on the canvas (#9489)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-canvas-widget-1-0"));
    expect(
      screen.getByTestId("design-layout-canvas-widget-toolbar-1"),
    ).toBeTruthy();
    const pasteBtn = screen.getByTestId(
      "design-layout-canvas-widget-paste-1-0",
    ) as HTMLButtonElement;
    expect(pasteBtn.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("design-layout-canvas-widget-copy-1-0"));
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-canvas-widget-paste-1-0",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("design-layout-canvas-widget-paste-1-0"));
    await waitFor(() => {
      expect(
        screen.queryAllByTestId(/^design-layout-widget-def-label-1-/),
      ).toHaveLength(3);
    });
    fireEvent.click(
      screen.getByTestId("design-layout-canvas-widget-duplicate-1-2"),
    );
    await waitFor(() => {
      expect(
        screen.queryAllByTestId(/^design-layout-widget-def-label-1-/),
      ).toHaveLength(4);
    });
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_DUPLICATED.replace("{0}", "Hero 2"),
    );
  });

  it("clears a stale widget selection when a region is selected so Ctrl+V targets that region (#9489)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-widget-select-1-0"));
    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    // Select the empty container region on the canvas: widget selection and
    // the properties drawer must clear, and paste resolves to container.
    fireEvent.click(screen.getByTestId("design-layout-canvas-region-select-0"));
    expect(screen.queryByTestId("design-layout-drawer")).toBeNull();
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-widget-def-label-0-0").textContent,
      ).toContain("percWidgetOne");
    });
    expect(screen.getByTestId("design-layout-notice").textContent).toBe(
      DESIGN_MSG.LAYOUT_WIDGET_PASTED.replace("{0}", "Hero").replace(
        "{1}",
        "container",
      ),
    );
    expect(
      screen.queryAllByTestId(/^design-layout-widget-def-label-1-/),
    ).toHaveLength(2);
  });

  it("blocks invalid layout with inline region/widget errors and preserves edits", async () => {
    await openEditor();

    // Duplicate widget name ("Sidebar" already used in content region).
    fireEvent.change(screen.getByTestId("design-layout-widget-name-1-0"), {
      target: { value: "Sidebar" },
    });
    // Invalid JSON property value.
    fireEvent.change(screen.getByTestId("design-layout-widget-prop-value-1-0-0"), {
      target: { value: "{oops" },
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));

    await waitFor(() => {
      expect(screen.getByTestId("design-layout-validation")).toBeTruthy();
    });
    expect(screen.getByTestId("design-layout-validation").textContent).toContain(
      "Widget name 'Sidebar' is already in use.",
    );
    expect(screen.getByTestId("design-layout-validation").textContent).toContain(
      "must be valid JSON",
    );
    expect(
      screen.getByTestId("design-layout-widget-error-1-0").textContent,
    ).toContain("must be valid JSON");
    expect(savePageTemplateLayout).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("design-layout-widget-name-1-0") as HTMLInputElement)
        .value,
    ).toBe("Sidebar");
    expect(
      (
        screen.getByTestId(
          "design-layout-widget-prop-value-1-0-0",
        ) as HTMLInputElement
      ).value,
    ).toBe("{oops");
  });

  it("surfaces save failures and keeps unsaved edits", async () => {
    savePageTemplateLayout.mockRejectedValue({
      status: 500,
      statusText: "Server Error",
      body: { message: "Template save failed" },
    });
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-error").textContent).toContain(
        "Template save failed",
      );
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
    expect(screen.queryByTestId("design-layout-notice")).toBeNull();
  });

  it("disables editing for read-only templates", async () => {
    loadPageTemplateLayout.mockImplementation(async () => ({
      ...freshLayout(),
      readOnly: true,
    }));
    await openEditor();
    expect(screen.getByTestId("design-layout-readonly").textContent).toBe(
      DESIGN_MSG.LAYOUT_READONLY_NOTICE,
    );
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByTestId("design-layout-region-cssclass-0") as HTMLInputElement
      ).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("previews theme/CSS/regions live and switches responsive viewports (#8965)", async () => {
    await openEditor();

    const frame = screen.getByTestId("design-layout-style-preview-frame");
    expect(frame.getAttribute("data-viewport")).toBe("desktop");
    expect(frame.getAttribute("data-viewport-width")).toBe("1280");
    expect(frame.getAttribute("data-theme")).toBe("perc-default");
    // The selected theme's catalog stylesheet is loaded in the preview.
    expect(frame.getAttribute("data-theme-stylesheet-href")).toBe(
      "/web_resources/themes/perc-default/perc-default.css",
    );
    const previewDoc = (): string =>
      screen
        .getByTestId("design-layout-style-preview-iframe")
        .getAttribute("srcdoc") ?? "";
    expect(previewDoc()).toContain(".sample { color: red; }");
    expect(previewDoc()).toContain("theme-perc-default");
    expect(previewDoc()).toContain('data-region-id="container"');
    // Preview markup/CSS stay inside the iframe document.
    expect(screen.queryByTestId("design-layout-style-preview-css")).toBeNull();
    expect(
      screen.queryByTestId("design-layout-style-preview-region-0"),
    ).toBeNull();

    // CSS override edits flow into the live preview immediately.
    fireEvent.change(screen.getByTestId("design-layout-css-override"), {
      target: { value: ".qa-live { margin: 0; }" },
    });
    expect(previewDoc()).toContain(".qa-live { margin: 0; }");

    // Region CSS class edits flow into the preview frame region sketch.
    fireEvent.change(screen.getByTestId("design-layout-region-cssclass-0"), {
      target: { value: "container-updated" },
    });
    expect(previewDoc()).toContain(
      'class="perc-preview-region perc-region container-updated"',
    );

    // Viewport switcher: desktop -> mobile -> custom width.
    fireEvent.click(screen.getByTestId("design-layout-style-preview-viewport-mobile"));
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport")).toBe("mobile");
      expect(frame.getAttribute("data-viewport-width")).toBe("375");
    });
    fireEvent.click(screen.getByTestId("design-layout-style-preview-viewport-custom"));
    fireEvent.change(
      screen.getByTestId("design-layout-style-preview-viewport-custom-width"),
      { target: { value: "900" } },
    );
    await waitFor(() => {
      expect(frame.getAttribute("data-viewport-width")).toBe("900");
    });

    // Theme preview toggle drops the theme class and stylesheet link.
    fireEvent.click(
      screen.getByTestId("design-layout-style-preview-theme-toggle"),
    );
    await waitFor(() => {
      expect(frame.getAttribute("data-theme-preview")).toBe("off");
      expect(frame.getAttribute("data-theme")).toBe("");
      expect(frame.getAttribute("data-theme-stylesheet-href")).toBe("");
      expect(previewDoc()).not.toContain("theme-perc-default");
      expect(previewDoc()).not.toContain("data-perc-preview-theme");
    });
    // Preview interactions alone must not dirty the layout or enable Save
    // beyond the CSS/region edits already made above.
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("edits per-region theme CSS with live sanitized preview and cache lifecycle (#9801)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-panel")).toBeTruthy();
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    expect(prepareRegionCssForEdit).toHaveBeenCalledWith(
      "perc-default",
      "sample.layout",
    );
    expect(getRegionCss).toHaveBeenCalledWith(
      "perc-default",
      "sample.layout",
      "container",
      "container",
    );
    const previewDoc = (): string =>
      screen
        .getByTestId("design-layout-style-preview-iframe")
        .getAttribute("srcdoc") ?? "";
    await waitFor(() => {
      expect(previewDoc()).toContain("#container.perc-region");
    });
    expect(previewDoc()).toContain("color: red;");
    // Region CSS precedes the template CSS override, matching production
    // cascade order (#9801 Codex P2).
    expect(previewDoc().indexOf("#container.perc-region")).toBeLessThan(
      previewDoc().indexOf(".sample { color: red; }"),
    );

    fireEvent.click(screen.getByTestId("design-layout-region-css-prop-add"));
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-name-1"), {
      target: { value: "background-color" },
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-1"), {
      target: { value: "blue" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    await waitFor(() => {
      expect(previewDoc()).toContain("background-color: blue;");
    });

    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(saveRegionCss).toHaveBeenCalledWith(
        "perc-default",
        "sample.layout",
        {
          outerRegionName: "container",
          regionName: "container",
          properties: [
            { name: "color", value: "red" },
            { name: "background-color", value: "blue" },
          ],
        },
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-merge"));
    await waitFor(() => {
      expect(mergeRegionCss).toHaveBeenCalledWith(
        "perc-default",
        "1-101-7",
        [],
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-clear-cache"));
    await waitFor(() => {
      expect(clearRegionCssCache).toHaveBeenCalledWith(
        "perc-default",
        "sample.layout",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-css-panel")).toBeNull();
    });
  });

  it("reopening the region CSS panel keeps the prepared cache session (#9801 Codex P2)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(saveRegionCss).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-css-panel")).toBeNull();
    });
    getRegionCss.mockResolvedValue({
      outerRegionName: "container",
      regionName: "container",
      properties: [{ name: "color", value: "green" }],
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-value-0"),
      ).toHaveValue("green");
    });
    expect(prepareRegionCssForEdit).toHaveBeenCalledTimes(1);
    expect(getRegionCss).toHaveBeenCalledTimes(2);
  });

  it("reloads region CSS after a successful layout save (#9801 Codex P2)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    expect(getRegionCss).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByTestId("design-layout-region-cssclass-0"), {
      target: { value: "renamed-class" },
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(getRegionCss).toHaveBeenCalledTimes(2);
    });
  });

  it("guards leaving the editor with unmerged staged region CSS (#9801 Codex P2)", async () => {
    let resolveClear: () => void = () => {};
    clearRegionCssCache.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveClear = resolve;
        }),
    );
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(saveRegionCss).toHaveBeenCalledTimes(1);
    });
    // The panel is clean after save; closing it keeps the staged cache change.
    fireEvent.click(screen.getByTestId("design-layout-region-css-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-css-panel")).toBeNull();
    });
    // Clearing the theme must not lose the staged key's cleanup target.
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("design-layout-back"));
    const dialog = await screen.findByTestId("design-layout-confirm");
    expect(dialog).toBeTruthy();
    // Cancel keeps the editor and its staged cache.
    fireEvent.click(screen.getByTestId("design-layout-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
    });
    expect(clearRegionCssCache).not.toHaveBeenCalled();
    expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    // Confirming discards the staged session cache and leaves.
    fireEvent.click(screen.getByTestId("design-layout-back"));
    await screen.findByTestId("design-layout-confirm");
    fireEvent.click(screen.getByTestId("design-layout-confirm-ok"));
    await waitFor(() => {
      expect(clearRegionCssCache).toHaveBeenCalledWith(
        "perc-default",
        "sample.layout",
      );
    });
    // Navigation waits until the session cache cleanup settles.
    expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    expect(screen.queryByTestId("design-layout-panel")).toBeNull();
    resolveClear();
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-panel")).toBeTruthy();
    });
  });

  it("blocks Back while a region CSS cache mutation is in flight (#9801 Codex P2)", async () => {
    let resolveDelete: () => void = () => {};
    deleteRegionCss.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-cssclass-0"), {
      target: { value: "busy-class" },
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-reset"));
    await waitFor(() => {
      expect(deleteRegionCss).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-back") as HTMLButtonElement).disabled,
      ).toBe(true);
    });
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("design-layout-back"));
    expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
    expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    resolveDelete();
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-back") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    // The completed reset is now staged and Back asks for confirmation.
    fireEvent.click(screen.getByTestId("design-layout-back"));
    await screen.findByTestId("design-layout-confirm");
  });

  it("guards leaving the editor while region CSS edits are unsaved (#9801)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-region-css-prop-value-0"), {
      target: { value: "green" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-css-dirty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-back"));
    await screen.findByTestId("design-layout-confirm");
    // Cancel keeps the editor and its unsaved region CSS edit.
    fireEvent.click(screen.getByTestId("design-layout-confirm-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-region-css-prop-value-0") as HTMLInputElement)
        .value,
    ).toBe("green");
  });

  it("returns to the list from the editor", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-back"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-panel")).toBeTruthy();
    });
    expect(listPageTemplates).toHaveBeenCalledTimes(2);
  });

  it("syncs canvas and tree selection/hover for regions and widgets (#8963 T005)", async () => {
    await openEditor();
    expect(screen.getByTestId("design-layout-canvas")).toBeTruthy();
    expect(screen.getByTestId("design-layout-canvas-region-0")).toBeTruthy();
    expect(screen.getByTestId("design-layout-canvas-region-1")).toBeTruthy();

    // Canvas -> tree: selecting a canvas region highlights its tree card.
    fireEvent.click(screen.getByTestId("design-layout-canvas-region-select-1"));
    expect(
      screen.getByTestId("design-layout-region-1").getAttribute("data-selected"),
    ).toBe("true");
    expect(
      screen
        .getByTestId("design-layout-canvas-region-1")
        .getAttribute("data-selected"),
    ).toBe("true");

    // Tree -> canvas: hovering a tree region highlights its canvas box.
    fireEvent.mouseEnter(screen.getByTestId("design-layout-region-0"));
    expect(
      screen.getByTestId("design-layout-canvas-region-0").getAttribute("data-hovered"),
    ).toBe("true");
    // Hover feedback is VISIBLE on the canvas (dashed outline), not only
    // the data-hovered attribute (#8964 round 2).
    expect(
      (
        screen.getByTestId(
          "design-layout-canvas-region-0",
        ) as HTMLElement
      ).style.outline,
    ).toContain("dashed");

    // Canvas nesting: leaving a child region restores its parent's hover.
    // (Emulate a real child->parent pointer move: mouseout whose
    // relatedTarget is still inside the parent canvas region.)
    fireEvent.mouseEnter(screen.getByTestId("design-layout-canvas-region-1"));
    expect(
      screen.getByTestId("design-layout-canvas-region-1").getAttribute("data-hovered"),
    ).toBe("true");
    fireEvent.mouseOut(screen.getByTestId("design-layout-canvas-region-1"), {
      relatedTarget: screen.getByTestId("design-layout-canvas-region-0"),
    });
    expect(
      screen.getByTestId("design-layout-canvas-region-0").getAttribute("data-hovered"),
    ).toBe("true");
    expect(
      screen.getByTestId("design-layout-canvas-region-1").getAttribute("data-hovered"),
    ).toBeNull();

    // Canvas -> tree: selecting a canvas widget highlights its tree card.
    fireEvent.click(screen.getByTestId("design-layout-canvas-widget-1-0"));
    expect(
      screen
        .getByTestId("design-layout-widget-1-0")
        .getAttribute("data-selected"),
    ).toBe("true");

    // Keyboard focus in a tree widget hovers the widget, not its region.
    fireEvent.focus(screen.getByTestId("design-layout-widget-select-1-0"));
    expect(
      screen
        .getByTestId("design-layout-canvas-widget-1-0")
        .getAttribute("data-hovered"),
    ).toBe("true");
    // The focused widget is also the selected one (solid border feedback);
    // hovering the unselected sibling tree widget shows the dashed canvas
    // outline on its chip.
    fireEvent.mouseEnter(screen.getByTestId("design-layout-widget-1-1"));
    expect(
      (
        screen.getByTestId(
          "design-layout-canvas-widget-1-1",
        ) as HTMLElement
      ).style.outline,
    ).toContain("dashed");
    expect(
      screen
        .getByTestId("design-layout-canvas-region-1")
        .getAttribute("data-hovered"),
    ).toBeNull();

    // Tree -> canvas: selecting a tree widget highlights its canvas chip.
    fireEvent.click(screen.getByTestId("design-layout-widget-select-1-1"));
    expect(
      screen
        .getByTestId("design-layout-canvas-widget-1-1")
        .getAttribute("data-selected"),
    ).toBe("true");
    expect(
      screen
        .getByTestId("design-layout-canvas-widget-1-1")
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // The tree widget itself keeps its selected highlight: the click must
    // not bubble to the region treeitem and overwrite the widget canvas
    // selection with the containing region (#8964 round 2).
    expect(
      screen
        .getByTestId("design-layout-widget-1-1")
        .getAttribute("data-selected"),
    ).toBe("true");
    expect(
      (
        screen.getByTestId(
          "design-layout-widget-select-1-1",
        ) as HTMLButtonElement
      ).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("does not restore stale focus after a no-op keyboard region mutation (#8964)", async () => {
    await openEditor();
    // Alt+ArrowUp on the first (only outer) region is a boundary no-op:
    // reorderRegion returns the same layout, so no focus target may queue.
    const container = screen.getByTestId("design-layout-region-0");
    container.focus();
    fireEvent.keyDown(container, { key: "ArrowUp", altKey: true });
    // Alt+ArrowRight with no previous sibling is likewise a no-op.
    fireEvent.keyDown(container, { key: "ArrowRight", altKey: true });

    // An unrelated layout commit (typing a widget name) must NOT yank focus
    // back to the stale queued treeitem.
    const nameInput = screen.getByTestId(
      "design-layout-widget-name-1-0",
    ) as HTMLInputElement;
    nameInput.focus();
    fireEvent.change(nameInput, { target: { value: "Hero Renamed" } });
    await waitFor(() => {
      expect(nameInput.value).toBe("Hero Renamed");
    });
    expect(document.activeElement).toBe(nameInput);
    expect(
      (document.activeElement as HTMLElement | null)?.dataset.regionId,
    ).toBeUndefined();
  });

  it("undoes and redoes layout edits from the toolbar (#8963 T006)", async () => {
    await openEditor();
    const undoBtn = screen.getByTestId("design-layout-undo") as HTMLButtonElement;
    const redoBtn = screen.getByTestId("design-layout-redo") as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
    expect(screen.getByTestId("design-layout-editor").getAttribute("data-dirty")).toBe(
      "true",
    );
    expect(undoBtn.disabled).toBe(false);

    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-default");
    });
    expect(screen.queryByTestId("design-layout-dirty")).toBeNull();
    expect(redoBtn.disabled).toBe(false);

    fireEvent.click(redoBtn);
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-alt");
    });
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
  });

  it("supports Ctrl+Z / Ctrl+Shift+Z keyboard undo and redo (#8963 T006)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-default");
    });
    fireEvent.keyDown(document.body, { key: "Z", ctrlKey: true, shiftKey: true });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-alt");
    });
  });

  it("guards Back navigation with the in-app confirm while edits are unsaved (#8963 T006, #9126)", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    try {
      await openEditor();
      fireEvent.change(screen.getByTestId("design-layout-theme"), {
        target: { value: "perc-alt" },
      });

      // Dirty Back opens the accessible in-app dialog instead of a native one.
      fireEvent.click(screen.getByTestId("design-layout-back"));
      const dialog = await screen.findByTestId("design-layout-confirm");
      expect(dialog).toHaveAttribute("role", "dialog");
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(screen.getByTestId("design-layout-confirm-body").textContent).toBe(
        "You have unsaved layout changes. Leave without saving?",
      );
      // Initial focus lands on Cancel so an accidental Enter cannot discard.
      expect(screen.getByTestId("design-layout-confirm-cancel")).toHaveFocus();

      // Cancelled confirm keeps the editor, its edits, and dirty state.
      fireEvent.click(screen.getByTestId("design-layout-confirm-cancel"));
      await waitFor(() => {
        expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
      });
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
      expect(screen.queryByTestId("design-layout-panel")).toBeNull();
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-alt");
      expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();

      // Escape also cancels and leaves the dirty editor in place.
      fireEvent.click(screen.getByTestId("design-layout-back"));
      await screen.findByTestId("design-layout-confirm");
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => {
        expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
      });
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-alt");
      expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();

      // Confirmed discard returns to the list.
      fireEvent.click(screen.getByTestId("design-layout-back"));
      await screen.findByTestId("design-layout-confirm");
      fireEvent.click(screen.getByTestId("design-layout-confirm-ok"));
      await waitFor(() => {
        expect(screen.getByTestId("design-layout-panel")).toBeTruthy();
      });
      expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
      expect(nativeConfirm).not.toHaveBeenCalled();
    } finally {
      nativeConfirm.mockRestore();
    }
  });

  it("jumps from a clean editor directly to metadata and back to the editor (#9663)", async () => {
    await openEditor();
    expect(screen.getByTestId("design-layout-editor-metadata")).toBeTruthy();
    expect(screen.getByTestId("design-layout-editor-sites")).toBeTruthy();

    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();
    });
    expect(loadPageTemplateHtmlMetadata).toHaveBeenCalledWith("1-101-7");

    // Clean metadata Back returns to the still-mounted editor.
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-default");
  });

  it("preserves unsaved layout edits across an editor-to-metadata jump (#9663)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();

    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();
    });
    // No discard confirmation is needed for the jump itself: the editor
    // is kept mounted behind the metadata panel, edits intact.
    expect(screen.queryByTestId("design-layout-confirm")).toBeNull();

    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
  });

  it("returns to the editor from the metadata panel Edit layout action and guards dirty metadata (#9803)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();
    });

    // Clean metadata: Edit layout returns straight to the still-mounted
    // editor with the unsaved layout edit intact.
    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();

    // Dirty metadata: Edit layout asks to discard before returning.
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-description")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-metadata-description"), {
      target: { value: "unsaved metadata description" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await screen.findByTestId("design-layout-metadata-confirm");
    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-cancel"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("design-layout-metadata-confirm"),
      ).toBeNull(),
    );
    expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();

    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await screen.findByTestId("design-layout-metadata-confirm");
    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-ok"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
  });

  it("reconciles saved metadata so a later layout save does not revert it (#9663)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });

    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-head")).toBeTruthy();
    });
    const headMarker = "qa-9663-saved-head";
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: headMarker },
    });
    // The server now serves the saved head in the template XML; the
    // editor's refresh reload (triggered by the metadata save) must
    // pick it up. Subsequent layout loads return the marked-up XML.
    loadPageTemplateLayout.mockImplementation(async () =>
      layoutApi.parsePageTemplateXml(
        SAMPLE_TEMPLATE_XML.replace("preserved-head", headMarker),
      ),
    );
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() => {
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalled();
      expect(
        screen.getByTestId("design-layout-metadata-notice"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    // Unsaved theme edit survives the reconciliation refresh.
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
    // Wait out the metadata-refresh reconciliation (save gate lifts).
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const savedLayout = savePageTemplateLayout.mock.calls[0]?.[0] as {
      theme: string;
      sourceXml: string;
    };
    expect(savedLayout.theme).toBe("perc-alt");
    // Regression (Codex P1): the layout save serializes from sourceXml,
    // so the reconciled source must carry the saved metadata head —
    // otherwise the stale preserved-head would silently revert it.
    expect(savedLayout.sourceXml).toContain(headMarker);
    expect(savedLayout.sourceXml).not.toContain("preserved-head");
  });

  it("reconciles a saved metadata description so a later layout save does not revert it (#9803)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-metadata-description"),
      ).toHaveValue("");
    });
    const descriptionMarker = "qa-9803 saved description";
    fireEvent.change(screen.getByTestId("design-layout-metadata-description"), {
      target: { value: descriptionMarker },
    });
    loadPageTemplateLayout.mockImplementation(async () =>
      layoutApi.parsePageTemplateXml(
        SAMPLE_TEMPLATE_XML.replace(
          "<description>Sample page template</description>",
          `<description>${descriptionMarker}</description>`,
        ),
      ),
    );
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() => {
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalledWith(
        expect.objectContaining({ description: descriptionMarker }),
      );
      expect(screen.getByTestId("design-layout-metadata-notice")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    // Unsaved layout edit survived the description reconciliation.
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");

    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const savedLayout = savePageTemplateLayout.mock.calls[0]?.[0] as {
      description: string;
      sourceXml: string;
    };
    expect(savedLayout.description).toBe(descriptionMarker);
    expect(savedLayout.sourceXml).toContain(
      `<description>${descriptionMarker}</description>`,
    );
    expect(savedLayout.sourceXml).not.toContain(
      "<description>Sample page template</description>",
    );
  });

  it("preserves edits made while a metadata refresh is in flight (#9663 round 2)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-head")).toBeTruthy();
    });
    const headMarker = "qa-9663-deferred-head";
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: headMarker },
    });
    // Defer the reconciliation reload so the user can return to the
    // editor and keep editing before it completes (Codex round 2 P1).
    let resolveRefresh: (() => void) | null = null;
    loadPageTemplateLayout.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = () =>
            resolve(
              layoutApi.parsePageTemplateXml(
                SAMPLE_TEMPLATE_XML.replace("preserved-head", headMarker),
              ),
            );
        }),
    );
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() => {
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    // Save stays disabled while reconciliation is pending, even dirty.
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    resolveRefresh?.();
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    // The in-flight edit survived the merge (functional update).
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");

    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const savedLayout = savePageTemplateLayout.mock.calls[0]?.[0] as {
      theme: string;
      sourceXml: string;
    };
    expect(savedLayout.theme).toBe("perc-alt");
    expect(savedLayout.sourceXml).toContain(headMarker);
  });

  it("blocks layout save when metadata refresh fails and recovers on retry (#9663 round 2)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-head")).toBeTruthy();
    });
    const headMarker = "qa-9663-retry-head";
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: headMarker },
    });
    // The reconciliation reload after this save fails once.
    loadPageTemplateLayout.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() => {
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalled();
    });
    loadPageTemplateLayout.mockImplementation(async () =>
      layoutApi.parsePageTemplateXml(
        SAMPLE_TEMPLATE_XML.replace("preserved-head", headMarker),
      ),
    );

    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-metadata-refresh-error"),
      ).toBeTruthy();
    });
    // Fail-closed: neither save nor export may serialize stale XML.
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("design-layout-export") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(savePageTemplateLayout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("design-layout-metadata-refresh-retry"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("design-layout-metadata-refresh-error"),
      ).toBeNull();
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");

    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const savedLayout = savePageTemplateLayout.mock.calls[0]?.[0] as {
      theme: string;
      sourceXml: string;
    };
    expect(savedLayout.theme).toBe("perc-alt");
    expect(savedLayout.sourceXml).toContain(headMarker);
  });

  it("suspends editor shortcuts while metadata/sites foreground is open (#9663 round 2)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });

    // Metadata foreground: Ctrl+Z on its (non-editable) Back button
    // must not undo the background editor.
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();
    });
    (
      screen.getByTestId("design-layout-metadata-back") as HTMLElement
    ).focus();
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");

    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
    });

    // Sites foreground: same suspension behind the dialog.
    fireEvent.click(screen.getByTestId("design-layout-editor-sites"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-sites-dialog")).toBeTruthy();
    });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
    fireEvent.click(screen.getByTestId("design-layout-sites-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
    });

    // Foreground closed: shortcuts are live again and undo applies.
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement)
          .value,
      ).toBe("perc-default");
    });
  });

  it("blocks save/export while a metadata save is pending (#9663 round 3)", async () => {
    const editorWithPending = (pending: boolean) => (
      <PageTemplateLayoutEditor
        idOrName="1-101-7"
        onBack={() => {}}
        metadataSavePending={pending}
      />
    );
    const { rerender } = render(editorWithPending(true));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-theme")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("design-layout-export") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    rerender(editorWithPending(false));
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("prevents leaving metadata while its save is in flight (#9663 round 3)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    fireEvent.click(screen.getByTestId("design-layout-editor-metadata"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-metadata-head")).toBeTruthy();
    });
    const headMarker = "qa-9663-inflight-head";
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: headMarker },
    });
    loadPageTemplateLayout.mockImplementation(async () =>
      layoutApi.parsePageTemplateXml(
        SAMPLE_TEMPLATE_XML.replace("preserved-head", headMarker),
      ),
    );
    let resolveSave: (() => void) | null = null;
    savePageTemplateHtmlMetadata.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = () => resolve(undefined);
        }),
    );
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-metadata-back",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });
    // Leaving mid-save is prevented (disabled Back + busy guard), so
    // the editor behind cannot be restored with an enabled Save
    // while the metadata POST is still in flight.
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();

    resolveSave?.();
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-metadata-notice"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-metadata-panel")).toBeNull();
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const savedLayout = savePageTemplateLayout.mock.calls[0]?.[0] as {
      theme: string;
      sourceXml: string;
    };
    expect(savedLayout.theme).toBe("perc-alt");
    expect(savedLayout.sourceXml).toContain(headMarker);
  });

  it("disables the metadata jump while a layout save is pending (#9663 round 4)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    let resolveLayoutSave: (() => void) | null = null;
    savePageTemplateLayout.mockImplementationOnce(
      (layout: unknown) =>
        new Promise((resolve) => {
          resolveLayoutSave = () => resolve(layout);
        }),
    );
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-editor-metadata",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    resolveLayoutSave?.();
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-editor-metadata",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
  });

  it("re-reconciles after a layout save that raced a metadata refresh (#9663 round 4)", async () => {
    const headMarker = "qa-9663-r4-head";
    const editorWithKey = (key: number) => (
      <PageTemplateLayoutEditor
        idOrName="1-101-7"
        onBack={() => {}}
        metadataRefreshKey={key}
      />
    );
    const { rerender } = render(editorWithKey(0));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-theme")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });

    let resolveLayoutSave: (() => void) | null = null;
    savePageTemplateLayout.mockImplementationOnce(
      (layout: unknown) =>
        new Promise((resolve) => {
          resolveLayoutSave = () => resolve(layout);
        }),
    );
    fireEvent.click(screen.getByTestId("design-layout-save"));

    // A metadata refresh lands while the layout save is in flight
    // (server-side metadata is now the marked-up XML).
    loadPageTemplateLayout.mockImplementation(async () =>
      layoutApi.parsePageTemplateXml(
        SAMPLE_TEMPLATE_XML.replace("preserved-head", headMarker),
      ),
    );
    rerender(editorWithKey(1));
    resolveLayoutSave?.();

    // The stale save response must not win: the editor re-reconciles,
    // so a subsequent export serializes the refreshed sourceXml.
    await waitFor(() => {
      fireEvent.click(screen.getByTestId("design-layout-export"));
      const calls = downloadPageTemplateXml.mock.calls;
      const lastLayout = calls[calls.length - 1]?.[0] as
        | { sourceXml: string }
        | undefined;
      expect(lastLayout?.sourceXml).toContain(headMarker);
    });
  });

  it("disables the metadata jump until the initial layout load settles (#9663 round 5)", async () => {
    let resolveThemes: (() => void) | null = null;
    listLayoutThemes.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveThemes = () => resolve([]);
        }),
    );
    render(
      <PageTemplateLayoutEditor
        idOrName="1-101-7"
        onBack={() => {}}
        onOpenMetadata={() => {}}
      />,
    );
    // Initialization (layout + themes + widgets) has not settled:
    // a metadata save now would reconcile into a null layout and be
    // overwritten when the initial load installs its stale XML.
    expect(
      (
        screen.getByTestId(
          "design-layout-editor-metadata",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    resolveThemes?.();
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-editor-metadata",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-theme")).toBeTruthy();
    });
  });

  it("preserves unsaved layout edits across editor-to-sites assignment (#9663)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });

    fireEvent.click(screen.getByTestId("design-layout-editor-sites"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-sites-dialog")).toBeTruthy();
      expect(listPageTemplateSiteIds).toHaveBeenCalledWith("1-101-7");
    });
    // The editor stays mounted behind the dialog — no discard confirm.
    expect(screen.queryByTestId("design-layout-confirm")).toBeNull();
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-site-0") as HTMLInputElement)
          .checked,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("design-layout-site-1"));
    fireEvent.click(screen.getByTestId("design-layout-sites-save"));
    await waitFor(() => {
      expect(assignPageTemplateToSites).toHaveBeenCalledWith(
        "1-101-7",
        "sample.layout",
        ["Demo", "Other"],
      );
      expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
    });
    expect(screen.getByTestId("design-layout-editor-sites-notice")).toBeTruthy();
    expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("perc-alt");
    expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
  });

  it("disables the editor Sites action for a read-only template (#9663)", async () => {
    listPageTemplates.mockReset().mockResolvedValue([
      {
        id: "1-101-7",
        name: "sample.layout",
        label: "Sample Layout",
        description: "Sample page template",
        readOnly: true,
      },
    ]);
    loadPageTemplateLayout.mockImplementation(async () => ({
      ...freshLayout(),
      readOnly: true,
    }));
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-open-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-layout-open-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    });
    const sitesButton = screen.getByTestId(
      "design-layout-editor-sites",
    ) as HTMLButtonElement;
    expect(sitesButton.disabled).toBe(true);
    fireEvent.click(sitesButton);
    expect(listPageTemplateSites).not.toHaveBeenCalled();
    expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
    // Metadata stays reachable for read-only templates (list parity).
    expect(
      (screen.getByTestId(
        "design-layout-editor-metadata",
      ) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("warns on tab close while edits are unsaved (#8963 T006)", async () => {
    await openEditor();
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-alt" },
    });
    const event = new Event("beforeunload");
    const preventDefault = vi.fn();
    (event as unknown as { preventDefault: () => void }).preventDefault =
      preventDefault;
    window.dispatchEvent(event);
    expect(preventDefault).toHaveBeenCalled();
  });

  it("shows empty and error states for page-template list", async () => {
    listPageTemplates.mockResolvedValueOnce([]);
    const first = render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-empty")).toBeTruthy();
    });
    first.unmount();

    listPageTemplates.mockRejectedValueOnce({
      status: 500,
      statusText: "Error",
      body: { message: "catalog down" },
    });
    render(<PageTemplateLayoutPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-list-error").textContent).toContain(
        "catalog down",
      );
    });
  });

  it("manages themes from the Theme and CSS section and keeps the select in sync (#9822)", async () => {
    await openEditor();
    expect(screen.queryByTestId("design-theme-panel")).toBeNull();
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-panel")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-row-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-theme-name-0").textContent).toBe(
      "perc-default",
    );
    expect(screen.getByTestId("design-theme-current-0")).toBeTruthy();
    expect(screen.getByTestId("design-theme-custom-style-0").textContent).toContain(
      "Body text 1",
    );

    // Read-only CSS view loads the theme CSS through the panel.
    fireEvent.click(screen.getByTestId("design-theme-view-css-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-css-view").textContent).toBe(
        "body { color: red; }",
      );
    });
    expect(loadThemeCss).toHaveBeenCalledWith("perc-default");

    // Creating a theme refreshes the editor's theme select options.
    listThemes.mockResolvedValueOnce([
      { name: "perc-default", cssFilePath: "perc-default/perc.css" },
      { name: "perc-alt" },
      { name: "qa-new" },
    ]);
    createTheme.mockResolvedValueOnce({ name: "qa-new" });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(createTheme).toHaveBeenCalledWith("qa-new", undefined);
    });
    await waitFor(() => {
      const options = Array.from(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement)
          .options,
      ).map((option) => option.value);
      expect(options).toContain("qa-new");
    });

    // Deleting the layout's selected theme clears the editor selection.
    listThemes.mockResolvedValueOnce([
      { name: "perc-alt" },
      { name: "qa-new" },
    ]);
    fireEvent.click(screen.getByTestId("design-theme-delete-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-default");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("");
    });
    expect(screen.getByTestId("design-theme-panel")).toBeTruthy();
  });

  it("locks the theme panel toggle while a theme mutation is pending (#9822)", async () => {
    let resolveCreate: ((value: unknown) => void) | undefined;
    createTheme.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-theme-manage-open",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });
    // Clicking the disabled toggle cannot unmount the panel mid-mutation.
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    expect(screen.getByTestId("design-theme-panel")).toBeTruthy();

    await act(async () => {
      resolveCreate?.({ name: "qa-new" });
    });
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-theme-manage-open",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    expect(screen.getByTestId("design-theme-panel")).toBeTruthy();
  });

  it("blocks layout saves while a theme mutation is pending (#9822)", async () => {
    let resolveCreate: ((value: unknown) => void) | undefined;
    createTheme.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    await openEditor();
    // Dirty the layout so Save would otherwise be enabled.
    fireEvent.change(screen.getByTestId("design-layout-css-override"), {
      target: { value: ".qa { color: blue; }" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));
    expect(savePageTemplateLayout).not.toHaveBeenCalled();

    await act(async () => {
      resolveCreate?.({ name: "qa-new" });
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-save") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it("suspends layout shortcuts while the theme delete confirmation is open (#9822)", async () => {
    await openEditor();
    const contentLabels = () =>
      screen.queryAllByTestId(/^design-layout-widget-def-label-1-/);
    expect(contentLabels()).toHaveLength(2);

    // Select Hero, copy it, then duplicate once so paste can act later.
    fireEvent.click(screen.getByTestId("design-layout-widget-select-1-0"));
    fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-notice").textContent).toBe(
        DESIGN_MSG.LAYOUT_WIDGET_COPIED.replace("{0}", "Hero"),
      );
    });
    fireEvent.keyDown(document.body, { key: "d", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(3);
    });

    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-0"));
    await screen.findByTestId("design-theme-delete");
    const cancelBtn = screen.getByTestId("design-theme-delete-cancel");
    expect(cancelBtn).toHaveFocus();

    // Shortcuts fired at the focused Cancel button must not mutate the
    // layout behind the confirmation modal.
    fireEvent.keyDown(cancelBtn, { key: "d", ctrlKey: true });
    fireEvent.keyDown(cancelBtn, { key: "v", ctrlKey: true });
    fireEvent.keyDown(cancelBtn, { key: "z", ctrlKey: true });
    expect(contentLabels()).toHaveLength(3);
    expect(screen.getByTestId("design-theme-delete")).toBeTruthy();
    expect(deleteTheme).not.toHaveBeenCalled();

    fireEvent.click(cancelBtn);
    await waitFor(() => {
      expect(screen.queryByTestId("design-theme-delete")).toBeNull();
    });
    // Shortcuts are live again after the confirmation closes.
    fireEvent.keyDown(document.body, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(contentLabels()).toHaveLength(4);
    });
  });

  it("blocks editor navigation while a theme mutation is pending (#9822)", async () => {
    let resolveCreate: ((value: unknown) => void) | undefined;
    createTheme.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-create-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "qa-new" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-back") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    fireEvent.click(screen.getByTestId("design-layout-back"));
    expect(screen.getByTestId("design-layout-editor")).toBeTruthy();
    expect(screen.getByTestId("design-theme-panel")).toBeTruthy();

    await act(async () => {
      resolveCreate?.({ name: "qa-new" });
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-back") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });

  it("removes a deleted theme from undo history so undo cannot restore it (#9822)", async () => {
    await openEditor();
    // Create a history entry before the deletion.
    fireEvent.change(screen.getByTestId("design-layout-css-override"), {
      target: { value: ".qa { color: blue; }" },
    });
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-0")).toBeTruthy();
    });
    listThemes.mockResolvedValueOnce([{ name: "perc-alt" }]);
    fireEvent.click(screen.getByTestId("design-theme-delete-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-default");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("");
    });

    // Undo reverts the CSS edit but never restores the deleted theme.
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-css-override") as HTMLTextAreaElement)
          .value,
      ).toBe(".sample { color: red; }");
    });
    expect(
      (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
    ).toBe("");
    expect(
      screen
        .getByTestId("design-layout-theme")
        .querySelector('option[value="perc-default"]'),
    ).toBeNull();
  });

  it("re-prepares region CSS for a recreated theme after the theme is deleted (#9822 review)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    await waitFor(() => {
      expect(prepareRegionCssForEdit).toHaveBeenCalledTimes(1);
    });
    expect(prepareRegionCssForEdit).toHaveBeenCalledWith(
      "perc-default",
      "sample.layout",
    );
    // Stage a save so the parent tracks a staged cache key for the theme.
    fireEvent.click(screen.getByTestId("design-layout-region-css-save"));
    await waitFor(() => {
      expect(saveRegionCss).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByTestId("design-layout-region-css-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-css-panel")).toBeNull();
    });

    // Delete the layout's theme from the theme management panel.
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-0")).toBeTruthy();
    });
    listThemes.mockResolvedValueOnce([{ name: "perc-alt" }]);
    fireEvent.click(screen.getByTestId("design-theme-delete-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-default");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("");
    });

    // Re-create a theme under the deleted name and select it.
    listThemes.mockResolvedValueOnce([
      { name: "perc-alt" },
      { name: "perc-default", cssFilePath: "perc-default/perc.css" },
    ]);
    createTheme.mockResolvedValueOnce({ name: "perc-default" });
    fireEvent.change(screen.getByTestId("design-theme-create-name"), {
      target: { value: "perc-default" },
    });
    fireEvent.click(screen.getByTestId("design-theme-create-submit"));
    await waitFor(() => {
      expect(createTheme).toHaveBeenCalledWith("perc-default", undefined);
    });
    await waitFor(() => {
      expect(
        Array.from(
          (screen.getByTestId("design-layout-theme") as HTMLSelectElement)
            .options,
        ).map((option) => option.value),
      ).toContain("perc-default");
    });
    fireEvent.change(screen.getByTestId("design-layout-theme"), {
      target: { value: "perc-default" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("design-layout-theme") as HTMLSelectElement).value,
      ).toBe("perc-default");
    });

    // The recreated theme must prepareForEdit again instead of reusing the
    // deleted theme's prepared/staged session keys.
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(prepareRegionCssForEdit).toHaveBeenCalledTimes(2);
    });
    expect(prepareRegionCssForEdit).toHaveBeenLastCalledWith(
      "perc-default",
      "sample.layout",
    );
  });

  it("disables the theme management entry while region CSS is dirty (#9822)", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    // The manage entry pauses only while the region CSS panel is busy
    // (loading/saving); wait for its initial load to settle.
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-theme-manage-open",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    fireEvent.change(
      screen.getByTestId("design-layout-region-css-prop-value-0"),
      { target: { value: "blue" } },
    );
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-theme-manage-open",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });
  });

  it("disables region CSS controls while a theme deletion is pending (#9895 review)", async () => {
    let resolveDelete: (() => void) | undefined;
    deleteTheme.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveDelete = resolve;
      }),
    );
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-css-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-css-prop-name-0"),
      ).toBeTruthy();
    });
    // Wait for the region CSS initial load to settle so the theme panel
    // entry is reachable and the region CSS controls start enabled.
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-theme-manage-open",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
      expect(
        (
          screen.getByTestId(
            "design-layout-region-css-prop-value-0",
          ) as HTMLInputElement
        ).disabled,
      ).toBe(false);
    });

    // Delete perc-alt (not the layout's selected theme) from the theme
    // panel and keep the DELETE request pending.
    fireEvent.click(screen.getByTestId("design-layout-theme-manage-open"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-theme-delete-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-theme-delete-ok"));
    await waitFor(() => {
      expect(deleteTheme).toHaveBeenCalledWith("perc-alt");
    });

    // While themePanelBusy, region CSS edits must be disabled instead of
    // being accepted and then silently discarded on completion.
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-region-css-prop-name-0",
          ) as HTMLInputElement
        ).disabled,
      ).toBe(true);
      expect(
        (
          screen.getByTestId(
            "design-layout-region-css-prop-value-0",
          ) as HTMLInputElement
        ).disabled,
      ).toBe(true);
      expect(
        (
          screen.getByTestId(
            "design-layout-region-css-save",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    await act(async () => {
      resolveDelete?.();
    });
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "design-layout-region-css-prop-value-0",
          ) as HTMLInputElement
        ).disabled,
      ).toBe(false);
    });
  });
});

function makeDataTransfer() {
  const store = new Map<string, string>();
  const types: string[] = [];
  return {
    setData: (mime: string, value: string) => {
      store.set(mime, value);
      if (!types.includes(mime)) types.push(mime);
    },
    getData: (mime: string) => store.get(mime) ?? "",
    types,
    effectAllowed: "",
    dropEffect: "",
  };
}

function dropOn(
  target: HTMLElement,
  dataTransfer: ReturnType<typeof makeDataTransfer>,
): void {
  fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
}

describe("PageTemplateLayoutEditor drag-and-drop, palette & drawer (#8964)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listPageTemplates.mockReset();
    loadPageTemplateLayout.mockReset();
    savePageTemplateLayout.mockReset();
    listLayoutThemes.mockReset();
    listLayoutWidgets.mockReset();
    listPageTemplates.mockResolvedValue([
      {
        id: "1-101-7",
        name: "sample.layout",
        label: "Sample Layout",
        description: "Sample page template",
        readOnly: false,
      },
    ]);
    loadPageTemplateLayout.mockImplementation(async () => freshLayout());
    listLayoutThemes.mockResolvedValue([{ name: "perc-default" }]);
    listLayoutWidgets.mockResolvedValue([
      { id: "percWidgetOne", name: "Widget One" },
      { id: "percWidgetTwo", name: "Widget Two" },
      { id: "percWidgetThree", name: "Widget Three" },
    ]);
    savePageTemplateLayout.mockImplementation(async (layout) => ({
      ...layout,
      sourceXml: layout.sourceXml,
    }));
  });

  it("filters the palette, selects by keyboard, and adds to the selected region", async () => {
    await openEditor();
    expect(screen.getByTestId("design-layout-palette")).toBeTruthy();
    expect(screen.getByTestId("design-layout-palette-target").textContent).toContain(
      "container",
    );

    fireEvent.change(screen.getByTestId("design-layout-palette-search"), {
      target: { value: "three" },
    });
    expect(screen.getByTestId("design-layout-palette-item-0").textContent).toBe(
      "Widget Three",
    );
    expect(screen.queryByTestId("design-layout-palette-item-1")).toBeNull();

    fireEvent.click(screen.getByTestId("design-layout-palette-item-0"));
    expect(
      screen.getByTestId("design-layout-palette-item-0").getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByTestId("design-layout-palette-add"));

    await waitFor(() => {
      expect(screen.getByTestId("design-layout-canvas-widget-0-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-layout-widget-def-label-0-0").textContent).toContain(
      "percWidgetThree",
    );
  });

  it("places a palette widget on a canvas region by pointer drag-and-drop", async () => {
    await openEditor();
    const paletteItem = screen.getByTestId("design-layout-palette-item-0");
    const dataTransfer = makeDataTransfer();
    fireEvent.dragStart(paletteItem, { dataTransfer });
    expect(decodeLayoutDrag(dataTransfer.getData(WIDGET_DRAG_MIME))).toEqual({
      kind: "widget",
      definitionId: "percWidgetOne",
    });
    // Palette drags are copy sources; the drop zone must advertise a
    // compatible dropEffect or native DnD rejects the drop outright.
    expect(dataTransfer.effectAllowed).toBe("copy");
    const dropZone = screen.getByTestId("design-layout-canvas-drop-1-inside");
    fireEvent.dragOver(dropZone, { dataTransfer });
    expect(dataTransfer.dropEffect).toBe("copy");
    fireEvent.drop(dropZone, { dataTransfer });

    await waitFor(() => {
      expect(screen.getByTestId("design-layout-canvas-widget-1-2")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-layout-canvas-widget-1-2").textContent,
    ).toBe("percWidgetOne");
    expect(screen.getByTestId("design-layout-palette-target").textContent).toContain(
      "content",
    );
  });

  it("moves a widget between canvas regions by drag-and-drop", async () => {
    await openEditor();
    const hero = screen.getByTestId("design-layout-canvas-widget-1-0");
    const dataTransfer = makeDataTransfer();
    fireEvent.dragStart(hero, { dataTransfer });
    expect(decodeLayoutDrag(dataTransfer.getData(WIDGET_MOVE_DRAG_MIME))).toEqual({
      kind: "widget-move",
      regionId: "content",
      widgetIndex: 0,
    });

    dropOn(screen.getByTestId("design-layout-canvas-drop-0-inside"), dataTransfer);

    await waitFor(() => {
      expect(screen.getByTestId("design-layout-canvas-widget-0-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-layout-canvas-widget-0-0").textContent).toBe(
      "Hero",
    );
    expect(
      screen.getByTestId("design-layout-canvas-widget-1-0").textContent,
    ).toBe("Sidebar");
  });

  it("splits, reorders, and nests regions via canvas drag-and-drop", async () => {
    await openEditor();
    // Split the nested "content" region into a side-by-side sibling.
    fireEvent.click(screen.getByTestId("design-layout-canvas-split-h-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Drag region1 (flat index 2) before content (flat index 1).
    const region1Canvas = screen.getByTestId("design-layout-canvas-region-2");
    const regionTransfer = makeDataTransfer();
    fireEvent.dragStart(region1Canvas, { dataTransfer: regionTransfer });
    expect(decodeLayoutDrag(regionTransfer.getData(REGION_DRAG_MIME))).toEqual({
      kind: "region",
      path: [1, 1],
      regionId: "region1",
    });
    // Region drags are move sources, so the zone must advertise "move".
    expect(regionTransfer.effectAllowed).toBe("move");
    const beforeZone = screen.getByTestId("design-layout-canvas-drop-1-before");
    fireEvent.dragOver(beforeZone, { dataTransfer: regionTransfer });
    expect(regionTransfer.dropEffect).toBe("move");
    fireEvent.drop(beforeZone, { dataTransfer: regionTransfer });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
      "content",
    );

    // Nest content (flat index 2) inside region1 (flat index 1).
    const contentCanvas = screen.getByTestId("design-layout-canvas-region-2");
    const nestTransfer = makeDataTransfer();
    fireEvent.dragStart(contentCanvas, { dataTransfer: nestTransfer });
    dropOn(screen.getByTestId("design-layout-canvas-drop-1-inside"), nestTransfer);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-2").getAttribute("aria-level"),
      ).toBe("3");
    });
    expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
      "region1",
    );
    expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
      "content",
    );
  });

  it("inserts a new split region from the canvas split handle", async () => {
    await openEditor();
    const chip = screen.getByTestId("design-layout-canvas-split-chip-1");
    const dataTransfer = makeDataTransfer();
    fireEvent.dragStart(chip, { dataTransfer });
    expect(decodeLayoutDrag(dataTransfer.getData(NEW_REGION_DRAG_MIME))).toEqual({
      kind: "new-region",
      direction: "horizontal",
    });
    dropOn(screen.getByTestId("design-layout-canvas-drop-1-after"), dataTransfer);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
  });

  it("supports accessible keyboard region mutations in the region tree", async () => {
    await openEditor();
    const content = () => screen.getByTestId("design-layout-region-1");
    const nested = () => screen.getByTestId("design-layout-region-2");

    // S splits the focused region with a new sibling.
    fireEvent.keyDown(content(), { key: "s" });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });

    // Alt+ArrowUp reorders region1 above content. Focus must follow the
    // moved region (rows re-key by path), so repeat shortcuts keep acting
    // on region1 rather than on whichever region took its old slot.
    nested().focus();
    fireEvent.keyDown(nested(), { key: "ArrowUp", altKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    await waitFor(() => {
      expect(
        (document.activeElement as HTMLElement | null)?.dataset.regionId,
      ).toBe("region1");
    });

    // Alt+ArrowRight nests content into its previous sibling region1.
    fireEvent.keyDown(nested(), { key: "ArrowRight", altKey: true });
    await waitFor(() => {
      expect(nested().getAttribute("aria-level")).toBe("3");
    });
    expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
      "content",
    );

    // Alt+ArrowLeft outdents content back to the container level.
    fireEvent.keyDown(nested(), { key: "ArrowLeft", altKey: true });
    await waitFor(() => {
      expect(nested().getAttribute("aria-level")).toBe("2");
    });

    // Delete removes content (region1 survives). Focus lands on a surviving
    // region treeitem instead of being lost to <body>, and that fallback
    // region becomes the selection (aria-selected), not merely the focus
    // target (#9543).
    fireEvent.keyDown(nested(), { key: "Delete" });
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-region-2")).toBeNull();
    });
    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      expect(active?.dataset.regionId).toBe("region1");
      expect(active?.getAttribute("aria-selected")).toBe("true");
    });
    expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
      "region1",
    );
  });

  it("selects the surviving fallback region after keyboard Delete removes the focused region (#9543)", async () => {
    await openEditor();
    const content = screen.getByTestId("design-layout-region-1");
    expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
      "content",
    );
    content.focus();
    await waitFor(() => {
      expect(content.getAttribute("aria-selected")).toBe("true");
    });

    fireEvent.keyDown(content, { key: "Delete" });

    // Only the container root survives. The clamped-index fallback must
    // receive focus AND become the selected region; before the fix the
    // suppressed restore focus left it aria-selected="false" once the
    // stale-selection effect cleared the deleted "content" id.
    await waitFor(() => {
      const active = document.activeElement as HTMLElement | null;
      expect(active?.dataset.regionId).toBe("container");
      expect(active?.getAttribute("aria-selected")).toBe("true");
    });
    expect(screen.getByTestId("design-layout-region-0")).toBeTruthy();
    expect(
      screen
        .getByTestId("design-layout-region-0")
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByTestId("design-layout-region-id-0").textContent).toBe(
      "container",
    );
  });

  it("exposes equivalent region tree action buttons", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-region-split-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-region-up-2"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-region-down-1"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "content",
      );
    });
    fireEvent.click(screen.getByTestId("design-layout-region-nest-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-2").getAttribute("aria-level"),
      ).toBe("3");
    });
    fireEvent.click(screen.getByTestId("design-layout-region-outdent-2"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-2").getAttribute("aria-level"),
      ).toBe("2");
    });
  });

  it("opens the widget properties drawer from the canvas with live validation", async () => {
    await openEditor();
    fireEvent.click(screen.getByTestId("design-layout-canvas-widget-1-0"));
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-drawer")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement).value,
    ).toBe("Hero");
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "content",
    );
    expect(screen.getByTestId("design-layout-drawer-position").textContent).toBe(
      "1",
    );

    // Duplicate name surfaces live validation inside the drawer.
    fireEvent.change(screen.getByTestId("design-layout-drawer-name"), {
      target: { value: "Sidebar" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-drawer-error").textContent).toContain(
        "Widget name 'Sidebar' is already in use.",
      );
    });

    fireEvent.change(screen.getByTestId("design-layout-drawer-name"), {
      target: { value: "Hero Two" },
    });
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-drawer-error")).toBeNull();
    });

    // Invalid JSON property value flags in the drawer too.
    fireEvent.click(screen.getByTestId("design-layout-drawer-prop-add"));
    fireEvent.change(screen.getByTestId("design-layout-drawer-prop-name-2"), {
      target: { value: "extra" },
    });
    fireEvent.change(screen.getByTestId("design-layout-drawer-prop-value-2"), {
      target: { value: "{oops" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-drawer-error").textContent).toContain(
        "must be valid JSON",
      );
    });

    fireEvent.click(screen.getByTestId("design-layout-drawer-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-drawer")).toBeNull();
    });
    // Tree card reflects the drawer edit.
    expect(
      (screen.getByTestId("design-layout-widget-name-1-0") as HTMLInputElement)
        .value,
    ).toBe("Hero Two");
  });

  it("restores focus to the drawer opener when the widget properties drawer closes (#9069)", async () => {
    await openEditor();
    const opener = screen.getByTestId(
      "design-layout-widget-select-1-0",
    ) as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-drawer")).toBeTruthy();
    });
    // Shared focusManagement moves focus into the drawer on open.
    expect(document.activeElement).toBe(
      screen.getByTestId("design-layout-drawer-close"),
    );
    fireEvent.click(screen.getByTestId("design-layout-drawer-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("design-layout-drawer")).toBeNull();
    });
    expect(document.activeElement).toBe(opener);
  });

  it("resizes a region column span via the tree select, undo, and save (#9245)", async () => {
    await openEditor();
    // content is flat region index 1 and carries no hspan token initially.
    const spanSelect = screen.getByTestId(
      "design-layout-region-span-1",
    ) as HTMLSelectElement;
    expect(spanSelect.value).toBe("");
    fireEvent.change(spanSelect, { target: { value: "4" } });
    await waitFor(() => {
      expect(spanSelect.value).toBe("4");
    });
    expect(
      (screen.getByTestId("design-layout-save") as HTMLButtonElement).disabled,
    ).toBe(false);

    // Undo restores the token-less layout; redo reapplies the span.
    fireEvent.click(screen.getByTestId("design-layout-undo"));
    await waitFor(() => {
      expect(spanSelect.value).toBe("");
    });
    fireEvent.click(screen.getByTestId("design-layout-redo"));
    await waitFor(() => {
      expect(spanSelect.value).toBe("4");
    });

    // Full width (no span) removes the token again (undoable reset);
    // re-choosing 4 restores it for the save assertion below.
    fireEvent.change(spanSelect, { target: { value: "" } });
    await waitFor(() => {
      expect(spanSelect.value).toBe("");
    });
    fireEvent.change(spanSelect, { target: { value: "4" } });
    await waitFor(() => {
      expect(spanSelect.value).toBe("4");
    });

    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    const container =
      saved.rootRegion.children[1]?.kind === "region"
        ? saved.rootRegion.children[1].region
        : null;
    const content =
      container?.children.find((child) => child.kind === "region") ?? null;
    expect(content?.region.startTag).toContain("hspan_4");
    expect(content?.region.startTag).toContain('id="content"');
    expect(content?.region.cssClass).toBe("content-class");
  });

  it("resizes via Alt+[ / Alt+] on the focused region treeitem (#9245)", async () => {
    await openEditor();
    const spanSelect = screen.getByTestId(
      "design-layout-region-span-1",
    ) as HTMLSelectElement;
    const treeItem = screen.getByTestId("design-layout-region-1");
    fireEvent.keyDown(treeItem, { key: "[", altKey: true });
    await waitFor(() => {
      expect(spanSelect.value).toBe("11");
    });
    fireEvent.keyDown(treeItem, { key: "]", altKey: true });
    await waitFor(() => {
      expect(spanSelect.value).toBe("12");
    });
    // Growing past 12 is a clamped no-op (value and history unchanged).
    fireEvent.keyDown(treeItem, { key: "]", altKey: true });
    expect(spanSelect.value).toBe("12");
    fireEvent.keyDown(treeItem, { key: "Home", altKey: true });
    expect(spanSelect.value).toBe("12");
  });

  it("reorders via Alt+ArrowDown and ignores modified split chords (#9308)", async () => {
    await openEditor();
    const content = () => screen.getByTestId("design-layout-region-1");
    // Ctrl+S / Alt+S are not the plain split shortcut: no region appears.
    fireEvent.keyDown(content(), { key: "s", ctrlKey: true });
    fireEvent.keyDown(content(), { key: "s", altKey: true });
    expect(screen.queryByTestId("design-layout-region-2")).toBeNull();

    // Plain s splits, then Alt+ArrowDown moves the new sibling back below.
    fireEvent.keyDown(content(), { key: "s" });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
    fireEvent.keyDown(screen.getByTestId("design-layout-region-2"), {
      key: "ArrowUp",
      altKey: true,
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-1").textContent).toBe(
        "region1",
      );
    });
    // Alt+ArrowDown on region1 (now flat row 1) moves it back below
    // content, mirroring the down-button flow in the row-action test.
    fireEvent.keyDown(screen.getByTestId("design-layout-region-1"), {
      key: "ArrowDown",
      altKey: true,
    });
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-region-id-2").textContent).toBe(
        "region1",
      );
    });
  });

  it("keeps a token-less region token-less when Alt+] grows it (#9308)", async () => {
    await openEditor();
    const treeItem = screen.getByTestId("design-layout-region-1");
    fireEvent.keyDown(treeItem, { key: "]", altKey: true });
    // A grow on the token-less region is a no-op (still the full 12
    // columns, no token written). Make the layout dirty via a shrink on
    // the container so Save is enabled, then prove via the saved layout
    // that content gained no hspan_12 token from the grow.
    fireEvent.keyDown(screen.getByTestId("design-layout-region-0"), {
      key: "[",
      altKey: true,
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    const container =
      saved.rootRegion.children[1]?.kind === "region"
        ? saved.rootRegion.children[1].region
        : null;
    const content =
      container?.children.find((child) => child.kind === "region") ?? null;
    expect(content?.region.startTag).toBe('<div id="content">');
  });

  it("Alt+] strips a legacy inline width at the same span instead of no-oping (#9290)", async () => {
    loadPageTemplateLayout.mockImplementation(async () => {
      const layout = freshLayout();
      const container =
        layout.rootRegion.children[1]?.kind === "region"
          ? layout.rootRegion.children[1].region
          : null;
      const content =
        container?.children.find(
          (child) => child.kind === "region" && child.region.regionId === "content",
        ) ?? null;
      if (content?.kind === "region") {
        content.region.startTag =
          '<div class="perc-region hspan_12" style="width:80px" id="content">';
      }
      return layout;
    });
    await openEditor();
    const spanSelect = screen.getByTestId(
      "design-layout-region-span-1",
    ) as HTMLSelectElement;
    expect(spanSelect.value).toBe("12");
    fireEvent.keyDown(screen.getByTestId("design-layout-region-1"), {
      key: "]",
      altKey: true,
    });
    // Same reported span, but the layout must dirty so the inline width
    // override is removed on save.
    await waitFor(() => {
      expect(screen.getByTestId("design-layout-dirty")).toBeTruthy();
    });
    expect(spanSelect.value).toBe("12");
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    const container =
      saved.rootRegion.children[1]?.kind === "region"
        ? saved.rootRegion.children[1].region
        : null;
    const content =
      container?.children.find((child) => child.kind === "region") ?? null;
    expect(content?.region.startTag).not.toContain("width:80px");
    expect(content?.region.startTag).toContain("hspan_12");
    expect(content?.region.startTag).toContain('id="content"');
  });

  it("Full width (no span) enforces width:100% in the saved layout (#9290)", async () => {
    await openEditor();
    const spanSelect = screen.getByTestId(
      "design-layout-region-span-1",
    ) as HTMLSelectElement;
    fireEvent.change(spanSelect, { target: { value: "4" } });
    await waitFor(() => {
      expect(spanSelect.value).toBe("4");
    });
    fireEvent.change(spanSelect, { target: { value: "" } });
    await waitFor(() => {
      expect(spanSelect.value).toBe("");
    });
    fireEvent.click(screen.getByTestId("design-layout-save"));
    await waitFor(() => {
      expect(savePageTemplateLayout).toHaveBeenCalledTimes(1);
    });
    const saved = savePageTemplateLayout.mock.calls[0]?.[0];
    const container =
      saved.rootRegion.children[1]?.kind === "region"
        ? saved.rootRegion.children[1].region
        : null;
    const content =
      container?.children.find((child) => child.kind === "region") ?? null;
    // Token removed, but width:100% enforces the reported full width even
    // when the region floats in a horizontal split (no shrink-to-fit).
    expect(content?.region.startTag).toBe(
      '<div class="" id="content" style="width:100%">',
    );
    expect(content?.region.cssClass).toBe("content-class");
  });

  it("resizes via the canvas slider keyboard controls (#9245)", async () => {
    await openEditor();
    const spanSelect = screen.getByTestId(
      "design-layout-region-span-1",
    ) as HTMLSelectElement;
    // content is flat index 1 on the canvas too.
    const slider = screen.getByTestId("design-layout-canvas-resize-1");
    expect(slider.getAttribute("aria-valuenow")).toBe("12");
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    await waitFor(() => {
      expect(spanSelect.value).toBe("11");
    });
    fireEvent.keyDown(slider, { key: "Home" });
    await waitFor(() => {
      expect(spanSelect.value).toBe("1");
    });
    // Clamped at 1: another shrink keeps the value.
    fireEvent.keyDown(slider, { key: "ArrowDown" });
    expect(spanSelect.value).toBe("1");
  });

  it("selects and highlights the host region/widget from preview canvas messages (#9322)", async () => {
    await openEditor();
    const iframe = screen.getByTestId(
      "design-layout-style-preview-iframe",
    ) as HTMLIFrameElement;
    const srcdoc = iframe.getAttribute("srcdoc") ?? "";
    const origin = normalizeOrigin(window.location.origin);
    expect(origin).toBeTruthy();
    expect(srcdoc).toContain("<script data-perc-preview-canvas-bridge>");
    expect(srcdoc).toContain(`"targetOrigin":"${origin}"`);
    expect(srcdoc).not.toContain('"targetOrigin":"*"');
    // Widget annotations carry the saved widget ids for the content region.
    expect(srcdoc).toContain('data-widget-id="957627309"');
    expect(srcdoc).toContain('data-widget-id="957627310"');

    // jsdom does not fire iframe load automatically; trigger the panel's
    // load-tick subscription refresh before sending from the iframe source.
    fireEvent.load(iframe);
    const dispatch = (data: unknown): void => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data,
          origin: window.location.origin,
          source: iframe.contentWindow,
        }),
      );
    };

    // Region select from the preview iframe selects the host region row.
    await waitFor(() => {
      dispatch(
        createCanvasMessage("canvas/select", {
          target: { kind: "region", regionId: "content" },
        }),
      );
      expect(
        screen.getByTestId("design-layout-region-1").getAttribute("data-selected"),
      ).toBe("true");
    });

    // Widget select maps to the content widget row.
    dispatch(
      createCanvasMessage("canvas/select", {
        target: { kind: "widget", regionId: "content", widgetId: "957627309" },
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-widget-1-0").getAttribute("data-selected"),
      ).toBe("true");
    });

    // Hover over an annotated region highlights its host tree row.
    dispatch(
      createCanvasMessage("canvas/hover", {
        target: { kind: "region", regionId: "container" },
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-0").getAttribute("data-hovered"),
      ).toBe("true");
    });

    // Hover clear removes the host highlight.
    dispatch(createCanvasMessage("canvas/hover", { target: null }));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-layout-region-0").getAttribute("data-hovered"),
      ).toBeNull();
    });
  });
});
