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
});
