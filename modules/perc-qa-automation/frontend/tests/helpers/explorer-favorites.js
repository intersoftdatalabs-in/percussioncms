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
 * Selectors + helpers for the Explorer Favorites surface (#9824 / parent
 * #4530). Pure constants/URL builders so {@code npm run test:unit} pins the
 * contract without a live CMS.
 */

"use strict";

const TEST_IDS = Object.freeze({
  shell: "content-explorer-shell",
  tree: "explorer-tree",
  detailList: "detail-list",
  favoritesToggle: "explorer-view-tool-favorites",
  favoritesPanel: "explorer-favorites-panel",
  favoritesPanelInner: "favorites-panel",
  favoritesSize: "favorites-size",
  favoritesEmpty: "favorites-empty",
  favoritesEmptyHint: "favorites-empty-hint",
  favoritesItems: "favorites-items",
  favoritesRow: "favorites-item-row",
  favoritesOpen: "favorites-item-open",
  favoritesPreview: "favorites-item-preview",
  favoritesEdit: "favorites-item-edit",
  favoritesRemove: "favorites-item-remove",
  favoritesError: "explorer-favorites-error",
  selectedFavoriteToggle: "explorer-toggle-favorite-selected",
  favoriteHeader: "detail-col-header-favorite",
  favoriteButtonPrefix: "detail-favorite-",
});

const BOOKMARK_URL_SEGMENTS = Object.freeze({
  myContent: "itemmanagement/item/mycontent",
  addToMyPages: "itemmanagement/item/addtomypages",
  removeFromMyPages: "itemmanagement/item/removefrommypages",
});

/**
 * @param {string} baseUrl
 * @returns {string}
 */
function explorerFavoritesUrl(baseUrl) {
  const root = String(baseUrl || "").replace(/\/$/, "");
  return `${root}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
}

/**
 * Benign console noise filtered from the spec's JS-error assertion (same
 * allow-list shape as the other Explorer surface specs).
 *
 * @param {string} text
 * @returns {boolean}
 */
function isKnownExplorerFavoritesConsoleNoise(text) {
  return /favicon|Download the React DevTools|ResizeObserver|third-party|Failed to load resource|net::ERR_/i.test(
    String(text || ""),
  );
}

/**
 * True when a bookmark id looks like a row that can be starred (trimmed,
 * non-empty). Used by the spec to pick a star button for a row test id.
 *
 * @param {string} value
 * @returns {boolean}
 */
function hasFavoriteId(value) {
  return String(value || "").trim().length > 0;
}

/**
 * Trim, drop blanks, and de-duplicate favorite ids (order preserved). Used
 * to snapshot the account's pre-existing favorites before a spec clears
 * them and to restore exactly that set afterwards (#9834).
 *
 * @param {unknown} values
 * @returns {string[]}
 */
function uniqueFavoriteIds(values) {
  const seen = new Set();
  const out = [];
  for (const value of Array.isArray(values) ? values : []) {
    const id = String(value == null ? "" : value).trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Services root for the current page, mirroring the WebUI
 * {@code detectServicesRoot} contract: a {@code /Rhythmyx} context path
 * keeps its prefix, every other context serves {@code /services}.
 *
 * @param {string} pathname
 * @returns {string}
 */
function bookmarkServicesRoot(pathname) {
  const path = String(pathname || "");
  if (path === "/Rhythmyx" || path.startsWith("/Rhythmyx/")) {
    return "/Rhythmyx/services";
  }
  return "/services";
}

/**
 * PUT add-to-favorites URL for one id under a services root.
 *
 * @param {string} servicesRoot
 * @param {string} id
 * @returns {string}
 */
function addToMyPagesUrl(servicesRoot, id) {
  const root = String(servicesRoot || "").replace(/\/$/, "");
  return `${root}/${BOOKMARK_URL_SEGMENTS.addToMyPages}/${encodeURIComponent(String(id || ""))}`;
}

module.exports = {
  TEST_IDS,
  BOOKMARK_URL_SEGMENTS,
  explorerFavoritesUrl,
  isKnownExplorerFavoritesConsoleNoise,
  hasFavoriteId,
  uniqueFavoriteIds,
  bookmarkServicesRoot,
  addToMyPagesUrl,
};
