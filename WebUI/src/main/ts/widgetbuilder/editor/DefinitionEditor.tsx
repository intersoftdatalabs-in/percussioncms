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

import React, { useState } from "react";
import { message } from "../../i18n/message";
import type { WidgetDefinition, WidgetField } from "../types";

const K = {
  SAVE: "perc.ui.widgetbuilder.modern@Save",
  VALIDATE: "perc.ui.widgetbuilder.modern@Validate",
  CANCEL: "perc.ui.widgetbuilder.modern@Cancel",
  ADD_FIELD: "perc.ui.widgetbuilder.modern@Add Field",
  LABEL_REQUIRED: "perc.ui.widgetbuilder.modern@Label Required",
  PREFIX_REQUIRED: "perc.ui.widgetbuilder.modern@Prefix Required",
  LABEL: "perc.ui.widgetbuilder.modern@Label",
  PREFIX: "perc.ui.widgetbuilder.modern@Prefix",
  VERSION: "perc.ui.widgetbuilder.modern@Version",
  AUTHOR: "perc.ui.widgetbuilder.modern@Author",
  PUBLISHER_URL: "perc.ui.widgetbuilder.modern@Publisher URL",
  DESCRIPTION: "perc.ui.widgetbuilder.modern@Description",
  RESPONSIVE: "perc.ui.widgetbuilder.modern@Responsive",
  WIDGET_HTML: "perc.ui.widgetbuilder.modern@Widget HTML",
  JS_RESOURCES: "perc.ui.widgetbuilder.modern@JS resources (one per line)",
  CSS_RESOURCES: "perc.ui.widgetbuilder.modern@CSS resources (one per line)",
  TOOLTIP_MESSAGE: "perc.ui.widgetbuilder.modern@Tooltip Message",
  WIDGET_TRAY_ICON: "perc.ui.widgetbuilder.modern@Widget Tray Icon Path",
  FIELDS: "perc.ui.widgetbuilder.modern@Fields",
  FIELD_NAME: "perc.ui.widgetbuilder.modern@Field name",
  FIELD_LABEL: "perc.ui.widgetbuilder.modern@Field label",
  REMOVE_FIELD: "perc.ui.widgetbuilder.modern@Remove Field",
  MOVE_UP: "perc.ui.widgetbuilder.modern@Move Up",
  MOVE_DOWN: "perc.ui.widgetbuilder.modern@Move Down",
  FIELD_TYPE: "perc.ui.widgetbuilder.modern@Field type",
};

export interface DefinitionEditorProps {
  value: WidgetDefinition;
  busy?: boolean;
  messages?: string[];
  status?: string | null;
  onChange: (next: WidgetDefinition) => void;
  onSave: () => void;
  onValidate: () => void;
  onCancel: () => void;
}

// Mirrors PSWidgetBuilderFieldData.FieldType on the backend.
const fieldTypes = [
  "TEXT",
  "TEXT_AREA",
  "RICH_TEXT",
  "IMAGE",
  "IMAGE_LINK",
  "FILE",
  "FILE_LINK",
  "PAGE",
  "PAGE_LINK",
  "DATE",
];

export function DefinitionEditor({
  value,
  busy,
  messages = [],
  status,
  onChange,
  onSave,
  onValidate,
  onCancel,
}: DefinitionEditorProps): React.ReactElement {
  const [fieldName, setFieldName] = useState("");
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldType, setFieldType] = useState(fieldTypes[0]);
  const [clientErrors, setClientErrors] = useState<string[]>([]);

  const set = <K extends keyof WidgetDefinition>(key: K, v: WidgetDefinition[K]) => {
    onChange({ ...value, [key]: v });
    if (key === "label" || key === "prefix") {
      setClientErrors([]);
    }
  };

  const requiredFieldErrors = (): string[] => {
    const errors: string[] = [];
    if (!value.label.trim()) {
      errors.push(message(K.LABEL_REQUIRED));
    }
    if (!value.prefix.trim()) {
      errors.push(message(K.PREFIX_REQUIRED));
    }
    return errors;
  };

  const canSubmit =
    value.label.trim().length > 0 && value.prefix.trim().length > 0;

  const guardRequired = (action: () => void): void => {
    const errors = requiredFieldErrors();
    if (errors.length > 0) {
      setClientErrors(errors);
      return;
    }
    setClientErrors([]);
    action();
  };

  const addField = () => {
    if (!fieldName.trim()) {
      return;
    }
    // name and label are distinct (PSWidgetBuilderFieldData): the author may
    // give a human label different from the storage name; blank label falls
    // back to the name so simple fields stay one-input.
    const fields: WidgetField[] = [
      ...value.fieldsList.fields,
      {
        name: fieldName.trim(),
        type: fieldType,
        label: fieldLabel.trim() || fieldName.trim(),
      },
    ];
    onChange({ ...value, fieldsList: { fields } });
    setFieldName("");
    setFieldLabel("");
  };

  const removeField = (index: number) => {
    const fields = value.fieldsList.fields.filter((_, i) => i !== index);
    onChange({ ...value, fieldsList: { fields } });
  };

  const updateField = (index: number, patch: Partial<WidgetField>) => {
    const fields = value.fieldsList.fields.map((f, i) =>
      i === index ? { ...f, ...patch } : f,
    );
    onChange({ ...value, fieldsList: { fields } });
  };

  const moveField = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    const fields = [...value.fieldsList.fields];
    if (target < 0 || target >= fields.length) {
      return;
    }
    const [moved] = fields.splice(index, 1);
    fields.splice(target, 0, moved);
    onChange({ ...value, fieldsList: { fields } });
  };

  const row: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    marginBottom: 12,
    maxWidth: 560,
  };

  const displayMessages = [...clientErrors, ...messages];

  return (
    <div data-testid="wb-definition-editor">
      <div style={row}>
        <label htmlFor="wb-label">{message(K.LABEL)}</label>
        <input
          id="wb-label"
          value={value.label}
          onChange={(e) => set("label", e.target.value)}
          required
          aria-required="true"
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-prefix">{message(K.PREFIX)}</label>
        <input
          id="wb-prefix"
          value={value.prefix}
          onChange={(e) => set("prefix", e.target.value)}
          required
          aria-required="true"
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-version">{message(K.VERSION)}</label>
        <input
          id="wb-version"
          value={value.version}
          onChange={(e) => set("version", e.target.value)}
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-author">{message(K.AUTHOR)}</label>
        <input
          id="wb-author"
          value={value.author}
          onChange={(e) => set("author", e.target.value)}
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-url">{message(K.PUBLISHER_URL)}</label>
        <input
          id="wb-url"
          value={value.publisherUrl}
          onChange={(e) => set("publisherUrl", e.target.value)}
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-desc">{message(K.DESCRIPTION)}</label>
        <textarea
          id="wb-desc"
          rows={3}
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-tooltip">{message(K.TOOLTIP_MESSAGE)}</label>
        <input
          id="wb-tooltip"
          data-testid="wb-tooltip"
          value={value.toolTipMessage}
          onChange={(e) => set("toolTipMessage", e.target.value)}
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-icon">{message(K.WIDGET_TRAY_ICON)}</label>
        <input
          id="wb-icon"
          data-testid="wb-icon"
          value={value.widgetTrayCustomizedIconPath}
          onChange={(e) => set("widgetTrayCustomizedIconPath", e.target.value)}
        />
      </div>
      <div style={row}>
        <label>
          <input
            type="checkbox"
            checked={value.responsive}
            onChange={(e) => set("responsive", e.target.checked)}
          />{" "}
          {message(K.RESPONSIVE)}
        </label>
      </div>
      <div style={row}>
        <label htmlFor="wb-html">{message(K.WIDGET_HTML)}</label>
        <textarea
          id="wb-html"
          rows={8}
          value={value.widgetHtml}
          onChange={(e) => set("widgetHtml", e.target.value)}
          style={{ fontFamily: "monospace" }}
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-js">{message(K.JS_RESOURCES)}</label>
        <textarea
          id="wb-js"
          rows={3}
          value={value.jsFileList.resourceList.join("\n")}
          onChange={(e) =>
            set("jsFileList", {
              resourceList: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
            })
          }
        />
      </div>
      <div style={row}>
        <label htmlFor="wb-css">{message(K.CSS_RESOURCES)}</label>
        <textarea
          id="wb-css"
          rows={3}
          value={value.cssFileList.resourceList.join("\n")}
          onChange={(e) =>
            set("cssFileList", {
              resourceList: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean),
            })
          }
        />
      </div>

      <fieldset style={{ marginBottom: 16 }}>
        <legend>{message(K.FIELDS)}</legend>
        <ul>
          {value.fieldsList.fields.map((f, i) => (
            <li
              // Index-only key: the name is inline-editable, so embedding it
              // in the key would remount the row (and drop input focus) on
              // every keystroke.
              key={i}
              data-testid={`wb-field-row-${i}`}
              style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}
            >
              <input
                aria-label={message(K.FIELD_NAME)}
                data-testid={`wb-field-name-${i}`}
                value={f.name}
                onChange={(e) => updateField(i, { name: e.target.value })}
              />
              <input
                aria-label={message(K.FIELD_LABEL)}
                data-testid={`wb-field-label-${i}`}
                value={f.label ?? ""}
                onChange={(e) => updateField(i, { label: e.target.value })}
              />
              <select
                aria-label={message(K.FIELD_TYPE)}
                data-testid={`wb-field-type-${i}`}
                value={f.type}
                onChange={(e) => updateField(i, { type: e.target.value })}
              >
                {fieldTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid={`wb-field-move-up-${i}`}
                disabled={i === 0}
                onClick={() => moveField(i, -1)}
              >
                {message(K.MOVE_UP)}
              </button>
              <button
                type="button"
                data-testid={`wb-field-move-down-${i}`}
                disabled={i === value.fieldsList.fields.length - 1}
                onClick={() => moveField(i, 1)}
              >
                {message(K.MOVE_DOWN)}
              </button>
              <button
                type="button"
                data-testid={`wb-field-remove-${i}`}
                aria-label={message(K.REMOVE_FIELD)}
                title={message(K.REMOVE_FIELD)}
                onClick={() => removeField(i)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            data-testid="wb-add-field-name"
            placeholder={message(K.FIELD_NAME)}
            aria-label={message(K.FIELD_NAME)}
            value={fieldName}
            onChange={(e) => setFieldName(e.target.value)}
          />
          <input
            data-testid="wb-add-field-label"
            placeholder={message(K.FIELD_LABEL)}
            aria-label={message(K.FIELD_LABEL)}
            value={fieldLabel}
            onChange={(e) => setFieldLabel(e.target.value)}
          />
          <select
            data-testid="wb-add-field-type"
            aria-label={message(K.FIELD_TYPE)}
            value={fieldType}
            onChange={(e) => setFieldType(e.target.value)}
          >
            {fieldTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="wb-add-field-btn"
            onClick={addField}
          >
            {message(K.ADD_FIELD)}
          </button>
        </div>
      </fieldset>

      {displayMessages.length > 0 && (
        <ul role="alert" style={{ color: "#a00" }}>
          {displayMessages.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
      {status && <p role="status">{status}</p>}

      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          disabled={busy || !canSubmit}
          onClick={() => guardRequired(onValidate)}
        >
          {message(K.VALIDATE)}
        </button>
        <button
          type="button"
          disabled={busy || !canSubmit}
          onClick={() => guardRequired(onSave)}
        >
          {message(K.SAVE)}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          {message(K.CANCEL)}
        </button>
      </div>
    </div>
  );
}
