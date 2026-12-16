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

/**
 * Client-side evaluation of content-type field rules in the React Content
 * Editor (#8341, parent #4530).
 *
 * <p>Mirrors the server semantics of {@code PSRuleListEvaluator} and
 * {@code PSConditionalEvaluator}: within a rule list AND binds tighter than
 * OR, and an empty list matches (visible / not read-only). Extension and
 * reference rules need a server-side extension call and cannot run in the
 * browser, so they evaluate to {@code undefined} ("unknown") instead of a
 * false negative. Callers resolve unknown per surface: an unknown visibility
 * rule keeps the field visible, an unknown read-only rule keeps it editable.</p>
 */

import type {
  ContentTypeFieldConditional,
  ContentTypeFieldRule,
  ContentTypeFieldRuleExpressions,
} from "../api/developer/contentTypeFieldRules";

/** Field values keyed by field name (the editor draft record). */
export type FieldRuleValues = Readonly<Record<string, string>>;

/** Tri-state rule result; {@code undefined} means "cannot evaluate here". */
export type RuleMatch = boolean | undefined;

function lookupValue(values: FieldRuleValues, variable: string | undefined): string {
  const key = (variable ?? "").trim();
  if (key === "") {
    return "";
  }
  if (Object.prototype.hasOwnProperty.call(values, key)) {
    return String(values[key] ?? "");
  }
  const lower = key.toLowerCase();
  for (const [name, value] of Object.entries(values)) {
    if (name.toLowerCase() === lower) {
      return String(value ?? "");
    }
  }
  // Constants serialize on the left-hand side as their literal text
  // (ContentTypeAdaptor getValueText): `1 = 1` is the canonical
  // always/never rule, so a numeric token is its own value, not a miss.
  if (asNumber(key) !== null) {
    return key;
  }
  return "";
}

function asNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareValues(left: string, right: string): number {
  const leftNumber = asNumber(left);
  const rightNumber = asNumber(right);
  if (leftNumber !== null && rightNumber !== null) {
    return leftNumber === rightNumber ? 0 : leftNumber < rightNumber ? -1 : 1;
  }
  const a = left.trim();
  const b = right.trim();
  return a === b ? 0 : a < b ? -1 : 1;
}

function sqlPatternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = escaped.replace(/%/g, ".*").replace(/_/g, ".");
  // dotAll: `%` matches a newline too, so LIKE works on multiline text areas.
  return new RegExp(`^${body}$`, "is");
}

function listMembers(raw: string): string[] {
  return raw
    .trim()
    .replace(/^\(|\)$/g, "")
    .split(",")
    .map((part) => part.trim().replace(/^['"]|['"]$/g, ""))
    .filter((part) => part !== "");
}

/**
 * One conditional: {@code variable operator value}. Unsupported operators
 * fall back to "not equal" (false for {@code =} semantics), never throwing:
 * a malformed catalog rule must not break the editor.
 */
export function evaluateConditional(
  conditional: ContentTypeFieldConditional,
  values: FieldRuleValues,
): boolean {
  const left = lookupValue(values, conditional.variable);
  const right = conditional.value ?? "";
  const operator = (conditional.operator ?? "=").trim().toUpperCase();
  switch (operator) {
    case "=":
      return compareValues(left, right) === 0;
    case "!=":
    case "<>":
      return compareValues(left, right) !== 0;
    case "<":
      return compareValues(left, right) < 0;
    case ">":
      return compareValues(left, right) > 0;
    case "<=":
      return compareValues(left, right) <= 0;
    case ">=":
      return compareValues(left, right) >= 0;
    case "LIKE":
      return sqlPatternToRegExp(right).test(left.trim());
    case "NOT LIKE":
      return !sqlPatternToRegExp(right).test(left.trim());
    case "IN":
      return listMembers(right).some((member) => compareValues(left, member) === 0);
    case "NOT IN":
      return !listMembers(right).some((member) => compareValues(left, member) === 0);
    case "BETWEEN": {
      const [low = "", high = ""] = listMembers(right);
      return compareValues(left, low) >= 0 && compareValues(left, high) <= 0;
    }
    case "NOT BETWEEN": {
      const [low = "", high = ""] = listMembers(right);
      return compareValues(left, low) < 0 || compareValues(left, high) > 0;
    }
    case "IS NULL":
      return left.trim() === "";
    case "IS NOT NULL":
      return left.trim() !== "";
    default:
      return false;
  }
}

function andAll(results: readonly RuleMatch[]): RuleMatch {
  if (results.some((result) => result === false)) {
    return false;
  }
  if (results.some((result) => result === undefined)) {
    return undefined;
  }
  return true;
}

function orAll(results: readonly RuleMatch[]): RuleMatch {
  if (results.some((result) => result === true)) {
    return true;
  }
  if (results.some((result) => result === undefined)) {
    return undefined;
  }
  return false;
}

/**
 * Conditional chain of one rule: AND binds tighter than OR, exactly like
 * {@code PSConditionalEvaluator}. A missing boolean operator joins with AND
 * (the server default).
 */
export function evaluateConditionals(
  conditionals: readonly ContentTypeFieldConditional[],
  values: FieldRuleValues,
): RuleMatch {
  const orGroups: RuleMatch[][] = [];
  let andGroup: RuleMatch[] = [];
  conditionals.forEach((conditional, index) => {
    andGroup.push(evaluateConditional(conditional, values));
    const joinsWithOr =
      index < conditionals.length - 1 &&
      (conditional.booleanOperator ?? "").trim().toUpperCase() === "OR";
    if (joinsWithOr) {
      orGroups.push(andGroup);
      andGroup = [];
    }
  });
  orGroups.push(andGroup);
  return orAll(orGroups.map(andAll));
}

/** One {@code PSRule}: conditionals when present, else unknowable extension/reference. */
export function evaluateFieldRule(
  rule: ContentTypeFieldRule,
  values: FieldRuleValues,
): RuleMatch {
  const conditionals = rule.conditionals ?? [];
  if (conditionals.length > 0) {
    return evaluateConditionals(conditionals, values);
  }
  return undefined;
}

/**
 * A rule list ({@code visibility} or {@code readOnlyRules}). Empty matches
 * (server default). The REST DTO drops the per-rule boolean operator, so
 * rules combine with AND, the server's default operator.
 */
export function evaluateFieldRuleList(
  rules: readonly ContentTypeFieldRule[] | undefined,
  values: FieldRuleValues,
): RuleMatch {
  if (!rules || rules.length === 0) {
    return true;
  }
  return andAll(rules.map((rule) => evaluateFieldRule(rule, values)));
}

/** Visibility: shown unless the rule list evaluates to false (unknown stays visible). */
export function isFieldVisible(
  rules: ContentTypeFieldRuleExpressions | undefined,
  values: FieldRuleValues,
): boolean {
  return evaluateFieldRuleList(rules?.visibility, values) !== false;
}

/** Editability: read-only only when the rule list evaluates to true (unknown stays editable). */
export function isFieldReadOnly(
  rules: ContentTypeFieldRuleExpressions | undefined,
  values: FieldRuleValues,
): boolean {
  const readOnlyRules = rules?.readOnlyRules;
  if (!readOnlyRules || readOnlyRules.length === 0) {
    // An empty list must not be mistaken for "always matches": no rules
    // means the field stays editable.
    return false;
  }
  return evaluateFieldRuleList(readOnlyRules, values) === true;
}
