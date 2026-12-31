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
  buildRestoreRevisionId,
  currentRevisionId,
  fetchItemRevisionCompare,
  fetchItemRevisions,
  restoreItemRevision,
  unwrapItemRevisionCompare,
  unwrapRevisionsSummary,
} from "../../../../main/ts/api/contentExplorer/itemRevisionsApi";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("itemRevisionsApi", () => {
  it("buildRestoreRevisionId replaces the GUID revision segment", () => {
    expect(buildRestoreRevisionId("1-101-708", 3)).toBe("3-101-708");
    expect(buildRestoreRevisionId("42", 3)).toBe("3-101-42");
  });

  it("unwraps a single Revision object as a one-element list", () => {
    const summary = unwrapRevisionsSummary({
      RevisionsSummary: {
        restorable: true,
        revisions: {
          revId: 1,
          lastModifiedDate: "d",
          lastModifier: "u",
          status: "Draft",
        },
        comments: {
          comment: "c",
          commenter: "u",
          commentType: "Approve",
          commentDate: "d",
        },
      },
    });
    expect(summary.revisions).toHaveLength(1);
    expect(summary.revisions[0]?.revId).toBe(1);
    expect(summary.comments).toHaveLength(1);
    expect(summary.comments[0]?.comment).toBe("c");
  });

  it("treats missing revisions and comments as empty lists", () => {
    const summary = unwrapRevisionsSummary({ restorable: false });
    expect(summary.revisions).toEqual([]);
    expect(summary.comments).toEqual([]);
  });

  it("unwraps RevisionsSummary envelope", () => {
    const summary = unwrapRevisionsSummary({
      RevisionsSummary: {
        restorable: true,
        revisions: [
          {
            revId: 2,
            lastModifiedDate: "d",
            lastModifier: "u",
            status: "Live",
          },
        ],
        comments: [
          {
            comment: "c",
            commenter: "u",
            commentType: "Approve",
            commentDate: "d",
          },
        ],
      },
    });
    expect(summary.restorable).toBe(true);
    expect(summary.currentRevision).toBe(0);
    expect(summary.revisions).toHaveLength(1);
    expect(summary.comments[0]?.comment).toBe("c");
  });

  it("keeps a restored older revision as current when a higher number remains", () => {
    const summary = unwrapRevisionsSummary({
      RevisionsSummary: {
        restorable: true,
        currentRevision: 1,
        revisions: [
          { revId: 1, lastModifiedDate: "d", lastModifier: "u", status: "Quick Edit" },
          { revId: 3, lastModifiedDate: "d", lastModifier: "u", status: "Live" },
        ],
        comments: [],
      },
    });
    expect(summary.currentRevision).toBe(1);
    expect(currentRevisionId(summary)).toBe(1);
    expect(
      currentRevisionId({
        restorable: true,
        revisions: summary.revisions,
        comments: [],
      }),
    ).toBe(3);
  });

  it("parses the published revision and defaults it to zero", () => {
    const published = unwrapRevisionsSummary({
      RevisionsSummary: {
        restorable: true,
        currentRevision: 3,
        publishedRevision: 2,
        revisions: [
          { revId: 2, lastModifiedDate: "d", lastModifier: "u", status: "Live" },
          { revId: 3, lastModifiedDate: "d", lastModifier: "u", status: "Draft" },
        ],
        comments: [],
      },
    });
    expect(published.publishedRevision).toBe(2);
    expect(unwrapRevisionsSummary({ restorable: false }).publishedRevision).toBe(0);
    expect(unwrapRevisionsSummary(null).publishedRevision).toBe(0);
  });

  it("fetchItemRevisions GETs the revisions path", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          restorable: false,
          revisions: [],
          comments: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const summary = await fetchItemRevisions("1-101-42");
    expect(summary.restorable).toBe(false);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "itemmanagement/item/revisions/1-101-42",
    );
  });

  it("restoreItemRevision GETs the revision-encoded GUID", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await restoreItemRevision("1-101-42", 2);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "itemmanagement/item/restoreRevision/2-101-42",
    );
  });

  it("unwraps a JAXB-wrapped compare payload", () => {
    const cmp = unwrapItemRevisionCompare({
      ItemRevisionCompare: {
        itemId: "1-101-42",
        rev1: 1,
        rev2: 2,
        fields: {
          ItemRevisionFieldDiff: {
            name: "sys_title",
            leftValue: "a",
            rightValue: "b",
            changed: true,
          },
        },
      },
    });
    expect(cmp.rev1).toBe(1);
    expect(cmp.rev2).toBe(2);
    expect(cmp.fields).toHaveLength(1);
    expect(cmp.fields[0]?.name).toBe("sys_title");
    expect(cmp.fields[0]?.changed).toBe(true);
  });

  it("does not treat the string false as a changed field", () => {
    const cmp = unwrapItemRevisionCompare({
      fields: [{ name: "sys_title", leftValue: "a", rightValue: "a", changed: "false" }],
    });
    expect(cmp.fields[0]?.changed).toBe(false);
  });

  it("fetchItemRevisionCompare GETs compare/{id}/{rev1}/{rev2}", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          itemId: "1-101-42",
          rev1: 1,
          rev2: 2,
          fields: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const cmp = await fetchItemRevisionCompare("1-101-42", 1, 2);
    expect(cmp.rev2).toBe(2);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "itemmanagement/item/compare/1-101-42/1/2",
    );
  });

  it("drops a blank comment object so empty history is not a fake row (#5245)", () => {
    const summary = unwrapRevisionsSummary({
      RevisionsSummary: {
        restorable: false,
        revisions: [],
        comments: {
          Comment: {
            comment: " ",
            commenter: "",
            commentType: "",
            commentDate: "",
          },
        },
      },
    });
    expect(summary.comments).toEqual([]);
  });

  it("keeps a comment that has a date even when the text is empty (#5245)", () => {
    const summary = unwrapRevisionsSummary({
      comments: [
        {
          comment: "",
          commenter: "Admin",
          commentType: "CheckIn",
          commentDate: "2026-04-01",
        },
      ],
    });
    expect(summary.comments).toHaveLength(1);
    expect(summary.comments[0]?.commenter).toBe("Admin");
    expect(summary.comments[0]?.commentDate).toBe("2026-04-01");
  });

  it.each([403, 404])(
    "fetchItemRevisions HTTP %s is not an empty audit trail (#5245)",
    async (status) => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "No workflow comments are recorded for this item",
          }),
          {
            status,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );
      await expect(fetchItemRevisions("42")).rejects.toMatchObject({ status });
    },
  );
});
