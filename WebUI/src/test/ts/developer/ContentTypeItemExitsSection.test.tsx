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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyContentTypeItemExits } from "../../../main/ts/api/developer/contentTypeItemExits";
import type { ContentTypeItemExits } from "../../../main/ts/api/developer/types";
import { ContentTypeItemExitsSection } from "../../../main/ts/developer/ContentTypeItemExitsSection";
import { DEV_MSG } from "../../../main/ts/developer/messages";

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const LISTS = [
  { key: "inputTranslations", testId: "in", label: DEV_MSG.CT_IE_INPUT },
  { key: "outputTranslations", testId: "out", label: DEV_MSG.CT_IE_OUTPUT },
  { key: "validations", testId: "val", label: DEV_MSG.CT_IE_VALIDATIONS },
  { key: "preExits", testId: "pre", label: DEV_MSG.CT_IE_PRE },
  { key: "postExits", testId: "post", label: DEV_MSG.CT_IE_POST },
] as const;

type ListKey = (typeof LISTS)[number]["key"];
type SectionProps = React.ComponentProps<typeof ContentTypeItemExitsSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    value: emptyContentTypeItemExits(),
    canEdit: true,
    onChange: vi.fn(),
    ...overrides,
  };
  const result = render(<ContentTypeItemExitsSection {...props} />);
  return { ...result, props };
}

function onChangeMock(fn: unknown): ReturnType<typeof vi.fn> {
  return fn as ReturnType<typeof vi.fn>;
}

describe("ContentTypeItemExitsSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders title/hints and five empty list editors with max-errors blank", () => {
    renderSection();
    expect(screen.getByTestId("developer-ct-item-exits")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.CT_ITEM_EXITS)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.CT_ITEM_EXITS_HINT)).toBeTruthy();
    expect(screen.getByText(DEV_MSG.CT_IE_CONDITIONS_HINT)).toBeTruthy();
    expect(screen.queryByTestId("developer-ct-ie-error")).toBeNull();
    expect(
      (screen.getByTestId("developer-ct-ie-max-errors") as HTMLInputElement).value,
    ).toBe("");

    for (const list of LISTS) {
      const prefix = `developer-ct-ie-${list.testId}`;
      // List label appears as the section heading and the add-FQN label.
      expect(screen.getAllByText(list.label).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByTestId(`${prefix}-empty`).textContent).toBe(DEV_MSG.CT_NONE);
      expect(screen.queryByTestId(`${prefix}-row-0`)).toBeNull();
      expect(
        (screen.getByTestId(`${prefix}-add-fqn`) as HTMLInputElement).disabled,
      ).toBe(false);
      expect(
        (screen.getByTestId(`${prefix}-add-param`) as HTMLInputElement).disabled,
      ).toBe(false);
      expect((screen.getByTestId(`${prefix}-add`) as HTMLButtonElement).disabled).toBe(
        true,
      );
    }
  });

  it("shows the load error alert only when loadError is present", () => {
    const { rerender, props } = renderSection({ loadError: "Could not load item exits." });
    const alert = screen.getByTestId("developer-ct-ie-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("Could not load item exits.");

    rerender(<ContentTypeItemExitsSection {...props} loadError={null} />);
    expect(screen.queryByTestId("developer-ct-ie-error")).toBeNull();
  });

  it("renders the max-errors value and emits numeric/undefined changes", () => {
    const onChange = vi.fn();
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      maxErrorsToStopValidation: 5,
      designGaps: [{ code: "CT_ITEM_EXIT_CONDITIONS", message: "x" }],
    };
    renderSection({ value, onChange });
    const maxErrors = screen.getByTestId(
      "developer-ct-ie-max-errors",
    ) as HTMLInputElement;
    expect(maxErrors.value).toBe("5");

    fireEvent.change(maxErrors, { target: { value: "12" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        maxErrorsToStopValidation: 12,
        designGaps: value.designGaps,
      }),
    );

    fireEvent.change(maxErrors, { target: { value: "0" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxErrorsToStopValidation: 0 }),
    );

    fireEvent.change(maxErrors, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxErrorsToStopValidation: undefined }),
    );
  });

  it("renders rows with extension/name, parameters, apply-when textareas, and conditions", () => {
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      inputTranslations: [
        {
          extension: "Java/global/percussion/generic/sys_ToUpperCase",
          parameters: [
            { value: "sys_title" },
            { name: "mode", value: "all" },
            { name: "flag" },
          ],
        },
        { name: "legacyName", condition: "sys_status = 1" },
      ],
      outputTranslations: [
        {
          extension: "Java/global/percussion/generic/sys_StripHtml",
          applyWhenText: "sys_folderid = 3",
        },
      ],
      validations: [
        {
          extension: "Java/global/percussion/content/sys_ValidateRequiredField",
          applyWhenText: "",
          condition: "sys_title <> ''",
        },
      ],
      preExits: [{ extension: "Java/global/percussion/pipeline/preOne" }],
      postExits: [{ extension: "Java/global/percussion/pipeline/postOne" }],
    };
    renderSection({ value });

    const firstRow = screen.getByTestId("developer-ct-ie-in-row-0");
    expect(firstRow.textContent).toContain(
      "Java/global/percussion/generic/sys_ToUpperCase",
    );
    expect(firstRow.textContent).toContain("sys_title, mode=all, flag=");
    expect(
      (screen.getByTestId("developer-ct-ie-in-apply-when-0") as HTMLTextAreaElement).value,
    ).toBe("");

    const legacyRow = screen.getByTestId("developer-ct-ie-in-row-1");
    expect(legacyRow.textContent).toContain("legacyName");
    expect(
      (screen.getByTestId("developer-ct-ie-in-apply-when-1") as HTMLTextAreaElement).value,
    ).toBe("sys_status = 1");

    const outputRow = screen.getByTestId("developer-ct-ie-out-row-0");
    expect(outputRow.textContent).toContain("Java/global/percussion/generic/sys_StripHtml");
    expect(
      (screen.getByTestId("developer-ct-ie-out-apply-when-0") as HTMLTextAreaElement).value,
    ).toBe("sys_folderid = 3");

    const validationRow = screen.getByTestId("developer-ct-ie-val-row-0");
    expect(validationRow.textContent).toContain("sys_title <> ''");
    expect(
      (screen.getByTestId("developer-ct-ie-val-apply-when-0") as HTMLTextAreaElement).value,
    ).toBe("");

    const preRow = screen.getByTestId("developer-ct-ie-pre-row-0");
    expect(preRow.textContent).toContain("Java/global/percussion/pipeline/preOne");
    expect(screen.queryByTestId("developer-ct-ie-pre-apply-when-0")).toBeNull();
    const postRow = screen.getByTestId("developer-ct-ie-post-row-0");
    expect(postRow.textContent).toContain("Java/global/percussion/pipeline/postOne");
    expect(screen.queryByTestId("developer-ct-ie-post-apply-when-0")).toBeNull();
  });

  it("emits apply-when text changes only for supported lists", () => {
    const onChange = vi.fn();
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      inputTranslations: [
        { extension: "Java/global/percussion/generic/sys_ToUpperCase", applyWhenText: "" },
      ],
    };
    renderSection({ value, onChange });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-apply-when-0"), {
      target: { value: "sys_title = 'x'" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        inputTranslations: [
          {
            extension: "Java/global/percussion/generic/sys_ToUpperCase",
            applyWhenText: "sys_title = 'x'",
          },
        ],
      }),
    );
  });

  it("enables add only for a non-blank FQN and adds with trimmed values", () => {
    const onChange = vi.fn();
    renderSection({ onChange });
    const fqn = screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement;
    const param = screen.getByTestId("developer-ct-ie-in-add-param") as HTMLInputElement;
    const add = screen.getByTestId("developer-ct-ie-in-add") as HTMLButtonElement;

    expect(add.disabled).toBe(true);
    fireEvent.change(fqn, { target: { value: "   " } });
    expect(add.disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(fqn, {
      target: { value: "  Java/global/percussion/generic/sys_ToUpperCase  " },
    });
    fireEvent.change(param, { target: { value: "  sys_title  " } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChangeMock(onChange).mock.calls[0][0] as ContentTypeItemExits;
    expect(next.inputTranslations).toEqual([
      {
        extension: "Java/global/percussion/generic/sys_ToUpperCase",
        parameters: [{ value: "sys_title" }],
      },
    ]);
    expect(fqn.value).toBe("");
    expect(param.value).toBe("");
    expect(add.disabled).toBe(true);
  });

  it("adds without a parameters list when no parameter is supplied", () => {
    const onChange = vi.fn();
    renderSection({ onChange });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-add-fqn"), {
      target: { value: "Java/global/percussion/generic/sys_ToUpperCase" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-add"));
    const next = onChangeMock(onChange).mock.calls[0][0] as ContentTypeItemExits;
    expect(next.inputTranslations).toEqual([
      { extension: "Java/global/percussion/generic/sys_ToUpperCase" },
    ]);
  });

  it.each(LISTS)(
    "adds through the $testId list editor into $key only",
    ({ key, testId }) => {
      const onChange = vi.fn();
      renderSection({ onChange });
      const prefix = `developer-ct-ie-${testId}`;
      fireEvent.change(screen.getByTestId(`${prefix}-add-fqn`), {
        target: { value: `Java/global/percussion/${testId}/ext` },
      });
      fireEvent.click(screen.getByTestId(`${prefix}-add`));

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChangeMock(onChange).mock.calls[0][0] as ContentTypeItemExits;
      expect(next[key as ListKey]).toEqual([
        { extension: `Java/global/percussion/${testId}/ext` },
      ]);
      for (const other of LISTS) {
        if (other.key === key) continue;
        expect(next[other.key as ListKey]).toEqual([]);
      }
      expect((screen.getByTestId(`${prefix}-add-fqn`) as HTMLInputElement).value).toBe(
        "",
      );
    },
  );

  it("keeps per-list add drafts independent", () => {
    const onChange = vi.fn();
    renderSection({ onChange });
    fireEvent.change(screen.getByTestId("developer-ct-ie-in-add-fqn"), {
      target: { value: "Java/global/percussion/generic/sys_ToUpperCase" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-ie-out-add-fqn"), {
      target: { value: "Java/global/percussion/generic/sys_StripHtml" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-add"));

    expect(
      (screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement).value,
    ).toBe("");
    expect(
      (screen.getByTestId("developer-ct-ie-out-add-fqn") as HTMLInputElement).value,
    ).toBe("Java/global/percussion/generic/sys_StripHtml");
  });

  it("adds on Enter in the FQN input and ignores other keys and blank input", () => {
    const onChange = vi.fn();
    renderSection({ onChange });
    const fqn = screen.getByTestId("developer-ct-ie-in-add-fqn");

    fireEvent.change(fqn, { target: { value: "Java/global/percussion/generic/sys_ToUpperCase" } });
    fireEvent.keyDown(fqn, { key: "a" });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(fqn, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChangeMock(onChange).mock.calls[0][0] as ContentTypeItemExits;
    expect(next.inputTranslations?.[0]?.extension).toBe(
      "Java/global/percussion/generic/sys_ToUpperCase",
    );
    expect((fqn as HTMLInputElement).value).toBe("");

    fireEvent.keyDown(fqn, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("ignores a duplicate extension (case-insensitive) and clears the draft", () => {
    const onChange = vi.fn();
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      inputTranslations: [
        { extension: "Java/global/percussion/generic/sys_ToUpperCase" },
      ],
    };
    renderSection({ value, onChange });
    const fqn = screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement;
    fireEvent.change(fqn, {
      target: { value: "java/global/percussion/generic/sys_touppercase" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ie-in-add"));
    expect(onChange).not.toHaveBeenCalled();
    expect(fqn.value).toBe("");
  });

  it("removes a row by index, preserves siblings, and labels the remove button", () => {
    const onChange = vi.fn();
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      preExits: [
        { extension: "Java/global/percussion/pipeline/preA" },
        { extension: "Java/global/percussion/pipeline/preB" },
        { extension: "Java/global/percussion/pipeline/preC" },
      ],
      maxErrorsToStopValidation: 4,
      designGaps: [{ code: "CT_ITEM_EXIT_CONDITIONS", message: "x" }],
    };
    renderSection({ value, onChange });
    const remove = screen.getByTestId("developer-ct-ie-pre-remove-1");
    expect(remove.getAttribute("aria-label")).toBe(
      `Remove ${DEV_MSG.CT_IE_PRE} Java/global/percussion/pipeline/preB`,
    );
    expect(remove.textContent).toBe(DEV_MSG.CT_ASSOC_REMOVE);

    fireEvent.click(remove);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        preExits: [
          { extension: "Java/global/percussion/pipeline/preA" },
          { extension: "Java/global/percussion/pipeline/preC" },
        ],
        maxErrorsToStopValidation: 4,
        designGaps: value.designGaps,
      }),
    );
  });

  it("removes the last remaining row from a list", () => {
    const onChange = vi.fn();
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      postExits: [{ extension: "Java/global/percussion/pipeline/onlyPost" }],
    };
    renderSection({ value, onChange });
    fireEvent.click(screen.getByTestId("developer-ct-ie-post-remove-0"));
    const next = onChangeMock(onChange).mock.calls[0][0] as ContentTypeItemExits;
    expect(next.postExits).toEqual([]);
  });

  it("disables every control and ignores edits when canEdit is false", () => {
    const onChange = vi.fn();
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      maxErrorsToStopValidation: 3,
      inputTranslations: [
        {
          extension: "Java/global/percussion/generic/sys_ToUpperCase",
          applyWhenText: "sys_title = 'x'",
        },
      ],
    };
    renderSection({ value, canEdit: false, onChange });

    const maxErrors = screen.getByTestId(
      "developer-ct-ie-max-errors",
    ) as HTMLInputElement;
    expect(maxErrors.disabled).toBe(true);
    fireEvent.change(maxErrors, { target: { value: "9" } });

    for (const list of LISTS) {
      const prefix = `developer-ct-ie-${list.testId}`;
      const fqn = screen.getByTestId(`${prefix}-add-fqn`) as HTMLInputElement;
      const param = screen.getByTestId(`${prefix}-add-param`) as HTMLInputElement;
      const add = screen.getByTestId(`${prefix}-add`) as HTMLButtonElement;
      expect(fqn.disabled).toBe(true);
      expect(fqn.getAttribute("aria-disabled")).toBe("true");
      expect(fqn.readOnly).toBe(true);
      expect(param.disabled).toBe(true);
      expect(param.getAttribute("aria-disabled")).toBe("true");
      expect(param.readOnly).toBe(true);
      expect(add.disabled).toBe(true);
      fireEvent.change(fqn, { target: { value: "Java/global/percussion/x" } });
      fireEvent.keyDown(fqn, { key: "Enter" });
      fireEvent.change(param, { target: { value: "p" } });
      fireEvent.click(add);
    }

    const textarea = screen.getByTestId(
      "developer-ct-ie-in-apply-when-0",
    ) as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);
    expect(textarea.readOnly).toBe(true);
    expect(textarea.getAttribute("aria-disabled")).toBe("true");
    fireEvent.change(textarea, { target: { value: "sys_title = 'y'" } });

    const remove = screen.getByTestId(
      "developer-ct-ie-in-remove-0",
    ) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);
    fireEvent.click(remove);

    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps supported-list textareas editable when canEdit is true", () => {
    const value: ContentTypeItemExits = {
      ...emptyContentTypeItemExits(),
      inputTranslations: [
        { extension: "Java/global/percussion/generic/sys_ToUpperCase", applyWhenText: "" },
      ],
    };
    renderSection({ value, canEdit: true });
    const textarea = screen.getByTestId(
      "developer-ct-ie-in-apply-when-0",
    ) as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(false);
    expect(textarea.readOnly).toBe(false);
    expect(textarea.getAttribute("aria-disabled")).toBeNull();
    const fqn = screen.getByTestId("developer-ct-ie-in-add-fqn") as HTMLInputElement;
    expect(fqn.disabled).toBe(false);
    expect(fqn.getAttribute("aria-disabled")).toBeNull();
    expect(fqn.readOnly).toBe(false);
    expect(
      (screen.getByTestId("developer-ct-ie-in-remove-0") as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
