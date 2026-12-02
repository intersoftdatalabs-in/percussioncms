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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compareTemplateVersions,
  getTemplateVersion,
  listTemplateVersions,
  restoreTemplateVersion,
} from "../../../../main/ts/api/developer/templateVersionsApi";

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function lastFetchUrl(): string {
  const mocked = global.fetch as unknown as { mock: { calls: unknown[][] } };
  return String(mocked.mock.calls[mocked.mock.calls.length - 1]?.[0] ?? "");
}

function lastFetchInit(): RequestInit {
  const mocked = global.fetch as unknown as { mock: { calls: unknown[][] } };
  return (mocked.mock.calls[mocked.mock.calls.length - 1]?.[1] ?? {}) as RequestInit;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("templateVersionsApi (#7570)", () => {
  it("listTemplateVersions GETs template-versions with templateId", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse([
        { templateId: 7, versionNumber: 1, actor: "Admin" },
        { templateId: 7, versionNumber: 2, actor: "Admin" },
      ]),
    );
    const list = await listTemplateVersions(7);
    expect(list).toHaveLength(2);
    expect(list[0]?.versionNumber).toBe(1);
    const url = lastFetchUrl();
    expect(url).toContain("template-versions");
    expect(url).toContain("templateId=7");
  });

  it("listTemplateVersions unwraps the live ArrayList envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        ArrayList: [
          { templateId: 7, versionNumber: 1, actor: "Admin" },
          { templateId: 7, versionNumber: 2, actor: "Admin" },
        ],
      }),
    );
    const list = await listTemplateVersions(7);
    expect(list).toHaveLength(2);
    expect(list[0]?.versionNumber).toBe(1);
    expect(list[1]?.versionNumber).toBe(2);
  });

  it("listTemplateVersions maps an empty ArrayList envelope to []", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ ArrayList: [] }),
    );
    await expect(listTemplateVersions(7)).resolves.toEqual([]);
  });

  it("listTemplateVersions wraps a single object as a one-element list", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ templateId: 7, versionNumber: 1 }),
    );
    const list = await listTemplateVersions(7);
    expect(list).toHaveLength(1);
    expect(list[0]?.versionNumber).toBe(1);
  });

  it("listTemplateVersions maps null to an empty list", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("null", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(listTemplateVersions(7)).resolves.toEqual([]);
  });

  it("getTemplateVersion unwraps the live PSTemplateVersion envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        PSTemplateVersion: { templateId: 7, versionNumber: 2, label: "L" },
      }),
    );
    const snapshot = await getTemplateVersion(7, 2);
    expect(snapshot.versionNumber).toBe(2);
    expect(lastFetchUrl()).toContain("template-versions/7/2");
  });

  it("getTemplateVersion still accepts a flat body", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ templateId: 7, versionNumber: 2, label: "L" }),
    );
    const snapshot = await getTemplateVersion(7, 2);
    expect(snapshot.versionNumber).toBe(2);
  });

  it("compareTemplateVersions unwraps the production envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        TemplateVersionComparison: {
          templateId: 7,
          fromRevision: 1,
          toRevision: 2,
          notes: ["label: 'A' -> 'B'"],
        },
      }),
    );
    const cmp = await compareTemplateVersions(7, 1, 2);
    expect(cmp.fromRevision).toBe(1);
    expect(cmp.toRevision).toBe(2);
    expect(cmp.notes).toEqual(["label: 'A' -> 'B'"]);
    const url = lastFetchUrl();
    expect(url).toContain("template-versions/7/compare");
    expect(url).toContain("from=1");
    expect(url).toContain("to=2");
  });

  it("compareTemplateVersions still accepts a flat body", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        templateId: 7,
        fromRevision: 1,
        toRevision: 2,
        notes: ["label: 'A' -> 'B'"],
      }),
    );
    const cmp = await compareTemplateVersions(7, 1, 2);
    expect(cmp.fromRevision).toBe(1);
    expect(cmp.toRevision).toBe(2);
    expect(cmp.notes).toEqual(["label: 'A' -> 'B'"]);
  });

  it("compareTemplateVersions maps a bare-string note to a one-element list", async () => {
    // Live JAXB shape: a single note collapses to a string (see #6477).
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        TemplateVersionComparison: {
          templateId: 7,
          fromRevision: 1,
          toRevision: 2,
          notes: "template text changed (0 chars -> 36 chars)",
        },
      }),
    );
    const cmp = await compareTemplateVersions(7, 1, 2);
    expect(cmp.notes).toEqual(["template text changed (0 chars -> 36 chars)"]);
  });

  it("compareTemplateVersions maps a missing notes array to []", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ templateId: 7, fromRevision: 1, toRevision: 1 }),
    );
    const cmp = await compareTemplateVersions(7, 1, 1);
    expect(cmp.notes).toEqual([]);
  });

  it("restoreTemplateVersion unwraps the live snapshot envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({
        PSTemplateVersion: { templateId: 7, versionNumber: 3 },
      }),
    );
    const snapshot = await restoreTemplateVersion(7, 1);
    expect(snapshot.versionNumber).toBe(3);
  });

  it("restoreTemplateVersion POSTs the wrapped revision body and returns the new head", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ templateId: 7, versionNumber: 3 }),
    );
    const snapshot = await restoreTemplateVersion(7, 1);
    expect(snapshot.versionNumber).toBe(3);
    expect(lastFetchUrl()).toContain("template-versions/7/restore");
    const init = lastFetchInit();
    expect(init.method).toBe("POST");
    // UNWRAP_ROOT_VALUE on the server requires the Jackson root envelope.
    expect(JSON.parse(String(init.body ?? ""))).toEqual({
      TemplateVersionRestoreRequest: { revision: 1 },
    });
  });
});
