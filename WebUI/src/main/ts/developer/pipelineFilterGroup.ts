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
  // String() coercion: untyped IR JSON can carry numeric literals (e.g. right=99,
  // #8424); a truthy non-string must validate by its text form, never throw.
  if (!String(node.left ?? "").trim()) {
    return "Filter predicate column is required";
  }
  if (!String(node.operator ?? "").trim()) {
    return "Filter predicate operator is required";
  }
  const operator = String(node.operator).trim().replace(/\s+/g, " ").toUpperCase();
  if (!(FILTER_OPERATORS as readonly string[]).includes(operator)) {
    return "Filter predicate operator is not supported";
  }
  // Unary predicates ignore the right operand entirely (planner + in-memory evaluator agree),
  // so stale hidden operand state must never block a save (#8485 agy BLOCK).
  const unary = operator === "IS NULL" || operator === "IS NOT NULL";
  if (unary) {
    return null;
  }
  const rightKind = String(node.rightKind ?? "LITERAL").trim().toUpperCase();
  if (!(FILTER_VALUE_KINDS as readonly string[]).includes(rightKind)) {
    return "Filter predicate value type is not supported";
  }
  const valueType = String(node.valueType ?? "").trim().toUpperCase();
  if (valueType && !(FILTER_VALUE_TYPES as readonly string[]).includes(valueType)) {
    return "Filter predicate literal type must be STRING, NUMBER, BOOLEAN, or DATE";
  }
  const collectionOp = operator === "IN" || operator === "NOT IN";
  const rightValues = (node.rightValues ?? []).filter((v) => String(v ?? "").trim());
  if (rightKind === "COLLECTION") {
    if (!collectionOp) {
      return "Filter predicate COLLECTION value requires operator IN or NOT IN";
    }
    if (rightValues.length === 0 && !String(node.right ?? "").trim()) {
      return "Filter predicate COLLECTION requires at least one value";
    }
  } else if (collectionOp && rightKind === "COLUMN") {
    return "Filter predicate IN/NOT IN cannot use a column value";
  }
  if (rightKind === "CMS_ITEM_STATUS") {
    if (!/^(CONTENTSTATUS|WORKFLOWAPPS|STATES)\.[A-Za-z0-9_]+$/i.test(String(node.right ?? "").trim())) {
      return "Filter predicate CMS item status must be TABLE.COLUMN (CONTENTSTATUS, WORKFLOWAPPS, or STATES)";
    }
  }
  if (!unary && rightKind !== "COLLECTION" && !String(node.right ?? "").trim() && !node.omitWhenNull) {
    return "Filter predicate value is required";
  }
  if (
    valueType === "NUMBER" &&
    (rightKind === "LITERAL" || rightKind === "COLLECTION")
  ) {
    // COLLECTION with declared values validates those; a source-param COLLECTION
    // (rightValues empty, right = param name) must not validate the param name numerically.
    const literals =
      rightKind === "COLLECTION"
        ? rightValues.map(String)
        : [String(node.right ?? "")];
    for (const literal of literals) {
      if (literal.trim() && Number.isNaN(Number(literal.trim()))) {
        return "Filter predicate NUMBER literal is not numeric";
      }
    }
  }
  if (
    valueType === "BOOLEAN" &&
    (rightKind === "LITERAL" || rightKind === "COLLECTION")
  ) {
    const literals =
      rightKind === "COLLECTION" ? rightValues.map(String) : [String(node.right ?? "")];
    for (const literalRaw of literals) {
      const literal = literalRaw.trim().toLowerCase();
      if (literal && literal !== "true" && literal !== "false" && literal !== "1" && literal !== "0") {
        return "Filter predicate BOOLEAN literal must be true or false";
      }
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
