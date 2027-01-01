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
 * Create-template-from-page dialog for the visual editor (#9802,
 * parent #8960).
 *
 * <p>Controlled shell only: the host owns the session guards, the
 * {@code createFromPage} write, the post-create refresh, and the
 * success notice. This component collects and validates the new
 * template name (mirroring the server contract) and reports server
 * rejections (for example a duplicate name) through the {@code error}
 * slot so the dialog stays open with the reason visible.</p>
 */

import React, { useRef, useState } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { DESIGN_MSG } from "../design/messages";
import { message } from "../i18n/message";
import { createFromPageNameError } from "./createTemplateFromPage";
import { ASSEMBLY_MSG } from "./messages";

export interface CreateTemplateFromPageDialogProps {
  busy: boolean;
  /** Server/validation rejection text from the host; empty when none. */
  error: string;
  onConfirm: (templateName: string) => void;
  onCancel: () => void;
}

export function CreateTemplateFromPageDialog({
  busy,
  error,
  onConfirm,
  onCancel,
}: CreateTemplateFromPageDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useDialogEscape(true, busy, onCancel);
  useDialogFocusTrap(true, rootRef, nameRef);

  const shownError = localError || error;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="assembly-create-from-page-title"
      aria-describedby="assembly-create-from-page-hint"
      data-testid="assembly-create-from-page-dialog"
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
          if (busy) {
            return;
          }
          const invalid = createFromPageNameError(name);
          if (invalid != null) {
            setLocalError(
              message(
                invalid === "required"
                  ? DESIGN_MSG.TPL_CREATE_NAME_REQUIRED
                  : invalid === "spaces"
                    ? DESIGN_MSG.TPL_CREATE_NAME_SPACES
                    : DESIGN_MSG.TPL_CREATE_NAME_FORMAT,
              ),
            );
            return;
          }
          setLocalError(null);
          onConfirm(name.trim());
        }}
      >
        <h2
          id="assembly-create-from-page-title"
          style={{ fontSize: 16, margin: "0 0 12px" }}
        >
          {message(ASSEMBLY_MSG.CREATE_FROM_PAGE_ACTION)}
        </h2>
        <p
          id="assembly-create-from-page-hint"
          style={{ fontSize: 13, margin: "0 0 12px" }}
        >
          {message(ASSEMBLY_MSG.CREATE_FROM_PAGE_HINT)}
        </p>
        <label
          htmlFor="assembly-create-from-page-name"
          style={{ display: "block", fontSize: 13 }}
        >
          {message(DESIGN_MSG.PT_CREATE_NAME)}
          <input
            id="assembly-create-from-page-name"
            ref={nameRef}
            data-testid="assembly-create-from-page-name"
            value={name}
            disabled={busy}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value);
              if (localError) {
                setLocalError(null);
              }
            }}
            style={{ display: "block", width: "100%", marginTop: 6, padding: 6, boxSizing: "border-box" }}
          />
        </label>
        {shownError ? (
          <p
            data-testid="assembly-create-from-page-error"
            role="alert"
            style={{ fontSize: 13, color: "#b91c1c", margin: "12px 0 0" }}
          >
            {shownError}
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
            data-testid="assembly-create-from-page-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {message(ASSEMBLY_MSG.SLOT_CANCEL)}
          </button>
          <button
            type="submit"
            data-testid="assembly-create-from-page-confirm"
            disabled={busy}
          >
            {message(DESIGN_MSG.PT_CREATE_SUBMIT)}
          </button>
        </div>
      </form>
    </div>
  );
}
