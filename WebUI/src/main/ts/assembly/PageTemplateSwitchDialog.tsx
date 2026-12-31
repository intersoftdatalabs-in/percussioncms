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

/**
 * Persisted page-template switch dialog for the visual editor
 * (#9661, parent #8960).
 *
 * <p>Distinct from the Explorer change-template dialog and from the
 * host's preview-only template selector: confirming writes the page's
 * persisted {@code templateid} through the existing page
 * {@code changeTemplate} PUT, and the region-override warning names
 * the saved page-owned overrides that may not map onto the chosen
 * target (or says they could not be checked when the target layout is
 * unavailable). The host owns choice loading, the warning summary,
 * every session guard, and the post-switch refresh; this component is
 * a controlled dialog shell (Escape/focus-trap like its peers).</p>
 */

import React, { useRef } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { EXPLORER_MSG } from "../contentExplorer/messages";
import { message } from "../i18n/message";
import { ASSEMBLY_MSG } from "./messages";
import type { PageTemplateSwitchWarning } from "./pageTemplateSwitch";

export interface PageTemplateSwitchDialogProps {
  choices: readonly { id: string; name: string }[];
  currentId: string;
  currentName: string | null;
  value: string;
  onChange: (templateId: string) => void;
  warning: PageTemplateSwitchWarning | null;
  warningLoading: boolean;
  busy: boolean;
  error: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function PageTemplateSwitchDialog({
  choices,
  currentId,
  currentName,
  value,
  onChange,
  warning,
  warningLoading,
  busy,
  error,
  onConfirm,
  onCancel,
}: PageTemplateSwitchDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);

  useDialogEscape(true, busy, onCancel);
  useDialogFocusTrap(true, rootRef, selectRef);

  const confirmDisabled =
    busy || warningLoading || !value.trim() || value === currentId;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="assembly-page-template-switch-title"
      data-testid="assembly-page-template-switch-dialog"
      data-current-template-id={currentId}
      data-selected-template-id={value}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 40,
      }}
    >
      <form
        style={{
          background: "#fff",
          color: "#0f172a",
          minWidth: 300,
          maxWidth: 440,
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirmDisabled) {
            onConfirm();
          }
        }}
      >
        <h2
          id="assembly-page-template-switch-title"
          style={{ fontSize: 16, margin: "0 0 12px" }}
        >
          {message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_TITLE)}
        </h2>
        {currentName ? (
          <p
            data-testid="assembly-page-template-switch-current"
            style={{ fontSize: 13, margin: "0 0 8px" }}
          >
            {message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_CURRENT, [currentName])}
          </p>
        ) : null}
        <label
          htmlFor="assembly-page-template-switch-select"
          style={{ display: "block", fontSize: 13 }}
        >
          {message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_LABEL)}
          <select
            id="assembly-page-template-switch-select"
            ref={selectRef}
            data-testid="assembly-page-template-switch-select"
            value={value}
            disabled={busy}
            onChange={(e) => onChange(e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 6, padding: 6 }}
          >
            {choices.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
                {row.id === currentId
                  ? ` (${message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_CURRENT)})`
                  : ""}
              </option>
            ))}
          </select>
        </label>
        {warningLoading ? (
          <p
            data-testid="assembly-page-template-switch-warning-loading"
            role="status"
            style={{ fontSize: 13 }}
          >
            {message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_WARNING_LOADING)}
          </p>
        ) : warning != null && !warning.sourceKnown ? (
          <p
            data-testid="assembly-page-template-switch-warning"
            data-warning-target-known="false"
            data-source-known="false"
            data-at-risk-regions=""
            role="alert"
            style={{ fontSize: 13 }}
          >
            {message(ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_WARNING_UNKNOWN_SOURCE)}
          </p>
        ) : warning != null && warning.atRiskNames.length > 0 ? (
          <p
            data-testid="assembly-page-template-switch-warning"
            data-warning-target-known={warning.targetKnown ? "true" : "false"}
            data-source-known="true"
            data-at-risk-regions={warning.atRiskNames.join(",")}
            role="alert"
            style={{ fontSize: 13 }}
          >
            {message(
              warning.targetKnown
                ? ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_WARNING_RISK
                : ASSEMBLY_MSG.PAGE_TEMPLATE_SWITCH_WARNING_UNKNOWN,
              [
                (warning.targetKnown
                  ? warning.atRiskNames
                  : warning.overrideNames
                ).join(", "),
              ],
            )}
          </p>
        ) : null}
        {error ? (
          <p
            data-testid="assembly-page-template-switch-error"
            role="alert"
            style={{ fontSize: 13 }}
          >
            {error}
          </p>
        ) : null}
        <div
          style={{
            display: "flex",
            gap: 8,
            marginTop: 16,
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            data-testid="assembly-page-template-switch-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {message(ASSEMBLY_MSG.SLOT_CANCEL)}
          </button>
          <button
            type="submit"
            data-testid="assembly-page-template-switch-confirm"
            disabled={confirmDisabled}
          >
            {message(EXPLORER_MSG.CHANGE_PAGE_TEMPLATE_SAVE)}
          </button>
        </div>
      </form>
    </div>
  );
}
