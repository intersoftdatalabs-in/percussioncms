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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContentListEditor } from "@/publishing/design/ContentListEditor";

const createContentList = vi.fn();
const updateContentList = vi.fn();

vi.mock("@/api/publishing/designApi", () => ({
  createContentList: (...args: unknown[]) => createContentList(...args),
  updateContentList: (...args: unknown[]) => updateContentList(...args),
  deleteContentList: vi.fn(),
  listContentListGeneratorExtensionNames: vi
    .fn()
    .mockResolvedValue([
      "Java/global/percussion/system/sys_SearchGenerator",
    ]),
  listContentListExpanderExtensionNames: vi
    .fn()
    .mockResolvedValue([
      "Java/global/percussion/system/sys_SiteTemplateExpander",
    ]),
}));

vi.mock("@/api/developer/itemFiltersApi", () => ({
  listItemFilters: () => Promise.resolve([]),
}));

const existing = {
  contentListId: "5",
  name: "NightCl",
  description: "old",
  listType: "modern",
  generator: "Java/global/percussion/system/sys_SearchGenerator",
  expander: "Java/global/percussion/system/sys_SiteTemplateExpander",
  type: "Normal",
  editionType: "Publish",
  generatorParams: { query: "select 1" },
  expanderParams: { template: "page" },
};

describe("ContentListEditor pickers, params, type and edition type (#8400)", () => {
  beforeEach(() => {
    createContentList.mockReset();
    updateContentList.mockReset();
  });

  it("populates generator and expander pickers from registered extensions", async () => {
    render(
      <ContentListEditor
        contentList={existing}
        onSaved={() => undefined}
        onCancel={() => undefined}
      />,
    );
    await waitFor(() =>
      expect(
        document.querySelector(
          '#contentlist-generators option[value="Java/global/percussion/system/sys_SearchGenerator"]',
        ),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector(
        '#contentlist-expanders option[value="Java/global/percussion/system/sys_SiteTemplateExpander"]',
      ),
    ).not.toBeNull();
    expect(screen.getByTestId("contentlist-expander")).toHaveValue(
      "Java/global/percussion/system/sys_SiteTemplateExpander",
    );
    expect(screen.getByTestId("contentlist-processing-type")).toHaveValue(
      "Normal",
    );
    expect(screen.getByTestId("contentlist-edition-type")).toHaveValue(
      "Publish",
    );
    expect(screen.getByTestId("contentlist-generator-param-key-0")).toHaveValue(
      "query",
    );
    expect(
      screen.getByTestId("contentlist-generator-param-value-0"),
    ).toHaveValue("select 1");
    expect(screen.getByTestId("contentlist-expander-param-key-0")).toHaveValue(
      "template",
    );
  });

  it("persists expander, params, type and edition type on save", async () => {
    updateContentList.mockResolvedValue({ contentListId: "5", name: "NightCl" });
    const onSaved = vi.fn();
    render(
      <ContentListEditor
        contentList={existing}
        onSaved={onSaved}
        onCancel={() => undefined}
      />,
    );
    await screen.findByTestId("contentlist-item-filter");
    fireEvent.change(screen.getByTestId("contentlist-processing-type"), {
      target: { value: "Incremental" },
    });
    fireEvent.change(screen.getByTestId("contentlist-edition-type"), {
      target: { value: "Unpublish Then Publish" },
    });
    fireEvent.change(screen.getByTestId("contentlist-expander"), {
      target: { value: "sys_CustomExpander" },
    });
    fireEvent.change(screen.getByTestId("contentlist-generator-param-value-0"), {
      target: { value: "select 2" },
    });
    fireEvent.click(screen.getByTestId("contentlist-expander-param-add"));
    fireEvent.change(screen.getByTestId("contentlist-expander-param-key-1"), {
      target: { value: "mode" },
    });
    fireEvent.change(screen.getByTestId("contentlist-expander-param-value-1"), {
      target: { value: "fast" },
    });
    fireEvent.click(screen.getByTestId("contentlist-save"));
    await waitFor(() => expect(updateContentList).toHaveBeenCalled());
    expect(updateContentList).toHaveBeenCalledWith("5", {
      name: "NightCl",
      description: "old",
      generator: "Java/global/percussion/system/sys_SearchGenerator",
      expander: "sys_CustomExpander",
      type: "Incremental",
      editionType: "Unpublish Then Publish",
      generatorParams: { query: "select 2" },
      expanderParams: { template: "page", mode: "fast" },
      url: undefined,
      listType: "modern",
      itemFilterId: "",
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("hides expander and param editors on a legacy list but keeps type selectors", async () => {
    render(
      <ContentListEditor
        contentList={{
          contentListId: "7",
          name: "LegacyCl",
          listType: "legacy",
          url: "/Rhythmyx/legacy",
          type: "Incremental",
          editionType: "Unpublish Then Publish",
        }}
        onSaved={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(screen.queryByTestId("contentlist-expander")).toBeNull();
    expect(screen.queryByTestId("contentlist-generator-param-add")).toBeNull();
    expect(screen.getByTestId("contentlist-processing-type")).toHaveValue(
      "Incremental",
    );
    expect(screen.getByTestId("contentlist-edition-type")).toHaveValue(
      "Unpublish Then Publish",
    );
  });
});
