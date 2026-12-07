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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeItemWorkflow,
  checkInItem,
  checkOutItem,
  coerceTransitionTriggers,
  delegateItemAssignees,
  forceCheckInItem,
  getItemAssignees,
  getItemWorkflowChoices,
  getItemWorkflowTransitions,
  transitionItem,
  unwrapItemAssignees,
  unwrapItemStateTransition,
  unwrapItemWorkflowChoices,
} from "../../../main/ts/api/contentExplorer/itemWorkflowApi";
import * as client from "../../../main/ts/api/client";
import { PATHS } from "../../../main/ts/api/paths";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

describe("itemWorkflowApi (#2732)", () => {
  beforeEach(() => {
    vi.mocked(client.get).mockReset();
  });

  it("getItemWorkflowTransitions calls getTransitions path with encoded id", async () => {
    vi.mocked(client.get).mockResolvedValue({
      itemId: "101-1",
      stateName: "Draft",
      transitionTriggers: ["Submit"],
    });
    const result = await getItemWorkflowTransitions("101-1");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_TRANSITIONS}${encodeURIComponent("101-1")}`,
    );
    expect(result.transitionTriggers).toEqual(["Submit"]);
  });

  it("getItemWorkflowTransitions unwraps Jackson ItemStateTransition envelope", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ItemStateTransition: {
        itemId: "101-1",
        stateName: "Draft",
        transitionTriggers: ["Submit", "Approve"],
      },
    });
    const result = await getItemWorkflowTransitions("101-1");
    expect(result.itemId).toBe("101-1");
    expect(result.stateName).toBe("Draft");
    expect(result.transitionTriggers).toEqual(["Submit", "Approve"]);
    expect(result.commentRequiredTriggers).toEqual([]);
  });

  it("unwraps assigneeRequiredTriggers (#5163)", () => {
    const result = unwrapItemStateTransition({
      ItemStateTransition: {
        stateName: "Draft",
        transitionTriggers: ["Submit", "Reject"],
        assigneeRequiredTriggers: ["Submit"],
      },
    });
    expect(result.assigneeRequiredTriggers).toEqual(["Submit"]);
    expect(unwrapItemStateTransition({ stateName: "Draft" }).assigneeRequiredTriggers).toEqual(
      [],
    );
  });

  it("unwraps commentRequiredTriggers (#4723)", () => {
    const result = unwrapItemStateTransition({
      ItemStateTransition: {
        transitionTriggers: ["Submit", "Reject"],
        commentRequiredTriggers: ["Reject"],
      },
    });
    expect(result.commentRequiredTriggers).toEqual(["Reject"]);
  });

  it("getItemWorkflowTransitions returns empty triggers for blank id without fetch", async () => {
    const result = await getItemWorkflowTransitions("  ");
    expect(client.get).not.toHaveBeenCalled();
    expect(result.transitionTriggers).toEqual([]);
  });

  it("unwrapItemStateTransition accepts flat DTO and JAXB string wrappers", () => {
    expect(
      unwrapItemStateTransition({
        itemId: "9",
        stateName: "Review",
        transitionTriggers: "Submit",
      }).transitionTriggers,
    ).toEqual(["Submit"]);
    expect(
      unwrapItemStateTransition({
        PSItemStateTransition: {
          itemId: "9",
          transitionTriggers: { string: ["Approve", "Reject"] },
        },
      }).transitionTriggers,
    ).toEqual(["Approve", "Reject"]);
    expect(unwrapItemStateTransition(null).transitionTriggers).toEqual([]);
  });

  it("coerceTransitionTriggers ignores blank and unknown shapes", () => {
    expect(coerceTransitionTriggers(undefined)).toEqual([]);
    expect(coerceTransitionTriggers("  ")).toEqual([]);
    expect(coerceTransitionTriggers({ empty: false })).toEqual([]);
    expect(coerceTransitionTriggers(["Submit", "  ", "Approve"])).toEqual([
      "Submit",
      "Approve",
    ]);
  });

  it("transitionItem fetches trigger via transitionWithComments path", async () => {
    vi.mocked(client.get).mockResolvedValue({ itemId: "55" });
    await transitionItem("55", "Submit");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_TRANSITION_WITH_COMMENTS}${encodeURIComponent("55")}/${encodeURIComponent("Submit")}`,
    );
  });

  it("transitionItem appends comment query when provided", async () => {
    vi.mocked(client.get).mockResolvedValue({ itemId: "55" });
    await transitionItem("55", "Approve", "looks good");
    const url = vi.mocked(client.get).mock.calls[0]?.[0] as string;
    expect(url).toContain("comment=");
    expect(url).toContain(encodeURIComponent("looks good"));
    expect(url).not.toContain("adhocAssignees=");
  });

  it("transitionItem appends comma-separated adhocAssignees (#5163)", async () => {
    vi.mocked(client.get).mockResolvedValue({ itemId: "55" });
    await transitionItem("55", "Submit", "ready", ["alice", " bob "]);
    const url = vi.mocked(client.get).mock.calls[0]?.[0] as string;
    expect(url).toContain("comment=");
    expect(url).toContain(encodeURIComponent("ready"));
    expect(url).toContain(
      `adhocAssignees=${encodeURIComponent("alice,bob")}`,
    );
    expect(url.indexOf("comment=")).toBeLessThan(url.indexOf("adhocAssignees="));
  });

  it("transitionItem rejects missing id or trigger", async () => {
    await expect(transitionItem("", "Submit")).rejects.toThrow(/requires/);
    await expect(transitionItem("1", "")).rejects.toThrow(/requires/);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("checkOutItem calls checkOut path with encoded id", async () => {
    vi.mocked(client.get).mockResolvedValue({ checkOutUser: "admin" });
    await checkOutItem("42");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_CHECKOUT}${encodeURIComponent("42")}`,
    );
  });

  it("checkOutItem rejects blank id", async () => {
    await expect(checkOutItem("  ")).rejects.toThrow(/requires/);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("checkInItem calls checkIn path with encoded id", async () => {
    vi.mocked(client.get).mockResolvedValue({ operation: "checkIn" });
    await checkInItem("42");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_CHECKIN}${encodeURIComponent("42")}`,
    );
  });

  it("checkInItem rejects blank id", async () => {
    await expect(checkInItem("  ")).rejects.toThrow(/requires/);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("forceCheckInItem calls forceCheckIn path with encoded id", async () => {
    vi.mocked(client.get).mockResolvedValue({ operation: "checkIn" });
    await forceCheckInItem("42");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_FORCE_CHECKIN}${encodeURIComponent("42")}`,
    );
  });

  it("forceCheckInItem rejects blank id", async () => {
    await expect(forceCheckInItem("  ")).rejects.toThrow(/requires/);
    expect(client.get).not.toHaveBeenCalled();
  });
});

describe("itemWorkflowApi workflow change (#4861)", () => {
  beforeEach(() => {
    vi.mocked(client.get).mockReset();
    vi.mocked(client.post).mockReset();
  });

  it("unwraps a Jackson ItemWorkflowChoices envelope", () => {
    const result = unwrapItemWorkflowChoices({
      ItemWorkflowChoices: {
        itemId: "42",
        currentWorkflowId: "4",
        choices: {
          ItemWorkflowChoice: [
            { id: "4", name: "Standard" },
            { id: "7", name: "Editorial" },
          ],
        },
      },
    });
    expect(result.itemId).toBe("42");
    expect(result.currentWorkflowId).toBe("4");
    expect(result.choices).toEqual([
      { id: "4", name: "Standard" },
      { id: "7", name: "Editorial" },
    ]);
  });

  it("getItemWorkflowChoices loads allowedWorkflows and unwraps the catalog", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ItemWorkflowChoices: {
        currentWorkflowId: "4",
        choices: [{ id: "7", name: "Editorial" }],
      },
    });
    const result = await getItemWorkflowChoices("42");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_ALLOWED}${encodeURIComponent("42")}`,
    );
    expect(result.currentWorkflowId).toBe("4");
    expect(result.choices).toEqual([{ id: "7", name: "Editorial" }]);
  });

  it("changeItemWorkflow posts the id and unwraps the new transitions", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ItemStateTransition: {
        workflowId: "7",
        stateName: "Draft",
        transitionTriggers: ["Submit"],
      },
    });
    const result = await changeItemWorkflow("42", "7");
    expect(client.post).toHaveBeenCalledWith(PATHS.itemWorkflowChange("42", "7"), {});
    expect(result.workflowId).toBe("7");
    expect(result.stateName).toBe("Draft");
    expect(result.transitionTriggers).toEqual(["Submit"]);
  });

  it("changeItemWorkflow rejects a blank id without posting", async () => {
    await expect(changeItemWorkflow("42", "  ")).rejects.toThrow(/requires/);
    expect(client.post).not.toHaveBeenCalled();
  });
});

describe("itemWorkflowApi delegation (#7811)", () => {
  beforeEach(() => {
    vi.mocked(client.get).mockReset();
    vi.mocked(client.post).mockReset();
  });

  it("unwraps a Jackson ItemAssignees envelope", () => {
    const result = unwrapItemAssignees({
      ItemAssignees: { itemId: "42", assignees: ["alice", "bob"] },
    });
    expect(result).toEqual({ itemId: "42", assignees: ["alice", "bob"] });
  });

  it("unwraps a flat payload and falls back to the requested id", () => {
    expect(unwrapItemAssignees({ assignees: ["alice"] }, "42")).toEqual({
      itemId: "42",
      assignees: ["alice"],
    });
    expect(unwrapItemAssignees(null, "42")).toEqual({ itemId: "42", assignees: [] });
  });

  it("getItemAssignees calls the assignees path with the encoded id", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ItemAssignees: { itemId: "42", assignees: ["alice"] },
    });
    const result = await getItemAssignees("42");
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_ASSIGNEES}${encodeURIComponent("42")}`,
    );
    expect(result.assignees).toEqual(["alice"]);
  });

  it("delegateItemAssignees posts the wrapped names and unwraps the persisted list", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ItemAssignees: { itemId: "42", assignees: ["bob"] },
    });
    const result = await delegateItemAssignees("42", ["bob"]);
    expect(client.post).toHaveBeenCalledWith(
      `${PATHS.ITEM_WORKFLOW_ASSIGNEES}${encodeURIComponent("42")}`,
      { ItemAssignees: { assignees: ["bob"] } },
    );
    expect(result.assignees).toEqual(["bob"]);
  });

  it("delegateItemAssignees rejects a blank id without posting", async () => {
    await expect(delegateItemAssignees("  ", ["bob"])).rejects.toThrow(/requires/);
    expect(client.post).not.toHaveBeenCalled();
  });
});

