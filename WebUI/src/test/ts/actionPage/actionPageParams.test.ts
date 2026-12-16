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

import { describe, expect, it } from "vitest";
import {
  buildActionPagePath,
  buildActionPageUrl,
  parseActionPageParams,
} from "@/actionPage/actionPageParams";

describe("parseActionPageParams", () => {
  it("parses the servlet query contract", () => {
    const params = parseActionPageParams(
      new URLSearchParams(
        "entry=actionpage&contentId=42&folderId=10&siteId=7&title=My+Item&returnUrl=%2Fx",
      ),
    );

    expect(params.contentId).toBe(42);
    expect(params.folderId).toBe(10);
    expect(params.siteId).toBe(7);
    expect(params.title).toBe("My Item");
    expect(params.returnUrl).toBe("/x");
    expect(params.choose).toBe(false);
    expect(params.noAccess).toBe(false);
  });

  it("parses chooser and no-access markers", () => {
    const params = parseActionPageParams(
      new URLSearchParams("contentId=42&choose=true&noAccess=true"),
    );

    expect(params.choose).toBe(true);
    expect(params.noAccess).toBe(true);
  });

  it("rejects non-positive or non-numeric ids", () => {
    const params = parseActionPageParams(
      new URLSearchParams("contentId=abc&folderId=0&siteId=-3"),
    );

    expect(params.contentId).toBeNull();
    expect(params.folderId).toBeNull();
    expect(params.siteId).toBeNull();
  });

  it("only treats the literal true as a marker", () => {
    const params = parseActionPageParams(
      new URLSearchParams("contentId=42&choose=1&noAccess=yes"),
    );

    expect(params.choose).toBe(false);
    expect(params.noAccess).toBe(false);
  });
});

describe("buildActionPageUrl", () => {
  it("builds a query-contract URL with context", () => {
    expect(buildActionPageUrl(42, 10, 7)).toBe(
      "/cm/app/spa.jsp?entry=actionpage&contentId=42&folderId=10&siteId=7",
    );
  });

  it("omits absent context", () => {
    expect(buildActionPageUrl(42)).toBe(
      "/cm/app/spa.jsp?entry=actionpage&contentId=42",
    );
  });
});

describe("buildActionPagePath", () => {
  it("builds a client route path with context", () => {
    expect(buildActionPagePath(42, 10, 7)).toBe(
      "/actionpage?contentId=42&folderId=10&siteId=7",
    );
  });

  it("carries chooser and no-access markers", () => {
    expect(buildActionPagePath(42, null, null, { choose: true })).toBe(
      "/actionpage?contentId=42&choose=true",
    );
    expect(buildActionPagePath(42, null, null, { noAccess: true })).toBe(
      "/actionpage?contentId=42&noAccess=true",
    );
  });
});
