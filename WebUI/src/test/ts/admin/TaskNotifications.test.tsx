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
import {
  TaskNotifications,
  type NotificationTemplate,
} from "../../../main/ts/admin/TaskNotifications";
import * as client from "../../../main/ts/api/client";
import { PATHS } from "../../../main/ts/api/paths";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  put: vi.fn(),
}));

const TEMPLATES: NotificationTemplate[] = [
  {
    id: "welcome",
    name: "Welcome message",
    subject: "Welcome aboard",
    body: "Hello and welcome.",
  },
  {
    id: "reset",
    name: "Password reset",
    subject: "Reset instructions",
    body: "Use the link to reset.",
  },
];

function mockLoad(templates: unknown) {
  vi.mocked(client.get).mockResolvedValue(templates);
}

describe("TaskNotifications (#9128 direct behavioral tests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("shows the loading state while templates are being fetched", () => {
    let resolveGet: (value: unknown) => void = () => undefined;
    vi.mocked(client.get).mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveGet = resolve;
      }) as ReturnType<typeof client.get>,
    );

    render(<TaskNotifications />);

    expect(screen.getByText("Loading...")).toBeDefined();
    expect(screen.queryByTestId("perc-task-notifications")).toBeNull();

    // Resolve so no state update leaks past the test.
    resolveGet([]);
  });

  it("loads templates from the scheduled-tasks endpoint and renders a card per template", async () => {
    mockLoad(TEMPLATES);

    render(<TaskNotifications />);

    expect(
      await screen.findByTestId("template-card-welcome"),
    ).toBeDefined();
    expect(screen.getByTestId("template-card-reset")).toBeDefined();
    expect(screen.getByText("Welcome message")).toBeDefined();
    expect(screen.getByText("Reset instructions")).toBeDefined();
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.SCHEDULED_TASKS}/templates`,
    );
    expect(screen.queryByTestId("notifications-error")).toBeNull();
  });

  it("renders the empty state when no templates are returned", async () => {
    mockLoad([]);

    render(<TaskNotifications />);

    expect(
      await screen.findByTestId("perc-task-notifications"),
    ).toBeDefined();
    expect(screen.queryByTestId("template-card-welcome")).toBeNull();
    expect(screen.queryByTestId("edit-template-form")).toBeNull();
    expect(screen.queryByTestId("notifications-error")).toBeNull();
  });

  it("treats a null response as an empty template list", async () => {
    mockLoad(null);

    render(<TaskNotifications />);

    expect(
      await screen.findByTestId("perc-task-notifications"),
    ).toBeDefined();
    expect(screen.queryByTestId("template-card-welcome")).toBeNull();
  });

  it("surfaces the server error message when loading fails", async () => {
    vi.mocked(client.get).mockRejectedValue(new Error("template service down"));

    render(<TaskNotifications />);

    const error = await screen.findByTestId("notifications-error");
    expect(error.textContent).toContain("template service down");
    expect(screen.queryByTestId("template-card-welcome")).toBeNull();
  });

  it("falls back to the generic localized error when the load failure has no message", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 500 });

    render(<TaskNotifications />);

    const error = await screen.findByTestId("notifications-error");
    expect(error.textContent).toContain("An unexpected error occurred.");
  });

  it("opens the edit form populated with the selected template subject and body", async () => {
    mockLoad(TEMPLATES);

    render(<TaskNotifications />);

    fireEvent.click(await screen.findByTestId("template-card-reset"));

    expect(screen.getByTestId("edit-template-form")).toBeDefined();
    expect(
      (screen.getByTestId("template-subject-input") as HTMLInputElement).value,
    ).toBe("Reset instructions");
    expect(
      (screen.getByTestId("template-body-input") as HTMLTextAreaElement).value,
    ).toBe("Use the link to reset.");
    // The heading names the template being edited.
    expect(screen.getByText(/Password reset/)).toBeDefined();
  });

  it("saves edited subject/body via PUT and returns to the list showing the saved values", async () => {
    mockLoad(TEMPLATES);
    const saved: NotificationTemplate = {
      ...TEMPLATES[0],
      subject: "Welcome aboard (edited)",
      body: "Edited body text.",
    };
    vi.mocked(client.put).mockResolvedValue(saved);

    render(<TaskNotifications />);

    fireEvent.click(await screen.findByTestId("template-card-welcome"));
    fireEvent.change(screen.getByTestId("template-subject-input"), {
      target: { value: "Welcome aboard (edited)" },
    });
    fireEvent.change(screen.getByTestId("template-body-input"), {
      target: { value: "Edited body text." },
    });
    fireEvent.click(screen.getByTestId("save-template-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("edit-template-form")).toBeNull();
    });
    expect(client.put).toHaveBeenCalledTimes(1);
    expect(client.put).toHaveBeenCalledWith(
      `${PATHS.SCHEDULED_TASKS}/templates/welcome`,
      { subject: "Welcome aboard (edited)", body: "Edited body text." },
    );
    // The card in the list now shows the server-returned subject.
    expect(screen.getByTestId("template-card-welcome").textContent).toContain(
      "Welcome aboard (edited)",
    );
    expect(screen.queryByTestId("notifications-error")).toBeNull();
  });

  it("discards edits on Cancel without calling PUT, and re-selecting restores the stored values", async () => {
    mockLoad(TEMPLATES);

    render(<TaskNotifications />);

    fireEvent.click(await screen.findByTestId("template-card-welcome"));
    fireEvent.change(screen.getByTestId("template-subject-input"), {
      target: { value: "Unsaved subject" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByTestId("edit-template-form")).toBeNull();
    });
    expect(client.put).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("template-card-welcome"));
    expect(
      (screen.getByTestId("template-subject-input") as HTMLInputElement).value,
    ).toBe("Welcome aboard");
  });

  it("keeps the edit form with the edited values and shows the error when saving fails", async () => {
    mockLoad(TEMPLATES);
    vi.mocked(client.put).mockRejectedValue(new Error("save rejected by server"));

    render(<TaskNotifications />);

    fireEvent.click(await screen.findByTestId("template-card-welcome"));
    fireEvent.change(screen.getByTestId("template-subject-input"), {
      target: { value: "Edited but unsaved" },
    });
    fireEvent.click(screen.getByTestId("save-template-btn"));

    const error = await screen.findByTestId("notifications-error");
    expect(error.textContent).toContain("save rejected by server");
    expect(screen.getByTestId("edit-template-form")).toBeDefined();
    expect(
      (screen.getByTestId("template-subject-input") as HTMLInputElement).value,
    ).toBe("Edited but unsaved");
  });

  it("falls back to the save failure message when the save error has no message", async () => {
    mockLoad(TEMPLATES);
    vi.mocked(client.put).mockRejectedValue({ status: 409 });

    render(<TaskNotifications />);

    fireEvent.click(await screen.findByTestId("template-card-welcome"));
    fireEvent.click(screen.getByTestId("save-template-btn"));

    const error = await screen.findByTestId("notifications-error");
    expect(error.textContent).toContain("Failed to save template.");
    expect(screen.getByTestId("edit-template-form")).toBeDefined();
  });
});
