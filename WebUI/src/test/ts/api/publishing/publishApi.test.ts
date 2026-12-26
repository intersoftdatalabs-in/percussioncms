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
import * as client from "@/api/client";
import { PATHS } from "@/api/paths";
import {
  approveIncrementalQueueItem,
  clearIncrementalQueue,
  getIncrementalItems,
  getIncrementalRelatedItems,
  incrementalPublishSite,
  publishIncrementalWithApproval,
  publishSite,
  removeIncrementalQueueItem,
  unapproveIncrementalQueueItem,
} from "@/api/publishing/publishApi";

vi.mock("@/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
}));

describe("publishApi (#9198 direct behavioral tests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("publishSite GETs the site-publish path with both segments URL-encoded", async () => {
    vi.mocked(client.get).mockResolvedValue({ ok: true });

    await expect(publishSite("My Site/Sub", "Prod Server#1")).resolves.toEqual({
      ok: true,
    });

    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.SITE_PUBLISH}/${encodeURIComponent("My Site/Sub")}/${encodeURIComponent("Prod Server#1")}`,
    );
    expect(String(vi.mocked(client.get).mock.calls[0]?.[0])).toContain(
      "/sitemanage/publish/",
    );
  });

  it("incrementalPublishSite GETs the incremental publish path (trailing-slash base)", async () => {
    vi.mocked(client.get).mockResolvedValue("started");

    await expect(incrementalPublishSite("SiteA", "FTP-Prod")).resolves.toBe(
      "started",
    );

    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.INCREMENTAL_PUBLISH}${encodeURIComponent("SiteA")}/${encodeURIComponent("FTP-Prod")}`,
    );
  });

  it("publishIncrementalWithApproval encodes related items as one path segment", async () => {
    vi.mocked(client.get).mockResolvedValue(undefined);

    await publishIncrementalWithApproval("SiteA", "FTP-Prod", "101, 202/x");

    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.INCREMENTAL_PUBLISH}${encodeURIComponent("SiteA")}/${encodeURIComponent("FTP-Prod")}/` +
        `${encodeURIComponent("101, 202/x")}`,
    );
  });

  it("getIncrementalItems defaults to startIndex=1&pageSize=10 and returns the page", async () => {
    const page = { items: [{ id: "1" }], totalCount: 1 };
    vi.mocked(client.get).mockResolvedValue(page);

    await expect(getIncrementalItems("SiteA", "FTP-Prod")).resolves.toBe(page);

    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.INCREMENTAL_LIST}${encodeURIComponent("SiteA")}/${encodeURIComponent("FTP-Prod")}` +
        "?startIndex=1&pageSize=10",
    );
  });

  it("getIncrementalItems honours explicit paging and maps null to an empty page", async () => {
    vi.mocked(client.get).mockResolvedValue(null);

    await expect(getIncrementalItems("SiteA", "FTP-Prod", 21, 25)).resolves.toEqual(
      {},
    );
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("?startIndex=21&pageSize=25"),
    );
  });

  it("getIncrementalRelatedItems uses the related-content list with paging", async () => {
    vi.mocked(client.get).mockResolvedValue({ items: [] });

    await getIncrementalRelatedItems("Site A", "FTP Prod", 5, 50);

    expect(client.get).toHaveBeenCalledWith(
      `${PATHS.INCREMENTAL_RELATED_LIST}${encodeURIComponent("Site A")}/${encodeURIComponent("FTP Prod")}` +
        "?startIndex=5&pageSize=50",
    );
  });

  it("removeIncrementalQueueItem DELETEs the encoded content id and resolves void", async () => {
    vi.mocked(client.del).mockResolvedValue(undefined);

    await expect(
      removeIncrementalQueueItem("SiteA", "FTP-Prod", "16777215/101"),
    ).resolves.toBeUndefined();

    expect(client.del).toHaveBeenCalledWith(
      `${PATHS.INCREMENTAL_LIST}${encodeURIComponent("SiteA")}/${encodeURIComponent("FTP-Prod")}/` +
        `${encodeURIComponent("16777215/101")}`,
    );
    expect(client.get).not.toHaveBeenCalled();
    expect(client.post).not.toHaveBeenCalled();
  });

  it("clearIncrementalQueue DELETEs the site/server queue root", async () => {
    vi.mocked(client.del).mockResolvedValue(undefined);

    await clearIncrementalQueue("SiteA", "FTP-Prod");

    expect(client.del).toHaveBeenCalledWith(
      `${PATHS.INCREMENTAL_LIST}${encodeURIComponent("SiteA")}/${encodeURIComponent("FTP-Prod")}`,
    );
  });

  it("approve/unapprove POST to the queue-item approve sub-paths", async () => {
    vi.mocked(client.post).mockResolvedValue(undefined);

    await approveIncrementalQueueItem("SiteA", "FTP-Prod", "9");
    await unapproveIncrementalQueueItem("SiteA", "FTP-Prod", "9");

    expect(client.post).toHaveBeenCalledTimes(2);
    expect(client.post).toHaveBeenNthCalledWith(
      1,
      `${PATHS.INCREMENTAL_LIST}SiteA/FTP-Prod/9/approve`,
    );
    expect(client.post).toHaveBeenNthCalledWith(
      2,
      `${PATHS.INCREMENTAL_LIST}SiteA/FTP-Prod/9/unapprove`,
    );
  });

  it("propagates GET and DELETE failures instead of swallowing them", async () => {
    const forbidden = { status: 403, statusText: "Forbidden" };
    vi.mocked(client.get).mockRejectedValueOnce(forbidden);
    await expect(publishSite("SiteA", "FTP-Prod")).rejects.toBe(forbidden);

    vi.mocked(client.del).mockRejectedValueOnce(forbidden);
    await expect(
      removeIncrementalQueueItem("SiteA", "FTP-Prod", "9"),
    ).rejects.toBe(forbidden);
  });
});
