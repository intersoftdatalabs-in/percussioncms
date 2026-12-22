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

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LdapImportDialog } from "../../../main/ts/workflowAdmin/user/LdapImportDialog";
import { PATHS } from "../../../main/ts/api/paths";
import * as client from "../../../main/ts/api/client";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

function mockStatus(status: string) {
  vi.mocked(client.get).mockImplementation(async (url: string) => {
    if (url === PATHS.USER_LDAP_STATUS) {
      return { DirectoryServiceStatus: { status } };
    }
    return {};
  });
}

async function renderEnabled() {
  mockStatus("ENABLED");
  const onClose = vi.fn();
  render(<LdapImportDialog onClose={onClose} />);
  await waitFor(() => expect(screen.getByTestId("ldap-search-input")).toBeInTheDocument());
  return onClose;
}

async function searchFor(query: string, results: { name: string }[]) {
  vi.mocked(client.get).mockImplementation(async (url: string) => {
    if (url === PATHS.USER_LDAP_STATUS) {
      return { DirectoryServiceStatus: { status: "ENABLED" } };
    }
    if (url.startsWith(PATHS.USER_LDAP_FIND)) {
      return results;
    }
    return {};
  });
  fireEvent.change(screen.getByTestId("ldap-search-input"), { target: { value: query } });
  fireEvent.click(screen.getByTestId("ldap-search-submit"));
}

describe("LdapImportDialog (#8828, parent #4530)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("shows Loading while the directory status check is pending", () => {
    vi.mocked(client.get).mockImplementation(() => new Promise(() => {}));
    render(<LdapImportDialog onClose={vi.fn()} />);
    expect(screen.getByTestId("perc-ldap-dialog-overlay")).toBeInTheDocument();
    expect(screen.queryByTestId("ldap-search-input")).not.toBeInTheDocument();
    expect(screen.getByText(/Loading\.\.\./)).toBeInTheDocument();
  });

  it("shows the disabled notice and no search form when directory service is DISABLED", async () => {
    mockStatus("DISABLED");
    render(<LdapImportDialog onClose={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByText(/Directory Service is not configured or disabled/)).toBeInTheDocument(),
    );
    expect(screen.queryByTestId("ldap-search-input")).not.toBeInTheDocument();
  });

  it("treats a status-check failure as disabled instead of a stuck loader", async () => {
    vi.mocked(client.get).mockRejectedValue(new Error("boom"));
    render(<LdapImportDialog onClose={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByText(/Directory Service is not configured or disabled/)).toBeInTheDocument(),
    );
    expect(screen.queryByTestId("ldap-search-input")).not.toBeInTheDocument();
  });

  it("enabled: empty results state with import disabled at zero selection", async () => {
    await renderEnabled();
    expect(screen.getByText(/No users found/)).toBeInTheDocument();
    expect(screen.getByTestId("ldap-import-submit")).toBeDisabled();
    expect(screen.getByTestId("ldap-import-submit")).toHaveTextContent(/Import \(0\)/);
  });

  it("blank search does not call the find endpoint", async () => {
    await renderEnabled();
    fireEvent.change(screen.getByTestId("ldap-search-input"), { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("ldap-search-submit"));
    const findCalls = vi
      .mocked(client.get)
      .mock.calls.filter(([url]) => String(url).startsWith(PATHS.USER_LDAP_FIND));
    expect(findCalls).toHaveLength(0);
  });

  it("search encodes the trimmed query and lists selectable users", async () => {
    await renderEnabled();
    await searchFor("  john doe  ", [{ name: "john.doe" }, { name: "jane.doe" }]);
    await waitFor(() =>
      expect(screen.getByTestId("ldap-select-john.doe")).toBeInTheDocument(),
    );
    expect(vi.mocked(client.get)).toHaveBeenCalledWith(
      `${PATHS.USER_LDAP_FIND}/${encodeURIComponent("john doe")}`,
    );
    expect(screen.getByTestId("ldap-select-jane.doe")).toBeInTheDocument();
    expect(screen.queryByText(/No users found/)).not.toBeInTheDocument();
  });

  it("selecting users enables import with a live count; deselecting disables it again", async () => {
    await renderEnabled();
    await searchFor("doe", [{ name: "john.doe" }, { name: "jane.doe" }]);
    await waitFor(() => expect(screen.getByTestId("ldap-select-john.doe")).toBeInTheDocument());

    fireEvent.click(screen.getByTestId("ldap-select-john.doe"));
    expect(screen.getByTestId("ldap-import-submit")).not.toBeDisabled();
    expect(screen.getByTestId("ldap-import-submit")).toHaveTextContent(/Import \(1\)/);

    fireEvent.click(screen.getByTestId("ldap-select-jane.doe"));
    expect(screen.getByTestId("ldap-import-submit")).toHaveTextContent(/Import \(2\)/);

    fireEvent.click(screen.getByTestId("ldap-select-john.doe"));
    expect(screen.getByTestId("ldap-import-submit")).toHaveTextContent(/Import \(1\)/);
    fireEvent.click(screen.getByTestId("ldap-select-jane.doe"));
    expect(screen.getByTestId("ldap-import-submit")).toBeDisabled();
    expect(screen.getByTestId("ldap-import-submit")).toHaveTextContent(/Import \(0\)/);
  });

  it("search failure surfaces the API error and re-enables the form", async () => {
    mockStatus("ENABLED");
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url === PATHS.USER_LDAP_STATUS) {
        return { DirectoryServiceStatus: { status: "ENABLED" } };
      }
      throw new Error("LDAP down");
    });
    render(<LdapImportDialog onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId("ldap-search-input")).toBeInTheDocument());
    fireEvent.change(screen.getByTestId("ldap-search-input"), { target: { value: "john" } });
    fireEvent.click(screen.getByTestId("ldap-search-submit"));
    await waitFor(() => expect(screen.getByText(/LDAP down/)).toBeInTheDocument());
    expect(screen.getByTestId("ldap-search-submit")).not.toBeDisabled();
  });

  it("import posts the selected external users, then clears selection, results and query", async () => {
    await renderEnabled();
    await searchFor("doe", [{ name: "john.doe" }]);
    await waitFor(() => expect(screen.getByTestId("ldap-select-john.doe")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("ldap-select-john.doe"));
    vi.mocked(client.post).mockResolvedValue({});
    fireEvent.click(screen.getByTestId("ldap-import-submit"));

    await waitFor(() =>
      expect(screen.getByText(/Imported successfully/)).toBeInTheDocument(),
    );
    expect(client.post).toHaveBeenCalledWith(PATHS.USER_LDAP_IMPORT, {
      ImportUsers: { externalUsers: [{ name: "john.doe" }] },
    });
    expect(screen.getByTestId("ldap-import-submit")).toBeDisabled();
    expect(screen.getByTestId("ldap-import-submit")).toHaveTextContent(/Import \(0\)/);
    expect(screen.getByTestId("ldap-search-input")).toHaveValue("");
    expect(screen.getByText(/No users found/)).toBeInTheDocument();
  });

  it("import failure shows the error and keeps the selection for retry", async () => {
    await renderEnabled();
    await searchFor("doe", [{ name: "john.doe" }]);
    await waitFor(() => expect(screen.getByTestId("ldap-select-john.doe")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("ldap-select-john.doe"));
    vi.mocked(client.post).mockRejectedValue(new Error("Import rejected"));
    fireEvent.click(screen.getByTestId("ldap-import-submit"));

    await waitFor(() => expect(screen.getByText(/Import rejected/)).toBeInTheDocument());
    expect(screen.getByTestId("ldap-select-john.doe")).toBeChecked();
    expect(screen.getByTestId("ldap-import-submit")).not.toBeDisabled();
  });

  it("Cancel and the close (x) button call onClose without importing", async () => {
    const onClose = await renderEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Cancel/ }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(client.post).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("×"));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(client.post).not.toHaveBeenCalled();
  });
});
