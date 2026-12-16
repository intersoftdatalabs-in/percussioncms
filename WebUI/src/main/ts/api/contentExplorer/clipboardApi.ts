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
 * Paste transport for the modern Content Explorer (US7 / T075).
 *
 * <p>Resolves a {@link ClipboardPasteTransport} call against the
 * existing per-kind REST endpoints; the transport is overridable in
 * tests (Vitest) and the live CMS (browser).</p>
 *
 * <p>Endpoint mapping (#4638 — paste into the selected destination
 * folder, not back onto the source path):</p>
 * <ul>
 *   <li>page / asset / item → {@code POST /rest/folders/copy/item} (copy) or
 *             {@code POST /rest/folders/move/item} (cut).</li>
 *   <li>folder → {@code POST /rest/folders/copy/folder} (copy) or
 *             {@code POST /rest/folders/move/folder} (cut).</li>
 *   <li>any kind → {@code POST /rest/folders/link/item} (link, #8205). The
 *             server shares pages/assets/items and answers folders with
 *             409 ("Use folder copy for folders") — folders stay on Copy.</li>
 * </ul>
 * <p>The dispatcher in {@code pasteClipboardItems} chooses the right
 * call per item kind, in clipboard-source order. REST maps 403 / 404 /
 * 409 on those endpoints.</p>
 */

import { copyFolder, copyFolderItem, linkFolderItem, moveFolder, moveFolderItem } from "./pathApi";
import type {
  ClipboardItem,
  ClipboardPasteResultItem,
  ClipboardPasteSummary,
} from "./types";

/**
 * Single-item paste transport. Returns `undefined` when the call
 * succeeded (or when the server returned an empty 200), throws
 * otherwise. Overridable for tests via {@link pasteClipboardItems}'s
 * second arg.
 */
export type ClipboardPasteTransport = (
  item: ClipboardItem,
) => Promise<void>;

/**
 * Default per-kind transport. Copy/cut both honor {@code destFolderPath}
 * (the selected Explorer destination). Pages use copy/item so the
 * destination is applied (page/copy by id ignores dest). Link (#8205)
 * shares the item into the destination without cloning, for every kind.
 */
async function defaultPasteTransport(
  item: ClipboardItem,
  operation: "copy" | "cut" | "link",
  destFolderPath: string,
): Promise<void> {
  const dest = destFolderPath.trim();
  if (!dest) {
    const err = Object.assign(new Error("400 destination folder required"), {
      status: 400,
      statusText: "Bad Request",
    });
    throw err;
  }
  const body = { sourcePath: item.path, targetPath: dest };
  if (operation === "link") {
    await linkFolderItem(body);
    return;
  }
  switch (item.kind) {
    case "page":
    case "asset":
    case "item": {
      if (operation === "cut") {
        await moveFolderItem(body);
        return;
      }
      await copyFolderItem(body);
      return;
    }
    case "folder": {
      if (operation === "cut") {
        await moveFolder(body);
        return;
      }
      await copyFolder(body);
      return;
    }
  }
}

/**
 * Apply a {@link ClipboardPasteTransport} to each item in clipboard
 * order. Reports per-item outcomes so the explorer shell can refresh
 * the tree / list and surface partial-failure messages.
 *
 * <p>Server is authoritative: the call resolves to the per-item
 * promise results via {@link Promise.allSettled}, so a single failure
 * does not block the other items. The returned {@link ClipboardPasteSummary}
 * is the contract for {@link Clipboard.component} consumers.</p>
 */
export async function pasteClipboardItems(
  items: ReadonlyArray<ClipboardItem>,
  operation: "copy" | "cut" | "link",
  destFolderPath: string,
  transport?: ClipboardPasteTransport,
): Promise<ClipboardPasteSummary> {
  const run: ClipboardPasteTransport =
    transport ??
    ((item) => defaultPasteTransport(item, operation, destFolderPath));
  const settled = await Promise.allSettled(items.map((it) => run(it)));
  return {
    operation,
    results: items.map<ClipboardPasteResultItem>((it, idx) => {
      const s = settled[idx];
      if (!s) {
        return { item: it, ok: false, message: "missing settled result" };
      }
      if (s.status === "fulfilled") {
        return { item: it, ok: true };
      }
      const reason = s.reason;
      // Carry the HTTP status through when the rejection is an ApiError so
      // consumers (e.g. ClipboardPanel) can distinguish recoverable 409
      // conflicts from generic 500 / network failures without parsing the
      // message. See Edge Cases #3 / T092c.
      const status =
        reason && typeof reason === "object" && "status" in reason &&
        typeof (reason as { status?: unknown }).status === "number"
          ? (reason as { status: number }).status
          : undefined;
      let message: string;
      if (reason instanceof Error) {
        message = reason.message;
      } else if (status != null) {
        // ApiError (or any { status, statusText }) — build a clear,
        // human-readable message so the UI can render the conflict
        // without parsing JSON.
        const statusText =
          reason && typeof reason === "object" && "statusText" in reason
            ? String((reason as { statusText?: unknown }).statusText ?? "")
            : "";
        message = statusText ? `${status} ${statusText}` : `${status}`;
      } else {
        message = String(reason);
      }
      return status != null
        ? { item: it, ok: false, message, status }
        : { item: it, ok: false, message };
    }),
  };
}
