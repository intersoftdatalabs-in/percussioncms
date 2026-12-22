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
import { EditorDelegationPanel } from "../../../main/ts/editor/EditorDelegationPanel";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

// EDITOR_MSG values are raw TMX keys; message() renders the English
// segment after "@" (see EditorHost.publishNowDialog test mock).
function label(key: string): string {
  return key.slice(key.lastIndexOf("@") + 1);
}

function renderPanel(props?: {
  current?: readonly string[];
  draft?: readonly string[];
  input?: string;
  busy?: boolean;
  saved?: boolean;
  errorKey?: string | null;
  errorDetail?: string;
  loadFailed?: boolean;
  omitCallbacks?: boolean;
}) {
  const spies = {
    onInputChange: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    onRetryLoad: vi.fn(),
  };
  const callbacks = props?.omitCallbacks
    ? {}
    : {
        onInputChange: spies.onInputChange,
        onAdd: spies.onAdd,
        onRemove: spies.onRemove,
        onSave: spies.onSave,
        onCancel: spies.onCancel,
        onRetryLoad: spies.onRetryLoad,
      };
  render(
    <EditorDelegationPanel
      current={props?.current ?? []}
      draft={props?.draft ?? []}
      input={props?.input ?? ""}
      busy={props?.busy ?? false}
      saved={props?.saved ?? false}
      errorKey={props?.errorKey ?? null}
      errorDetail={props?.errorDetail}
      loadFailed={props?.loadFailed ?? false}
      {...callbacks}
    />,
  );
  return spies;
}

describe("EditorDelegationPanel (#8826)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key.slice(key.lastIndexOf("@") + 1),
    };
  });

  it("renders the nobody-assigned note and empty controls by default", () => {
    renderPanel();
    const panel = screen.getByTestId("editor-workflow-delegation");
    expect(panel).toHaveAttribute("aria-label", label(EDITOR_MSG.DELEGATION_LABEL));
    expect(screen.getByTestId("editor-workflow-delegation-current")).toHaveTextContent(
      `${label(EDITOR_MSG.DELEGATION_CURRENT)}: ${label(EDITOR_MSG.DELEGATION_NONE)}`,
    );
    expect(screen.getByTestId("editor-workflow-delegation-input")).toHaveValue("");
    expect(screen.queryByTestId("editor-workflow-delegation-saved")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-error")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-load-error")).toBeNull();
    expect(screen.getByTestId("editor-workflow-delegation-save")).toHaveTextContent(
      label(EDITOR_MSG.DELEGATION_SAVE),
    );
  });

  it("renders the current assignees joined, and draft rows with remove buttons", () => {
    renderPanel({ current: ["amy", "bo"], draft: ["amy", "cy"] });
    expect(screen.getByTestId("editor-workflow-delegation-current")).toHaveTextContent(
      "amy, bo",
    );
    for (const name of ["amy", "cy"]) {
      expect(
        screen.getByTestId(`editor-workflow-delegation-assignee-${name}`),
      ).toHaveTextContent(name);
      expect(
        screen.getByTestId(`editor-workflow-delegation-remove-${name}`),
      ).toHaveTextContent(label(EDITOR_MSG.DELEGATION_REMOVE));
    }
    expect(
      screen.queryByTestId("editor-workflow-delegation-assignee-bo"),
    ).toBeNull();
  });

  it("forwards input changes and fires add on Enter only", () => {
    const spies = renderPanel({ input: "" });
    const input = screen.getByTestId("editor-workflow-delegation-input");
    fireEvent.change(input, { target: { value: "dee" } });
    expect(spies.onInputChange).toHaveBeenCalledWith("dee");
    fireEvent.keyDown(input, { key: "a" });
    expect(spies.onAdd).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(spies.onAdd).toHaveBeenCalledTimes(1);
  });

  it("calls add, save, and cancel from their buttons", () => {
    const spies = renderPanel();
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-add"));
    expect(spies.onAdd).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    expect(spies.onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-cancel"));
    expect(spies.onCancel).toHaveBeenCalledTimes(1);
  });

  it("calls onRemove with the row name from its remove button", () => {
    const spies = renderPanel({ draft: ["amy", "cy"] });
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-remove-cy"));
    expect(spies.onRemove).toHaveBeenCalledTimes(1);
    expect(spies.onRemove).toHaveBeenCalledWith("cy");
    expect(spies.onRemove).not.toHaveBeenCalledWith("amy");
  });

  it("shows the saved status notice when saved", () => {
    renderPanel({ saved: true });
    const saved = screen.getByTestId("editor-workflow-delegation-saved");
    expect(saved).toHaveTextContent(label(EDITOR_MSG.DELEGATION_SAVED));
    expect(saved).toHaveAttribute("role", "status");
  });

  it("shows the translated error key plus detail in the alert region", () => {
    renderPanel({
      errorKey: EDITOR_MSG.DELEGATION_FAILED,
      errorDetail: "server said no",
    });
    const error = screen.getByTestId("editor-workflow-delegation-error");
    expect(error).toHaveAttribute("role", "alert");
    expect(error).toHaveTextContent(label(EDITOR_MSG.DELEGATION_FAILED));
    expect(error).toHaveTextContent("server said no");
  });

  it("shows the error key alone when there is no detail", () => {
    renderPanel({ errorKey: EDITOR_MSG.DELEGATION_FORBIDDEN });
    expect(screen.getByTestId("editor-workflow-delegation-error")).toHaveTextContent(
      label(EDITOR_MSG.DELEGATION_FORBIDDEN),
    );
  });

  it("disables input, remove, add, save and cancel while busy, with the saving label", () => {
    renderPanel({ busy: true, draft: ["amy"], input: "bo" });
    expect(screen.getByTestId("editor-workflow-delegation-input")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-delegation-remove-amy")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-delegation-add")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-delegation-save")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-delegation-save")).toHaveTextContent(
      label(EDITOR_MSG.DELEGATION_SAVING),
    );
    expect(screen.getByTestId("editor-workflow-delegation-cancel")).toBeDisabled();
  });

  it("shows the load-failure notice with retry instead of the editing controls", () => {
    const spies = renderPanel({
      loadFailed: true,
      current: ["amy"],
      draft: ["amy"],
      input: "bo",
    });
    const notice = screen.getByTestId("editor-workflow-delegation-load-error");
    expect(notice).toHaveAttribute("role", "alert");
    expect(notice).toHaveTextContent(label(EDITOR_MSG.DELEGATION_LOAD_FAILED));
    expect(screen.queryByTestId("editor-workflow-delegation-current")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-input")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-save")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-retry-delegation-load"));
    expect(spies.onRetryLoad).toHaveBeenCalledTimes(1);
    expect(spies.onSave).not.toHaveBeenCalled();
  });

  it("does not crash when optional callbacks are omitted", () => {
    renderPanel({ draft: ["amy"], omitCallbacks: true });
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-cancel"));
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-remove-amy"));
    fireEvent.keyDown(screen.getByTestId("editor-workflow-delegation-input"), {
      key: "Enter",
    });
    expect(screen.getByTestId("editor-workflow-delegation")).toBeTruthy();
  });
});
