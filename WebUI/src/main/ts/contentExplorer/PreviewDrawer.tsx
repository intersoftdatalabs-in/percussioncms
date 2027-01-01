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
 * Embedded quick-preview drawer for Content Explorer (#9804, parent #4530).
 *
 * <p>Renders the resolved preview URL inside a sandboxed iframe without
 * leaving the Explorer route. Operators can toggle desktop/mobile viewport,
 * open the preview in a new tab as a fallback, and close with the Close
 * button or Escape. Focus returns to the opener control on close
 * ({@link useDialogEscape}). The preview frame participates in the modal
 * focus trap ({@link useDialogFocusTrap}): Tab from Close enters the frame,
 * Shift+Tab from the first control wraps onto it, and a sentinel tab stop
 * after the frame catches focus leaving the framed document forward and
 * redirects it to the first control so the cycle stays closed (#9804).
 * When no preview URL is available the drawer shows a graceful fallback
 * message instead of a broken frame.</p>
 */

import React, { useEffect, useRef, useState } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";
import type {
  PreviewDrawerModel,
  PreviewViewport,
} from "./previewDrawerModel";

export interface PreviewDrawerProps {
  model: PreviewDrawerModel;
  initialViewport?: PreviewViewport;
  onClose: () => void;
  /** Open-in-new-tab sink (defaults to {@code window.open}). */
  openNewTab?: (url: string) => void;
}

function defaultOpenNewTab(url: string): void {
  if (typeof window === "undefined") {
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

const frameStyle: React.CSSProperties = {
  width: "100%",
  height: "100%",
  border: "0",
  background: "#fff",
};

const mobileFrameStyle: React.CSSProperties = {
  ...frameStyle,
  width: 390,
  maxWidth: "100%",
  margin: "0 auto",
  display: "block",
  boxShadow: "0 0 0 1px rgba(15,23,42,0.18)",
};

/**
 * Quick-preview drawer component. Callers supply a resolved
 * {@link PreviewDrawerModel}; the drawer never issues network requests.
 */
export function PreviewDrawer({
  model,
  initialViewport = "desktop",
  onClose,
  openNewTab = defaultOpenNewTab,
}: PreviewDrawerProps): React.ReactElement {
  const [viewport, setViewport] = useState<PreviewViewport>(initialViewport);
  useEffect(() => {
    setViewport(initialViewport);
  }, [initialViewport]);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const desktopRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onClose);
  useDialogFocusTrap(true, rootRef, closeRef);

  // Focus leaving the preview frame forward (Tab past its last control)
  // lands on the sentinel after the frame; redirect to the first drawer
  // control so keyboard navigation cycles inside the modal instead of
  // escaping to the Explorer behind the overlay (#9804). The sentinel is
  // excluded from the trap list, so Shift+Tab from Desktop still wraps
  // onto the frame itself.
  function focusFirstControl(): void {
    desktopRef.current?.focus();
  }

  const activeUrl =
    viewport === "mobile" ? model.mobileUrl || model.desktopUrl : model.desktopUrl;
  const frameTitle = model.name
    ? `${message(EXPLORER_MSG.PREVIEW_DRAWER_TITLE)} — ${model.name}`
    : message(EXPLORER_MSG.PREVIEW_DRAWER_TITLE);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-preview-drawer-title"
      data-testid="explorer-preview-drawer"
      data-viewport={viewport}
      data-preview-kind={model.kind}
      data-preview-available={model.available ? "true" : "false"}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        justifyContent: "flex-end",
        zIndex: 40,
      }}
    >
      <div
        ref={rootRef}
        style={{
          display: "flex",
          flexDirection: "column",
          width: "min(760px, 92vw)",
          height: "100%",
          background: "#fff",
          color: "#0f172a",
          boxShadow: "-8px 0 24px rgba(0,0,0,0.18)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 12px",
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          <h2
            id="explorer-preview-drawer-title"
            style={{ fontSize: 16, margin: 0, flex: "1 1 auto" }}
          >
            {message(EXPLORER_MSG.PREVIEW_DRAWER_TITLE)}
          </h2>
          <div
            role="group"
            aria-label={message(EXPLORER_MSG.PREVIEW_DRAWER_VIEWPORT_ARIA)}
            data-testid="explorer-preview-viewport-toggle"
            style={{ display: "flex", gap: 4 }}
          >
            <button
              type="button"
              ref={desktopRef}
              data-testid="explorer-preview-viewport-desktop"
              aria-pressed={viewport === "desktop"}
              disabled={!model.available}
              onClick={() => setViewport("desktop")}
            >
              {message(EXPLORER_MSG.PREVIEW_DRAWER_DESKTOP)}
            </button>
            <button
              type="button"
              data-testid="explorer-preview-viewport-mobile"
              aria-pressed={viewport === "mobile"}
              disabled={!model.available}
              onClick={() => setViewport("mobile")}
            >
              {message(EXPLORER_MSG.PREVIEW_DRAWER_MOBILE)}
            </button>
          </div>
          <button
            type="button"
            data-testid="explorer-preview-open-new-tab"
            disabled={!model.available}
            onClick={() => openNewTab(activeUrl)}
          >
            {message(EXPLORER_MSG.PREVIEW_DRAWER_OPEN_NEW_TAB)}
          </button>
          <button
            type="button"
            ref={closeRef}
            data-testid="explorer-preview-close"
            onClick={onClose}
          >
            {message(EXPLORER_MSG.MENU_HELP_ABOUT_CLOSE)}
          </button>
        </div>
        <div
          data-testid="explorer-preview-body"
          style={{
            flex: "1 1 auto",
            minHeight: 0,
            padding: viewport === "mobile" ? 12 : 0,
            background: viewport === "mobile" ? "#f1f5f9" : "#fff",
          }}
        >
          {model.available ? (
            <iframe
              data-testid="explorer-preview-frame"
              // Explicit tab stop so the frame is keyboard-reachable in
              // every browsing context (the trap counts it as the last
              // focusable; see useDialogFocusTrap — #9804).
              tabIndex={0}
              title={frameTitle}
              src={activeUrl}
              sandbox="allow-scripts allow-forms allow-popups"
              referrerPolicy="no-referrer"
              style={viewport === "mobile" ? mobileFrameStyle : frameStyle}
            />
          ) : (
            <div
              role="status"
              data-testid="explorer-preview-fallback"
              style={{ padding: 16, fontSize: 14 }}
            >
              {message(EXPLORER_MSG.PREVIEW_UNAVAILABLE)}
            </div>
          )}
        </div>
        {model.available ? (
          // Sentinel tab stop after the frame: focus leaving the framed
          // document forward lands here and redirects to the first drawer
          // control, closing the modal keyboard cycle (#9804). Excluded
          // from the trap list (data-focus-trap-sentinel) so the frame
          // remains the Shift+Tab wrap target. Never rests focused.
          <div
            tabIndex={0}
            data-focus-trap-sentinel="true"
            data-testid="explorer-preview-trap-sentinel"
            onFocus={focusFirstControl}
            style={{ width: 1, height: 1, overflow: "hidden" }}
          />
        ) : null}
      </div>
    </div>
  );
}
