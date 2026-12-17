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
 * Debounced async per-field server validation for the React Content Editor
 * (#7960, parent #4532).
 *
 * <p>While the author types, the host schedules one server check per edited
 * field ({@code POST …/itemmanagement/item/fields/validate/{id}}) after a
 * short idle delay. A passing check clears that field's async error; a
 * rejection renders through the same inline message + field-error summary
 * entries as the save-time gates ({@code editorFieldErrors.ts}), but never
 * steals focus — focus-first-invalid stays a save-time behavior so typing is
 * never interrupted.</p>
 *
 * <p>Out-of-order responses are dropped by per-field sequence numbers: only
 * the latest scheduled check for a field may write its error.</p>
 */

import type { EditorWidgetKind } from "./controlKinds";

/** Idle delay before the host sends the async check for an edited field. */
export const ASYNC_FIELD_VALIDATION_DEBOUNCE_MS = 400;

/** One field the async check validates, shaped like the save payload entry. */
export interface AsyncFieldValidationTarget {
  /** Field name sent to the validate endpoint (server error text names it). */
  name: string;
  value: string;
  dataType?: string;
  minimum?: string;
  maximum?: string;
  /**
   * Error-map and debounce key when the checked value is one child-table
   * cell (#8300); defaults to {@code name} for scalar rows. Never sent to
   * the server.
   */
  key?: string;
}

/** Debounce tracker / field-error map key for a validation target. */
export function asyncValidationKey(target: AsyncFieldValidationTarget): string {
  return target.key ?? target.name;
}

/**
 * Async field check. Resolves to the server rejection message, or
 * {@code null} when the value validates. Prefer resolving {@code null} on
 * transport failures (no HTTP response) so offline typing never flags the
 * row; the host additionally maps a rejected {@code ApiError} to its
 * message and drops any other rejection. Save remains the source of truth.
 */
export type AsyncFieldValidateFn = (
  itemId: string,
  field: AsyncFieldValidationTarget,
) => Promise<string | null>;

/** Per-field monotonically increasing schedule counters. */
export interface AsyncValidationTracker {
  next: Record<string, number>;
}

/** Fresh tracker; one instance lives for the open item. */
export function createAsyncValidationTracker(): AsyncValidationTracker {
  return { next: {} };
}

/**
 * Schedule a check for {@code name} and return its sequence number. The
 * caller captures the number and passes it to {@link isLatestAsyncValidation}
 * when the promise settles.
 */
export function scheduleAsyncValidation(
  tracker: AsyncValidationTracker,
  name: string,
): number {
  const seq = (tracker.next[name] ?? 0) + 1;
  tracker.next[name] = seq;
  return seq;
}

/**
 * True when {@code seq} is still the latest scheduled check for
 * {@code name}. Older responses — and responses for a check superseded by a
 * newer keystroke — read as stale and must not write field errors.
 */
export function isLatestAsyncValidation(
  tracker: AsyncValidationTracker,
  name: string,
  seq: number,
): boolean {
  return (tracker.next[name] ?? 0) === seq;
}

/**
 * Drop every in-flight and pending check for the named keys (#8300): bumping
 * each sequence makes late responses read as stale even when a fresh check
 * later reuses the same key. Used when child rows move or disappear.
 */
export function invalidateAsyncValidations(
  tracker: AsyncValidationTracker,
  names: Iterable<string>,
): void {
  for (const name of names) {
    tracker.next[name] = (tracker.next[name] ?? 0) + 1;
  }
}

/**
 * Merge one async result into the field-error map. A non-blank message sets
 * the field's error; a blank message (or {@code null}) drops that field's
 * error so a corrected value clears the inline message and the summary
 * entry. Other fields are untouched.
 */
export function mergeAsyncFieldError(
  prev: Record<string, string>,
  name: string,
  message: string | null | undefined,
): Record<string, string> {
  const next = { ...prev };
  if (typeof message === "string" && message.length > 0) {
    next[name] = message;
  } else {
    delete next[name];
  }
  return next;
}

/**
 * Save-shaped validation target for one editor row: the same
 * {@code dataType} / bounds the fields PUT sends, so the async check runs
 * the same server guards as save. Rows without a server-checkable kind
 * (binary, plain text, dates) validate with no data type — the embedded-NUL
 * guard still applies.
 */
export function asyncValidationTargetForRow(row: {
  name: string;
  value: string;
  kind: EditorWidgetKind;
  numericInteger?: boolean;
  numericMinimum?: string;
  numericMaximum?: string;
}): AsyncFieldValidationTarget {
  const target: AsyncFieldValidationTarget = {
    name: row.name,
    value: row.value,
  };
  if (row.kind === "number") {
    target.dataType = row.numericInteger === false ? "float" : "integer";
    if (row.numericMinimum != null) {
      target.minimum = row.numericMinimum;
    }
    if (row.numericMaximum != null) {
      target.maximum = row.numericMaximum;
    }
  } else if (row.kind === "link") {
    target.dataType = "link";
  } else if (row.kind === "yesno") {
    target.dataType = "boolean";
  }
  return target;
}
