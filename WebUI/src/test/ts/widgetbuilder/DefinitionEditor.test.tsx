/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DefinitionEditor } from "@/widgetbuilder/editor/DefinitionEditor";
import { emptyDefinition, type WidgetDefinition } from "@/widgetbuilder/types";

describe("DefinitionEditor", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k) => k,
    };
  });

  it("shows validation messages and save when required fields are set", () => {
    const onSave = vi.fn();
    const onValidate = vi.fn();
    const value = { ...emptyDefinition(), label: "My Widget", prefix: "perc" };
    render(
      <DefinitionEditor
        value={value}
        messages={["Name required"]}
        onChange={() => undefined}
        onSave={onSave}
        onValidate={onValidate}
        onCancel={() => undefined}
      />,
    );
    expect(screen.getByText("Name required")).toBeDefined();
    // message() falls back to the segment after @ when I18N echoes the key
    fireEvent.click(screen.getByText("Save"));
    expect(onSave).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Validate"));
    expect(onValidate).toHaveBeenCalled();
  });

  it("disables save/validate when label or prefix is blank", () => {
    const onSave = vi.fn();
    const onValidate = vi.fn();
    render(
      <DefinitionEditor
        value={emptyDefinition()}
        onChange={() => undefined}
        onSave={onSave}
        onValidate={onValidate}
        onCancel={() => undefined}
      />,
    );
    const save = screen.getByText("Save");
    const validate = screen.getByText("Validate");
    expect((save as HTMLButtonElement).disabled).toBe(true);
    expect((validate as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(save);
    fireEvent.click(validate);
    expect(onSave).not.toHaveBeenCalled();
    expect(onValidate).not.toHaveBeenCalled();
  });

  it("edits tooltip message and tray icon path via onChange", () => {
    const onChange = vi.fn();
    render(
      <DefinitionEditor
        value={{ ...emptyDefinition(), label: "X", prefix: "y" }}
        onChange={onChange}
        onSave={() => undefined}
        onValidate={() => undefined}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByTestId("wb-tooltip"), {
      target: { value: "Drag me onto a page" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ toolTipMessage: "Drag me onto a page" }),
    );
    fireEvent.change(screen.getByTestId("wb-icon"), {
      target: { value: "rx_resources/widgets/x/icon.png" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        widgetTrayCustomizedIconPath: "rx_resources/widgets/x/icon.png",
      }),
    );
  });

  it("adds a field with distinct storage name and display label", () => {
    const onChange = vi.fn();
    render(
      <DefinitionEditor
        value={{ ...emptyDefinition(), label: "X", prefix: "y" }}
        onChange={onChange}
        onSave={() => undefined}
        onValidate={() => undefined}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByTestId("wb-add-field-name"), {
      target: { value: "herotitle" },
    });
    fireEvent.change(screen.getByTestId("wb-add-field-label"), {
      target: { value: "Hero Title" },
    });
    fireEvent.click(screen.getByTestId("wb-add-field-btn"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldsList: {
          fields: [{ name: "herotitle", label: "Hero Title", type: "TEXT" }],
        },
      }),
    );
  });

  it("inline field-name edit keeps the same input node so focus is retained", () => {
    // Real parent wiring: onChange feeds state straight back in (as
    // WidgetBuilderApp does). If the row key embedded the mutable field
    // name, each keystroke would remount the row and drop focus.
    function StatefulEditor() {
      const [value, setValue] = useState<WidgetDefinition>({
        ...emptyDefinition(),
        label: "X",
        prefix: "y",
        fieldsList: {
          fields: [{ name: "title", label: "Title", type: "TEXT" }],
        },
      });
      return (
        <DefinitionEditor
          value={value}
          onChange={setValue}
          onSave={() => undefined}
          onValidate={() => undefined}
          onCancel={() => undefined}
        />
      );
    }
    render(<StatefulEditor />);
    const input = screen.getByTestId("wb-field-name-0") as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: "headline" } });
    expect(screen.getByTestId("wb-field-name-0")).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("headline");
  });

  it("inline-edits existing field name, label and type", () => {
    const onChange = vi.fn();
    const value = {
      ...emptyDefinition(),
      label: "X",
      prefix: "y",
      fieldsList: {
        fields: [{ name: "title", label: "Title", type: "TEXT" }],
      },
    };
    render(
      <DefinitionEditor
        value={value}
        onChange={onChange}
        onSave={() => undefined}
        onValidate={() => undefined}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByTestId("wb-field-name-0"), {
      target: { value: "headline" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldsList: {
          fields: [{ name: "headline", label: "Title", type: "TEXT" }],
        },
      }),
    );
    fireEvent.change(screen.getByTestId("wb-field-label-0"), {
      target: { value: "Headline" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldsList: {
          fields: [{ name: "title", label: "Headline", type: "TEXT" }],
        },
      }),
    );
    fireEvent.change(screen.getByTestId("wb-field-type-0"), {
      target: { value: "DATE" },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldsList: {
          fields: [{ name: "title", label: "Title", type: "DATE" }],
        },
      }),
    );
  });

  it("reorders fields with move up/down", () => {
    const onChange = vi.fn();
    const fields = [
      { name: "alpha", label: "Alpha", type: "TEXT" },
      { name: "beta", label: "Beta", type: "TEXT" },
    ];
    render(
      <DefinitionEditor
        value={{
          ...emptyDefinition(),
          label: "X",
          prefix: "y",
          fieldsList: { fields },
        }}
        onChange={onChange}
        onSave={() => undefined}
        onValidate={() => undefined}
        onCancel={() => undefined}
      />,
    );
    // First row cannot move up; second row can.
    expect(
      (screen.getByTestId("wb-field-move-up-0") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("wb-field-move-up-1"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        fieldsList: { fields: [fields[1], fields[0]] },
      }),
    );
    // Last row cannot move down.
    expect(
      (screen.getByTestId("wb-field-move-down-1") as HTMLButtonElement).disabled,
    ).toBe(true);
    onChange.mockClear();
    fireEvent.click(screen.getByTestId("wb-field-move-down-0"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fieldsList: { fields: [fields[1], fields[0]] },
      }),
    );
  });

  it("shows success status", () => {
    render(
      <DefinitionEditor
        value={{ ...emptyDefinition(), label: "X", prefix: "y" }}
        status="perc.ui.widgetbuilder.modern@Saved"
        onChange={() => undefined}
        onSave={() => undefined}
        onValidate={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Saved");
  });
});
