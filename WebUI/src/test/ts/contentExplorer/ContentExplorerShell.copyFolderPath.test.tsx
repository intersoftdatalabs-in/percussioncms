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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import type { SpaBootstrap } from "../../../main/ts/app/bootstrap/types";
import { ContentExplorerShell } from "../../../main/ts/contentExplorer/ContentExplorerShell";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

/**
 * Single wall-clock budget for every polling gate in this file (#7226).
 * Each round trip here is purely microtask-driven (mocked promises
 * resolve, then setState, then render) with no real timers involved,
 * so the gates are deterministic in outcome; the budget is strictly a
 * backstop for loaded-worker scheduling lag. Every {@code findBy} and
 * {@code waitFor} uses it explicitly: the 1s/5s testing-library
 * defaults are the most-tripped cliffs when hundreds of suite files
 * share the worker host (same rationale as {@code RETRY_ROUND_TRIP_TIMEOUT}
 * in #7122 and the #7147 bin-lifecycle slice).
 */
const COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const COPY_FOLDER_PATH_TEST_TIMEOUT = 30_000;

const adminBootstrap: SpaBootstrap = {
  userName: "Admin",
  locale: "en-us",
  entry: "explorer",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

function renderShell(ui: ReactElement) {
  return render(<BootstrapProvider value={adminBootstrap}>{ui}</BootstrapProvider>);
}

function stubPathFetch() {
  mockFetch(async () =>
    new Response(
      JSON.stringify({
        PagedItemList: { childrenInPage: [], childrenCount: 0, startIndex: 0 },
        PathItem: [],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
}

function openCopy(): void {
  fireEvent.click(screen.getByTestId("explorer-menu-content"));
  fireEvent.click(screen.getByTestId("explorer-copy-folder-path"));
}

describe("Content → Copy folder path (#4911)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("confirms, writes the folder path, and does not change the selection", { timeout: COPY_FOLDER_PATH_TEST_TIMEOUT }, async () => {
    stubPathFetch();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Sites/Demo",
    );
    openCopy();
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    },
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-copy-folder-path-status")).toHaveAttribute(
        "data-kind",
        "success",
      );
    },
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    expect(writeText).toHaveBeenCalledWith("/Sites/Demo");
    expect(screen.getByTestId("explorer-copy-folder-path-status")).toHaveAttribute(
      "data-copied-path",
      "/Sites/Demo",
    );
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Sites/Demo",
    );
    await renderA11yGate(container);
  });

  it("shows an error for an empty path and does not write the clipboard", { timeout: COPY_FOLDER_PATH_TEST_TIMEOUT }, async () => {
    stubPathFetch();
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const confirm = vi.spyOn(window, "confirm");
    renderShell(
      <ContentExplorerShell
        initialPath="/"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    openCopy();
    await waitFor(() => {
      expect(screen.getByTestId("explorer-copy-folder-path-status")).toHaveAttribute(
        "data-kind",
        "error",
      );
    },
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/",
    );
  });

  it("cancel leaves the selection and writes nothing", { timeout: COPY_FOLDER_PATH_TEST_TIMEOUT }, async () => {
    stubPathFetch();
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderShell(
      <ContentExplorerShell
        initialPath="/Assets"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    openCopy();
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    },
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-native-confirm-cancel"));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("explorer-copy-folder-path-status")).toBeNull();
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Assets",
    );
  });

  it("clipboard failure is shown and the selection stays", { timeout: COPY_FOLDER_PATH_TEST_TIMEOUT }, async () => {
    stubPathFetch();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error("denied")),
      },
    });
    renderShell(
      <ContentExplorerShell
        initialPath="/Assets"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    openCopy();
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    },
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));
    await waitFor(() => {
      const status = screen.getByTestId("explorer-copy-folder-path-status");
      expect(status).toHaveAttribute("data-kind", "error");
      expect(status).toHaveAttribute("data-copied-path", "/Assets");
    },
      { timeout: COPY_FOLDER_PATH_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-folder-path",
      "/Assets",
    );
  });
});
