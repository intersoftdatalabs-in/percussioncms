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

import React, { useEffect, useState } from "react";
import { message, MSG } from "../i18n/message";

export type GadgetSettingValue = string | number | undefined;

export type GadgetSettings = Record<string, GadgetSettingValue>;

interface SettingField {
  key: string;
  label: string;
  type: "text" | "number";
}

const COMMON_TITLE_FIELD: SettingField = {
  key: "title",
  label: message(MSG.GADGET_SETTINGS_FIELD_TITLE),
  type: "text",
};

/**
 * Per-gadget editable settings. Keys map 1:1 onto the React widget props
 * (Dashboard passes {@code widgetConfig.settings} as component props), so a
 * saved value flows straight into the gadget on next render.
 */
const SETTINGS_SCHEMA: Record<string, SettingField[]> = {
  activity: [
    COMMON_TITLE_FIELD,
    { key: "path", label: message(MSG.GADGET_SETTINGS_FIELD_PATH), type: "text" },
    { key: "duration", label: message(MSG.GADGET_SETTINGS_FIELD_DAYS), type: "number" },
  ],
  workflow: [
    COMMON_TITLE_FIELD,
    { key: "path", label: message(MSG.GADGET_SETTINGS_FIELD_PATH), type: "text" },
    {
      key: "workflow",
      label: message(MSG.GADGET_SETTINGS_FIELD_WORKFLOW),
      type: "text",
    },
  ],
  "assets-status": [
    COMMON_TITLE_FIELD,
    { key: "path", label: message(MSG.GADGET_SETTINGS_FIELD_PATH), type: "text" },
    {
      key: "workflow",
      label: message(MSG.GADGET_SETTINGS_FIELD_WORKFLOW),
      type: "text",
    },
  ],
  "forms-tracker": [
    COMMON_TITLE_FIELD,
    { key: "site", label: message(MSG.GADGET_SETTINGS_FIELD_SITE), type: "text" },
  ],
  comments: [
    COMMON_TITLE_FIELD,
    {
      key: "maxComments",
      label: message(MSG.GADGET_SETTINGS_FIELD_MAX_ITEMS),
      type: "number",
    },
  ],
  traffic: [
    COMMON_TITLE_FIELD,
    {
      key: "daysRange",
      label: message(MSG.GADGET_SETTINGS_FIELD_DAYS),
      type: "number",
    },
  ],
  effectiveness: [
    COMMON_TITLE_FIELD,
    {
      key: "durationDays",
      label: message(MSG.GADGET_SETTINGS_FIELD_DAYS),
      type: "number",
    },
  ],
  iframe: [
    COMMON_TITLE_FIELD,
    { key: "src", label: message(MSG.GADGET_SETTINGS_FIELD_URL), type: "text" },
  ],
};

function fieldsFor(gadgetId: string): SettingField[] {
  return SETTINGS_SCHEMA[gadgetId] ?? [COMMON_TITLE_FIELD];
}

export interface GadgetSettingsModalProps {
  isOpen: boolean;
  gadgetId: string;
  gadgetName: string;
  initialSettings?: Record<string, unknown>;
  onSave: (settings: GadgetSettings) => void;
  onClose: () => void;
}

/**
 * Edit-settings dialog for a dashboard gadget (classic "Edit Settings" menu
 * item). Edits the gadget's persisted {@code settings} so features like site
 * selection or gadget defaults can be configured per tile.
 */
export const GadgetSettingsModal: React.FC<GadgetSettingsModalProps> = ({
  isOpen,
  gadgetId,
  gadgetName,
  initialSettings,
  onSave,
  onClose,
}) => {
  const fields = fieldsFor(gadgetId);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    const next: Record<string, string> = {};
    for (const field of fields) {
      const raw = initialSettings?.[field.key];
      next[field.key] = raw === undefined || raw === null ? "" : String(raw);
    }
    setValues(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, gadgetId]);

  if (!isOpen) return null;

  const handleSave = () => {
    const settings: GadgetSettings = {};
    for (const field of fields) {
      const raw = (values[field.key] ?? "").trim();
      if (!raw) {
        // Explicit reset (issue #8011): a field that had a saved value when
        // the dialog opened and is now blank removes the persisted prop so
        // the gadget restores its default. Dashboard deletes keys whose
        // value is undefined on merge. A field that was already blank is
        // untouched — omit it so no phantom key is persisted. (This also
        // keeps `<input type="number">` sanitization of intermediate
        // keystrokes ("-", "e", ".") to "" as a skip, not a reset, when
        // there was no previous value.)
        const initialRaw = initialSettings?.[field.key];
        const hadInitial =
          initialRaw !== undefined &&
          initialRaw !== null &&
          String(initialRaw).trim() !== "";
        if (hadInitial) {
          settings[field.key] = undefined;
        }
        continue;
      }
      if (field.type === "number") {
        // <input type="number"> still yields arbitrary text ("-", "e", ".")
        // in some browsers; never persist NaN/Infinity as a setting.
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) continue;
        settings[field.key] = parsed;
      } else {
        settings[field.key] = raw;
      }
    }
    onSave(settings);
  };

  return (
    <div
      data-testid="gadget-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`${message(MSG.GADGET_SETTINGS_TITLE)} — ${gadgetName}`}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: "white",
          borderRadius: "8px",
          width: "90%",
          maxWidth: "480px",
          boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "20px",
            borderBottom: "1px solid #e0e0e0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.25em" }}>
            {message(MSG.GADGET_SETTINGS_TITLE)} — {gadgetName}
          </h2>
          <button
            style={{
              background: "none",
              border: "none",
              fontSize: "1.5em",
              cursor: "pointer",
              color: "#666",
            }}
            onClick={onClose}
            aria-label={message(MSG.GADGET_SETTINGS_CANCEL)}
            data-testid="gadget-settings-cancel"
          >
            ✕
          </button>
        </div>
        <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "12px" }}>
          {fields.map((field) => (
            <label
              key={field.key}
              style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.95em" }}
            >
              <span style={{ fontWeight: 600, color: "#333" }}>{field.label}</span>
              <input
                data-testid={`gadget-settings-field-${field.key}`}
                type={field.type === "number" ? "number" : "text"}
                value={values[field.key] ?? ""}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                style={{
                  padding: "8px 10px",
                  fontSize: "0.95em",
                  border: "1px solid #d0d0d0",
                  borderRadius: "4px",
                  boxSizing: "border-box",
                }}
              />
            </label>
          ))}
        </div>
        <div
          style={{
            padding: "0 20px 20px",
            display: "flex",
            justifyContent: "flex-end",
            gap: "8px",
          }}
        >
          <button
            type="button"
            data-testid="gadget-settings-close"
            onClick={onClose}
            style={{
              padding: "8px 16px",
              backgroundColor: "#f0f0f0",
              color: "#333",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            {message(MSG.GADGET_SETTINGS_CANCEL)}
          </button>
          <button
            type="button"
            data-testid="gadget-settings-save"
            onClick={handleSave}
            style={{
              padding: "8px 16px",
              backgroundColor: "#2196f3",
              color: "white",
              border: "none",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            {message(MSG.GADGET_SETTINGS_SAVE)}
          </button>
        </div>
      </div>
    </div>
  );
};

export default GadgetSettingsModal;
