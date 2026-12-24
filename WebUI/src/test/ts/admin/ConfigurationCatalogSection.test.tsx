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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationCatalogSection } from "../../../main/ts/admin/configuration/ConfigurationCatalogSection";
import * as configApi from "../../../main/ts/api/configcatalog";
import { ConfigurationCatalogForbiddenError } from "../../../main/ts/api/configcatalog";

vi.mock("../../../main/ts/api/configcatalog", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/configcatalog")
  >("../../../main/ts/api/configcatalog");
  return {
    ...actual,
    listConfigurationCatalog: vi.fn(),
    getConfigurationCatalogEntry: vi.fn(),
  };
});

const mockedList = vi.mocked(configApi.listConfigurationCatalog);
const mockedGet = vi.mocked(configApi.getConfigurationCatalogEntry);

const PORT = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "8080",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

const MAIL_SECRET = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  description: "SMTP password",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

describe("ConfigurationCatalogSection (#9029 Slice 1)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders rows with restart indicator and masked secret (never raw)", async () => {
    mockedList.mockResolvedValue([PORT, MAIL_SECRET]);
    render(<ConfigurationCatalogSection />);

    expect(await screen.findByTestId("config-row-bindPort")).toBeDefined();
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("8080");
    expect(screen.getByTestId("config-restart-bindPort").textContent).toMatch(/Restart required/);
    // Secret cell is exactly the mask — a raw value could never render here.
    expect(screen.getByTestId("config-current-auth.mail.password").textContent?.trim()).toBe(
      "********",
    );
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "s3cr3t",
    );
  });

  it("inspect loads the detail endpoint and shows restart + secret state", async () => {
    mockedList.mockResolvedValue([MAIL_SECRET]);
    mockedGet.mockResolvedValue(MAIL_SECRET);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-auth.mail.password"));

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("********"),
    );
    expect(mockedGet).toHaveBeenCalledWith("auth.mail.password");
    expect(screen.getByTestId("config-detail-secret").textContent).toMatch(/Configured \(masked\)/);
    expect(screen.getByTestId("config-detail").textContent).toMatch(/Restart required/);
  });

  it("refresh applies search/category/source filters to the server query", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "bind" },
    });
    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Server" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "server.properties" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));

    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "bind",
        category: "Server",
        sourceFile: "server.properties",
      }),
    );
  });

  it("modified-from-default filter narrows visible rows client-side", async () => {
    mockedList.mockResolvedValue([
      PORT,
      { ...PORT, key: "requestTimeMax", currentValue: "60", modifiedFromDefault: false },
    ]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-requestTimeMax");

    fireEvent.click(screen.getByTestId("config-modified-only"));
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();
    expect(screen.queryByTestId("config-row-requestTimeMax")).toBeNull();
  });

  it("empty result shows the empty state, not an error", async () => {
    mockedList.mockResolvedValue([]);
    render(<ConfigurationCatalogSection />);
    expect(await screen.findByTestId("config-catalog-empty")).toBeDefined();
    expect(screen.queryByTestId("config-catalog-error")).toBeNull();
  });

  it("403 shows the forbidden message and no table", async () => {
    mockedList.mockRejectedValue(new ConfigurationCatalogForbiddenError());
    render(<ConfigurationCatalogSection />);
    expect(await screen.findByTestId("config-catalog-forbidden")).toBeDefined();
    expect(screen.queryByTestId("config-catalog-table")).toBeNull();
  });
});
