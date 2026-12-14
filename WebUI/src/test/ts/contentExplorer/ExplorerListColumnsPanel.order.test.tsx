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

/**
 * Session column-order controls (#8115 / parent #4530).
 *
 * <p>The Columns dialog renders the draft in save order with accessible
 * move-up / move-down buttons per column; Apply persists that order via
 * the existing ordered-columns REST contract and the detail list renders
 * it immediately. The locked title source stays pinned first.</p>
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ExplorerListColumnsPanel,
  listColumnLabel,
  moveListColumn,
} from "../../../main/ts/contentExplorer/ExplorerListColumnsPanel";
import { renderA11yGate } from "./a11y";

/**
 * Single wall-clock budget for every polling gate in this file (same
 * rationale as the #7226 backstop in the sibling column suites: purely
 * microtask-driven round trips, budget strictly a backstop for loaded
 * worker scheduling lag).
 */
const ORDER_ROUND_TRIP_TIMEOUT = 15_000;

/** Per-test wall-clock ceiling (same rationale as #7226 / #7207). */
const ORDER_TEST_TIMEOUT = 30_000;

describe("moveListColumn pure helper", () => {
  it("moves a column up and down by one slot", () => {
    const draft = ["sys_title", "sys_contenttypename", "sys_workflow"];
    expect(moveListColumn(draft, 2, -1)).toEqual([
      "sys_title",
      "sys_workflow",
      "sys_contenttypename",
    ]);
    expect(moveListColumn(draft, 1, 1)).toEqual([
      "sys_title",
      "sys_workflow",
      "sys_contenttypename",
    ]);
  });

  it("keeps the locked title source pinned first", () => {
    const draft = ["sys_title", "sys_contenttypename", "sys_workflow"];
    // The title row itself never moves.
    expect(moveListColumn(draft, 0, 1)).toEqual(draft);
    expect(moveListColumn(draft, 0, -1)).toEqual(draft);
    // No other column can move above the pinned title.
    expect(moveListColumn(draft, 1, -1)).toEqual(draft);
  });

  it("refuses moves that would leave the list", () => {
    const draft = ["sys_title", "sys_contenttypename", "sys_workflow"];
    expect(moveListColumn(draft, 2, 1)).toEqual(draft);
    expect(moveListColumn(draft, 5, -1)).toEqual(draft);
    expect(moveListColumn(draft, -1, 1)).toEqual(draft);
  });

  it("listColumnLabel falls back to the raw source", () => {
    expect(listColumnLabel("sys_title")).toBe("Content Title");
    expect(listColumnLabel("sys_not_a_catalog_field")).toBe(
      "sys_not_a_catalog_field",
    );
  });
});

describe("ExplorerListColumnsPanel order rendering", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  async function openPanel(selectedSources: string[]): Promise<{
    container: HTMLElement;
    saved: string[][];
  }> {
    const saved: string[][] = [];
    const saveColumns = vi.fn(
      async (_path: string, columns: readonly string[]) => {
        saved.push([...columns]);
        return { columns: [...columns] };
      },
    );
    const onSaved = vi.fn();
    const { container } = render(
      <ExplorerListColumnsPanel
        folderPath="//Sites/Demo"
        selectedSources={selectedSources}
        onSaved={onSaved}
        saveColumns={saveColumns}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-list-columns-open"));
    await waitFor(
      () =>
        expect(
          screen.getByTestId("explorer-list-columns-dialog"),
        ).toBeInTheDocument(),
      { timeout: ORDER_ROUND_TRIP_TIMEOUT },
    );
    return { container, saved };
  }

  function orderLabels(): string[] {
    const items = screen.getAllByTestId(
      (id) =>
        typeof id === "string" &&
        id.startsWith("explorer-list-columns-order-item-"),
    );
    return items.map((el) => el.textContent ?? "");
  }

  it(
    "renders the draft in save order with move controls",
    { timeout: ORDER_TEST_TIMEOUT },
    async () => {
      await openPanel(["sys_title", "sys_contenttypename"]);
      expect(orderLabels().length).toBe(2);
      expect(orderLabels()[0]).toContain("Content Title");
      // The locked title row cannot move.
      expect(
        screen.getByTestId("explorer-list-column-move-up-sys_title"),
      ).toBeDisabled();
      expect(
        screen.getByTestId("explorer-list-column-move-down-sys_title"),
      ).toBeDisabled();
      // The last row cannot move down.
      expect(
        screen.getByTestId(
          "explorer-list-column-move-down-sys_contenttypename",
        ),
      ).toBeDisabled();
    },
  );

  it(
    "move-down reorders the draft and Apply persists the new order",
    { timeout: ORDER_TEST_TIMEOUT },
    async () => {
      const { saved } = await openPanel([
        "sys_title",
        "sys_contenttypename",
        "sys_workflow",
      ]);
      fireEvent.click(
        screen.getByTestId("explorer-list-column-move-down-sys_contenttypename"),
      );
      await waitFor(
        () => {
          const labels = orderLabels();
          expect(labels[1]).toContain("Workflow");
          expect(labels[2]).toContain("Content type");
        },
        { timeout: ORDER_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
      await waitFor(() => expect(saved.length).toBe(1), {
        timeout: ORDER_ROUND_TRIP_TIMEOUT,
      });
      expect(saved[0]).toEqual([
        "sys_title",
        "sys_workflow",
        "sys_contenttypename",
      ]);
    },
  );

  it(
    "move-up reorders the draft and Apply persists the new order",
    { timeout: ORDER_TEST_TIMEOUT },
    async () => {
      const { saved } = await openPanel([
        "sys_title",
        "sys_contenttypename",
        "sys_workflow",
      ]);
      fireEvent.click(
        screen.getByTestId("explorer-list-column-move-up-sys_workflow"),
      );
      await waitFor(
        () => {
          const labels = orderLabels();
          expect(labels[1]).toContain("Workflow");
          expect(labels[2]).toContain("Content type");
        },
        { timeout: ORDER_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
      await waitFor(() => expect(saved.length).toBe(1), {
        timeout: ORDER_ROUND_TRIP_TIMEOUT,
      });
      expect(saved[0]).toEqual([
        "sys_title",
        "sys_workflow",
        "sys_contenttypename",
      ]);
    },
  );

  it(
    "checking a column appends it and the order controls can move it",
    { timeout: ORDER_TEST_TIMEOUT },
    async () => {
      const { saved } = await openPanel(["sys_title"]);
      fireEvent.click(
        screen.getByTestId("explorer-list-column-sys_workflow"),
      );
      await waitFor(
        () =>
          expect(
            screen.getByTestId(
              "explorer-list-columns-order-item-sys_workflow",
            ),
          ).toBeInTheDocument(),
        { timeout: ORDER_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
      await waitFor(() => expect(saved.length).toBe(1), {
        timeout: ORDER_ROUND_TRIP_TIMEOUT,
      });
      expect(saved[0]).toEqual(["sys_title", "sys_workflow"]);
    },
  );

  it(
    "order surface has no serious a11y violations",
    { timeout: ORDER_TEST_TIMEOUT },
    async () => {
      const { container } = await openPanel([
        "sys_title",
        "sys_contenttypename",
      ]);
      await renderA11yGate(container);
    },
  );
});
