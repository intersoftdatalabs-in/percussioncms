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
  DB_BINDING_PREFIX,
  isDbBindingVariable,
  selectDbTargetBindings,
} from "../../../main/ts/developer/templateDbTargets";

describe("isDbBindingVariable", () => {
  it("matches the $db. prefix", () => {
    expect(isDbBindingVariable("$db.database")).toBe(true);
    expect(isDbBindingVariable("$db.drivertype")).toBe(true);
    expect(isDbBindingVariable("$db.resource")).toBe(true);
    expect(isDbBindingVariable("$db.origin")).toBe(true);
    expect(isDbBindingVariable("$db.parent")).toBe(true);
  });

  it("matches case-insensitively", () => {
    expect(isDbBindingVariable("$DB.DATABASE")).toBe(true);
    expect(isDbBindingVariable("$Db.Resource")).toBe(true);
  });

  it("trims surrounding space before matching", () => {
    expect(isDbBindingVariable("  $db.database  ")).toBe(true);
  });

  it("rejects non-$db.* variables", () => {
    expect(isDbBindingVariable("$sys.template")).toBe(false);
    expect(isDbBindingVariable("$row")).toBe(false);
    expect(isDbBindingVariable("$x")).toBe(false);
    expect(isDbBindingVariable("$dbase")).toBe(false);
    expect(isDbBindingVariable("db.database")).toBe(false);
    expect(isDbBindingVariable("")).toBe(false);
  });

  it("rejects missing or non-string values", () => {
    expect(isDbBindingVariable(null)).toBe(false);
    expect(isDbBindingVariable(void 0)).toBe(false);
    expect(isDbBindingVariable(42)).toBe(false);
  });

  it("exposes the documented prefix", () => {
    expect(DB_BINDING_PREFIX).toBe("$db.");
  });
});

describe("selectDbTargetBindings", () => {
  it("returns exactly the $db.* rows in server order", () => {
    const rows = selectDbTargetBindings([
      { executionOrder: 1, variable: "$sys.template", expression: "t" },
      { executionOrder: 2, variable: "$db.database", expression: "pubdb" },
      { executionOrder: 3, variable: "$x", expression: "1" },
      { executionOrder: 4, variable: "$DB.RESOURCE", expression: "r" },
    ]);
    expect(rows.map((r) => r.variable)).toEqual(["$db.database", "$DB.RESOURCE"]);
  });

  it("returns an empty list when no $db.* bindings exist", () => {
    expect(
      selectDbTargetBindings([
        { executionOrder: 1, variable: "$x", expression: "1" },
      ]),
    ).toEqual([]);
  });

  it("returns an empty list for empty, null, or missing input", () => {
    expect(selectDbTargetBindings([])).toEqual([]);
    expect(selectDbTargetBindings(null)).toEqual([]);
    expect(selectDbTargetBindings(void 0)).toEqual([]);
  });
});
