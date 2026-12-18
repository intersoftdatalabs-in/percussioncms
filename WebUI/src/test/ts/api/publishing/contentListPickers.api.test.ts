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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "@/api/client";
import {
  createContentList,
  getContentList,
  listContentListExpanderExtensionNames,
  listContentListGeneratorExtensionNames,
  listContentListPickerExtensionNames,
  listContentLists,
  unwrapContentList,
} from "@/api/publishing/designApi";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  };
});

vi.mock("@/api/developer/extensionsApi", async () => {
  const actual = await vi.importActual<
    typeof import("@/api/developer/extensionsApi")
  >("@/api/developer/extensionsApi");
  return {
    ...actual,
    listExtensions: vi.fn().mockResolvedValue([
      {
        extensionName: "Java/global/percussion/system/sys_SearchGenerator",
        supportedInterfaces: [
          "com.percussion.services.publisher.IPSContentListGenerator",
        ],
      },
      {
        extensionName: "Java/global/percussion/system/sys_SiteTemplateExpander",
        supportedInterfaces: [
          "com.percussion.services.publisher.IPSTemplateExpander",
        ],
      },
      {
        extensionName: "Java/global/percussion/task/perc_AntEditionTask",
        supportedInterfaces: ["com.percussion.rx.publisher.IPSEditionTask"],
      },
    ]),
  };
});

const getMock = vi.mocked(client.get);
const postMock = vi.mocked(client.post);

describe("content list pickers and params designApi (#8400)", () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
  });

  it("offers only generator extensions to the generator picker", async () => {
    await expect(listContentListGeneratorExtensionNames()).resolves.toEqual([
      "Java/global/percussion/system/sys_SearchGenerator",
    ]);
  });

  it("offers only expander extensions to the expander picker", async () => {
    await expect(listContentListExpanderExtensionNames()).resolves.toEqual([
      "Java/global/percussion/system/sys_SiteTemplateExpander",
    ]);
  });

  it("loads both picker catalogs together", async () => {
    await expect(listContentListPickerExtensionNames()).resolves.toEqual({
      generators: ["Java/global/percussion/system/sys_SearchGenerator"],
      expanders: ["Java/global/percussion/system/sys_SiteTemplateExpander"],
    });
  });

  it("posts param maps in the JAXB entry form on create", async () => {
    postMock.mockResolvedValue({
      contentList: {
        contentListId: "12",
        name: "NightCl",
        expander: "sys_SiteTemplateExpander",
        type: "Incremental",
        editionType: "Unpublish Then Publish",
        generatorParams: { entry: [{ key: "query", value: "select 1" }] },
        expanderParams: { entry: [{ key: "template", value: "page" }] },
      },
    });
    const created = await createContentList({
      name: "NightCl",
      generator: "sys_SearchGenerator",
      expander: "sys_SiteTemplateExpander",
      type: "Incremental",
      editionType: "Unpublish Then Publish",
      generatorParams: { query: "select 1" },
      expanderParams: { template: "page" },
    });
    expect(postMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/publishingdesign\/contentlists$/),
      {
        contentList: {
          name: "NightCl",
          generator: "sys_SearchGenerator",
          expander: "sys_SiteTemplateExpander",
          type: "Incremental",
          editionType: "Unpublish Then Publish",
          // JAXB map entry form: a plain object does not bind into the Map live (#8400).
          generatorParams: { entry: [{ key: "query", value: "select 1" }] },
          expanderParams: { entry: [{ key: "template", value: "page" }] },
        },
      },
    );
    expect(created.type).toBe("Incremental");
    expect(created.generatorParams).toEqual({ query: "select 1" });
    expect(created.expanderParams).toEqual({ template: "page" });
  });

  it("unwraps entry-form params and type fields on list and get", async () => {
    const wire = {
      contentListId: "5",
      name: "NightCl",
      listType: "modern",
      generator: "sys_SearchGenerator",
      expander: "sys_SiteTemplateExpander",
      type: "Normal",
      editionType: "Publish",
      generatorParams: { entry: [{ key: "query", value: "select 1" }] },
      expanderParams: { template: "page" },
    };
    getMock.mockResolvedValue([wire]);
    const lists = await listContentLists();
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({
      expander: "sys_SiteTemplateExpander",
      type: "Normal",
      editionType: "Publish",
      generatorParams: { query: "select 1" },
      expanderParams: { template: "page" },
    });

    getMock.mockResolvedValue({ contentList: wire });
    const one = await getContentList("5");
    expect(one.generatorParams).toEqual({ query: "select 1" });
    expect(one.expander).toBe("sys_SiteTemplateExpander");
  });

  it("unwrapContentList accepts a flat summary", () => {
    expect(
      unwrapContentList({
        contentListId: 42,
        name: "Flat",
        type: "Incremental",
        generatorParams: { query: "x" },
      }),
    ).toMatchObject({
      contentListId: "42",
      name: "Flat",
      type: "Incremental",
      generatorParams: { query: "x" },
    });
  });
});
