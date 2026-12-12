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
  getDbBindingExpression,
  isDbBindingVariable,
  nextDbChildVariable,
  removeDbTargetBinding,
  selectDbTargetBindings,
  upsertDbTargetBinding,
} from "../../../main/ts/developer/templateDbTargets";
import type { TemplateBindingSummary } from "../../../main/ts/api/developer/types";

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

describe("editable DB target binding helpers", () => {
  const mkRow = (
    executionOrder: number,
    variable: string,
    expression: string,
  ): TemplateBindingSummary => ({ executionOrder, variable, expression });

  it("reads standard DB binding expression case-insensitively", () => {
    const rows = [mkRow(1, "$DB.DATABASE", "rxdefault")];
    expect(getDbBindingExpression(rows, "$db.database")).toBe("rxdefault");
    expect(getDbBindingExpression(rows, "$db.parent")).toBe("");
  });

  it("computes the next $db.child[N] variable", () => {
    expect(nextDbChildVariable([])).toBe("$db.child[0]");
    expect(nextDbChildVariable([mkRow(1, "$db.child[0]", "T1"), mkRow(2, "$db.child[2]", "T2")])).toBe(
      "$db.child[3]",
    );
  });

  it("upserts existing or appends new DB binding and removes by variable", () => {
    const base = [mkRow(1, "$sys.template", "x"), mkRow(2, "$db.parent", "RXS_CT_PAGE")];
    const updated = upsertDbTargetBinding(base, "$DB.PARENT", "RXS_CT_ARTICLE", mkRow);
    expect(updated).toHaveLength(2);
    expect(updated[1].expression).toBe("RXS_CT_ARTICLE");

    const added = upsertDbTargetBinding(updated, "$db.child[0]", "RXS_CT_CHILD", mkRow);
    expect(added).toHaveLength(3);
    expect(added[2]).toEqual({ executionOrder: 3, variable: "$db.child[0]", expression: "RXS_CT_CHILD" });

    const removed = removeDbTargetBinding(added, "$db.child[0]");
    expect(removed).toHaveLength(2);
    expect(removed.map((r) => r.variable)).toEqual(["$sys.template", "$db.parent"]);
  });

  it("renumbers surviving $db.child[n] and paired $child[n] (with column suffixes) contiguously when removing an earlier child", () => {
    const base = [
      mkRow(1, "$db.parent", "RXS_PARENT"),
      mkRow(2, "$db.child[0]", "RXS_CHILD_0"),
      mkRow(3, "$child[0].CONTENTID[0]", "$row.child0"),
      mkRow(4, "$db.child[1]", "RXS_CHILD_1"),
      mkRow(5, "$child[1].CONTENTID[0]", "$row.child1"),
      mkRow(6, "$db.child[2]", "RXS_CHILD_2"),
    ];
    const removed = removeDbTargetBinding(base, "$db.child[0]");
    expect(removed.map((r) => [r.variable, r.expression])).toEqual([
      ["$db.parent", "RXS_PARENT"],
      ["$db.child[0]", "RXS_CHILD_1"],
      ["$child[0].CONTENTID[0]", "$row.child1"],
      ["$db.child[1]", "RXS_CHILD_2"],
    ]);
  });
});
