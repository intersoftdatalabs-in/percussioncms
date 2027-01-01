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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PSFolderProperties,
  PSFolderPermission,
} from "../../../main/ts/api/contentExplorer/types";
import { FolderSecurityPanel } from "../../../main/ts/contentExplorer/FolderSecurityPanel";
import { renderA11yGate } from "./a11y";

/**
 * Single wall-clock budget for every polling gate in this file (#7226).
 * Each round trip here is purely microtask-driven (mocked promises
 * resolve, then setState, then render) with no real timers involved,
 * so the gates are deterministic in outcome; the budget is strictly a
 * backstop for loaded-worker scheduling lag. Every {@code findBy} and
 * {@code waitFor} uses it explicitly: the 1s/5s testing-library
 * defaults are the most-tripped cliffs when hundreds of suite files
 * share the worker host (same rationale as {@code RETRY_ROUND_TRIP_TIMEOUT}
 * in #7122 and the #7147 bin-lifecycle slice).
 */
const FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const FOLDER_SECURITY_PANEL_TEST_TIMEOUT = 30_000;

function permission(
  admin: string[] = [],
  write: string[] = [],
  read: string[] = [],
  view: string[] = [],
  accessLevel: "ADMIN" | "WRITE" | "READ" | "VIEW" = "ADMIN",
): PSFolderPermission {
  return {
    accessLevel,
    adminPrincipals: admin.map((n) => ({ type: "USER", name: n })),
    writePrincipals: write.map((n) => ({ type: "USER", name: n })),
    readPrincipals: read.map((n) => ({ type: "USER", name: n })),
    viewPrincipals: view.map((n) => ({ type: "USER", name: n })),
  };
}

function makeProps(overrides: PSFolderProperties): PSFolderProperties {
  return { id: "f-1", name: "Sites", ...overrides };
}

let confirmSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  confirmSpy.mockRestore();
  vi.restoreAllMocks();
});

describe("FolderSecurityPanel", () => {
  it("renders the read-only state when accessLevel is READ", () => {
    const props = makeProps({ permission: permission([], [], [], [], "READ") });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    expect(screen.getByTestId("folder-security-readonly")).toBeTruthy();
    // Save button is present but disabled.
    const save = screen.getByTestId("folder-security-save");
    expect(save).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(true);
  });

  it("renders the access-denied state when accessLevel is VIEW", () => {
    const props = makeProps({ permission: permission([], [], [], [], "VIEW") });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    expect(screen.getByTestId("folder-security-no-access")).toBeTruthy();
  });

  it("admin sees an enabled save button (no changes = dirty=false = disabled)", () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    const save = screen.getByTestId("folder-security-save");
    expect(save).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(true);
  });

  it("remove + add cycles flip the dirty indicator", () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    const dirtyInitial = screen.getByTestId("folder-security-dirty");
    expect(dirtyInitial.textContent).toBe("○");
    // Remove Admin from adminPrincipals: flips dirty.
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    const dirtyAfter = screen.getByTestId("folder-security-dirty");
    expect(dirtyAfter.textContent).toBe("●");
    // The lockout warning is only shown when Save is clicked — see the
    // self-lockout tests below.
  });

  it("self-lockout warning renders the in-app dialog when the current user is removed from a level; cancel aborts the save (#8764)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={saveMock}
      />,
    );
    // Remove Admin from adminPrincipals.
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    // Save triggers the lockout check → in-app dialog, never native confirm.
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("folder-security-lockout-confirm"),
      ).toBeInTheDocument();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(confirmSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("folder-security-lockout-confirm-cancel"));
    // Cancel path: save not called.
    expect(saveMock).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.queryByTestId("folder-security-lockout-confirm"),
      ).not.toBeInTheDocument();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
  });

  it("self-lockout dialog: Escape cancels and confirm proceeds with the save (#8764)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={saveMock}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("folder-security-lockout-confirm"),
      ).toBeInTheDocument();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByTestId("folder-security-lockout-confirm"),
      ).not.toBeInTheDocument();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(saveMock).not.toHaveBeenCalled();
    // Save again and confirm this time.
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("folder-security-lockout-confirm"),
      ).toBeInTheDocument();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("folder-security-lockout-confirm-ok"));
    await waitFor(() => {
      expect(saveMock).toHaveBeenCalledTimes(1);
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("self-lockout warning fires WITHOUT initial props (load fetches its own snapshot) — bug fix for kilo-code-bot PR #1397 thread 3614415903", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const loadedProps = makeProps({ permission: permission(["Admin"], [], [], []) });
    const load = vi.fn().mockResolvedValue(loadedProps);
    const confirmLockout = vi.fn().mockResolvedValue(true);
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(
      <FolderSecurityPanel
        folderId={loadedProps.id}
        currentUserIdentities={["Admin"]}
        load={load}
        save={saveMock}
        confirmLockout={confirmLockout}
      />,
    );
    // Wait for the panel's own load to settle.
    await waitFor(() => {
      expect(screen.getByTestId("folder-security-save")).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    // Remove Admin from adminPrincipals and Save.
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(confirmLockout).toHaveBeenCalledTimes(1);
      expect(saveMock).toHaveBeenCalledTimes(1);
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    // The failed-save surface MUST NOT be rendered when the save
    // succeeds after confirm.
    expect(screen.queryByTestId("folder-security-error")).toBeNull();
    warnSpy.mockRestore();
  });

  it("self-lockout: a host confirmLockout that throws is treated as cancel (no save) — bug fix for PR #1397 thread 3614415910", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const confirmLockout = vi.fn().mockRejectedValue(new Error("host boom"));
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={saveMock}
        confirmLockout={confirmLockout}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(confirmLockout).toHaveBeenCalledTimes(1);
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    // Cancel-from-error path: save not called.
    expect(saveMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("save 403/404 surfaces error chrome, not success (#4672)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const save403 = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Not authorized to save folder ACL",
    });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={save403}
        confirmLockout={async () => true}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(screen.getByTestId("folder-security-error")).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("folder-security-error").textContent).toMatch(
      /Not authorized to save folder ACL|HTTP 403/,
    );
  });

  it("throwing onSaved is surfaced as a save error and the panel stays usable (#7706, Codex review)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const onSaved = vi.fn().mockImplementation(() => {
      throw new Error("host listener boom");
    });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={saveMock}
        onSaved={onSaved}
        confirmLockout={async () => true}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    );
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(saveMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("folder-security-error")).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    // The host callback threw AFTER a successful save, so the panel
    // surfaces the save-error chrome (never an unhandled rejection)...
    expect(screen.getByTestId("folder-security-error").textContent).toMatch(
      /host listener boom|Save failed|save/i,
    );
  });

  it("add-principal flow: typing + confirming appends to the list", () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    // Click the Add button on the admin list.
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-adminPrincipals-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Contributor" } });
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add-confirm"),
    );
    expect(
      screen.getByTestId(
        "folder-security-list-adminPrincipals-remove-Contributor",
      ),
    ).toBeTruthy();
  });

  it("add-principal flow: empty input does NOT append", () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add"),
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add-confirm"),
    );
    // No new row added.
    expect(
      screen.queryByTestId(
        "folder-security-list-adminPrincipals-remove-",
      ),
    ).toBeNull();
  });

  it("add-principal flow: duplicate name + type does NOT duplicate", () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-adminPrincipals-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Admin" } });
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add-confirm"),
    );
    // Only one Admin remove button still present.
    expect(
      screen.getAllByTestId("folder-security-list-adminPrincipals-remove-Admin")
        .length,
    ).toBe(1);
  });

  it("renders the loading state when no initial props are supplied and the load is in-flight", () => {
    const slowLoad = () => new Promise<PSFolderProperties>(() => {});
    render(
      <FolderSecurityPanel
        folderId="f-1"
        currentUserIdentities={["Admin"]}
        load={slowLoad}
      />,
    );
    expect(screen.getByTestId("folder-security-loading")).toBeTruthy();
  });

  it("renders the error state with retry button when load rejects", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const fail = vi.fn().mockRejectedValue(new Error("boom"));
    render(
      <FolderSecurityPanel
        folderId="f-1"
        currentUserIdentities={["Admin"]}
        load={fail}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("folder-security-error")).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("folder-security-retry")).toBeTruthy();
  });

  it("passes the zero serious/critical axe-core gate (loaded admin state)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const { container } = render(
      <FolderSecurityPanel
        folderId="f-1"
        currentUserIdentities={["Admin"]}
        load={async () =>
          makeProps({
            permission: permission(["Admin"], ["Editor1"], [], []),
          })
        }
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("folder-security-panel")).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("passes the zero serious/critical axe-core gate (read-only state)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const { container } = render(
      <FolderSecurityPanel
        folderId="f-1"
        currentUserIdentities={["Contributor"]}
        load={async () =>
          makeProps({
            permission: permission([], [], [], []),
          })
        }
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("folder-security-panel")).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("renders folder properties (community / locale / display format / workflow) (#2410)", () => {
    const props = makeProps({
      permission: permission(["Admin"], [], [], []),
      communityName: "Default",
      communityId: "10",
      locale: "en-us",
      displayFormatName: "FolderList",
      workflowId: "6",
    });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    expect(screen.getByTestId("folder-properties")).toBeTruthy();
    expect(
      (screen.getByTestId("folder-props-community-name") as HTMLInputElement)
        .value,
    ).toBe("Default");
    expect(
      (screen.getByTestId("folder-props-locale") as HTMLInputElement).value,
    ).toBe("en-us");
    expect(
      (screen.getByTestId("folder-props-display-format") as HTMLInputElement)
        .value,
    ).toBe("FolderList");
    expect(
      (screen.getByTestId("folder-props-workflow-id") as HTMLInputElement)
        .value,
    ).toBe("6");
  });

  it("editing folder properties flips dirty and is included in save payload (#2410)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({
      permission: permission(["Admin"], [], [], []),
      locale: "en-us",
      communityName: "Default",
    });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={saveMock}
      />,
    );
    const locale = screen.getByTestId(
      "folder-props-locale",
    ) as HTMLInputElement;
    fireEvent.change(locale, { target: { value: "fr-fr" } });
    expect(screen.getByTestId("folder-security-dirty").textContent).toBe("●");
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(saveMock).toHaveBeenCalledTimes(1);
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    const saved = saveMock.mock.calls[0]![0] as PSFolderProperties;
    expect(saved.locale).toBe("fr-fr");
    expect(saved.permission?.adminPrincipals?.[0]?.name).toBe("Admin");
  });

  it("renders ROLE identities so lockout can see Admin (#3206)", () => {
    const props = makeProps({
      permission: {
        accessLevel: "ADMIN",
        adminPrincipals: [{ type: "ROLE", name: "Admin" }],
      },
    });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
      />,
    );
    expect(
      screen.getByTestId("folder-security-list-adminPrincipals-remove-Admin"),
    ).toBeTruthy();
    expect(
      screen.queryByTestId("folder-security-list-adminPrincipals-empty"),
    ).toBeNull();
  });

  it("add-principal: ROLE type selector labels are visible and ROLE saves round-trip (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        save={saveMock}
        lookupPrincipals={async () => []}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-writePrincipals-add"),
    );
    // Visible accessible labels (regression: the name label was display:none).
    const typeSelect = screen.getByLabelText(/Principal type/) as HTMLSelectElement;
    const nameInput = screen.getByLabelText(/Principal name/) as HTMLInputElement;
    expect(typeSelect).toBeTruthy();
    expect(nameInput).toBeTruthy();
    expect(typeSelect.value).toBe("USER");
    fireEvent.change(typeSelect, { target: { value: "ROLE" } });
    fireEvent.change(nameInput, { target: { value: "Designer" } });
    fireEvent.click(
      screen.getByTestId("folder-security-list-writePrincipals-add-confirm"),
    );
    const row = screen.getByTestId(
      "folder-security-list-writePrincipals-remove-Designer",
    );
    expect(row).toBeTruthy();
    expect(row.closest("li")?.textContent).toContain("(ROLE)");
    fireEvent.click(screen.getByTestId("folder-security-save"));
    await waitFor(() => {
      expect(saveMock).toHaveBeenCalledTimes(1);
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    const saved = saveMock.mock.calls[0]![0] as PSFolderProperties;
    expect(saved.permission?.writePrincipals).toEqual([
      { type: "ROLE", name: "Designer" },
    ]);
  });

  it("add-principal: directory suggestion pick fills the exact name with the chosen type (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    const lookup = vi.fn().mockResolvedValue(["EditorRole", "Admin"]);
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={lookup}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-readPrincipals-add"),
    );
    fireEvent.change(
      screen.getByTestId("folder-security-list-readPrincipals-type"),
      { target: { value: "ROLE" } },
    );
    const input = screen.getByTestId(
      "folder-security-list-readPrincipals-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Ed" } });
    const suggestion = await screen.findByTestId(
      "folder-security-list-readPrincipals-suggestion-EditorRole",
      undefined,
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    expect(lookup).toHaveBeenCalledWith("ROLE", "Ed");
    fireEvent.click(suggestion);
    expect(input.value).toBe("EditorRole");
    fireEvent.click(
      screen.getByTestId("folder-security-list-readPrincipals-add-confirm"),
    );
    const row = screen.getByTestId(
      "folder-security-list-readPrincipals-remove-EditorRole",
    );
    expect(row.closest("li")?.textContent).toContain("(ROLE)");
  });

  it("add-principal: keyboard ArrowDown + Enter picks the active suggestion (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={async () => ["EditorRole", "Admin"]}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-readPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-readPrincipals-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Ed" } });
    await screen.findByTestId(
      "folder-security-list-readPrincipals-suggestion-EditorRole",
      undefined,
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toContain("option-0");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toContain("option-1");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.getAttribute("aria-activedescendant")).toContain("option-0");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("EditorRole");
  });

  it("add-principal: stale suggestions are not pickable while the next lookup is in flight (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    let call = 0;
    const lookup = vi.fn().mockImplementation(() => {
      call += 1;
      // First lookup resolves; the second never settles in-test.
      return call === 1
        ? Promise.resolve(["EditorRole"])
        : new Promise<string[]>(() => {});
    });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={lookup}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-readPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-readPrincipals-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Ed" } });
    await screen.findByTestId(
      "folder-security-list-readPrincipals-suggestion-EditorRole",
      undefined,
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.keyDown(input, { key: "ArrowDown" });
    // Edit the fragment: the in-flight lookup must clear the stale pick.
    fireEvent.change(input, { target: { value: "Edi" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("Edi");
    expect(
      screen.queryByTestId(
        "folder-security-list-readPrincipals-suggestion-EditorRole",
      ),
    ).toBeNull();
  });

  it("passes the zero serious/critical axe-core gate with the add-principal editor open (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({
      permission: permission(["Admin"], ["Editor1"], [], []),
    });
    const { container } = render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={async () => ["EditorRole"]}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-writePrincipals-add"),
    );
    await renderA11yGate(container);
  });

  it("axe gate: lookup loading/empty/error states keep combobox attrs valid (#9848 codex r3)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    let mode: "pending" | "empty" | "error" = "pending";
    const lookup = vi.fn().mockImplementation(() => {
      if (mode === "empty") return Promise.resolve([]);
      if (mode === "error") return Promise.reject(new Error("down"));
      return new Promise<string[]>(() => {});
    });
    const { container } = render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={lookup}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-adminPrincipals-input",
    ) as HTMLInputElement;
    const statusId = (kind: string) =>
      `folder-security-list-adminPrincipals-suggest-${kind}`;

    fireEvent.change(input, { target: { value: "Ad" } });
    await screen.findByTestId(statusId("loading"), undefined, {
      timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT,
    });
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.getAttribute("aria-controls")).toBeNull();
    await renderA11yGate(container);

    mode = "empty";
    fireEvent.change(input, { target: { value: "Adm" } });
    await screen.findByTestId(statusId("empty"), undefined, {
      timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT,
    });
    await renderA11yGate(container);

    mode = "error";
    fireEvent.change(input, { target: { value: "Admi" } });
    await screen.findByTestId(statusId("error"), undefined, {
      timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT,
    });
    await renderA11yGate(container);
  });

  it("add-principal: empty directory result shows the no-matches state (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={async () => []}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-viewPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-viewPrincipals-input",
    );
    fireEvent.change(input, { target: { value: "Zzznope" } });
    await waitFor(() => {
      expect(
        screen.getByTestId("folder-security-list-viewPrincipals-suggest-empty"),
      ).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
  });

  it("add-principal: lookup failure shows the error state but free-text add still works (#9848)", { timeout: FOLDER_SECURITY_PANEL_TEST_TIMEOUT }, async () => {
    const props = makeProps({ permission: permission(["Admin"], [], [], []) });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Admin"]}
        initial={props}
        lookupPrincipals={async () => {
          throw new Error("503 directory down");
        }}
      />,
    );
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add"),
    );
    const input = screen.getByTestId(
      "folder-security-list-adminPrincipals-input",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Contributor" } });
    await waitFor(() => {
      expect(
        screen.getByTestId("folder-security-list-adminPrincipals-suggest-error"),
      ).toBeTruthy();
    },
      { timeout: FOLDER_SECURITY_PANEL_ROUND_TRIP_TIMEOUT },
    );
    // Free-text fallback: the typed USER name can still be added.
    fireEvent.click(
      screen.getByTestId("folder-security-list-adminPrincipals-add-confirm"),
    );
    const row = screen.getByTestId(
      "folder-security-list-adminPrincipals-remove-Contributor",
    );
    expect(row.closest("li")?.textContent).toContain("(USER)");
  });

  it("folder property inputs are disabled in read-only mode (#2410)", () => {
    const props = makeProps({
      permission: permission([], [], [], [], "READ"),
      locale: "en-us",
    });
    render(
      <FolderSecurityPanel
        folderId={props.id}
        currentUserIdentities={["Editor"]}
        initial={props}
      />,
    );
    expect(
      (screen.getByTestId("folder-props-locale") as HTMLInputElement).disabled,
    ).toBe(true);
  });
});
