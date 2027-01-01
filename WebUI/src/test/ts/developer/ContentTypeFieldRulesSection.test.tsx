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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as rulesApi from "../../../main/ts/api/developer/contentTypeFieldRules";
import type {
  ContentTypeFieldRuleExpressions,
  FieldRulesTarget,
} from "../../../main/ts/api/developer/contentTypeFieldRules";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import {
  ContentTypeFieldRulesSection,
  type ContentTypeFieldRulesHandle,
} from "../../../main/ts/developer/ContentTypeFieldRulesSection";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/contentTypeFieldRules", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypeFieldRules")>();
  return {
    ...actual,
    getContentTypeFieldRuleExpressions: vi.fn(),
    replaceContentTypeFieldRuleExpressions: vi.fn(),
    getSharedFieldRuleExpressions: vi.fn(),
    replaceSharedFieldRuleExpressions: vi.fn(),
    getSystemDefFieldRuleExpressions: vi.fn(),
    replaceSystemDefFieldRuleExpressions: vi.fn(),
  };
});

const getCtRules = rulesApi.getContentTypeFieldRuleExpressions as unknown as ReturnType<
  typeof vi.fn
>;
const replaceCtRules =
  rulesApi.replaceContentTypeFieldRuleExpressions as unknown as ReturnType<typeof vi.fn>;
const getSharedRules = rulesApi.getSharedFieldRuleExpressions as unknown as ReturnType<
  typeof vi.fn
>;
const replaceSharedRules =
  rulesApi.replaceSharedFieldRuleExpressions as unknown as ReturnType<typeof vi.fn>;
const getSystemRules = rulesApi.getSystemDefFieldRuleExpressions as unknown as ReturnType<
  typeof vi.fn
>;
const replaceSystemRules =
  rulesApi.replaceSystemDefFieldRuleExpressions as unknown as ReturnType<typeof vi.fn>;

function expressions(
  overrides: Partial<ContentTypeFieldRuleExpressions> = {},
): ContentTypeFieldRuleExpressions {
  return {
    fieldName: "sys_title",
    validation: [
      {
        type: "conditional",
        conditionals: [{ variable: "sys_title", operator: "=", value: "x" }],
      },
    ],
    visibility: [],
    inputTranslation: [],
    outputTranslation: [],
    applyWhen: [],
    applyWhenIfFieldEmpty: false,
    readOnlyRules: [],
    ...overrides,
  };
}

interface SectionOverrides {
  idOrName?: string;
  fields?: ContentTypeFieldSummary[];
  canEdit?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onLockLost?: () => void;
  target?: FieldRulesTarget;
  testIdPrefix?: string;
  sectionTestId?: string;
  hint?: string;
  headerAction?: React.ReactNode;
}

function renderSection(overrides: SectionOverrides = {}) {
  const ref = React.createRef<ContentTypeFieldRulesHandle>();
  const {
    idOrName = "percPage",
    fields = [{ name: "sys_title" }, { name: "sys_body" }],
    canEdit = true,
    onDirtyChange,
    onLockLost,
    target,
    testIdPrefix,
    sectionTestId,
    hint,
    headerAction,
  } = overrides;
  render(
    <ContentTypeFieldRulesSection
      ref={ref}
      idOrName={idOrName}
      fields={fields}
      canEdit={canEdit}
      onDirtyChange={onDirtyChange}
      onLockLost={onLockLost}
      target={target}
      testIdPrefix={testIdPrefix}
      sectionTestId={sectionTestId}
      hint={hint}
      headerAction={headerAction}
    />,
  );
  return { ref };
}

describe("ContentTypeFieldRulesSection", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getCtRules.mockReset();
    replaceCtRules.mockReset();
    getSharedRules.mockReset();
    replaceSharedRules.mockReset();
    getSystemRules.mockReset();
    replaceSystemRules.mockReset();
    getCtRules.mockImplementation((_id: string, field: string) =>
      Promise.resolve(
        field === "sys_body"
          ? expressions({
              fieldName: "sys_body",
              validation: [
                {
                  type: "conditional",
                  conditionals: [{ variable: "sys_body", operator: "=", value: "y" }],
                },
              ],
            })
          : expressions(),
      ),
    );
    replaceCtRules.mockImplementation(
      async (_id: string, fieldName: string, body: ContentTypeFieldRuleExpressions) => ({
        ...body,
        fieldName,
      }),
    );
    getSharedRules.mockResolvedValue(expressions());
    replaceSharedRules.mockImplementation(
      async (_group: string, fieldName: string, body: ContentTypeFieldRuleExpressions) => ({
        ...body,
        fieldName,
      }),
    );
    getSystemRules.mockResolvedValue(expressions());
    replaceSystemRules.mockImplementation(
      async (fieldName: string, body: ContentTypeFieldRuleExpressions) => ({
        ...body,
        fieldName,
      }),
    );
  });

  it("loads the first field's rule expressions into editable textareas", async () => {
    const { ref } = renderSection();
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    expect(getCtRules).toHaveBeenCalledWith("percPage", "sys_title");
    expect(screen.getByTestId("developer-ct-fr-readonly-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-fr-apply-when-if-empty")).not.toBeChecked();
    expect(ref.current!.isDirty()).toBe(false);
  });

  it("switches fields and loads the selected field's rules", async () => {
    renderSection();
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-field"), {
      target: { value: "sys_body" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_body = y");
    });
    expect(getCtRules).toHaveBeenCalledWith("percPage", "sys_body");
  });

  it("shows the empty message and skips loading when no fields exist", () => {
    renderSection({ fields: [] });
    expect(screen.getByTestId("developer-ct-fr-empty").textContent).toBe(DEV_MSG.CT_NONE);
    expect(getCtRules).not.toHaveBeenCalled();
  });

  it("tracks dirty state, saves parsed rules, and clears dirty after save", async () => {
    const onDirtyChange = vi.fn();
    const { ref } = renderSection({ onDirtyChange });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "sys_title = ready" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    expect(onDirtyChange).toHaveBeenCalledWith(true);

    await act(async () => {
      await ref.current!.save();
    });
    expect(replaceCtRules).toHaveBeenCalledWith(
      "percPage",
      "sys_title",
      expect.objectContaining({
        fieldName: "sys_title",
        validation: [
          {
            type: "conditional",
            conditionals: [{ variable: "sys_title", operator: "=", value: "ready" }],
          },
        ],
      }),
    );
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(false);
    });
    expect(onDirtyChange).toHaveBeenCalledWith(false);
    expect(
      (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
    ).toBe("sys_title = ready");
  });

  it("resets drafts to the last loaded snapshot", async () => {
    const { ref } = renderSection();
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "sys_title = temp" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    act(() => {
      ref.current!.reset();
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(false);
    });
    expect(
      (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
    ).toBe("sys_title = x");
  });

  it("surfaces parse errors without issuing a PUT", async () => {
    const { ref } = renderSection();
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "no operator here" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    let caught: unknown;
    await act(async () => {
      try {
        await ref.current!.save();
      } catch (err: unknown) {
        caught = err;
      }
    });
    expect(caught).toBeInstanceOf(Error);
    expect(replaceCtRules).not.toHaveBeenCalled();
    const alert = screen.getByTestId("developer-ct-fr-error");
    expect(alert.textContent).toContain(DEV_MSG.CT_FR_PARSE_ERROR);
    expect(alert.textContent).toContain("No operator");
  });

  it("rejects reference rules in visibility before saving", async () => {
    const { ref } = renderSection();
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-visibility"), {
      target: { value: "ref:some_rule" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    let caught: unknown;
    await act(async () => {
      try {
        await ref.current!.save();
      } catch (err: unknown) {
        caught = err;
      }
    });
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toContain(
      "Visibility rules cannot use type=reference",
    );
    expect(replaceCtRules).not.toHaveBeenCalled();
  });

  it("flags 409 saves via onLockLost and keeps the edit dirty", async () => {
    const onLockLost = vi.fn();
    const { ref } = renderSection({ onLockLost });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    replaceCtRules.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "sys_title = locked" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    let caught: unknown;
    await act(async () => {
      try {
        await ref.current!.save();
      } catch (err: unknown) {
        caught = err;
      }
    });
    expect(caught).toBeTruthy();
    expect(onLockLost).toHaveBeenCalledTimes(1);
    const alert = screen.getByTestId("developer-ct-fr-error");
    expect(alert.textContent).toContain(DEV_MSG.CT_FR_SAVE_ERROR);
    expect(alert.textContent).toContain("(409)");
    expect(ref.current!.isDirty()).toBe(true);
  });

  it("does not call onLockLost for non-409 save failures", async () => {
    const onLockLost = vi.fn();
    const { ref } = renderSection({ onLockLost });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    replaceCtRules.mockRejectedValueOnce(new Error("server offline"));
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "sys_title = broken" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    await act(async () => {
      try {
        await ref.current!.save();
      } catch {
        // expected rejection
      }
    });
    expect(onLockLost).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-ct-fr-error").textContent).toContain(
      "server offline",
    );
  });

  it("shows load errors with an empty editable rule state", async () => {
    getCtRules.mockRejectedValueOnce(new Error("offline"));
    renderSection();
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ct-fr-error").textContent).toContain(
      DEV_MSG.CT_FR_LOAD_ERROR,
    );
    expect(
      (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
    ).toBe("");
  });

  it("edits read-only rules with per-row validation, reorder, remove, and add", async () => {
    getCtRules.mockResolvedValue(
      expressions({
        readOnlyRules: [{ type: "extension", extension: "ext.A" }],
      }),
    );
    renderSection();
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value,
      ).toBe("ext:ext.A");
    });
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-add"));
    const input1 = screen.getByTestId(
      "developer-ct-fr-readonly-input-1",
    ) as HTMLInputElement;
    expect(input1.value).toBe("");

    fireEvent.change(input1, { target: { value: "boom" } });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-readonly-error-1").textContent).toContain(
        "No operator",
      );
    });
    expect(screen.getByTestId("developer-ct-fr-readonly-input-1")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    fireEvent.change(input1, { target: { value: "ref:other" } });
    await waitFor(() => {
      expect(screen.getByTestId("developer-ct-fr-readonly-error-1").textContent).toContain(
        "Read-only rules cannot use type=reference",
      );
    });

    fireEvent.change(screen.getByTestId("developer-ct-fr-readonly-input-0"), {
      target: { value: "sys_title = a" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-readonly-input-1"), {
      target: { value: "sys_title = b" },
    });
    expect(screen.getByTestId("developer-ct-fr-readonly-up-0")).toBeDisabled();
    expect(screen.getByTestId("developer-ct-fr-readonly-down-1")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-down-0"));
    expect(
      (screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value,
    ).toBe("sys_title = b");
    expect(
      (screen.getByTestId("developer-ct-fr-readonly-input-1") as HTMLInputElement).value,
    ).toBe("sys_title = a");
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-up-1"));
    expect(
      (screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value,
    ).toBe("sys_title = a");
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-remove-0"));
    expect(
      (screen.getByTestId("developer-ct-fr-readonly-input-0") as HTMLInputElement).value,
    ).toBe("sys_title = b");
    expect(screen.queryByTestId("developer-ct-fr-readonly-input-1")).toBeNull();
  });

  it("keeps all edition controls disabled and read-only when canEdit is false", async () => {
    getCtRules.mockResolvedValue(
      expressions({
        readOnlyRules: [{ type: "extension", extension: "ext.A" }],
      }),
    );
    renderSection({ canEdit: false });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    const validation = screen.getByTestId(
      "developer-ct-fr-validation",
    ) as HTMLTextAreaElement;
    expect(validation.disabled).toBe(true);
    expect(validation.readOnly).toBe(true);
    expect(screen.getByTestId("developer-ct-fr-visibility")).toBeDisabled();
    // ReadOnlyRulesEditor mirrors the loaded rules into local rows in an
    // effect after the parent load renders; under full-suite load that
    // follow-up render can trail the validation assertion (#9820).
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-ct-fr-readonly-input-0"),
      ).toBeDisabled();
    });
    expect(screen.getByTestId("developer-ct-fr-readonly-add")).toBeDisabled();
    expect(screen.getByTestId("developer-ct-fr-apply-when-if-empty")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-ct-fr-readonly-add"));
    expect(screen.queryByTestId("developer-ct-fr-readonly-input-1")).toBeNull();
  });

  it("saves through replaceSharedFieldRuleExpressions for the shared-field target", async () => {
    const ref = React.createRef<ContentTypeFieldRulesHandle>();
    render(
      <ContentTypeFieldRulesSection
        ref={ref}
        idOrName="sharedGroup"
        fields={[{ name: "rx_note" }]}
        canEdit
        target="sharedField"
      />,
    );
    await waitFor(() => {
      expect(getSharedRules).toHaveBeenCalledWith("sharedGroup", "rx_note");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "sys_body = changed" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    await act(async () => {
      await ref.current!.save();
    });
    expect(replaceSharedRules).toHaveBeenCalledWith(
      "sharedGroup",
      "rx_note",
      expect.objectContaining({
        fieldName: "rx_note",
        validation: [
          {
            type: "conditional",
            conditionals: [{ variable: "sys_body", operator: "=", value: "changed" }],
          },
        ],
      }),
    );
  });

  it("loads and saves through the system-def rule APIs when targeted", async () => {
    const ref = React.createRef<ContentTypeFieldRulesHandle>();
    render(
      <ContentTypeFieldRulesSection
        ref={ref}
        idOrName="ignored"
        fields={[{ name: "sys_title" }]}
        canEdit
        target="systemDef"
      />,
    );
    await waitFor(() => {
      expect(getSystemRules).toHaveBeenCalledWith("sys_title");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-ct-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
    fireEvent.change(screen.getByTestId("developer-ct-fr-validation"), {
      target: { value: "sys_title = sysdef" },
    });
    await waitFor(() => {
      expect(ref.current!.isDirty()).toBe(true);
    });
    await act(async () => {
      await ref.current!.save();
    });
    expect(replaceSystemRules).toHaveBeenCalledWith(
      "sys_title",
      expect.objectContaining({
        fieldName: "sys_title",
        validation: [
          {
            type: "conditional",
            conditionals: [{ variable: "sys_title", operator: "=", value: "sysdef" }],
          },
        ],
      }),
    );
  });

  it("honors test-id, hint, and header action overrides", async () => {
    renderSection({
      testIdPrefix: "x-fr",
      sectionTestId: "x-fr-section",
      hint: "Custom rule hint",
      headerAction: <button data-testid="x-save">Save</button>,
    });
    expect(screen.getByTestId("x-fr-section")).toBeTruthy();
    expect(screen.getByTestId("x-save").textContent).toBe("Save");
    expect(screen.getByText("Custom rule hint")).toBeTruthy();
    await waitFor(() => {
      expect(
        (screen.getByTestId("x-fr-validation") as HTMLTextAreaElement).value,
      ).toBe("sys_title = x");
    });
  });
});
