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
 * Full item-metadata parity in the item-properties panel (#8113): the Details
 * group renders content type, workflow/state, checkout user, author, dates,
 * size, and summary; missing optional fields render placeholders without
 * errors; a save reload refreshes the metadata from server truth.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ItemPropertiesPanel } from "../../../main/ts/contentExplorer/ItemPropertiesPanel";
import {
  formatItemSize,
  metadataText,
} from "../../../main/ts/contentExplorer/itemPropertiesMetadata";
import { renderA11yGate } from "./a11y";

const ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT = 15_000;
const ITEM_PROPERTIES_METADATA_TEST_TIMEOUT = 30_000;

const FULL_METADATA = {
  itemPath: "/Sites/Demo/Home",
  name: "Home",
  displayTitle: "Home page",
  contentType: "percPage",
  contentTypeLabel: "Page",
  workflow: "Default Workflow",
  state: "Live",
  checkoutUser: "editor2",
  author: "author1",
  lastModifier: "editor1",
  createdDate: "2026-01-01T00:00:00.000+0000",
  lastModifiedDate: "2026-01-02T00:00:00.000+0000",
  lastPublishedDate: "2026-01-03T00:00:00.000+0000",
  scheduledPublishDate: "2026-02-01T00:00:00.000+0000",
  scheduledUnpublishDate: "2026-03-01T00:00:00.000+0000",
  size: "2048",
  summary: "Welcome home",
};

function renderPanel(overrides: Record<string, unknown> = {}) {
  const load = vi.fn(async () => ({ ...FULL_METADATA }));
  const save = vi.fn(async () => ({ ...FULL_METADATA }));
  const { container } = render(
    <ItemPropertiesPanel
      itemPath="/Sites/Demo/Home"
      itemName="Home"
      canEdit
      load={load}
      save={save}
      {...overrides}
    />,
  );
  return { container, load, save };
}

describe("item-properties metadata helpers (#8113)", () => {
  it("formats byte sizes", () => {
    expect(formatItemSize(undefined)).toBeNull();
    expect(formatItemSize(null)).toBeNull();
    expect(formatItemSize("")).toBeNull();
    expect(formatItemSize("nope")).toBeNull();
    expect(formatItemSize("-1")).toBeNull();
    expect(formatItemSize("0")).toBe("0 B");
    expect(formatItemSize("2048")).toBe("2 KB");
    expect(formatItemSize("1572864")).toBe("1.5 MB");
    expect(formatItemSize("1048575")).toBe("1 MB");
  });

  it("trims metadata text and treats blanks as missing", () => {
    expect(metadataText(undefined)).toBeNull();
    expect(metadataText(null)).toBeNull();
    expect(metadataText("   ")).toBeNull();
    expect(metadataText("  Live  ")).toBe("Live");
  });
});

describe("item-properties details group (#8113)", () => {
  it(
    "renders full metadata with server values",
    { timeout: ITEM_PROPERTIES_METADATA_TEST_TIMEOUT },
    async () => {
      renderPanel();
      expect(
        await screen.findByTestId("item-properties-details-group", undefined, {
          timeout: ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT,
        }),
      ).toBeTruthy();
      expect(
        await screen.findByTestId("item-properties-content-type-value", undefined, {
          timeout: ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT,
        }),
      ).toHaveTextContent("Page");
      expect(screen.getByTestId("item-properties-workflow-value")).toHaveTextContent(
        "Default Workflow",
      );
      expect(screen.getByTestId("item-properties-state-value")).toHaveTextContent("Live");
      expect(screen.getByTestId("item-properties-checkout-user-value")).toHaveTextContent(
        "editor2",
      );
      expect(screen.getByTestId("item-properties-author-value")).toHaveTextContent("author1");
      expect(screen.getByTestId("item-properties-last-modifier-value")).toHaveTextContent(
        "editor1",
      );
      expect(screen.getByTestId("item-properties-created-date-value")).toHaveTextContent(
        "2026-01-01",
      );
      expect(screen.getByTestId("item-properties-last-modified-date-value")).toHaveTextContent(
        "2026-01-02",
      );
      expect(screen.getByTestId("item-properties-last-published-date-value")).toHaveTextContent(
        "2026-01-03",
      );
      expect(
        screen.getByTestId("item-properties-scheduled-publish-date-value"),
      ).toHaveTextContent("2026-02-01");
      expect(
        screen.getByTestId("item-properties-scheduled-unpublish-date-value"),
      ).toHaveTextContent("2026-03-01");
      expect(screen.getByTestId("item-properties-size-value")).toHaveTextContent("2 KB");
      expect(screen.getByTestId("item-properties-summary-value")).toHaveTextContent(
        "Welcome home",
      );
    },
  );

  it(
    "renders placeholders for missing optional fields without errors",
    { timeout: ITEM_PROPERTIES_METADATA_TEST_TIMEOUT },
    async () => {
      const load = vi.fn(async () => ({ name: "Home", displayTitle: "Home page" }));
      render(
        <ItemPropertiesPanel
          itemPath="/Sites/Demo/Home"
          itemName="Home"
          canEdit
          load={load}
          save={vi.fn(async () => ({ name: "Home", displayTitle: "Home page" }))}
        />,
      );
      expect(
        await screen.findByTestId("item-properties-details-group", undefined, {
          timeout: ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT,
        }),
      ).toBeTruthy();
      // No error panel, no alert role: missing metadata degrades to placeholders.
      expect(screen.queryByTestId("item-properties-error")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByTestId("item-properties-workflow-value")).toHaveTextContent("—");
      expect(screen.getByTestId("item-properties-state-value")).toHaveTextContent("—");
      expect(screen.getByTestId("item-properties-checkout-user-value")).toHaveTextContent("—");
      expect(screen.getByTestId("item-properties-author-value")).toHaveTextContent("—");
      expect(screen.getByTestId("item-properties-size-value")).toHaveTextContent("—");
      expect(screen.getByTestId("item-properties-summary-value")).toHaveTextContent("—");
    },
  );

  it(
    "refreshes metadata from the reload after save",
    { timeout: ITEM_PROPERTIES_METADATA_TEST_TIMEOUT },
    async () => {
      const load = vi
        .fn()
        .mockResolvedValueOnce({ ...FULL_METADATA, state: "Draft" })
        .mockResolvedValueOnce({ ...FULL_METADATA, state: "Live" });
      const save = vi.fn(async () => ({ ...FULL_METADATA, state: "Live" }));
      render(
        <ItemPropertiesPanel
          itemPath="/Sites/Demo/Home"
          itemName="Home"
          canEdit
          load={load}
          save={save}
        />,
      );
      expect(
        await screen.findByTestId("item-properties-state-value", undefined, {
          timeout: ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT,
        }),
      ).toHaveTextContent("Draft");
      fireEvent.change(screen.getByTestId("item-properties-display-title"), {
        target: { value: "Home RENAMED" },
      });
      fireEvent.click(screen.getByTestId("item-properties-save"));
      await waitFor(
        () => {
          expect(screen.getByTestId("item-properties-state-value")).toHaveTextContent("Live");
        },
        { timeout: ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT },
      );
      expect(load).toHaveBeenCalledTimes(2);
    },
  );

  it(
    "details surface has no serious a11y violations",
    { timeout: ITEM_PROPERTIES_METADATA_TEST_TIMEOUT },
    async () => {
      const { container } = renderPanel();
      expect(
        await screen.findByTestId("item-properties-details-group", undefined, {
          timeout: ITEM_PROPERTIES_METADATA_ROUND_TRIP_TIMEOUT,
        }),
      ).toBeTruthy();
      await renderA11yGate(container);
    },
  );
});
