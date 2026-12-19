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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React from "react";
import { catalogColors } from "./catalogStyles";
import {
  withMultiFieldQuery,
  type DesignFieldPropertyDraft,
} from "./developerFieldProperties";
import { DEV_MSG } from "./messages";

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

export interface DesignFieldPropertiesSectionProps {
  /** Test id prefix: developer-sf or developer-sys. */
  testPrefix: string;
  fields: Array<{ name?: string }>;
  selectedFieldName: string;
  onSelectField: (name: string) => void;
  draft: DesignFieldPropertyDraft | undefined;
  disabled: boolean;
  onChange: (next: DesignFieldPropertyDraft) => void;
}

/**
 * Field properties editor shared by Developer Shared Fields and System Def (#8546).
 * Rendering is disabled when the panel is locked/busy; storage size is display-only
 * on existing fields (set at field creation, matching ContentTypeField parity).
 */
export function DesignFieldPropertiesSection({
  testPrefix,
  fields,
  selectedFieldName,
  onSelectField,
  draft,
  disabled,
  onChange,
}: DesignFieldPropertiesSectionProps): React.ReactElement {
  const namedFields = fields.filter((f) => !!f.name);
  const update = (patch: Partial<DesignFieldPropertyDraft>): void => {
    if (!draft || disabled) return;
    onChange({ ...draft, ...patch });
  };

  return (
    <section
      data-testid={`${testPrefix}-field-properties`}
      style={{
        marginBottom: "16px",
        padding: "12px",
        border: `1px solid ${catalogColors.headerBorder}`,
        borderRadius: "4px",
      }}
    >
      <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{DEV_MSG.FIELD_PROPS}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {DEV_MSG.FIELD_PROPS_HINT}
      </p>
      <div style={{ marginBottom: "12px" }}>
        <label
          htmlFor={`${testPrefix}-fp-field`}
          style={{ display: "block", marginBottom: 4 }}
        >
          {DEV_MSG.FIELD_PROPS_FIELD}
        </label>
        <select
          id={`${testPrefix}-fp-field`}
          data-testid={`${testPrefix}-fp-field`}
          aria-label={DEV_MSG.FIELD_PROPS_FIELD}
          style={inputStyle}
          value={selectedFieldName}
          disabled={disabled || namedFields.length === 0}
          onChange={(e) => onSelectField(e.target.value)}
        >
          {namedFields.length === 0 ? (
            <option value="">{DEV_MSG.FIELD_PROPS_NO_FIELD}</option>
          ) : (
            namedFields.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name}
              </option>
            ))
          )}
        </select>
      </div>
      {!draft ? (
        <p data-testid={`${testPrefix}-fp-empty`} style={{ color: catalogColors.empty }}>
          {DEV_MSG.FIELD_PROPS_NO_FIELD}
        </p>
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(12rem, 1fr))",
              gap: "10px",
              marginBottom: "10px",
            }}
          >
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-label`}>{DEV_MSG.FIELD_PROP_LABEL}</label>
              <input
                id={`${testPrefix}-fp-label`}
                type="text"
                autoComplete="off"
                data-testid={`${testPrefix}-fp-label`}
                style={inputStyle}
                value={draft.label}
                disabled={disabled}
                onChange={(e) => update({ label: e.target.value })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-control`}>{DEV_MSG.FIELD_PROP_CONTROL}</label>
              <input
                id={`${testPrefix}-fp-control`}
                type="text"
                autoComplete="off"
                data-testid={`${testPrefix}-fp-control`}
                style={inputStyle}
                value={draft.control}
                disabled={disabled}
                onChange={(e) => update({ control: e.target.value })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-storage-size`}>
                {DEV_MSG.FIELD_PROP_STORAGE_SIZE}
              </label>
              <input
                id={`${testPrefix}-fp-storage-size`}
                type="text"
                autoComplete="off"
                data-testid={`${testPrefix}-fp-storage-size`}
                style={inputStyle}
                value={draft.storageSize}
                disabled
                readOnly
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-default-value`}>
                {DEV_MSG.FIELD_PROP_DEFAULT_VALUE}
              </label>
              <input
                id={`${testPrefix}-fp-default-value`}
                type="text"
                autoComplete="off"
                data-testid={`${testPrefix}-fp-default-value`}
                style={inputStyle}
                value={draft.defaultValue}
                disabled={disabled}
                onChange={(e) => update({ defaultValue: e.target.value })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-mime-mode`}>
                {DEV_MSG.FIELD_PROP_MIME_MODE}
              </label>
              <select
                id={`${testPrefix}-fp-mime-mode`}
                data-testid={`${testPrefix}-fp-mime-mode`}
                style={inputStyle}
                value={draft.mimeTypeMode}
                disabled={disabled}
                onChange={(e) => {
                  const nextMode = e.target.value;
                  update({
                    mimeTypeMode: nextMode,
                    mimeTypeValue: nextMode === "default" ? "" : draft.mimeTypeValue,
                  });
                }}
              >
                <option value="default">{DEV_MSG.FIELD_PROP_MIME_DEFAULT}</option>
                <option value="fromSelection">{DEV_MSG.FIELD_PROP_MIME_SELECTION}</option>
                <option value="fromExtField">{DEV_MSG.FIELD_PROP_MIME_EXT_FIELD}</option>
                <option value="fromMimeTypeField">{DEV_MSG.FIELD_PROP_MIME_TYPE_FIELD}</option>
              </select>
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-mime-value`}>
                {DEV_MSG.FIELD_PROP_MIME_VALUE}
              </label>
              <input
                id={`${testPrefix}-fp-mime-value`}
                type="text"
                autoComplete="off"
                data-testid={`${testPrefix}-fp-mime-value`}
                style={inputStyle}
                value={draft.mimeTypeValue}
                disabled={disabled || draft.mimeTypeMode === "default"}
                onChange={(e) => update({ mimeTypeValue: e.target.value })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-mnemonic`}>
                {DEV_MSG.FIELD_PROP_MNEMONIC}
              </label>
              <input
                id={`${testPrefix}-fp-mnemonic`}
                type="text"
                maxLength={1}
                autoComplete="off"
                data-testid={`${testPrefix}-fp-mnemonic`}
                style={inputStyle}
                value={draft.mnemonic}
                disabled={disabled}
                onChange={(e) => update({ mnemonic: e.target.value.slice(0, 1) })}
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`${testPrefix}-fp-error-label`}>
                {DEV_MSG.FIELD_PROP_ERROR_LABEL}
              </label>
              <input
                id={`${testPrefix}-fp-error-label`}
                type="text"
                autoComplete="off"
                data-testid={`${testPrefix}-fp-error-label`}
                style={inputStyle}
                value={draft.errorLabel}
                disabled={disabled}
                onChange={(e) => update({ errorLabel: e.target.value })}
              />
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <input
                type="checkbox"
                data-testid={`${testPrefix}-fp-show-preview`}
                checked={draft.showInPreview}
                disabled={disabled}
                onChange={(e) => update({ showInPreview: e.target.checked })}
              />
              {DEV_MSG.FIELD_PROP_SHOW_PREVIEW}
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <input
                type="checkbox"
                data-testid={`${testPrefix}-fp-show-clear-binary`}
                checked={draft.showClearBinary}
                disabled={disabled}
                onChange={(e) => update({ showClearBinary: e.target.checked })}
              />
              {DEV_MSG.FIELD_PROP_SHOW_CLEAR_BINARY}
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <input
                type="checkbox"
                data-testid={`${testPrefix}-fp-multi-field-query`}
                checked={draft.includeInMultiFieldQuery}
                disabled={disabled}
                onChange={(e) => onChange(withMultiFieldQuery(draft, e.target.checked))}
              />
              {DEV_MSG.FIELD_PROP_MULTI_FIELD_QUERY}
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <input
                type="checkbox"
                data-testid={`${testPrefix}-fp-enable-transformation`}
                checked={draft.enableTransformation}
                disabled={disabled}
                onChange={(e) => update({ enableTransformation: e.target.checked })}
              />
              {DEV_MSG.FIELD_PROP_ENABLE_TRANSFORMATION}
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <input
                type="checkbox"
                data-testid={`${testPrefix}-fp-tokenize-search`}
                checked={draft.tokenizeSearchContent}
                disabled={disabled}
                onChange={(e) => update({ tokenizeSearchContent: e.target.checked })}
              />
              {DEV_MSG.FIELD_PROP_TOKENIZE_SEARCH}
            </label>
          </div>
        </>
      )}
    </section>
  );
}
