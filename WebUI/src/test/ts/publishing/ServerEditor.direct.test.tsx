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
import { ServerEditor } from "@/publishing/components/ServerEditor";
import type { PublishServer } from "@/publishing/types";

const EXISTING_FTP: PublishServer = {
  serverId: 7,
  serverName: "Prod FTP",
  serverType: "PRODUCTION",
  type: "File",
  properties: {
    driver: "FTP",
    serverip: "ftp.example.com",
    port: "21",
    userid: "alice",
    password: "secret",
    folder: "/sites",
  },
};

function select(id: string, value: string): void {
  fireEvent.change(document.getElementById(id) as HTMLSelectElement, {
    target: { value },
  });
}

/**
 * Direct branch coverage for ServerEditor (#9199) beyond the save-error
 * paths in ServerEditor.save.test.tsx: client validation, type/driver
 * switching, edit-mode save/delete, dirty tracking, and staging rules.
 */
describe("ServerEditor validation and switching (#9199)", () => {
  it("blocks a blank server name client-side without calling onSave", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <ServerEditor siteId={42} server={null} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.click(screen.getByTestId("publish-server-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Missing required: serverName/,
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("switches File -> Database (MSSQL) -> MySQL -> File driver panels", () => {
    render(
      <ServerEditor server={null} siteId={42} onSave={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByTestId("driver-local")).toBeTruthy();

    select("publishType", "Database");
    expect((document.getElementById("driver") as HTMLSelectElement).value).toBe(
      "MSSQL",
    );
    expect(screen.getByTestId("driver-db-mssql")).toBeTruthy();
    expect(document.getElementById("db-owner")).not.toBeNull();

    select("driver", "MYSQL");
    expect(document.getElementById("db-owner")).toBeNull();
    expect(document.getElementById("db-database")).not.toBeNull();

    select("publishType", "File");
    expect((document.getElementById("driver") as HTMLSelectElement).value).toBe(
      "Local",
    );
    expect(screen.getByTestId("driver-local")).toBeTruthy();
    expect(screen.queryByTestId("driver-db-mysql")).toBeNull();
  });

  it("disables the default-server checkbox for a STAGING server type", () => {
    const { container } = render(
      <ServerEditor server={null} siteId={42} onSave={vi.fn()} onCancel={vi.fn()} />,
    );
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    const setDefault = checkboxes[0] as HTMLInputElement;
    expect(setDefault.disabled).toBe(false);
    select("serverType", "STAGING");
    expect(setDefault.disabled).toBe(true);
  });

  it("tracks dirty on edit and back to clean on revert, then calls onCancel", () => {
    const onDirtyChange = vi.fn();
    const onCancel = vi.fn();
    render(
      <ServerEditor
        server={EXISTING_FTP}
        siteId={42}
        onSave={vi.fn()}
        onCancel={onCancel}
        onDirtyChange={onDirtyChange}
      />,
    );
    const name = screen.getByLabelText(/Server Name/i) as HTMLInputElement;
    expect(name.value).toBe("Prod FTP");
    fireEvent.change(name, { target: { value: "Renamed FTP" } });
    expect(onDirtyChange).toHaveBeenCalledWith(true);
    fireEvent.change(name, { target: { value: "Prod FTP" } });
    expect(onDirtyChange).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByText(/Back/i));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("ServerEditor edit mode and delete (#9199)", () => {
  it("saves an existing server with isCreate=false and its serverId", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <ServerEditor
        server={EXISTING_FTP}
        siteId={42}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    // Stored FTP values surface under their canonical keys.
    expect(
      (document.getElementById("drv-serverip") as HTMLInputElement).value,
    ).toBe("ftp.example.com");
    fireEvent.change(screen.getByLabelText(/Server Name/i), {
      target: { value: "Prod FTP 2" },
    });
    fireEvent.click(screen.getByTestId("publish-server-save"));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const [body, isCreate] = onSave.mock.calls[0];
    expect(isCreate).toBe(false);
    expect(body.serverInfo.serverId).toBe("7");
    expect(body.serverInfo.serverName).toBe("Prod FTP 2");
  });

  it("hides delete for a new server even when onDelete is supplied", () => {
    render(
      <ServerEditor
        server={null}
        siteId={42}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("publish-delete-server")).toBeNull();
  });

  it("does not delete when the in-app confirm is cancelled", async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <ServerEditor
        server={EXISTING_FTP}
        siteId={42}
        onSave={vi.fn()}
        onDelete={onDelete}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("publish-delete-server"));
    fireEvent.click(await screen.findByTestId("publish-server-confirm-cancel"));
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("deletes only after the in-app confirm is accepted", async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const onDirtyChange = vi.fn();
    render(
      <ServerEditor
        server={EXISTING_FTP}
        siteId={42}
        onSave={vi.fn()}
        onDelete={onDelete}
        onCancel={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );
    fireEvent.click(screen.getByTestId("publish-delete-server"));
    fireEvent.click(await screen.findByTestId("publish-server-confirm-ok"));
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(false));
  });

  it("names a 403 delete failure on the editor and keeps the server", async () => {
    const onDelete = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(
      <ServerEditor
        server={EXISTING_FTP}
        siteId={42}
        onSave={vi.fn()}
        onDelete={onDelete}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId("publish-delete-server"));
    fireEvent.click(await screen.findByTestId("publish-server-confirm-ok"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/403|Forbidden/i);
    expect(screen.getByTestId("publish-delete-server")).toBeTruthy();
  });
});
