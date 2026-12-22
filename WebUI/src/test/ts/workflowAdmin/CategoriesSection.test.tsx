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
import { CategoriesSection } from "../../../main/ts/workflowAdmin/category/CategoriesSection";
import {
  normalizeCategoryNode,
  toWireTree,
} from "../../../main/ts/workflowAdmin/category/CategoriesSection";
import { message } from "../../../main/ts/i18n/message";
import { WF_ADMIN_MSG } from "../../../main/ts/workflowAdmin/messages";
import * as client from "../../../main/ts/api/client";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

describe("CategoriesSection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders category tree after fetching successfully", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("category/all")) {
        return {
          title: "Root Tree",
          topLevelNodes: [
            {
              id: "1",
              title: "Default Category",
              selectable: true,
              childNodes: [],
            },
            {
              id: "2",
              title: "System Category",
              selectable: false,
              childNodes: [],
            },
          ],
        };
      }
      if (url.includes("lockinfo")) {
        return {
          userName: "",
          sessionId: "",
          sitename: "",
        };
      }
      return {};
    });

    render(<CategoriesSection />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-categories-section")).toBeTruthy();
    });
    expect(screen.getByText("Default Category")).toBeTruthy();
    expect(screen.getByText("System Category")).toBeTruthy();
    // System node has locked by default if no createdBy
    expect(screen.getByTestId("lock-indicator-2")).toBeTruthy();
    expect(screen.getByTestId("lock-indicator-2").getAttribute("title")).toBe(
      message(WF_ADMIN_MSG.SYSTEM_LOCK_TITLE),
    );
  });

  it("renders empty tree when topLevelNodes is missing (#3202)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("category/all")) {
        return { title: "Categories" };
      }
      return { userName: "", sessionId: "", sitename: "" };
    });

    render(<CategoriesSection />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-categories-section")).toBeTruthy();
    });
    expect(screen.queryByTestId("route-error")).toBeNull();
  });

  it("acquires lock when lock tab button clicked", async () => {    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("category/all")) {
        return {
          title: "Root Tree",
          topLevelNodes: [],
        };
      }
      if (url.includes("lockinfo")) {
        return {
          userName: "",
          sessionId: "",
          sitename: "",
        };
      }
      return {};
    });

    render(<CategoriesSection />);

    await waitFor(() => {
      expect(screen.getByTestId("acquire-lock-btn")).toBeTruthy();
    });

    vi.mocked(client.post).mockResolvedValue({});
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("category/all")) {
        return { title: "Root Tree", topLevelNodes: [] };
      }
      if (url.includes("lockinfo")) {
        return {
          userName: "admin",
          sessionId: "session-123",
          sitename: "",
        };
      }
      return {};
    });

    const lockBtn = screen.getByTestId("acquire-lock-btn");
    fireEvent.click(lockBtn);

    await waitFor(() => {
      expect(screen.getByTestId("lock-banner")).toBeTruthy();
    });
  });

  it("normalizes server wire nodes using the canonical children key (#7989)", () => {
    const node = normalizeCategoryNode({
      id: "p1",
      title: "Parent",
      selectable: true,
      children: [{ id: "c1", title: "Red", selectable: true, children: [] }],
    });

    expect(node.childNodes).toHaveLength(1);
    expect(node.childNodes[0].id).toBe("c1");
    expect(node.childNodes[0].childNodes).toEqual([]);
  });

  it("serializes the save payload with the canonical children key (#7989)", () => {
    const wire = toWireTree({
      title: "Categories",
      topLevelNodes: [
        {
          id: "p1",
          title: "Parent",
          selectable: true,
          childNodes: [
            { id: "c1", title: "Red", selectable: true, childNodes: [] },
          ],
        },
      ],
    });
    const topNodes = wire["topLevelNodes"];
    expect(Array.isArray(topNodes)).toBe(true);
    const nodes = topNodes as Array<Record<string, unknown>>;
    expect(nodes).toHaveLength(1);
    expect(nodes[0]["children"]).toHaveLength(1);
    const nested = nodes[0]["children"] as Array<Record<string, unknown>>;
    expect(nested[0]["id"]).toBe("c1");
    expect(nodes[0]).not.toHaveProperty("childNodes");
  });

  it("saves a new root category as a single-encoded object (#7989)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("category/all")) {
        return { title: "Categories", topLevelNodes: [] };
      }
      return { userName: "", sessionId: "", sitename: "" };
    });
    vi.mocked(client.post).mockResolvedValue({});

    render(<CategoriesSection />);

    await waitFor(() => {
      expect(screen.getByTestId("add-root-category")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("add-root-category"));
    fireEvent.change(screen.getByTestId("new-category-title-input"), {
      target: { value: "Colors" },
    });
    fireEvent.click(screen.getByTestId("save-category-btn"));

    await waitFor(() => {
      expect(vi.mocked(client.post)).toHaveBeenCalled();
    });
    const [, body] = vi.mocked(client.post).mock.calls[0];
    // post() stringifies once: the component must pass an object, never a
    // pre-stringified string (double-encoding broke server parsing).
    expect(typeof body).not.toBe("string");
    expect(body).toMatchObject({
      title: "Categories",
      topLevelNodes: [
        expect.objectContaining({ title: "Colors", children: [] }),
      ],
    });
  });

  it("deletes a category only after in-app confirm OK; cancel keeps it (#8768)", async () => {
    vi.mocked(client.get).mockImplementation(async (url: string) => {
      if (url.includes("category/all")) {
        return {
          title: "Root Tree",
          topLevelNodes: [
            {
              id: "1",
              title: "Colors",
              selectable: true,
              childNodes: [],
              createdBy: "admin",
            },
          ],
        };
      }
      if (url.includes("lockinfo")) {
        return { userName: "", sessionId: "", sitename: "" };
      }
      return {};
    });
    vi.mocked(client.post).mockResolvedValue({});
    const confirmSpy = vi.spyOn(window, "confirm");

    render(<CategoriesSection />);

    await waitFor(() => {
      expect(screen.getByTestId("delete-node-1")).toBeTruthy();
    });

    // Cancel: no save call.
    fireEvent.click(screen.getByTestId("delete-node-1"));
    fireEvent.click(await screen.findByTestId("categories-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("categories-confirm")).toBeNull();
    });
    expect(client.post).not.toHaveBeenCalled();

    // OK: tree is saved without the deleted node.
    fireEvent.click(screen.getByTestId("delete-node-1"));
    fireEvent.click(await screen.findByTestId("categories-confirm-ok"));
    await waitFor(() => {
      expect(client.post).toHaveBeenCalled();
    });
    expect(screen.queryByText("Colors")).toBeNull();
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
