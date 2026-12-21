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
import { parseSqlFunctionExpression } from "../../../main/ts/developer/pipelineFilterGroup";

describe("pipelineFilterGroup SQL function token edge cases (#8616)", () => {
  it("keeps commas, parentheses, doubled quotes, and empty strings inside one literal token", () => {
    expect(parseSqlFunctionExpression("COALESCE(name, 'a,b')")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["'a,b'"],
    });
    expect(parseSqlFunctionExpression("COALESCE(name, 'a''')")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["'a'''"],
    });
    expect(parseSqlFunctionExpression("COALESCE(name, '')")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["''"],
    });
    expect(parseSqlFunctionExpression("COALESCE(name, 'x)(y')")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["'x)(y'"],
    });
    expect(parseSqlFunctionExpression("COALESCE(name, 'a''b', 'c,d', NULL)")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["'a''b'", "'c,d'", "NULL"],
    });
  });

  it("matches NULL case-insensitively and rejects bad token shapes", () => {
    expect(parseSqlFunctionExpression("coalesce(name, null)")).toEqual({
      name: "COALESCE",
      column: "name",
      args: ["null"],
    });
    expect(parseSqlFunctionExpression("LOWER(name, )")).toBeNull();
    expect(parseSqlFunctionExpression("COALESCE(name, 'a,b', )")).toBeNull();
    expect(parseSqlFunctionExpression("COALESCE(name, 'unterminated)")).toBeNull();
    expect(parseSqlFunctionExpression("COALESCE(name, 'a''b)")).toBeNull();
    expect(parseSqlFunctionExpression("ROUND(amount, '2')")).toBeNull();
    expect(parseSqlFunctionExpression("ROUND(amount, 10)")).toEqual({
      name: "ROUND",
      column: "amount",
      args: ["10"],
    });
    expect(parseSqlFunctionExpression("ROUND(amount, -10)")).toEqual({
      name: "ROUND",
      column: "amount",
      args: ["-10"],
    });
    expect(parseSqlFunctionExpression("ROUND(amount, 11)")).toBeNull();
    expect(parseSqlFunctionExpression("ROUND(amount, -11)")).toBeNull();
  });

  it("trims tokens and enforces the COALESCE literal arity boundary", () => {
    expect(parseSqlFunctionExpression("  COALESCE ( name , 'x' )  ")).toBeNull();
    const eight = Array.from({ length: 8 }, (_, i) => `'v${i}'`);
    expect(parseSqlFunctionExpression(`COALESCE(name, ${eight.join(", ")})`)).toEqual({
      name: "COALESCE",
      column: "name",
      args: eight,
    });
    const nine = [...eight, "'v8'"];
    expect(parseSqlFunctionExpression(`COALESCE(name, ${nine.join(", ")})`)).toBeNull();
  });
});
