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

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RenameSectionDialog } from "../../../main/ts/architecture/RenameSectionDialog";
import { ARCH_MSG } from "../../../main/ts/architecture/messages";

function renderDialog(
  overrides: Partial<React.ComponentProps<typeof RenameSectionDialog>> = {},
) {
  const props: React.ComponentProps<typeof RenameSectionDialog> = {
    open: true,
    initialTitle: "About",
    busy: false,
    onCancel: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<RenameSectionDialog {...props} />) };
}

function submitForm(container: HTMLElement) {
  const form = container.querySelector("form");
  expect(form).toBeTruthy();
  fireEvent.submit(form as HTMLFormElement);
}

describe("RenameSectionDialog (#3096)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => {
        const at = key.indexOf("@");
        return at >= 0 ? key.slice(at + 1) : key;
      },
    };
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { I18N?: unknown }).I18N;
  });

  it("renders nothing while closed", () => {
    const { container } = renderDialog({ open: false });
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId("architecture-rename-dialog")).toBeNull();
  });

  it("seeds the input from initialTitle when opened and keeps in-progress edits on re-render", () => {
    const { rerender, props } = renderDialog();
    const input = screen.getByTestId(
      "architecture-rename-title-input",
    ) as HTMLInputElement;
    expect(input.value).toBe("About");

    fireEvent.change(input, { target: { value: "Company" } });
    expect(input.value).toBe("Company");

    // Parent re-render with a different initialTitle while still open must not
    // wipe the operator's in-progress edit.
    rerender(<RenameSectionDialog {...props} initialTitle="Different" />);
    expect(
      (screen.getByTestId("architecture-rename-title-input") as HTMLInputElement)
        .value,
    ).toBe("Company");

    // Closing and re-opening re-seeds from the new initialTitle.
    rerender(<RenameSectionDialog {...props} open={false} initialTitle="Different" />);
    rerender(<RenameSectionDialog {...props} open initialTitle="Different" />);
    expect(
      (screen.getByTestId("architecture-rename-title-input") as HTMLInputElement)
        .value,
    ).toBe("Different");
  });

  it("rejects a blank title without calling onSubmit", () => {
    const { props, container } = renderDialog({ initialTitle: "  " });
    submitForm(container);
    expect(props.onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId("architecture-rename-error").textContent).toMatch(
      /Title is required/i,
    );
  });

  it("rejects an over-long title without calling onSubmit", () => {
    const { props, container } = renderDialog();
    fireEvent.change(screen.getByTestId("architecture-rename-title-input"), {
      target: { value: "x".repeat(513) },
    });
    submitForm(container);
    expect(props.onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId("architecture-rename-error").textContent).toMatch(
      /max 512/i,
    );
  });

  it("clears a validation error as soon as the operator edits the title", () => {
    const { container } = renderDialog({ initialTitle: "" });
    submitForm(container);
    expect(screen.getByTestId("architecture-rename-error")).toBeTruthy();
    fireEvent.change(screen.getByTestId("architecture-rename-title-input"), {
      target: { value: "News" },
    });
    expect(screen.queryByTestId("architecture-rename-error")).toBeNull();
  });

  it("submits the trimmed title", () => {
    const { props, container } = renderDialog();
    fireEvent.change(screen.getByTestId("architecture-rename-title-input"), {
      target: { value: "  Company News  " },
    });
    submitForm(container);
    expect(props.onSubmit).toHaveBeenCalledWith("Company News");
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("cancels via the Cancel button, overlay click, and Escape; inner clicks do not cancel", () => {
    const { props } = renderDialog();
    fireEvent.click(screen.getByTestId("architecture-rename-cancel"));
    expect(props.onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("architecture-rename-dialog"));
    expect(props.onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("architecture-rename-dialog").firstChild!);
    expect(props.onCancel).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onCancel).toHaveBeenCalledTimes(3);
  });

  it("disables controls while busy and ignores Escape/overlay cancel", () => {
    const { props } = renderDialog({ busy: true });
    expect(
      (screen.getByTestId("architecture-rename-title-input") as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("architecture-rename-submit") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("architecture-rename-cancel") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByTestId("architecture-rename-submit").textContent).toBe(
      ARCH_MSG.ACTION_BUSY,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByTestId("architecture-rename-dialog"));
    expect(props.onCancel).not.toHaveBeenCalled();
  });
});
