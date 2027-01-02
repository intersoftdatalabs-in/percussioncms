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
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationCatalogSection } from "../../../main/ts/admin/configuration/ConfigurationCatalogSection";
import {
  draftDiffersFromSaved,
  saveImpactFor,
} from "../../../main/ts/admin/configuration/configSaveImpact";
import * as configApi from "../../../main/ts/api/configcatalog";
import { ConfigurationCatalogConflictError } from "../../../main/ts/api/configcatalog";
import type {
  ConfigurationCatalogEntry,
  ConfigurationCatalogFacets,
} from "../../../main/ts/api/configcatalog";

vi.mock("../../../main/ts/api/configcatalog", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/configcatalog")
  >("../../../main/ts/api/configcatalog");
  return {
    ...actual,
    listConfigurationCatalog: vi.fn(),
    getConfigurationCatalogFacets: vi.fn(),
    getConfigurationCatalogEntry: vi.fn(),
    updateConfigurationCatalogEntry: vi.fn(),
    rollbackConfigurationCatalogEntry: vi.fn(),
    getConfigurationCatalogRollbackDiff: vi.fn(),
    resetConfigurationCatalogEntry: vi.fn(),
    clearConfigurationCatalogSecret: vi.fn(),
    bulkResetConfigurationCatalog: vi.fn(),
    listConfigurationCatalogHistory: vi.fn(),
    listConfigurationCatalogAudit: vi.fn(),
    getConfigurationCatalogAuditStats: vi.fn(),
    exportConfigurationCatalogAudit: vi.fn(),
    exportRedactedConfigurationCatalog: vi.fn(),
    importConfigurationCatalog: vi.fn(),
    importConfigurationCatalogProperties: vi.fn(),
    listConfigurationCatalogPendingRestarts: vi.fn(),
    clearConfigurationCatalogPendingRestarts: vi.fn(),
  };
});

const mockedList = vi.mocked(configApi.listConfigurationCatalog);
const mockedFacets = vi.mocked(configApi.getConfigurationCatalogFacets);
const mockedGet = vi.mocked(configApi.getConfigurationCatalogEntry);
const mockedUpdate = vi.mocked(configApi.updateConfigurationCatalogEntry);
const mockedPendingRestarts = vi.mocked(configApi.listConfigurationCatalogPendingRestarts);

const FACETS: ConfigurationCatalogFacets = {
  categories: ["Security", "Server"],
  sourceFiles: ["server.properties", "config.xml"],
  total: 6,
  modifiedCount: 0,
  pendingRestartCount: 0,
  readOnlyCount: 0,
  writableCount: 6,
  canEdit: true,
};

const LIVE_ENTRY: ConfigurationCatalogEntry = {
  key: "consoleColumns",
  displayName: "Console columns",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "110",
  currentValue: "110",
  secret: false,
  restartRequired: false,
  visibility: "DEVELOPER",
  modifiedFromDefault: false,
};

const PORT_ENTRY: ConfigurationCatalogEntry = {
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

const SECRET_ENTRY: ConfigurationCatalogEntry = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  allowEmpty: true,
  restartRequired: false,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

const ORIGINS_ENTRY: ConfigurationCatalogEntry = {
  key: "allowedOrigins",
  displayName: "Allowed CORS origins",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "list",
  defaultValue: "*",
  currentValue: "https://ok.example",
  secret: false,
  restartRequired: false,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

const CREDENTIALS_ENTRY: ConfigurationCatalogEntry = {
  key: "allowCredentials",
  displayName: "Allow CORS credentials",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "boolean",
  defaultValue: "false",
  currentValue: "false",
  secret: false,
  restartRequired: false,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

const CACHE_MEMORY_ENTRY: ConfigurationCatalogEntry = {
  key: "psxServerCacheSettings.maxMemory",
  displayName: "Cache max memory",
  category: "Cache",
  sourceFile: "config.xml",
  dataType: "integer",
  defaultValue: "1024",
  currentValue: "1024",
  secret: false,
  restartRequired: false,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

const CACHE_DISK_ENTRY: ConfigurationCatalogEntry = {
  ...CACHE_MEMORY_ENTRY,
  key: "psxServerCacheSettings.maxDiskSpace",
  displayName: "Cache max disk space",
};

async function openDetail(
  entry: ConfigurationCatalogEntry,
  entries: ConfigurationCatalogEntry[] = [entry],
): Promise<void> {
  mockedList.mockResolvedValue(entries);
  mockedGet.mockResolvedValue(entry);
  render(<ConfigurationCatalogSection />);
  fireEvent.click(await screen.findByTestId(`config-inspect-${entry.key}`));
  await screen.findByTestId("config-detail");
}

describe("Configuration catalog pre-save impact classification (#9821)", () => {
  it("treats a changed live-reload non-secret value as low impact", () => {
    const impact = saveImpactFor(LIVE_ENTRY, "120", [LIVE_ENTRY]);
    expect(impact.highImpact).toBe(false);
    expect(impact.classes).toEqual([]);
    expect(impact.before).toBe("110");
    expect(impact.after).toBe("120");
  });

  it("treats an unchanged draft as not high impact even for restart-required keys", () => {
    const impact = saveImpactFor(PORT_ENTRY, "8080", [PORT_ENTRY]);
    expect(impact.highImpact).toBe(false);
    expect(impact.classes).toEqual([]);
    expect(draftDiffersFromSaved(PORT_ENTRY, "8080")).toBe(false);
  });

  it("classifies a restart-required edit as high impact with a masked-readable diff", () => {
    const impact = saveImpactFor(PORT_ENTRY, "9090", [PORT_ENTRY]);
    expect(impact.highImpact).toBe(true);
    expect(impact.classes).toEqual(["restart"]);
    expect(impact.before).toBe("8080");
    expect(impact.after).toBe("9090");
  });

  it("classifies a typed secret draft as rotation and never carries the raw secret", () => {
    const rawSecret = "probe-Secret-9821";
    const impact = saveImpactFor(SECRET_ENTRY, rawSecret, [SECRET_ENTRY]);
    expect(impact.highImpact).toBe(true);
    expect(impact.classes).toEqual(["secret"]);
    expect(impact.before).toBe("********");
    expect(impact.after).toBe("******** (rotated)");
    expect(JSON.stringify(impact)).not.toContain(rawSecret);
  });

  it("does not treat a blank or mask-valued secret draft as a rotation", () => {
    expect(draftDiffersFromSaved(SECRET_ENTRY, "")).toBe(false);
    expect(draftDiffersFromSaved(SECRET_ENTRY, "********")).toBe(false);
    expect(saveImpactFor(SECRET_ENTRY, "", [SECRET_ENTRY]).highImpact).toBe(false);
    expect(saveImpactFor(SECRET_ENTRY, "********", [SECRET_ENTRY]).highImpact).toBe(false);
  });

  it("flags the CORS allowCredentials=true + wildcard origins pair in both directions", () => {
    const originsToWildcard = saveImpactFor(ORIGINS_ENTRY, "*", [
      { ...ORIGINS_ENTRY },
      { ...CREDENTIALS_ENTRY, currentValue: "true" },
    ]);
    expect(originsToWildcard.classes).toEqual(["paired-constraint"]);
    expect(originsToWildcard.pairedConstraintMessage).toContain("cannot be paired");

    // Both keys absent a sibling current value: the server falls back to allowedOrigins=*.
    const credsToTrue = saveImpactFor(CREDENTIALS_ENTRY, "true", [CREDENTIALS_ENTRY]);
    expect(credsToTrue.classes).toEqual(["paired-constraint"]);

    // Explicit non-wildcard origins are a valid pair: no paired-constraint class.
    const validPair = saveImpactFor(CREDENTIALS_ENTRY, "true", [
      { ...ORIGINS_ENTRY, currentValue: "https://ok.example" },
      CREDENTIALS_ENTRY,
    ]);
    expect(validPair.classes).not.toContain("paired-constraint");
  });

  it("flags the cache maxMemory/maxDiskSpace both-zero pair", () => {
    const paired = saveImpactFor(CACHE_MEMORY_ENTRY, "0", [
      CACHE_MEMORY_ENTRY,
      { ...CACHE_DISK_ENTRY, currentValue: "0" },
    ]);
    expect(paired.classes).toEqual(["paired-constraint"]);
    expect(paired.pairedConstraintMessage).toContain("cannot both be 0");

    const notPaired = saveImpactFor(CACHE_MEMORY_ENTRY, "0", [
      CACHE_MEMORY_ENTRY,
      { ...CACHE_DISK_ENTRY, currentValue: "2048" },
    ]);
    expect(notPaired.classes).not.toContain("paired-constraint");
  });
});

describe("Configuration catalog pre-save confirmation dialog + Revert draft (#9821)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(FACETS);
    mockedPendingRestarts.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires confirmation for a restart-required edit, cancels cleanly preserving the draft, and saves on confirm", async () => {
    await openDetail(PORT_ENTRY);
    mockedUpdate.mockResolvedValue({ ...PORT_ENTRY, currentValue: "9090" });

    const input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "9090" } });
    fireEvent.click(screen.getByTestId("config-save-button"));

    const dialog = await screen.findByTestId("config-save-confirm");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(screen.getByTestId("config-save-confirm-impact-restart")).toBeTruthy();
    expect(screen.getByTestId("config-save-confirm-diff-before").textContent).toBe("8080");
    expect(screen.getByTestId("config-save-confirm-diff-after").textContent).toBe("9090");
    expect(screen.getByTestId("config-save-confirm-body").textContent).toContain("bindPort");
    expect(mockedUpdate).not.toHaveBeenCalled();

    // Cancel leaves the draft untouched and sends no request.
    fireEvent.click(screen.getByTestId("config-save-confirm-cancel"));
    await waitFor(() => expect(screen.queryByTestId("config-save-confirm")).toBeNull());
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9090");

    // Confirm writes the pending value.
    fireEvent.click(screen.getByTestId("config-save-button"));
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("bindPort", "9090", undefined),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-edit-success").textContent).toContain("saved"),
    );
  });

  it("keeps a low-impact live-reload edit single-click (no confirmation fatigue)", async () => {
    await openDetail(LIVE_ENTRY);
    mockedUpdate.mockResolvedValue({ ...LIVE_ENTRY, currentValue: "120" });

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "120" } });
    fireEvent.click(screen.getByTestId("config-save-button"));

    expect(screen.queryByTestId("config-save-confirm")).toBeNull();
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("consoleColumns", "120", undefined),
    );
  });

  it("masks a secret rotation in the dialog and never renders the raw secret", async () => {
    const rawSecret = "TopS3cret-9821-probe";
    await openDetail(SECRET_ENTRY);
    mockedUpdate.mockResolvedValue({ ...SECRET_ENTRY, secretConfigured: true });

    fireEvent.change(screen.getByTestId("config-edit-input"), {
      target: { value: rawSecret },
    });
    fireEvent.click(screen.getByTestId("config-save-button"));

    const dialog = await screen.findByTestId("config-save-confirm");
    expect(screen.getByTestId("config-save-confirm-impact-secret")).toBeTruthy();
    expect(screen.getByTestId("config-save-confirm-diff-before").textContent).toBe("********");
    expect(screen.getByTestId("config-save-confirm-diff-after").textContent).toBe(
      "******** (rotated)",
    );
    // Raw secret must never appear in the confirmation dialog DOM.
    expect(dialog.textContent).not.toContain(rawSecret);
    expect(dialog.innerHTML).not.toContain(rawSecret);
    expect(mockedUpdate).not.toHaveBeenCalled();

    // Cancel preserves the typed draft (the password input still holds it) with zero writes.
    fireEvent.click(screen.getByTestId("config-save-confirm-cancel"));
    await waitFor(() => expect(screen.queryByTestId("config-save-confirm")).toBeNull());
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe(rawSecret);

    // Confirm rotates through the API with the typed draft.
    fireEvent.click(screen.getByTestId("config-save-button"));
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("auth.mail.password", rawSecret, undefined),
    );
  });

  it("confirms a draft that completes the CORS paired constraint and explains why", async () => {
    // Wildcard allowedOrigins (the shipped default) + allowCredentials=true is the rejected pair.
    await openDetail(CREDENTIALS_ENTRY, [
      { ...ORIGINS_ENTRY, currentValue: "*" },
      CREDENTIALS_ENTRY,
    ]);
    mockedUpdate.mockResolvedValue({ ...CREDENTIALS_ENTRY, currentValue: "true" });

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "true" } });
    fireEvent.click(screen.getByTestId("config-save-button"));

    await screen.findByTestId("config-save-confirm");
    expect(screen.getByTestId("config-save-confirm-impact-paired").textContent).toContain(
      "allowCredentials",
    );
    expect(mockedUpdate).not.toHaveBeenCalled();

    // Escape cancels the dialog only (the detail panel and draft stay put).
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-save-confirm")).toBeNull());
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(screen.getByTestId("config-detail")).toBeTruthy();
    expect((screen.getByTestId("config-edit-input") as HTMLSelectElement).value).toBe("true");
  });

  it("blank secret save keeps the stored secret without a confirmation dialog", async () => {
    await openDetail(SECRET_ENTRY);
    mockedUpdate.mockResolvedValue({ ...SECRET_ENTRY });

    fireEvent.click(screen.getByTestId("config-save-button"));
    expect(screen.queryByTestId("config-save-confirm")).toBeNull();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith("auth.mail.password", "", undefined));
  });

  it("Revert draft restores the saved value and clears dirty state with no server round-trip", async () => {
    await openDetail(PORT_ENTRY);
    expect(screen.queryByTestId("config-revert-draft-button")).toBeNull();

    const input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "9090" } });
    const revert = await screen.findByTestId("config-revert-draft-button");
    expect(revert.textContent).toContain("Revert draft");

    fireEvent.click(revert);
    expect(input.value).toBe("8080");
    await waitFor(() =>
      expect(screen.queryByTestId("config-revert-draft-button")).toBeNull(),
    );
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("Revert draft blanks a secret draft back to the saved (keep-stored) state", async () => {
    await openDetail(SECRET_ENTRY);
    expect(screen.queryByTestId("config-revert-draft-button")).toBeNull();

    const input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "typed-secret" } });
    fireEvent.click(await screen.findByTestId("config-revert-draft-button"));

    expect(input.value).toBe("");
    await waitFor(() =>
      expect(screen.queryByTestId("config-revert-draft-button")).toBeNull(),
    );
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("fetches a filter-excluded paired sibling and does not warn on a valid CORS pair", async () => {
    // Active browse filter returned only allowCredentials: the wildcard-origins default must
    // NOT be assumed — the sibling is fetched individually and its explicit list is valid.
    await openDetail(CREDENTIALS_ENTRY, [CREDENTIALS_ENTRY]);
    mockedGet.mockImplementation(async (key: string) =>
      key === "allowedOrigins"
        ? { ...ORIGINS_ENTRY, currentValue: "https://ok.example" }
        : CREDENTIALS_ENTRY,
    );
    mockedUpdate.mockResolvedValue({ ...CREDENTIALS_ENTRY, currentValue: "true" });

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "true" } });
    fireEvent.click(screen.getByTestId("config-save-button"));

    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("allowCredentials", "true", undefined),
    );
    expect(screen.queryByTestId("config-save-confirm")).toBeNull();
    expect(mockedGet).toHaveBeenCalledWith("allowedOrigins");
  });

  it("fetches a filter-excluded paired sibling and warns on the rejected CORS pair", async () => {
    const filteredOrigins = { ...ORIGINS_ENTRY, currentValue: "https://ok.example" };
    await openDetail(filteredOrigins, [filteredOrigins]);
    mockedGet.mockImplementation(async (key: string) =>
      key === "allowCredentials"
        ? { ...CREDENTIALS_ENTRY, currentValue: "true" }
        : filteredOrigins,
    );

    fireEvent.change(screen.getByTestId("config-list-input"), { target: { value: "*" } });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    fireEvent.click(screen.getByTestId("config-save-button"));

    await screen.findByTestId("config-save-confirm");
    expect(screen.getByTestId("config-save-confirm-impact-paired")).toBeTruthy();
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedGet).toHaveBeenCalledWith("allowCredentials");
  });

  it("locks the editor while the filter-excluded paired-sibling preflight is pending", async () => {
    await openDetail(CREDENTIALS_ENTRY, [CREDENTIALS_ENTRY]);
    let resolveOrigins: (entry: ConfigurationCatalogEntry) => void = () => undefined;
    mockedGet.mockImplementation((key: string) => {
      if (key === "allowedOrigins") {
        return new Promise<ConfigurationCatalogEntry>((resolve) => {
          resolveOrigins = resolve;
        });
      }
      return Promise.resolve(CREDENTIALS_ENTRY);
    });
    mockedUpdate.mockResolvedValue({ ...CREDENTIALS_ENTRY, currentValue: "true" });

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "true" } });
    fireEvent.click(screen.getByTestId("config-save-button"));

    // Preflight in flight: Save and Revert draft are disabled so a racing Revert or second
    // Save cannot change/launch the captured draft before classification completes.
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-revert-draft-button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(mockedUpdate).not.toHaveBeenCalled();

    await act(async () => {
      resolveOrigins({ ...ORIGINS_ENTRY, currentValue: "https://ok.example" });
    });
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("allowCredentials", "true", undefined),
    );
    expect(screen.queryByTestId("config-save-confirm")).toBeNull();
  });

  it("classifies a conflict Overwrite against the fresh server value, not the stale row", async () => {
    const stalePort = { ...PORT_ENTRY, currentValue: "8080", concurrencyToken: "v1.read-token" };
    const freshPort = { ...PORT_ENTRY, currentValue: "8081", concurrencyToken: "v1.fresh-token" };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet.mockResolvedValueOnce(stalePort).mockResolvedValue(freshPort);
    mockedUpdate
      .mockRejectedValueOnce(
        new ConfigurationCatalogConflictError(
          "Configuration value for 'bindPort' changed since it was read (current: 8081).",
        ),
      )
      .mockResolvedValue({ ...freshPort, currentValue: "8080", concurrencyToken: "v1.next" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    fireEvent.click(screen.getByTestId("config-save-button"));
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await screen.findByTestId("config-edit-conflict");

    // Revert the draft back to the originally loaded value (8080): it still differs from the
    // server's fresh 8081, so Overwrite must confirm and show 8081 -> 8080.
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "8080" } });
    fireEvent.click(screen.getByTestId("config-conflict-overwrite"));
    await screen.findByTestId("config-save-confirm");
    expect(screen.getByTestId("config-save-confirm-impact-restart")).toBeTruthy();
    expect(screen.getByTestId("config-save-confirm-diff-before").textContent).toBe("8081");
    expect(screen.getByTestId("config-save-confirm-diff-after").textContent).toBe("8080");
    expect(mockedUpdate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenLastCalledWith("bindPort", "8080", "v1.fresh-token"),
    );
    expect(mockedUpdate).toHaveBeenCalledTimes(2);
  });

  it("gates a high-impact conflict Overwrite retry behind the same masked-diff dialog", async () => {
    const stalePort = { ...PORT_ENTRY, concurrencyToken: "v1.read-token" };
    const latestPort = { ...PORT_ENTRY, currentValue: "8081", concurrencyToken: "v1.fresh-token" };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet.mockResolvedValueOnce(stalePort).mockResolvedValue(latestPort);
    mockedUpdate
      .mockRejectedValueOnce(
        new ConfigurationCatalogConflictError(
          "Configuration value for 'bindPort' changed since it was read (current: 8081).",
        ),
      )
      .mockResolvedValue({ ...latestPort, currentValue: "9090", concurrencyToken: "v1.next" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    fireEvent.click(screen.getByTestId("config-save-button"));
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await screen.findByTestId("config-edit-conflict");
    expect(mockedUpdate).toHaveBeenCalledTimes(1);

    // Overwrite is still a save: the restart-required draft must be confirmed again, and no
    // fresh-token PUT runs until the operator confirms.
    fireEvent.click(screen.getByTestId("config-conflict-overwrite"));
    await screen.findByTestId("config-save-confirm");
    expect(screen.getByTestId("config-save-confirm-impact-restart")).toBeTruthy();
    expect(screen.getByTestId("config-save-confirm-diff-after").textContent).toBe("9090");
    expect(mockedUpdate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("config-save-confirm-cancel"));
    await waitFor(() => expect(screen.queryByTestId("config-save-confirm")).toBeNull());
    expect(mockedUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("config-edit-conflict")).toBeTruthy();

    fireEvent.click(screen.getByTestId("config-conflict-overwrite"));
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenLastCalledWith("bindPort", "9090", "v1.fresh-token"),
    );
    expect(mockedUpdate).toHaveBeenCalledTimes(2);
  });
});
