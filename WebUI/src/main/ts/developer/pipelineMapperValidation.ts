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

import type { PipelineMapperEntry } from "../api/developer/types";
import { DEV_MSG } from "./messages";

/**
 * Mapper-row client validation (#8703, extracted from `PipelineDetailPanel` to
 * decompose `clientMapperRowError`'s cognitive complexity). Every expectation
 * preserves the inline MAP-04 argument-shape checks byte for byte.
 */

type TransformArgValidator = (args: readonly string[]) => boolean;

const zeroArgs: TransformArgValidator = (args) => args.length === 0;
const oneArg: TransformArgValidator = (args) => args.length === 1;
const twoArgs: TransformArgValidator = (args) => args.length === 2;
const oneToEightArgs: TransformArgValidator = (args) => args.length >= 1 && args.length <= 8;
const twoToEightArgs: TransformArgValidator = (args) => args.length >= 2 && args.length <= 8;
const replaceArgs: TransformArgValidator = (args) =>
  args.length === 2 && !!(args[0] || "").trim();

/**
 * Built-in transform argument-arity rules. Transform names are lower-cased and
 * trimmed before lookup; any unlisted name is a registered custom UDF validated
 * against the server registry at save time.
 */
const TRANSFORM_ARG_RULES = new Map<string, TransformArgValidator>([
  ["", zeroArgs],
  ["identity", zeroArgs],
  ["upper", zeroArgs],
  ["lower", zeroArgs],
  ["trim", zeroArgs],
  ["title", zeroArgs],
  ["slug", zeroArgs],
  ["length", zeroArgs],
  ["default", oneArg],
  ["prefix", oneArg],
  ["suffix", oneArg],
  ["replace", replaceArgs],
  ["coalesce", oneToEightArgs],
  ["concat", oneToEightArgs],
  ["multiply", twoToEightArgs],
  ["add", twoToEightArgs],
  ["subtract", twoArgs],
  ["divide", twoArgs],
]);

/**
 * Validate one mapper row's transform argument shape. Returns the shared
 * transform-args error when the arity is invalid and null otherwise (including
 * for custom UDF names, which are validated server-side).
 */
export function mapperTransformArgsError(
  transformRaw: string | null | undefined,
  args: readonly string[],
): string | null {
  const transform = (transformRaw || "").trim().toLowerCase();
  const validator = TRANSFORM_ARG_RULES.get(transform);
  if (!validator) return null;
  return validator(args) ? null : DEV_MSG.PIPE_MAPPER_TRANSFORM_ARGS_REQUIRED;
}

function mapperRowError(row: PipelineMapperEntry): string | null {
  const field = (row?.documentField || "").trim();
  const backend = (row?.backend || "").trim();
  if (!field || !backend) {
    return DEV_MSG.PIPE_MAPPER_ROW_REQUIRED;
  }
  // MAP-04 argument shapes mirror the server fail-closed checks so the editor
  // surfaces the same 400 client-side instead of a round-trip error.
  const args = Array.isArray(row?.transformArgs) ? row.transformArgs : [];
  return mapperTransformArgsError(row?.transform, args);
}

/**
 * Client-side mapper row check: every row needs a document field and a backend
 * field. An empty row list is an explicit stage clear, not an error.
 */
export function clientMapperRowError(rows: PipelineMapperEntry[]): string | null {
  for (const row of rows || []) {
    const error = mapperRowError(row);
    if (error) return error;
  }
  return null;
}
