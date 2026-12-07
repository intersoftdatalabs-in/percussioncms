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
 * Pure gates for React Content Editor host delegation (assignee change,
 * #7811 / parent #4532).
 *
 * <p>The host reads the item's current ad-hoc assignees
 * ({@code GET …/workflow/assignees/{id}}) and replaces them
 * ({@code POST …/workflow/assignees/{id}}). Save reloads the delegation from
 * the server so the notice names persisted names, never the draft. Cancel,
 * view mode, and HTTP 400/403/409 never claim a delegation.</p>
 */

import type { EditorHostMode } from "./editorHostUrl";
import { normalizeAdhocAssignees, workflowCommentContainsNul } from "./editorWorkflow";

export type EditorDelegationBlockReason = "readonly" | "nul" | "unchanged";

export type EditorDelegationGate =
  | { ok: true }
  | { ok: false; reason: EditorDelegationBlockReason };

/** HTTP failures that must not be shown as a completed delegation. */
export type EditorDelegationHttpFailure =
  | "badRequest"
  | "forbidden"
  | "conflict"
  | "failed";

/**
 * Whether the delegation draft may be saved.
 *
 * <p>View / promote stay read-only. A draft name that contains a NUL never
 * runs. A draft that matches the loaded delegation (same names, any order)
 * is unchanged and needs no request.</p>
 */
export function canSaveDelegation(input: {
  mode: EditorHostMode;
  draft: readonly string[] | null | undefined;
  current: readonly string[] | null | undefined;
}): EditorDelegationGate {
  if (input.mode !== "edit") {
    return { ok: false, reason: "readonly" };
  }
  const names = normalizeAdhocAssignees(input.draft);
  if (names.some((name) => workflowCommentContainsNul(name))) {
    return { ok: false, reason: "nul" };
  }
  const before = normalizeAdhocAssignees(input.current);
  if (names.length === before.length && names.every((name) => before.includes(name))) {
    return { ok: false, reason: "unchanged" };
  }
  return { ok: true };
}

/**
 * True when any draft name contains a NUL. An empty draft is not a NUL.
 */
export function delegationDraftContainsNul(
  draft: readonly string[] | null | undefined,
): boolean {
  return (draft ?? []).some((name) => workflowCommentContainsNul(name));
}

/**
 * 400, 403, and 409 are failures. Anything else is a generic failure.
 * None of these claim the delegation changed.
 */
export function editorDelegationHttpFailure(
  status: number | undefined,
): EditorDelegationHttpFailure {
  if (status === 400) {
    return "badRequest";
  }
  if (status === 403) {
    return "forbidden";
  }
  if (status === 409) {
    return "conflict";
  }
  return "failed";
}
