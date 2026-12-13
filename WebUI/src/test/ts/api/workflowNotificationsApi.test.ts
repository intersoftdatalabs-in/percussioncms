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

import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
const del = vi.fn();

vi.mock("../../../main/ts/api/client", () => ({
  get: (...args: unknown[]) => get(...args),
  post: (...args: unknown[]) => post(...args),
  put: (...args: unknown[]) => put(...args),
  del: (...args: unknown[]) => del(...args),
}));

import {
  listWorkflowNotificationDefs,
  listWorkflowTransitionNotifications,
  removeWorkflowTransitionNotification,
  workflowTransitionNotificationItemPath,
  workflowTransitionNotificationsPath,
} from "../../../main/ts/api/developer/workflowsApi";

describe("workflow notification API", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
    del.mockReset();
  });

  it("accepts a single-object definition list", async () => {
    get.mockResolvedValue({
      WorkflowNotificationDefList: {
        notifications: {
          notificationId: 1,
          description: "Stock",
          subject: "Subject",
        },
      },
    });
    const defs = await listWorkflowNotificationDefs("Nightly QA");
    expect(defs).toHaveLength(1);
    expect(defs[0].notificationId).toBe(1);
    expect(defs[0].description).toBe("Stock");
    expect(get).toHaveBeenCalledWith("/services/workflows/Nightly%20QA/notifications");
  });

  it("accepts a single-object attachment list", async () => {
    get.mockResolvedValue({
      WorkflowTransitionNotificationList: {
        from: "Draft",
        label: "Submit",
        to: "Review",
        notifications: {
          notificationId: 7,
          stateRoleRecipientType: "TO_STATE_RECIPIENTS",
          recipients: ["a@example.com"],
          ccRecipients: "cc@example.com",
        },
      },
    });
    const list = await listWorkflowTransitionNotifications(
      "Nightly QA",
      "Draft",
      "Submit",
      "Review",
    );
    expect(list.notifications).toHaveLength(1);
    expect(list.notifications?.[0].notificationId).toBe(7);
    expect(list.notifications?.[0].recipients).toEqual(["a@example.com"]);
    expect(list.notifications?.[0].ccRecipients).toEqual(["cc@example.com"]);
  });

  it("keeps array payloads", async () => {
    get.mockResolvedValue({
      WorkflowNotificationDefList: {
        notifications: [
          { notificationId: 1, description: "One" },
          { notificationId: 2, description: "Two" },
        ],
      },
    });
    const defs = await listWorkflowNotificationDefs("Nightly QA");
    expect(defs.map((def) => def.notificationId)).toEqual([1, 2]);
  });

  it("encodes the transition query and item path", () => {
    expect(workflowTransitionNotificationsPath("Nightly QA", "Draft", "Submit", "Review")).toBe(
      "/services/workflows/Nightly%20QA/transitions/notifications?from=Draft&label=Submit&to=Review",
    );
    expect(
      workflowTransitionNotificationItemPath("Nightly QA", 9, "Draft", "Submit", undefined),
    ).toBe("/services/workflows/Nightly%20QA/transitions/notifications/9?from=Draft&label=Submit");
  });

  it("detaches through the item path", async () => {
    del.mockResolvedValue({ notifications: [] });
    await removeWorkflowTransitionNotification("Nightly QA", 9, "Draft", "Submit");
    expect(del).toHaveBeenCalledWith(
      "/services/workflows/Nightly%20QA/transitions/notifications/9?from=Draft&label=Submit",
    );
  });
});
