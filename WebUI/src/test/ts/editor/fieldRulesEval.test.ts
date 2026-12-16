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
  evaluateConditional,
  evaluateConditionals,
  evaluateFieldRuleList,
  isFieldReadOnly,
  isFieldVisible,
} from "../../../main/ts/editor/fieldRulesEval";
import type { ContentTypeFieldRuleExpressions } from "../../../main/ts/api/developer/contentTypeFieldRules";

describe("field rule evaluation (#8341)", () => {
  it("evaluates the conditional operator family", () => {
    const values = { sys_workflowid: "5", title: "Hello World", tags: "b" };
    expect(
      evaluateConditional({ variable: "sys_workflowid", operator: "=", value: "5" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "sys_workflowid", operator: "<>", value: "6" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "sys_workflowid", operator: ">", value: "4" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "sys_workflowid", operator: "<=", value: "5" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "title", operator: "LIKE", value: "hello%" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "tags", operator: "IN", value: "b,c" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "tags", operator: "NOT IN", value: "z" }, values),
    ).toBe(true);
    // LIKE wildcards span newlines in multiline text values.
    expect(
      evaluateConditional(
        { variable: "body", operator: "LIKE", value: "first%second" },
        { body: "first\nsecond" },
      ),
    ).toBe(true);
    // Parenthesized lists with outer whitespace still match.
    expect(
      evaluateConditional(
        { variable: "tags", operator: "IN", value: " (a, b) " },
        values,
      ),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "missing", operator: "IS NULL", value: "" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "title", operator: "IS NOT NULL", value: "" }, values),
    ).toBe(true);
    expect(
      evaluateConditional(
        { variable: "sys_workflowid", operator: "BETWEEN", value: "1,10" },
        values,
      ),
    ).toBe(true);
    expect(
      evaluateConditional(
        { variable: "sys_workflowid", operator: "NOT BETWEEN", value: "6,10" },
        values,
      ),
    ).toBe(true);
    // A numeric constant on the left is its own literal (`1 = 1`).
    expect(
      evaluateConditional({ variable: "1", operator: "=", value: "1" }, values),
    ).toBe(true);
    expect(
      evaluateConditional({ variable: "1", operator: "=", value: "2" }, values),
    ).toBe(false);
    // Prototype names are not field values.
    expect(
      evaluateConditional({ variable: "toString", operator: "=", value: "" }, values),
    ).toBe(true);
  });

  it("binds AND tighter than OR inside one rule", () => {
    const values = { a: "1", b: "2", c: "3" };
    // a=1 OR (b=2 AND c=9) => true from the OR group.
    expect(
      evaluateConditionals(
        [
          { variable: "a", operator: "=", value: "1", booleanOperator: "OR" },
          { variable: "b", operator: "=", value: "2", booleanOperator: "AND" },
          { variable: "c", operator: "=", value: "9" },
        ],
        values,
      ),
    ).toBe(true);
    // a=9 OR (b=9 AND c=3) => false.
    expect(
      evaluateConditionals(
        [
          { variable: "a", operator: "=", value: "9", booleanOperator: "OR" },
          { variable: "b", operator: "=", value: "9", booleanOperator: "AND" },
          { variable: "c", operator: "=", value: "3" },
        ],
        values,
      ),
    ).toBe(false);
  });

  it("treats an extension rule as unknown instead of false", () => {
    const values = { a: "1" };
    expect(
      evaluateFieldRuleList([{ type: "extension", extension: "x/y" }], values),
    ).toBeUndefined();
    // Unknown keeps a field visible and editable.
    const rules: ContentTypeFieldRuleExpressions = {
      visibility: [{ type: "extension", extension: "x/y" }],
      readOnlyRules: [{ type: "extension", extension: "x/y" }],
    };
    expect(isFieldVisible(rules, values)).toBe(true);
    expect(isFieldReadOnly(rules, values)).toBe(false);
  });

  it("empty lists mean visible and editable", () => {
    expect(isFieldVisible(undefined, {})).toBe(true);
    expect(isFieldReadOnly(undefined, {})).toBe(false);
    expect(isFieldVisible({ visibility: [] }, {})).toBe(true);
    expect(isFieldReadOnly({ readOnlyRules: [] }, {})).toBe(false);
  });

  it("applies visibility and read-only matches", () => {
    const rules: ContentTypeFieldRuleExpressions = {
      visibility: [
        {
          type: "conditional",
          conditionals: [{ variable: "status", operator: "=", value: "draft" }],
        },
      ],
      readOnlyRules: [
        {
          type: "conditional",
          conditionals: [{ variable: "status", operator: "=", value: "published" }],
        },
      ],
    };
    expect(isFieldVisible(rules, { status: "draft" })).toBe(true);
    expect(isFieldVisible(rules, { status: "published" })).toBe(false);
    expect(isFieldReadOnly(rules, { status: "published" })).toBe(true);
    expect(isFieldReadOnly(rules, { status: "draft" })).toBe(false);
  });
});
