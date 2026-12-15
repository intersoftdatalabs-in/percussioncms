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

import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  emptyFieldRuleExpressionTexts,
  fieldRuleExpressionTextsEqual,
  fieldRuleExpressionsToTexts,
  getContentTypeFieldRuleExpressions,
  getSharedFieldRuleExpressions,
  getSystemDefFieldRuleExpressions,
  parseFieldRuleLine,
  replaceContentTypeFieldRuleExpressions,
  replaceSharedFieldRuleExpressions,
  replaceSystemDefFieldRuleExpressions,
  textsToFieldRuleExpressions,
  type ContentTypeFieldRuleExpressions,
  type FieldRuleExpressionTexts,
} from "../api/developer/contentTypeFieldRules";
import type { ContentTypeFieldSummary } from "../api/developer/types";
import { isApiError } from "../api/client";
import { catalogColors } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const textareaStyle: React.CSSProperties = {
  ...inputStyle,
  fontFamily: "monospace",
  minHeight: "4.5rem",
  resize: "vertical",
};

export type ContentTypeFieldRulesHandle = {
  isDirty: () => boolean;
  save: () => Promise<void>;
  /** Restore drafts from the last loaded snapshot (Cancel without saving). */
  reset: () => void;
};

function fieldNames(fields: ContentTypeFieldSummary[]): string[] {
  const names: string[] = [];
  for (const f of fields) {
    const n = (f.name || "").trim();
    if (n && !names.includes(n)) {
      names.push(n);
    }
  }
  return names;
}

function FieldRuleTextarea({
  id,
  testId,
  label,
  hint,
  value,
  canEdit,
  onChange,
}: {
  id: string;
  testId: string;
  label: string;
  hint: string;
  value: string;
  canEdit: boolean;
  onChange: (next: string) => void;
}): React.ReactElement {
  return (
    <div style={{ marginTop: "12px" }}>
      <label htmlFor={id} style={{ display: "block", marginBottom: 4 }}>
        {label}
      </label>
      <p style={{ color: catalogColors.muted, fontSize: "0.8rem", margin: "0 0 6px" }}>{hint}</p>
      <textarea
        id={id}
        data-testid={testId}
        style={textareaStyle}
        value={value}
        disabled={!canEdit}
        readOnly={!canEdit}
        aria-disabled={canEdit ? undefined : true}
        onChange={(e) => {
          if (!canEdit) {
            return;
          }
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

function splitRuleRows(value: string): string[] {
  if (!value) {
    return [];
  }
  return value.split(/\r?\n/);
}

function readOnlyRowError(line: string): string | null {
  if (!line.trim()) {
    return null;
  }
  try {
    parseFieldRuleLine(line, "readOnlyRules");
    return null;
  } catch (err: unknown) {
    return err instanceof Error ? err.message : String(err);
  }
}

function ReadOnlyRulesEditor({
  value,
  canEdit,
  onChange,
  testIdPrefix,
}: {
  value: string;
  canEdit: boolean;
  onChange: (next: string) => void;
  testIdPrefix: string;
}): React.ReactElement {
  const prefix = `${testIdPrefix}-readonly`;
  const [rows, setRows] = useState<string[]>(() => splitRuleRows(value));
  const lastEmittedRef = useRef(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setRows(splitRuleRows(value));
    }
  }, [value]);

  useEffect(() => {
    if (!canEdit) {
      lastEmittedRef.current = value;
      setRows(splitRuleRows(value));
    }
  }, [canEdit, value]);

  function commit(next: string[]) {
    setRows(next);
    const joined = next.join("\n");
    lastEmittedRef.current = joined;
    onChange(joined);
  }

  function updateRow(index: number, text: string) {
    if (!canEdit) {
      return;
    }
    commit(rows.map((row, i) => (i === index ? text : row)));
  }

  function addRow() {
    if (!canEdit) {
      return;
    }
    commit([...rows, ""]);
  }

  function removeRow(index: number) {
    if (!canEdit) {
      return;
    }
    commit(rows.filter((_, i) => i !== index));
  }

  function moveRow(index: number, delta: -1 | 1) {
    if (!canEdit) {
      return;
    }
    const target = index + delta;
    if (target < 0 || target >= rows.length) {
      return;
    }
    const next = [...rows];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    commit(next);
  }

  return (
    <div style={{ marginTop: "12px" }} data-testid={prefix}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{DEV_MSG.CT_FR_READ_ONLY}</div>
      <p style={{ color: catalogColors.muted, fontSize: "0.8rem", margin: "0 0 6px" }}>
        {DEV_MSG.CT_FR_READ_ONLY_HINT}
      </p>
      {rows.length === 0 ? (
        <p style={{ color: catalogColors.empty, margin: "0 0 6px" }} data-testid={`${prefix}-empty`}>
          {DEV_MSG.CT_FR_READ_ONLY_EMPTY}
        </p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {rows.map((row, i) => {
            const rowError = readOnlyRowError(row);
            return (
              <li
                key={`${prefix}-row-${i}`}
                data-testid={`${prefix}-row-${i}`}
                style={{ marginBottom: "8px" }}
              >
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="text"
                    data-testid={`${prefix}-input-${i}`}
                    aria-label={`${DEV_MSG.CT_FR_READ_ONLY_RULE} ${i}`}
                    style={inputStyle}
                    value={row}
                    disabled={!canEdit}
                    readOnly={!canEdit}
                    aria-invalid={rowError != null ? true : undefined}
                    onChange={(e) => updateRow(i, e.target.value)}
                  />
                  <button
                    type="button"
                    data-testid={`${prefix}-up-${i}`}
                    aria-label={`${DEV_MSG.CT_FR_READ_ONLY_MOVE_UP} ${i}`}
                    disabled={!canEdit || i === 0}
                    onClick={() => moveRow(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    data-testid={`${prefix}-down-${i}`}
                    aria-label={`${DEV_MSG.CT_FR_READ_ONLY_MOVE_DOWN} ${i}`}
                    disabled={!canEdit || i === rows.length - 1}
                    onClick={() => moveRow(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    data-testid={`${prefix}-remove-${i}`}
                    aria-label={`${DEV_MSG.CT_FR_READ_ONLY_REMOVE} ${i}`}
                    disabled={!canEdit}
                    onClick={() => removeRow(i)}
                  >
                    ×
                  </button>
                </div>
                {rowError != null ? (
                  <div
                    role="alert"
                    data-testid={`${prefix}-error-${i}`}
                    style={{ color: catalogColors.error, fontSize: "0.8rem", marginTop: 4 }}
                  >
                    {rowError}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        data-testid={`${prefix}-add`}
        disabled={!canEdit}
        onClick={addRow}
      >
        {DEV_MSG.CT_FR_READ_ONLY_ADD}
      </button>
    </div>
  );
}

export type FieldRulesTarget = "contentType" | "sharedField" | "systemDef";

export const ContentTypeFieldRulesSection = React.forwardRef<
  ContentTypeFieldRulesHandle,
  {
    idOrName: string;
    fields: ContentTypeFieldSummary[];
    canEdit: boolean;
    onDirtyChange?: (dirty: boolean) => void;
    onLockLost?: () => void;
    /** Which REST resource backs the rule expressions; defaults to content types. */
    target?: FieldRulesTarget;
    /** Test-id namespace for editor controls; defaults to {@code developer-ct-fr}. */
    testIdPrefix?: string;
    /** Test-id for the section element; defaults to {@code developer-ct-field-rule-expressions}. */
    sectionTestId?: string;
    /** Section hint override (defaults to the content-type wording). */
    hint?: string;
    /** Optional action rendered beside the section heading (e.g. a per-section Save). */
    headerAction?: React.ReactNode;
  }
>(function ContentTypeFieldRulesSection(
  {
    idOrName,
    fields,
    canEdit,
    onDirtyChange,
    onLockLost,
    target = "contentType",
    testIdPrefix = "developer-ct-fr",
    sectionTestId = "developer-ct-field-rule-expressions",
    hint = DEV_MSG.CT_FIELD_RULES_HINT,
    headerAction,
  },
  ref,
): React.ReactElement {
  const names = fieldNames(fields);
  const catalogKey = names.join("|");
  const [selected, setSelected] = useState(names[0] || "");
  const [drafts, setDrafts] = useState<Record<string, FieldRuleExpressionTexts>>({});
  const [loaded, setLoaded] = useState<Record<string, FieldRuleExpressionTexts>>({});
  const [busyField, setBusyField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ruleEditorRevision, setRuleEditorRevision] = useState(0);
  const onDirtyChangeRef = useRef(onDirtyChange);
  const onLockLostRef = useRef(onLockLost);

  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
  }, [onDirtyChange]);

  useEffect(() => {
    onLockLostRef.current = onLockLost;
  }, [onLockLost]);

  useEffect(() => {
    setDrafts({});
    setLoaded({});
    setError(null);
    setBusyField(null);
    setSelected(names[0] || "");
    setRuleEditorRevision((n) => n + 1);
  }, [idOrName, catalogKey]);

  useEffect(() => {
    if (!selected) {
      return;
    }
    if (loaded[selected] != null) {
      return;
    }
    const fieldName = selected;
    let cancelled = false;
    setBusyField(fieldName);
    setError(null);
    loadRuleExpressions(fieldName)
      .then((env) => {
        if (cancelled) return;
        const texts = fieldRuleExpressionsToTexts(env);
        setLoaded((prev) => ({ ...prev, [fieldName]: texts }));
        setDrafts((prev) => (prev[fieldName] != null ? prev : { ...prev, [fieldName]: texts }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.CT_FR_LOAD_ERROR));
        const empty = emptyFieldRuleExpressionTexts();
        setLoaded((prev) => ({ ...prev, [fieldName]: empty }));
        setDrafts((prev) => (prev[fieldName] != null ? prev : { ...prev, [fieldName]: empty }));
      })
      .finally(() => {
        if (!cancelled) {
          setBusyField(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName, selected, loaded[selected], target]);

  function loadRuleExpressions(fieldName: string) {
    if (target === "sharedField") {
      return getSharedFieldRuleExpressions(idOrName, fieldName);
    }
    if (target === "systemDef") {
      return getSystemDefFieldRuleExpressions(fieldName);
    }
    return getContentTypeFieldRuleExpressions(idOrName, fieldName);
  }

  function saveRuleExpressions(fieldName: string, body: ContentTypeFieldRuleExpressions) {
    if (target === "sharedField") {
      return replaceSharedFieldRuleExpressions(idOrName, fieldName, body);
    }
    if (target === "systemDef") {
      return replaceSystemDefFieldRuleExpressions(fieldName, body);
    }
    return replaceContentTypeFieldRuleExpressions(idOrName, fieldName, body);
  }

  const dirtyFields = names.filter((n) => {
    const d = drafts[n];
    const l = loaded[n];
    if (d == null || l == null) {
      return false;
    }
    return !fieldRuleExpressionTextsEqual(d, l);
  });
  const dirty = dirtyFields.length > 0;

  useEffect(() => {
    onDirtyChangeRef.current?.(dirty);
  }, [dirty]);

  const current = drafts[selected] ?? emptyFieldRuleExpressionTexts();

  function patchDraft(patch: Partial<FieldRuleExpressionTexts>) {
    if (!canEdit || !selected) {
      return;
    }
    setError(null);
    setDrafts((prev) => ({
      ...prev,
      [selected]: { ...(prev[selected] ?? emptyFieldRuleExpressionTexts()), ...patch },
    }));
  }

  async function save(): Promise<void> {
    if (!dirty) {
      return;
    }
    for (const fieldName of dirtyFields) {
      const texts = drafts[fieldName];
      if (!texts) {
        continue;
      }
      let body;
      try {
        body = textsToFieldRuleExpressions(fieldName, texts);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(`${DEV_MSG.CT_FR_PARSE_ERROR} ${msg}`);
        throw err;
      }
      try {
        const saved = await saveRuleExpressions(fieldName, body);
        const nextTexts = fieldRuleExpressionsToTexts(saved);
        setLoaded((prev) => ({ ...prev, [fieldName]: nextTexts }));
        setDrafts((prev) => ({ ...prev, [fieldName]: nextTexts }));
        setRuleEditorRevision((n) => n + 1);
      } catch (err: unknown) {
        if (isApiError(err) && err.status === 409) {
          onLockLostRef.current?.();
        }
        setError(panelErrMsg(err, DEV_MSG.CT_FR_SAVE_ERROR));
        throw err;
      }
    }
  }

  function reset(): void {
    setDrafts({ ...loaded });
    setError(null);
    setRuleEditorRevision((n) => n + 1);
  }

  useImperativeHandle(
    ref,
    () => ({
      isDirty: () => dirty,
      save,
      reset,
    }),
    // save closes over dirtyFields/drafts; rebind when those change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dirty, dirtyFields.join("|"), drafts, Object.keys(loaded).join("|"), idOrName],
  );

  return (
    <section style={{ marginBottom: "16px" }} data-testid={sectionTestId}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_FIELD_RULES}</h3>
        {headerAction}
      </div>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{hint}</p>
      {error ? (
        <div role="alert" data-testid={`${testIdPrefix}-error`} style={{ color: catalogColors.error }}>
          {error}
        </div>
      ) : null}
      {names.length === 0 ? (
        <p style={{ color: catalogColors.empty }} data-testid={`${testIdPrefix}-empty`}>
          {DEV_MSG.CT_NONE}
        </p>
      ) : (
        <>
          <div style={{ marginTop: "8px", maxWidth: "24rem" }}>
            <label htmlFor={`${testIdPrefix}-field`} style={{ display: "block", marginBottom: 4 }}>
              {DEV_MSG.CT_FR_FIELD}
            </label>
            <select
              id={`${testIdPrefix}-field`}
              data-testid={`${testIdPrefix}-field`}
              style={inputStyle}
              value={selected}
              disabled={names.length === 0}
              onChange={(e) => {
                setError(null);
                setSelected(e.target.value);
              }}
            >
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          {busyField === selected ? (
            <div data-testid={`${testIdPrefix}-loading`} style={{ marginTop: "8px" }}>
              {DEV_MSG.CT_FR_LOADING}
            </div>
          ) : null}
          <FieldRuleTextarea
            id={`${testIdPrefix}-validation`}
            testId={`${testIdPrefix}-validation`}
            label={DEV_MSG.CT_FR_VALIDATION}
            hint={DEV_MSG.CT_FR_VALIDATION_HINT}
            value={current.validation}
            canEdit={canEdit}
            onChange={(validation) => patchDraft({ validation })}
          />
          <FieldRuleTextarea
            id={`${testIdPrefix}-apply-when`}
            testId={`${testIdPrefix}-apply-when`}
            label={DEV_MSG.CT_FR_APPLY_WHEN}
            hint={DEV_MSG.CT_FR_APPLY_WHEN_HINT}
            value={current.applyWhen}
            canEdit={canEdit}
            onChange={(applyWhen) => patchDraft({ applyWhen })}
          />
          <div style={{ marginTop: "8px" }}>
            <label htmlFor={`${testIdPrefix}-apply-when-if-empty`} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                id={`${testIdPrefix}-apply-when-if-empty`}
                data-testid={`${testIdPrefix}-apply-when-if-empty`}
                type="checkbox"
                checked={Boolean(current.applyWhenIfFieldEmpty)}
                disabled={!canEdit}
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  patchDraft({ applyWhenIfFieldEmpty: e.target.checked });
                }}
              />
              {DEV_MSG.CT_FR_APPLY_WHEN_IF_EMPTY}
            </label>
          </div>
          <FieldRuleTextarea
            id={`${testIdPrefix}-visibility`}
            testId={`${testIdPrefix}-visibility`}
            label={DEV_MSG.CT_FR_VISIBILITY}
            hint={DEV_MSG.CT_FR_VISIBILITY_HINT}
            value={current.visibility}
            canEdit={canEdit}
            onChange={(visibility) => patchDraft({ visibility })}
          />
          <ReadOnlyRulesEditor
            key={`${idOrName}:${selected}:${ruleEditorRevision}`}
            value={current.readOnlyRules}
            canEdit={canEdit}
            onChange={(readOnlyRules) => patchDraft({ readOnlyRules })}
            testIdPrefix={testIdPrefix}
          />
          <FieldRuleTextarea
            id={`${testIdPrefix}-input`}
            testId={`${testIdPrefix}-input`}
            label={DEV_MSG.CT_FR_INPUT}
            hint={DEV_MSG.CT_FR_TRANSLATION_HINT}
            value={current.inputTranslation}
            canEdit={canEdit}
            onChange={(inputTranslation) => patchDraft({ inputTranslation })}
          />
          <FieldRuleTextarea
            id={`${testIdPrefix}-output`}
            testId={`${testIdPrefix}-output`}
            label={DEV_MSG.CT_FR_OUTPUT}
            hint={DEV_MSG.CT_FR_TRANSLATION_HINT}
            value={current.outputTranslation}
            canEdit={canEdit}
            onChange={(outputTranslation) => patchDraft({ outputTranslation })}
          />
        </>
      )}
    </section>
  );
});
