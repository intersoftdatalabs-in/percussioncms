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

import React from "react";
import type {
  SystemDefCondition,
  SystemDefConditionalRedirect,
  SystemDefConditionalStylesheet,
} from "../api/developer/types";
import { catalogColors } from "./catalogStyles";
import { DEV_MSG } from "./messages";

export type SystemDefConditionDraft = {
  variable: string;
  operator: string;
  value: string;
  booleanOperator: string;
};

export type SystemDefConditionalDraft = {
  href: string;
  conditions: SystemDefConditionDraft[];
};

export function emptyConditionClause(): SystemDefConditionDraft {
  return { variable: "", operator: "=", value: "", booleanOperator: "AND" };
}

export function emptyConditionalDraft(href: string): SystemDefConditionalDraft {
  return { href, conditions: [emptyConditionClause()] };
}

function normalizeBoolean(value: string | undefined): string {
  const upper = (value || "").trim().toUpperCase();
  return upper === "OR" ? "OR" : "AND";
}

export function toConditionalDrafts(
  list?:
    | Array<SystemDefConditionalStylesheet | SystemDefConditionalRedirect>
    | null,
): SystemDefConditionalDraft[] {
  if (!list) {
    return [];
  }
  return list.map((entry) => ({
    href: entry.href || "",
    conditions: (entry.conditions || []).map((clause: SystemDefCondition) => ({
      variable: clause.variable || "",
      operator: clause.operator || "=",
      value: clause.value || "",
      booleanOperator: normalizeBoolean(clause.booleanOperator),
    })),
  }));
}

export function conditionalsEqual(
  a: SystemDefConditionalDraft[],
  b: SystemDefConditionalDraft[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (!left || !right || left.href !== right.href) {
      return false;
    }
    if (left.conditions.length !== right.conditions.length) {
      return false;
    }
    for (let j = 0; j < left.conditions.length; j += 1) {
      const lc = left.conditions[j];
      const rc = right.conditions[j];
      if (
        !lc ||
        !rc ||
        lc.variable !== rc.variable ||
        lc.operator !== rc.operator ||
        lc.value !== rc.value ||
        lc.booleanOperator !== rc.booleanOperator
      ) {
        return false;
      }
    }
  }
  return true;
}

export function conditionalsValid(
  rows: SystemDefConditionalDraft[],
  hrefValid: (href: string) => boolean,
): boolean {
  return rows.every(
    (row) =>
      hrefValid(row.href) &&
      row.conditions.length > 0 &&
      row.conditions.every(
        (clause) => clause.variable.trim().length > 0 && clause.operator.trim().length > 0,
      ),
  );
}

export function toWireConditionals(rows: SystemDefConditionalDraft[]): Array<{
  href: string;
  conditions: Array<{
    variable: string;
    operator: string;
    value: string;
    booleanOperator: string;
  }>;
}> {
  return rows.map((row) => ({
    href: row.href.trim(),
    conditions: row.conditions.map((clause) => ({
      variable: clause.variable.trim(),
      operator: clause.operator.trim(),
      value: clause.value,
      booleanOperator: normalizeBoolean(clause.booleanOperator),
    })),
  }));
}

const inputStyle: React.CSSProperties = {
  padding: "6px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

const smallButtonStyle: React.CSSProperties = {
  padding: "4px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: "#fff",
  color: catalogColors.muted,
  cursor: "pointer",
};

const removeButtonStyle: React.CSSProperties = {
  padding: "4px 8px",
  background: "#c53030",
  color: "#fff",
  border: "none",
  borderRadius: "4px",
  cursor: "pointer",
};

const disabledRemoveStyle: React.CSSProperties = {
  ...removeButtonStyle,
  background: catalogColors.disabled,
  cursor: "not-allowed",
};

export function SystemDefConditionalEditor({
  prefix,
  handlerIndex,
  handlerName,
  rows,
  disabled,
  defaultConditionalHref,
  isHrefValid,
  onChange,
}: {
  prefix: string;
  handlerIndex: number;
  handlerName: string;
  rows: SystemDefConditionalDraft[];
  disabled: boolean;
  defaultConditionalHref: string;
  isHrefValid: (href: string) => boolean;
  onChange: (next: SystemDefConditionalDraft[]) => void;
}): React.ReactElement {
  function updateRow(rowIndex: number, row: SystemDefConditionalDraft): void {
    onChange(rows.map((r, i) => (i === rowIndex ? row : r)));
  }

  function updateClause(
    rowIndex: number,
    clauseIndex: number,
    clause: SystemDefConditionDraft,
  ): void {
    const row = rows[rowIndex];
    if (!row) return;
    updateRow(rowIndex, {
      ...row,
      conditions: row.conditions.map((c, i) => (i === clauseIndex ? clause : c)),
    });
  }

  function addClause(rowIndex: number): void {
    const row = rows[rowIndex];
    if (!row) return;
    updateRow(rowIndex, {
      ...row,
      conditions: [...row.conditions, emptyConditionClause()],
    });
  }

  function removeClause(rowIndex: number, clauseIndex: number): void {
    const row = rows[rowIndex];
    if (!row) return;
    updateRow(rowIndex, {
      ...row,
      conditions: row.conditions.filter((_, i) => i !== clauseIndex),
    });
  }

  function moveRow(rowIndex: number, delta: number): void {
    const target = rowIndex + delta;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const tmp = next[rowIndex];
    next[rowIndex] = next[target];
    next[target] = tmp;
    onChange(next);
  }

  const valid = conditionalsValid(rows, isHrefValid);

  return (
    <div
      data-testid={`${prefix}-cond-panel-${handlerIndex}`}
      style={{
        marginTop: "8px",
        padding: "10px",
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "4px",
        background: "#fafafa",
      }}
    >
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}>
        {DEV_MSG.SYS_COND_HINT}
      </p>
      {rows.length === 0 ? (
        <p
          data-testid={`${prefix}-cond-empty-${handlerIndex}`}
          style={{ color: catalogColors.empty, margin: "0 0 8px" }}
        >
          {DEV_MSG.SYS_COND_EMPTY}
        </p>
      ) : (
        <table
          data-testid={`${prefix}-cond-table-${handlerIndex}`}
          style={{ width: "100%", borderCollapse: "collapse" }}
        >
          <thead>
            <tr style={{ textAlign: "left", fontSize: "0.85rem" }}>
              <th style={{ padding: "4px" }}>{DEV_MSG.SYS_COND_COL_HREF}</th>
              <th style={{ padding: "4px" }}>{DEV_MSG.SYS_COND_COL_RULES}</th>
              <th style={{ padding: "4px" }}>{DEV_MSG.SYS_COND_COL_ACTIONS}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ci) => (
              <tr key={ci} data-testid={`${prefix}-cond-row-${handlerIndex}-${ci}`}>
                <td style={{ padding: "4px", verticalAlign: "top", minWidth: "18rem" }}>
                  <input
                    type="text"
                    data-testid={`${prefix}-cond-href-${handlerIndex}-${ci}`}
                    aria-label={`${DEV_MSG.SYS_COND_COL_HREF} ${handlerName || handlerIndex} ${ci}`}
                    style={{ ...inputStyle, width: "100%", fontFamily: "monospace" }}
                    value={row.href}
                    disabled={disabled}
                    onChange={(e) => updateRow(ci, { ...row, href: e.target.value })}
                  />
                </td>
                <td style={{ padding: "4px", verticalAlign: "top" }}>
                  {row.conditions.length === 0 ? (
                    <p
                      data-testid={`${prefix}-cond-clause-empty-${handlerIndex}-${ci}`}
                      style={{ color: catalogColors.empty, margin: "0 0 4px" }}
                    >
                      {DEV_MSG.SYS_COND_RULE_EMPTY}
                    </p>
                  ) : (
                    row.conditions.map((clause, qi) => (
                      <div
                        key={qi}
                        data-testid={`${prefix}-cond-clause-${handlerIndex}-${ci}-${qi}`}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "4px",
                          alignItems: "center",
                          marginBottom: "4px",
                        }}
                      >
                        <input
                          type="text"
                          data-testid={`${prefix}-cond-var-${handlerIndex}-${ci}-${qi}`}
                          aria-label={DEV_MSG.SYS_COND_RULE_VAR}
                          style={{ ...inputStyle, width: "8rem", fontFamily: "monospace" }}
                          value={clause.variable}
                          disabled={disabled}
                          onChange={(e) =>
                            updateClause(ci, qi, { ...clause, variable: e.target.value })
                          }
                        />
                        <input
                          type="text"
                          data-testid={`${prefix}-cond-op-${handlerIndex}-${ci}-${qi}`}
                          aria-label={DEV_MSG.SYS_COND_RULE_OP}
                          style={{ ...inputStyle, width: "5rem", fontFamily: "monospace" }}
                          value={clause.operator}
                          disabled={disabled}
                          onChange={(e) =>
                            updateClause(ci, qi, { ...clause, operator: e.target.value })
                          }
                        />
                        <input
                          type="text"
                          data-testid={`${prefix}-cond-val-${handlerIndex}-${ci}-${qi}`}
                          aria-label={DEV_MSG.SYS_COND_RULE_VALUE}
                          style={{ ...inputStyle, width: "8rem", fontFamily: "monospace" }}
                          value={clause.value}
                          disabled={disabled}
                          onChange={(e) =>
                            updateClause(ci, qi, { ...clause, value: e.target.value })
                          }
                        />
                        <select
                          data-testid={`${prefix}-cond-bool-${handlerIndex}-${ci}-${qi}`}
                          aria-label={DEV_MSG.SYS_COND_RULE_BOOL}
                          style={inputStyle}
                          value={clause.booleanOperator}
                          disabled={disabled}
                          onChange={(e) =>
                            updateClause(ci, qi, {
                              ...clause,
                              booleanOperator: e.target.value,
                            })
                          }
                        >
                          <option value="AND">AND</option>
                          <option value="OR">OR</option>
                        </select>
                        <button
                          type="button"
                          data-testid={`${prefix}-cond-clause-remove-${handlerIndex}-${ci}-${qi}`}
                          aria-label={`${DEV_MSG.SYS_COND_RULE_REMOVE} ${qi + 1}`}
                          disabled={disabled}
                          onClick={() => removeClause(ci, qi)}
                          style={disabled ? disabledRemoveStyle : removeButtonStyle}
                        >
                          {DEV_MSG.SYS_COND_RULE_REMOVE}
                        </button>
                      </div>
                    ))
                  )}
                  <button
                    type="button"
                    data-testid={`${prefix}-cond-clause-add-${handlerIndex}-${ci}`}
                    disabled={disabled}
                    onClick={() => addClause(ci)}
                    style={smallButtonStyle}
                  >
                    {DEV_MSG.SYS_COND_ADD_RULE}
                  </button>
                </td>
                <td style={{ padding: "4px", verticalAlign: "top" }}>
                  <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      data-testid={`${prefix}-cond-up-${handlerIndex}-${ci}`}
                      aria-label={`${DEV_MSG.SYS_COND_UP} ${ci + 1}`}
                      disabled={disabled || ci === 0}
                      onClick={() => moveRow(ci, -1)}
                      style={smallButtonStyle}
                    >
                      {DEV_MSG.SYS_COND_UP}
                    </button>
                    <button
                      type="button"
                      data-testid={`${prefix}-cond-down-${handlerIndex}-${ci}`}
                      aria-label={`${DEV_MSG.SYS_COND_DOWN} ${ci + 1}`}
                      disabled={disabled || ci === rows.length - 1}
                      onClick={() => moveRow(ci, 1)}
                      style={smallButtonStyle}
                    >
                      {DEV_MSG.SYS_COND_DOWN}
                    </button>
                    <button
                      type="button"
                      data-testid={`${prefix}-cond-remove-${handlerIndex}-${ci}`}
                      aria-label={`${DEV_MSG.SYS_COND_REMOVE} ${ci + 1}`}
                      disabled={disabled}
                      onClick={() => onChange(rows.filter((_, i) => i !== ci))}
                      style={disabled ? disabledRemoveStyle : removeButtonStyle}
                    >
                      {DEV_MSG.SYS_COND_REMOVE}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!valid ? (
        <p
          role="status"
          data-testid={`${prefix}-cond-invalid-${handlerIndex}`}
          style={{ color: catalogColors.error, fontSize: "0.85rem", margin: "6px 0 0" }}
        >
          {DEV_MSG.SYS_COND_INVALID}
        </p>
      ) : null}
      <button
        type="button"
        data-testid={`${prefix}-cond-add-${handlerIndex}`}
        disabled={disabled}
        onClick={() => onChange([...rows, emptyConditionalDraft(defaultConditionalHref)])}
        style={{
          marginTop: "8px",
          padding: "6px 12px",
          background: disabled ? catalogColors.disabled : catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: disabled ? "not-allowed" : "pointer",
        }}
      >
        {DEV_MSG.SYS_COND_ADD}
      </button>
    </div>
  );
}
