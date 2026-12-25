/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiError } from "../../../main/ts/api/client";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  fillLockTemplate,
  formatLockDateTime,
} from "../../../main/ts/developer/DeveloperLockToolbar";
import { DEV_MSG } from "../../../main/ts/developer/messages";

function renderToolbar(overrides = {}) {
  const props = {
    prefix: "developer-ct",
    toolbarLabel: "Content type design session",
    locked: false,
    busy: false,
    dirty: false,
    canEdit: true,
    onEdit: vi.fn(),
    onSave: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  render(<DeveloperLockToolbar {...props} />);
  return props;
}

describe("DeveloperLockToolbar", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders Edit / Save / Cancel with stable test ids and aria labels", () => {
    renderToolbar();
    expect(screen.getByTestId("developer-ct-lock-toolbar")).toBeTruthy();
    expect(screen.getByTestId("developer-ct-lock-edit").getAttribute("aria-label")).toBe("Edit");
    expect(screen.getByTestId("developer-ct-lock-save").getAttribute("aria-label")).toBe("Save");
    expect(screen.getByTestId("developer-ct-lock-cancel").getAttribute("aria-label")).toBe(
      "Cancel",
    );
  });

  it("disables Edit while loading and enables it when the detail can edit", () => {
    const { rerender } = render(
      <DeveloperLockToolbar
        prefix="developer-ct"
        toolbarLabel="session"
        locked={false}
        busy={false}
        dirty={false}
        canEdit={false}
        onEdit={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(
      (screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
    rerender(
      <DeveloperLockToolbar
        prefix="developer-ct"
        toolbarLabel="session"
        locked={false}
        busy={false}
        dirty={false}
        canEdit={true}
        onEdit={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(
      (screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("enables Save only while locked with dirty edits; Cancel only while locked", () => {
    renderToolbar({ locked: true, dirty: true });
    expect((screen.getByTestId("developer-ct-lock-save") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("developer-ct-lock-cancel") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("shows an unlocked icon tooltip when not locked and opens no toast", () => {
    renderToolbar({ locked: false });
    const icon = screen.getByTestId("developer-ct-lock-icon");
    expect(icon.getAttribute("aria-label")).toBe(DEV_MSG.LOCK_ICON_UNLOCKED_LABEL);
    expect(icon.getAttribute("title")).toBe("Not locked");
    fireEvent.click(icon);
    expect(screen.queryByTestId("developer-ct-lock-toast")).toBeNull();
  });

  it("shows a locked tooltip with user and time, and toggles a details toast on click", () => {
    renderToolbar({
      locked: true,
      lockInfo: {
        locker: "Admin",
        lockAcquiredTime: "2026-12-10T04:00:00Z",
        lastSaveTime: null,
      },
      formatDateTime: (iso: string) => iso,
    });
    const icon = screen.getByTestId("developer-ct-lock-icon");
    expect(icon.getAttribute("title")).toBe("Locked by Admin at 2026-12-10T04:00:00Z");
    expect(screen.queryByTestId("developer-ct-lock-toast")).toBeNull();
    fireEvent.click(icon);
    expect(screen.getByTestId("developer-ct-lock-toast-user").textContent).toContain("Admin");
    expect(screen.getByTestId("developer-ct-lock-toast-at").textContent).toContain(
      "2026-12-10T04:00:00Z",
    );
    expect(screen.getByTestId("developer-ct-lock-toast-saved").textContent).toContain(
      "Not saved yet",
    );
    fireEvent.click(screen.getByTestId("developer-ct-lock-toast-close"));
    expect(screen.queryByTestId("developer-ct-lock-toast")).toBeNull();
  });

  it("renders local-edit-mode labels and toast when localEditMode is true", () => {
    renderToolbar({
      locked: true,
      localEditMode: true,
      lockInfo: {
        locker: "Admin",
        lockAcquiredTime: "2026-12-10T04:00:00Z",
        lastSaveTime: null,
      },
      formatDateTime: (iso: string) => iso,
    });
    const icon = screen.getByTestId("developer-ct-lock-icon");
    expect(icon.getAttribute("aria-label")).toBe(DEV_MSG.LOCK_ICON_LOCAL_LABEL);
    expect(icon.getAttribute("title")).toBe(
      "Local edit mode by Admin at 2026-12-10T04:00:00Z (lock checked on save)",
    );
    fireEvent.click(icon);
    expect(screen.getByTestId("developer-ct-lock-toast").textContent).toContain(
      "Local edit session",
    );
    expect(screen.getByTestId("developer-ct-lock-toast-user").textContent).toContain(
      "Editing locally as Admin (no exclusive server lock)",
    );
    expect(screen.getByTestId("developer-ct-lock-toast-at").textContent).toContain(
      "Edit started 2026-12-10T04:00:00Z",
    );
  });

  it("shows the last-save instant in the toast once a save is recorded", () => {
    renderToolbar({
      locked: true,
      lockInfo: {
        locker: "Admin",
        lockAcquiredTime: "2026-12-10T04:00:00Z",
        lastSaveTime: "2026-12-10T05:00:00Z",
      },
      formatDateTime: (iso: string) => iso,
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-icon"));
    expect(screen.getByTestId("developer-ct-lock-toast-saved").textContent).toContain(
      "2026-12-10T05:00:00Z",
    );
  });

  it("closes the toast on Escape", () => {
    renderToolbar({
      locked: true,
      lockInfo: { locker: "Admin" },
      formatDateTime: (iso: string) => iso,
    });
    fireEvent.click(screen.getByTestId("developer-ct-lock-icon"));
    expect(screen.getByTestId("developer-ct-lock-toast")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("developer-ct-lock-icon"), { key: "Escape" });
    expect(screen.queryByTestId("developer-ct-lock-toast")).toBeNull();
  });

  it("disables Edit and offers Retry on lock conflict", () => {
    const onRetry = vi.fn();
    renderToolbar({ locked: false, conflict: { locker: "editor2" }, onRetry });
    expect((screen.getByTestId("developer-ct-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ct-lock-retry"));
    expect(onRetry).toHaveBeenCalled();
  });

  it("fillLockTemplate substitutes positional args and keeps unknown tokens", () => {
    expect(fillLockTemplate("Locked by {0} at {1}", ["Admin", "noon"])).toBe(
      "Locked by Admin at noon",
    );
    expect(fillLockTemplate("Locked by {0} at {1}", ["Admin"])).toBe("Locked by Admin at {1}");
  });

  it("formatLockDateTime never throws and passes through unparseable input", () => {
    expect(formatLockDateTime("")).toBe("");
    expect(formatLockDateTime("not-a-date")).toBe("not-a-date");
    expect(formatLockDateTime("2026-12-10T04:00:00Z")).toContain("2026");
  });

  it("extractLockLocker parses locker from ApiError records, nested text, and plain Errors", () => {
    const apiErr = (body: unknown): ApiError => ({
      status: 409,
      statusText: "Conflict",
      body,
    });
    expect(extractLockLocker(apiErr({ locker: "  alice  " }))).toBe("alice");
    expect(extractLockLocker(apiErr({ lockedBy: "bob" }))).toBe("bob");
    expect(extractLockLocker(apiErr({ user: "carol" }))).toBe("carol");
    expect(extractLockLocker(apiErr({ owner: "dave" }))).toBe("dave");
    expect(
      extractLockLocker(
        apiErr({
          detail: { message: "Resource is locked by editor_1@intsof.com" },
        }),
      ),
    ).toBe("editor_1@intsof.com");
    expect(extractLockLocker(apiErr("Object is locked by admin-2."))).toBe("admin-2.");
    expect(extractLockLocker(apiErr("Conflict without owner"))).toBeNull();
    expect(extractLockLocker(apiErr(["ignored"]))).toBeNull();
    expect(extractLockLocker(new Error("Item locked by reviewer99"))).toBe("reviewer99");
    expect(extractLockLocker(new Error("Generic error"))).toBeNull();
    expect(extractLockLocker(null)).toBeNull();
  });
});
