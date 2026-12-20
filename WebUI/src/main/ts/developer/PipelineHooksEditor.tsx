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
import type { ExtensionDef } from "../api/developer/types";
import { catalogColors, errorAlert } from "./catalogStyles";
import { DEV_MSG } from "./messages";
import {
  HOOK_ON_ERROR_CONTINUE,
  HOOK_ON_ERROR_FAIL,
  HOOK_SOURCE_CMS_ITEM_STATUS,
  HOOK_SOURCE_COOKIE,
  HOOK_SOURCE_HEADER,
  HOOK_SOURCE_LITERAL,
  HOOK_SOURCE_OPTIONS,
  HOOK_SOURCE_REQUEST_PARAM,
  HOOK_SOURCE_USER_CONTEXT,
  HOOK_TYPE_BOOLEAN,
  HOOK_TYPE_DATE,
  HOOK_TYPE_NUMBER,
  HOOK_TYPE_OPTIONS,
  HOOK_TYPE_STRING,
  emptyHookDraft,
  emptyHookParamDraft,
  type PipelineHookDraft,
  type PipelineHookParamDraft,
  type PipelineHooksDraft,
} from "./pipelineHooks";

export interface PipelineHooksEditorProps {
  draft: PipelineHooksDraft;
  onChange: (next: PipelineHooksDraft) => void;
  disabled: boolean;
  busy: boolean;
  extensionCatalog: ExtensionDef[];
  extensionCatalogError?: string | null;
  onSave: () => void;
  notice: string | null;
  error: string | null;
}

const fieldLabel: React.CSSProperties = {
  display: "block",
  fontWeight: 600,
  marginBottom: "4px",
  fontSize: "0.85rem",
};

const textInput: React.CSSProperties = {
  width: "100%",
  padding: "6px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  fontSize: "0.9rem",
  boxSizing: "border-box",
};

const hookCard: React.CSSProperties = {
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "6px",
  padding: "12px",
  marginBottom: "12px",
  background: catalogColors.surface,
};

const paramRowStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1.1fr 1.4fr 0.9fr 0.9fr auto",
  gap: "8px",
  alignItems: "end",
  marginBottom: "8px",
};

const smallButton: React.CSSProperties = {
  padding: "4px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: catalogColors.surface,
  color: catalogColors.text,
  cursor: "pointer",
  fontSize: "0.8rem",
};

const primaryButton: React.CSSProperties = {
  padding: "8px 14px",
  border: "none",
  borderRadius: "4px",
  background: catalogColors.accent,
  color: "#fff",
  cursor: "pointer",
  fontWeight: 600,
};

const disabledPrimary: React.CSSProperties = {
  ...primaryButton,
  background: catalogColors.disabled,
  cursor: "not-allowed",
};

const successNotice: React.CSSProperties = {
  color: catalogColors.accent,
  marginBottom: "12px",
  fontSize: "0.9rem",
};

export function catalogExtensionRefs(catalog: ExtensionDef[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ext of catalog || []) {
    const ref = (ext?.fqn || "").trim();
    if (ref && !seen.has(ref)) {
      seen.add(ref);
      out.push(ref);
    }
  }
  return out;
}

export function sourceLabel(value: string): string {
  switch (value) {
    case HOOK_SOURCE_REQUEST_PARAM:
      return DEV_MSG.PIPE_HOOKS_SOURCE_REQUEST;
    case HOOK_SOURCE_USER_CONTEXT:
      return DEV_MSG.PIPE_HOOKS_SOURCE_USER_CONTEXT;
    case HOOK_SOURCE_HEADER:
      return DEV_MSG.PIPE_HOOKS_SOURCE_HEADER;
    case HOOK_SOURCE_COOKIE:
      return DEV_MSG.PIPE_HOOKS_SOURCE_COOKIE;
    case HOOK_SOURCE_CMS_ITEM_STATUS:
      return DEV_MSG.PIPE_HOOKS_SOURCE_CMS_ITEM_STATUS;
    default:
      return DEV_MSG.PIPE_HOOKS_SOURCE_LITERAL;
  }
}

export function typeLabel(value: string): string {
  if (value === HOOK_TYPE_NUMBER) return DEV_MSG.PIPE_HOOKS_PARAM_TYPE_NUMBER;
  if (value === HOOK_TYPE_BOOLEAN) return DEV_MSG.PIPE_HOOKS_PARAM_TYPE_BOOLEAN;
  if (value === HOOK_TYPE_DATE) return DEV_MSG.PIPE_HOOKS_PARAM_TYPE_DATE;
  return DEV_MSG.PIPE_HOOKS_PARAM_TYPE_STRING;
}

interface ParamRowProps {
  phase: "pre" | "post";
  hookIndex: number;
  paramIndex: number;
  param: PipelineHookParamDraft;
  disabled: boolean;
  onChange: (next: PipelineHookParamDraft) => void;
  onRemove: () => void;
}

function HookParamRow({
  phase,
  hookIndex,
  paramIndex,
  param,
  disabled,
  onChange,
  onRemove,
}: ParamRowProps): React.ReactElement {
  const prefix = `developer-pipe-hooks-${phase}-${hookIndex}-param-${paramIndex}`;
  const isLiteralSource = !param.source || param.source === HOOK_SOURCE_LITERAL;
  return (
    <div style={paramRowStyle} data-testid={prefix}>
      <div>
        <label htmlFor={`${prefix}-name`} style={fieldLabel}>
          {DEV_MSG.PIPE_HOOKS_PARAM_NAME}
        </label>
        <input
          id={`${prefix}-name`}
          data-testid={`${prefix}-name`}
          value={param.name}
          disabled={disabled}
          onChange={(e) => onChange({ ...param, name: e.target.value })}
          style={textInput}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-value`} style={fieldLabel}>
          {isLiteralSource ? DEV_MSG.PIPE_HOOKS_PARAM_VALUE : DEV_MSG.PIPE_HOOKS_SOURCE_NAME}
        </label>
        <input
          id={`${prefix}-value`}
          data-testid={`${prefix}-value`}
          value={param.value}
          disabled={disabled}
          onChange={(e) => onChange({ ...param, value: e.target.value })}
          style={textInput}
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor={`${prefix}-source`} style={fieldLabel}>
          {DEV_MSG.PIPE_HOOKS_PARAM_SOURCE}
        </label>
        <select
          id={`${prefix}-source`}
          data-testid={`${prefix}-source`}
          value={param.source}
          disabled={disabled}
          onChange={(e) => onChange({ ...param, source: e.target.value })}
          style={textInput}
        >
          {HOOK_SOURCE_OPTIONS.map((source) => (
            <option key={source} value={source}>
              {sourceLabel(source)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${prefix}-type`} style={fieldLabel}>
          {DEV_MSG.PIPE_HOOKS_PARAM_TYPE}
        </label>
        <select
          id={`${prefix}-type`}
          data-testid={`${prefix}-type`}
          value={param.valueType}
          disabled={disabled}
          onChange={(e) => onChange({ ...param, valueType: e.target.value })}
          style={textInput}
        >
          {HOOK_TYPE_OPTIONS.map((type) => (
            <option key={type} value={type}>
              {typeLabel(type)}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        data-testid={`${prefix}-remove`}
        aria-label={DEV_MSG.PIPE_HOOKS_REMOVE_PARAM}
        title={DEV_MSG.PIPE_HOOKS_REMOVE_PARAM}
        disabled={disabled}
        onClick={onRemove}
        style={smallButton}
      >
        ×
      </button>
    </div>
  );
}

interface HookRowProps {
  phase: "pre" | "post";
  index: number;
  count: number;
  hook: PipelineHookDraft;
  disabled: boolean;
  datalistId: string;
  onChange: (next: PipelineHookDraft) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}

function HookRow({
  phase,
  index,
  count,
  hook,
  disabled,
  datalistId,
  onChange,
  onMove,
  onRemove,
}: HookRowProps): React.ReactElement {
  const prefix = `developer-pipe-hooks-${phase}-${index}`;
  const updateParam = (paramIndex: number, next: PipelineHookParamDraft) => {
    const parameters = hook.parameters.map((p, i) => (i === paramIndex ? next : p));
    onChange({ ...hook, parameters });
  };
  const removeParam = (paramIndex: number) => {
    onChange({ ...hook, parameters: hook.parameters.filter((_, i) => i !== paramIndex) });
  };
  const addParam = () => {
    onChange({ ...hook, parameters: [...hook.parameters, emptyHookParamDraft()] });
  };

  return (
    <div style={hookCard} data-testid={prefix}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
        <strong>
          {phase === "pre" ? DEV_MSG.PIPE_HOOKS_PRE : DEV_MSG.PIPE_HOOKS_POST} #{index + 1}
        </strong>
        <div style={{ display: "flex", gap: "6px" }}>
          <button
            type="button"
            data-testid={`${prefix}-up`}
            aria-label={DEV_MSG.PIPE_HOOKS_UP}
            title={DEV_MSG.PIPE_HOOKS_UP}
            disabled={disabled || index === 0}
            onClick={() => onMove(-1)}
            style={smallButton}
          >
            ↑
          </button>
          <button
            type="button"
            data-testid={`${prefix}-down`}
            aria-label={DEV_MSG.PIPE_HOOKS_DOWN}
            title={DEV_MSG.PIPE_HOOKS_DOWN}
            disabled={disabled || index === count - 1}
            onClick={() => onMove(1)}
            style={smallButton}
          >
            ↓
          </button>
          <button
            type="button"
            data-testid={`${prefix}-remove`}
            aria-label={DEV_MSG.PIPE_HOOKS_REMOVE_HOOK}
            title={DEV_MSG.PIPE_HOOKS_REMOVE_HOOK}
            disabled={disabled}
            onClick={onRemove}
            style={smallButton}
          >
            {DEV_MSG.PIPE_HOOKS_REMOVE_HOOK}
          </button>
        </div>
      </div>

      <div style={{ marginBottom: "8px" }}>
        <label htmlFor={`${prefix}-extension`} style={fieldLabel}>
          {DEV_MSG.PIPE_HOOKS_REF}
        </label>
        <input
          id={`${prefix}-extension`}
          data-testid={`${prefix}-extension`}
          value={hook.extensionRef}
          disabled={disabled}
          onChange={(e) => onChange({ ...hook, extensionRef: e.target.value })}
          style={textInput}
          placeholder={DEV_MSG.PIPE_HOOKS_REF_PLACEHOLDER}
          list={datalistId}
          autoComplete="off"
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr 1fr", gap: "8px" }}>
        <div style={{ marginBottom: "8px" }}>
          <label htmlFor={`${prefix}-name`} style={fieldLabel}>
            {DEV_MSG.PIPE_HOOKS_NAME}
          </label>
          <input
            id={`${prefix}-name`}
            data-testid={`${prefix}-name`}
            value={hook.name}
            disabled={disabled}
            onChange={(e) => onChange({ ...hook, name: e.target.value })}
            style={textInput}
            autoComplete="off"
          />
        </div>
        <div style={{ marginBottom: "8px" }}>
          <label htmlFor={`${prefix}-condition`} style={fieldLabel}>
            {DEV_MSG.PIPE_HOOKS_CONDITION}
          </label>
          <input
            id={`${prefix}-condition`}
            data-testid={`${prefix}-condition`}
            value={hook.condition}
            disabled={disabled}
            onChange={(e) => onChange({ ...hook, condition: e.target.value })}
            style={textInput}
            placeholder={DEV_MSG.PIPE_HOOKS_CONDITION_PLACEHOLDER}
            autoComplete="off"
          />
        </div>
        <div style={{ marginBottom: "8px" }}>
          <label htmlFor={`${prefix}-on-error`} style={fieldLabel}>
            {DEV_MSG.PIPE_HOOKS_ON_ERROR}
          </label>
          <select
            id={`${prefix}-on-error`}
            data-testid={`${prefix}-on-error`}
            value={hook.onError}
            disabled={disabled}
            onChange={(e) => onChange({ ...hook, onError: e.target.value })}
            style={textInput}
          >
            <option value={HOOK_ON_ERROR_FAIL}>{DEV_MSG.PIPE_HOOKS_ON_ERROR_FAIL}</option>
            <option value={HOOK_ON_ERROR_CONTINUE}>
              {DEV_MSG.PIPE_HOOKS_ON_ERROR_CONTINUE}
            </option>
          </select>
        </div>
      </div>

      <div style={{ marginTop: "4px" }}>
        <strong style={{ fontSize: "0.85rem" }}>{DEV_MSG.PIPE_HOOKS_PARAMS}</strong>
        {hook.parameters.length === 0 ? (
          <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "4px 0" }}>
            {DEV_MSG.PIPE_HOOKS_PARAMS_EMPTY}
          </p>
        ) : (
          <div style={{ marginTop: "8px" }}>
            {hook.parameters.map((param, paramIndex) => (
              <HookParamRow
                key={`${prefix}-param-${paramIndex}`}
                phase={phase}
                hookIndex={index}
                paramIndex={paramIndex}
                param={param}
                disabled={disabled}
                onChange={(next) => updateParam(paramIndex, next)}
                onRemove={() => removeParam(paramIndex)}
              />
            ))}
          </div>
        )}
        <button
          type="button"
          data-testid={`${prefix}-param-add`}
          aria-label={DEV_MSG.PIPE_HOOKS_ADD_PARAM}
          disabled={disabled}
          onClick={addParam}
          style={smallButton}
        >
          {DEV_MSG.PIPE_HOOKS_ADD_PARAM}
        </button>
      </div>
    </div>
  );
}

export function PipelineHooksEditor({
  draft,
  onChange,
  disabled,
  busy,
  extensionCatalog,
  extensionCatalogError,
  onSave,
  notice,
  error,
}: PipelineHooksEditorProps): React.ReactElement {
  const datalistId = "developer-pipe-hooks-extensions";
  const catalogRefs = catalogExtensionRefs(extensionCatalog);

  const setPhase = (phase: "pre" | "post", list: PipelineHookDraft[]) => {
    onChange(phase === "pre" ? { ...draft, pre: list } : { ...draft, post: list });
  };

  const renderPhase = (phase: "pre" | "post") => {
    const list = phase === "pre" ? draft.pre : draft.post;
    const addLabel = phase === "pre" ? DEV_MSG.PIPE_HOOKS_ADD_PRE : DEV_MSG.PIPE_HOOKS_ADD_POST;
    return (
      <div data-testid={`developer-pipe-hooks-${phase}`}>
        <h4 style={{ fontSize: "0.95rem", marginBottom: "8px" }}>
          {phase === "pre" ? DEV_MSG.PIPE_HOOKS_PRE : DEV_MSG.PIPE_HOOKS_POST}
        </h4>
        {list.length === 0 ? (
          <p
            data-testid={`developer-pipe-hooks-${phase}-empty`}
            style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
          >
            {DEV_MSG.PIPE_HOOKS_EMPTY}
          </p>
        ) : (
          <div data-testid={`developer-pipe-hooks-${phase}-list`}>
            {list.map((hook, index) => (
              <HookRow
                key={`${phase}-${index}`}
                phase={phase}
                index={index}
                count={list.length}
                hook={hook}
                disabled={disabled || busy}
                datalistId={datalistId}
                onChange={(updated) =>
                  setPhase(
                    phase,
                    list.map((h, i) => (i === index ? updated : h)),
                  )
                }
                onMove={(delta) => {
                  const target = index + delta;
                  if (target < 0 || target >= list.length) return;
                  const next = [...list];
                  const [row] = next.splice(index, 1);
                  next.splice(target, 0, row);
                  setPhase(phase, next);
                }}
                onRemove={() => setPhase(phase, list.filter((_, i) => i !== index))}
              />
            ))}
          </div>
        )}
        <button
          type="button"
          data-testid={`developer-pipe-hooks-${phase}-add`}
          aria-label={addLabel}
          disabled={disabled || busy}
          onClick={() => setPhase(phase, [...list, emptyHookDraft()])}
          style={smallButton}
        >
          {addLabel}
        </button>
      </div>
    );
  };

  return (
    <section style={{ marginBottom: "16px" }} data-testid="developer-pipe-hooks">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.PIPE_HOOKS}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.PIPE_HOOKS_HINT}</p>
      <datalist id={datalistId}>
        {catalogRefs.map((ref) => (
          <option key={ref} value={ref} />
        ))}
      </datalist>
      {extensionCatalogError ? (
        <p
          role="status"
          data-testid="developer-pipe-hooks-catalog-error"
          style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
        >
          {extensionCatalogError}
        </p>
      ) : null}
      {renderPhase("pre")}
      <div style={{ height: "12px" }} />
      {renderPhase("post")}
      <button
        type="button"
        data-testid="developer-pipe-hooks-save"
        aria-label={DEV_MSG.PIPE_HOOKS_SAVE}
        disabled={disabled || busy}
        onClick={onSave}
        style={disabled || busy ? disabledPrimary : primaryButton}
      >
        {busy ? DEV_MSG.PIPE_HOOKS_SAVING : DEV_MSG.PIPE_HOOKS_SAVE}
      </button>
      {notice ? (
        <div
          role="status"
          data-testid="developer-pipe-hooks-notice"
          style={{ ...successNotice, marginTop: "12px" }}
        >
          {notice}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          data-testid="developer-pipe-hooks-error"
          style={{ ...errorAlert, marginTop: "12px" }}
        >
          {error}
        </div>
      ) : null}
    </section>
  );
}
