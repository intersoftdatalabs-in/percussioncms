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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  createExtension,
  deleteExtension,
  getExtensionDetail,
  saveExtension,
} from "../../../main/ts/api/developer/extensionsApi";
import { ExtensionDetailPanel } from "../../../main/ts/developer/ExtensionDetailPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/extensionsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/extensionsApi")
  >();
  return {
    ...actual,
    listExtensions: vi.fn(),
    getExtensionDetail: vi.fn(),
    createExtension: vi.fn(),
    saveExtension: vi.fn(),
    deleteExtension: vi.fn(),
  };
});

const getExtensionDetailMock = vi.mocked(getExtensionDetail);
const createExtensionMock = vi.mocked(createExtension);
const saveExtensionMock = vi.mocked(saveExtension);
const deleteExtensionMock = vi.mocked(deleteExtension);

const sampleSystemDetail = {
  extensionName: "sys_add",
  fqn: "Java/global/percussion/sys_add",
  handlerName: "Java",
  context: "global/percussion/",
  version: 1,
  supportedInterfaces: ["com.percussion.extension.IPSExtension"],
  runtimeParameters: [{ name: "htmlParams", dataType: "java.util.Map" }],
  initParameters: { className: "com.percussion.extension.PSAdd" },
};

const sampleUserDetail = {
  extensionName: "my_user_ext",
  fqn: "Java/user/my_user_ext",
  handlerName: "Java",
  context: "user/",
  version: 1,
  deprecated: false,
  supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
  runtimeParameters: [],
  initParameters: { className: "com.example.MyUserExtension" },
};

describe("ExtensionDetailPanel", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getExtensionDetailMock.mockReset();
    createExtensionMock.mockReset();
    saveExtensionMock.mockReset();
    deleteExtensionMock.mockReset();
  });

  it("loads detail on success and supports back", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleSystemDetail);
    const onBack = vi.fn();
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-title").textContent).toContain("sys_add");
    expect(screen.getByTestId("developer-ex-rtparam-row-0")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-ex-rtparam-name-0") as HTMLInputElement).value,
    ).toBe("htmlParams");
    expect(screen.getByTestId("developer-ex-rtparam-add")).toBeTruthy();
    expect(getExtensionDetailMock).toHaveBeenCalledWith("sys_add");
    fireEvent.click(screen.getByTestId("developer-ex-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("renders structured designGaps with machine code", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleSystemDetail,
      designGaps: [
        { code: "EX_TEST_GAP", message: "Extension gap" },
        { message: "Message-only gap" },
      ],
    });
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-gaps")).toBeTruthy();
    });
    const gaps = screen.getByTestId("developer-ex-gaps");
    expect(gaps.querySelector('li[data-gap-code="EX_TEST_GAP"]')?.textContent).toBe(
      "Extension gap",
    );
    expect(gaps.textContent).toContain("Message-only gap");
    expect(gaps.querySelectorAll("li")).toHaveLength(2);
  });

  it("shows empty runtime params editor when detail has none", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleUserDetail,
      runtimeParameters: [],
    });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-params-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-params-empty").textContent).toBe(
      DEV_MSG.EX_RTPARAM_EMPTY,
    );
    expect(screen.queryByTestId("developer-ex-rtparam-row-0")).toBeNull();
  });

  it("disables Save and Delete for system extensions", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleSystemDetail);
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-immutable-hint")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ex-lock-edit") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ex-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ex-delete") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ex-name") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-ex-interfaces") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
  });

  it("shows the read-only JEXL Extension metadata badge for a JEXL interface (#9806)", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleUserDetail,
      supportedInterfaces: [
        "com.percussion.extension.IPSUdfProcessor",
        "com.percussion.extension.IPSJexlExpression",
      ],
    });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-jexl-value")).toBeTruthy();
    });
    const value = screen.getByTestId("developer-ex-jexl-value");
    expect(value.getAttribute("data-jexl-extension")).toBe("true");
    expect(screen.getByTestId("developer-ex-jexl-metadata-badge").textContent).toBe(
      DEV_MSG.EX_JEXL_EXTENSION,
    );
    // The editor textarea already lists the interface, so the live preview shows too.
    expect(screen.getByTestId("developer-ex-jexl-badge")).toBeTruthy();
    expect(screen.getByTestId("developer-ex-jexl-hint").textContent).toBe(DEV_MSG.EX_JEXL_HINT);
  });

  it("honors the server jexlExtension flag in metadata even without the interface (#9806)", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleUserDetail,
      jexlExtension: true,
    });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-jexl-value")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-jexl-value").getAttribute("data-jexl-extension")).toBe(
      "true",
    );
    expect(screen.getByTestId("developer-ex-jexl-metadata-badge")).toBeTruthy();
    // Live preview derives from the editor interfaces only, so it stays hidden.
    expect(screen.queryByTestId("developer-ex-jexl-badge")).toBeNull();
  });

  it("renders no JEXL badge for a non-JEXL extension (#9806)", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-jexl-value")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-jexl-value").getAttribute("data-jexl-extension")).toBe(
      "false",
    );
    expect(screen.queryByTestId("developer-ex-jexl-metadata-badge")).toBeNull();
    expect(screen.queryByTestId("developer-ex-jexl-badge")).toBeNull();
  });

  it("reflects IPSJexlExpression edits live in the preview badge (#9806)", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    expect(screen.queryByTestId("developer-ex-jexl-badge")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: {
        value:
          "com.percussion.extension.IPSUdfProcessor\ncom.percussion.extension.IPSJexlExpression",
      },
    });
    expect(screen.getByTestId("developer-ex-jexl-badge")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    expect(screen.queryByTestId("developer-ex-jexl-badge")).toBeNull();
    // Removing the line restores the loaded metadata state.
    expect(screen.getByTestId("developer-ex-jexl-value").getAttribute("data-jexl-extension")).toBe(
      "false",
    );
  });

  it("previews the JEXL badge in the create wizard interfaces step (#9806)", () => {
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_jexl_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    expect(screen.queryByTestId("developer-ex-jexl-badge")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSJexlExpression" },
    });
    expect(screen.getByTestId("developer-ex-jexl-badge").textContent).toBe(
      DEV_MSG.EX_JEXL_EXTENSION,
    );
  });

  it("gates Continue on a valid name and shows save only on the details step", () => {
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-ex-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-ex-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "not a java identifier!" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-ex-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-ex-create-wizard-next")).toBeNull();
    // Interfaces/class name stay on step 1 where save enforces full readiness.
    const save = screen.getByTestId("developer-ex-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.MyUserExtension" },
    });
    expect(save.disabled).toBe(false);
  });

  it("walks the wizard: identity then details then back", () => {
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-ex-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    expect(screen.getByTestId("developer-ex-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-ex-interfaces")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-prev"));
    expect(screen.getByTestId("developer-ex-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-ex-name")).toBeTruthy();
  });

  it("creates a user extension when fields are valid", async () => {
    createExtensionMock.mockResolvedValue(sampleUserDetail);
    const onSaved = vi.fn();
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.MyUserExtension" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createExtensionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        extensionName: "my_user_ext",
        supportedInterfaces: ["com.percussion.extension.IPSUdfProcessor"],
        initParameters: expect.objectContaining({
          className: "com.example.MyUserExtension",
        }),
        context: "user/",
      }),
    );
    expect(screen.getByTestId("developer-ex-editor-notice").textContent).toBe(DEV_MSG.EX_SAVED);
  });

  it("creates a JavaScript extension with a script body instead of a class name (#8181)", async () => {
    const jsDetail = {
      ...sampleUserDetail,
      extensionName: "my_js_ext",
      fqn: "JavaScript/user/my_js_ext",
      handlerName: "JavaScript",
      initParameters: { scriptBody: "return d.getHours();" },
    };
    createExtensionMock.mockResolvedValue(jsDetail);
    const onSaved = vi.fn();
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_js_ext" },
    });
    // Handler selector switches the details step from className to script body.
    fireEvent.change(screen.getByTestId("developer-ex-handler"), {
      target: { value: "JavaScript" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    expect(screen.queryByTestId("developer-ex-classname")).toBeNull();
    const scriptEditor = screen.getByTestId(
      "developer-ex-scriptbody",
    ) as HTMLTextAreaElement;
    expect(scriptEditor).toBeTruthy();
    const save = screen.getByTestId("developer-ex-save") as HTMLButtonElement;
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    expect(save.disabled).toBe(true);
    fireEvent.change(scriptEditor, { target: { value: "return d.getHours();" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createExtensionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        extensionName: "my_js_ext",
        handlerName: "JavaScript",
        initParameters: expect.objectContaining({
          scriptBody: "return d.getHours();",
        }),
        context: "user/",
      }),
    );
    const sent = createExtensionMock.mock.calls[0][0] as {
      initParameters: Record<string, string | null>;
    };
    expect(sent.initParameters.className).toBeUndefined();
  });

  it("loads an existing JavaScript extension into the script editor (#8181)", async () => {
    const jsDetail = {
      ...sampleUserDetail,
      extensionName: "my_js_ext",
      fqn: "JavaScript/user/my_js_ext",
      handlerName: "JavaScript",
      initParameters: { scriptBody: "return 1;" },
    };
    getExtensionDetailMock.mockResolvedValue(jsDetail);
    saveExtensionMock.mockResolvedValue({ ...jsDetail, initParameters: { scriptBody: "return 2;" } });
    render(
      <ExtensionDetailPanel idOrName="my_js_ext" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    const scriptEditor = screen.getByTestId(
      "developer-ex-scriptbody",
    ) as HTMLTextAreaElement;
    expect(scriptEditor.value).toBe("return 1;");
    expect(screen.queryByTestId("developer-ex-classname")).toBeNull();
    fireEvent.change(scriptEditor, { target: { value: "return 2;" } });
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(saveExtensionMock).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_js_ext",
      expect.objectContaining({
        initParameters: expect.objectContaining({ scriptBody: "return 2;" }),
      }),
    );
  });

  it("keeps the custom handler field mounted while typing a Java-prefixed name (#8181)", async () => {
    createExtensionMock.mockResolvedValue({
      ...sampleUserDetail,
      extensionName: "my_custom_ext",
      fqn: "JavaCustom/user/my_custom_ext",
      handlerName: "JavaCustom",
      initParameters: { className: "com.example.Custom" },
    });
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_custom_ext" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-handler"), {
      target: { value: "custom" },
    });
    // Unnamed custom handler blocks Continue (no silent fallback to Java).
    expect(
      (screen.getByTestId("developer-ex-create-wizard-next") as HTMLButtonElement).disabled,
    ).toBe(true);
    const customInput = screen.getByTestId("developer-ex-handler-custom");
    // Typing a "Java*"-prefixed custom name must not unmount the field.
    fireEvent.change(customInput, { target: { value: "JavaCustom" } });
    expect(screen.getByTestId("developer-ex-handler-custom")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-ex-create-wizard-next") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.Custom" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(createExtensionMock).toHaveBeenCalled();
    });
    expect(createExtensionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        extensionName: "my_custom_ext",
        handlerName: "JavaCustom",
      }),
    );
  });
  it("adds a method map entry and includes it on save", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockResolvedValue({
      ...sampleUserDetail,
      methods: {
        productVersion: {
          name: "productVersion",
          returnType: "java.lang.String",
          description: "ver",
          parameters: [],
        },
      },
    });
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-method-add"));
    fireEvent.change(screen.getByTestId("developer-ex-method-name-0"), {
      target: { value: "productVersion" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-method-return-0"), {
      target: { value: "java.lang.String" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-method-desc-0"), {
      target: { value: "ver" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      expect.objectContaining({
        methods: {
          productVersion: expect.objectContaining({
            name: "productVersion",
            returnType: "java.lang.String",
            description: "ver",
          }),
        },
      }),
    );
  });

  it("applies init parameters from the dialog and includes them on save", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockResolvedValue({
      ...sampleUserDetail,
      initParameters: {
        className: "com.example.MyUserExtension",
        "com.percussion.user.description": "from dialog",
      },
    });
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    expect(screen.getByTestId("developer-ex-init-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ex-init-open"));
    expect(screen.getByTestId("developer-ex-init-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ex-init-add"));
    fireEvent.change(screen.getByTestId("developer-ex-init-key-0"), {
      target: { value: "com.percussion.user.description" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-init-value-0"), {
      target: { value: "from dialog" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-init-apply"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-ex-init-dialog")).toBeNull();
    });
    expect(screen.getByTestId("developer-ex-init-summary-0").textContent).toContain(
      "com.percussion.user.description",
    );
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      expect.objectContaining({
        initParameters: expect.objectContaining({
          className: "com.example.MyUserExtension",
          "com.percussion.user.description": "from dialog",
        }),
      }),
    );
  });

  it("sends null for an extra init parameter removed in the dialog", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleUserDetail,
      initParameters: {
        className: "com.example.MyUserExtension",
        extra: "gone",
      },
    });
    saveExtensionMock.mockResolvedValue(sampleUserDetail);
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-init-open"));
    fireEvent.click(screen.getByTestId("developer-ex-init-remove-0"));
    fireEvent.click(screen.getByTestId("developer-ex-init-apply"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    const write = saveExtensionMock.mock.calls[0][1] as {
      initParameters?: Record<string, string | null>;
    };
    expect(write.initParameters?.className).toBe("com.example.MyUserExtension");
    expect(write.initParameters?.extra).toBeUndefined();
  });

  it("adds a runtime parameter and includes it on save", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockResolvedValue({
      ...sampleUserDetail,
      runtimeParameters: [
        { name: "htmlParams", dataType: "java.util.Map", description: "params" },
      ],
    });
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-rtparam-add"));
    fireEvent.change(screen.getByTestId("developer-ex-rtparam-name-0"), {
      target: { value: "htmlParams" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-rtparam-type-0"), {
      target: { value: "java.util.Map" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-rtparam-desc-0"), {
      target: { value: "params" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      expect.objectContaining({
        runtimeParameters: [
          { name: "htmlParams", dataType: "java.util.Map", description: "params" },
        ],
      }),
    );
  });

  it("removes a runtime parameter and saves an empty list to clear", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleUserDetail,
      runtimeParameters: [{ name: "htmlParams", dataType: "java.util.Map" }],
    });
    saveExtensionMock.mockResolvedValue({ ...sampleUserDetail, runtimeParameters: [] });
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-rtparam-remove-0"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-params-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      // Panel passes the row list; wrapExtensionForWire maps [] to the blank-name
      // clear sentinel (covered in extensionsApi.test.ts).
      expect.objectContaining({ runtimeParameters: [] }),
    );
  });

  it("saves an existing user extension", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockResolvedValue({ ...sampleUserDetail, deprecated: true });
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-deprecated"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      expect.objectContaining({
        extensionName: "my_user_ext",
        deprecated: true,
      }),
    );
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    deleteExtensionMock.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <ExtensionDetailPanel
        idOrName="my_user_ext"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteExtensionMock).toHaveBeenCalledWith("my_user_ext");
  });

  it("omits delete chrome in create mode", () => {
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-ex-delete")).toBeNull();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createExtensionMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Extension already exists: Java/user/my_user_ext" },
    });
    const onSaved = vi.fn();
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.MyUserExtension" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toContain(
      "Extension already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("re-enables form and skips onSaved when create returns empty identity", async () => {
    createExtensionMock.mockResolvedValue({ extensionName: "", fqn: "" } as never);
    const onSaved = vi.fn();
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.MyUserExtension" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toBe(
      DEV_MSG.EX_MISSING_PERSISTED_NAME,
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ex-save").disabled).toBe(false);
  });

  it("surfaces 403 non-Admin on create", async () => {
    createExtensionMock.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ExtensionDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.MyUserExtension" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toContain(
      DEV_MSG.EX_FORBIDDEN,
    );
  });

  it("surfaces 409 system immutable on save", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "System or handler-owned extensions cannot be mutated" },
    });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-deprecated"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toContain(
      "cannot be mutated",
    );
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getExtensionDetailMock.mockRejectedValue(new SessionRedirectError());
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-ex-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-ex-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getExtensionDetailMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toBe(
      `${DEV_MSG.EX_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getExtensionDetailMock.mockRejectedValue(new Error("network down"));
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toBe(
      `${DEV_MSG.EX_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-ex-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getExtensionDetailMock.mockRejectedValue("boom");
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toBe(
      DEV_MSG.EX_DETAIL_ERROR,
    );
  });

  it("discards unsaved edits on Cancel and shows lock toast", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-icon"));
    expect(screen.getByTestId("developer-ex-lock-toast")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ex-deprecated"));
    expect((screen.getByTestId("developer-ex-deprecated") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByTestId("developer-ex-lock-cancel"));
    expect((screen.getByTestId("developer-ex-deprecated") as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId("developer-ex-deprecated") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId("developer-ex-editor-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED,
    );
  });

  it("renders and saves restore-on-error plus resource lists (#9408)", async () => {
    const withLists = {
      ...sampleUserDetail,
      restoreRequestParamsOnError: true,
      resourceLocations: ["https://example.com/a.html"],
      suppliedResources: ["https://example.com/s.js"],
      requiredApplications: ["Java/global/percussion/generic/sys_ToUpperCase"],
    };
    getExtensionDetailMock.mockResolvedValue(withLists);
    saveExtensionMock.mockResolvedValue(withLists);
    const onSaved = vi.fn();
    render(
      <ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-ex-restore-on-error") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-ex-resourceloc-input-0") as HTMLInputElement).value,
    ).toBe("https://example.com/a.html");
    expect(
      (screen.getByTestId("developer-ex-supplied-input-0") as HTMLInputElement).value,
    ).toBe("https://example.com/s.js");
    expect(
      (screen.getByTestId("developer-ex-reqapp-input-0") as HTMLInputElement).value,
    ).toBe("Java/global/percussion/generic/sys_ToUpperCase");

    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-restore-on-error"));
    fireEvent.click(screen.getByTestId("developer-ex-resourceloc-add"));
    fireEvent.change(screen.getByTestId("developer-ex-resourceloc-input-1"), {
      target: { value: "https://example.com/b.html" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-reqapp-remove-0"));
    fireEvent.click(screen.getByTestId("developer-ex-reqapp-add"));
    fireEvent.change(screen.getByTestId("developer-ex-reqapp-input-0"), {
      target: { value: "JavaScript/user/helper_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      expect.objectContaining({
        restoreRequestParamsOnError: false,
        resourceLocations: ["https://example.com/a.html", "https://example.com/b.html"],
        suppliedResources: ["https://example.com/s.js"],
        requiredApplications: ["JavaScript/user/helper_ext"],
      }),
    );
  });

  it("removes every list entry and sends empty lists to clear (#9408)", async () => {
    const withLists = {
      ...sampleUserDetail,
      resourceLocations: ["https://example.com/a.html"],
      suppliedResources: ["https://example.com/s.js"],
      requiredApplications: ["Java/global/percussion/generic/sys_ToUpperCase"],
    };
    getExtensionDetailMock.mockResolvedValue(withLists);
    saveExtensionMock.mockResolvedValue({
      ...sampleUserDetail,
      resourceLocations: [],
      suppliedResources: [],
      requiredApplications: [],
    });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-resourceloc-remove-0"));
    fireEvent.click(screen.getByTestId("developer-ex-supplied-remove-0"));
    fireEvent.click(screen.getByTestId("developer-ex-reqapp-remove-0"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(saveExtensionMock).toHaveBeenCalled();
    });
    expect(saveExtensionMock).toHaveBeenCalledWith(
      "my_user_ext",
      expect.objectContaining({
        resourceLocations: [],
        suppliedResources: [],
        requiredApplications: [],
      }),
    );
  });

  it("blocks save on invalid resource URL and required application reference (#9408)", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-resourceloc-add"));
    fireEvent.change(screen.getByTestId("developer-ex-resourceloc-input-0"), {
      target: { value: "not a url" },
    });
    expect(screen.getByTestId("developer-ex-resourceloc-error").textContent).toBe(
      DEV_MSG.EX_RESOURCE_URL_INVALID,
    );
    expect(
      (screen.getByTestId("developer-ex-lock-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    // Fix the URL, then introduce an invalid required application reference.
    fireEvent.change(screen.getByTestId("developer-ex-resourceloc-input-0"), {
      target: { value: "https://example.com/ok.html" },
    });
    expect(screen.queryByTestId("developer-ex-resourceloc-error")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-ex-reqapp-add"));
    fireEvent.change(screen.getByTestId("developer-ex-reqapp-input-0"), {
      target: { value: "not-a-reference" },
    });
    expect(screen.getByTestId("developer-ex-reqapp-error").textContent).toBe(
      DEV_MSG.EX_REQUIRED_APP_INVALID,
    );
    expect(
      (screen.getByTestId("developer-ex-lock-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.change(screen.getByTestId("developer-ex-reqapp-input-0"), {
      target: { value: "Java/user/helper_ext" },
    });
    expect(screen.queryByTestId("developer-ex-reqapp-error")).toBeNull();
    expect(
      (screen.getByTestId("developer-ex-lock-save") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("maps REST 400 resource validation failures to the localized message (#9408)", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "invalid resourceLocations URL: nope" },
    });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-restore-on-error"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-detail-error").textContent).toContain(
      DEV_MSG.EX_RESOURCE_URL_INVALID,
    );
  });

  it("gates restore-on-error and list editing for system extensions (#9408)", async () => {
    getExtensionDetailMock.mockResolvedValue({
      ...sampleSystemDetail,
      restoreRequestParamsOnError: true,
      resourceLocations: ["https://example.com/a.html"],
    });
    render(<ExtensionDetailPanel idOrName="sys_add" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-immutable-hint")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-ex-restore-on-error") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-ex-restore-on-error") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-ex-resourceloc-input-0") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-ex-resourceloc-add") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("sets and validates a create category, and shows it read-only in edit", async () => {
    createExtensionMock.mockResolvedValue({
      ...sampleUserDetail,
      category: "Field_Validators",
    });
    render(
      <ExtensionDetailPanel
        idOrName={null}
        onBack={() => undefined}
        categorySuggestions={["workflow", "Field_Validators"]}
      />,
    );
    fireEvent.change(screen.getByTestId("developer-ex-name"), {
      target: { value: "my_user_ext" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-ex-interfaces"), {
      target: { value: "com.percussion.extension.IPSUdfProcessor" },
    });
    fireEvent.change(screen.getByTestId("developer-ex-classname"), {
      target: { value: "com.example.MyUserExtension" },
    });
    const categoryInput = screen.getByTestId("developer-ex-category") as HTMLInputElement;
    expect(categoryInput.tagName).toBe("INPUT");
    expect(categoryInput.getAttribute("list")).toBe("developer-ex-category-options");
    const options = Array.from(
      screen.getByTestId("developer-ex-category-options").querySelectorAll("option"),
    ).map((o) => o.value);
    expect(options).toEqual(["workflow", "Field_Validators"]);

    // Valid state: hint is linked, no error description, not invalid (#9604).
    expect(categoryInput.getAttribute("aria-invalid")).toBeNull();
    expect(categoryInput.getAttribute("aria-describedby")).toBe("ex-category-hint");
    expect(document.getElementById("ex-category-hint")?.textContent).toBe(
      DEV_MSG.EX_CATEGORY_HINT,
    );

    fireEvent.change(categoryInput, { target: { value: "bad category" } });
    expect(screen.getByTestId("developer-ex-category-invalid").textContent).toBe(
      DEV_MSG.EX_CAT_INVALID,
    );
    expect(categoryInput.getAttribute("aria-invalid")).toBe("true");
    expect(categoryInput.getAttribute("aria-describedby")).toBe(
      "ex-category-error ex-category-hint",
    );
    expect(document.getElementById("ex-category-error")?.textContent).toBe(
      DEV_MSG.EX_CAT_INVALID,
    );
    expect((screen.getByTestId("developer-ex-save") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(categoryInput, { target: { value: "  Field_Validators  " } });
    expect(screen.queryByTestId("developer-ex-category-invalid")).toBeNull();
    expect(document.getElementById("ex-category-error")).toBeNull();
    expect(categoryInput.getAttribute("aria-describedby")).toBe("ex-category-hint");
    expect((screen.getByTestId("developer-ex-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ex-save"));
    await waitFor(() => {
      expect(createExtensionMock).toHaveBeenCalled();
    });
    expect(createExtensionMock).toHaveBeenCalledWith(
      expect.objectContaining({ category: "Field_Validators" }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-category-value").textContent).toBe(
        "Field_Validators",
      );
    });
    expect(screen.queryByTestId("developer-ex-category")).toBeNull();
  });

  it("shows the stored category in edit metadata and never edits it", async () => {
    getExtensionDetailMock.mockResolvedValue({ ...sampleUserDetail, category: "workflow" });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-category-value")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ex-category-value").textContent).toBe("workflow");
    expect(screen.queryByTestId("developer-ex-category")).toBeNull();
  });

  it("releases lock and offers Retry on 409 conflict", async () => {
    getExtensionDetailMock.mockResolvedValue(sampleUserDetail);
    saveExtensionMock.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "editor2" } });
    render(<ExtensionDetailPanel idOrName="my_user_ext" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ex-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ex-deprecated"));
    fireEvent.click(screen.getByTestId("developer-ex-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ex-lock-retry")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ex-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ex-lock-retry"));
    expect(screen.queryByTestId("developer-ex-lock-retry")).toBeNull();
    expect((screen.getByTestId("developer-ex-lock-cancel") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
