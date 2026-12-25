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
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import { getMigrationStatus } from "../../../main/ts/api/developer/migrationStatusApi";
import { TemplateSourceEditor } from "../../../main/ts/design/TemplateSourceEditor";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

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
const getSlotDetail = assemblyApi.getSlotDetail as ReturnType<typeof vi.fn>;
const mockGetMigrationStatus = getMigrationStatus as unknown as ReturnType<
  typeof vi.fn
>;

const VELOCITY = "Java/global/percussion/assembly/velocityAssembler";
const BINARY = "Java/global/percussion/assembly/binaryAssembler";
const HTML = "Java/global/percussion/assembly/htmlAssembler";

function detail(overrides: Record<string, unknown> = {}) {
  return {
    templateId: 11,
    name: "site.tpl",
    label: "Tpl",
    assembler: VELOCITY,
    mimeType: "text/html",
    templateType: "Shared",
    outputFormat: "Snippet",
    templateSource: "#set($x = 1)\n$body",
    bindings: [
      { executionOrder: 1, variable: "$title", expression: "$sys.item.title" },
    ],
    slots: [],
    ...overrides,
  };
}

describe("TemplateSourceEditor non-page template routing (spec 998 FR-011 / T021)", () => {
  beforeEach(() => {
    getTemplateDetail.mockReset();
    updateTemplateDetail.mockReset();
    getSlotDetail.mockReset();
    mockGetMigrationStatus.mockReset();
    mockGetMigrationStatus.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
  });

  it("opens a Velocity snippet template in the source editor with its class", async () => {
    getTemplateDetail.mockResolvedValue(detail());
    updateTemplateDetail.mockImplementation(async (_id, body) => ({
      ...detail(),
      ...body,
    }));
    render(<TemplateSourceEditor idOrName="site.tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-output-format")).toBeTruthy();
    });
    const root = screen.getByTestId("design-tpl-editor");
    expect(root.getAttribute("data-template-class")).toBe("snippet");
    expect(root.getAttribute("data-template-velocity")).toBe("true");
    expect(root.getAttribute("data-template-host")).toBe("source-editor");
    expect(root.getAttribute("data-template-binary")).toBeNull();
    expect(
      screen.getByTestId("design-tpl-editor-output-format").textContent,
    ).toBe("Snippet");
    const source = screen.getByTestId(
      "design-tpl-editor-source-edit",
    ) as HTMLTextAreaElement;
    expect(source.value).toContain("#set($x = 1)");
  });

  it("classifies a Velocity template with no output format as the velocity class", async () => {
    getTemplateDetail.mockResolvedValue(detail({ outputFormat: "" }));
    render(<TemplateSourceEditor idOrName="site.tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor")).toBeTruthy();
    });
    const root = screen.getByTestId("design-tpl-editor");
    expect(root.getAttribute("data-template-class")).toBe("velocity");
    expect(root.getAttribute("data-template-velocity")).toBe("true");
  });

  it("routes a none-page binary template to bindings editing with no text source or templateSource PUT", async () => {
    const binary = detail({
      name: "site.binary",
      label: "Binary",
      assembler: BINARY,
      mimeType: "application/octet-stream",
      outputFormat: "Binary",
      templateSource: "legacy-binary-placeholder",
    });
    getTemplateDetail.mockResolvedValue(binary);
    updateTemplateDetail.mockImplementation(async (_id, body) => ({
      ...binary,
      ...body,
    }));
    render(<TemplateSourceEditor idOrName="site.binary" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor-binary-note")).toBeTruthy();
    });
    const root = screen.getByTestId("design-tpl-editor");
    expect(root.getAttribute("data-template-class")).toBe("binary");
    expect(root.getAttribute("data-template-binary")).toBe("true");
    expect(root.getAttribute("data-template-host")).toBe("source-editor");
    expect(screen.queryByTestId("design-tpl-editor-source-edit")).toBeNull();
    expect(
      screen.getByTestId("design-tpl-editor-binary-note").textContent,
    ).toBe(
      DESIGN_MSG.EDITOR_BINARY_SOURCE_NOTE.replace(
        "perc.ui.design.modern@",
        "",
      ),
    );

    // Editing a binding marks the template dirty and saves without touching
    // templateSource (binary output comes from the bindings).
    fireEvent.change(screen.getByTestId("design-tpl-binding-expr-0"), {
      target: { value: "$sys.item.fields.photo" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-editor-save"));
    await waitFor(() => {
      expect(updateTemplateDetail).toHaveBeenCalled();
    });
    const body = updateTemplateDetail.mock.calls.at(-1)?.[1];
    expect(body.templateSource).toBeUndefined();
    expect(body.assembler).toBe(BINARY);
    expect(body.bindings[0].expression).toBe("$sys.item.fields.photo");
  });

  it("classifies a page-output template as the page layout host class", async () => {
    getTemplateDetail.mockResolvedValue(
      detail({
        assembler: HTML,
        outputFormat: "Page",
        templateSource: "<html></html>",
      }),
    );
    render(<TemplateSourceEditor idOrName="site.tpl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-editor")).toBeTruthy();
    });
    const root = screen.getByTestId("design-tpl-editor");
    expect(root.getAttribute("data-template-class")).toBe("page");
    expect(root.getAttribute("data-template-host")).toBe("page-layout");
    expect(screen.getByTestId("design-tpl-editor-source-edit")).toBeTruthy();
  });
});
