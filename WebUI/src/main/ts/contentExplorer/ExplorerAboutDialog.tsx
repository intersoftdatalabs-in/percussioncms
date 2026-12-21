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

import React, { useRef } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export interface ExplorerAboutDialogProps {
  onClose: () => void;
}

/**
 * Help → About modal for Content Explorer (#8764, parent #4530).
 *
 * <p>Replaces the unconditional native alert in
 * {@code ContentExplorerShell}. Accessible title/body via
 * {@code aria-labelledby} / {@code aria-describedby}; Escape and the Close
 * button dismiss, Enter activates the focused Close button. Mirrors
 * {@code PurgeConfirmDialog} overlay/focus-trap styling.</p>
 */
export function ExplorerAboutDialog({
  onClose,
}: ExplorerAboutDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onClose);
  useDialogFocusTrap(true, rootRef, closeRef);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-about-title"
      aria-describedby="explorer-about-body"
      data-testid="explorer-about"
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
      <div
        style={{
          background: "#fff",
          color: "#0f172a",
          minWidth: 280,
          maxWidth: 480,
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
      >
        <h2 id="explorer-about-title" style={{ fontSize: 16, margin: "0 0 12px" }}>
          {message(EXPLORER_MSG.MENU_HELP_ABOUT)}
        </h2>
        <p
          id="explorer-about-body"
          data-testid="explorer-about-body"
          style={{ margin: "0 0 16px", fontSize: 14 }}
        >
          {message(EXPLORER_MSG.MENU_HELP_ABOUT_BODY)}
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={closeRef}
            data-testid="explorer-about-close"
            onClick={onClose}
          >
            {message(EXPLORER_MSG.MENU_HELP_ABOUT_CLOSE)}
          </button>
        </div>
      </div>
    </div>
  );
}
