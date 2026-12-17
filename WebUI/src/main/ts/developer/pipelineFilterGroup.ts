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
  const unary = operator === "IS NULL" || operator === "IS NOT NULL";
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
