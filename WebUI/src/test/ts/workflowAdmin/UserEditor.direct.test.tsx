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
import { UserEditor } from "../../../main/ts/workflowAdmin/user/UserEditor";
import * as client from "../../../main/ts/api/client";
import * as homepageApi from "../../../main/ts/api/user/userHomepageApi";
import type { User } from "../../../main/ts/workflowAdmin/user/UsersSection";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  putPlainText: vi.fn(),
  formatApiError: (err: unknown, fallback: string) =>
    err && typeof err === "object" && "message" in err
      ? String((err as { message: string }).message)
      : fallback,
}));

vi.mock("../../../main/ts/api/user/userHomepageApi", () => ({
  getUserHomepageOverride: vi.fn(),
  setUserHomepageOverride: vi.fn(),
  clearUserHomepageOverride: vi.fn(),
  HOMEPAGE_TYPES: {
    HOME: "Home",
    DASHBOARD: "Dashboard",
    EDITOR: "Editor",
    DESIGNER: "Designer",
    ARCHITECTURE: "Architecture",
    PUBLISH: "Publish",
    WORKFLOW: "Workflow",
    WIDGET_BUILDER: "WidgetBuilder",
    EXPLORER: "Explorer",
    DEVELOPER: "Developer",
  },
}));

const INTERNAL_ALICE: User = {
  name: "alice",
  email: "a@example.com",
  providerType: "INTERNAL",
  roles: ["Admin"],
};

function input(testId: string): HTMLInputElement {
  return screen.getByTestId(testId) as HTMLInputElement;
}

function saveButton(): HTMLButtonElement {
  return screen.getByTestId("save-user-button") as HTMLButtonElement;
}

describe("UserEditor direct behavior (#9198; landing covered by UserEditor.landing.test)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(client.get).mockResolvedValue({
      RoleList: { roles: ["Admin", "Editor", "Contributor"] },
    });
    vi.mocked(client.post).mockResolvedValue({});
    vi.mocked(client.put).mockResolvedValue({});
    vi.mocked(homepageApi.getUserHomepageOverride).mockResolvedValue("");
    vi.mocked(homepageApi.setUserHomepageOverride).mockResolvedValue("");
  });

  it("create: a blank username is refused client-side with no request", async () => {
    render(<UserEditor user={null} onSave={vi.fn()} onCancel={vi.fn()} />);
    await waitFor(() => {
      expect(input("user-name-input")).toBeTruthy();
    });

    fireEvent.change(input("user-name-input"), { target: { value: "   " } });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(screen.getByTestId("user-editor-error").textContent).toContain(
        "Username is required",
      );
    });
    expect(client.post).not.toHaveBeenCalled();
    expect(homepageApi.setUserHomepageOverride).not.toHaveBeenCalled();
  });

  it("create: mismatched passwords are refused before any request", async () => {
    render(<UserEditor user={null} onSave={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(input("user-name-input"), { target: { value: "carol" } });
    fireEvent.change(input("user-password-input"), {
      target: { value: "s3cret-one" },
    });
    fireEvent.change(input("user-confirm-password-input"), {
      target: { value: "s3cret-two" },
    });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(screen.getByTestId("user-editor-error").textContent).toContain(
        "Passwords do not match",
      );
    });
    expect(client.post).not.toHaveBeenCalled();
  });

  it("create: success posts the trimmed payload with password+createUser, persists landing, then saves", async () => {
    const onSave = vi.fn();
    render(<UserEditor user={null} onSave={onSave} onCancel={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId("role-checkbox-Admin")).toBeTruthy();
    });

    fireEvent.change(input("user-name-input"), {
      target: { value: "  carol  " },
    });
    fireEvent.change(input("user-email-input"), {
      target: { value: "  carol@example.com " },
    });
    fireEvent.change(input("user-password-input"), {
      target: { value: "s3cret-one" },
    });
    fireEvent.change(input("user-confirm-password-input"), {
      target: { value: "s3cret-one" },
    });
    fireEvent.click(screen.getByTestId("role-checkbox-Contributor"));
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(client.post).toHaveBeenCalledTimes(1);
    });
    const [url, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      { User: Record<string, unknown> },
    ];
    expect(url).toContain("user");
    expect(body.User).toEqual({
      name: "carol",
      email: "carol@example.com",
      providerType: "INTERNAL",
      roles: ["Contributor"],
      createUser: true,
      password: "s3cret-one",
    });
    expect(client.put).not.toHaveBeenCalled();
    expect(homepageApi.setUserHomepageOverride).toHaveBeenCalledWith(
      "carol",
      "",
    );
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it("edit without a new password: update payload carries no password and no changepw call follows", async () => {
    const onSave = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
    // Existing users cannot rename themselves in this editor.
    expect(input("user-name-input").disabled).toBe(true);

    fireEvent.change(input("user-email-input"), {
      target: { value: "alice2@example.com" },
    });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    expect(client.post).toHaveBeenCalledTimes(1);
    const [, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      { User: Record<string, unknown> },
    ];
    expect(body.User).toEqual({
      name: "alice",
      email: "alice2@example.com",
      providerType: "INTERNAL",
      roles: ["Admin"],
      createUser: false,
    });
    expect(body.User).not.toHaveProperty("password");
    expect(client.put).not.toHaveBeenCalled();
  });

  it("edit with a new password: update first, then the changepw PUT with the role set", async () => {
    const onSave = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });

    fireEvent.change(input("user-password-input"), {
      target: { value: "new-pass-1" },
    });
    fireEvent.change(input("user-confirm-password-input"), {
      target: { value: "new-pass-1" },
    });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    expect(client.post).toHaveBeenCalledTimes(1);
    expect(client.put).toHaveBeenCalledTimes(1);
    const [putUrl, putBody] = vi.mocked(client.put).mock.calls[0] as unknown as [
      string,
      { User: Record<string, unknown> },
    ];
    expect(putUrl).toContain("changepw");
    expect(putBody.User).toEqual({
      name: "alice",
      password: "new-pass-1",
      email: "a@example.com",
      providerType: "INTERNAL",
      roles: ["Admin"],
    });
    // Landing persists only after both writes succeed.
    expect(homepageApi.setUserHomepageOverride).toHaveBeenCalledWith(
      "alice",
      "",
    );
  });

  it("edit: a confirm-only password entry (blank password) is not a mismatch and skips changepw", async () => {
    const onSave = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });

    fireEvent.change(input("user-confirm-password-input"), {
      target: { value: "typed-only-in-confirm" },
    });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("user-editor-error")).toBeNull();
    expect(client.put).not.toHaveBeenCalled();
  });

  it("edit: mismatched filled passwords block the update entirely", async () => {
    render(
      <UserEditor
        user={INTERNAL_ALICE}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });

    fireEvent.change(input("user-password-input"), {
      target: { value: "new-pass-1" },
    });
    fireEvent.change(input("user-confirm-password-input"), {
      target: { value: "new-pass-2" },
    });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(screen.getByTestId("user-editor-error").textContent).toContain(
        "Passwords do not match",
      );
    });
    expect(client.post).not.toHaveBeenCalled();
  });

  it("DIRECTORY users: email locked, password section hidden, provider type preserved on save", async () => {
    const onSave = vi.fn();
    const directoryUser: User = {
      name: "ldap-dave",
      email: "dave@corp.example",
      providerType: "DIRECTORY",
      roles: ["Editor"],
    };
    render(
      <UserEditor user={directoryUser} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });

    expect(input("user-email-input").disabled).toBe(true);
    expect(screen.queryByTestId("user-password-input")).toBeNull();
    expect(screen.queryByTestId("user-confirm-password-input")).toBeNull();

    fireEvent.click(saveButton());
    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    const [, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      { User: Record<string, unknown> },
    ];
    expect(body.User["providerType"]).toBe("DIRECTORY");
    expect(body.User["email"]).toBe("dave@corp.example");
    expect(client.put).not.toHaveBeenCalled();
  });

  it("role toggling updates the saved role set (uncheck an assigned role)", async () => {
    const onSave = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("role-checkbox-Admin")).toBeTruthy();
    });
    expect(input("role-checkbox-Admin").checked).toBe(true);

    fireEvent.click(screen.getByTestId("role-checkbox-Admin"));
    expect(input("role-checkbox-Admin").checked).toBe(false);
    fireEvent.click(screen.getByTestId("role-checkbox-Editor"));
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    const [, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      { User: Record<string, unknown> },
    ];
    expect(body.User["roles"]).toEqual(["Editor"]);
  });

  it("roles fetch failure renders no role checkboxes but the editor still saves", async () => {
    vi.mocked(client.get).mockRejectedValue(new Error("roles down"));
    const onSave = vi.fn();
    render(<UserEditor user={null} onSave={onSave} onCancel={vi.fn()} />);
    fireEvent.change(input("user-name-input"), { target: { value: "erin" } });
    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("role-checkbox-Admin")).toBeNull();
    const [, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      { User: Record<string, unknown> },
    ];
    expect(body.User["roles"]).toEqual([]);
  });

  it("save stays disabled until the homepage override loads, then enables", async () => {
    let resolveOverride: ((value: string) => void) | undefined;
    vi.mocked(homepageApi.getUserHomepageOverride).mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveOverride = resolve;
        }),
    );
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={vi.fn()} onCancel={vi.fn()} />,
    );

    await waitFor(() => {
      expect(homepageApi.getUserHomepageOverride).toHaveBeenCalledWith(
        "alice",
      );
    });
    expect(saveButton().disabled).toBe(true);
    expect(input("user-default-landing-select").disabled).toBe(true);

    resolveOverride?.("");
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
  });

  it("homepage override load failure falls back to role default (empty) and unblocks save", async () => {
    vi.mocked(homepageApi.getUserHomepageOverride).mockRejectedValue(
      new Error("override api absent"),
    );
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={vi.fn()} onCancel={vi.fn()} />,
    );

    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });
    expect(input("user-default-landing-select").value).toBe("");
  });

  it("landing-save failure surfaces its error and suppresses onSave (after the user write)", async () => {
    vi.mocked(homepageApi.setUserHomepageOverride).mockRejectedValue(
      new Error("landing down"),
    );
    const onSave = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });

    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(screen.getByTestId("user-editor-error").textContent).toContain(
        "landing down",
      );
    });
    expect(client.post).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("user-write failure surfaces its error and never persists the landing override", async () => {
    vi.mocked(client.post).mockRejectedValue(new Error("update down"));
    const onSave = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={onSave} onCancel={vi.fn()} />,
    );
    await waitFor(() => {
      expect(saveButton().disabled).toBe(false);
    });

    fireEvent.click(saveButton());

    await waitFor(() => {
      expect(screen.getByTestId("user-editor-error").textContent).toContain(
        "update down",
      );
    });
    expect(homepageApi.setUserHomepageOverride).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Cancel fires onCancel with no writes", async () => {
    const onCancel = vi.fn();
    render(
      <UserEditor user={INTERNAL_ALICE} onSave={vi.fn()} onCancel={onCancel} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("role-checkbox-Admin")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(client.post).not.toHaveBeenCalled();
    expect(client.put).not.toHaveBeenCalled();
  });
});
