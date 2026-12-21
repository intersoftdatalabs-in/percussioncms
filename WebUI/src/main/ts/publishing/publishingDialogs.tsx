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
import { ExplorerConfirmDialog } from "../contentExplorer/ExplorerConfirmDialog";
import { ExplorerPromptDialog } from "../contentExplorer/ExplorerPromptDialog";
import { EXPLORER_MSG } from "../contentExplorer/messages";
import { message } from "../i18n/message";

export interface PublishingDialogs {
  /**
   * Ask via the in-app confirm dialog instead of the blocking native
   * confirm. Resolves true only on an explicit OK; Cancel / Escape,
   * a displaced second request, and unmount resolve false (fail-closed).
   */
  confirm: (body: string) => Promise<boolean>;
  /**
   * Ask via the in-app prompt dialog instead of the blocking native
   * prompt. Resolves the entered text on submit; Cancel / Escape, a
   * displaced second request, and unmount resolve null (fail-closed).
   */
  prompt: (label: string, defaultValue?: string) => Promise<string | null>;
  /** Dialog element to render inside the owning component's return. */
  element: React.ReactElement;
}

/**
 * Promise-based in-app confirm/prompt for Publishing (#8766, parent #4530).
 *
 * <p>Mirrors the #8765 AssemblyHost gate: the former unconditional
 * {@code window.confirm} / {@code window.prompt} calls in SiteWorkspace,
 * Runtime, Status, and Design (#8766), plus the design/server editor
 * delete confirms in ServerEditor, ContentListEditor, ContextsPanel,
 * DeliveryTypesPanel, and EditionEditor (#8767), resolve through the accessible
 * {@code ExplorerConfirmDialog} / {@code ExplorerPromptDialog} modals
 * (focus trap, Escape cancels, initial focus on Cancel). A second
 * request resolves the displaced promise fail-closed, and unmount
 * resolves any pending promise fail-closed, so no action can run on a
 * missing answer.</p>
 */
export function usePublishingDialogs(testIdPrefix: string): PublishingDialogs {
  const [confirmBody, setConfirmBody] = useState<string | null>(null);
  const confirmResolveRef = useRef<((confirmed: boolean) => void) | null>(
    null,
  );
  const [promptRequest, setPromptRequest] = useState<{
    label: string;
    defaultValue: string;
  } | null>(null);
  const promptResolveRef = useRef<((value: string | null) => void) | null>(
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

  const prompt = useCallback((label: string, defaultValue = "") => {
    return new Promise<string | null>((resolve) => {
      const previous = promptResolveRef.current;
      promptResolveRef.current = resolve;
      setPromptRequest({ label, defaultValue });
      if (previous) {
        previous(null);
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

  const finishPrompt = useCallback((value: string | null) => {
    const resolve = promptResolveRef.current;
    promptResolveRef.current = null;
    setPromptRequest(null);
    if (resolve) {
      resolve(value);
    }
  }, []);

  useEffect(() => {
    return () => {
      const confirmResolve = confirmResolveRef.current;
      confirmResolveRef.current = null;
      if (confirmResolve) {
        confirmResolve(false);
      }
      const promptResolve = promptResolveRef.current;
      promptResolveRef.current = null;
      if (promptResolve) {
        promptResolve(null);
      }
    };
  }, []);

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
      {promptRequest != null ? (
        <ExplorerPromptDialog
          label={promptRequest.label}
          defaultValue={promptRequest.defaultValue}
          testIdPrefix={`${testIdPrefix}-prompt`}
          onSubmit={(value) => finishPrompt(value)}
          onCancel={() => finishPrompt(null)}
        />
      ) : null}
    </>
  );

  return { confirm, prompt, element };
}
