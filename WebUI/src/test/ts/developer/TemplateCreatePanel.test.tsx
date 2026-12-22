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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import * as contentTypesApi from "../../../main/ts/api/developer/contentTypesApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { TemplateCreatePanel } from "../../../main/ts/developer/TemplateCreatePanel";

vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/assemblyApi")>();
  return {
    ...actual,
    createTemplate: vi.fn(),
    listSlots: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return {
    ...actual,
    listContentTypes: vi.fn(),
  };
});

const createTemplate = assemblyApi.createTemplate as ReturnType<typeof vi.fn>;
const listSlots = assemblyApi.listSlots as ReturnType<typeof vi.fn>;
const listContentTypes = contentTypesApi.listContentTypes as ReturnType<typeof vi.fn>;

function nextButton(): HTMLButtonElement {
  return screen.getByTestId(
    "developer-tpl-create-wizard-next",
  ) as HTMLButtonElement;
}

function advanceToDetails(name = "qa.tpl.wizard") {
  const nameInput = screen.getByTestId("developer-tpl-create-name");
  fireEvent.change(nameInput, { target: { value: name } });
  fireEvent.click(nextButton());
}

describe("TemplateCreatePanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    createTemplate.mockReset();
    createTemplate.mockResolvedValue({
      name: "qa.tpl.wizard",
      label: "QA Wizard",
      templateId: 88,
    });
    listSlots.mockReset();
    listSlots.mockResolvedValue([
      { name: "target", label: "Target" },
      { name: "extra", label: "Extra" },
    ]);
    listContentTypes.mockReset();
    listContentTypes.mockResolvedValue([
      { name: "percPage", label: "Page", guid: { stringValue: "0-6-311" } },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("gates type Continue on a valid template name and supports Back/Escape exit", async () => {
    const onBack = vi.fn();
    render(<TemplateCreatePanel onBack={onBack} />);
    expect(screen.getByTestId("developer-tpl-create")).toBeTruthy();
    expect(nextButton().disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-tpl-create-name"), {
      target: { value: "bad name" },
    });
    expect(nextButton().disabled).toBe(true);
    expect(screen.getByTestId("developer-tpl-create-name-invalid")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-tpl-create-name"), {
      target: { value: "qa.tpl.wizard" },
    });
    expect(nextButton().disabled).toBe(false);
    fireEvent.click(nextButton());
    expect(
      screen.getByTestId("developer-tpl-create-output-format"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-tpl-create-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("submits type, output, general, slots and content types", async () => {
    const onCreated = vi.fn();
    render(<TemplateCreatePanel onBack={() => undefined} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId("developer-tpl-create-type"), {
      target: { value: "Local" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-name"), {
      target: { value: " qa.tpl.wizard " },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-label"), {
      target: { value: "QA Wizard" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-description"), {
      target: { value: "Wizard create test" },
    });
    fireEvent.click(nextButton());

    fireEvent.change(screen.getByTestId("developer-tpl-create-output-format"), {
      target: { value: "Page" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-aa-type"), {
      target: { value: "AutoIndex" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-mime-type"), {
      target: { value: "application/xhtml+xml" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-charset"), {
      target: { value: "UTF-8" },
    });
    expect(
      screen.getByTestId("developer-tpl-create-assembler").getAttribute("placeholder"),
    ).toBe(DEV_MSG.TPL_CREATE_ASSEMBLER_PLACEHOLDER);
    fireEvent.change(screen.getByTestId("developer-tpl-create-assembler"), {
      target: { value: "Java/global/percussion/assembly/velocityAssembler" },
    });
    fireEvent.click(nextButton());

    fireEvent.change(
      screen.getByTestId("developer-tpl-create-location-prefix"),
      { target: { value: "/prefix/" } },
    );
    fireEvent.change(
      screen.getByTestId("developer-tpl-create-location-suffix"),
      { target: { value: ".html" } },
    );
    fireEvent.change(screen.getByTestId("developer-tpl-create-publish-when"), {
      target: { value: "Always" },
    });
    fireEvent.change(screen.getByTestId("developer-tpl-create-global-usage"), {
      target: { value: "Defined" },
    });
    fireEvent.change(
      screen.getByTestId("developer-tpl-create-global-template"),
      { target: { value: "0-4-42" } },
    );
    fireEvent.click(nextButton());

    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-create-slot-0")).toBeTruthy();
      expect(screen.getByTestId("developer-tpl-create-ct-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-tpl-create-slot-0"));
    fireEvent.click(screen.getByTestId("developer-tpl-create-ct-0"));
    fireEvent.click(screen.getByTestId("developer-tpl-create-save"));

    await waitFor(() => {
      expect(createTemplate).toHaveBeenCalledTimes(1);
    });
    expect(createTemplate.mock.calls[0][0]).toEqual({
      name: "qa.tpl.wizard",
      label: "QA Wizard",
      description: "Wizard create test",
      templateType: "Local",
      outputFormat: "Page",
      aaType: "AutoIndex",
      mimeType: "application/xhtml+xml",
      charset: "UTF-8",
      assembler: "Java/global/percussion/assembly/velocityAssembler",
      locationPrefix: "/prefix/",
      locationSuffix: ".html",
      publishWhen: "Always",
      globalTemplateUsage: "Defined",
      globalTemplate: { stringValue: "0-4-42" },
      slots: [{ name: "target" }],
      associatedContentTypes: [
        { name: "percPage", guid: { stringValue: "0-6-311" } },
      ],
    });
    expect(onCreated).toHaveBeenCalledWith({
      name: "qa.tpl.wizard",
      label: "QA Wizard",
      templateId: 88,
    });
  });

  it("maps Global template kind to Shared type with Global output format", async () => {
    render(<TemplateCreatePanel onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-tpl-create-type"), {
      target: { value: "Global" },
    });
    advanceToDetails("qa.global.tpl");
    expect(
      (screen.getByTestId(
        "developer-tpl-create-output-format",
      ) as HTMLSelectElement).value,
    ).toBe("Global");
    expect(
      (screen.getByTestId(
        "developer-tpl-create-output-format",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
    fireEvent.click(nextButton());
    fireEvent.click(nextButton());
    fireEvent.click(screen.getByTestId("developer-tpl-create-save"));
    await waitFor(() => {
      expect(createTemplate).toHaveBeenCalledTimes(1);
    });
    const body = createTemplate.mock.calls[0][0] as Record<string, unknown>;
    expect(body.templateType).toBe("Shared");
    expect(body.outputFormat).toBe("Global");
  });

  it("surfaces 400 duplicate and 403 admin errors", async () => {
    createTemplate.mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: { message: "template name already exists: qa.dup.tpl" },
    });
    const { unmount } = render(<TemplateCreatePanel onBack={() => undefined} />);
    advanceToDetails("qa.dup.tpl");
    fireEvent.click(nextButton());
    fireEvent.click(nextButton());
    fireEvent.click(screen.getByTestId("developer-tpl-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-create-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-create-error").textContent).toContain(
      DEV_MSG.TPL_IMPORT_DUPLICATE,
    );
    unmount();

    createTemplate.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    render(<TemplateCreatePanel onBack={() => undefined} />);
    advanceToDetails("qa.forbidden.tpl");
    fireEvent.click(nextButton());
    fireEvent.click(nextButton());
    fireEvent.click(screen.getByTestId("developer-tpl-create-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-tpl-create-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-tpl-create-error").textContent).toContain(
      DEV_MSG.TPL_WRITE_FORBIDDEN,
    );
  });
});
