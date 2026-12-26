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
 * Inline widget-asset image/file upload for the Visual Canvas Layout mode
 * (spec 998 FR-010, #9197).
 *
 * <p>Opens an inline upload panel for one editable widget's asset: resolves
 * the asset id (wire id, or the existing widget-asset usage read for legacy
 * wires that omit it), discovers the asset's image/file fields from its
 * content type, enforces the same client-side NUL / 50 MiB / image-type checks
 * as the Content Editor binary field, and warns before writing to a shared
 * asset with the existing detach action one click away. Failures stay inline
 * and never touch the page working copy.</p>
 */

import React, { useRef, useState } from "react";
import { isSessionRedirectError } from "../api/client";
import { editorBinaryErrorReason } from "../editor/editorBinary";
import { EDITOR_MSG } from "../editor/messages";
import { message } from "../i18n/message";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";
import type { PageWidgetAssetScope } from "./pageLayoutOverrides";
import {
  validateWidgetAssetBinaryFile,
  widgetAssetBinaryAccept,
  widgetAssetLockedByOther,
  type ResolvedWidgetAssetBinary,
  type WidgetAssetBinaryField,
  type WidgetAssetBinaryKind,
  type WidgetAssetBinaryValidation,
} from "./widgetAssetBinary";

export interface WidgetAssetBinaryControlProps {
  regionName: string;
  widgetIndex: number;
  assetScope: PageWidgetAssetScope;
  /** Parent row actions busy (layout save / asset scope change). */
  disabled?: boolean;
  /** Signed-in user name from the page checkout info, when known. */
  currentUser?: string;
  /** Page checkout owner when the page is checked out to another user. */
  pageLockOwner?: string;
  resolveBinary: () => Promise<ResolvedWidgetAssetBinary>;
  uploadBinary: (
    assetId: string,
    fieldName: string,
    file: File,
  ) => Promise<unknown>;
  /** Existing shared-to-local detach action (shared-asset warning link). */
  onDetach?: () => void;
  /** Called after a successful upload so the canvas can refresh the preview. */
  onUploaded?: () => void;
}

type BinaryErrorReason =
  | "forbidden"
  | "tooLarge"
  | "badRequest"
  | "conflict"
  | "failed";

function uploadErrorMessage(
  kind: WidgetAssetBinaryKind,
  reason: BinaryErrorReason,
): string {
  if (kind === "image") {
    if (reason === "forbidden") {
      return message(EDITOR_MSG.IMAGE_FORBIDDEN);
    }
    if (reason === "tooLarge") {
      return message(EDITOR_MSG.IMAGE_TOO_LARGE);
    }
    if (reason === "conflict") {
      return message(EDITOR_MSG.IMAGE_CONFLICT);
    }
    return message(EDITOR_MSG.IMAGE_BAD_REQUEST);
  }
  if (reason === "forbidden") {
    return message(EDITOR_MSG.FILE_FORBIDDEN);
  }
  if (reason === "tooLarge") {
    return message(EDITOR_MSG.FILE_TOO_LARGE);
  }
  if (reason === "conflict") {
    return message(EDITOR_MSG.FILE_CONFLICT);
  }
  return message(EDITOR_MSG.FILE_BAD_REQUEST);
}

function validationErrorMessage(
  kind: WidgetAssetBinaryKind,
  reason: Exclude<WidgetAssetBinaryValidation, null>,
): string {
  if (reason === "nul") {
    return message(kind === "image" ? EDITOR_MSG.IMAGE_NUL : EDITOR_MSG.FILE_NUL);
  }
  if (reason === "tooLarge") {
    return message(
      kind === "image" ? EDITOR_MSG.IMAGE_TOO_LARGE : EDITOR_MSG.FILE_TOO_LARGE,
    );
  }
  return uploadErrorMessage(kind, "badRequest");
}

export function WidgetAssetBinaryControl({
  regionName,
  widgetIndex,
  assetScope,
  disabled = false,
  currentUser = "",
  pageLockOwner = "",
  resolveBinary,
  uploadBinary,
  onDetach,
  onUploaded,
}: WidgetAssetBinaryControlProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [resolved, setResolved] = useState<ResolvedWidgetAssetBinary | null>(
    null,
  );
  const [resolveFailed, setResolveFailed] = useState(false);
  const [pendingField, setPendingField] =
    useState<WidgetAssetBinaryField | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [awaitingSharedConfirm, setAwaitingSharedConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const key = `${regionName}-${widgetIndex}`;
  const panelId = `assembly-widget-asset-binary-panel-${key}`;
  const testBase = `assembly-region-widget-asset-binary-${key}`;

  function resetPending(): void {
    setPendingField(null);
    setPendingFile(null);
    setAwaitingSharedConfirm(false);
  }

  function closePanel(): void {
    requestSeqRef.current += 1;
    setOpen(false);
    setResolving(false);
    setResolved(null);
    setResolveFailed(false);
    resetPending();
    setError(null);
    setNotice(null);
  }

  async function handleToggle(): Promise<void> {
    if (open) {
      closePanel();
      return;
    }
    setOpen(true);
    setResolved(null);
    setResolveFailed(false);
    resetPending();
    setError(null);
    setNotice(null);
    if (pageLockOwner.trim() !== "") {
      return;
    }
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setResolving(true);
    try {
      const next = await resolveBinary();
      if (requestSeqRef.current !== seq) {
        return;
      }
      setResolved(next);
    } catch {
      if (requestSeqRef.current !== seq) {
        return;
      }
      setResolveFailed(true);
    } finally {
      if (requestSeqRef.current === seq) {
        setResolving(false);
      }
    }
  }

  async function doUpload(
    assetId: string,
    field: WidgetAssetBinaryField,
    file: File,
  ): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await uploadBinary(assetId, field.name, file);
      setNotice(message(ASSEMBLY_MSG.ASSET_BINARY_DONE));
      resetPending();
      onUploaded?.();
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setError(uploadErrorMessage(field.kind, editorBinaryErrorReason(err)));
    } finally {
      setBusy(false);
    }
  }

  function handleFilePick(
    field: WidgetAssetBinaryField,
    file: File | null,
  ): void {
    setNotice(null);
    setError(null);
    resetPending();
    if (file == null) {
      return;
    }
    const invalid = validateWidgetAssetBinaryFile(file, field.kind);
    if (invalid != null) {
      setError(validationErrorMessage(field.kind, invalid));
      return;
    }
    if (assetScope === "shared") {
      // Warn before mutating a shared asset; detach stays one click away.
      setPendingField(field);
      setPendingFile(file);
      setAwaitingSharedConfirm(true);
      return;
    }
    const assetId = resolved?.assetId?.trim() ?? "";
    if (!assetId) {
      setError(message(ASSEMBLY_MSG.ASSET_BINARY_RESOLVE_FAILED));
      return;
    }
    void doUpload(assetId, field, file);
  }

  function handleSharedContinue(): void {
    const assetId = resolved?.assetId?.trim() ?? "";
    if (!assetId || pendingField == null || pendingFile == null || busy) {
      return;
    }
    void doUpload(assetId, pendingField, pendingFile);
  }

  const lockedOwner =
    pageLockOwner.trim() !== ""
      ? pageLockOwner.trim()
      : resolved != null &&
          widgetAssetLockedByOther(resolved.checkoutUser, currentUser)
        ? resolved.checkoutUser.trim()
        : "";

  return (
    <>
      <button
        type="button"
        className={styles.slotBtn}
        data-testid={testBase}
        disabled={disabled || busy}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => void handleToggle()}
      >
        {message(ASSEMBLY_MSG.ASSET_BINARY_ACTION)}
      </button>
      {open ? (
        <span
          id={panelId}
          className={styles.assetBinaryPanel}
          data-testid={`${testBase}-panel`}
          role="region"
          aria-label={message(ASSEMBLY_MSG.ASSET_BINARY_ACTION)}
          aria-busy={resolving || busy}
        >
          {lockedOwner !== "" ? (
            <span
              className={styles.fieldError}
              role="alert"
              data-testid={`${testBase}-locked`}
            >
              {message(ASSEMBLY_MSG.ASSET_BINARY_LOCKED, [lockedOwner])}
            </span>
          ) : resolving ? null : resolveFailed ? (
            <span
              className={styles.fieldError}
              role="alert"
              data-testid={`${testBase}-error`}
            >
              {message(ASSEMBLY_MSG.ASSET_BINARY_RESOLVE_FAILED)}
            </span>
          ) : resolved == null ? null : resolved.binaryFields.length === 0 ? (
            <span
              className={styles.fieldError}
              role="alert"
              data-testid={`${testBase}-error`}
            >
              {message(ASSEMBLY_MSG.ASSET_BINARY_EMPTY)}
            </span>
          ) : (
            <>
              {resolved.binaryFields.map((field) => {
                const inputId = `assembly-widget-asset-binary-input-${key}-${field.name}`;
                const accept = widgetAssetBinaryAccept(field.kind);
                return (
                  <label key={field.name} htmlFor={inputId}>
                    <span>{field.label}</span>
                    <input
                      id={inputId}
                      className={styles.slotBtn}
                      type="file"
                      data-testid={`${testBase}-input-${field.name}`}
                      data-kind={field.kind}
                      accept={accept}
                      disabled={disabled || busy}
                      aria-label={
                        field.label ||
                        message(
                          field.kind === "image"
                            ? EDITOR_MSG.IMAGE_CHOOSE
                            : EDITOR_MSG.FILE_CHOOSE,
                        )
                      }
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        event.target.value = "";
                        handleFilePick(field, file);
                      }}
                    />
                  </label>
                );
              })}
              {awaitingSharedConfirm &&
              pendingField != null &&
              pendingFile != null ? (
                <span
                  className={styles.assetBinarySharedWarning}
                  data-testid={`${testBase}-shared-warning`}
                  role="alert"
                >
                  {message(ASSEMBLY_MSG.ASSET_USAGE_SHARED_WARNING)}
                  <button
                    type="button"
                    className={styles.slotBtn}
                    data-testid={`${testBase}-continue`}
                    disabled={disabled || busy}
                    onClick={handleSharedContinue}
                  >
                    {message(ASSEMBLY_MSG.ASSET_BINARY_SHARED_CONTINUE)}
                  </button>
                  {onDetach ? (
                    <button
                      type="button"
                      className={styles.slotBtn}
                      data-testid={`${testBase}-detach`}
                      disabled={disabled || busy}
                      onClick={() => {
                        closePanel();
                        onDetach();
                      }}
                    >
                      {message(ASSEMBLY_MSG.ASSET_DETACH)}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={styles.slotBtn}
                    data-testid={`${testBase}-cancel`}
                    disabled={disabled || busy}
                    onClick={() => {
                      resetPending();
                      setError(null);
                    }}
                  >
                    {message(ASSEMBLY_MSG.SLOT_CANCEL)}
                  </button>
                </span>
              ) : null}
            </>
          )}
          {busy ? (
            <span role="status" data-testid={`${testBase}-uploading`}>
              {message(ASSEMBLY_MSG.ASSET_BINARY_UPLOADING)}
            </span>
          ) : null}
          {notice ? (
            <span role="status" data-testid={`${testBase}-notice`}>
              {notice}
            </span>
          ) : null}
          {error ? (
            <span
              className={styles.fieldError}
              role="alert"
              data-testid={`${testBase}-error`}
            >
              {error}
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );
}
