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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DesignFieldPropertiesSection,
  type DesignFieldPropertiesSectionProps,
} from "../../../main/ts/developer/DesignFieldPropertiesSection";
import type { DesignFieldPropertyDraft } from "../../../main/ts/developer/developerFieldProperties";
import { DEV_MSG } from "../../../main/ts/developer/messages";

function draft(overrides: Partial<DesignFieldPropertyDraft> = {}): DesignFieldPropertyDraft {
  return {
    label: "Title",
    control: "sys_tc_textarea",
    storageSize: "255",
    defaultValue: "Untitled",
    mimeTypeMode: "default",
    mimeTypeValue: "",
    mnemonic: "T",
    errorLabel: "Title required",
    showInPreview: false,
    showClearBinary: false,
    includeInMultiFieldQuery: false,
    visibleToGlobalQuery: false,
    enableTransformation: false,
    tokenizeSearchContent: false,
    ...overrides,
  };
}

function renderSection(overrides: Partial<DesignFieldPropertiesSectionProps> = {}) {
  const onChange = vi.fn();
  const onSelectField = vi.fn();
  render(
    <DesignFieldPropertiesSection
      testPrefix="developer-sf"
      fields={[{ name: "sys_title" }, { name: "sys_body" }, { name: "" }]}
      selectedFieldName="sys_title"
      onSelectField={onSelectField}
      draft={draft()}
      disabled={false}
      onChange={onChange}
      {...overrides}
    />,
  );
  return { onChange, onSelectField };
}

describe("DesignFieldPropertiesSection", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("lists only named fields and forwards field selection", () => {
    const { onSelectField } = renderSection();
    const select = screen.getByTestId("developer-sf-fp-field") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value);
    expect(options).toEqual(["sys_title", "sys_body"]);
    expect(select.value).toBe("sys_title");
    expect(screen.getByTestId("developer-sf-field-properties")).toBeTruthy();
    fireEvent.change(select, { target: { value: "sys_body" } });
    expect(onSelectField).toHaveBeenCalledWith("sys_body");
  });

  it("disables the field selector and shows the empty message without named fields or draft", () => {
    renderSection({
      fields: [{ name: "" }],
      selectedFieldName: "",
      draft: undefined,
    });
    const select = screen.getByTestId("developer-sf-fp-field") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      DEV_MSG.FIELD_PROPS_NO_FIELD,
    ]);
    expect(screen.getByTestId("developer-sf-fp-empty").textContent).toBe(
      DEV_MSG.FIELD_PROPS_NO_FIELD,
    );
    expect(screen.queryByTestId("developer-sf-fp-label")).toBeNull();
  });

  it("renders draft values with storage size display-only and emits text updates", () => {
    const { onChange } = renderSection();
    const label = screen.getByTestId("developer-sf-fp-label") as HTMLInputElement;
    const control = screen.getByTestId("developer-sf-fp-control") as HTMLInputElement;
    const storage = screen.getByTestId(
      "developer-sf-fp-storage-size",
    ) as HTMLInputElement;
    const defaultValue = screen.getByTestId(
      "developer-sf-fp-default-value",
    ) as HTMLInputElement;
    const mnemonic = screen.getByTestId("developer-sf-fp-mnemonic") as HTMLInputElement;
    const errorLabel = screen.getByTestId(
      "developer-sf-fp-error-label",
    ) as HTMLInputElement;

    expect(label.value).toBe("Title");
    expect(control.value).toBe("sys_tc_textarea");
    expect(storage.value).toBe("255");
    expect(storage.disabled).toBe(true);
    expect(defaultValue.value).toBe("Untitled");
    expect(mnemonic.value).toBe("T");
    expect(errorLabel.value).toBe("Title required");

    fireEvent.change(label, { target: { value: "Headline" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ label: "Headline" }));
    fireEvent.change(control, { target: { value: "sys_tc_input" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ control: "sys_tc_input" }),
    );
    fireEvent.change(defaultValue, { target: { value: "None" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ defaultValue: "None" }),
    );
    fireEvent.change(errorLabel, { target: { value: "Required" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ errorLabel: "Required" }),
    );
    fireEvent.change(mnemonic, { target: { value: "AB" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ mnemonic: "A" }));
  });

  it("clears the mime value when switching back to default mode", () => {
    const { onChange } = renderSection({
      draft: draft({ mimeTypeMode: "fromSelection", mimeTypeValue: "text/css" }),
    });
    const mode = screen.getByTestId("developer-sf-fp-mime-mode") as HTMLSelectElement;
    const value = screen.getByTestId("developer-sf-fp-mime-value") as HTMLInputElement;
    expect(mode.value).toBe("fromSelection");
    expect(value.value).toBe("text/css");
    expect(value.disabled).toBe(false);

    fireEvent.change(value, { target: { value: "text/plain" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ mimeTypeValue: "text/plain" }),
    );
    fireEvent.change(mode, { target: { value: "default" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ mimeTypeMode: "default", mimeTypeValue: "" }),
    );
  });

  it("disables the mime value input while in default mode", () => {
    renderSection({ draft: draft({ mimeTypeMode: "default", mimeTypeValue: "text/css" }) });
    expect(screen.getByTestId("developer-sf-fp-mime-value")).toBeDisabled();
  });

  it("emits checkbox toggles and keeps both multi-field query aliases in sync", () => {
    const { onChange } = renderSection();
    fireEvent.click(screen.getByTestId("developer-sf-fp-show-preview"));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ showInPreview: true }));
    fireEvent.click(screen.getByTestId("developer-sf-fp-show-clear-binary"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ showClearBinary: true }),
    );
    fireEvent.click(screen.getByTestId("developer-sf-fp-enable-transformation"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ enableTransformation: true }),
    );
    fireEvent.click(screen.getByTestId("developer-sf-fp-tokenize-search"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ tokenizeSearchContent: true }),
    );
    fireEvent.click(screen.getByTestId("developer-sf-fp-multi-field-query"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        includeInMultiFieldQuery: true,
        visibleToGlobalQuery: true,
      }),
    );
  });

  it("clears both multi-field query aliases when unchecking", () => {
    const { onChange } = renderSection({
      draft: draft({
        includeInMultiFieldQuery: true,
        visibleToGlobalQuery: true,
      }),
    });
    fireEvent.click(screen.getByTestId("developer-sf-fp-multi-field-query"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        includeInMultiFieldQuery: false,
        visibleToGlobalQuery: false,
      }),
    );
  });

  it("disables every control and ignores edits when disabled", () => {
    const { onChange } = renderSection({ disabled: true });
    for (const id of [
      "developer-sf-fp-field",
      "developer-sf-fp-label",
      "developer-sf-fp-control",
      "developer-sf-fp-default-value",
      "developer-sf-fp-mime-mode",
      "developer-sf-fp-mime-value",
      "developer-sf-fp-mnemonic",
      "developer-sf-fp-error-label",
      "developer-sf-fp-show-preview",
      "developer-sf-fp-show-clear-binary",
      "developer-sf-fp-multi-field-query",
      "developer-sf-fp-enable-transformation",
      "developer-sf-fp-tokenize-search",
    ]) {
      expect(screen.getByTestId(id), id).toBeDisabled();
    }
    fireEvent.change(screen.getByTestId("developer-sf-fp-label"), {
      target: { value: "Blocked" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-fp-show-preview"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
