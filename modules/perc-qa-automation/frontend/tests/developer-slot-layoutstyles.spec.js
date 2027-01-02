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
 * Developer Slots — slotLayout & slotStyles editor parity (#9922 / #1690).
 *
 * The Layout & Styles tab loads ADR-003 layout/styles, edits are gated by the
 * slot lock toolbar, Save persists them through PUT /services/slots/{idOrName},
 * values survive reload, leaving the tab untouched omits layout/styles from a
 * properties-only save, reset-to-defaults sends schema-only maps, and Cancel
 * discards layout/styles edits without writing.
 *
 *   npm run test:surface -- --path tests/developer-slot-layoutstyles.spec.js
 *
 * QA mode: perc-devctl qa-up → qa-health → TEST_CMS_URL → test:surface → qa-down.
 */

const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerSlotsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "slots",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueSlotName() {
  const a = Date.now().toString(36).replace(/[^a-z0-9]/g, "").slice(-4);
  const b = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `qa9922${`${a}${b}`.slice(0, 8) || "slot"}`;
}

function attachConsole(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  return { consoleErrors, pageErrors };
}

function assertClean(consoleErrors, pageErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpected = consoleErrors.filter((text) => {
    if (
      /Failed to load resource: the server responded with a status of (400|403|409)/.test(text)
    ) {
      return false;
    }
    if (/Failed to load resource: the server responded with a status of 404/.test(text)) {
      return false;
    }
    if (/rx_resources\/css\/(?:bootstrap|googleFonts)/.test(text)) {
      return false;
    }
    if (/favicon/i.test(text)) {
      return false;
    }
    return true;
  });
  expect(unexpected, `console error: ${unexpected.join(" | ")}`).toEqual([]);
}

function isSlotWrite(request) {
  return request.method() === "PUT" && /\/services\/slots\/[^/?]+$/.test(request.url());
}

function isSlotDelete(request) {
  return request.method() === "DELETE" && /\/services\/slots\/[^/?]+$/.test(request.url());
}

function detailBody(payload) {
  if (!payload || typeof payload !== "object") return {};
  return payload.SlotDetail || payload.slotDetail || payload;
}

/** Flatten a JAXB {entry:[{key,value}]} map (slotLayout/slotStyles on the wire). */
function entryMap(map) {
  if (!map || typeof map !== "object" || !("entry" in map)) return map;
  const entries = Array.isArray(map.entry) ? map.entry : [map.entry];
  const out = {};
  for (const e of entries) {
    out[e.key] = e.value != null && typeof e.value === "object" ? e.value.$ : e.value;
  }
  return out;
}

async function openSlots(page) {
  await page.goto(developerSlotsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator('[data-testid="developer-slot-panel"]');
  const empty = page.locator('[data-testid="developer-slot-empty"]');
  const listError = page.locator('[data-testid="developer-slot-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });
  if (await listError.isVisible()) {
    throw new Error(`Developer slots catalog error: ${(await listError.innerText()).trim()}`);
  }
  await expect(page.locator('[data-testid="developer-slot-new"]')).toBeVisible();
}

async function createSlot(page, name) {
  await page.locator('[data-testid="developer-slot-new"]').click();
  await expect(page.locator('[data-testid="developer-slot-detail"]')).toBeVisible();
  await page.locator('[data-testid="developer-slot-name"]').fill(name);
  await page.locator('[data-testid="developer-slot-label"]').fill(`${name} label`);
  await page.locator('[data-testid="developer-slot-description"]').fill("Layout styles QA");
  await page.locator('[data-testid="developer-slot-create-wizard-next"]').click();
  await page.locator('[data-testid="developer-slot-type"]').selectOption("INLINE");
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      /\/services\/slots\/?(?:\?|$)/.test(response.url()),
  );
  await page.locator('[data-testid="developer-slot-save"]').click();
  const response = await created;
  expect(response.status(), await response.text()).toBe(200);
  await expect(page.locator('[data-testid="developer-slot-detail-notice"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="developer-slot-name"]')).toHaveValue(name);
}

function orientation(page) {
  return page.locator('[data-testid="developer-slot-layout-orientation"]');
}

function columns(page) {
  return page.locator('[data-testid="developer-slot-layout-columns"]');
}

function rootclass(page) {
  return page.locator('[data-testid="developer-slot-styles-rootclass"]');
}

function itemclass(page) {
  return page.locator('[data-testid="developer-slot-styles-itemclass"]');
}

async function openLayoutTab(page) {
  await page.locator('[data-testid="developer-slot-tab-layoutStyles"]').click();
  await expect(page.locator('[data-testid="developer-slot-layoutstyles"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function openGeneralTab(page) {
  await page.locator('[data-testid="developer-slot-tab-general"]').click();
  await expect(page.locator('[data-testid="developer-slot-label"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function lockEdit(page) {
  await page.locator('[data-testid="developer-slot-lock-edit"]').click();
  await expect(orientation(page)).toBeEnabled({ timeout: 20_000 });
}

async function savePut(page) {
  const saved = page.waitForResponse((response) => isSlotWrite(response.request()));
  await page.locator('[data-testid="developer-slot-lock-save"]').click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(200);
  await expect(orientation(page)).toBeDisabled({ timeout: 20_000 });
  return response;
}

async function reopenSlotLayout(page, name) {
  await page.locator('[data-testid="developer-slot-back"]').click();
  await expect(page.locator('[data-testid="developer-slot-panel"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.locator(catalogOpenByExactName("developer-slot-open", "data-slot-name", name)).click();
  await expect(page.locator('[data-testid="developer-slot-detail"]')).toBeVisible({
    timeout: 20_000,
  });
  await openLayoutTab(page);
}

test.describe("Developer slot layout & styles (#9922)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("edits, persists, preserves on untouched save, resets to defaults, and cancel discards", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachConsole(page);
    const deleteUrls = [];
    page.on("request", (request) => {
      if (isSlotDelete(request)) {
        deleteUrls.push(request.url());
      }
    });

    await openSlots(page);
    const name = uniqueSlotName();
    await createSlot(page, name);
    await openLayoutTab(page);

    // Read-only until the lock toolbar Edit is clicked.
    await expect(orientation(page)).toBeDisabled();
    await expect(columns(page)).toBeDisabled();
    await expect(rootclass(page)).toBeDisabled();
    await expect(itemclass(page)).toBeDisabled();
    await expect(columns(page)).toHaveValue("");

    await lockEdit(page);
    await orientation(page).selectOption("vertical");
    await columns(page).fill("4");
    await rootclass(page).fill("qa9922root");
    await itemclass(page).fill("qa9922item");
    const firstSave = await savePut(page);
    const firstBody = detailBody(firstSave.request().postDataJSON());
    expect(entryMap(firstBody.slotLayout)).toEqual({
      schemaVersion: 1,
      orientation: "vertical",
      columns: "4",
    });
    expect(entryMap(firstBody.slotStyles)).toEqual({
      schemaVersion: 1,
      rootclass: "qa9922root",
      itemclass: "qa9922item",
    });

    // Reload persistence: values come back from the server.
    await reopenSlotLayout(page, name);
    await expect(orientation(page)).toHaveValue("vertical");
    await expect(columns(page)).toHaveValue("4");
    await expect(rootclass(page)).toHaveValue("qa9922root");
    await expect(itemclass(page)).toHaveValue("qa9922item");

    // C5 proof capture: Layout & Styles tab with persisted values after reload.
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "..",
        "..",
        "..",
        "docs",
        "ai-generated",
        "proofs",
        "issue-9922-slot-layoutstyles.png",
      ),
    });

    // Leaving the tab untouched omits layout/styles on a properties-only save.
    // The slot label lives on the General tab; switching there leaves the
    // Layout & Styles drafts untouched, so the save must omit both maps.
    await openGeneralTab(page);
    await lockEdit(page);
    await page.locator('[data-testid="developer-slot-label"]').fill(`${name} renamed label`);
    const labelSave = await savePut(page);
    const labelBody = detailBody(labelSave.request().postDataJSON());
    expect(labelBody).not.toHaveProperty("slotLayout");
    expect(labelBody).not.toHaveProperty("slotStyles");
    await openLayoutTab(page);
    await expect(rootclass(page)).toHaveValue("qa9922root");

    await reopenSlotLayout(page, name);
    await expect(orientation(page)).toHaveValue("vertical");
    await expect(columns(page)).toHaveValue("4");
    await expect(rootclass(page)).toHaveValue("qa9922root");

    // Cancel discards layout edits without writing.
    await lockEdit(page);
    await orientation(page).selectOption("horizontal");
    await columns(page).fill("9");
    await page.locator('[data-testid="developer-slot-lock-cancel"]').click();
    await expect(orientation(page)).toHaveValue("vertical", { timeout: 20_000 });
    await expect(columns(page)).toHaveValue("4");
    await expect(orientation(page)).toBeDisabled();

    // Reset-to-defaults clears drafts; save sends schema-only maps.
    await lockEdit(page);
    await page.locator('[data-testid="developer-slot-layoutstyles-reset"]').click();
    await expect(orientation(page)).toHaveValue("");
    await expect(columns(page)).toHaveValue("");
    await expect(rootclass(page)).toHaveValue("");
    await expect(itemclass(page)).toHaveValue("");
    const resetSave = await savePut(page);
    const resetBody = detailBody(resetSave.request().postDataJSON());
    expect(entryMap(resetBody.slotLayout)).toEqual({ schemaVersion: 1 });
    expect(entryMap(resetBody.slotStyles)).toEqual({ schemaVersion: 1 });

    await reopenSlotLayout(page, name);
    await expect(orientation(page)).toHaveValue("");
    await expect(columns(page)).toHaveValue("");
    await expect(rootclass(page)).toHaveValue("");
    await expect(itemclass(page)).toHaveValue("");

    const deleted = page.waitForResponse((response) => isSlotDelete(response.request()));
    await page.locator('[data-testid="developer-slot-delete"]').click();
    await confirmDeveloperCatalogDelete(page);
    const deleteResponse = await deleted;
    expect(deleteResponse.status()).toBe(204);
    expect(deleteUrls.length).toBeGreaterThan(0);
    await expect(
      page.locator(catalogOpenByExactName("developer-slot-open", "data-slot-name", name)),
    ).toHaveCount(0);

    assertClean(consoleErrors, pageErrors);
  });
});
