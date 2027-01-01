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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as pageTemplateLayoutApi from "../../../main/ts/api/design/pageTemplateLayoutApi";
import type {
  PageTemplateHtmlMetadata,
  PageTemplateLayout,
} from "../../../main/ts/api/design/types";
import { PageTemplateMetadataPanel } from "../../../main/ts/design/PageTemplateMetadataPanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

vi.mock("../../../main/ts/api/design/pageTemplateLayoutApi", () => ({
  loadPageTemplateHtmlMetadata: vi.fn(),
  savePageTemplateHtmlMetadata: vi.fn(),
  loadPageTemplateLayout: vi.fn(),
  listLayoutThemes: vi.fn(),
}));

const loadPageTemplateHtmlMetadata = vi.mocked(
  pageTemplateLayoutApi.loadPageTemplateHtmlMetadata,
);
const savePageTemplateHtmlMetadata = vi.mocked(
  pageTemplateLayoutApi.savePageTemplateHtmlMetadata,
);
const loadPageTemplateLayout = vi.mocked(
  pageTemplateLayoutApi.loadPageTemplateLayout,
);
const listLayoutThemes = vi.mocked(pageTemplateLayoutApi.listLayoutThemes);

/** Minimal layout with a real theme + region tree for preview tests (#9662). */
function layoutFixture(): PageTemplateLayout {
  const region = (regionId: string, cssClass: string) => ({
    kind: "region" as const,
    region: {
      kind: "region" as const,
      regionId,
      startTag: "",
      endTag: "",
      cssClass,
      attributes: [],
      children: [],
    },
  });
  return {
    id: "tpl-1",
    name: "tpl",
    label: "",
    description: "",
    theme: "SiteTheme",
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
      children: [region("hero", "hero-class"), region("footer", "")],
    },
    regionWidgets: [
      {
        regionId: "hero",
        widgets: [
          {
            id: "w-1",
            definitionId: "heroDef",
            name: "Hero",
            description: "",
            properties: [],
            cssProperties: [],
          },
        ],
      },
    ],
    sourceXml: "",
  };
}

function metadataFixture(
  overrides?: Partial<PageTemplateHtmlMetadata>,
): PageTemplateHtmlMetadata {
  return {
    id: "tpl-1",
    additionalHeadContent: "<meta name=\"head\">",
    afterBodyStartContent: "after-start",
    beforeBodyCloseContent: "before-close",
    protectedRegion: "region-1",
    protectedRegionText: "Region text",
    description: "desc",
    docType: {
      selected: "custom",
      options: [
        { option: "xhtml", value: "<!DOCTYPE xhtml>" },
        { option: "html5", value: "<!DOCTYPE html>" },
        { option: "custom", value: "<!DOCTYPE custom>" },
      ],
    },
    ...overrides,
  };
}

function renderPanel({
  onEditLayout,
}: {
  onEditLayout?: () => void;
} = {}) {
  const onBack = vi.fn();
  render(
    <PageTemplateMetadataPanel
      idOrName="tpl-1"
      onBack={onBack}
      onEditLayout={onEditLayout}
    />,
  );
  return { onBack };
}

describe("PageTemplateMetadataPanel (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.clearAllMocks();
    loadPageTemplateHtmlMetadata.mockResolvedValue(metadataFixture());
    savePageTemplateHtmlMetadata.mockResolvedValue(undefined);
    // Default: no layout/themes, so the preview degrades to the
    // protected-region sketch (#9662); preview tests override these.
    loadPageTemplateLayout.mockRejectedValue(new Error("layout unavailable"));
    listLayoutThemes.mockResolvedValue([]);
  });

  it("shows the loading region until metadata resolves, then renders all fields", async () => {
    let resolveLoad!: (v: PageTemplateHtmlMetadata) => void;
    loadPageTemplateHtmlMetadata.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    renderPanel();
    expect(screen.getByTestId("design-layout-metadata-panel")).toBeTruthy();
    expect(screen.getByTestId("design-layout-metadata-loading")).toHaveTextContent(
      DESIGN_MSG.PT_METADATA_LOADING,
    );
    expect(screen.queryByTestId("design-layout-metadata-head")).toBeNull();
    expect(screen.queryByTestId("design-layout-metadata-save")).toBeNull();

    resolveLoad(metadataFixture());
    expect(await screen.findByTestId("design-layout-metadata-head")).toHaveValue(
      "<meta name=\"head\">",
    );
    expect(screen.getByTestId("design-layout-metadata-after-body-start")).toHaveValue(
      "after-start",
    );
    expect(
      screen.getByTestId("design-layout-metadata-before-body-close"),
    ).toHaveValue("before-close");
    expect(screen.getByTestId("design-layout-metadata-protected-region")).toHaveValue(
      "region-1",
    );
    expect(
      screen.getByTestId("design-layout-metadata-protected-region-text"),
    ).toHaveValue("Region text");
    expect(screen.queryByTestId("design-layout-metadata-loading")).toBeNull();
    expect(loadPageTemplateHtmlMetadata).toHaveBeenCalledWith("tpl-1");
  });

  it("preselects the custom doctype kind and shows its editable value", async () => {
    renderPanel();
    const custom = await screen.findByTestId(
      "design-layout-metadata-doctype-custom",
    );
    expect(custom).toHaveValue("<!DOCTYPE custom>");
    expect(screen.getByTestId("design-layout-metadata-doctype")).toHaveValue(
      "custom",
    );
  });

  it("maps a legacy PERC_HTML5 selection to the html5 kind and hides the custom editor", async () => {
    loadPageTemplateHtmlMetadata.mockResolvedValue(
      metadataFixture({
        docType: {
          selected: "PERC_HTML5",
          options: [
            { option: "xhtml", value: "<!DOCTYPE xhtml>" },
            { option: "html5", value: "<!DOCTYPE html>" },
            { option: "custom", value: "<!DOCTYPE custom>" },
          ],
        },
      }),
    );
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    expect(screen.getByTestId("design-layout-metadata-doctype")).toHaveValue(
      "html5",
    );
    expect(
      screen.queryByTestId("design-layout-metadata-doctype-custom"),
    ).toBeNull();
    // The derived-kind snapshot must not read as dirty on load (#9662).
    expect(screen.getByTestId("design-layout-metadata-save")).toBeDisabled();
    expect(screen.queryByTestId("design-layout-metadata-dirty")).toBeNull();
  });

  it("calls onBack from the back button", async () => {
    const { onBack } = renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("saves edited fields with the custom doctype value written back into its option", async () => {
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "<meta name=\"edited\">" },
    });
    fireEvent.change(screen.getByTestId("design-layout-metadata-protected-region"), {
      target: { value: "region-2" },
    });
    fireEvent.change(
      screen.getByTestId("design-layout-metadata-doctype-custom"),
      { target: { value: "<!DOCTYPE mine>" } },
    );
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() =>
      expect(
        screen.getByTestId("design-layout-metadata-notice"),
      ).toHaveTextContent(DESIGN_MSG.PT_METADATA_SAVED),
    );
    expect(savePageTemplateHtmlMetadata).toHaveBeenCalledTimes(1);
    const saved = savePageTemplateHtmlMetadata.mock.calls[0][0];
    expect(saved.additionalHeadContent).toBe("<meta name=\"edited\">");
    expect(saved.protectedRegion).toBe("region-2");
    expect(saved.docType.selected).toBe("custom");
    expect(
      saved.docType.options.find((o) => o.option === "custom")?.value,
    ).toBe("<!DOCTYPE mine>");
    expect(
      saved.docType.options.find((o) => o.option === "html5")?.value,
    ).toBe("<!DOCTYPE html>");
  });

  it("saves the chosen non-custom kind by key when the operator switches the select", async () => {
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.change(screen.getByTestId("design-layout-metadata-doctype"), {
      target: { value: "html5" },
    });
    expect(
      screen.queryByTestId("design-layout-metadata-doctype-custom"),
    ).toBeNull();
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() =>
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalledTimes(1),
    );
    const saved = savePageTemplateHtmlMetadata.mock.calls[0][0];
    expect(saved.docType.selected).toBe("html5");
  });

  it("clears the saved notice when a field is edited afterwards", async () => {
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "<meta name=\"once\">" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await screen.findByTestId("design-layout-metadata-notice");
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "changed again" },
    });
    expect(screen.queryByTestId("design-layout-metadata-notice")).toBeNull();
  });

  it("shows the save error with the underlying message and keeps fields editable", async () => {
    savePageTemplateHtmlMetadata.mockRejectedValue(new Error("save down"));
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "<meta name=\"edited\">" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    expect(await screen.findByTestId("design-layout-metadata-error")).toHaveTextContent(
      `${DESIGN_MSG.PT_METADATA_SAVE_ERROR} save down`,
    );
    expect(screen.getByTestId("design-layout-metadata-head")).not.toBeDisabled();
    expect(screen.queryByTestId("design-layout-metadata-notice")).toBeNull();
  });

  it("disables fields and save while a save is pending", async () => {
    let resolveSave!: () => void;
    savePageTemplateHtmlMetadata.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveSave = resolve;
      }),
    );
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "<meta name=\"pending\">" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() =>
      expect(screen.getByTestId("design-layout-metadata-save")).toBeDisabled(),
    );
    expect(screen.getByTestId("design-layout-metadata-head")).toBeDisabled();
    resolveSave();
    await screen.findByTestId("design-layout-metadata-notice");
    // Saved state is the new baseline: fields editable, Save clean-disabled.
    expect(screen.getByTestId("design-layout-metadata-head")).not.toBeDisabled();
    expect(screen.getByTestId("design-layout-metadata-save")).toBeDisabled();
  });

  it("previews head style blocks with viewport switcher and protected region (#8965)", async () => {
    loadPageTemplateHtmlMetadata.mockResolvedValue(
      metadataFixture({
        additionalHeadContent:
          '<meta name="x"><style>.from-head { color: green; }</style>',
      }),
    );
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");

    const frame = screen.getByTestId(
      "design-layout-metadata-style-preview-frame",
    );
    expect(frame.getAttribute("data-viewport")).toBe("desktop");
    expect(frame.getAttribute("data-viewport-width")).toBe("1280");
    const previewDoc = (): string =>
      screen
        .getByTestId("design-layout-metadata-style-preview-iframe")
        .getAttribute("srcdoc") ?? "";
    expect(previewDoc()).toContain(".from-head { color: green; }");
    expect(previewDoc()).toContain('data-region-id="region-1"');
    // Head style blocks stay inside the preview iframe document.
    expect(
      screen.queryByTestId("design-layout-metadata-style-preview-css"),
    ).toBeNull();

    fireEvent.click(
      screen.getByTestId(
        "design-layout-metadata-style-preview-viewport-tablet",
      ),
    );
    await waitFor(() =>
      expect(frame.getAttribute("data-viewport-width")).toBe("768"),
    );

    // Editing head content without a style block clears the preview CSS.
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "<meta name=\"edited\">" },
    });
    await waitFor(() => expect(previewDoc()).not.toContain(".from-head"));
  });

  it("previews with the template's actual theme, theme CSS, layout regions and widgets (#9662)", async () => {
    loadPageTemplateLayout.mockResolvedValue(layoutFixture());
    listLayoutThemes.mockResolvedValue([
      { name: "SiteTheme", cssFilePath: "themes/site-theme.css" },
    ]);
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");

    const frame = screen.getByTestId(
      "design-layout-metadata-style-preview-frame",
    );
    await waitFor(() =>
      expect(frame.getAttribute("data-theme")).toBe("SiteTheme"),
    );
    expect(frame.getAttribute("data-theme-stylesheet-href")).toContain(
      "site-theme.css",
    );
    const previewDoc = (): string =>
      screen
        .getByTestId("design-layout-metadata-style-preview-iframe")
        .getAttribute("srcdoc") ?? "";
    await waitFor(() =>
      expect(previewDoc()).toContain('data-region-id="hero"'),
    );
    expect(previewDoc()).toContain('data-region-id="footer"');
    expect(previewDoc()).toContain("hero-class");
    expect(previewDoc()).toContain('data-widget-id="w-1"');
    // Protected-region fallback is superseded by the real region tree.
    expect(previewDoc()).not.toContain('data-region-id="region-1"');
  });

  it("degrades the preview to the protected-region sketch when layout/themes are unavailable (#9662)", async () => {
    loadPageTemplateLayout.mockRejectedValue(new Error("layout down"));
    listLayoutThemes.mockRejectedValue(new Error("themes down"));
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");

    const frame = screen.getByTestId(
      "design-layout-metadata-style-preview-frame",
    );
    expect(frame.getAttribute("data-theme")).toBe("");
    const previewDoc =
      screen
        .getByTestId("design-layout-metadata-style-preview-iframe")
        .getAttribute("srcdoc") ?? "";
    expect(previewDoc).toContain('data-region-id="region-1"');
    expect(screen.getByTestId("design-layout-metadata-head")).not.toBeDisabled();
  });

  it("disables Save until an edit, tracks dirty, and is clean again after save (#9662)", async () => {
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    const save = () => screen.getByTestId("design-layout-metadata-save");
    expect(save()).toBeDisabled();
    expect(screen.queryByTestId("design-layout-metadata-dirty")).toBeNull();

    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "changed" },
    });
    expect(save()).not.toBeDisabled();
    expect(screen.getByTestId("design-layout-metadata-dirty")).toHaveTextContent(
      DESIGN_MSG.PT_METADATA_DIRTY,
    );
    expect(
      screen
        .getByTestId("design-layout-metadata-panel")
        .getAttribute("data-dirty"),
    ).toBe("true");

    // Reverting to the loaded value is clean again.
    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "<meta name=\"head\">" },
    });
    expect(save()).toBeDisabled();
    expect(screen.queryByTestId("design-layout-metadata-dirty")).toBeNull();

    // DocType kind participates in dirty state.
    fireEvent.change(screen.getByTestId("design-layout-metadata-doctype"), {
      target: { value: "html5" },
    });
    expect(save()).not.toBeDisabled();
    fireEvent.change(screen.getByTestId("design-layout-metadata-doctype"), {
      target: { value: "custom" },
    });
    expect(save()).toBeDisabled();

    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "changed again" },
    });
    fireEvent.click(save());
    await screen.findByTestId("design-layout-metadata-notice");
    expect(save()).toBeDisabled();
    expect(screen.queryByTestId("design-layout-metadata-dirty")).toBeNull();
  });

  it("confirms before discarding unsaved edits on Back; Cancel keeps the panel (#9662)", async () => {
    const { onBack } = renderPanel();
    await screen.findByTestId("design-layout-metadata-head");

    // Clean: Back navigates immediately, no confirmation.
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("design-layout-metadata-confirm")).toBeNull();

    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "unsaved" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await screen.findByTestId("design-layout-metadata-confirm");
    expect(
      screen.getByTestId("design-layout-metadata-confirm-body"),
    ).toHaveTextContent(DESIGN_MSG.PT_METADATA_DIRTY_CONFIRM);
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("design-layout-metadata-confirm")).toBeNull(),
    );
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("design-layout-metadata-head")).toHaveValue(
      "unsaved",
    );

    // Confirming the discard navigates.
    fireEvent.click(screen.getByTestId("design-layout-metadata-back"));
    await screen.findByTestId("design-layout-metadata-confirm");
    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-ok"));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(2));
  });

  it("warns on tab close while metadata edits are unsaved (#9662)", async () => {
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    const dispatchBeforeUnload = (): ReturnType<typeof vi.fn> => {
      const event = new Event("beforeunload");
      const preventDefault = vi.fn();
      (event as unknown as { preventDefault: () => void }).preventDefault =
        preventDefault;
      window.dispatchEvent(event);
      return preventDefault;
    };
    expect(dispatchBeforeUnload()).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("design-layout-metadata-head"), {
      target: { value: "unsaved" },
    });
    expect(dispatchBeforeUnload()).toHaveBeenCalled();
  });

  it("renders an editable description wired to dirty tracking and save (#9803)", async () => {
    renderPanel();
    const description = await screen.findByTestId(
      "design-layout-metadata-description",
    );
    expect(description).toHaveValue("desc");
    // Loaded value is not dirty.
    expect(screen.getByTestId("design-layout-metadata-save")).toBeDisabled();

    fireEvent.change(description, {
      target: { value: "Updated template description" },
    });
    expect(screen.getByTestId("design-layout-metadata-dirty")).toHaveTextContent(
      DESIGN_MSG.PT_METADATA_DIRTY,
    );
    fireEvent.click(screen.getByTestId("design-layout-metadata-save"));
    await waitFor(() =>
      expect(savePageTemplateHtmlMetadata).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "tpl-1",
          description: "Updated template description",
        }),
      ),
    );
    await screen.findByTestId("design-layout-metadata-notice");
    // Saved value becomes the new clean baseline.
    expect(
      screen.getByTestId("design-layout-metadata-description"),
    ).toHaveValue("Updated template description");
    expect(screen.getByTestId("design-layout-metadata-save")).toBeDisabled();

    // Reverting to the saved value reads clean.
    fireEvent.change(
      screen.getByTestId("design-layout-metadata-description"),
      { target: { value: "another" } },
    );
    expect(screen.getByTestId("design-layout-metadata-dirty")).toBeTruthy();
    fireEvent.change(
      screen.getByTestId("design-layout-metadata-description"),
      { target: { value: "Updated template description" } },
    );
    expect(screen.queryByTestId("design-layout-metadata-dirty")).toBeNull();
  });

  it("does not render Edit layout when onEditLayout is not provided (#9803)", async () => {
    renderPanel();
    await screen.findByTestId("design-layout-metadata-head");
    expect(
      screen.queryByTestId("design-layout-metadata-edit-layout"),
    ).toBeNull();
  });

  it("Edit layout navigates without confirmation when metadata is clean (#9803)", async () => {
    const onEditLayout = vi.fn();
    renderPanel({ onEditLayout });
    await screen.findByTestId("design-layout-metadata-head");
    const editLayout = screen.getByTestId(
      "design-layout-metadata-edit-layout",
    );
    expect(editLayout).toHaveTextContent(DESIGN_MSG.LAYOUT_OPEN);
    fireEvent.click(editLayout);
    expect(onEditLayout).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("design-layout-metadata-confirm")).toBeNull();
  });

  it("Edit layout confirms before discarding unsaved metadata edits (#9803)", async () => {
    const onEditLayout = vi.fn();
    renderPanel({ onEditLayout });
    await screen.findByTestId("design-layout-metadata-head");
    fireEvent.change(screen.getByTestId("design-layout-metadata-description"), {
      target: { value: "unsaved description" },
    });
    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await screen.findByTestId("design-layout-metadata-confirm");
    expect(
      screen.getByTestId("design-layout-metadata-confirm-body"),
    ).toHaveTextContent(DESIGN_MSG.PT_METADATA_DIRTY_CONFIRM);
    expect(onEditLayout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-cancel"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("design-layout-metadata-confirm"),
      ).toBeNull(),
    );
    expect(onEditLayout).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("design-layout-metadata-description"),
    ).toHaveValue("unsaved description");

    fireEvent.click(screen.getByTestId("design-layout-metadata-edit-layout"));
    await screen.findByTestId("design-layout-metadata-confirm");
    fireEvent.click(screen.getByTestId("design-layout-metadata-confirm-ok"));
    await waitFor(() => expect(onEditLayout).toHaveBeenCalledTimes(1));
  });

  it("surfaces an API load failure with its status and renders no editor", async () => {
    loadPageTemplateHtmlMetadata.mockRejectedValue({
      status: 500,
      statusText: "Server Error",
      body: "",
    });
    renderPanel();
    expect(await screen.findByTestId("design-layout-metadata-error")).toHaveTextContent(
      `${DESIGN_MSG.PT_METADATA_LOAD_ERROR} (500)`,
    );
    expect(screen.queryByTestId("design-layout-metadata-head")).toBeNull();
    expect(screen.queryByTestId("design-layout-metadata-save")).toBeNull();
    expect(screen.queryByTestId("design-layout-metadata-loading")).toBeNull();
  });
});
