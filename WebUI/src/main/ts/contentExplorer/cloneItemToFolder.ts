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
 * Clone a page/asset to another folder under a new name (#7527, parent
 * #4530).
 *
 * <p>Unlike Copy (same name in the destination) and New Copy (same-folder,
 * server-generated name), Clone takes a destination folder plus a new item
 * name: {@code POST /rest/folders/copy/item} first, then
 * {@code POST /rest/folders/rename/item} on the copy. A name that already
 * exists in the destination blocks before any server call, and every
 * failure names the item so the dialog can stay open.</p>
 */

import { formatApiError, isApiError } from "../api/client";
import { message } from "../i18n/message";
import { copyDestContainsNul, copyDestIsBlank } from "./copyDest";
import {
  folderNameContainsNul,
  isValidExplorerFolderName,
} from "./folderName";
import { EXPLORER_MSG } from "./messages";

/** Why a clone destination must not be sent. */
export type CloneDestFieldReason = "blank" | "nul";

/** Client checks before cloning. Blank or NUL destinations never POST. */
export function cloneDestFieldReason(
  destPath: string,
): CloneDestFieldReason | null {
  if (copyDestContainsNul(destPath)) {
    return "nul";
  }
  if (copyDestIsBlank(destPath)) {
    return "blank";
  }
  return null;
}

/** Why a clone name must not be sent. */
export type CloneNameFieldReason = "blank" | "nul" | "invalid" | "collision";

/**
 * Client checks before cloning. Collision is case-insensitive against the
 * destination children already listed (the server HTTP 409 still applies
 * when that list is stale). Item names reuse the single-segment gate so a
 * {@code /} or {@code \\} can never build a nested destination path.
 */
export function cloneNameFieldReason(
  newName: string,
  takenNames: readonly string[] = [],
): CloneNameFieldReason | null {
  if (folderNameContainsNul(newName)) {
    return "nul";
  }
  const next = String(newName ?? "").trim();
  if (!next) {
    return "blank";
  }
  if (!isValidExplorerFolderName(next)) {
    return "invalid";
  }
  const taken = new Set(
    takenNames
      .map((name) => String(name ?? "").trim().toLowerCase())
      .filter((name) => name.length > 0),
  );
  if (taken.has(next.toLowerCase())) {
    return "collision";
  }
  return null;
}

function fillName(template: string, name: string): string {
  return template.split("{name}").join(name);
}

function itemLabel(name: string | null | undefined): string {
  const trimmed = String(name ?? "").trim();
  return trimmed || "item";
}

/**
 * Maps clone HTTP 403/404/409 to Explorer clone messages so the shell
 * never treats a failed clone as success. Every branch names the item.
 */
export function formatCloneItemError(
  err: unknown,
  itemName?: string | null,
): string {
  // A rename-step partial failure already names the item, the requested
  // name, and the persisted copy path: surface it verbatim (#7551).
  if (isCloneRenamePartialError(err)) {
    return err.message;
  }
  const name = itemLabel(itemName);
  if (isApiError(err)) {
    if (err.status === 403) {
      return message(EXPLORER_MSG.PERMISSION_DENIED);
    }
    if (err.status === 404) {
      return message(EXPLORER_MSG.ACTION_CLONE_NOT_FOUND);
    }
    if (err.status === 409) {
      return fillName(message(EXPLORER_MSG.ACTION_CLONE_CONFLICT), name);
    }
  }
  return formatApiError(err, message(EXPLORER_MSG.ERROR_GENERIC));
}

export interface CloneItemToFolderInput {
  /** Source item path (page, file, or asset). */
  sourcePath: string;
  /** Source item display name (used for the copy path + failure copy). */
  sourceName: string;
  /** Destination folder path (already trimmed by the dialog). */
  destPath: string;
  /** New item name (already trimmed by the dialog). */
  newName: string;
  /**
   * Copies the source into the destination. The server names the NewCopy
   * itself (cross-folder copies are uniquified, e.g. {@code name-1}, even
   * when the destination starts empty) and {@code copy/item} does not
   * report that name — the orchestrator re-lists the destination and
   * resolves the copy by delta instead.
   */
  copyOne: (sourcePath: string, destPath: string) => Promise<void>;
  /** Renames the copy inside the destination folder. */
  renameOne: (itemPath: string, newName: string) => Promise<void>;
  /** Fresh destination listing (names). Called before the copy (collision
   * gate) and after it (copy delta resolution). */
  listDest: (destPath: string) => Promise<readonly string[]>;
}

export interface CloneItemToFolderResult {
  /** Full path of the renamed clone. */
  clonedPath: string;
}

/**
 * Rename-step failure that leaves a server-persisted generated-name copy
 * behind (#7551). Carries the copy path so the dialog can name it, offer
 * a rename-only retry (no duplicate copy), and refresh the destination
 * instead of reporting a bare named error.
 */
export class CloneRenamePartialError extends Error {
  /** Full path of the persisted generated-name copy. */
  readonly createdCopyPath: string;
  constructor(itemName: string, newName: string, createdCopyPath: string) {
    super(
      message(EXPLORER_MSG.CLONE_RENAME_PARTIAL)
        .split("{name}")
        .join(itemName)
        .split("{newName}")
        .join(newName)
        .split("{copy}")
        .join(createdCopyPath),
    );
    this.name = "CloneRenamePartialError";
    this.createdCopyPath = createdCopyPath;
  }
}

/** Type guard for the rename-step partial failure (#7551). */
export function isCloneRenamePartialError(
  err: unknown,
): err is CloneRenamePartialError {
  return (
    err instanceof CloneRenamePartialError ||
    (typeof err === "object" &&
      err !== null &&
      (err as { name?: unknown }).name === "CloneRenamePartialError" &&
      typeof (err as { createdCopyPath?: unknown }).createdCopyPath ===
        "string")
  );
}

function joinDestChild(destPath: string, childName: string): string {
  const dest = String(destPath ?? "").trim().replace(/\/+$/, "");
  return `${dest}/${childName}`;
}

/**
 * Resolves the copy created by {@code copyOne} from a before/after
 * destination listing delta. Accepts exactly one added child (the
 * server-uniquified copy, e.g. {@code name-1}, or the same-name copy when
 * the server keeps the source name). Returns {@code null} when the copy
 * cannot be identified unambiguously — in particular a same-name match is
 * never preferred out of a multi-added delta, because a concurrent
 * same-name creation in the list&rarr;copy&rarr;list window would make the
 * subsequent rename hit another user's item while reporting success
 * (#7527). Ambiguity fails closed to a named conflict error with the
 * dialog left open and no rename attempted.
 */
export function resolveCloneCopyPath(
  sourceName: string,
  beforeNames: readonly string[],
  afterNames: readonly string[],
): string | null {
  const before = new Set(
    beforeNames.map((name) => String(name ?? "").trim().toLowerCase()),
  );
  const added = afterNames
    .map((name) => String(name ?? "").trim())
    .filter((name) => name.length > 0 && !before.has(name.toLowerCase()));
  if (added.length === 0) {
    return null;
  }
  if (added.length === 1) {
    return added[0];
  }
  return null;
}

/**
 * Shape gates that run before any server call (blank/NUL destination,
 * blank/NUL/invalid name). Collision needs the destination listing and
 * runs in {@link runCloneItemToFolder} before the copy POST.
 */
function assertCloneShapeGates(
  sourcePath: string,
  destInput: string,
  nameInput: string,
): { destPath: string; newName: string } {
  const source = String(sourcePath ?? "").trim();
  if (!source) {
    throw new Error(message(EXPLORER_MSG.ACTION_CLONE_NOT_FOUND));
  }
  const destReason = cloneDestFieldReason(destInput ?? "");
  if (destReason === "nul") {
    throw new Error(message(EXPLORER_MSG.CLONE_DEST_NUL));
  }
  if (destReason === "blank") {
    throw new Error(message(EXPLORER_MSG.CLONE_DEST_BLANK));
  }
  const shapeReason = cloneNameFieldReason(nameInput ?? "", []);
  if (shapeReason === "blank") {
    throw new Error(message(EXPLORER_MSG.CLONE_NAME_BLANK));
  }
  if (shapeReason === "nul") {
    throw new Error(message(EXPLORER_MSG.CLONE_NAME_NUL));
  }
  if (shapeReason === "invalid") {
    throw new Error(message(EXPLORER_MSG.CLONE_NAME_INVALID));
  }
  return { destPath: String(destInput ?? "").trim(), newName: String(nameInput ?? "").trim() };
}

/**
 * Validate, copy, resolve the server-named copy by listing delta, and
 * rename it. Destination/name shape gates run before any server call;
 * the collision gate runs against a fresh listing before the copy POST;
 * every failure names the item so the dialog can stay open (#7527). A
 * rename-step failure throws {@link CloneRenamePartialError} carrying the
 * persisted copy path so the dialog can offer a rename-only retry — the
 * copy is never silently dropped and resubmitting never duplicates it
 * (#7551).
 */
export async function runCloneItemToFolder(
  input: CloneItemToFolderInput,
): Promise<CloneItemToFolderResult> {
  const sourcePath = String(input.sourcePath ?? "").trim();
  const sourceName = String(input.sourceName ?? "").trim();
  const { destPath, newName } = assertCloneShapeGates(
    input.sourcePath,
    input.destPath,
    input.newName,
  );
  const name = sourceName || "item";
  let before: readonly string[];
  try {
    before = await input.listDest(destPath);
  } catch {
    throw new Error(
      message(EXPLORER_MSG.CLONE_DEST_LIST_FAILED)
        .split("{path}")
        .join(destPath || "item"),
    );
  }
  if (cloneNameFieldReason(newName, before) === "collision") {
    throw new Error(
      fillName(message(EXPLORER_MSG.CLONE_NAME_COLLISION), newName || name),
    );
  }
  try {
    await input.copyOne(sourcePath, destPath);
  } catch (err) {
    throw new Error(formatCloneItemError(err, name));
  }
  let after: readonly string[];
  try {
    after = await input.listDest(destPath);
  } catch {
    throw new Error(fillName(message(EXPLORER_MSG.ACTION_CLONE_CONFLICT), name));
  }
  const created = resolveCloneCopyPath(sourceName || newName, before, after);
  if (!created) {
    throw new Error(fillName(message(EXPLORER_MSG.ACTION_CLONE_CONFLICT), name));
  }
  try {
    await input.renameOne(joinDestChild(destPath, created), newName);
  } catch {
    // The server-persisted generated-name copy remains: throw the partial
    // failure (copy path included) so the dialog can offer a rename-only
    // retry instead of a bare named error — resubmitting the dialog would
    // duplicate the copy (#7551).
    throw new CloneRenamePartialError(
      name,
      newName,
      joinDestChild(destPath, created),
    );
  }
  return { clonedPath: joinDestChild(destPath, newName) };
}
