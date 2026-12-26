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
  fetchCurrentJobs,
  fetchCurrentJobsForSite,
  fetchLogDetails,
  fetchPublishingLogs,
  purgePublishingLogs,
} from "@/api/publishing/statusApi";

vi.mock("@/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
}));

describe("statusApi (#9198 direct behavioral tests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("fetchCurrentJobs GETs the current-status path and unwraps every wire shape", async () => {
    const jobs = [{ jobId: 1 }, { jobId: 2 }];

    // Bare array.
    vi.mocked(client.get).mockResolvedValueOnce(jobs);
    await expect(fetchCurrentJobs()).resolves.toBe(jobs);
    expect(client.get).toHaveBeenCalledWith(PATHS.PUBLISH_CURRENT_STATUS);

    // Wrapped roots, in the order the normalizer probes them.
    for (const key of ["SitePublishJob", "jobs", "items"] as const) {
      vi.mocked(client.get).mockResolvedValueOnce({ [key]: jobs });
      await expect(fetchCurrentJobs()).resolves.toBe(jobs);
    }

    // Single-object roots become a one-element list.
    vi.mocked(client.get).mockResolvedValueOnce({ SitePublishJob: jobs[0] });
    await expect(fetchCurrentJobs()).resolves.toEqual([jobs[0]]);
    vi.mocked(client.get).mockResolvedValueOnce({ job: jobs[0] });
    await expect(fetchCurrentJobs()).resolves.toEqual([jobs[0]]);
  });

  it("fetchCurrentJobs maps null, scalar, and unknown payloads to []", async () => {
    for (const payload of [null, undefined, "nope", 42, {}, { other: [] }]) {
      vi.mocked(client.get).mockResolvedValueOnce(payload);
      await expect(fetchCurrentJobs()).resolves.toEqual([]);
    }
  });

  it("fetchCurrentJobsForSite encodes the site id (number or string) in the path", async () => {
    vi.mocked(client.get).mockResolvedValue([{ jobId: 7 }]);

    await expect(fetchCurrentJobsForSite(42)).resolves.toEqual([{ jobId: 7 }]);
    expect(client.get).toHaveBeenLastCalledWith(
      `${PATHS.PUBLISH_CURRENT_STATUS}/42`,
    );

    vi.mocked(client.get).mockResolvedValueOnce([]);
    await fetchCurrentJobsForSite("My Site/S1");
    expect(client.get).toHaveBeenLastCalledWith(
      `${PATHS.PUBLISH_CURRENT_STATUS}/${encodeURIComponent("My Site/S1")}`,
    );
  });

  it("fetchPublishingLogs POSTs the DTO-wrapped body to logs/ and unwraps lists", async () => {
    const request = { siteId: 3, days: 7, showOnlyFailures: true };
    const logs = [{ jobId: 9 }];

    vi.mocked(client.post).mockResolvedValueOnce(logs);
    await expect(fetchPublishingLogs(request)).resolves.toBe(logs);
    expect(client.post).toHaveBeenCalledWith(`${PATHS.PUBLISH_LOGS}/`, {
      SitePublishLogRequest: { siteId: 3, days: 7, showOnlyFailures: true },
    });

    for (const key of ["SitePublishJob", "logs", "items"] as const) {
      vi.mocked(client.post).mockResolvedValueOnce({ [key]: logs });
      await expect(fetchPublishingLogs(request)).resolves.toBe(logs);
    }

    vi.mocked(client.post).mockResolvedValueOnce({ unrelated: true });
    await expect(fetchPublishingLogs(request)).resolves.toEqual([]);
    vi.mocked(client.post).mockResolvedValueOnce(null);
    await expect(fetchPublishingLogs(request)).resolves.toEqual([]);
  });

  it("fetchLogDetails POSTs a numeric jobid body for string and number ids", async () => {
    vi.mocked(client.post).mockResolvedValue({ details: [] });

    await expect(fetchLogDetails("123")).resolves.toEqual({ details: [] });
    expect(client.post).toHaveBeenCalledWith(PATHS.PUBLISH_LOGS_DETAILS, {
      SitePublishLogDetailsRequest: { jobid: 123 },
    });

    await fetchLogDetails(7);
    expect(client.post).toHaveBeenLastCalledWith(PATHS.PUBLISH_LOGS_DETAILS, {
      SitePublishLogDetailsRequest: { jobid: 7 },
    });
  });

  it("fetchLogDetails refuses a non-numeric job id before any request", async () => {
    await expect(fetchLogDetails("not-a-job")).rejects.toThrow(
      /Invalid publish job id/,
    );
    expect(client.post).not.toHaveBeenCalled();
  });

  it("purgePublishingLogs POSTs numeric jobids and accepts an empty selection", async () => {
    vi.mocked(client.post).mockResolvedValue({ purged: 2 });

    await expect(purgePublishingLogs(["1", 2])).resolves.toEqual({ purged: 2 });
    expect(client.post).toHaveBeenCalledWith(PATHS.PUBLISH_PURGE, {
      SitePublishPurgeRequest: { jobids: [1, 2] },
    });

    await purgePublishingLogs([]);
    expect(client.post).toHaveBeenLastCalledWith(PATHS.PUBLISH_PURGE, {
      SitePublishPurgeRequest: { jobids: [] },
    });
  });

  it("purgePublishingLogs refuses a non-numeric id before any request", async () => {
    await expect(purgePublishingLogs([1, "bogus"])).rejects.toThrow(
      /Invalid publish job id/,
    );
    expect(client.post).not.toHaveBeenCalled();
  });

  it("propagates GET and POST failures to the caller", async () => {
    const failure = new Error("pubstatus down");
    vi.mocked(client.get).mockRejectedValueOnce(failure);
    await expect(fetchCurrentJobs()).rejects.toBe(failure);

    vi.mocked(client.post).mockRejectedValueOnce(failure);
    await expect(fetchPublishingLogs({})).rejects.toBe(failure);
  });
});
