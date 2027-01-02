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
import { describe, expect, it, vi } from "vitest";
import type { PSSearchResults } from "../../../main/ts/api/contentExplorer/types";
import type { SearchDef } from "../../../main/ts/api/developer/types";
import {
  SearchPanel,
  advancedFromSearchFields,
  buildDateRangeCriteria,
  buildSavedSearchFields,
  EMPTY_ADVANCED_CRITERIA,
  hasAdvancedFilterDrafts,
  SEARCH_FIELD_CONTENT_TYPE,
  SEARCH_FIELD_CREATED_DATE,
  SEARCH_FIELD_MODIFIED_DATE,
  SEARCH_FIELD_WORKFLOW_STATE,
  SEARCH_SAVE_BETWEEN_OPERATOR,
  SEARCH_SAVE_GTE_OPERATOR,
  SEARCH_SAVE_LTE_OPERATOR,
  unmodeledSearchFields,
} from "../../../main/ts/contentExplorer/SearchPanel";

const ROUND_TRIP_TIMEOUT = 15_000;
const PANEL_TEST_TIMEOUT = 30_000;

const EMPTY_RESULTS: PSSearchResults = {
  children: [],
  totalCount: 0,
  startIndex: 1,
};

function emptyCatalog() {
  return vi.fn().mockResolvedValue([] as SearchDef[]);
}

describe("SearchPanel structured filters (#9917)", () => {
  it("shows catalog-backed content-type and workflow-state suggestions with free-text fallback", async () => {
    const loadContentTypeOptions = vi.fn().mockResolvedValue(["Page", "Asset"]);
    const loadWorkflowStateOptions = vi.fn().mockResolvedValue(["Draft", "Live"]);
    render(
      <SearchPanel
        listSavedSearches={emptyCatalog()}
        loadContentTypeOptions={loadContentTypeOptions}
        loadWorkflowStateOptions={loadWorkflowStateOptions}
      />,
    );

    const contentType = screen.getByTestId(
      "search-panel-filter-content-type",
    ) as HTMLInputElement;
    const workflowState = screen.getByTestId(
      "search-panel-filter-workflow-state",
    ) as HTMLInputElement;
    expect(contentType.getAttribute("list")).toBe(
      "search-panel-content-type-options",
    );
    expect(workflowState.getAttribute("list")).toBe(
      "search-panel-workflow-state-options",
    );

    await waitFor(
      () => {
        expect(
          document.querySelectorAll(
            "#search-panel-content-type-options option",
          ),
        ).toHaveLength(2);
        expect(
          document.querySelectorAll(
            "#search-panel-workflow-state-options option",
          ),
        ).toHaveLength(2);
      },
      { timeout: ROUND_TRIP_TIMEOUT },
    );

    // Free-text fallback still accepts a value outside the catalog.
    fireEvent.change(contentType, { target: { value: "Custom Type" } });
    expect(contentType.value).toBe("Custom Type");
    fireEvent.change(workflowState, { target: { value: "Review" } });
    expect(workflowState.value).toBe("Review");
  });

  it("Submits typed date ranges as criteria bounds and omits blank bounds", {
    timeout: PANEL_TEST_TIMEOUT,
  }, async () => {
    const search = vi.fn().mockResolvedValue(EMPTY_RESULTS);
    const { unmount } = render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-content-type"), {
      target: { value: "Page" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-created-from"), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-created-to"), {
      target: { value: "2026-01-31" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-modified-from"), {
      target: { value: "2026-02-01" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(
      () => {
        expect(search).toHaveBeenCalledTimes(1);
      },
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    const criteria = search.mock.calls[0]?.[0];
    expect(criteria).toMatchObject({
      query: "Welcome",
      createdFrom: "2026-01-01",
      createdTo: "2026-01-31",
      modifiedFrom: "2026-02-01",
      searchFields: { [SEARCH_FIELD_CONTENT_TYPE]: "Page" },
    });
    expect(criteria.modifiedTo).toBeUndefined();
    unmount();

    const blankSearch = vi.fn().mockResolvedValue(EMPTY_RESULTS);
    render(
      <SearchPanel
        search={blankSearch}
        listSavedSearches={emptyCatalog()}
      />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(
      () => {
        expect(blankSearch).toHaveBeenCalledTimes(1);
      },
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    const blankCriteria = blankSearch.mock.calls[0]?.[0];
    expect(blankCriteria).not.toHaveProperty("createdFrom");
    expect(blankCriteria).not.toHaveProperty("createdTo");
    expect(blankCriteria).not.toHaveProperty("modifiedFrom");
    expect(blankCriteria).not.toHaveProperty("modifiedTo");
  });

  it("Clear filters resets every draft in one click without submitting", {
    timeout: PANEL_TEST_TIMEOUT,
  }, async () => {
    const search = vi.fn().mockResolvedValue(EMPTY_RESULTS);
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    const clear = screen.getByTestId(
      "search-panel-filter-clear",
    ) as HTMLButtonElement;
    expect(clear.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("search-panel-filter-folder"), {
      target: { value: "/Sites/Foo" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-content-type"), {
      target: { value: "Page" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-workflow-state"), {
      target: { value: "Live" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-author"), {
      target: { value: "alice" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-created-from"), {
      target: { value: "2026-01-01" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-modified-to"), {
      target: { value: "2026-02-28" },
    });
    expect(clear.disabled).toBe(false);

    fireEvent.click(clear);

    for (const testId of [
      "search-panel-filter-folder",
      "search-panel-filter-content-type",
      "search-panel-filter-workflow-state",
      "search-panel-filter-author",
      "search-panel-filter-created-from",
      "search-panel-filter-created-to",
      "search-panel-filter-modified-from",
      "search-panel-filter-modified-to",
    ]) {
      expect(
        (screen.getByTestId(testId) as HTMLInputElement).value,
      ).toBe("");
    }
    expect(clear.disabled).toBe(true);
    expect(search).not.toHaveBeenCalled();
  });

  it("Enter on Clear filters never submits while Enter in a filter input does", {
    timeout: PANEL_TEST_TIMEOUT,
  }, async () => {
    const search = vi.fn().mockResolvedValue(EMPTY_RESULTS);
    render(
      <SearchPanel search={search} listSavedSearches={emptyCatalog()} />,
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "Welcome" },
    });
    fireEvent.change(screen.getByTestId("search-panel-filter-author"), {
      target: { value: "alice" },
    });
    const clear = screen.getByTestId("search-panel-filter-clear");
    fireEvent.keyDown(clear, { key: "Enter" });
    expect(search).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByTestId("search-panel-filter-author"), {
      key: "Enter",
    });
    await waitFor(
      () => {
        expect(search).toHaveBeenCalledTimes(1);
      },
      { timeout: ROUND_TRIP_TIMEOUT },
    );
  });

  it("buildDateRangeCriteria merges drafts over host bounds and hasAdvancedFilterDrafts detects blanks", () => {
    expect(hasAdvancedFilterDrafts(EMPTY_ADVANCED_CRITERIA)).toBe(false);
    expect(
      hasAdvancedFilterDrafts({
        ...EMPTY_ADVANCED_CRITERIA,
        modifiedTo: "2026-01-31",
      }),
    ).toBe(true);
    expect(
      buildDateRangeCriteria(
        { ...EMPTY_ADVANCED_CRITERIA, createdFrom: " 2026-01-01 " },
        { createdFrom: "2020-01-01", createdTo: "2020-12-31" },
      ),
    ).toEqual({ createdFrom: "2026-01-01", createdTo: "2020-12-31" });
    expect(buildDateRangeCriteria(EMPTY_ADVANCED_CRITERIA)).toEqual({});
  });

  it("saved-search date range rows encode, hydrate, and stay modeled", () => {
    const both = buildSavedSearchFields("Welcome", {
      ...EMPTY_ADVANCED_CRITERIA,
      createdFrom: "2026-01-01",
      createdTo: "2026-01-31",
      modifiedFrom: "2026-02-01",
      modifiedTo: "2026-02-28",
      contentType: "Page",
      workflowState: "Live",
    });
    // Upper bounds carry 23:59:59 so saved-search <= includes the whole day;
    // the form hydration below still shows the date-only value.
    expect(byField(both, SEARCH_FIELD_CREATED_DATE)).toMatchObject({
      operator: SEARCH_SAVE_BETWEEN_OPERATOR,
      fieldValue: "2026-01-01,2026-01-31 23:59:59",
      fieldType: "Date",
    });
    expect(byField(both, SEARCH_FIELD_MODIFIED_DATE)).toMatchObject({
      operator: SEARCH_SAVE_BETWEEN_OPERATOR,
      fieldValue: "2026-02-01,2026-02-28 23:59:59",
      fieldType: "Date",
    });
    expect(advancedFromSearchFields(both)).toMatchObject({
      contentType: "Page",
      workflowState: "Live",
      createdFrom: "2026-01-01",
      createdTo: "2026-01-31",
      modifiedFrom: "2026-02-01",
      modifiedTo: "2026-02-28",
    });
    expect(unmodeledSearchFields(both)).toEqual([]);

    const oneSided = buildSavedSearchFields("", {
      ...EMPTY_ADVANCED_CRITERIA,
      createdFrom: "2026-03-01",
      modifiedTo: "2026-03-31",
    });
    expect(byField(oneSided, SEARCH_FIELD_CREATED_DATE)).toMatchObject({
      operator: SEARCH_SAVE_GTE_OPERATOR,
      fieldValue: "2026-03-01",
    });
    expect(byField(oneSided, SEARCH_FIELD_MODIFIED_DATE)).toMatchObject({
      operator: SEARCH_SAVE_LTE_OPERATOR,
      fieldValue: "2026-03-31 23:59:59",
    });
    expect(advancedFromSearchFields(oneSided)).toMatchObject({
      createdFrom: "2026-03-01",
      createdTo: "",
      modifiedFrom: "",
      modifiedTo: "2026-03-31",
    });
    expect(unmodeledSearchFields(oneSided)).toEqual([]);
  });

  it("timestamp date bounds the date inputs cannot represent stay unmodeled and ride along", () => {
    const timestampGte = {
      fieldName: SEARCH_FIELD_CREATED_DATE,
      operator: SEARCH_SAVE_GTE_OPERATOR,
      fieldValue: "2026-01-01 12:00:00",
    };
    const timestampEqual = {
      fieldName: SEARCH_FIELD_MODIFIED_DATE,
      operator: "equal",
      fieldValue: "2026-01-05 08:30:00",
    };
    const dateOnlyLte = {
      fieldName: SEARCH_FIELD_MODIFIED_DATE,
      operator: SEARCH_SAVE_LTE_OPERATOR,
      fieldValue: "2026-02-28",
    };
    const timestampBetween = {
      fieldName: SEARCH_FIELD_CREATED_DATE,
      operator: SEARCH_SAVE_BETWEEN_OPERATOR,
      fieldValue: "2026-01-01 12:00:00,2026-01-31 23:59:59",
    };
    const carried = [
      timestampGte,
      timestampEqual,
      dateOnlyLte,
      timestampBetween,
    ];
    expect(advancedFromSearchFields(carried)).toEqual(
      EMPTY_ADVANCED_CRITERIA,
    );
    expect(unmodeledSearchFields(carried)).toEqual(carried);

    const canonical = buildSavedSearchFields("", {
      ...EMPTY_ADVANCED_CRITERIA,
      createdFrom: "2026-01-01",
      createdTo: "2026-01-31",
    });
    expect(unmodeledSearchFields([...carried, ...canonical])).toEqual(carried);
    expect(advancedFromSearchFields([...carried, ...canonical])).toMatchObject(
      {
        createdFrom: "2026-01-01",
        createdTo: "2026-01-31",
      },
    );
  });

  it("Edit criteria hydrates the date-range and selector drafts from saved rows", {
    timeout: PANEL_TEST_TIMEOUT,
  }, async () => {
    const saved: SearchDef[] = [
      { name: "Range Search", label: "Range Search", standardSearch: true },
    ];
    const detailFields = buildSavedSearchFields("Welcome", {
      ...EMPTY_ADVANCED_CRITERIA,
      contentType: "Page",
      workflowState: "Live",
      createdFrom: "2026-01-01",
      createdTo: "2026-01-31",
    });
    const getSearchDetail = vi.fn().mockResolvedValue({
      name: "Range Search",
      label: "Range Search",
      type: "StandardSearch",
      fields: detailFields,
    } as SearchDef);
    render(
      <SearchPanel
        listSavedSearches={vi.fn().mockResolvedValue(saved)}
        getSearchDetail={getSearchDetail}
        updateSavedSearch={vi.fn()}
      />,
    );
    await waitFor(
      () => {
        expect(screen.getByTestId("search-panel-saved-select")).toBeTruthy();
      },
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
      target: { value: "Range Search" },
    });
    fireEvent.click(screen.getByTestId("search-panel-saved-edit"));
    await waitFor(
      () => {
        expect(
          screen.getByTestId("search-panel-saved-edit-notice"),
        ).toHaveTextContent(/loaded/i);
      },
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    expect(
      (screen.getByTestId("search-panel-filter-content-type") as HTMLInputElement)
        .value,
    ).toBe("Page");
    expect(
      (
        screen.getByTestId(
          "search-panel-filter-workflow-state",
        ) as HTMLInputElement
      ).value,
    ).toBe("Live");
    expect(
      (screen.getByTestId("search-panel-filter-created-from") as HTMLInputElement)
        .value,
    ).toBe("2026-01-01");
    expect(
      (screen.getByTestId("search-panel-filter-created-to") as HTMLInputElement)
        .value,
    ).toBe("2026-01-31");
    expect(
      (screen.getByTestId("search-panel-filter-modified-from") as HTMLInputElement)
        .value,
    ).toBe("");
    expect(
      (
        screen.getByTestId(
          "search-panel-filter-clear",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
});

function byField(
  fields: ReturnType<typeof buildSavedSearchFields>,
  fieldName: string,
) {
  return fields.find((row) => row.fieldName === fieldName);
}
