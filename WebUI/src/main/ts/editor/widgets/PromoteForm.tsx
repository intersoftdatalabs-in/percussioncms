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

import React, { useEffect, useRef, useState } from "react";
import { formatApiError } from "../../api/client";
import {
  fetchItemRevisions,
  restoreItemRevision,
  type ItemRevision,
  type ItemRevisionsSummary,
} from "../../api/contentExplorer/itemRevisionsApi";
import { message } from "../../i18n/message";
import { EDITOR_MSG } from "../messages";
import styles from "../EditorHost.module.css";

export interface PromoteFormProps {
  itemId: string;
  loadRevisions?: (itemId: string) => Promise<ItemRevisionsSummary>;
  promoteRevision?: (itemId: string, revId: number) => Promise<void>;
  /**
   * Called after a successful promote, before the done notice shows
   * (#9369): hosts that keep loaded item state (AssemblyHost) refresh
   * content/preview/revision state here. Throwing keeps the failure on
   * the form instead of claiming success. Never called for a stale item.
   */
  onPromoted?: (itemId: string, revId: number) => void | Promise<void>;
  /**
   * Optional in-app confirm before promoting (#9369, AssemblyHost): when
   * omitted the form promotes directly (Content Editor promote mode).
   */
  confirmPromote?: (body: string) => boolean | Promise<boolean>;
}

export function PromoteForm({
  itemId,
  loadRevisions = fetchItemRevisions,
  promoteRevision = restoreItemRevision,
  onPromoted,
  confirmPromote,
}: PromoteFormProps): React.ReactElement {
  const [revisions, setRevisions] = useState<ItemRevision[]>([]);
  const [restorable, setRestorable] = useState(false);
  const [selected, setSelected] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [done, setDone] = useState(false);
  /** Live item mirror (#9369): a promote that completes after the author
   * switched items must never report success (or refresh) for the new item. */
  const itemIdRef = useRef(itemId);
  itemIdRef.current = itemId;
  /** False after unmount (#9369 Codex P2): a confirm/promote flight that
   * resolves after the form unmounted (e.g. Preview only hid the panel)
   * must not reach the promote call on the strength of the item mirror. */
  const mountedRef = useRef(true);
  /**
   * Latest-callback mirrors (#9369 Codex P2, Erlang re-review): {@code
   * handlePromote} captures the props as of the click, then awaits the
   * confirm. Invoking the captured {@code promoteRevision} afterwards
   * would run the host's pre-confirm closure — its busy-state check
   * (e.g. AssemblyHost's {@code revisionWriteBlocked} reading the
   * render-closure {@code savingFields}/{@code savingPageOverrides})
   * would be stale: a save started during confirmation would race the
   * promote, and a save that finished during confirmation would still
   * falsely block it. Mirroring the callbacks during render (the same
   * pattern as {@link itemIdRef} above) and invoking the mirrors after
   * confirmation runs the host's latest closure instead. The same
   * applies to {@code onPromoted}, invoked after the promote flight.
   */
  const promoteRevisionRef = useRef(promoteRevision);
  promoteRevisionRef.current = promoteRevision;
  const onPromotedRef = useRef(onPromoted);
  onPromotedRef.current = onPromoted;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setDone(false);
    // Per-item reset (#9369 Codex P2): a stale flight for the previous
    // item skips its setWorking(false), so without this the new item's
    // Promote button would stay disabled forever.
    setWorking(false);
    void loadRevisions(itemId)
      .then((summary) => {
        if (cancelled) {
          return;
        }
        setRevisions(summary.revisions);
        setRestorable(summary.restorable);
        if (summary.revisions.length > 0) {
          setSelected(summary.revisions[0].revId);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatApiError(err, message(EDITOR_MSG.PROMOTE_FAILED)));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, loadRevisions]);

  async function handlePromote(): Promise<void> {
    if (selected === "" || !restorable) {
      return;
    }
    const promotedItemId = itemId;
    const revId = Number(selected);
    const isCurrentItem = (): boolean =>
      mountedRef.current && itemIdRef.current === promotedItemId;
    if (confirmPromote) {
      const confirmed = await confirmPromote(
        `${message(EDITOR_MSG.PROMOTE)}: ${revId}`,
      );
      if (!confirmed || !isCurrentItem()) {
        return;
      }
    }
    setWorking(true);
    setError(null);
    setDone(false);
    try {
      // Latest callback, not the click-captured prop (see
      // promoteRevisionRef): after the confirm await the host may have
      // re-rendered with fresh busy state the promote seam must see.
      await promoteRevisionRef.current(promotedItemId, revId);
      if (!isCurrentItem()) {
        return;
      }
      await onPromotedRef.current?.(promotedItemId, revId);
      if (!isCurrentItem()) {
        return;
      }
      setDone(true);
    } catch (err) {
      if (isCurrentItem()) {
        setError(formatApiError(err, message(EDITOR_MSG.PROMOTE_FAILED)));
      }
    } finally {
      if (isCurrentItem()) {
        setWorking(false);
      }
    }
  }

  return (
    <form
      className={styles.form}
      data-testid="editor-promote-form"
      onSubmit={(e) => {
        e.preventDefault();
        void handlePromote();
      }}
    >
      <p className={styles.hint}>{message(EDITOR_MSG.PROMOTE_HINT)}</p>
      {error ? (
        <div className={styles.status} role="alert" data-testid="editor-promote-error">
          {error}
        </div>
      ) : null}
      {done ? (
        <div className={styles.status} role="status" data-testid="editor-promote-ok">
          {message(EDITOR_MSG.PROMOTED)}
        </div>
      ) : null}
      {revisions.length === 0 ? (
        <div className={styles.status} data-testid="editor-promote-empty">
          {message(EDITOR_MSG.PROMOTE_NONE)}
        </div>
      ) : (
        <label className={styles.field}>
          <span className={styles.label}>{message(EDITOR_MSG.PROMOTE_REVISION)}</span>
          <select
            className={styles.input}
            data-testid="editor-promote-select"
            value={selected}
            onChange={(e) => setSelected(e.target.value ? Number(e.target.value) : "")}
          >
            {revisions.map((rev) => (
              <option key={rev.revId} value={rev.revId}>
                {rev.revId} — {rev.status} — {rev.lastModifier}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className={styles.actions}>
        <button
          type="submit"
          className={`${styles.button} ${styles.buttonPrimary}`}
          data-testid="editor-promote"
          disabled={working || selected === "" || !restorable}
        >
          {message(EDITOR_MSG.PROMOTE)}
        </button>
      </div>
    </form>
  );
}
