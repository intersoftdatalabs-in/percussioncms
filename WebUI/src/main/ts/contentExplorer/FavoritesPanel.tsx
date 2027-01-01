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
 * Favorites panel for the modern Content Explorer (#9824 / parent #4530).
 *
 * <p>Lists the signed-in operator's bookmarked pages — the same server-side
 * bookmark set Home's My Bookmarks section reads ({@code item/mycontent},
 * {@code Page.bookmarkedUsers} / {@code User.bookmarkedPages}) — so a star
 * toggled here or in the Explorer list is visible on Home after refresh.</p>
 *
 * <p>Consistent with {@link RecentPanel}: every row action is a native
 * button (Tab reaches it; Enter/Space activates it), each row keeps the
 * existing Explorer actions (Open, Preview, Edit) plus the unstar control,
 * and the panel never renders a broken affordance for unsupported rows —
 * folders are not bookmarkable, so the list is pages only and the empty
 * state says so.</p>
 */

import React from "react";
import { message } from "../i18n/message";
import type { FavoritePageRow } from "./contentExplorerFavorites";
import { EXPLORER_MSG } from "./messages";

export interface FavoritesPanelProps {
  /** Favorited page rows (already filtered to bookmarkable rows). */
  items: ReadonlyArray<FavoritePageRow>;
  /** True while the initial favorites fetch is in flight. */
  loading?: boolean;
  /** Last load/action error, if any. */
  error?: string | null;
  /** Ids currently mid add/remove (row unstar is disabled while pending). */
  pendingIds?: ReadonlySet<string>;
  /** Activate a row: open the page in the content editor. */
  onOpen: (row: FavoritePageRow) => void;
  /** Preview the page through the Finder-equivalent preview. */
  onPreview: (row: FavoritePageRow) => void;
  /** Open the page in the content editor (edit mode). */
  onEdit: (row: FavoritePageRow) => void;
  /** Remove the page from favorites. */
  onRemove: (row: FavoritePageRow) => void;
  ariaLabel?: string;
  className?: string;
}

const rowButtonStyle: React.CSSProperties = {
  marginLeft: 6,
};

const mutedStyle: React.CSSProperties = { color: "#555", margin: "8px 0 0" };

export function FavoritesPanel(props: FavoritesPanelProps): React.JSX.Element {
  const {
    items,
    loading,
    error,
    pendingIds,
    onOpen,
    onPreview,
    onEdit,
    onRemove,
    ariaLabel,
    className,
  } = props;
  const safeItems = Array.isArray(items) ? items : [];
  return (
    <section
      role="region"
      aria-label={ariaLabel ?? message(EXPLORER_MSG.FAVORITES_REGION)}
      data-testid="favorites-panel"
      className={className}
      style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
    >
      <header style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <strong>{message(EXPLORER_MSG.FAVORITES_TITLE)}</strong>
        <span
          aria-live="polite"
          data-testid="favorites-size"
          style={{ color: "#555" }}
        >
          ({safeItems.length})
        </span>
      </header>
      {error ? (
        <p
          role="alert"
          data-testid="favorites-error"
          style={{ margin: "8px 0 0", color: "#b00020" }}
        >
          {error}
        </p>
      ) : null}
      {loading && safeItems.length === 0 ? (
        <p
          role="status"
          data-testid="favorites-loading"
          style={mutedStyle}
        >
          {message(EXPLORER_MSG.FAVORITES_LOADING)}
        </p>
      ) : safeItems.length === 0 ? (
        <>
          <p data-testid="favorites-empty" style={mutedStyle}>
            {message(EXPLORER_MSG.FAVORITES_EMPTY)}
          </p>
          <p data-testid="favorites-empty-hint" style={mutedStyle}>
            {message(EXPLORER_MSG.FAVORITES_HINT)}
          </p>
        </>
      ) : (
        <ul
          data-testid="favorites-items"
          style={{ listStyle: "none", padding: 0, margin: "8px 0 0 0" }}
        >
          {safeItems.map((row) => {
            const pending = pendingIds?.has(row.id) === true;
            const removeLabel = `${message(EXPLORER_MSG.FAVORITES_REMOVE)}: ${row.name}`;
            return (
              <li
                key={row.id}
                data-testid="favorites-item-row"
                data-favorite-id={row.id}
                style={{ padding: "2px 0" }}
              >
                <button
                  type="button"
                  data-testid="favorites-item-open"
                  data-favorite-id={row.id}
                  onClick={() => onOpen(row)}
                  aria-label={`${message(EXPLORER_MSG.ACTION_OPEN)}: ${row.name}`}
                  title={row.path ?? row.name}
                  style={{ textAlign: "left" }}
                >
                  {row.name}
                </button>
                <button
                  type="button"
                  data-testid="favorites-item-preview"
                  data-favorite-id={row.id}
                  onClick={() => onPreview(row)}
                  aria-label={`${message(EXPLORER_MSG.ACTION_PREVIEW)}: ${row.name}`}
                  style={rowButtonStyle}
                >
                  {message(EXPLORER_MSG.ACTION_PREVIEW)}
                </button>
                <button
                  type="button"
                  data-testid="favorites-item-edit"
                  data-favorite-id={row.id}
                  onClick={() => onEdit(row)}
                  aria-label={`${message(EXPLORER_MSG.FAVORITES_ACTION_EDIT)}: ${row.name}`}
                  style={rowButtonStyle}
                >
                  {message(EXPLORER_MSG.FAVORITES_ACTION_EDIT)}
                </button>
                <button
                  type="button"
                  data-testid="favorites-item-remove"
                  data-favorite-id={row.id}
                  onClick={() => onRemove(row)}
                  aria-label={removeLabel}
                  title={removeLabel}
                  disabled={pending}
                  aria-busy={pending ? true : undefined}
                  style={rowButtonStyle}
                >
                  {pending
                    ? message(EXPLORER_MSG.FAVORITES_UPDATING)
                    : message(EXPLORER_MSG.FAVORITES_REMOVE)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
