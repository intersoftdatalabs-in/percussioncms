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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { WidgetBuilderApp } from "@/widgetbuilder/WidgetBuilderApp";

vi.mock("@/api/widgetbuilder/widgetBuilderApi", () => ({
  isWidgetBuilderActive: vi.fn(),
  isDefinitionDeployed: vi.fn(),
  fetchSummaries: vi.fn(),
  loadDefinition: vi.fn(),
  saveDefinition: vi.fn(),
  validateDefinition: vi.fn(),
  deployDefinition: vi.fn(),
  deleteDefinition: vi.fn(),
}));

import {
  deleteDefinition,
  deployDefinition,
  fetchSummaries,
  isDefinitionDeployed,
  isWidgetBuilderActive,
} from "@/api/widgetbuilder/widgetBuilderApi";

const summaries = [
  { widgetId: 1, label: "Live", prefix: "lv", version: "1" },
  { widgetId: 2, label: "Draft", prefix: "dr", version: "1" },
];

describe("WidgetBuilderApp deployed status (#8542)", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k) => k,
    };
    vi.mocked(isWidgetBuilderActive).mockReset().mockResolvedValue(true);
    vi.mocked(fetchSummaries).mockReset().mockResolvedValue([...summaries]);
    vi.mocked(isDefinitionDeployed).mockReset();
    vi.mocked(deployDefinition).mockReset().mockResolvedValue(undefined);
    vi.mocked(deleteDefinition).mockReset().mockResolvedValue(undefined);
  });

  it("probes deployed status per summary and renders badges", async () => {
    vi.mocked(isDefinitionDeployed).mockImplementation(async (id) =>
      String(id) === "1" ? true : false,
    );
    render(<WidgetBuilderApp />);
    await waitFor(() => {
      expect(screen.getByTestId("wb-deployed-badge")).toBeDefined();
    });
    expect(screen.getByTestId("wb-not-deployed-badge")).toBeDefined();
    expect(isDefinitionDeployed).toHaveBeenCalledWith(1);
    expect(isDefinitionDeployed).toHaveBeenCalledWith(2);
  });

  it("falls back to Unknown badge when a probe fails, without an error banner", async () => {
    vi.mocked(isDefinitionDeployed).mockRejectedValue(new Error("boom"));
    render(<WidgetBuilderApp />);
    await waitFor(() => {
      expect(screen.getAllByTestId("wb-deployed-unknown")).toHaveLength(2);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("skips the probe for summaries without a widget id", async () => {
    vi.mocked(fetchSummaries).mockResolvedValue([
      { label: "NoId", prefix: "ni", version: "1" },
    ]);
    vi.mocked(isDefinitionDeployed).mockResolvedValue(true);
    render(<WidgetBuilderApp />);
    await waitFor(() => {
      expect(screen.getByTestId("wb-deployed-unknown")).toBeDefined();
    });
    expect(isDefinitionDeployed).not.toHaveBeenCalled();
  });

  it("refreshes the list (and badges) after deploy", async () => {
    vi.mocked(isDefinitionDeployed).mockResolvedValue(false);
    render(<WidgetBuilderApp />);
    await waitFor(() => {
      expect(screen.getAllByTestId("wb-not-deployed-badge")).toHaveLength(2);
    });
    // After deploy, the probe flips to deployed for the refreshed list.
    vi.mocked(isDefinitionDeployed).mockImplementation(async (id) =>
      String(id) === "1" ? true : false,
    );
    const fetchCallsBefore = vi.mocked(fetchSummaries).mock.calls.length;
    fireEvent.click(screen.getAllByText("Deploy")[0]);
    await waitFor(() => {
      expect(deployDefinition).toHaveBeenCalledWith(1);
    });
    await waitFor(() => {
      expect(vi.mocked(fetchSummaries).mock.calls.length).toBeGreaterThan(
        fetchCallsBefore,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("wb-deployed-badge")).toBeDefined();
    });
  });

  it("delete confirms via the in-app dialog, never window.confirm (#8769)", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    vi.mocked(isDefinitionDeployed).mockResolvedValue(false);
    render(<WidgetBuilderApp />);
    await waitFor(() => {
      expect(screen.getAllByTestId("wb-not-deployed-badge")).toHaveLength(2);
    });
    fireEvent.click(screen.getAllByText("Delete")[0]);
    const dialog = await screen.findByTestId("widget-builder-confirm");
    expect(dialog).toHaveAttribute("role", "dialog");
    fireEvent.click(screen.getByTestId("widget-builder-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("widget-builder-confirm")).toBeNull();
    });
    expect(deleteDefinition).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByText("Delete")[0]);
    fireEvent.click(await screen.findByTestId("widget-builder-confirm-ok"));
    await waitFor(() => {
      expect(deleteDefinition).toHaveBeenCalledWith(1);
    });
    expect(nativeConfirm).not.toHaveBeenCalled();
  });
});
