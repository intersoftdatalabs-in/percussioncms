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
import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  LayoutWidgetOption,
  PageTemplateLayout,
} from "../../../main/ts/api/design/types";
import { parsePageTemplateXml } from "../../../main/ts/api/design/pageTemplateLayoutApi";
import { DESIGN_MSG } from "../../../main/ts/design/messages";
import {
  widgetsForRegion,
} from "../../../main/ts/design/pageTemplateLayoutModel";
import { WidgetPropertiesDrawer } from "../../../main/ts/design/WidgetPropertiesDrawer";
import { SAMPLE_TEMPLATE_XML } from "./pageTemplateLayoutFixture";

const OPTIONS: LayoutWidgetOption[] = [
  { id: "percWidgetOne", name: "Widget One", label: "Hero Banner", type: "image" },
  { id: "percWidgetTwo", name: "Widget Two", label: "Sidebar List", type: "list" },
];

function Harness({
  layout: initialLayout,
  errors,
  disabled = false,
  onClose,
}: {
  layout: PageTemplateLayout;
  errors: readonly string[];
  disabled?: boolean;
  onClose: () => void;
}): React.ReactElement {
  const [layout, setLayout] = useState(initialLayout);
  const widget = widgetsForRegion(layout, "content")[0];
  if (!widget) return <div data-testid="missing-widget" />;
  return (
    <WidgetPropertiesDrawer
      regionId="content"
      widgetIndex={0}
      widget={widget}
      widgetOptions={OPTIONS}
      errors={errors}
      disabled={disabled}
      onClose={onClose}
      onPatch={(updater) => setLayout((current) => updater(current))}
    />
  );
}

describe("WidgetPropertiesDrawer (#8964)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("shows widget fields, display options, bindings and validation errors", () => {
    render(
      <Harness
        layout={parsePageTemplateXml(SAMPLE_TEMPLATE_XML)}
        errors={["Widget name 'Hero' is already in use."]}
        onClose={() => {}}
      />,
    );
    expect(screen.getByTestId("design-layout-drawer-error").textContent).toContain(
      "already in use",
    );
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement).value,
    ).toBe("Hero");
    expect(
      (screen.getByTestId("design-layout-drawer-desc") as HTMLInputElement).value,
    ).toBe("Primary widget");
    expect(
      (screen.getByTestId("design-layout-drawer-def") as HTMLSelectElement).value,
    ).toBe("percWidgetOne");
    expect(screen.getByTestId("design-layout-drawer-widget-id").textContent).toBe(
      "957627309",
    );
    expect(screen.getByTestId("design-layout-drawer-type").textContent).toBe(
      "image",
    );
    expect(screen.getByTestId("design-layout-drawer-region").textContent).toBe(
      "content",
    );
    expect(screen.getByTestId("design-layout-drawer-position").textContent).toBe(
      "1",
    );
    const bindings = screen.getByTestId("design-layout-drawer-bindings");
    expect(bindings.textContent).toContain("title");
    expect(bindings.textContent).toContain("count");
    expect(bindings.textContent).toContain("bg");
    // Existing properties and css properties are editable in the drawer.
    expect(
      (screen.getByTestId("design-layout-drawer-prop-name-0") as HTMLInputElement)
        .value,
    ).toBe("title");
    expect(
      (screen.getByTestId("design-layout-drawer-cssprop-name-0") as HTMLInputElement)
        .value,
    ).toBe("bg");
  });

  it("edits widget name and property rows through the shared layout model", () => {
    render(
      <Harness
        layout={parsePageTemplateXml(SAMPLE_TEMPLATE_XML)}
        errors={[]}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByTestId("design-layout-drawer-error")).toBeNull();

    fireEvent.change(screen.getByTestId("design-layout-drawer-name"), {
      target: { value: "Hero Renamed" },
    });
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement).value,
    ).toBe("Hero Renamed");

    fireEvent.click(screen.getByTestId("design-layout-drawer-prop-add"));
    expect(screen.getByTestId("design-layout-drawer-prop-row-2")).toBeTruthy();
    fireEvent.change(screen.getByTestId("design-layout-drawer-prop-name-2"), {
      target: { value: "link" },
    });
    fireEvent.change(screen.getByTestId("design-layout-drawer-prop-value-2"), {
      target: { value: '"/target"' },
    });
    expect(
      (screen.getByTestId("design-layout-drawer-prop-value-2") as HTMLInputElement)
        .value,
    ).toBe('"/target"');

    fireEvent.click(screen.getByTestId("design-layout-drawer-prop-remove-2"));
    expect(screen.queryByTestId("design-layout-drawer-prop-row-2")).toBeNull();
  });

  it("invokes onClose and disables controls for read-only templates", () => {
    const onClose = vi.fn();
    render(
      <Harness
        layout={parsePageTemplateXml(SAMPLE_TEMPLATE_XML)}
        errors={[]}
        disabled
        onClose={onClose}
      />,
    );
    expect(
      (screen.getByTestId("design-layout-drawer-name") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("design-layout-drawer-readonly").textContent).toBe(
      DESIGN_MSG.LAYOUT_DRAWER_READONLY,
    );
    fireEvent.click(screen.getByTestId("design-layout-drawer-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
