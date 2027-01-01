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
  filterPrincipalNames,
  principalDirectorySegment,
  principalDirectoryUrl,
  unwrapPrincipalNames,
} from "../../../../main/ts/api/contentExplorer/principalDirectoryApi";

/**
 * Folder-security principal directory (#9848, parent #4530): the USER
 * endpoint returns a string list, the ROLE endpoint a {@code RoleList}
 * of {@code {name}} objects and ignores the pattern server-side — the
 * unwrap + client filter must handle both wire shapes honestly.
 */
describe("principalDirectoryApi", () => {
  it("builds the all-match segment and list URLs per type", () => {
    // Jetty rejects %25 path segments (400 Ambiguous URI path encoding,
    // #9848 live probe); "*" is the server's all-match filter segment.
    expect(principalDirectorySegment()).toBe("*");
    expect(principalDirectoryUrl("USER")).toContain("/users/list/*");
    expect(principalDirectoryUrl("ROLE")).toContain("/roles/list/*");
  });

  it("unwraps the live ArrayList-wrapped users payload (#9848 codex r7)", () => {
    expect(unwrapPrincipalNames({ ArrayList: ["Admin", "Contributor"] })).toEqual([
      "Admin",
      "Contributor",
    ]);
  });

  it("unwraps the live RoleList array payload with member users", () => {
    const payload = {
      RoleList: [
        { name: "Admin", users: ["Admin", "admin1"] },
        { name: "QA", users: ["qa1"] },
      ],
    };
    expect(unwrapPrincipalNames(payload)).toEqual(["Admin", "QA"]);
  });

  it("unwraps a bare user-name array", () => {
    expect(unwrapPrincipalNames(["Admin", " editor ", "Admin"])).toEqual([
      "Admin",
      "editor",
    ]);
  });

  it("unwraps RoleList Role objects (CXF WRAP_ROOT shape)", () => {
    const payload = {
      RoleList: { Role: [{ name: "Admin" }, { name: "Designer" }] },
    };
    expect(unwrapPrincipalNames(payload)).toEqual(["Admin", "Designer"]);
  });

  it("extracts role names from realistic Role objects carrying member users (#9848 codex r3)", () => {
    const payload = {
      RoleList: {
        Role: [
          { name: "Admin", users: ["bob", "carol"] },
          { name: "Designer", users: [] },
        ],
      },
    };
    expect(unwrapPrincipalNames(payload)).toEqual(["Admin", "Designer"]);
  });

  it("unwraps single-item and string-wrapper envelopes", () => {
    expect(unwrapPrincipalNames({ RoleList: { Role: { name: "Admin" } } })).toEqual([
      "Admin",
    ]);
    expect(unwrapPrincipalNames({ string: ["Admin"] })).toEqual(["Admin"]);
    expect(unwrapPrincipalNames("Admin")).toEqual(["Admin"]);
  });

  it("error/empty bodies yield no invented names", () => {
    expect(unwrapPrincipalNames({ message: "boom" })).toEqual([]);
    expect(unwrapPrincipalNames(null)).toEqual([]);
    expect(unwrapPrincipalNames(undefined)).toEqual([]);
    expect(unwrapPrincipalNames({})).toEqual([]);
  });

  it("client filter narrows the pattern-ignoring roles list, prefix first", () => {
    const all = ["Designer", "SysAdmin", "Admin", "Editor"];
    expect(filterPrincipalNames(all, "adm")).toEqual(["Admin", "SysAdmin"]);
    expect(filterPrincipalNames(all, "zzz")).toEqual([]);
    expect(filterPrincipalNames(all, "")).toEqual(all);
  });
});
