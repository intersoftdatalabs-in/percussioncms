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
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { TasksSection } from "../../../main/ts/admin/TasksSection";
import * as client from "../../../main/ts/api/client";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  buildHeaders: vi.fn(),
  parseBody: vi.fn(),
  handleResponse: vi.fn(),
  getCsrfToken: vi.fn(),
}));

describe("TasksSection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders scheduled task list after fetching successfully", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("templates")) {
        return [{ id: "temp-1", name: "Sample Template" }];
      }
      return [
        {
          id: "task-1",
          name: "Logs Purge Task",
          cronSpecification: "0 0 12 * * ?",
          extensionName: "com.percussion.services.schedule.impl.PSPurgeScheduledTaskLog",
        },
      ];
    });

    render(<TasksSection />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-tasks-section")).toBeDefined();
    });
    expect(screen.getByText("Logs Purge Task")).toBeTruthy();
    expect(screen.getByText("0 0 12 * * ?")).toBeTruthy();
  });

  it("unwraps WRAP_ROOT task list without crashing (#3202)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("templates")) {
        return { NotificationTemplate: [] };
      }
      return {
        ScheduledTask: [
          {
            id: "task-wrap",
            name: "Wrapped Task",
            cronSpecification: "0 0 * * * ?",
            extensionName: "com.percussion.services.schedule.impl.PSPurgeScheduledTaskLog",
          },
        ],
      };
    });

    render(<TasksSection />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-tasks-section")).toBeDefined();
    });
    expect(screen.getByText("Wrapped Task")).toBeTruthy();
  });

  it("opens create dialog when create button is clicked", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("templates")) {
        return [];
      }
      return [];
    });

    render(<TasksSection />);

    await waitFor(() => {
      expect(screen.getByTestId("create-task-btn")).toBeDefined();
    });

    const createBtn = screen.getByTestId("create-task-btn");
    fireEvent.click(createBtn);

    expect(screen.getByTestId("task-dialog")).toBeDefined();
    // #8823: custom class-name placeholder now resolves via ADMIN_MSG/TMX.
    fireEvent.change(screen.getByTestId("task-type-select"), {
      target: { value: "custom" },
    });
    expect(screen.getByTestId("task-type-input")).toHaveAttribute(
      "placeholder",
      "Enter fully-qualified class name",
    );
  });

  it("posts the server-enum notifyWhen FAILURE on create (#8679)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("templates")) {
        return [];
      }
      return [];
    });
    vi.mocked(client.post).mockResolvedValue({
      id: "t1",
      name: "qa-task",
      cronSpecification: "0 0 12 * * ?",
      extensionName:
        "com.percussion.services.schedule.impl.PSPurgeScheduledTaskLog",
    } as never);

    render(<TasksSection />);

    await waitFor(() => {
      expect(screen.getByTestId("create-task-btn")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("create-task-btn"));
    fireEvent.change(screen.getByTestId("task-name-input"), {
      target: { value: "qa-task" },
    });
    fireEvent.click(screen.getByTestId("save-task-btn"));

    await waitFor(() => {
      expect(client.post).toHaveBeenCalled();
    });
    const payload = vi.mocked(client.post).mock.calls.at(-1)?.[1] as {
      notifyWhen?: string;
    };
    // PSTaskManagementService.applyNotifyWhen accepts only the
    // PSNotifyWhen enum names (ALWAYS/FAILURE/NEVER); the former
    // ON_FAILURE default 400'd every UI create.
    expect(payload.notifyWhen).toBe("FAILURE");
  });

  it("shows an inline status notice (not a native alert) after Run Now (#8768)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("templates")) {
        return [];
      }
      return [
        {
          id: "task-1",
          name: "Logs Purge Task",
          cronSpecification: "0 0 12 * * ?",
          extensionName: "com.percussion.services.schedule.impl.PSPurgeScheduledTaskLog",
        },
      ];
    });
    vi.mocked(client.post).mockResolvedValue({});
    const alertSpy = vi.spyOn(window, "alert");

    render(<TasksSection />);

    await waitFor(() => {
      expect(screen.getByTestId("run-task-task-1")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("run-task-task-1"));

    const notice = await screen.findByTestId("tasks-notice");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveTextContent("Task execution triggered successfully.");
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("deletes a task only after in-app confirm OK; cancel keeps it (#8768)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("templates")) {
        return [];
      }
      return [
        {
          id: "task-1",
          name: "Logs Purge Task",
          cronSpecification: "0 0 12 * * ?",
          extensionName: "com.percussion.services.schedule.impl.PSPurgeScheduledTaskLog",
        },
      ];
    });
    vi.mocked(client.del).mockResolvedValue({});
    const confirmSpy = vi.spyOn(window, "confirm");

    render(<TasksSection />);

    await waitFor(() => {
      expect(screen.getByTestId("delete-task-task-1")).toBeTruthy();
    });

    // Cancel: no delete call, card stays.
    fireEvent.click(screen.getByTestId("delete-task-task-1"));
    fireEvent.click(await screen.findByTestId("tasks-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("tasks-confirm")).toBeNull();
    });
    expect(client.del).not.toHaveBeenCalled();
    expect(screen.getByTestId("task-card-task-1")).toBeTruthy();

    // OK: delete runs through the API and the card is removed.
    fireEvent.click(screen.getByTestId("delete-task-task-1"));
    fireEvent.click(await screen.findByTestId("tasks-confirm-ok"));
    await waitFor(() => {
      expect(client.del).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("task-card-task-1")).toBeNull();
    });
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
