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
 * Deterministic H2 QA fixtures for Explorer Inbox/Preview Playwright
 * (#8650 / parent #4530).
 *
 * <p>The Inbox spec seeds one unique content item via
 * {@code POST /Rhythmyx/services/itemmanagement/item/create}. A fresh item
 * sits in a workflow state whose role has {@code SHOWININBOX='y'} for the
 * Admin role, so {@code POST /services/views/Inbox/execute} returns a
 * deterministic assignment row on a fresh H2 QA cell. Cleanup recycles the
 * item ({@code DELETE /rest/folders/item/Assets/<name>}) and purges the
 * recycled GUID ({@code DELETE /rest/folders/recycle/<id>}).</p>
 *
 * <p>Preview fixtures come from the H2 QA cell demo-sites seed
 * ({@code qa-up} passes {@code --demo-sites} by default, #3001):
 * {@code Sites/CorporateInvestments} and
 * {@code Sites/EnterpriseInvestments} list previewable pages. QA mode must
 * fail instead of soft-skipping when the fixture is missing (#3627).</p>
 *
 * <p>Pure helpers are unit-tested via {@code npm run test:unit} (no live
 * CMS).</p>
 */

"use strict";

const { hasQaModeUrlEnv } = require("./resolve-cms-env");

const ITEM_CREATE_PATH = "/Rhythmyx/services/itemmanagement/item/create";
const FOLDERS_ITEM_PATH = "/Rhythmyx/rest/folders/item";
const FOLDERS_RECYCLE_PATH = "/Rhythmyx/rest/folders/recycle";

/** Home-create-safe asset type (sys_title only; no template required). */
const INBOX_FIXTURE_CONTENT_TYPE = "percSimpleTextAsset";

/** Repository folder path accepted by {@code itemmanagement/item/create}. */
const INBOX_FIXTURE_FOLDER_PATH = "//Folders/$System$/Assets";

/** Finder folder holding the seeded item (used for the recycle DELETE). */
const INBOX_FIXTURE_FINDER_FOLDER = "Assets";

/** Unique per-run fixture name prefix (ASCII-safe). */
const INBOX_FIXTURE_NAME_PREFIX = "qa8650inbox";

/**
 * H2 QA cell detection: explicit {@code TEST_DB_TYPE=h2} /
 * {@code TEST_DATABASE=h2}, or QA-mode URL env from {@code perc-devctl
 * qa-up} (which only provisions H2 cells). An explicit non-H2 DB type stays
 * false even when a CMS URL is present.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
function isH2QaEnv(env = process.env) {
  const db = String(env.TEST_DB_TYPE || env.TEST_DATABASE || "")
    .trim()
    .toLowerCase();
  if (db === "h2") {
    return true;
  }
  if (db) {
    return false;
  }
  return hasQaModeUrlEnv(env);
}

/**
 * Strip trailing slashes from a CMS base URL.
 *
 * @param {string} baseUrl
 * @returns {string}
 */
function trimBase(baseUrl) {
  return String(baseUrl || "").trim().replace(/\/+$/, "");
}

/**
 * Unique, ASCII-safe Inbox fixture item name.
 *
 * @param {string} [prefix]
 * @param {number} [nowMs]
 * @returns {string}
 */
function uniqueInboxFixtureName(prefix, nowMs) {
  const ts =
    nowMs != null && Number.isFinite(Number(nowMs))
      ? Number(nowMs)
      : Date.now();
  const p =
    String(prefix || INBOX_FIXTURE_NAME_PREFIX).replace(
      /[^A-Za-z0-9_]/g,
      "",
    ) || INBOX_FIXTURE_NAME_PREFIX;
  return `${p}_${ts}`;
}

/**
 * Request envelope for {@code POST itemmanagement/item/create}.
 *
 * @param {string} name
 * @param {string} [contentType]
 * @param {string} [folderPath]
 * @returns {{ ItemCreateRequest: { contentType: string, folderPath: string, name: string } }}
 */
function wrapInboxFixtureCreateRequest(
  name,
  contentType = INBOX_FIXTURE_CONTENT_TYPE,
  folderPath = INBOX_FIXTURE_FOLDER_PATH,
) {
  return {
    ItemCreateRequest: {
      contentType: String(contentType || "").trim(),
      folderPath: String(folderPath || "").trim(),
      name: String(name || "").trim(),
    },
  };
}

/**
 * Unwrap {@code ItemCreateResult} (flat, root-wrapped, or lowercase).
 *
 * @param {unknown} body
 * @returns {{ itemId: string, name: string, contentType: string, folderPath: string }}
 */
function unwrapInboxFixtureCreateResult(body) {
  const empty = { itemId: "", name: "", contentType: "", folderPath: "" };
  if (body == null || typeof body !== "object") {
    return empty;
  }
  const rec = /** @type {Record<string, unknown>} */ (body);
  const nested =
    rec.ItemCreateResult ?? rec.itemCreateResult ?? rec;
  if (nested == null || typeof nested !== "object") {
    return empty;
  }
  const out = /** @type {Record<string, unknown>} */ (nested);
  const pick = (...keys) => {
    for (const key of keys) {
      const v = out[key];
      if (v != null && String(v).trim()) {
        return String(v).trim();
      }
    }
    return "";
  };
  return {
    itemId: pick("itemId", "ItemId", "id"),
    name: pick("name", "Name"),
    contentType: pick("contentType", "ContentType"),
    folderPath: pick("folderPath", "FolderPath"),
  };
}

/**
 * @param {number} status
 * @returns {boolean}
 */
function inboxFixtureCreateOk(status) {
  return Number(status) === 200;
}

/**
 * Execute-response rows for an Inbox-family custom URL view. The server
 * emits {@code children} as one object (single row) or an array.
 *
 * @param {unknown} body
 * @returns {Record<string, unknown>[]}
 */
function inboxViewExecuteChildren(body) {
  if (body == null || typeof body !== "object") {
    return [];
  }
  const rec = /** @type {Record<string, unknown>} */ (body);
  const result =
    rec.ViewExecuteResult && typeof rec.ViewExecuteResult === "object"
      ? /** @type {Record<string, unknown>} */ (rec.ViewExecuteResult)
      : rec;
  const kids = result.children ?? result.childrenInPage;
  if (kids == null) {
    return [];
  }
  if (Array.isArray(kids)) {
    return kids.filter((k) => k != null && typeof k === "object");
  }
  if (typeof kids === "object") {
    return [/** @type {Record<string, unknown>} */ (kids)];
  }
  return [];
}

/**
 * True when the Inbox execute response contains the seeded fixture row by
 * item id or unique name.
 *
 * @param {unknown} body
 * @param {{ itemId?: string, name?: string } | null | undefined} fixture
 * @returns {boolean}
 */
function inboxViewContainsFixture(body, fixture) {
  if (!fixture) {
    return false;
  }
  const itemId = String(fixture.itemId || "").trim();
  const name = String(fixture.name || "").trim();
  if (!itemId && !name) {
    return false;
  }
  return inboxViewExecuteChildren(body).some((row) => {
    const rowId = String(row.id ?? row.itemId ?? "").trim();
    const rowName = String(row.name ?? row.title ?? "").trim();
    return (itemId && rowId === itemId) || (name && rowName === name);
  });
}

/**
 * @param {string} baseUrl
 * @returns {string}
 */
function inboxFixtureCreateUrl(baseUrl) {
  return `${trimBase(baseUrl)}${ITEM_CREATE_PATH}`;
}

/**
 * DELETE URL that recycles an Assets item by finder path.
 *
 * @param {string} baseUrl
 * @param {string} name
 * @returns {string}
 */
function inboxFixtureRecycleUrl(baseUrl, name) {
  return `${trimBase(baseUrl)}${FOLDERS_ITEM_PATH}/${INBOX_FIXTURE_FINDER_FOLDER}/${encodeURIComponent(
    String(name || "").trim(),
  )}`;
}

/**
 * DELETE URL that permanently purges a recycled GUID.
 *
 * @param {string} baseUrl
 * @param {string} itemId
 * @returns {string}
 */
function inboxFixturePurgeUrl(baseUrl, itemId) {
  return `${trimBase(baseUrl)}${FOLDERS_RECYCLE_PATH}/${encodeURIComponent(
    String(itemId || "").trim(),
  )}`;
}

/**
 * Seed one deterministic Inbox assignment row via REST.
 *
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {string} baseUrl
 * @param {Record<string, string>} headers admin basic-auth headers
 * @param {{ name?: string }} [opts]
 * @returns {Promise<{ itemId: string, name: string, contentType: string, folderPath: string }>}
 */
async function seedInboxAssignmentFixture(request, baseUrl, headers, opts = {}) {
  const requestedName = String(opts.name || "").trim();
  const name = requestedName || uniqueInboxFixtureName();
  const res = await request.post(inboxFixtureCreateUrl(baseUrl), {
    headers: {
      ...headers,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    data: wrapInboxFixtureCreateRequest(name),
  });
  const text = await res.text().catch(() => "");
  if (!inboxFixtureCreateOk(res.status())) {
    throw new Error(
      `Inbox fixture item/create failed HTTP ${res.status()} for ${name}: ${text.slice(0, 300)}`,
    );
  }
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (err) {
    throw new Error(
      `Inbox fixture item/create returned non-JSON for ${name}: ${String(
        err && err.message ? err.message : err,
      )}`,
    );
  }
  const created = unwrapInboxFixtureCreateResult(body);
  if (!created.itemId) {
    throw new Error(
      `Inbox fixture item/create did not return an itemId for ${name}: ${text.slice(0, 300)}`,
    );
  }
  return {
    itemId: created.itemId,
    name: created.name || name,
    contentType: created.contentType || INBOX_FIXTURE_CONTENT_TYPE,
    folderPath: created.folderPath || INBOX_FIXTURE_FOLDER_PATH,
  };
}

/**
 * DELETE one fixture URL. Cleanup failures are logged (never swallowed)
 * and reported as status 0.
 *
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {string} url
 * @param {Record<string, string>} headers admin basic-auth headers
 * @param {string} label
 * @returns {Promise<number>} HTTP status, or 0 when the call threw
 */
async function deleteFixtureBestEffort(request, url, headers, label) {
  try {
    const res = await request.delete(url, {
      headers: { ...headers, Accept: "application/json" },
    });
    if (!res.ok() && res.status() !== 404) {
      console.warn(`${label} HTTP ${res.status()}`);
    }
    return res.status();
  } catch (err) {
    const first =
      String(err && err.message ? err.message : err).split("\n")[0];
    console.warn(`${label} failed: ${first}`);
    return 0;
  }
}

/**
 * Best-effort recycle + purge of a seeded Inbox fixture. Cleanup failures
 * are logged (never swallowed) but do not fail an otherwise-green test.
 *
 * @param {import("@playwright/test").APIRequestContext} request
 * @param {string} baseUrl
 * @param {Record<string, string>} headers admin basic-auth headers
 * @param {{ itemId?: string, name?: string } | null | undefined} fixture
 * @returns {Promise<{ recycled: number, purged: number }>}
 */
async function cleanupInboxAssignmentFixture(
  request,
  baseUrl,
  headers,
  fixture,
) {
  const out = { recycled: 0, purged: 0 };
  if (!fixture) {
    return out;
  }
  const name = String(fixture.name || "").trim();
  const itemId = String(fixture.itemId || "").trim();
  if (name) {
    out.recycled = await deleteFixtureBestEffort(
      request,
      inboxFixtureRecycleUrl(baseUrl, name),
      headers,
      `inbox fixture recycle ${name}`,
    );
  }
  if (itemId) {
    out.purged = await deleteFixtureBestEffort(
      request,
      inboxFixturePurgeUrl(baseUrl, itemId),
      headers,
      `inbox fixture purge ${itemId}`,
    );
  }
  return out;
}

module.exports = {
  ITEM_CREATE_PATH,
  FOLDERS_ITEM_PATH,
  FOLDERS_RECYCLE_PATH,
  INBOX_FIXTURE_CONTENT_TYPE,
  INBOX_FIXTURE_FOLDER_PATH,
  INBOX_FIXTURE_FINDER_FOLDER,
  INBOX_FIXTURE_NAME_PREFIX,
  isH2QaEnv,
  uniqueInboxFixtureName,
  wrapInboxFixtureCreateRequest,
  unwrapInboxFixtureCreateResult,
  inboxFixtureCreateOk,
  inboxViewExecuteChildren,
  inboxViewContainsFixture,
  inboxFixtureCreateUrl,
  inboxFixtureRecycleUrl,
  inboxFixturePurgeUrl,
  seedInboxAssignmentFixture,
  cleanupInboxAssignmentFixture,
};
