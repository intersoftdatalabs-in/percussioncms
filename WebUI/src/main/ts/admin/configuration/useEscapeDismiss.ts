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

import { useEffect, useRef } from "react";

/**
 * Escape-to-dismiss handling for the Configuration Catalog panels (#9562). Panels register
 * while open; Escape dismisses the most recently opened panel first (for example the import
 * panel over the detail panel), so stacked panels close one layer at a time.
 *
 * <p>The handler returns whether it consumed the Escape. A consumed Escape stops
 * propagation at {@code document} (#9656): React commits a confirm dialog opened by
 * the handler synchronously during the same keydown dispatch, so letting the event
 * bubble on to {@code window} would instantly cancel that just-opened dialog via its
 * own Escape handler. A handler that is suspended because a modal confirm already
 * owns Escape returns {@code false} and propagation continues to that dialog.</p>
 */

type EscapeDismissHandler = () => boolean;

const escapeHandlers: EscapeDismissHandler[] = [];
let listenerInstalled = false;

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) {
    return;
  }
  // During IME composition Escape cancels the composition; keyCode 229 is the legacy
  // "IME processing" marker some browsers still report (#9483 pattern).
  if (event.isComposing || event.keyCode === 229) {
    return;
  }
  const handler = escapeHandlers[escapeHandlers.length - 1];
  if (!handler) {
    return;
  }
  event.preventDefault();
  if (handler()) {
    event.stopPropagation();
  }
}

function attachListener(): void {
  if (listenerInstalled || typeof document === "undefined") {
    return;
  }
  document.addEventListener("keydown", onDocumentKeyDown);
  listenerInstalled = true;
}

function detachListenerIfIdle(): void {
  if (!listenerInstalled || escapeHandlers.length > 0 || typeof document === "undefined") {
    return;
  }
  document.removeEventListener("keydown", onDocumentKeyDown);
  listenerInstalled = false;
}

/**
 * Registers an Escape-key dismiss handler while `active` is true. The handler is always the
 * latest callback (via a ref) and is removed when the panel closes or unmounts. The shared
 * document keydown listener is attached on the first active registration and detached again
 * once the last active handler is removed (#9605).
 */
export function useEscapeDismiss(active: boolean, onDismiss: EscapeDismissHandler): void {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const handler: EscapeDismissHandler = () => dismissRef.current();
    escapeHandlers.push(handler);
    attachListener();
    return () => {
      const index = escapeHandlers.lastIndexOf(handler);
      if (index >= 0) {
        escapeHandlers.splice(index, 1);
      }
      detachListenerIfIdle();
    };
  }, [active]);
}

/**
 * Returns focus to the control that opened a dismissed panel, when it is still mounted.
 */
export function restoreFocusTo(target: HTMLElement | null): void {
  if (target && target.isConnected && typeof target.focus === "function") {
    target.focus();
  }
}
