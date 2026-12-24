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

/**
 * Dedicated Vitest suite for ExplorerTreeInlineFolder (#8953 / parent #4530):
 * the inline new-folder row (interaction, Enter/Escape keyboard handling,
 * busy locking, error live region) and its validation/formatting helpers.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import type { KeyboardEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  ExplorerTreeInlineNewFolderRow,
  formatInlineNewFolderCommitError,
  formatInlineNewFolderFieldError,
  validateInlineNewFolderName,
  type ExplorerTreeInlineNewFolderRowProps,
} from "../../../main/ts/contentExplorer/ExplorerTreeInlineFolder";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";

function renderRow(
  overrides: Partial<ExplorerTreeInlineNewFolderRowProps> = {},
  options: { onParentKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void } = {},
): {
  container: HTMLElement;
  input: HTMLElement;
  onCommit: ReturnType<typeof vi.fn>;
  onCancel: ReturnType<typeof vi.fn>;
} {
  const onCommit = vi.fn();
  const onCancel = vi.fn();
  const { container } = render(
    <div
      role="tree"
      aria-label="Explorer tree"
      onKeyDown={options.onParentKeyDown}
    >
      <ExplorerTreeInlineNewFolderRow
        depth={1}
        error={null}
        busy={false}
        onCommit={onCommit}
        onCancel={onCancel}
        {...overrides}
      />
    </div>,
  );
  const input = screen.getByTestId("tree-inline-new-folder-input");
  return { container, input, onCommit, onCancel };
}

function submitForm(input: HTMLElement): void {
  const form = input.closest("form");
  expect(form).not.toBeNull();
  fireEvent.submit(form as HTMLFormElement);
}

describe("validateInlineNewFolderName", () => {
  it("refuses blank and whitespace-only names", () => {
    expect(validateInlineNewFolderName("")).toBe("blank");
    expect(validateInlineNewFolderName("   ")).toBe("blank");
    expect(validateInlineNewFolderName("\t\n")).toBe("blank");
    expect(validateInlineNewFolderName(null)).toBe("blank");
    expect(validateInlineNewFolderName(undefined)).toBe("blank");
  });

  it("refuses NUL characters before any other check", () => {
    expect(validateInlineNewFolderName("bad\u0000name")).toBe("nul");
    expect(validateInlineNewFolderName("\u0000")).toBe("nul");
    expect(validateInlineNewFolderName("  \u0000 ")).toBe("nul");
  });

  it("refuses path separators, parent hops, dots, and overlong names", () => {
    expect(validateInlineNewFolderName("a/b")).toBe("invalid");
    expect(validateInlineNewFolderName("a\\b")).toBe("invalid");
    expect(validateInlineNewFolderName("..")).toBe("invalid");
    expect(validateInlineNewFolderName(".")).toBe("invalid");
    expect(validateInlineNewFolderName("a".repeat(51))).toBe("invalid");
  });

  it("accepts valid names, including trimmed surrounding whitespace", () => {
    expect(validateInlineNewFolderName("NewKid")).toBeNull();
    expect(validateInlineNewFolderName("  NewKid  ")).toBeNull();
    expect(validateInlineNewFolderName("a".repeat(50))).toBeNull();
  });
});

describe("formatInlineNewFolderFieldError", () => {
  it("maps each refusal reason to product chrome", () => {
    expect(formatInlineNewFolderFieldError("blank")).toBe(
      message(EXPLORER_MSG.TREE_INLINE_NEW_FOLDER_BLANK),
    );
    expect(formatInlineNewFolderFieldError("nul")).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_FOLDER_NUL),
    );
    expect(formatInlineNewFolderFieldError("invalid")).toBe(
      message(EXPLORER_MSG.ACTION_CREATE_FOLDER_INVALID),
    );
  });
});

describe("formatInlineNewFolderCommitError", () => {
  it("names the conflicting folder on HTTP 409", () => {
    const err = { status: 409, statusText: "Conflict" };
    expect(formatInlineNewFolderCommitError(err, "Taken")).toBe(
      `Taken: ${message(EXPLORER_MSG.ACTION_CREATE_FOLDER_CONFLICT)}`,
    );
    expect(formatInlineNewFolderCommitError(err, "  Taken  ")).toBe(
      `Taken: ${message(EXPLORER_MSG.ACTION_CREATE_FOLDER_CONFLICT)}`,
    );
  });

  it("delegates other failures to the Create Folder dialog mapping", () => {
    expect(
      formatInlineNewFolderCommitError({ status: 403, statusText: "Forbidden" }, "X"),
    ).toBe(message(EXPLORER_MSG.PERMISSION_DENIED));
    expect(
      formatInlineNewFolderCommitError({ status: 404, statusText: "Not Found" }, "X"),
    ).toBe(message(EXPLORER_MSG.ACTION_CREATE_FOLDER_NOT_FOUND));
    expect(
      formatInlineNewFolderCommitError({ status: 400, statusText: "Bad Request" }, "X"),
    ).toBe(message(EXPLORER_MSG.ACTION_CREATE_FOLDER_INVALID));
  });

  it("keeps other statuses and thrown errors as failures (never success)", () => {
    const formatted = formatInlineNewFolderCommitError(
      { status: 500, statusText: "Server Error" },
      "X",
    );
    expect(formatted).toContain(message(EXPLORER_MSG.ERROR_GENERIC));
    expect(formatted).toContain("HTTP 500");
    expect(formatInlineNewFolderCommitError(new Error("network down"), "X")).toBe(
      "network down",
    );
  });
});

describe("ExplorerTreeInlineNewFolderRow rendering and interaction", () => {
  it("renders the treeitem row with an auto-focused, labelled input", () => {
    const { input } = renderRow();
    const row = screen.getByTestId("tree-inline-new-folder");
    expect(row).toHaveAttribute("role", "treeitem");
    expect(row).toHaveAttribute(
      "aria-label",
      message(EXPLORER_MSG.TREE_INLINE_NEW_FOLDER_LABEL),
    );
    expect(row).toHaveAttribute("aria-selected", "false");
    expect(input).toHaveAttribute(
      "aria-label",
      message(EXPLORER_MSG.TREE_INLINE_NEW_FOLDER_LABEL),
    );
    expect(input).toHaveAttribute(
      "placeholder",
      message(EXPLORER_MSG.TREE_INLINE_NEW_FOLDER_LABEL),
    );
    expect(document.activeElement).toBe(input);
  });

  it("tracks typed text and commits the current value on form submit (Enter)", () => {
    const { input, onCommit, onCancel } = renderRow();
    fireEvent.change(input, { target: { value: "NewKid" } });
    expect(input).toHaveValue("NewKid");
    // Enter inside the form submits in the browser; jsdom does not implement
    // implicit form submission, so drive the submit event directly.
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onCancel).not.toHaveBeenCalled();
    submitForm(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("NewKid");
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("submits the trimmed/raw value as typed without rewriting it", () => {
    const { input, onCommit } = renderRow();
    fireEvent.change(input, { target: { value: "  Spaced  " } });
    submitForm(input);
    expect(onCommit).toHaveBeenCalledWith("  Spaced  ");
  });

  it("cancels on Escape, prevents default, and stops propagation to the tree", () => {
    const parentKeyDown = vi.fn();
    const { input, onCancel, onCommit } = renderRow({}, {
      onParentKeyDown: parentKeyDown,
    });
    fireEvent.change(input, { target: { value: "Abandoned" } });
    const notCancelled = fireEvent.keyDown(input, { key: "Escape" });
    expect(notCancelled).toBe(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    expect(parentKeyDown).not.toHaveBeenCalled();
  });

  it("lets other keys bubble without cancelling or committing", () => {
    const parentKeyDown = vi.fn();
    const { input, onCancel, onCommit } = renderRow({}, {
      onParentKeyDown: parentKeyDown,
    });
    fireEvent.keyDown(input, { key: "a" });
    fireEvent.keyDown(input, { key: "Tab" });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(parentKeyDown).toHaveBeenCalledTimes(2);
  });

  it("disables the input and blocks commit while a commit is in flight", () => {
    const { input, onCommit } = renderRow({ busy: true });
    expect(input).toBeDisabled();
    submitForm(input);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("renders the error as a described live region without owning a role", () => {
    const { input } = renderRow({ error: "Taken: name in use" });
    const error = screen.getByTestId("tree-inline-new-folder-error");
    expect(error).toHaveTextContent("Taken: name in use");
    expect(error).toHaveAttribute("aria-live", "polite");
    expect(error).not.toHaveAttribute("role");
    expect(error).toHaveAttribute("id", "tree-inline-new-folder-error-text");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute(
      "aria-describedby",
      "tree-inline-new-folder-error-text",
    );
    // No role=alert/status inside the tree (axe aria-required-children).
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("omits error wiring when there is no error", () => {
    const { input } = renderRow({ error: null });
    expect(
      screen.queryByTestId("tree-inline-new-folder-error"),
    ).toBeNull();
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("passes the a11y gate with and without an error", async () => {
    const clean = renderRow({ depth: 0 });
    await renderA11yGate(clean.container);
    clean.container.remove();

    const withError = renderRow({ depth: 2, error: "Taken: name in use" });
    await renderA11yGate(withError.container);
  });
});
