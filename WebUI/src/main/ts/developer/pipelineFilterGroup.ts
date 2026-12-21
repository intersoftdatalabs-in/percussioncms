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

import type { PipelineFilterGroup } from "../api/developer/types";

/** Right-operand Value Selector kinds (#8351, VAL-01..VAL-08). */
export const FILTER_VALUE_KINDS = [
  "LITERAL",
  "PARAM",
  "COLUMN",
  "USER_CONTEXT",
  "HEADER",
  "COOKIE",
  "CMS_ITEM_STATUS",
  "COLLECTION",
] as const;

/** Server-trusted user-context keys the adaptor populates (VAL-04). */
export const FILTER_USER_CONTEXT_KEYS = [
  "name",
  "user/name",
  "email",
  "roles",
  "roles/rolename",
  "admin",
  "designer",
  "currentCommunity",
  "providerType",
] as const;

/** CMS item status references (VAL-05): TABLE.COLUMN over the classic supported tables. */
export const FILTER_CMS_ITEM_STATUS_REFS = [
  "CONTENTSTATUS.CONTENTID",
  "CONTENTSTATUS.STATEID",
  "CONTENTSTATUS.WORKFLOWID",
  "CONTENTSTATUS.EDITREVISION",
  "WORKFLOWAPPS.WORKFLOWAPPNAME",
  "STATES.STATE_NAME",
] as const;

/** Typed-literal coercion types (VAL-02). */
export const FILTER_VALUE_TYPES = ["STRING", "NUMBER", "BOOLEAN", "DATE"] as const;

/** Selector predicate left-operand kinds (#8551, SEL-07): backend column or allow-listed SQL function. */
export const FILTER_LEFT_KINDS = ["COLUMN", "FUNCTION"] as const;

/** Allow-listed SQL function entry mirrored from PSPipelineFunctionCatalog (#8551, SEL-07/FN-01). */
export interface SqlFunctionCatalogEntry {
  name: string;
  minArgs: number;
  maxArgs: number;
  numericArgs: boolean;
  description: string;
}

/** Server allow-list mirror; minArgs/maxArgs count literal arguments after the leading column. */
export const SQL_FUNCTION_CATALOG: readonly SqlFunctionCatalogEntry[] = [
  { name: "LOWER", minArgs: 0, maxArgs: 0, numericArgs: false, description: "Lower-case the column value" },
  { name: "UPPER", minArgs: 0, maxArgs: 0, numericArgs: false, description: "Upper-case the column value" },
  { name: "TRIM", minArgs: 0, maxArgs: 0, numericArgs: false, description: "Trim whitespace" },
  { name: "ABS", minArgs: 0, maxArgs: 0, numericArgs: false, description: "Absolute numeric value" },
  { name: "ROUND", minArgs: 1, maxArgs: 1, numericArgs: true, description: "Round to a decimal count: ROUND(column, digits)" },
  { name: "COALESCE", minArgs: 1, maxArgs: 8, numericArgs: false, description: "First non-null value: column then literal arguments" },
];
/**
 * Value-system operand prefixes accepted in mapper transform args (#8551, FN-03/VAL-07). Mirrors
 * PSPipelineMappingEvaluator.ARG_OPERAND_PREFIXES.
 */
export const FILTER_FUNCTION_ARG_PREFIXES = [
  "field:",
  "param:",
  "user:",
  "header:",
  "cookie:",
  "cms:",
  "literal:",
] as const;

export function sqlFunctionCatalogEntry(name: unknown): SqlFunctionCatalogEntry | undefined {
  const upper = String(name ?? "").trim().toUpperCase();
  return SQL_FUNCTION_CATALOG.find((f) => f.name === upper);
}

export interface ParsedSqlFunctionExpression {
  name: string;
  column: string;
  args: string[];
}

/** Parse a selector predicate FUNCTION expression the way PSPipelineFunctionCatalog does. */
export function parseSqlFunctionExpression(expression: unknown): ParsedSqlFunctionExpression | null {
  const text = String(expression ?? "").trim();
  if (!text || text.length > 200) return null;
  const match = /^([A-Za-z_][A-Za-z0-9_]*)\(([\s\S]*)\)$/.exec(text);
  if (!match) return null;
  const entry = sqlFunctionCatalogEntry(match[1]);
  if (!entry) return null;
  const tokens = splitSqlFunctionTokens(match[2]);
  if (tokens === null || tokens.length === 0) return null;
  const column = tokens[0].trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/.test(column)) return null;
  const args: string[] = [];
  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i].trim();
    if (!isSqlFunctionLiteral(entry, token)) return null;
    args.push(token);
  }
  if (args.length < entry.minArgs || args.length > entry.maxArgs) return null;
  return { name: entry.name, column, args };
}

interface SqlTokenScanState {
  tokens: string[];
  current: string;
  inString: boolean;
}

function splitSqlFunctionTokens(inner: string): string[] | null {
  const state: SqlTokenScanState = { tokens: [], current: "", inString: false };
  let i = 0;
  while (i < inner.length) {
    i = consumeSqlTokenChar(inner, i, state);
  }
  if (state.inString) return null;
  state.tokens.push(state.current);
  return hasTrailingEmptyToken(state.tokens) ? null : state.tokens;
}

function consumeSqlTokenChar(inner: string, i: number, state: SqlTokenScanState): number {
  const c = inner[i];
  if (c === "'") {
    state.current += c;
    return consumeSqlTokenQuote(inner, i, state);
  }
  if (c === "," && !state.inString) {
    state.tokens.push(state.current);
    state.current = "";
    return i + 1;
  }
  state.current += c;
  return i + 1;
}

function consumeSqlTokenQuote(inner: string, i: number, state: SqlTokenScanState): number {
  if (state.inString && isDoubledQuote(inner, i)) {
    state.current += "'";
    return i + 2;
  }
  state.inString = !state.inString;
  return i + 1;
}

function isDoubledQuote(inner: string, i: number): boolean {
  return i + 1 < inner.length && inner[i + 1] === "'";
}

function hasTrailingEmptyToken(tokens: string[]): boolean {
  return tokens.length > 0 && tokens[tokens.length - 1].trim() === "";
}

/** Bounded ROUND precision mirror of PSPipelineFunctionCatalog.MAX_ROUND_SCALE (#8551). */
export const SQL_MAX_ROUND_SCALE = 10;

function isSqlFunctionLiteral(entry: SqlFunctionCatalogEntry, token: string): boolean {
  if (!token) return false;
  if (token.toUpperCase() === "NULL") return true;
  if (entry.name === "ROUND") return isRoundScaleLiteral(token);
  if (/^-?[0-9]+(?:\.[0-9]+)?$/.test(token)) return true;
  return token.startsWith("'") && isQuotedSqlLiteral(entry, token);
}

function isRoundScaleLiteral(token: string): boolean {
  if (!/^-?[0-9]+$/.test(token)) return false;
  const scale = Number(token);
  return scale >= -SQL_MAX_ROUND_SCALE && scale <= SQL_MAX_ROUND_SCALE;
}

function isQuotedSqlLiteral(entry: SqlFunctionCatalogEntry, token: string): boolean {
  if (entry.numericArgs || token.length < 2 || !token.endsWith("'")) return false;
  const body = token.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "'") continue;
    if (i + 1 < body.length && body[i + 1] === "'") {
      i++;
      continue;
    }
    return false;
  }
  return true;
}

/** Build a canonical SQL function expression from a catalog name, column, and literal args. */
export function buildSqlFunctionExpression(
  name: string,
  column: string,
  args: string[] = [],
): string {
  const entry = sqlFunctionCatalogEntry(name);
  const upper = entry ? entry.name : String(name ?? "").trim().toUpperCase();
  const parts = [String(column ?? "").trim(), ...args.map((a) => String(a).trim()).filter(Boolean)];
  return `${upper}(${parts.join(", ")})`;
}

/**
 * Rewrite a predicate left operand to use the selected catalog function, retaining the current
 * column (or the previous function expression's column). Default literal args satisfy minArgs so
 * the generated expression is immediately valid.
 */
export function sqlFunctionLeft(expression: unknown, functionName: string): string {
  const entry = sqlFunctionCatalogEntry(functionName);
  if (!entry) return String(expression ?? "");
  const current = String(expression ?? "").trim();
  const parsed = parseSqlFunctionExpression(current);
  const column =
    parsed?.column ||
    (/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/.test(current) ? current : "name");
  const defaults = Array.from({ length: entry.minArgs }, () =>
    entry.numericArgs ? "1" : "'value'",
  );
  return buildSqlFunctionExpression(entry.name, column, defaults);
}

/**
 * Product SQL operator set (SEL-02, #8485). Mirrors the server whitelist in
 * `PSPipelineFilterGroup.SUPPORTED_OPERATORS` / the SQL planner binary+unary ops so an
 * unsupported operator fails client validation at authoring time instead of at execute.
 */
export const FILTER_OPERATORS = [
  "=",
  "<>",
  "!=",
  "<",
  "<=",
  ">",
  ">=",
  "LIKE",
  "NOT LIKE",
  "IN",
  "NOT IN",
  "IS NULL",
  "IS NOT NULL",
] as const;

/** Unary operators that take no right operand (SEL-02). */
export const FILTER_UNARY_OPERATORS = ["IS NULL", "IS NOT NULL"] as const;

export function normalizeFilterOperator(operator: unknown): string {
  return String(operator ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

export function isFilterUnaryOperator(operator: unknown): boolean {
  return (FILTER_UNARY_OPERATORS as readonly string[]).includes(
    normalizeFilterOperator(operator),
  );
}

export function predicateNode(
  left: string,
  operator: string,
  right: string,
): PipelineFilterGroup {
  return {
    type: "PREDICATE",
    leftKind: "COLUMN",
    left,
    operator,
    rightKind: "LITERAL",
    right,
    omitWhenNull: false,
  };
}

/** Default nested group matching the bundled HTTP fixture: SKU-1 AND (qty=3 OR qty=99). */
export function defaultNestedFilterGroup(): PipelineFilterGroup {
  return {
    type: "GROUP",
    op: "AND",
    children: [
      predicateNode("sku", "=", "SKU-1"),
      {
        type: "GROUP",
        op: "OR",
        children: [predicateNode("qty", "=", "3"), predicateNode("qty", "=", "99")],
      },
    ],
  };
}

export function clientFilterGroupError(group: PipelineFilterGroup): string | null {
  if (String(group.type ?? "GROUP").toUpperCase() !== "GROUP") {
    return "Filter group root must be type GROUP";
  }
  const op = String(group.op ?? "").toUpperCase();
  if (op !== "AND" && op !== "OR") {
    return "Filter group op must be AND or OR";
  }
  const children = group.children || [];
  if (children.length === 0) {
    return "Filter group must have at least one child";
  }
  for (const child of children) {
    const err = clientNodeError(child);
    if (err) return err;
  }
  return null;
}

function clientNodeError(node: PipelineFilterGroup | undefined): string | null {
  if (!node) {
    return "Filter group contains a null node";
  }
  const type = String(node.type ?? "").toUpperCase();
  if (type === "GROUP") {
    return clientFilterGroupError(node);
  }
  if (type !== "PREDICATE") {
    return "Filter node type must be GROUP or PREDICATE";
  }
  return clientPredicateError(node);
}

// String() coercion: untyped IR JSON can carry numeric literals (e.g. right=99,
// #8424); a truthy non-string must validate by its text form, never throw.
function clientPredicateError(node: PipelineFilterGroup): string | null {
  const leftKind = String(node.leftKind ?? "COLUMN").trim().toUpperCase();
  if (!(FILTER_LEFT_KINDS as readonly string[]).includes(leftKind)) {
    return "Filter predicate left type must be COLUMN or FUNCTION";
  }
  const leftError = clientLeftOperandError(node, leftKind);
  if (leftError) {
    return leftError;
  }
  const operator = normalizeFilterOperator(node.operator);
  if (!operator) {
    return "Filter predicate operator is required";
  }
  if (!(FILTER_OPERATORS as readonly string[]).includes(operator)) {
    return "Filter predicate operator is not supported";
  }
  // Unary predicates ignore the right operand entirely (planner + in-memory evaluator agree),
  // so stale hidden operand state must never block a save (#8485 agy BLOCK).
  if (operator === "IS NULL" || operator === "IS NOT NULL") {
    return null;
  }
  return clientRightOperandError(node, operator);
}

function clientLeftOperandError(
  node: PipelineFilterGroup,
  leftKind: string,
): string | null {
  if (leftKind === "FUNCTION") {
    return parseSqlFunctionExpression(node.left)
      ? null
      : "Filter predicate SQL function is invalid";
  }
  return String(node.left ?? "").trim() ? null : "Filter predicate column is required";
}

function clientRightOperandError(
  node: PipelineFilterGroup,
  operator: string,
): string | null {
  const rightKind = String(node.rightKind ?? "LITERAL").trim().toUpperCase();
  if (!(FILTER_VALUE_KINDS as readonly string[]).includes(rightKind)) {
    return "Filter predicate value type is not supported";
  }
  const valueType = String(node.valueType ?? "").trim().toUpperCase();
  if (valueType && !(FILTER_VALUE_TYPES as readonly string[]).includes(valueType)) {
    return "Filter predicate literal type must be STRING, NUMBER, BOOLEAN, or DATE";
  }
  const rightValues = normalizedRightValues(node);
  const collectionError = clientCollectionError(node, operator, rightKind, rightValues);
  if (collectionError) {
    return collectionError;
  }
  const cmsError = clientCmsItemStatusError(node, rightKind);
  if (cmsError) {
    return cmsError;
  }
  if (rightKind !== "COLLECTION" && !String(node.right ?? "").trim() && !node.omitWhenNull) {
    return "Filter predicate value is required";
  }
  return clientTypedLiteralError(node, valueType, rightKind, rightValues);
}

function normalizedRightValues(node: PipelineFilterGroup): unknown[] {
  return (node.rightValues ?? []).filter((v) => String(v ?? "").trim());
}

function clientCollectionError(
  node: PipelineFilterGroup,
  operator: string,
  rightKind: string,
  rightValues: unknown[],
): string | null {
  const collectionOp = operator === "IN" || operator === "NOT IN";
  if (rightKind === "COLLECTION") {
    if (!collectionOp) {
      return "Filter predicate COLLECTION value requires operator IN or NOT IN";
    }
    if (rightValues.length === 0 && !String(node.right ?? "").trim()) {
      return "Filter predicate COLLECTION requires at least one value";
    }
    return null;
  }
  if (collectionOp && rightKind === "COLUMN") {
    return "Filter predicate IN/NOT IN cannot use a column value";
  }
  return null;
}

function clientCmsItemStatusError(
  node: PipelineFilterGroup,
  rightKind: string,
): string | null {
  if (rightKind !== "CMS_ITEM_STATUS") {
    return null;
  }
  const valid = /^(CONTENTSTATUS|WORKFLOWAPPS|STATES)\.[A-Za-z0-9_]+$/i.test(
    String(node.right ?? "").trim(),
  );
  return valid
    ? null
    : "Filter predicate CMS item status must be TABLE.COLUMN (CONTENTSTATUS, WORKFLOWAPPS, or STATES)";
}

function clientTypedLiteralError(
  node: PipelineFilterGroup,
  valueType: string,
  rightKind: string,
  rightValues: unknown[],
): string | null {
  if (rightKind !== "LITERAL" && rightKind !== "COLLECTION") {
    return null;
  }
  // COLLECTION with declared values validates those; a source-param COLLECTION
  // (rightValues empty, right = param name) must not validate the param name numerically.
  const literals =
    rightKind === "COLLECTION" ? rightValues.map(String) : [String(node.right ?? "")];
  if (valueType === "NUMBER") {
    return clientNumberLiteralError(literals);
  }
  if (valueType === "BOOLEAN") {
    return clientBooleanLiteralError(literals);
  }
  return null;
}

function clientNumberLiteralError(literals: string[]): string | null {
  for (const literal of literals) {
    const trimmed = literal.trim();
    if (trimmed && Number.isNaN(Number(trimmed))) {
      return "Filter predicate NUMBER literal is not numeric";
    }
  }
  return null;
}

function clientBooleanLiteralError(literals: string[]): string | null {
  for (const literalRaw of literals) {
    const literal = literalRaw.trim().toLowerCase();
    if (literal && !["true", "false", "1", "0"].includes(literal)) {
      return "Filter predicate BOOLEAN literal must be true or false";
    }
  }
  return null;
}

/**
 * Dynamic clause-builder helpers (SEL-01/SEL-04, #8485). The editor shape is a root GROUP of
 * root predicates plus one nested GROUP of predicates; any additional GROUP children authored
 * outside this editor (via API) are preserved verbatim after the nested group so a UI save
 * never silently truncates them. The previous fixed 1+2 rebuild dropped every clause beyond
 * the third.
 */
export function rootFilterPredicates(group: PipelineFilterGroup): PipelineFilterGroup[] {
  return (group.children || []).filter(
    (child) => String(child?.type ?? "").toUpperCase() === "PREDICATE",
  );
}

export function nestedFilterGroup(group: PipelineFilterGroup): PipelineFilterGroup {
  const found = (group.children || []).find(
    (child) => child && String(child.type ?? "GROUP").toUpperCase() === "GROUP",
  );
  if (found) {
    return found;
  }
  return {
    type: "GROUP",
    op: "OR",
    children: [predicateNode("qty", "=", "3"), predicateNode("qty", "=", "99")],
  };
}

function otherFilterGroups(group: PipelineFilterGroup): PipelineFilterGroup[] {
  let nestedSeen = false;
  return (group.children || []).filter((child) => {
    if (!child || String(child.type ?? "GROUP").toUpperCase() !== "GROUP") {
      return false;
    }
    if (!nestedSeen) {
      nestedSeen = true;
      return false;
    }
    return true;
  });
}

function assembleFilterGroup(
  group: PipelineFilterGroup,
  rootPredicates: PipelineFilterGroup[],
  nested: PipelineFilterGroup,
  rootOp?: string,
): PipelineFilterGroup {
  const predicates = rootPredicates.length
    ? rootPredicates
    : [predicateNode("sku", "=", "SKU-1")];
  const nestedChildren = (nested.children || []).length
    ? nested.children
    : [predicateNode("qty", "=", "3")];
  return {
    type: "GROUP",
    op: rootOp ?? group.op ?? "AND",
    children: [
      ...predicates,
      { ...nested, type: "GROUP", children: nestedChildren },
      ...otherFilterGroups(group),
    ],
  };
}

export function setRootFilterOp(group: PipelineFilterGroup, op: string): PipelineFilterGroup {
  return assembleFilterGroup(group, rootFilterPredicates(group), nestedFilterGroup(group), op);
}

export function setNestedFilterOp(
  group: PipelineFilterGroup,
  op: string,
): PipelineFilterGroup {
  return assembleFilterGroup(
    group,
    rootFilterPredicates(group),
    { ...nestedFilterGroup(group), op },
  );
}

export function patchRootFilterPredicate(
  group: PipelineFilterGroup,
  index: number,
  patch: Partial<PipelineFilterGroup>,
): PipelineFilterGroup {
  const predicates = rootFilterPredicates(group).map((pred, i) =>
    i === index ? { ...pred, ...patch } : pred,
  );
  return assembleFilterGroup(group, predicates, nestedFilterGroup(group));
}

export function addRootFilterPredicate(group: PipelineFilterGroup): PipelineFilterGroup {
  return assembleFilterGroup(
    group,
    [...rootFilterPredicates(group), predicateNode("", "=", "")],
    nestedFilterGroup(group),
  );
}

export function removeRootFilterPredicate(
  group: PipelineFilterGroup,
  index: number,
): PipelineFilterGroup {
  const predicates = rootFilterPredicates(group);
  if (predicates.length <= 1) {
    return group;
  }
  return assembleFilterGroup(
    group,
    predicates.filter((_, i) => i !== index),
    nestedFilterGroup(group),
  );
}

export function patchNestedFilterPredicate(
  group: PipelineFilterGroup,
  index: number,
  patch: Partial<PipelineFilterGroup>,
): PipelineFilterGroup {
  const nested = nestedFilterGroup(group);
  const children = (nested.children || []).map((pred, i) =>
    i === index ? { ...pred, ...patch } : pred,
  );
  return assembleFilterGroup(group, rootFilterPredicates(group), { ...nested, children });
}

export function addNestedFilterPredicate(group: PipelineFilterGroup): PipelineFilterGroup {
  const nested = nestedFilterGroup(group);
  return assembleFilterGroup(group, rootFilterPredicates(group), {
    ...nested,
    children: [...(nested.children || []), predicateNode("", "=", "")],
  });
}

export function removeNestedFilterPredicate(
  group: PipelineFilterGroup,
  index: number,
): PipelineFilterGroup {
  const nested = nestedFilterGroup(group);
  const children = nested.children || [];
  if (children.length <= 1) {
    return group;
  }
  return assembleFilterGroup(group, rootFilterPredicates(group), {
    ...nested,
    children: children.filter((_, i) => i !== index),
  });
}

/**
 * Recursive depth-3+ editing helpers (#8537). A filter path is the list of
 * child indexes from the root GROUP to a node: `[]` is the root group,
 * `[1]` is the root's second child, `[1, 0]` is that child's first child,
 * and so on. Paths address actual `children` entries (predicates and
 * groups alike), so a GROUP at any depth can be rendered, re-operated, and
 * grown/shrunk through the same helpers instead of falling through to the
 * legacy predicate-row rendering. All helpers are immutable and no-op
 * (return the input group) on an out-of-range path.
 */
export type FilterNodePath = readonly number[];

export function isFilterGroupNode(
  node: PipelineFilterGroup | undefined | null,
): boolean {
  if (!node) {
    return false;
  }
  const type = String(node.type ?? "").trim().toUpperCase();
  if (type === "PREDICATE") {
    return false;
  }
  if (type === "GROUP") {
    return true;
  }
  // Untyped wire nodes: a node carrying children is a group, otherwise a predicate.
  return Array.isArray(node.children);
}

export function getFilterNodeAtPath(
  group: PipelineFilterGroup,
  path: FilterNodePath,
): PipelineFilterGroup | undefined {
  let current: PipelineFilterGroup | undefined = group;
  for (const index of path) {
    current = current?.children?.[index];
    if (!current) {
      return undefined;
    }
  }
  return current;
}

function updateFilterNodeAtPath(
  node: PipelineFilterGroup,
  path: FilterNodePath,
  updater: (target: PipelineFilterGroup) => PipelineFilterGroup,
): PipelineFilterGroup {
  if (path.length === 0) {
    return updater(node);
  }
  const [head, ...rest] = path;
  const children = node.children || [];
  const child = children[head];
  if (!child) {
    return node;
  }
  const updatedChild = updateFilterNodeAtPath(child, rest, updater);
  if (updatedChild === child) {
    return node;
  }
  const nextChildren = [...children];
  nextChildren[head] = updatedChild;
  return { ...node, children: nextChildren };
}

export function patchFilterNodeAtPath(
  group: PipelineFilterGroup,
  path: FilterNodePath,
  patch: Partial<PipelineFilterGroup>,
): PipelineFilterGroup {
  return updateFilterNodeAtPath(group, path, (target) => ({ ...target, ...patch }));
}

export function setFilterGroupOpAtPath(
  group: PipelineFilterGroup,
  groupPath: FilterNodePath,
  op: string,
): PipelineFilterGroup {
  return updateFilterNodeAtPath(group, groupPath, (target) => ({
    ...target,
    type: "GROUP",
    op,
  }));
}

/** New blank GROUP node for depth-3+ authoring (#8537): AND over one blank predicate. */
export function newFilterGroupNode(op = "AND"): PipelineFilterGroup {
  return {
    type: "GROUP",
    op,
    children: [predicateNode("", "=", "")],
  };
}

/**
 * Append a blank predicate to the group at `groupPath`. The predicate is
 * inserted immediately after the group's last predicate (or first when the
 * group has none) so the canonical saved shape — predicates before nested
 * groups — that the legacy root/nested editors produce is preserved.
 */
export function addFilterPredicateAtGroupPath(
  group: PipelineFilterGroup,
  groupPath: FilterNodePath,
): PipelineFilterGroup {
  return updateFilterNodeAtPath(group, groupPath, (target) => {
    const children = [...(target.children || [])];
    let insertAt = 0;
    for (let i = 0; i < children.length; i++) {
      if (!isFilterGroupNode(children[i])) {
        insertAt = i + 1;
      }
    }
    children.splice(insertAt, 0, predicateNode("", "=", ""));
    return { ...target, type: "GROUP", children };
  });
}

/** Append a blank GROUP (see {@link newFilterGroupNode}) to the group at `groupPath`. */
export function addFilterGroupAtGroupPath(
  group: PipelineFilterGroup,
  groupPath: FilterNodePath,
  op = "AND",
): PipelineFilterGroup {
  return updateFilterNodeAtPath(group, groupPath, (target) => ({
    ...target,
    type: "GROUP",
    children: [...(target.children || []), newFilterGroupNode(op)],
  }));
}

/**
 * Remove the child at `path` (the last entry is the child index within its
 * parent group). No-op when the parent group would drop to zero children,
 * and no-op when removing the root group's last predicate — mirroring the
 * legacy root/nested remove guards so every group keeps at least one child.
 */
export function removeFilterChildAtPath(
  group: PipelineFilterGroup,
  path: FilterNodePath,
): PipelineFilterGroup {
  if (path.length === 0) {
    return group;
  }
  const parentPath = path.slice(0, -1);
  const childIndex = path[path.length - 1];
  const parent = getFilterNodeAtPath(group, parentPath);
  const siblings = parent?.children || [];
  const child = siblings[childIndex];
  if (!parent || !child || siblings.length <= 1) {
    return group;
  }
  if (
    parentPath.length === 0 &&
    !isFilterGroupNode(child) &&
    rootFilterPredicates(group).length <= 1
  ) {
    return group;
  }
  return updateFilterNodeAtPath(group, parentPath, (target) => ({
    ...target,
    children: (target.children || []).filter((_, i) => i !== childIndex),
  }));
}

/**
 * Materialize the canonical nested group when a stored root group carries
 * predicates only (#8537). The legacy editor always rendered a nested
 * section via {@link nestedFilterGroup}; doing the same for the recursive
 * editor keeps that section (and its edits, which assemble on first change)
 * without rewriting stored state until the user actually edits.
 */
export function ensureNestedFilterGroup(
  group: PipelineFilterGroup,
): PipelineFilterGroup {
  const hasGroup = (group.children || []).some((child) => isFilterGroupNode(child));
  if (hasGroup) {
    return group;
  }
  return {
    ...group,
    children: [...(group.children || []), nestedFilterGroup(group)],
  };
}
