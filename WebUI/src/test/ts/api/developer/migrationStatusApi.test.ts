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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getMigrationStatus,
  toNonNegativeCount,
  unwrapMigrationStatus,
} from "../../../../main/ts/api/developer/migrationStatusApi";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function lastFetchUrl(): string {
  const mocked = global.fetch as unknown as { mock: { calls: unknown[][] } };
  return String(mocked.mock.calls[mocked.mock.calls.length - 1]?.[0] ?? "");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("migrationStatusApi (#7632)", () => {
  it("GETs the operator migration status path", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        LegacyDefinitionXmlStatus: {
          detectionRan: true,
          clean: true,
          legacyFileCount: 0,
          malformedFileCount: 0,
        },
      }),
    );
    const status = await getMigrationStatus();
    expect(status.detectionRan).toBe(true);
    expect(status.clean).toBe(true);
    expect(lastFetchUrl()).toContain(
      "migration/legacy-definition-xml/status",
    );
  });

  it("unwraps the live LegacyDefinitionXmlStatus envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        LegacyDefinitionXmlStatus: {
          detectionRan: true,
          detectionSource: "LAST_POLL",
          clean: false,
          legacyFileCount: 3,
          malformedFileCount: 1,
          widgetCount: 2,
          pageCount: 1,
          gadgetCount: 0,
          otherXmlCount: 4,
          guidanceDocIds: ["admin-legacy-definition-xml-upgrade-path"],
          summary: "3 legacy, 1 malformed",
          findingsTruncated: false,
        },
      }),
    );
    const status = await getMigrationStatus();
    expect(status.detectionSource).toBe("LAST_POLL");
    expect(status.legacyFileCount).toBe(3);
    expect(status.malformedFileCount).toBe(1);
    expect(status.widgetCount).toBe(2);
    expect(status.guidanceDocIds).toEqual([
      "admin-legacy-definition-xml-upgrade-path",
    ]);
    expect(status.summary).toBe("3 legacy, 1 malformed");
  });

  it("propagates the stale failed-rescan flag (#7638)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        LegacyDefinitionXmlStatus: {
          detectionRan: true,
          detectionSource: "ON_DEMAND",
          stale: true,
          clean: false,
          legacyFileCount: 2,
          malformedFileCount: 0,
        },
      }),
    );
    const status = await getMigrationStatus();
    expect(status.stale).toBe(true);
    expect(status.detectionSource).toBe("ON_DEMAND");
  });

  it("defaults a missing stale flag to false (#7638)", () => {
    expect(unwrapMigrationStatus({ detectionRan: true }).stale).toBe(false);
  });

  it("still accepts a flat body", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        detectionRan: true,
        clean: false,
        legacyFileCount: 2,
        malformedFileCount: 0,
      }),
    );
    const status = await getMigrationStatus();
    expect(status.detectionRan).toBe(true);
    expect(status.legacyFileCount).toBe(2);
  });

  it("defaults a missing detection to not-ran with zero counts", () => {
    const status = unwrapMigrationStatus({});
    expect(status.detectionRan).toBe(false);
    expect(status.clean).toBe(false);
    expect(status.legacyFileCount).toBe(0);
    expect(status.guidanceDocIds).toEqual([]);
  });

  it("coerces garbage counts to zero", () => {
    expect(toNonNegativeCount(-4)).toBe(0);
    expect(toNonNegativeCount(Number.NaN)).toBe(0);
    expect(toNonNegativeCount("abc")).toBe(0);
    expect(toNonNegativeCount(undefined)).toBe(0);
    expect(toNonNegativeCount(2.7)).toBe(2);
  });

  it("propagates a 403 ApiError so the banner can fall back (#7632)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ message: "Admin role required" }, 403),
    );
    await expect(getMigrationStatus()).rejects.toMatchObject({ status: 403 });
  });
});
