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
 * Create a new content item from the React Content Editor host (#4646).
 *
 * <p>POST {@code /services/itemmanagement/item/create} via {@code createEditorItem}.
 * HTTP 403 / 400 / 404 are failures, not success. A name that contains a NUL
 * is refused before that POST (#5472). A folder path that contains a NUL is
 * refused before that POST (#5474). A blank name stays optional. An empty
 * folder is incomplete, not a NUL.</p>
 */

import { isApiError } from "../api/client";
import { parseExplorerContentId } from "../api/contentExplorer/pathItemId";
import type { EditorHostMode } from "./editorHostUrl";
import type { ItemCreateRequest } from "./itemCreateApi";
import { EDITOR_MSG } from "./messages";

export type EditorCreateErrorReason =
  | "forbidden"
  | "not_found"
  | "bad_request"
  | "incomplete"
  | "failed";

/** Create is available whenever the host is not in promote mode. */
export function canCreateFromEditor(mode: EditorHostMode): boolean {
  return mode !== "promote";
}

export function editorCreateRequestReady(
  contentType: string,
  folderPath: string,
): boolean {
  return contentType.trim().length > 0 && folderPath.trim().length > 0;
}

/**
 * True when a new item name contains a NUL.
 * A blank or whitespace-only name is not a NUL. A normal name is not a NUL.
 * The editor refuses a NUL before {@code POST /services/itemmanagement/item/create}.
 */
export function createNameContainsNul(
  name: string | null | undefined,
): boolean {
  return (name ?? "").includes("\u0000");
}

/**
 * True when a new item folder path contains a NUL.
 * An empty or whitespace-only folder is not a NUL; it stays incomplete.
 * A normal folder path is not a NUL. The editor refuses a NUL before
 * {@code POST /services/itemmanagement/item/create}.
 */
export function createFolderContainsNul(
  folderPath: string | null | undefined,
): boolean {
  return (folderPath ?? "").includes("\u0000");
}

export function buildEditorCreateRequest(
  contentType: string,
  folderPath: string,
  name?: string,
  templateId?: string,
): ItemCreateRequest | null {
  const type = contentType.trim();
  const folder = folderPath.trim();
  if (!editorCreateRequestReady(type, folder)) {
    return null;
  }
  const req: ItemCreateRequest = { contentType: type, folderPath: folder };
  const n = (name ?? "").trim();
  if (n) {
    req.name = n;
  }
  const t = (templateId ?? "").trim();
  if (t) {
    req.templateId = t;
  }
  return req;
}

export function parseCreateLandingContentId(
  itemId: string | number | null | undefined,
): number | null {
  return parseExplorerContentId(itemId);
}

export function editorCreateErrorReason(err: unknown): EditorCreateErrorReason {
  if (isApiError(err)) {
    if (err.status === 403) {
      return "forbidden";
    }
    if (err.status === 404) {
      return "not_found";
    }
    if (err.status === 400) {
      return "bad_request";
    }
  }
  return "failed";
}

/**
 * Message key for a create failure reason (#7538).
 *
 * <p>Moved out of {@code EditorHost} so the host keeps one call site
 * instead of a reason-to-key chain beside the request guards.</p>
 */
export function editorCreateErrorKey(reason: EditorCreateErrorReason): string {
  if (reason === "forbidden") {
    return EDITOR_MSG.CREATE_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.CREATE_NOT_FOUND;
  }
  if (reason === "bad_request") {
    return EDITOR_MSG.CREATE_BAD_REQUEST;
  }
  return EDITOR_MSG.CREATE_FAILED;
}

export type EditorCreateValidation =
  | { ok: true; req: ItemCreateRequest }
  | { ok: false; errorKey: string };

/**
 * Guard chain for the create dialog submit (#7538).
 *
 * <p>Runs the same checks {@code EditorHost.handleCreate} ran inline —
 * promote mode, incomplete request, NUL in the name, NUL in the folder —
 * and returns either the request to create or the message key to show.
 * The host only branches once on {@code ok}, which keeps the component
 * function under the cognitive-complexity budget. No behavior change:
 * check order and keys match the inline guards exactly.</p>
 */
export function validateEditorCreateInput(
  mode: EditorHostMode,
  contentType: string,
  folderPath: string,
  name?: string,
): EditorCreateValidation {
  if (!canCreateFromEditor(mode)) {
    return { ok: false, errorKey: EDITOR_MSG.CREATE_UNAVAILABLE };
  }
  const req = buildEditorCreateRequest(contentType, folderPath, name);
  if (req == null) {
    return { ok: false, errorKey: EDITOR_MSG.CREATE_INCOMPLETE };
  }
  if (createNameContainsNul(name) || createNameContainsNul(req.name)) {
    return { ok: false, errorKey: EDITOR_MSG.CREATE_NAME_NUL };
  }
  if (
    createFolderContainsNul(folderPath) ||
    createFolderContainsNul(req.folderPath)
  ) {
    return { ok: false, errorKey: EDITOR_MSG.CREATE_FOLDER_NUL };
  }
  return { ok: true, req };
}
