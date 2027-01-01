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
 * Unit tests for explorer-favorites helpers (#9824) — no live CMS.
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  TEST_IDS,
  BOOKMARK_URL_SEGMENTS,
  addToMyPagesUrl,
  bookmarkServicesRoot,
  explorerFavoritesUrl,
  isKnownExplorerFavoritesConsoleNoise,
  hasFavoriteId,
  uniqueFavoriteIds,
} = require("../helpers/explorer-favorites");

describe("explorer-favorites helpers (#9824)", () => {
  it("exports stable product test ids", () => {
    assert.equal(TEST_IDS.shell, "content-explorer-shell");
    assert.equal(TEST_IDS.favoritesToggle, "explorer-view-tool-favorites");
    assert.equal(TEST_IDS.favoritesPanel, "explorer-favorites-panel");
    assert.equal(TEST_IDS.favoritesEmpty, "favorites-empty");
    assert.equal(TEST_IDS.favoritesRow, "favorites-item-row");
    assert.equal(TEST_IDS.favoritesRemove, "favorites-item-remove");
    assert.equal(
      TEST_IDS.selectedFavoriteToggle,
      "explorer-toggle-favorite-selected",
    );
    assert.equal(TEST_IDS.favoriteHeader, "detail-col-header-favorite");
  });

  it("pins the bookmark REST segments shared with Home", () => {
    assert.equal(
      BOOKMARK_URL_SEGMENTS.myContent,
      "itemmanagement/item/mycontent",
    );
    assert.equal(
      BOOKMARK_URL_SEGMENTS.addToMyPages,
      "itemmanagement/item/addtomypages",
    );
    assert.equal(
      BOOKMARK_URL_SEGMENTS.removeFromMyPages,
      "itemmanagement/item/removefrommypages",
    );
  });

  it("builds the explorer SPA entry URL with cache buster", () => {
    const url = explorerFavoritesUrl("http://127.0.0.1:9992/");
    assert.match(url, /\/Rhythmyx\/cm\/app\/spa\.jsp\?entry=explorer&_=\d+/);
    assert.ok(!url.includes("9992//"));
  });

  it("filters known benign console noise", () => {
    assert.equal(
      isKnownExplorerFavoritesConsoleNoise("favicon.ico 404"),
      true,
    );
    assert.equal(
      isKnownExplorerFavoritesConsoleNoise("Uncaught TypeError: boom"),
      false,
    );
  });

  it("accepts only trimmed non-empty favorite ids", () => {
    assert.equal(hasFavoriteId("16777215-101-551"), true);
    assert.equal(hasFavoriteId("  "), false);
    assert.equal(hasFavoriteId(""), false);
    assert.equal(hasFavoriteId(null), false);
  });

  it("snapshots unique trimmed favorite ids, preserving order (#9834)", () => {
    assert.deepEqual(
      uniqueFavoriteIds([
        " 16777215-101-551 ",
        "16777215-101-551",
        "",
        "16777215-101-552",
        null,
        "16777215-101-552",
      ]),
      ["16777215-101-551", "16777215-101-552"],
    );
    assert.deepEqual(uniqueFavoriteIds([]), []);
    assert.deepEqual(uniqueFavoriteIds(undefined), []);
  });

  it("mirrors the WebUI services-root contract for restores (#9834)", () => {
    assert.equal(bookmarkServicesRoot("/Rhythmyx/cm/app/spa.jsp"), "/Rhythmyx/services");
    assert.equal(bookmarkServicesRoot("/Rhythmyx"), "/Rhythmyx/services");
    assert.equal(bookmarkServicesRoot("/cm/app/spa.jsp"), "/services");
    assert.equal(bookmarkServicesRoot(""), "/services");
  });

  it("builds encoded add-to-favorites restore URLs (#9834)", () => {
    assert.equal(
      addToMyPagesUrl("/services", "16777215-101-551"),
      "/services/itemmanagement/item/addtomypages/16777215-101-551",
    );
    assert.equal(
      addToMyPagesUrl("/Rhythmyx/services/", "a b"),
      "/Rhythmyx/services/itemmanagement/item/addtomypages/a%20b",
    );
  });
});
