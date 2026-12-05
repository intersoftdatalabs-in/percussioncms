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
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import { getMigrationStatus } from "../../../main/ts/api/developer/migrationStatusApi";
import { TemplateSourceEditor } from "../../../main/ts/design/TemplateSourceEditor";
import { DESIGN_MSG } from "../../../main/ts/design/messages";
import { STALE_ASSEMBLY_STORAGE_KEY } from "../../../main/ts/design/staleAssembly";

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  getTemplateDetail: vi.fn(),
  updateTemplateDetail: vi.fn(),
  deleteTemplate: vi.fn(),
  getSlotDetail: vi.fn(),
  updateSlotDetail: vi.fn(),
  lockTemplate: vi.fn().mockResolvedValue({ locker: "Admin" }),
  unlockTemplate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../main/ts/api/developer/migrationStatusApi", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../main/ts/api/developer/migrationStatusApi")
    >();
  return { ...actual, getMigrationStatus: vi.fn() };
});

const getTemplateDetail = assemblyApi.getTemplateDetail as ReturnType<
  typeof vi.fn
>;
const updateTemplateDetail = assemblyApi.updateTemplateDetail as ReturnType<
  typeof vi.fn
>;
const deleteTemplate = assemblyApi.deleteTemplate as ReturnType<typeof vi.fn>;
const getSlotDetail = assemblyApi.getSlotDetail as ReturnType<typeof vi.fn>;
const updateSlotDetail = assemblyApi.updateSlotDetail as ReturnType<
  typeof vi.fn
>;
const mockGetMigrationStatus = getMigrationStatus as unknown as ReturnType<
  typeof vi.fn
>;

const baseDetail = {
  templateId: 11,
  name: "site.base",
  label: "Base",
  assembler: "Java/global/percussion/assembly/velocityAssembler",
  mimeType: "text/html",
  templateType: "page",
  templateSource: "#header()\n$body\n",
  bindings: [
    { executionOrder: 1, variable: "$title", expression: "$sys.item.title" },
  ],
  slots: [{ name: "main" }],
};

describe("TemplateSourceEditor (#2809)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getTemplateDetail.mockReset();
    updateTemplateDetail.mockReset();
    deleteTemplate.mockReset();
    getSlotDetail.mockReset();
    getSlotDetail.mockResolvedValue({
      name: "main",
      slotLayout: { schemaVersion: 1 },
      slotStyles: { schemaVersion: 1 },
    });
    updateSlotDetail.mockReset();
    updateSlotDetail.mockResolvedValue({ name: "main" });
    mockGetMigrationStatus.mockReset();
    // Default: endpoint unreachable (non-Admin 403) → heuristic fallback.
    mockGetMigrationStatus.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    getTemplateDetail.mockResolvedValue({ ...baseDetail });
    updateTemplateDetail.mockImplementation(async (_id, body) => ({
      ...baseDetail,
      templateSource: body.templateSource ?? baseDetail.templateSource,
      bindings: body.bindings ?? baseDetail.bindings,
    }));
  });

  it("loads source and bindings", async () => {
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("design-tpl-editor-source-edit") as HTMLTextAreaElement)
        .value,
    ).toContain("#header()");
    expect(
      (screen.getByTestId("design-tpl-binding-var-0") as HTMLInputElement).value,
    ).toBe("$title");
    expect(
      (screen.getByTestId("design-tpl-editor-save") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("blocks save when a new binding is incomplete", async () => {
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-binding-add")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-binding-add"));
    const saveBtn = screen.getByTestId("design-tpl-editor-save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-validation")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-editor-validation").textContent).toMatch(
      /variable is required/i,
    );
    expect(updateTemplateDetail).not.toHaveBeenCalled();
  });

  it("saves source and binding edits", async () => {
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-tpl-editor-source-edit"), {
      target: { value: "#footer()\n" },
    });
    fireEvent.change(screen.getByTestId("design-tpl-binding-expr-0"), {
      target: { value: "$sys.item.fields.title" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-editor-save"));
    await waitFor(() => {
      expect(updateTemplateDetail).toHaveBeenCalled();
    });
    const body = updateTemplateDetail.mock.calls.at(-1)?.[1];
    expect(body.templateSource).toBe("#footer()\n");
    expect(body.bindings[0].expression).toBe("$sys.item.fields.title");
    expect(body.bindings[0].variable).toBe("$title");
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-notice").textContent).toBe(
        DESIGN_MSG.EDITOR_SAVED,
      );
    });
  });

  it("shows load error and allows back", async () => {
    getTemplateDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    const onBack = vi.fn();
    render(<TemplateSourceEditor idOrName="missing" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-error")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-editor-error").textContent).toContain(
      "(404)",
    );
    fireEvent.click(screen.getByTestId("design-tpl-editor-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("blocks save on invalid slot columns with an inline row error", async () => {
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-card-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-tpl-slot-columns-0"), {
      target: { value: "two" },
    });
    const saveBtn = screen.getByTestId("design-tpl-editor-save") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-validation")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-editor-validation").textContent).toMatch(
      /slots\[0\]\.columns/,
    );
    expect(screen.getByTestId("design-tpl-slot-validation-0").textContent).toMatch(
      /non-negative whole number/,
    );
    expect(updateTemplateDetail).not.toHaveBeenCalled();
    expect(updateSlotDetail).not.toHaveBeenCalled();
  });

  it("surfaces slot PUT failures inline on the failing row", async () => {
    updateSlotDetail.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "columns invalid" },
    });
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-card-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-tpl-slot-rootclass-0"), {
      target: { value: "qa-row" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-validation-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-slot-validation-0").textContent).toContain(
      "columns invalid",
    );
    expect(screen.getByTestId("design-tpl-editor-error")).toBeTruthy();
  });

  it("maps server slots[i] template errors back onto the row", async () => {
    updateTemplateDetail.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "slots[0] not found: main" },
    });
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-card-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-tpl-editor-source-edit"), {
      target: { value: "#footer()\n" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-slot-validation-0")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-slot-validation-0").textContent).toContain(
      "slots[0] not found: main",
    );
    expect(screen.getByTestId("design-tpl-editor-error").textContent).toContain(
      "slots[0] not found: main",
    );
  });

  it("warns about stale assembly while edits are dirty (#6478)", async () => {
    window.localStorage.clear();
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
    });
    expect(
      screen.queryByTestId("design-tpl-editor-stale-assembly"),
    ).toBeNull();
    fireEvent.change(screen.getByTestId("design-tpl-editor-source-edit"), {
      target: { value: "#footer()\n" },
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-stale-assembly"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-editor-stale-assembly").textContent,
    ).toBe(DESIGN_MSG.STALE_BANNER_UNSAVED);
    expect(
      window.localStorage.getItem(STALE_ASSEMBLY_STORAGE_KEY),
    ).toContain("site.base");
    expect(updateTemplateDetail).not.toHaveBeenCalled();
  });

  it("keeps a saved-but-unpublished banner until dismissed (#6478)", async () => {
    window.localStorage.clear();
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-tpl-editor-source-edit"), {
      target: { value: "#footer()\n" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-notice")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-editor-stale-assembly").textContent,
    ).toContain(DESIGN_MSG.STALE_BANNER_SAVED);
    fireEvent.click(screen.getByTestId("design-tpl-editor-stale-dismiss"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("design-tpl-editor-stale-assembly"),
      ).toBeNull();
    });
    expect(
      window.localStorage.getItem(STALE_ASSEMBLY_STORAGE_KEY) ?? "",
    ).not.toContain("site.base");
  });

  it("deletes from the editor after confirm", async () => {
    const onDeleted = vi.fn();
    deleteTemplate.mockResolvedValue(undefined);
    render(
      <TemplateSourceEditor
        idOrName="site.base"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-editor-delete"));
    expect(screen.getByTestId("design-tpl-delete-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("design-tpl-delete-submit"));
    await waitFor(() => {
      expect(deleteTemplate).toHaveBeenCalledWith("site.base");
    });
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
  });

  it("shows the legacy deprecation banner with runbook pointer on legacyAssembler (#7611)", async () => {
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-banner"),
      ).toBeTruthy();
    });
    const banner = screen.getByTestId("design-tpl-editor-legacy-banner");
    expect(banner.textContent).toContain(DESIGN_MSG.LEGACY_BANNER_TITLE);
    expect(
      screen.getByTestId("design-tpl-editor-legacy-runbook").textContent,
    ).toContain("admin-legacy-definition-xml-upgrade-path");
    expect(
      screen.getByTestId("design-tpl-editor-legacy-runbook").textContent,
    ).toContain("admin-xsl-legacy-assembler");
    expect(banner.textContent).toContain(DESIGN_MSG.LEGACY_BANNER_MIGRATE);
    expect(
      screen.getByTestId("design-tpl-editor-legacy-review-assembler"),
    ).toBeTruthy();
    // Migration entry action focuses the assembler picker (no save, no PUT).
    fireEvent.click(
      screen.getByTestId("design-tpl-editor-legacy-review-assembler"),
    );
    expect(document.activeElement?.id).toBe("design-tpl-assembler-select");
    expect(updateTemplateDetail).not.toHaveBeenCalled();
  });

  it("hides the legacy banner on modern assemblers (#7611)", async () => {
    getTemplateDetail.mockResolvedValue({ ...baseDetail });
    render(<TemplateSourceEditor idOrName="site.base" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
    });
    expect(
      screen.queryByTestId("design-tpl-editor-legacy-banner"),
    ).toBeNull();
  });

  it("shows live server counts when the status endpoint is reachable (#7632)", async () => {
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "LAST_POLL",
      clean: false,
      legacyFileCount: 3,
      malformedFileCount: 1,
      widgetCount: 2,
      pageCount: 1,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
      summary: "3 legacy, 1 malformed",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-counts"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-counts").textContent,
    ).toContain("3 legacy file(s), 1 malformed file(s)");
    expect(mockGetMigrationStatus).toHaveBeenCalled();
  });

  it("shows per-kind counts and detection provenance on a fresh detection (#7639)", async () => {
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "LAST_POLL",
      stale: false,
      clean: false,
      legacyFileCount: 3,
      malformedFileCount: 1,
      widgetCount: 2,
      pageCount: 1,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
      summary: "3 legacy, 1 malformed",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-kinds"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-kinds").textContent,
    ).toContain("widgets: 2, pages: 1, gadgets: 0");
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-provenance")
        .textContent,
    ).toContain("Last poll detection");
    expect(
      screen.queryByTestId("design-tpl-editor-legacy-live-stale"),
    ).toBeNull();
  });

  it("labels last-known provenance when the rescan fell back to stale (#7639)", async () => {
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "ON_DEMAND",
      stale: true,
      clean: false,
      legacyFileCount: 2,
      malformedFileCount: 1,
      widgetCount: 1,
      pageCount: 0,
      gadgetCount: 1,
      otherXmlCount: 0,
      guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
      summary: "last-known",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-provenance"),
      ).toBeTruthy();
    });
    // Last-known provenance takes precedence over the raw ON_DEMAND source.
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-provenance")
        .textContent,
    ).toContain("Last-known detection (rescan failed)");
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-kinds").textContent,
    ).toContain("widgets: 1, pages: 0, gadgets: 1");
  });

  it("renders the provenance label through its DESIGN_MSG TMX key (#7655)", async () => {
    // Marker translation for the LAST_POLL provenance key only: any other
    // key echoes so the English fallback applies. If the helper stopped
    // resolving through the catalog, the marker would never reach the DOM.
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N =
      {
        message: (key: string) =>
          key === "perc.ui.design.modern@Last poll detection"
            ? "MARKER_POLL_PROVENANCE"
            : key,
      };
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "LAST_POLL",
      stale: false,
      clean: false,
      legacyFileCount: 3,
      malformedFileCount: 1,
      widgetCount: 2,
      pageCount: 1,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
      summary: "3 legacy, 1 malformed",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-provenance"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-provenance")
        .textContent,
    ).toContain("MARKER_POLL_PROVENANCE");
  });

  it("annotates last-known counts when the rescan fell back to stale (#7638)", async () => {
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "ON_DEMAND",
      stale: true,
      clean: false,
      legacyFileCount: 2,
      malformedFileCount: 1,
      widgetCount: 1,
      pageCount: 1,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
      summary: "last-known",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-counts"),
      ).toBeTruthy();
    });
    // Counts stay visible (fail-open) with a last-known annotation, never hidden.
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-counts").textContent,
    ).toContain("2 legacy file(s), 1 malformed file(s)");
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-stale").textContent,
    ).toBe(DESIGN_MSG.LEGACY_BANNER_LIVE_STALE);
  });

  it("shows no stale note on a fresh detection (#7638)", async () => {
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "LAST_POLL",
      stale: false,
      clean: false,
      legacyFileCount: 3,
      malformedFileCount: 1,
      widgetCount: 2,
      pageCount: 1,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
      summary: "3 legacy, 1 malformed",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-counts"),
      ).toBeTruthy();
    });
    expect(
      screen.queryByTestId("design-tpl-editor-legacy-live-stale"),
    ).toBeNull();
  });

  it("shows the clean statement when detection found nothing (#7632)", async () => {
    mockGetMigrationStatus.mockResolvedValue({
      detectionRan: true,
      detectionSource: "LAST_POLL",
      clean: true,
      legacyFileCount: 0,
      malformedFileCount: 0,
      widgetCount: 0,
      pageCount: 0,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: [],
      summary: "clean",
      findingsTruncated: false,
    });
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-live-counts"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-editor-legacy-live-counts").textContent,
    ).toBe(DESIGN_MSG.LEGACY_BANNER_LIVE_CLEAN);
  });

  it("falls back to the heuristic banner when the status endpoint is unreachable (#7632)", async () => {
    getTemplateDetail.mockResolvedValue({
      ...baseDetail,
      assembler: "Java/global/percussion/assembly/legacyAssembler",
    });
    render(<TemplateSourceEditor idOrName="site.legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-editor-legacy-banner"),
      ).toBeTruthy();
    });
    // Heuristic body stays; no live counts line and no error banner.
    expect(
      screen.getByTestId("design-tpl-editor-legacy-banner").textContent,
    ).toContain(DESIGN_MSG.LEGACY_BANNER_MIGRATE);
    expect(
      screen.queryByTestId("design-tpl-editor-legacy-live-counts"),
    ).toBeNull();
    expect(
      screen.queryByTestId("design-tpl-editor-legacy-live-kinds"),
    ).toBeNull();
    expect(
      screen.queryByTestId("design-tpl-editor-legacy-live-provenance"),
    ).toBeNull();
    expect(screen.queryByTestId("design-tpl-editor-error")).toBeNull();
  });
});
