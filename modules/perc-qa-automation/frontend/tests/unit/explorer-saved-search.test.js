/**
 * Unit tests for Explorer saved-search pure helpers (no live CMS).
 *
 * Run from modules/perc-qa-automation/frontend:
 *   npm run test:unit
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  TEST_IDS,
  PATH_SEARCHES,
  explorerEntryUrl,
  searchesCatalogUrl,
  searchesExecuteUrl,
  isDefaultAllView,
  unwrapSearchDefs,
  searchDefKey,
  searchDefLabel,
  isCustomUrlSearch,
  isCustomViewSearchDef,
  isCustomSelectOption,
  pickCustomViewSelectOption,
  pickRunnableSelectOption,
  pickRunnableSavedSearch,
  shouldSkipMissingRunnableSearch,
  isCatalogSettled,
  noRunnableSearchSkipMessage,
  postExecuteRegionSelector,
  catalogSettledSelector,
} = require("../helpers/explorer-saved-search");

describe("explorer-saved-search helpers (#2507)", () => {
  it("exports stable test ids used by SearchPanel / shell", () => {
    assert.equal(TEST_IDS.shell, "content-explorer-shell");
    assert.equal(TEST_IDS.toggleSearch, "explorer-toggle-search");
    assert.equal(TEST_IDS.savedSelect, "search-panel-saved-select");
    assert.equal(TEST_IDS.savedRun, "search-panel-saved-run");
    assert.equal(TEST_IDS.resultsList, "search-panel-results");
    assert.equal(PATH_SEARCHES, "/Rhythmyx/services/searches");
  });

  it("explorerEntryUrl builds spa.jsp explorer entry with cache-buster", () => {
    assert.equal(
      explorerEntryUrl("http://127.0.0.1:9993", { cacheBuster: "42" }),
      "http://127.0.0.1:9993/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=42",
    );
    assert.equal(
      explorerEntryUrl("http://localhost:9992/", { cacheBuster: "a b" }),
      "http://localhost:9992/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=a%20b",
    );
  });

  it("searchesCatalogUrl and searchesExecuteUrl encode idOrName", () => {
    assert.equal(
      searchesCatalogUrl("http://127.0.0.1:9993/"),
      "http://127.0.0.1:9993/Rhythmyx/services/searches",
    );
    assert.equal(
      searchesCatalogUrl("http://127.0.0.1:9993/", { includeViews: true }),
      "http://127.0.0.1:9993/Rhythmyx/services/searches?includeViews=true",
    );
    assert.equal(
      searchesExecuteUrl("http://cms.example", "All Content"),
      "http://cms.example/Rhythmyx/services/searches/All%20Content/execute",
    );
  });

  it("unwrapSearchDefs handles arrays and Jackson wrappers", () => {
    assert.deepEqual(unwrapSearchDefs(null), []);
    assert.deepEqual(unwrapSearchDefs([{ name: "A" }]), [{ name: "A" }]);
    assert.deepEqual(unwrapSearchDefs({ SearchDef: { name: "B" } }), [
      { name: "B" },
    ]);
    assert.deepEqual(
      unwrapSearchDefs({ searchDef: [{ name: "C" }, { name: "D" }] }),
      [{ name: "C" }, { name: "D" }],
    );
    assert.deepEqual(
      unwrapSearchDefs({
        SearchDefList: {
          SearchDef: [
            { name: "View_All", label: "All" },
            { name: "My Pages" },
          ],
        },
      }),
      [
        { name: "View_All", label: "All" },
        { name: "My Pages" },
      ],
    );
    assert.deepEqual(unwrapSearchDefs({ ArrayList: [{ name: "E" }] }), [
      { name: "E" },
    ]);
    assert.deepEqual(unwrapSearchDefs({ empty: true }), []);
  });

  it("searchDefKey prefers name then id", () => {
    assert.equal(searchDefKey(null), "");
    assert.equal(searchDefKey({ name: "All Content" }), "All Content");
    assert.equal(searchDefKey({ id: "42" }), "42");
    assert.equal(searchDefKey({ name: "  n  ", id: "1" }), "n");
  });

  it("searchDefLabel prefers label/displayName then key", () => {
    assert.equal(searchDefLabel({ name: "x", label: "Label X" }), "Label X");
    assert.equal(
      searchDefLabel({ name: "x", displayName: "Display X" }),
      "Display X",
    );
    assert.equal(searchDefLabel({ name: "fallback" }), "fallback");
  });

  it("isCustomUrlSearch detects customSearch flags", () => {
    assert.equal(isCustomUrlSearch({ customSearch: true }), true);
    assert.equal(isCustomUrlSearch({ customSearch: "true" }), true);
    assert.equal(isCustomUrlSearch({ customSearch: false }), false);
    assert.equal(isCustomUrlSearch({}), false);
  });

  it("isCustomViewSearchDef detects custom URL views only (#9668)", () => {
    assert.equal(
      isCustomViewSearchDef({ customSearch: true, type: "View" }),
      true,
    );
    assert.equal(
      isCustomViewSearchDef({ customSearch: "true", type: " view " }),
      true,
    );
    assert.equal(
      isCustomViewSearchDef({ customSearch: true, type: "CustomSearch" }),
      false,
    );
    assert.equal(
      isCustomViewSearchDef({ customSearch: false, type: "View" }),
      false,
    );
    assert.equal(isCustomViewSearchDef(null), false);
    assert.equal(TEST_IDS.savedOpenInViews, "search-panel-saved-open-in-views");
  });

  it("pickCustomViewSelectOption finds the (view URL) option (#9668)", () => {
    assert.equal(pickCustomViewSelectOption([]), null);
    assert.equal(
      pickCustomViewSelectOption([{ value: "All", text: "All" }]),
      null,
    );
    assert.deepEqual(
      pickCustomViewSelectOption([
        { value: "", text: "Select a saved search…" },
        { value: "All", text: "All" },
        { value: "Outbox", text: "Outbox (view URL)" },
        { value: "Inbox", text: "Inbox (URL)" },
      ]),
      { value: "Outbox", text: "Outbox (view URL)" },
    );
  });

  it("isDefaultAllView matches View_All / All view", () => {
    assert.equal(isDefaultAllView({ name: "View_All", label: "All" }), true);
    assert.equal(isDefaultAllView({ name: "All", type: "View" }), true);
    assert.equal(isDefaultAllView({ name: "My Pages" }), false);
  });

  it("pickRunnableSavedSearch prefers View_All over other runnable rows", () => {
    const picked = pickRunnableSavedSearch([
      { name: "My Pages" },
      { name: "View_All", label: "All", type: "View" },
    ]);
    assert.ok(picked);
    assert.equal(picked.key, "View_All");
    assert.equal(picked.label, "All");
  });

  it("pickRunnableSavedSearch skips custom URL entries", () => {
    assert.equal(pickRunnableSavedSearch([]), null);
    assert.equal(
      pickRunnableSavedSearch([{ name: "URL only", customSearch: true }]),
      null,
    );
    const picked = pickRunnableSavedSearch([
      { name: "Custom", customSearch: true },
      { name: "All Content", label: "All" },
      { name: "My Pages" },
    ]);
    assert.ok(picked);
    assert.equal(picked.key, "All Content");
    assert.equal(picked.label, "All");
  });

  it("pickRunnableSelectOption skips placeholder and custom URL options", () => {
    assert.equal(isCustomSelectOption({ text: "Inbox (URL)" }), true);
    assert.equal(isCustomSelectOption({ text: "Outbox (view URL)" }), true);
    assert.equal(isCustomSelectOption({ text: "All" }), false);
    assert.equal(pickRunnableSelectOption([]), null);
    assert.equal(
      pickRunnableSelectOption([
        { value: "", text: "Choose a saved search" },
        { value: "Inbox", text: "Inbox (URL)" },
      ]),
      null,
    );
    const picked = pickRunnableSelectOption([
      { value: "", text: "Choose…" },
      { value: "Custom", text: "Custom (URL)" },
      { value: "View_All", text: "All" },
    ]);
    assert.ok(picked);
    assert.equal(picked.value, "View_All");
  });

  it("shouldSkipMissingRunnableSearch never skips when catalog search exists", () => {
    assert.equal(
      shouldSkipMissingRunnableSearch({
        runnable: { key: "View_All" },
      }),
      false,
    );
    assert.equal(
      shouldSkipMissingRunnableSearch({
        pickerVisible: true,
        optionCount: 2,
        hasRunnableOption: true,
      }),
      false,
    );
    assert.equal(
      shouldSkipMissingRunnableSearch({
        pickerVisible: true,
        optionCount: 1,
        onlyCustom: false,
      }),
      false,
    );
    assert.equal(
      shouldSkipMissingRunnableSearch({
        onlyCustom: true,
        pickerVisible: true,
        optionCount: 1,
      }),
      true,
    );
    assert.equal(
      shouldSkipMissingRunnableSearch({ catalogEmpty: true }),
      true,
    );
  });

  it("isCatalogSettled and soft-skip message", () => {
    assert.equal(isCatalogSettled("loading"), false);
    assert.equal(isCatalogSettled("picker"), true);
    assert.equal(isCatalogSettled("empty"), true);
    assert.equal(isCatalogSettled("error"), true);
    const msg = noRunnableSearchSkipMessage({ empty: true, restStatus: 200 });
    assert.match(msg, /#3576/);
    assert.match(msg, /soft-skip/i);
    assert.match(msg, /empty/i);
    assert.match(msg, /200/);
    assert.match(msg, /never skip/i);
  });

  it("region selectors include key test ids", () => {
    assert.match(postExecuteRegionSelector(), /search-panel-results/);
    assert.match(postExecuteRegionSelector(), /search-panel-empty/);
    assert.match(catalogSettledSelector(), /search-panel-saved-picker/);
    assert.match(catalogSettledSelector(), /search-panel-saved-empty/);
  });
});
