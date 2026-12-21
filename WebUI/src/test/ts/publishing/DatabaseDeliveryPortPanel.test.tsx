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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseDeliveryPortPanel } from "@/publishing/components/DatabaseDeliveryPortPanel";
import { DirtyFormProvider } from "@/publishing/dirtyFormContext";

vi.mock("@/api/publishing/serversApi", () => ({
  getServer: vi.fn(),
  updateServer: vi.fn(),
}));

const serversApi = await import("@/api/publishing/serversApi");

const PASSWORD = "s3cret-db-password";

function mysqlServer(port = "3306") {
  return {
    serverId: "9",
    serverName: "mysql-prod",
    isDefault: false,
    properties: [
      { key: "driver", value: "MYSQL" },
      { key: "server", value: "old.example" },
      { key: "port", value: port },
      { key: "userid", value: "cmsdb" },
      { key: "database", value: "rxdb" },
      { key: "password", value: PASSWORD },
    ],
  };
}

function renderPanel(): void {
  render(
    <DirtyFormProvider>
      <DatabaseDeliveryPortPanel siteId={42} serverId="9" />
    </DirtyFormProvider>,
  );
}

describe("DatabaseDeliveryPortPanel", () => {
  beforeEach(() => {
    vi.mocked(serversApi.getServer).mockReset();
    vi.mocked(serversApi.updateServer).mockReset();
  });

  it("does not write a Local folder and does not show the password", async () => {
    vi.mocked(serversApi.getServer).mockResolvedValue({
      serverId: "3",
      serverName: "local-files",
      properties: [
        { key: "driver", value: "Local" },
        { key: "folder", value: "/kept/local" },
        { key: "password", value: PASSWORD },
      ],
    });
    renderPanel();
    fireEvent.click(screen.getByTestId("db-port-open"));
    expect(await screen.findByTestId("db-port-not-database")).toHaveTextContent(
      /only on a database delivery server/i,
    );
    expect(screen.queryByTestId("db-port-save")).toBeNull();
    expect(screen.queryByTestId("db-port-database")).toBeNull();
    expect(document.body.textContent).not.toContain(PASSWORD);
    expect(document.body.textContent).not.toContain("/kept/local");
    expect(serversApi.updateServer).not.toHaveBeenCalled();
  });

  it("saves only the port and keeps host, user, database, name, driver, and default", async () => {
    vi.mocked(serversApi.getServer)
      .mockResolvedValueOnce(mysqlServer())
      .mockResolvedValueOnce(mysqlServer("3307"));
    vi.mocked(serversApi.updateServer).mockResolvedValue({});
    renderPanel();
    fireEvent.click(screen.getByTestId("db-port-open"));
    expect(await screen.findByTestId("db-port-current")).toHaveTextContent("3306");
    expect(screen.getByTestId("db-port-host")).toHaveTextContent("old.example");
    expect(screen.getByTestId("db-port-user")).toHaveTextContent("cmsdb");
    expect(screen.getByTestId("db-port-database")).toHaveTextContent("rxdb");
    expect(screen.getByTestId("db-port-name")).toHaveTextContent("mysql-prod");
    expect(screen.getByTestId("db-port-driver")).toHaveTextContent("MYSQL");
    expect(screen.getByTestId("db-port-default")).toHaveTextContent("no");
    expect(document.body.textContent).not.toContain(PASSWORD);

    fireEvent.change(screen.getByTestId("db-port-input"), {
      target: { value: "3307" },
    });
    fireEvent.click(screen.getByTestId("db-port-save"));
    await waitFor(() => expect(serversApi.updateServer).toHaveBeenCalledTimes(1));
    expect(serversApi.updateServer).toHaveBeenCalledWith(42, "9", {
      serverInfo: { properties: [{ key: "port", value: "3307" }] },
    });
    await waitFor(() =>
      expect(screen.getByTestId("db-port-current")).toHaveTextContent("3307"),
    );
    expect(screen.getByTestId("db-port-host")).toHaveTextContent("old.example");
    expect(screen.getByTestId("db-port-user")).toHaveTextContent("cmsdb");
    expect(screen.getByTestId("db-port-database")).toHaveTextContent("rxdb");
    expect(screen.getByTestId("db-port-name")).toHaveTextContent("mysql-prod");
    expect(screen.getByTestId("db-port-driver")).toHaveTextContent("MYSQL");
    expect(screen.getByTestId("db-port-default")).toHaveTextContent("no");
    expect(document.body.textContent).not.toContain(PASSWORD);
  });

  it("does not write a blank or non-numeric port or a cancel", async () => {
    vi.mocked(serversApi.getServer).mockResolvedValue(mysqlServer());
    renderPanel();
    fireEvent.click(screen.getByTestId("db-port-open"));
    await screen.findByTestId("db-port-input");

    fireEvent.change(screen.getByTestId("db-port-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("db-port-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Database port is required/i);
    expect(serversApi.updateServer).not.toHaveBeenCalled();
    expect(screen.getByTestId("db-port-current")).toHaveTextContent("3306");

    fireEvent.change(screen.getByTestId("db-port-input"), {
      target: { value: "33a" },
    });
    fireEvent.click(screen.getByTestId("db-port-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/only digits/i);
    expect(serversApi.updateServer).not.toHaveBeenCalled();
    expect(screen.getByTestId("db-port-current")).toHaveTextContent("3306");

    fireEvent.change(screen.getByTestId("db-port-input"), {
      target: { value: "3308" },
    });
    fireEvent.click(screen.getByTestId("db-port-cancel"));
    fireEvent.click(
      await screen.findByTestId("publishing-dirty-confirm-ok"),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("publishing-dirty-confirm")).toBeNull(),
    );
    expect(serversApi.updateServer).not.toHaveBeenCalled();
    expect(screen.getByTestId("db-port-current")).toHaveTextContent("3306");
    expect(screen.queryByTestId("db-port-form")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("keeps the previous port on HTTP 400, 403, and 409", async () => {
    vi.mocked(serversApi.getServer).mockResolvedValue(mysqlServer());
    renderPanel();
    fireEvent.click(screen.getByTestId("db-port-open"));
    await screen.findByTestId("db-port-input");

    const cases = [
      [400, "Database port is required.", /Database port is required|400/i],
      [403, "Admin or Designer role required", /Admin or Designer|403|Forbidden/i],
      [409, "Publish server name already exists", /already exists|409|Conflict/i],
    ] as const;
    for (const [status, messageText, pattern] of cases) {
      vi.mocked(serversApi.updateServer).mockRejectedValueOnce({
        status,
        statusText: String(status),
        body: { message: messageText },
      });
      fireEvent.change(screen.getByTestId("db-port-input"), {
        target: { value: String(2000 + status) },
      });
      fireEvent.click(screen.getByTestId("db-port-save"));
      expect(await screen.findByRole("alert")).toHaveTextContent(pattern);
      expect(screen.getByTestId("db-port-current")).toHaveTextContent("3306");
      expect(screen.getByTestId("db-port-host")).toHaveTextContent("old.example");
      expect(screen.getByTestId("db-port-database")).toHaveTextContent("rxdb");
      expect(screen.getByTestId("db-port-form")).toBeTruthy();
    }
    expect(document.body.textContent).not.toContain(PASSWORD);
  });
});
