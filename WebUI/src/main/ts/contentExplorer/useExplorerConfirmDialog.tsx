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

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ExplorerConfirmDialog } from "./ExplorerConfirmDialog";
import { EXPLORER_MSG } from "./messages";
import { message } from "../i18n/message";

export interface ExplorerConfirmDialogs {
  /**
   * Ask via the in-app confirm dialog instead of the blocking native
   * confirm. Resolves true only on an explicit OK; Cancel / Escape,
   * a displaced second request, and unmount resolve false (fail-closed).
   */
  confirm: (body: string) => Promise<boolean>;
  /** Dialog element to render inside the owning component's return. */
  element: React.ReactElement;
  /**
   * Whether a confirmation is currently open. Hosts that register
   * document-level keyboard shortcuts (or other background interaction
   * handlers) must suspend them while this is true, so chords cannot
   * mutate state behind the focus-trapped modal.
   */
  isOpen: boolean;
}

/**
 * Promise-based in-app confirm shared by singleton hosts (#8769, parent
 * #4530): EditorHost, ArchitectureShell, GoogleSetupWidget, and
 * WidgetBuilderApp.
 *
 * <p>Mirrors the Publishing (#8766/#8767) and Admin (#8768) hooks: the
 * former blocking native confirm calls resolve through the accessible
 * {@code ExplorerConfirmDialog} modal (focus trap, Escape cancels,
 * initial focus on Cancel). A second request resolves the displaced
 * promise fail-closed, and unmount resolves any pending promise
 * fail-closed, so no action can run on a missing answer.</p>
 *
 * <p>An optional {@code resetKey} (#9368) cancels any pending confirmation
 * fail-closed and clears the dialog when it changes (for example when the
 * host switches to another item), so a confirmation opened for one item can
 * never approve an action against the next.</p>
 */
export function useExplorerConfirmDialog(
  testIdPrefix: string,
  resetKey?: string | number | null,
): ExplorerConfirmDialogs {
  const [confirmBody, setConfirmBody] = useState<string | null>(null);
  const confirmResolveRef = useRef<((confirmed: boolean) => void) | null>(
    null,
  );

  const confirm = useCallback((body: string) => {
    return new Promise<boolean>((resolve) => {
      const previous = confirmResolveRef.current;
      confirmResolveRef.current = resolve;
      setConfirmBody(body);
      if (previous) {
        previous(false);
      }
    });
  }, []);

  const finishConfirm = useCallback((confirmed: boolean) => {
    const resolve = confirmResolveRef.current;
    confirmResolveRef.current = null;
    setConfirmBody(null);
    if (resolve) {
      resolve(confirmed);
    }
  }, []);

  useEffect(() => {
    return () => {
      const confirmResolve = confirmResolveRef.current;
      confirmResolveRef.current = null;
      if (confirmResolve) {
        confirmResolve(false);
      }
    };
  }, []);

  const resetKeyRef = useRef(resetKey);
  useEffect(() => {
    if (resetKeyRef.current === resetKey) {
      return;
    }
    resetKeyRef.current = resetKey;
    const confirmResolve = confirmResolveRef.current;
    confirmResolveRef.current = null;
    setConfirmBody(null);
    if (confirmResolve) {
      confirmResolve(false);
    }
  }, [resetKey]);

  const element = (
    <>
      {confirmBody != null ? (
        <ExplorerConfirmDialog
          title={message(EXPLORER_MSG.CONFIRM_DIALOG_TITLE)}
          body={confirmBody}
          testIdPrefix={testIdPrefix}
          onConfirm={() => finishConfirm(true)}
          onCancel={() => finishConfirm(false)}
        />
      ) : null}
    </>
  );

  return { confirm, element, isOpen: confirmBody != null };
}
