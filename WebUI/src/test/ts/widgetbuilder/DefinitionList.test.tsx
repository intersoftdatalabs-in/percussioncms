/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DefinitionList } from "@/widgetbuilder/DefinitionList";

describe("DefinitionList", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k) => k,
    };
  });

  it("shows empty state", () => {
    render(
      <DefinitionList
        summaries={[]}
        onNew={() => undefined}
        onEdit={() => undefined}
        onDelete={() => undefined}
        onDeploy={() => undefined}
      />,
    );
    // message() falls back to the segment after @ when I18N echoes the key
    expect(screen.getByText("Empty")).toBeDefined();
  });

  it("renders rows and edit action", () => {
    const onEdit = vi.fn();
    render(
      <DefinitionList
        summaries={[{ widgetId: 1, label: "MyWidget", prefix: "mw", version: "1" }]}
        onNew={() => undefined}
        onEdit={onEdit}
        onDelete={() => undefined}
        onDeploy={() => undefined}
      />,
    );
    expect(screen.getByText("MyWidget")).toBeDefined();
    fireEvent.click(screen.getByText("Edit"));
    expect(onEdit).toHaveBeenCalledWith(1);
  });

  it("shows deployed, not-deployed and unknown status badges", () => {
    render(
      <DefinitionList
        summaries={[
          { widgetId: 1, label: "Live", prefix: "lv", version: "1", deployed: true },
          { widgetId: 2, label: "Draft", prefix: "dr", version: "1", deployed: false },
          { widgetId: 3, label: "Mystery", prefix: "my", version: "1" },
        ]}
        onNew={() => undefined}
        onEdit={() => undefined}
        onDelete={() => undefined}
        onDeploy={() => undefined}
      />,
    );
    expect(screen.getByTestId("wb-deployed-badge").textContent).toBe("Deployed");
    expect(screen.getByTestId("wb-not-deployed-badge").textContent).toBe(
      "Not deployed",
    );
    expect(screen.getByTestId("wb-deployed-unknown").textContent).toBe("Unknown");
    // Header is TMX-backed, not hardcoded
    expect(screen.getByText("Deployed Status")).toBeDefined();
  });
});
