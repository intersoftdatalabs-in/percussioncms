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
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  clientMapperRowError,
  mapperTransformArgsError,
} from "../../../main/ts/developer/pipelineMapperValidation";

/**
 * Characterization tests for the mapper-row validation extracted from
 * PipelineDetailPanel (#8703): pins the pre-refactor inline transform arity
 * rules and row checks.
 */

const ARGS_ERROR = DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;

describe("mapperTransformArgsError", () => {
  it.each([
    "",
    "identity",
    "upper",
    "lower",
    "trim",
    "title",
    "slug",
    "length",
  ])("zero-arg transform %j accepts no args and rejects any arg", (transform) => {
    expect(mapperTransformArgsError(transform, [])).toBeNull();
    expect(mapperTransformArgsError(transform, ["x"])).toBe(ARGS_ERROR);
  });

  it("normalizes transform names by trimming and lower-casing", () => {
    expect(mapperTransformArgsError("  UPPER ", [])).toBeNull();
    expect(mapperTransformArgsError(" Upper ", ["x"])).toBe(ARGS_ERROR);
    expect(mapperTransformArgsError(" PrEfIx ", ["x"])).toBeNull();
  });

  it.each(["default", "prefix", "suffix"])(
    "one-arg transform %j requires exactly one arg",
    (transform) => {
      expect(mapperTransformArgsError(transform, [])).toBe(ARGS_ERROR);
      expect(mapperTransformArgsError(transform, ["a"])).toBeNull();
      expect(mapperTransformArgsError(transform, ["a", "b"])).toBe(ARGS_ERROR);
    },
  );

  it("replace requires two args and a non-blank first arg", () => {
    expect(mapperTransformArgsError("replace", ["a", "b"])).toBeNull();
    expect(mapperTransformArgsError("replace", ["a"])).toBe(ARGS_ERROR);
    expect(mapperTransformArgsError("replace", [])).toBe(ARGS_ERROR);
    expect(mapperTransformArgsError("replace", ["a", "b", "c"])).toBe(ARGS_ERROR);
    expect(mapperTransformArgsError("replace", ["", "b"])).toBe(ARGS_ERROR);
    expect(mapperTransformArgsError("replace", ["   ", "b"])).toBe(ARGS_ERROR);
  });

  it.each(["coalesce", "concat"])(
    "%j accepts one through eight args",
    (transform) => {
      expect(mapperTransformArgsError(transform, [])).toBe(ARGS_ERROR);
      expect(mapperTransformArgsError(transform, ["a"])).toBeNull();
      expect(mapperTransformArgsError(transform, ["1", "2", "3", "4", "5", "6", "7", "8"])).toBeNull();
      expect(
        mapperTransformArgsError(transform, ["1", "2", "3", "4", "5", "6", "7", "8", "9"]),
      ).toBe(ARGS_ERROR);
    },
  );

  it.each(["multiply", "add"])(
    "%j accepts two through eight args",
    (transform) => {
      expect(mapperTransformArgsError(transform, [])).toBe(ARGS_ERROR);
      expect(mapperTransformArgsError(transform, ["a"])).toBe(ARGS_ERROR);
      expect(mapperTransformArgsError(transform, ["a", "b"])).toBeNull();
      expect(mapperTransformArgsError(transform, ["1", "2", "3", "4", "5", "6", "7", "8"])).toBeNull();
      expect(
        mapperTransformArgsError(transform, ["1", "2", "3", "4", "5", "6", "7", "8", "9"]),
      ).toBe(ARGS_ERROR);
    },
  );

  it.each(["subtract", "divide"])(
    "%j requires exactly two args",
    (transform) => {
      expect(mapperTransformArgsError(transform, [])).toBe(ARGS_ERROR);
      expect(mapperTransformArgsError(transform, ["a"])).toBe(ARGS_ERROR);
      expect(mapperTransformArgsError(transform, ["a", "b"])).toBeNull();
      expect(mapperTransformArgsError(transform, ["a", "b", "c"])).toBe(ARGS_ERROR);
    },
  );

  it("passes unknown transform names (custom UDFs are validated server-side)", () => {
    expect(mapperTransformArgsError("dateadjust", [])).toBeNull();
    expect(mapperTransformArgsError("dateadjust", ["param:offset"])).toBeNull();
    // A missing transform name normalizes to the empty zero-arg rule.
    expect(mapperTransformArgsError(null, [])).toBeNull();
    expect(mapperTransformArgsError(null, ["anything"])).toBe(ARGS_ERROR);
  });
});

describe("clientMapperRowError", () => {
  it("treats an empty row list as an explicit clear", () => {
    expect(clientMapperRowError([])).toBeNull();
  });

  it("requires a document field and backend on every row", () => {
    expect(clientMapperRowError([{ documentField: "a", backend: "b" }])).toBeNull();
    expect(clientMapperRowError([{ documentField: " ", backend: "b" }])).toBe(
      DEV_MSG.PIPE_MAPPER_ROW_REQUIRED,
    );
    expect(clientMapperRowError([{ documentField: "a", backend: "" }])).toBe(
      DEV_MSG.PIPE_MAPPER_ROW_REQUIRED,
    );
  });

  it("uses empty args when transformArgs is missing or not an array", () => {
    expect(
      clientMapperRowError([{ documentField: "a", backend: "b", transform: "upper" }]),
    ).toBeNull();
    expect(
      clientMapperRowError([{ documentField: "a", backend: "b", transform: "prefix" }]),
    ).toBe(ARGS_ERROR);
    expect(
      clientMapperRowError([
        {
          documentField: "a",
          backend: "b",
          transform: "upper",
          transformArgs: undefined,
        },
      ]),
    ).toBeNull();
  });

  it("returns the first failing row's error in row order", () => {
    expect(
      clientMapperRowError([
        { documentField: "a", backend: "b", transform: "prefix", transformArgs: ["pre"] },
        { documentField: " ", backend: "missing-field" },
        { documentField: "c", backend: "d", transform: "upper", transformArgs: ["x"] },
      ]),
    ).toBe(DEV_MSG.PIPE_MAPPER_ROW_REQUIRED);
    expect(
      clientMapperRowError([
        { documentField: "a", backend: "b", transform: "upper", transformArgs: ["x"] },
        { documentField: "c", backend: "d", transform: "prefix" },
      ]),
    ).toBe(ARGS_ERROR);
  });

  it("passes registered UDF names with arbitrary args", () => {
    expect(
      clientMapperRowError([
        {
          documentField: "sku",
          backend: "sku",
          transform: "dateadjust",
          transformArgs: ["param:offset"],
        },
      ]),
    ).toBeNull();
  });
});
