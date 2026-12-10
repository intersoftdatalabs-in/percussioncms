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
import React, { useState } from "react";
import { describe, expect, it } from "vitest";
import { DeveloperObjectEditor } from "../../../main/ts/developer/DeveloperObjectEditor";
import {
  DeveloperShellProvider,
  useDeveloperShellContext,
} from "../../../main/ts/developer/DeveloperShellContext";

function StatefulTabContent({ label }: { label: string }) {
  const [val, setVal] = useState("");
  return (
    <input
      aria-label={label}
      data-testid={`input-${label}`}
      value={val}
      onChange={(e) => setVal(e.target.value)}
    />
  );
}

function RailObserver() {
  const ctx = useDeveloperShellContext();
  return (
    <div data-testid="rail-state">
      {ctx?.detailOpen ? "detail-open" : "catalog"}
    </div>
  );
}

describe("DeveloperObjectEditor", () => {
  it("switches tabs via click and WAI-ARIA keyboard navigation", () => {
    function Harness() {
      const [tab, setTab] = useState("source");
      return (
        <DeveloperObjectEditor
          testId="ed-root"
          testIdPrefix="ed"
          backLabel="Back"
          backTestId="ed-back"
          onBack={() => undefined}
          title="Sample"
          tabListLabel="Sections"
          activeTab={tab}
          onTabChange={setTab}
          tabs={[
            { id: "source", label: "Source", content: <div>Source body</div> },
            { id: "general", label: "General", count: 2, content: <div>General body</div> },
            { id: "hidden-tab", label: "Hidden", hidden: true, content: <div>Hidden</div> },
            { id: "sites", label: "Sites", content: <div>Sites body</div> },
          ]}
        />
      );
    }

    render(<Harness />);
    expect(screen.queryByTestId("ed-tab-hidden-tab")).toBeNull();
    expect(screen.getByTestId("ed-tab-general").textContent).toContain("2");

    const sourceTab = screen.getByTestId("ed-tab-source");
    sourceTab.focus();
    fireEvent.keyDown(sourceTab, { key: "ArrowRight" });
    expect(screen.getByTestId("ed-tab-general")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("ed-tab-general")).toHaveFocus();

    fireEvent.keyDown(screen.getByTestId("ed-tab-general"), { key: "End" });
    expect(screen.getByTestId("ed-tab-sites")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("ed-tab-sites")).toHaveFocus();

    fireEvent.keyDown(screen.getByTestId("ed-tab-sites"), { key: "Home" });
    expect(screen.getByTestId("ed-tab-source")).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByTestId("ed-tab-general"));
    expect(screen.getByTestId("ed-tabpanel-source")).toHaveAttribute("hidden");
    expect(screen.getByTestId("ed-tabpanel-general")).not.toHaveAttribute("hidden");
  });

  it("keeps mounted tab state intact across tab switches", () => {
    function Harness() {
      const [tab, setTab] = useState("first");
      return (
        <DeveloperObjectEditor
          testId="ed-root"
          testIdPrefix="ed"
          backLabel="Back"
          backTestId="ed-back"
          onBack={() => undefined}
          tabListLabel="Sections"
          activeTab={tab}
          onTabChange={setTab}
          tabs={[
            { id: "first", label: "First", content: <StatefulTabContent label="first" /> },
            { id: "second", label: "Second", content: <StatefulTabContent label="second" /> },
          ]}
        />
      );
    }

    render(<Harness />);
    fireEvent.change(screen.getByTestId("input-first"), { target: { value: "unsaved-draft" } });
    fireEvent.click(screen.getByTestId("ed-tab-second"));
    fireEvent.click(screen.getByTestId("ed-tab-first"));
    expect((screen.getByTestId("input-first") as HTMLInputElement).value).toBe("unsaved-draft");
  });

  it("signals DeveloperShellContext when mounted and resets on unmount", () => {
    const { rerender } = render(
      <DeveloperShellProvider>
        <RailObserver />
        <DeveloperObjectEditor
          testId="ed-root"
          testIdPrefix="ed"
          backLabel="Back"
          backTestId="ed-back"
          onBack={() => undefined}
          tabListLabel="Sections"
          activeTab="a"
          onTabChange={() => undefined}
          tabs={[{ id: "a", label: "A", content: <div>A</div> }]}
        />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("rail-state").textContent).toBe("detail-open");

    rerender(
      <DeveloperShellProvider>
        <RailObserver />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("rail-state").textContent).toBe("catalog");
  });
});
