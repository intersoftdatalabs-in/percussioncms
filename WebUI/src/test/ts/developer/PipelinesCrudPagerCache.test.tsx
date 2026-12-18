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

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import * as pipelinesApi from "../../../main/ts/api/developer/pipelinesApi";
import { PipelinesPanel } from "../../../main/ts/developer/PipelinesPanel";
import { PipelineDetailPanel } from "../../../main/ts/developer/PipelineDetailPanel";

vi.mock("../../../main/ts/api/developer/pipelinesApi", async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  listApplications: vi.fn(),
  createPipelineApplication: vi.fn(),
  getApplicationDetail: vi.fn(),
  getPipelineIr: vi.fn(),
  getPipelineOpenApi: vi.fn().mockResolvedValue('openapi: "3.0.3"\npaths: {}\n'),
  getApplicationValidation: vi.fn().mockResolvedValue({ valid: true, problems: [] }),
  getTracing: vi.fn().mockResolvedValue({ enabled: false }),
  getSecurity: vi.fn().mockResolvedValue({ acl: [], notifierRecipients: [] }),
  putSecurity: vi.fn(),
  getPager: vi.fn(),
  putPager: vi.fn(),
  getCacheConfig: vi.fn(),
  putCacheConfig: vi.fn(),
  createPipelineResource: vi.fn(),
  updatePipelineResource: vi.fn(),
  deletePipelineResource: vi.fn(),
}));

describe("Developer Pipelines APP-01, APP-03, PAG-01/02, CCH-01/02", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("creates a blank pipeline application from PipelinesPanel", async () => {
    vi.mocked(pipelinesApi.listApplications).mockResolvedValue([]);
    vi.mocked(pipelinesApi.createPipelineApplication).mockResolvedValue({
      id: 101,
      name: "blank_app",
      description: "Blank",
      enabled: false,
      dataSets: [],
    });

    render(
      <BootstrapProvider value={{ userName: "Admin", isAdmin: true }}>
        <PipelinesPanel />
      </BootstrapProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("developer-pipe-create")).toBeTruthy(),
    );

    fireEvent.change(screen.getByTestId("developer-pipe-create-name"), {
      target: { value: "blank_app" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-create-desc"), {
      target: { value: "Blank" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-create-submit"));

    await waitFor(() =>
      expect(pipelinesApi.createPipelineApplication).toHaveBeenCalledWith({
        name: "blank_app",
        description: "Blank",
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("developer-pipe-create-notice")).toBeTruthy(),
    );
  });

  it("supports resource CRUD, pager write, and cache config in PipelineDetailPanel", async () => {
    vi.mocked(pipelinesApi.getApplicationDetail).mockResolvedValue({
      id: 101,
      name: "blank_app",
      enabled: false,
      dataSets: [],
    });
    vi.mocked(pipelinesApi.getPipelineIr).mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "items",
          kind: "QUERY",
          requestPage: "items",
          presentStages: [],
        },
      ],
    });
    vi.mocked(pipelinesApi.getPager).mockResolvedValue({
      present: true,
      maxRowsPerPage: 25,
      maxPages: 10,
      maxPageLinks: 5,
      sort: [{ column: "ITEMS.NAME", ascending: true }],
    });
    vi.mocked(pipelinesApi.getCacheConfig).mockResolvedValue({
      present: true,
      enabled: true,
      additionalKeys: ["PSXUserContext/User/Name"],
      dependencies: ["otherApp/otherRes"],
    });
    vi.mocked(pipelinesApi.createPipelineResource).mockResolvedValue({
      name: "orders",
      kind: "UPDATE",
    });
    vi.mocked(pipelinesApi.putPager).mockResolvedValue({
      present: true,
      maxRowsPerPage: 50,
      maxPages: 20,
      maxPageLinks: 8,
      sort: [{ column: "ITEMS.ID", ascending: false }],
    });
    vi.mocked(pipelinesApi.putCacheConfig).mockResolvedValue({
      present: true,
      enabled: false,
      additionalKeys: ["PSXCookie/sid"],
      dependencies: ["appB/resB"],
    });

    render(
      <BootstrapProvider value={{ userName: "Admin", isAdmin: true }}>
        <PipelineDetailPanel idOrName="blank_app" onBack={() => {}} />
      </BootstrapProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("developer-pipe-resource-crud")).toBeTruthy(),
    );

    // Add resource (APP-03)
    fireEvent.change(screen.getByTestId("developer-pipe-res-name"), {
      target: { value: "orders" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-res-kind"), {
      target: { value: "UPDATE" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-res-add"));

    await waitFor(() =>
      expect(pipelinesApi.createPipelineResource).toHaveBeenCalledWith("blank_app", {
        name: "orders",
        kind: "UPDATE",
        description: undefined,
      }),
    );

    // Switch to Processing & Data tab and unlock Edit mode
    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));

    // Save pager (PAG-01/02)
    fireEvent.change(screen.getByTestId("developer-pipe-pager-rows"), {
      target: { value: "50" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-pages"), {
      target: { value: "20" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-links"), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-sort-input"), {
      target: { value: "ITEMS.ID:desc" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-pager-save"));

    await waitFor(() =>
      expect(pipelinesApi.putPager).toHaveBeenCalledWith("blank_app", "orders", {
        present: true,
        maxRowsPerPage: 50,
        maxPages: 20,
        maxPageLinks: 8,
        sort: [{ column: "ITEMS.ID", ascending: false }],
      }),
    );

    // Save cache config (CCH-01/02)
    fireEvent.click(screen.getByTestId("developer-pipe-cache-enabled"));
    fireEvent.change(screen.getByTestId("developer-pipe-cache-keys"), {
      target: { value: "PSXCookie/sid" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-cache-deps"), {
      target: { value: "appB/resB" },
    });
    fireEvent.click(screen.getByTestId("developer-pipe-cache-save"));

    await waitFor(() =>
      expect(pipelinesApi.putCacheConfig).toHaveBeenCalledWith("blank_app", "orders", {
        present: true,
        enabled: false,
        additionalKeys: ["PSXCookie/sid"],
        dependencies: ["appB/resB"],
      }),
    );
  });

  it("normalizes pager and cache inputs on save so dirty flag clears", async () => {
    vi.mocked(pipelinesApi.getApplicationDetail).mockResolvedValue({
      id: 102,
      name: "norm_app",
      enabled: false,
      dataSets: [{ name: "items" }],
    });
    vi.mocked(pipelinesApi.getPipelineIr).mockResolvedValue({
      irVersion: "1.0",
      source: "NATIVE",
      resources: [
        {
          name: "items",
          kind: "QUERY",
          requestPage: "items",
          presentStages: [],
        },
      ],
    });
    vi.mocked(pipelinesApi.getPager).mockResolvedValue({
      present: true,
      maxRowsPerPage: 25,
      maxPages: 10,
      maxPageLinks: 5,
      sort: [{ column: "ITEMS.NAME", ascending: true }],
    });
    vi.mocked(pipelinesApi.getCacheConfig).mockResolvedValue({
      present: true,
      enabled: true,
      additionalKeys: ["PSXUserContext/User/Name"],
      dependencies: ["otherApp/otherRes"],
    });
    vi.mocked(pipelinesApi.putPager).mockResolvedValue({
      present: true,
      maxRowsPerPage: 50,
      maxPages: 10,
      maxPageLinks: 5,
      sort: [
        { column: "ITEMS.ID", ascending: false },
        { column: "ITEMS.NAME", ascending: true },
      ],
    });
    vi.mocked(pipelinesApi.putCacheConfig).mockResolvedValue({
      present: true,
      enabled: true,
      additionalKeys: ["PSXCookie/sid"],
      dependencies: ["appB/resB"],
    });

    render(
      <BootstrapProvider value={{ userName: "Admin", isAdmin: true }}>
        <PipelineDetailPanel idOrName="norm_app" onBack={() => {}} />
      </BootstrapProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("developer-pipe-tab-processing")).toBeTruthy(),
    );
    fireEvent.click(screen.getByTestId("developer-pipe-tab-processing"));
    fireEvent.click(screen.getByTestId("developer-pipe-lock-edit"));

    // Un-normalized pager inputs: whitespace, uppercase :DESC, implicit :asc
    fireEvent.change(screen.getByTestId("developer-pipe-pager-rows"), {
      target: { value: " 50 " },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-pager-sort-input"), {
      target: { value: "ITEMS.ID : DESC\n\nITEMS.NAME" },
    });
    expect(screen.getByTestId("developer-pipe-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-pipe-pager-save"));

    await waitFor(() =>
      expect(
        (screen.getByTestId("developer-pipe-pager-rows") as HTMLInputElement).value,
      ).toBe("50"),
    );
    expect(
      (screen.getByTestId("developer-pipe-pager-sort-input") as HTMLTextAreaElement).value,
    ).toBe("ITEMS.ID:desc\nITEMS.NAME:asc");
    expect(screen.getByTestId("developer-pipe-lock-save")).toBeDisabled();

    // Un-normalized cache inputs: extra blank lines / whitespace
    fireEvent.change(screen.getByTestId("developer-pipe-cache-keys"), {
      target: { value: "  PSXCookie/sid  \n\n" },
    });
    fireEvent.change(screen.getByTestId("developer-pipe-cache-deps"), {
      target: { value: "\n  appB/resB \n" },
    });
    expect(screen.getByTestId("developer-pipe-lock-save")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-pipe-cache-save"));

    await waitFor(() =>
      expect(
        (screen.getByTestId("developer-pipe-cache-keys") as HTMLTextAreaElement).value,
      ).toBe("PSXCookie/sid"),
    );
    expect(
      (screen.getByTestId("developer-pipe-cache-deps") as HTMLTextAreaElement).value,
    ).toBe("appB/resB");
    expect(screen.getByTestId("developer-pipe-lock-save")).toBeDisabled();
  });

  it("clears selected resource on delete and resets pager/cache/CRUD state on app switch", async () => {
    vi.mocked(pipelinesApi.getApplicationDetail).mockImplementation(async (name) => ({
      id: name === "app_one" ? 201 : 202,
      name: String(name),
      enabled: false,
      dataSets: name === "app_one" ? [{ name: "onlyRes" }] : [],
    }));
    vi.mocked(pipelinesApi.getPipelineIr).mockImplementation(async (name) => ({
      irVersion: "1.0",
      source: "NATIVE",
      resources:
        name === "app_one"
          ? [
              {
                name: "onlyRes",
                kind: "QUERY",
                requestPage: "onlyRes",
                presentStages: [],
              },
            ]
          : [],
    }));
    vi.mocked(pipelinesApi.getPager).mockResolvedValue({
      present: true,
      maxRowsPerPage: 42,
      maxPages: 7,
      maxPageLinks: 3,
      sort: [{ column: "COL_A", ascending: true }],
    });
    vi.mocked(pipelinesApi.getCacheConfig).mockResolvedValue({
      present: true,
      enabled: true,
      additionalKeys: ["k1"],
      dependencies: ["d1"],
    });
    vi.mocked(pipelinesApi.deletePipelineResource).mockResolvedValue(undefined);

    const { rerender } = render(
      <BootstrapProvider value={{ userName: "Admin", isAdmin: true }}>
        <PipelineDetailPanel idOrName="app_one" onBack={() => {}} />
      </BootstrapProvider>,
    );

    await waitFor(() =>
      expect(
        (screen.getByTestId("developer-pipe-pager-rows") as HTMLInputElement).value,
      ).toBe("42"),
    );
    expect(
      (screen.getByTestId("developer-pipe-cache-keys") as HTMLTextAreaElement).value,
    ).toBe("k1");

    // Delete the only resource -> resourceName clears and delete/rename disable
    fireEvent.click(screen.getByTestId("developer-pipe-res-delete"));
    await waitFor(() =>
      expect(pipelinesApi.deletePipelineResource).toHaveBeenCalledWith("app_one", "onlyRes"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("developer-pipe-res-delete")).toBeDisabled(),
    );
    // The pager/cache reset rides the resourceName="" state update through
    // the pager effect (async React flush), not the delete-button commit, so
    // await it: under full-suite contention the synchronous read below raced
    // the reset and saw the stale "42" (#8142).
    await waitFor(() =>
      expect(
        (screen.getByTestId("developer-pipe-pager-rows") as HTMLInputElement).value,
      ).toBe("-1"),
    );
    expect(
      (screen.getByTestId("developer-pipe-cache-keys") as HTMLTextAreaElement).value,
    ).toBe("");

    // Switch to blank app -> notices and inputs reset
    rerender(
      <BootstrapProvider value={{ userName: "Admin", isAdmin: true }}>
        <PipelineDetailPanel idOrName="app_two" onBack={() => {}} />
      </BootstrapProvider>,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("developer-pipe-res-notice")).toBeNull(),
    );
    // Same async-flush rationale as the post-delete block above: the
    // app-switch reset commits with the [idOrName] effect, so await the
    // settled inputs instead of reading them synchronously (#8142).
    await waitFor(() =>
      expect(
        (screen.getByTestId("developer-pipe-pager-rows") as HTMLInputElement).value,
      ).toBe("-1"),
    );
    expect(
      (screen.getByTestId("developer-pipe-cache-deps") as HTMLTextAreaElement).value,
    ).toBe("");
  });

  it("normalizes Jackson-collapsed singular sort, additionalKeys, and dependencies in unwrap helpers", () => {
    const pager = pipelinesApi.unwrapPipelinePager({
      PipelinePager: {
        present: true,
        maxRowsPerPage: 25,
        maxPages: 5,
        maxPageLinks: 3,
        sort: { column: "ITEMS.NAME", ascending: false },
      },
    });
    expect(pager.sort).toEqual([{ column: "ITEMS.NAME", ascending: false }]);

    const emptyPager = pipelinesApi.unwrapPipelinePager({
      PipelinePager: { present: false, maxRowsPerPage: -1, maxPages: -1, maxPageLinks: 10 },
    });
    expect(emptyPager.sort).toEqual([]);

    const cache = pipelinesApi.unwrapPipelineCacheConfig({
      PipelineCacheConfig: {
        present: true,
        enabled: true,
        additionalKeys: "PSXUserContext/User/Name",
        dependencies: "otherApp/otherRes",
      },
    });
    expect(cache.additionalKeys).toEqual(["PSXUserContext/User/Name"]);
    expect(cache.dependencies).toEqual(["otherApp/otherRes"]);

    const emptyCache = pipelinesApi.unwrapPipelineCacheConfig({
      PipelineCacheConfig: { present: false, enabled: false },
    });
    expect(emptyCache.additionalKeys).toEqual([]);
    expect(emptyCache.dependencies).toEqual([]);
  });
});
