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
 * Developer create-flow wizard parity — Journeys B–D trials (#7529 / parent #1690).
 *
 * Follows the Journey A trial ({@code developer-create-wizard-journey-a.spec.js},
 * #7493): scripted end-to-end trials against the H2 QA cell with pass
 * criteria (feeds SC-002 human-QA requirement — agent merge alone is
 * insufficient per spec 997).
 *
 * - Journey B (template assembly): import assembly-template XML via the
 *   TemplateImportWizard, associate it to a wizard-created trial type,
 *   verify the Slots section renders, then restore and clean up.
 * - Journey C (CX search): create a shared standard search + view pair,
 *   create an item of a wizard-created trial type through the live
 *   `POST item/create` surface, run the view from the Developer detail
 *   execute panel, run the search from the Content Explorer saved-search
 *   picker, assert the created item row is found, then clean up.
 * - Journey D (extension field rule): register a bare {@code ext:FQN}
 *   line through the Developer UI (round-trip proves the registration
 *   surface); create an item of the trial type and save it — the live
 *   save path evaluates the rule and rejects the save (the rule fires;
 *   the shipped ToUpperCase UDF cannot satisfy Boolean validation), and
 *   nothing persists. Removing the rule restores normal saves. Restore
 *   and clean up. Rejection surfacing is HTTP 400 naming the failing
 *   field (#7604, mapped #7612, evaluation-failure shape #7624).
 *
 * Each journey records created trial objects in a {@code trial} state and
 * reaps them in a {@code finally} teardown (#7595), so a mid-test
 * assertion failure cannot leave trial state behind.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-create-wizard-journeys-bcd.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { confirmDeveloperCatalogDelete } = require("./helpers/developer-catalog-confirm");
const {
  TEST_IDS: CX_IDS,
  explorerEntryUrl,
  postExecuteRegionSelector,
} = require("./helpers/explorer-saved-search");
const {
  TEST_IDS: CXV_IDS,
  PARENT_MY_CONTENT,
  postExecuteRegionSelector: viewsPostExecuteRegionSelector,
} = require("./helpers/explorer-views");
const { treeRootLocator } = require("./helpers/explorer-sites-assets-tree-list");

/**
 * Workbench-style extension reference for the Journey D trial. The server
 * builds a {@code PSExtensionRef} from the line, which requires the
 * {@code handler/context/name} shape (a bare class FQN is a 400); this is
 * the documented {@code ext:} example (a shipped generic UDF).
 */
const EXTENSION_REF = "Java/global/percussion/generic/sys_ToUpperCase";

function developerUrl(section) {
  const q = new URLSearchParams({
    entry: "developer",
    section,
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueName(prefix) {
  const stamp = Date.now().toString(36).replace(/[^a-z0-9]/g, "");
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, "").slice(2, 6);
  return `${prefix}${stamp}${rand}`.slice(0, 48);
}

function attachConsoleGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpectedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

async function openCatalog(page, section, panelTestId, newTestId) {
  await page.goto(developerUrl(section), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  const panel = page.locator(`[data-testid="${panelTestId}"]`);
  const listError = page.locator(`[data-testid="${panelTestId.replace("-panel", "-error")}"]`);
  await expect(panel).toBeVisible({ timeout: 30_000 });
  if (await listError.isVisible()) {
    throw new Error(`Developer ${section} catalog error: ${(await listError.innerText()).trim()}`);
  }
  await expect(page.locator(`[data-testid="${newTestId}"]`)).toBeVisible();
}

/**
 * Journey A pattern: identity step → details step → create, detail opens.
 * Returns the trial type name. `onName`, when given, receives the generated
 * name before any fallible step, so `finally` teardown (#7595) can reap a
 * type whose creation never reached the detail assertion.
 */
async function createTrialTypeViaWizard(page, prefix, onName) {
  await openCatalog(page, "content-types", "developer-ct-panel", "developer-ct-new");
  const typeName = uniqueName(prefix);
  if (onName) {
    onName(typeName);
  }
  await page.locator('[data-testid="developer-ct-new"]').click();
  await expect(page.locator('[data-testid="developer-ct-create"]')).toBeVisible();
  await page.locator('[data-testid="developer-ct-create-name"]').fill(typeName);
  await page
    .locator('[data-testid="developer-ct-create-label"]')
    .fill(`BCD trial ${typeName.slice(-6)}`);
  await page.locator('[data-testid="developer-ct-create-wizard-next"]').click();
  await page
    .locator('[data-testid="developer-ct-create-description"]')
    .fill("Journeys B-D trial type");
  await page.locator('[data-testid="developer-ct-create-wizard-next"]').click();
  await page.locator('[data-testid="developer-ct-create-save"]').click();
  const detail = page.locator('[data-testid="developer-ct-detail"]');
  await expect(detail).toBeVisible({ timeout: 30_000 });
  return typeName;
}

/** Lock-held UI delete of a trial content type; polls REST to 404. */
async function deleteTrialTypeViaUi(page, typeName) {
  // Edit/Save/Cancel toolbar (#8000/#8019): Edit acquires the design lock,
  // Save releases it, and the lock icon's title carries the locked state.
  const status = page.locator('[data-testid="developer-ct-lock-icon"]');
  const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
  await expect(status).toBeVisible({ timeout: 20_000 });
  if (!/locked by/i.test((await status.getAttribute("title")) || "")) {
    await expect(lockBtn).toBeEnabled({ timeout: 20_000 });
    await lockBtn.click();
    await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
  }
  await page.locator('[data-testid="developer-ct-delete"]').click();
  await expect(page.locator('[data-testid="developer-catalog-confirm-dialog"]')).toBeVisible();
  await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
  await expect
    .poll(
      async () => {
        const res = await page.request.get(
          `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}`,
        );
        return res.status();
      },
      { timeout: 30_000 },
    )
    .toBe(404);
}

/** JSON Accept for REST calls: PSNoContent writers 500 on a bare wildcard. */
const JSON_ACCEPT = { Accept: "application/json" };

/**
 * Best-effort trial-state teardown (#7595).
 *
 * Each journey test records what it created in a `trial` object as it goes
 * and runs the matching quiet cleanup in a `finally` block, so an assertion
 * failure or explicit `throw` mid-test no longer skips restore/cleanup and
 * leaves trial content types (or Journey D's modified field-rule
 * expression) behind -- including in persistent dev-mode runs where the CMS
 * is not a disposable QA cell.
 *
 * Quiet helpers below are deliberately assertion-free (no `expect`): a
 * throwing `finally` would replace the test's own failure, so every step
 * swallows its errors and preserves the original result. 404 on a quiet
 * step means the main path (or an earlier attempt) already removed the
 * object, which counts as clean.
 */

/** Run a cleanup step without ever masking the test's own failure. */
async function quietTrialStep(label, fn) {
  try {
    await fn();
  } catch (err) {
    console.warn(
      `[journeys-bcd cleanup] ${label}: ${err && err.message ? err.message : err}`,
    );
  }
}

/** Quiet REST DELETE: 2xx/404 means gone; anything else is logged, not thrown past. */
async function quietRestDelete(page, label, url) {
  await quietTrialStep(label, async () => {
    const res = await page.request.delete(url, { headers: JSON_ACCEPT });
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`HTTP ${res.status()}`);
    }
  });
}

/**
 * Quiet lock-held content-type delete (POST lock, then DELETE). A
 * pre-flight GET skips the settle wait when the main path already deleted
 * the type; otherwise a short settle lets the index thread consume queued
 * events before the type goes away (avoids the server ERROR the main
 * path's 30s wait guards against).
 */
async function quietDeleteTrialType(page, typeName) {
  if (!typeName) {
    return;
  }
  const key = encodeURIComponent(typeName);
  await quietTrialStep(`delete trial type ${typeName}`, async () => {
    const probe = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/contenttypes/${key}`,
      { headers: JSON_ACCEPT },
    );
    if (probe.status() === 404) {
      return;
    }
    // Full 30s settle like the main path: the index queue polls every
    // POLL_DELAY (20s), so anything shorter risks deleting the type with
    // queued events, which logs an invalid-content-type server ERROR.
    await page.waitForTimeout(30_000);
    try {
      await page.request.post(
        `${BASE_URL}/Rhythmyx/services/contenttypes/${key}/lock`,
        { headers: JSON_ACCEPT },
      );
    } catch {
      // Lock may already be held by this session; DELETE still attempted.
    }
    const res = await page.request.delete(
      `${BASE_URL}/Rhythmyx/services/contenttypes/${key}`,
      { headers: JSON_ACCEPT },
    );
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`HTTP ${res.status()}`);
    }
  });
}

/** Quiet single-attempt recycle + purge of a trial item by GUID. */
async function quietRecycleAndPurgeItem(page, itemId, itemName) {
  // Recycle is attempted on name alone (purge needs the GUID): a failed
  // echo assertion can leave the id unknown while the name is recorded.
  if (itemName) {
    await quietTrialStep(`recycle trial item ${itemName}`, async () => {
      if (itemId) {
        try {
          await page.request.post(
            `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(itemId)}/checkout`,
            { data: {}, headers: JSON_ACCEPT },
          );
        } catch {
          // Checkout is best-effort; the folder DELETE is still attempted.
        }
      }
      const res = await page.request.delete(
        `${BASE_URL}/Rhythmyx/rest/folders/item/Assets/${encodeURIComponent(itemName)}`,
        { headers: JSON_ACCEPT },
      );
      if (!res.ok() && res.status() !== 404) {
        throw new Error(`HTTP ${res.status()}`);
      }
    });
  }
  if (itemId) {
    await quietTrialStep(`purge trial item ${itemName}`, async () => {
      const res = await page.request.delete(
        `${BASE_URL}/Rhythmyx/rest/folders/recycle/${encodeURIComponent(itemId)}`,
        { headers: JSON_ACCEPT },
      );
      if (!res.ok() && res.status() !== 404) {
        throw new Error(`HTTP ${res.status()}`);
      }
    });
  }
}

/**
 * Quiet index-queue drain for a purged trial item: polls the trial search
 * until the item is absent (bounded), then a short settle. Skipped when
 * the main path already drained (`trial.drained`).
 */
async function quietDrainIndexQueue(page, searchName, itemName) {
  if (!searchName || !itemName) {
    return;
  }
  await quietTrialStep(`drain index queue for ${itemName}`, async () => {
    const url =
      `${BASE_URL}/Rhythmyx/services/searches/${encodeURIComponent(searchName)}/execute`;
    const deadline = Date.now() + 60_000;
    for (;;) {
      let absent = false;
      try {
        const exRes = await page.request.post(url, {
          headers: JSON_ACCEPT,
          data: { SearchExecuteRequest: {} },
        });
        if (exRes.ok()) {
          absent = !JSON.stringify(await exRes.json()).includes(itemName);
        }
      } catch {
        absent = false;
      }
      if (absent || Date.now() > deadline) {
        break;
      }
      await page.waitForTimeout(5_000);
    }
    await page.waitForTimeout(10_000);
  });
}

/** Journey B `finally` teardown: template (carries the trial association) then type. */
async function cleanupJourneyBTrial(page, trial) {
  if (trial.templateName) {
    await quietRestDelete(
      page,
      `delete trial template ${trial.templateName}`,
      `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(trial.templateName)}`,
    );
  }
  await quietDeleteTrialType(page, trial.typeName);
}

/** Journey C `finally` teardown: item, view, search, then type. */
async function cleanupJourneyCTrial(page, trial) {
  if (!trial.purged) {
    await quietRecycleAndPurgeItem(page, trial.itemId, trial.itemName);
  }
  if (!trial.drained) {
    await quietDrainIndexQueue(page, trial.searchName, trial.itemName);
  }
  if (trial.viewName) {
    await quietRestDelete(
      page,
      `delete trial view ${trial.viewName}`,
      `${BASE_URL}/Rhythmyx/services/views/${encodeURIComponent(trial.viewName)}`,
    );
  }
  if (trial.searchName) {
    await quietRestDelete(
      page,
      `delete trial search ${trial.searchName}`,
      `${BASE_URL}/Rhythmyx/services/searches/${encodeURIComponent(trial.searchName)}`,
    );
  }
  await quietDeleteTrialType(page, trial.itemTypeName);
}

/**
 * Journey D `finally` teardown: item, then type. The modified field-rule
 * expression lives on the trial type, so deleting the type removes the
 * modification with it -- no separate UI restore is attempted here.
 */
async function cleanupJourneyDTrial(page, trial) {
  if (!trial.purged) {
    await quietRecycleAndPurgeItem(page, trial.itemId, trial.itemName);
  }
  await quietDeleteTrialType(page, trial.typeName);
}

/**
 * Live item-create surface for trial types (#7582): POST
 * itemmanagement/item/create, then editor check-out + check-in so CX
 * search can find the item (mirrors explorer-copy-item
 * seedDisposableAsset: a missing check-in leaves workflow stateId 0). Returns the item id and
 * the server-echoed created name. `onCreated`, when given, receives
 * `{ itemId, createdName }` immediately after the create response parses,
 * before the fallible checkout/checkin steps, so `finally` teardown
 * (#7595) can reap an item whose check-in never completed.
 */
async function createTrialItemViaRest(page, contentType, itemName, onCreated) {
  const createRes = await page.request.post(
    `${BASE_URL}/Rhythmyx/services/itemmanagement/item/create`,
    {
      headers: JSON_ACCEPT,
      data: {
        ItemCreateRequest: {
          contentType,
          folderPath: "//Folders/$System$/Assets",
          name: itemName,
        },
      },
    },
  );
  expect(createRes.ok(), `item/create HTTP ${createRes.status()}`).toBe(true);
  const created = await createRes.json();
  const body =
    created == null || typeof created !== "object"
      ? {}
      : (created.ItemCreateResult ?? created.itemCreateResult ?? created);
  const itemId = String(body.itemId ?? body.ItemId ?? "").trim();
  const createdName = String(body.name ?? body.Name ?? "").trim();
  if (onCreated) {
    onCreated({ itemId, createdName });
  }
  expect(itemId.length, "item/create must return an item id").toBeGreaterThan(0);
  expect(createdName.length, "item/create must echo the item name").toBeGreaterThan(0);
  // A fresh item is not checked out: check it out before checking it in
  // (mirrors the editor-host create panel flow; checkIn of a never
  // checked-out item is a 409).
  const checkOutRes = await page.request.post(
    `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(itemId)}/checkout`,
    { data: {}, headers: JSON_ACCEPT },
  );
  expect(checkOutRes.ok(), `checkOut HTTP ${checkOutRes.status()}`).toBe(true);
  const checkInRes = await page.request.post(
    `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(itemId)}/checkin`,
    { data: {}, headers: JSON_ACCEPT },
  );
  const checkInBody = checkInRes.ok() ? "" : await checkInRes.text().catch(() => "");
  expect(checkInRes.ok(), `checkIn HTTP ${checkInRes.status()} ${checkInBody.slice(0, 300)}`).toBe(true);
  return { itemId, createdName };
}

/**
 * Item-save surface on a trial-type item (#7582): GET fields, PUT a new
 * value for the named field, GET again and prove the save persisted.
 */
/**
 * Normalize a GET-fetched ruleExpressions body for PUT (#7582): the GET
 * wire omits empty rule lists but PUT requires all four, and it collapses
 * single-element `parameters` to a bare object where PUT requires an
 * array (400 otherwise). Fill and wrap accordingly.
 */
function normalizeRuleParametersForPut(body) {
  if (body == null || typeof body !== "object") {
    return body;
  }
  for (const key of ["validation", "visibility", "inputTranslation", "outputTranslation"]) {
    if (!Array.isArray(body[key])) {
      body[key] = [];
    }
    for (const rule of body[key]) {
      if (rule != null && typeof rule === "object" && rule.parameters != null && !Array.isArray(rule.parameters)) {
        rule.parameters = [rule.parameters];
      }
    }
  }
  return body;
}

async function saveTrialItemTitleViaRest(page, itemId, fieldName, title) {
  const fieldsUrl =
    `${BASE_URL}/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(itemId)}`;
  const getRes = await page.request.get(fieldsUrl, { headers: JSON_ACCEPT });
  expect(getRes.ok(), `GET fields HTTP ${getRes.status()}`).toBe(true);
  const payload = await getRes.json();
  const rootKey = Object.prototype.hasOwnProperty.call(payload, "ItemEditorFields")
    ? "ItemEditorFields"
    : Object.prototype.hasOwnProperty.call(payload, "itemEditorFields")
      ? "itemEditorFields"
      : null;
  const body = rootKey ? payload[rootKey] : payload;
  const fields = Array.isArray(body.fields) ? body.fields : [];
  const titleField = fields.find((f) => f != null && f.name === fieldName);
  expect(titleField != null, `trial item must expose ${fieldName}`).toBe(true);
  titleField.value = title;
  const putRes = await page.request.put(fieldsUrl, {
    headers: JSON_ACCEPT,
    data: rootKey ? { [rootKey]: body } : body,
  });
  const putBody = putRes.ok() ? "" : await putRes.text().catch(() => "");
  expect(putRes.ok(), `PUT fields HTTP ${putRes.status()} ${putBody.slice(0, 400)}`).toBe(true);
  const reRes = await page.request.get(fieldsUrl, { headers: JSON_ACCEPT });
  expect(reRes.ok(), `re-GET fields HTTP ${reRes.status()}`).toBe(true);
  const rePayload = await reRes.json();
  const reBody = rootKey ? rePayload[rootKey] ?? rePayload : rePayload;
  const reFields = Array.isArray(reBody.fields) ? reBody.fields : [];
  const reTitle = reFields.find((f) => f != null && f.name === fieldName);
  expect(reTitle != null && String(reTitle.value), "saved title must round-trip").toBe(title);
}

/**
 * Rule-firing proof (#7582): PUT a rule-violating value, expect the save
 * to be rejected, then prove the stored value is unchanged (no save).
 */
async function saveTrialItemTitleViaRestRejects(page, itemId, fieldName, badTitle) {
  const fieldsUrl =
    `${BASE_URL}/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(itemId)}`;
  const getRes = await page.request.get(fieldsUrl, { headers: JSON_ACCEPT });
  expect(getRes.ok(), `GET fields HTTP ${getRes.status()}`).toBe(true);
  const payload = await getRes.json();
  const rootKey = Object.prototype.hasOwnProperty.call(payload, "ItemEditorFields")
    ? "ItemEditorFields"
    : Object.prototype.hasOwnProperty.call(payload, "itemEditorFields")
      ? "itemEditorFields"
      : null;
  const body = rootKey ? payload[rootKey] : payload;
  const fields = Array.isArray(body.fields) ? body.fields : [];
  const titleField = fields.find((f) => f != null && f.name === fieldName);
  expect(titleField != null, `trial item must expose ${fieldName}`).toBe(true);
  const preValue = String(titleField.value ?? "");
  titleField.value = badTitle;
  const putRes = await page.request.put(fieldsUrl, {
    headers: JSON_ACCEPT,
    data: rootKey ? { [rootKey]: body } : body,
  });
  expect(putRes.status(), "rule-violating save must be rejected with HTTP 400").toBe(400);
  const rejectBody = await putRes.text().catch(() => "");
  expect(
    rejectBody.includes(fieldName),
    `rejection body must name the failing field ${fieldName}: ${rejectBody.slice(0, 400)}`,
  ).toBe(true);
  const reRes = await page.request.get(fieldsUrl, { headers: JSON_ACCEPT });
  expect(reRes.ok(), `re-GET fields HTTP ${reRes.status()}`).toBe(true);
  const rePayload = await reRes.json();
  const reBody = rootKey ? rePayload[rootKey] ?? rePayload : rePayload;
  const reFields = Array.isArray(reBody.fields) ? reBody.fields : [];
  const reTitle = reFields.find((f) => f != null && f.name === fieldName);
  expect(reTitle != null && String(reTitle.value), "violating value must not persist").toBe(preValue);
}

/**
 * Recycle a trial item via the product deleteItem route. Recycle can 409
 * transiently on a busy cell (index/write contention on a just-created
 * item), so retry with a force check-in + editor checkout between attempts
 * (up to 3 tries) before failing with the collected diagnostics (#7582).
 */
async function recycleTrialItemViaRest(page, itemId, itemName) {
  const itemPath = `Assets/${encodeURIComponent(itemName)}`;
  const attempts = [];
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const coRes = await page.request.post(
      `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(itemId)}/checkout`,
      { data: {}, headers: JSON_ACCEPT },
    );
    let delRes = await page.request.delete(
      `${BASE_URL}/Rhythmyx/rest/folders/item/${itemPath}`,
      { headers: JSON_ACCEPT },
    );
    if (!delRes.ok() && attempt < 3) {
      const forceRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/itemmanagement/workflow/forceCheckIn/${encodeURIComponent(itemId)}`,
        { headers: JSON_ACCEPT },
      );
      attempts.push(
        `try${attempt}: checkout ${coRes.status}, delete ${delRes.status} ${(await delRes.text().catch(() => "")).slice(0, 160)}, forceCheckIn ${forceRes.status}`,
      );
      await page.waitForTimeout(30_000);
      continue;
    }
    attempts.push(
      `try${attempt}: checkout ${coRes.status}, delete ${delRes.status} ${delRes.ok() ? "" : (await delRes.text().catch(() => "")).slice(0, 200)}`,
    );
    expect(delRes.ok(), `folders/item DELETE failed [${attempts.join(" | ")}]`).toBe(true);
    return;
  }
}

/**
 * Drain the search index queue for a purged item (#7582): poll the trial
 * search until the item is absent, then pause so queued entries flush.
 * Deleting the trial type while its item entries are still queued logs a
 * server ERROR ("invalid content type id in index queue"), which fails
 * the C5 zero-ERROR gate.
 */
async function drainIndexQueueForItem(page, searchName, itemName) {
  const searchExecuteUrl =
    `${BASE_URL}/Rhythmyx/services/searches/${encodeURIComponent(searchName)}/execute`;
  await expect
    .poll(
      async () => {
        const exRes = await page.request.post(searchExecuteUrl, {
          headers: JSON_ACCEPT,
          data: { SearchExecuteRequest: {} },
        });
        if (!exRes.ok()) {
          return `HTTP ${exRes.status()}`;
        }
        let execBody = null;
        let bodyOk = true;
        try {
          execBody = await exRes.json();
        } catch {
          // Non-JSON body: cannot confirm absence, so keep polling
          // instead of falsely reporting "absent" (Codex P2, #7582).
          bodyOk = false;
        }
        if (!bodyOk) {
          return "unknown";
        }
        const text = JSON.stringify(execBody ?? {});
        return text.includes(itemName) ? "present" : "absent";
      },
      { timeout: 120_000 },
    )
    .toBe("absent");
  // Let the background index thread consume the purge events before the
  // trial type is deleted: deleting a type with queued events logs a
  // server ERROR ("invalid content type id in index queue"), which fails
  // the C5 zero-ERROR gate.
  await page.waitForTimeout(30_000);
}

/**
 * Purge exactly the recycled trial item by GUID (never the whole bin:
 * bulk empty would destroy unrelated recycled content on shared cells).
 * Recycled-but-unpurged trial items still block trial-type delete (#7582).
 */
async function purgeTrialItemViaRest(page, itemId) {
  const purgeRes = await page.request.delete(
    `${BASE_URL}/Rhythmyx/rest/folders/recycle/${encodeURIComponent(itemId)}`,
    { headers: JSON_ACCEPT },
  );
  expect(purgeRes.ok(), `purge recycled item HTTP ${purgeRes.status()}`).toBe(true);
}

/**
 * Narrow a trial search to the created item (#7582): GET the search def,
 * PUT it back with a `sys_title like <itemName>` field criterion (the
 * same `fields`-replace write the Developer editor field-editor sends),
 * so the unscoped execute page 1 contains exactly the trial item.
 */
async function addTitleCriterionViaRest(page, searchName, itemName) {
  const searchUrl =
    `${BASE_URL}/Rhythmyx/services/searches/${encodeURIComponent(searchName)}`;
  const getRes = await page.request.get(searchUrl, { headers: JSON_ACCEPT });
  expect(getRes.ok(), `GET search HTTP ${getRes.status()}`).toBe(true);
  const payload = await getRes.json();
  const rootKey = Object.prototype.hasOwnProperty.call(payload, "SearchDef")
    ? "SearchDef"
    : Object.prototype.hasOwnProperty.call(payload, "searchDef")
      ? "searchDef"
      : null;
  const def = rootKey ? payload[rootKey] : payload;
  def.fields = [{ fieldName: "sys_title", operator: "like", fieldValue: itemName }];
  const putRes = await page.request.put(searchUrl, {
    headers: JSON_ACCEPT,
    data: rootKey ? { [rootKey]: def } : def,
  });
  const putBody = putRes.ok() ? "" : await putRes.text().catch(() => "");
  expect(putRes.ok(), `PUT search fields HTTP ${putRes.status()} ${putBody.slice(0, 200)}`).toBe(true);
}

function rewriteTemplateName(xml, newName) {
  if (!/<assembly-template\b/i.test(xml)) {
    throw new Error("exported XML is missing assembly-template");
  }
  let out = xml;
  if (/<name>[^<]*<\/name>/i.test(out)) {
    out = out.replace(/<name>[^<]*<\/name>/i, `<name>${newName}</name>`);
  } else {
    out = out.replace(
      /<assembly-template\b[^>]*>/i,
      (open) => `${open}<name>${newName}</name>`,
    );
  }
  return out.replace(/<id>-?\d+<\/id>/gi, "");
}

test.describe("Create wizard Journeys B-D trials (#7529)", () => {
  test("Journey B: import template, associate trial type, slots render, restore", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    // Trial state for best-effort `finally` teardown (#7595).
    const trial = { typeName: null, templateName: null };
    try {
      // Type half of the assembly: a wizard-created trial type to associate.
      // The name is recorded before the fallible wizard steps (Codex P2, #7595).
      const typeName = await createTrialTypeViaWizard(page, "JourneyB", (n) => {
        trial.typeName = n;
      });

      // Import half: export perc.page, rewrite to a unique name, import.
      await openCatalog(page, "templates", "developer-tpl-panel", "developer-tpl-import");
      const exportRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/perc.page/export`,
      );
      expect(exportRes.ok(), `export HTTP ${exportRes.status()}`).toBe(true);
      const templateName = uniqueName("journeyB");
      trial.templateName = templateName;
      const importXml = rewriteTemplateName(await exportRes.text(), templateName);
      await page.setInputFiles('[data-testid="developer-tpl-import-file"]', {
        name: `${templateName}.xml`,
        mimeType: "application/xml",
        buffer: Buffer.from(importXml, "utf8"),
      });
      // Import is a two-step wizard (#7834): advance past the file step.
      const journeyBImportNext = page.locator(
        '[data-testid="developer-tpl-import-wizard-next"]',
      );
      if (await journeyBImportNext.isVisible()) {
        await journeyBImportNext.click();
      }
      await page.locator('[data-testid="developer-tpl-import-name"]').fill(templateName);
      await page.locator('[data-testid="developer-tpl-import-submit"]').click();
      const notice = page.locator('[data-testid="developer-tpl-import-notice"]');
      await expect(notice).toBeVisible({ timeout: 60_000 });
      await expect(notice).toContainText(/imported/i);
      await expect(page.locator('[data-testid="developer-tpl-table"]')).toContainText(
        templateName,
        { timeout: 30_000 },
      );

      // Open the imported template detail.
      const table = page.locator('[data-testid="developer-tpl-table"]');
      const row = table
        .locator('[data-testid^="developer-tpl-row-"]')
        .filter({ hasText: templateName });
      await expect(row.first()).toBeVisible();
      const openBtn = row.first().locator('button[aria-label^="Open "]');
      if (await openBtn.count()) {
        await openBtn.click();
      } else {
        await row.first().click();
      }
      const detail = page.locator('[data-testid="developer-tpl-detail"]');
      await expect(detail).toBeVisible({ timeout: 30_000 });

      // Associate the trial type (lock → add → save), mirroring the
      // content-type-assoc surface. Template detail is tabbed (#7992):
      // the association editor lives on the Content Types tab.
      const lockBtn = page.locator('[data-testid="developer-tpl-lock-edit"]');
      const saveBtn = page.locator('[data-testid="developer-tpl-lock-save"]');
      const status = page.locator('[data-testid="developer-tpl-lock-icon"]');
      const ctTab = page.locator('[data-testid="developer-tpl-tab-content-types"]');
      await expect(ctTab).toBeVisible({ timeout: 30_000 });
      await ctTab.click();
      await expect(lockBtn).toBeEnabled();
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await page.locator('[data-testid="developer-tpl-ct-input"]').fill(typeName);
      await page.locator('[data-testid="developer-tpl-ct-add"]').click();
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      const detailNotice = page.locator('[data-testid="developer-tpl-detail-notice"]');
      const detailError = page.locator('[data-testid="developer-tpl-detail-error"]');
      await expect(detailNotice.or(detailError).first()).toBeVisible({ timeout: 20_000 });
      if (await detailError.isVisible()) {
        throw new Error(`Assoc save failed: ${(await detailError.innerText()).trim()}`);
      }
      await expect(detailNotice).toContainText(/saved/i);
      const assocRow = page
        .locator('[data-testid^="developer-tpl-ct-row-"]')
        .filter({ hasText: typeName });
      await expect(assocRow.first()).toBeVisible();

      // Slot assignment renders for the assembled template (perc.page ships
      // slots, so the slots editor must render inside the Slots tab).
      const slotsTab = page.locator('[data-testid="developer-tpl-tab-slots"]');
      await expect(slotsTab).toBeVisible({ timeout: 20_000 });
      await slotsTab.click();
      const slotsSection = page.locator('[data-testid="developer-tpl-slots"]');
      await expect(slotsSection).toBeVisible({ timeout: 20_000 });
      const slotsTable = page.locator('[data-testid="developer-tpl-slots-table"]');
      await expect(slotsTable).toBeVisible({ timeout: 20_000 });
      const slotBoxes = page.locator('[data-testid^="developer-tpl-slot-check-"]');
      expect(await slotBoxes.count()).toBeGreaterThan(0);
      await page.screenshot({ path: "test-results/live-proof-7529-journey-b.png" });

      // Restore: Save released the lock, so re-acquire Edit on the Content
      // Types tab before removing the association.
      await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });
      await ctTab.click();
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await assocRow
        .first()
        .locator('button[data-testid^="developer-tpl-ct-remove-"]')
        .click();
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      await expect(detailNotice.or(detailError).first()).toBeVisible({ timeout: 20_000 });
      if (await detailError.isVisible()) {
        throw new Error(`Assoc restore failed: ${(await detailError.innerText()).trim()}`);
      }
      await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });

      // Cleanup: REST DELETE the imported template (Developer detail ships
      // no delete control), then lock-held UI delete of the trial type.
      // Deleted-template readback is 404 (#7581): the detail GET must not
      // 500 after DELETE.
      const delRes = await page.request.delete(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(templateName)}`,
      );
      expect(delRes.ok(), `DELETE template HTTP ${delRes.status()}`).toBe(true);

      const goneRes = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(templateName)}`,
        { headers: JSON_ACCEPT },
      );
      expect(goneRes.status(), `GET deleted template HTTP ${goneRes.status()}`).toBe(404);

      await page.goto(developerUrl("templates"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-tpl-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const goneTable = page.locator('[data-testid="developer-tpl-table"]');
      if (await goneTable.count()) {
        await expect(goneTable).not.toContainText(templateName, { timeout: 30_000 });
      }

      await page.goto(developerUrl("content-types"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-ct-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const ctTable = page.locator('[data-testid="developer-ct-table"]');
      const ctRow = ctTable
        .locator('[data-testid^="developer-ct-row-"]')
        .filter({ hasText: typeName });
      await expect(ctRow.first()).toBeVisible({ timeout: 20_000 });
      const ctOpen = ctRow.first().locator('button[aria-label^="Open "]');
      if (await ctOpen.count()) {
        await ctOpen.click();
      } else {
        await ctRow.first().click();
      }
      await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
        timeout: 30_000,
      });
      // Let the background index thread consume the association-save events
      // before deleting the trial type (queued events for a deleted type log
      // a server ERROR, failing the C5 zero-ERROR gate).
      await page.waitForTimeout(30_000);
      await deleteTrialTypeViaUi(page, typeName);

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      await cleanupJourneyBTrial(page, trial);
    }
  });

  test("Journey C: shared search/view pair runs from Content Explorer", async ({ page }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    // Trial state for best-effort `finally` teardown (#7595).
    const trial = {
      itemTypeName: null,
      searchName: null,
      viewName: null,
      itemId: null,
      itemName: null,
      drained: false,
      purged: false,
    };
    try {
      // Trial type half: a wizard-created type to own the created item.
      // This is the live item-create surface for arbitrary trial types
      // (#7582): the React editor host create panel and Explorer New Item
      // both POST this endpoint, so proving it here proves the surface.
      // The name is recorded before the fallible wizard steps (Codex P2, #7595).
      const itemTypeName = await createTrialTypeViaWizard(page, "JourneyC", (n) => {
        trial.itemTypeName = n;
      });

      // Shared search half.
      await openCatalog(page, "searches", "developer-sr-panel", "developer-sr-new");
      const searchName = uniqueName("journeyC");
      trial.searchName = searchName;
      await page.locator('[data-testid="developer-sr-new"]').click();
      await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible();
      await page.locator('[data-testid="developer-sr-name"]').fill(searchName);
      await page.locator('[data-testid="developer-sr-label"]').fill(`${searchName} label`);
      await page.locator('[data-testid="developer-sr-create-wizard-next"]').click();
      await page
        .locator('[data-testid="developer-sr-description"]')
        .fill("Journeys B-D trial search");
      await page.locator('[data-testid="developer-sr-save"]').click();
      const srNotice = page.locator('[data-testid="developer-sr-editor-notice"]');
      const srError = page.locator('[data-testid="developer-sr-detail-error"]');
      await expect(srNotice.or(srError).first()).toBeVisible({ timeout: 20_000 });
      if (await srError.isVisible()) {
        throw new Error(`Search create failed: ${(await srError.innerText()).trim()}`);
      }

      // Pre-generate the trial item name and narrow the search to it now:
      // the view + type + item creation below acts as a propagation soak so
      // the criterion is visible to the CX execute path deterministically.
      const trialItemName = uniqueName("journeyCitem");
      // Fallback until the server-echoed name is known: if the echo
      // assertion below fails, `finally` still attempts item cleanup.
      trial.itemName = trialItemName;
      await addTitleCriterionViaRest(page, searchName, trialItemName);

      // Shared view half (standard view, default type).
      await openCatalog(page, "views", "developer-vw-panel", "developer-vw-new");
      const viewName = uniqueName("journeyC");
      trial.viewName = viewName;
      await page.locator('[data-testid="developer-vw-new"]').click();
      await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible();
      await page.locator('[data-testid="developer-vw-name"]').fill(viewName);
      await page.locator('[data-testid="developer-vw-label"]').fill(`${viewName} label`);
      await page.locator('[data-testid="developer-vw-create-wizard-next"]').click();
      await page
        .locator('[data-testid="developer-vw-description"]')
        .fill("Journeys B-D trial view");
      await page.locator('[data-testid="developer-vw-save"]').click();
      const vwNotice = page.locator('[data-testid="developer-vw-editor-notice"]');
      const vwError = page.locator('[data-testid="developer-vw-detail-error"]');
      await expect(vwNotice.or(vwError).first()).toBeVisible({ timeout: 20_000 });
      if (await vwError.isVisible()) {
        throw new Error(`View create failed: ${(await vwError.innerText()).trim()}`);
      }

      // Item half (#7582): create an item of the trial type through the
      // live REST item-create surface (same endpoint the editor host and
      // Explorer New Item POST). The server sanitizes the name, so the
      // created name echoed back is the assertion key below.
      const createRes = await page.request.post(
        `${BASE_URL}/Rhythmyx/services/itemmanagement/item/create`,
        {
          headers: JSON_ACCEPT,
          data: {
            ItemCreateRequest: {
              contentType: itemTypeName,
              folderPath: "//Folders/$System$/Assets",
              name: trialItemName,
            },
          },
        },
      );
      expect(createRes.ok(), `item/create HTTP ${createRes.status()}`).toBe(true);
      const created = await createRes.json();
      const createdBody =
        created == null || typeof created !== "object"
          ? {}
          : (created.ItemCreateResult ?? created.itemCreateResult ?? created);
      const createdItemId = String(
        createdBody.itemId ?? createdBody.ItemId ?? "",
      ).trim();
      const createdName = String(
        createdBody.name ?? createdBody.Name ?? "",
      ).trim();
      // Recorded before the fallible echo assertions (Codex P2, #7595).
      // An empty echo never overwrites the requested-name fallback.
      trial.itemId = createdItemId;
      if (createdName) {
        trial.itemName = createdName;
      }
      expect(createdItemId.length, "item/create must return an item id").toBeGreaterThan(0);
      expect(createdName.length, "item/create must echo the item name").toBeGreaterThan(0);
      expect(createdName, "server must echo the requested item name").toBe(trialItemName);

      // A fresh item is not checked out: check it out before checking it
      // in (mirrors the editor-host create panel flow; checkIn of a never
      // checked-out item is a 409).
      const checkOutRes = await page.request.post(
        `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(createdItemId)}/checkout`,
        { data: {}, headers: JSON_ACCEPT },
      );
      expect(checkOutRes.ok(), `checkOut HTTP ${checkOutRes.status()}`).toBe(true);

      // Check the item in so CX search can find it (seedDisposableAsset
      // parity: a missing check-in leaves workflow stateId 0).
      const checkInRes = await page.request.post(
        `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(createdItemId)}/checkin`,
        { data: {}, headers: JSON_ACCEPT },
      );
      expect(checkInRes.ok(), `checkIn HTTP ${checkInRes.status()}`).toBe(true);

      // Touch-save so the stored sys_title is materialized: untouched
      // wizard-created items keep a null stored sys_title, which makes the
      // legacy recycle path NPE ("itemName is null") on delete (#7582).
      await saveTrialItemTitleViaRest(page, createdItemId, "sys_title", createdName);
      const recheckInRes = await page.request.post(
        `${BASE_URL}/Rhythmyx/rest/editor/items/${encodeURIComponent(createdItemId)}/checkin`,
        { data: {}, headers: JSON_ACCEPT },
      );
      expect(recheckInRes.ok(), `re-checkin HTTP ${recheckInRes.status()}`).toBe(true);

      // Index settle: the search backend indexes asynchronously, so poll the
      // same execute endpoint the CX picker runs until the created item
      // appears (or the timeout proves it is not indexed).
      const searchExecuteUrl =
        `${BASE_URL}/Rhythmyx/services/searches/${encodeURIComponent(searchName)}/execute`;
      await expect
        .poll(
          async () => {
            const exRes = await page.request.post(searchExecuteUrl, {
              headers: JSON_ACCEPT,
              data: { SearchExecuteRequest: {} },
            });
            if (!exRes.ok()) {
              const snippet = (await exRes.text().catch(() => "")).slice(0, 160);
              return `HTTP ${exRes.status()} ${snippet}`;
            }
            let execBody = null;
            try {
              execBody = await exRes.json();
            } catch {
              // Non-JSON execute body: fall through to the non-terminal
              // verdict so expect.poll retries; the terminal toBe still gates.
              execBody = null;
            }
            const text = JSON.stringify(execBody ?? {});
            return text.includes(createdName) ? "FOUND" : "missing";
          },
          { timeout: 120_000 },
        )
        .toBe("FOUND");

      // View half of the CX run: standard views execute from the Explorer
      // Views tree (Developer detail Execute ships for custom URL views
      // only). Expand My Content, open the created view leaf, and assert the
      // post-execute region settles to rows, empty, or a named error.
      await page.goto(explorerEntryUrl(BASE_URL), { waitUntil: "networkidle" });
      await expect(page.locator(`[data-testid="${CXV_IDS.shell}"]`)).toBeVisible({
        timeout: 30_000,
      });
      const viewsTree = page.locator(`[data-testid="${CXV_IDS.viewsTree}"]`);
      await expect(viewsTree).toBeVisible({ timeout: 20_000 });
      const myContentRow = page.locator(`[data-testid="${CXV_IDS.groupRow(PARENT_MY_CONTENT)}"]`);
      await expect(myContentRow).toBeVisible({ timeout: 10_000 });
      if ((await myContentRow.getAttribute("aria-expanded")) !== "true") {
        await myContentRow.click();
      }
      await expect(myContentRow).toHaveAttribute("aria-expanded", "true");
      const viewLeaf = page.locator(`[data-testid="${CXV_IDS.leaf(viewName)}"]`);
      await expect(
        viewLeaf,
        `Explorer Views tree must list the created view ${viewName}`,
      ).toBeVisible({ timeout: 20_000 });
      await viewLeaf.click();
      await expect(page.locator(viewsPostExecuteRegionSelector()).first()).toBeVisible({
        timeout: 30_000,
      });
      // Settle past the loading state to a terminal region (rows, empty, or
      // error) before proving and navigating away.
      const vwLoading = page.locator(`[data-testid="${CXV_IDS.resultsLoading}"]`);
      if (await vwLoading.isVisible().catch(() => false)) {
        await expect(vwLoading).toBeHidden({ timeout: 30_000 });
      }
      await expect(page.locator(`[data-testid="${CXV_IDS.results}"]`)).toBeVisible({
        timeout: 10_000,
      });
      const vwList = page.locator(`[data-testid="${CXV_IDS.resultsList}"]`);
      const vwEmpty = page.locator(`[data-testid="${CXV_IDS.resultsEmpty}"]`);
      const vwErr = page.locator(`[data-testid="${CXV_IDS.resultsError}"]`);
      await expect(vwList.or(vwEmpty).or(vwErr).first()).toBeVisible({ timeout: 10_000 });

      // CX half: run the created search from the Content Explorer
      // saved-search picker and assert the post-execute region settles.
      // NOTE: do NOT scope the run by selecting the Assets tree node — the
      // panel would execute with folderPath `//Assets`, which the server
      // rejects (only `//Folders/$System$/Assets` resolves). The run stays
      // unscoped; the field criterion narrows it to the created item.
      await page.goto(explorerEntryUrl(BASE_URL), { waitUntil: "networkidle" });
      await expect(page.locator(`[data-testid="${CX_IDS.shell}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await page.locator(`[data-testid="${CX_IDS.menuView}"]`).click();
      await page.locator(`[data-testid="${CX_IDS.toggleSearch}"]`).click();
      await expect(page.locator(`[data-testid="${CX_IDS.searchPanel}"]`)).toBeVisible({
        timeout: 10_000,
      });
      const select = page.locator(`[data-testid="${CX_IDS.savedSelect}"]`);
      await expect(select).toBeVisible({ timeout: 20_000 });
      const optionValues = await select
        .locator("option")
        .evaluateAll((opts) => opts.map((o) => String(o.value || "").trim()));
      expect(
        optionValues,
        `CX picker must list the created search ${searchName}`,
      ).toContain(searchName);
      await select.selectOption(searchName);
      const runBtn = page.locator(`[data-testid="${CX_IDS.savedRun}"]`);
      await expect(runBtn).toBeEnabled({ timeout: 5_000 });
      await runBtn.click();
      await expect(page.locator(postExecuteRegionSelector()).first()).toBeVisible({
        timeout: 30_000,
      });
      // Settle past the loading state to a terminal region before proving.
      const srLoading = page.locator(`[data-testid="${CX_IDS.resultsLoading}"]`);
      if (await srLoading.isVisible().catch(() => false)) {
        await expect(srLoading).toBeHidden({ timeout: 30_000 });
      }
      const srList = page.locator(`[data-testid="${CX_IDS.resultsList}"]`);
      const srEmpty = page.locator(`[data-testid="${CX_IDS.resultsEmpty}"]`);
      const srErr = page.locator(`[data-testid="${CX_IDS.resultsError}"]`);
      await expect(srList.or(srEmpty).or(srErr).first()).toBeVisible({ timeout: 10_000 });
      // Item-found assertion (#7582): the search that ran above must list
      // the trial-type item created through the live item-create surface.
      await expect(srList).toContainText(createdName, { timeout: 30_000 });
      await page.screenshot({ path: "test-results/live-proof-7529-journey-c.png" });

      // Cleanup: stamp a title (recycle reads sys_title — a null core
      // value NPEs the recycle path), then recycle the created item
      // (checkout-first: recycle 409s without the session lock), purge just
      // that item by GUID (never the whole bin), and drain the index queue
      // while the trial search still exists — then delete the view and the
      // search (Developer UI confirm).
      await saveTrialItemTitleViaRest(page, createdItemId, "sys_title", createdName);
      await recycleTrialItemViaRest(page, createdItemId, createdName);
      await purgeTrialItemViaRest(page, createdItemId);
      // Already purged: skip the finally teardown's recycle/checkout retry,
      // which would log a server ERROR for the purged content id.
      trial.purged = true;
      await drainIndexQueueForItem(page, searchName, createdName);
      trial.drained = true;
      await page.goto(developerUrl("views"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const vwTable = page.locator('[data-testid="developer-vw-table"]');
      if (await vwTable.count()) {
        const vwRow = vwTable
          .locator('[data-testid^="developer-vw-row-"]')
          .filter({ hasText: viewName });
        if ((await vwRow.count()) > 0) {
          const open = vwRow.first().locator('button[aria-label^="Open "]');
          if (await open.count()) {
            await open.click();
          } else {
            await vwRow.first().click();
          }
          await expect(page.locator('[data-testid="developer-vw-detail"]')).toBeVisible({
            timeout: 30_000,
          });
          await page.locator('[data-testid="developer-vw-delete"]').click();
          await confirmDeveloperCatalogDelete(page);
        }
      }
      // Deletion is proven through the catalog list (user-visible removal).
      await page.goto(developerUrl("views"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-vw-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const goneVwTable = page.locator('[data-testid="developer-vw-table"]');
      if (await goneVwTable.count()) {
        await expect(goneVwTable).not.toContainText(viewName, { timeout: 30_000 });
      }

      await page.goto(developerUrl("searches"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const srTable = page.locator('[data-testid="developer-sr-table"]');
      if (await srTable.count()) {
        const srRow = srTable
          .locator('[data-testid^="developer-sr-row-"]')
          .filter({ hasText: searchName });
        if ((await srRow.count()) > 0) {
          const open = srRow.first().locator('button[aria-label^="Open "]');
          if (await open.count()) {
            await open.click();
          } else {
            await srRow.first().click();
          }
          await expect(page.locator('[data-testid="developer-sr-detail"]')).toBeVisible({
            timeout: 30_000,
          });
          await page.locator('[data-testid="developer-sr-delete"]').click();
          await confirmDeveloperCatalogDelete(page);
        }
      }
      // Deletion is proven through the catalog list (user-visible removal).
      await page.goto(developerUrl("searches"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-sr-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const goneSrTable = page.locator('[data-testid="developer-sr-table"]');
      if (await goneSrTable.count()) {
        await expect(goneSrTable).not.toContainText(searchName, { timeout: 30_000 });
      }

      // Trial type cleanup: the recycled item was purged and the index
      // drained above, so the lock-held UI delete must poll to 404.
      await page.goto(developerUrl("content-types"), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="developer-ct-panel"]')).toBeVisible({
        timeout: 30_000,
      });
      const ctTable = page.locator('[data-testid="developer-ct-table"]');
      const ctRow = ctTable
        .locator('[data-testid^="developer-ct-row-"]')
        .filter({ hasText: itemTypeName });
      await expect(ctRow.first()).toBeVisible({ timeout: 20_000 });
      const ctOpen = ctRow.first().locator('button[aria-label^="Open "]');
      if (await ctOpen.count()) {
        await ctOpen.click();
      } else {
        await ctRow.first().click();
      }
      await expect(page.locator('[data-testid="developer-ct-detail"]')).toBeVisible({
        timeout: 30_000,
      });
      await deleteTrialTypeViaUi(page, itemTypeName);

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      await cleanupJourneyCTrial(page, trial);
    }
  });

  test("Journey D: extension field rule registers, fires on item save, and restores", async ({ page }) => {
    test.setTimeout(300_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    await loginAsAdmin(page);
    // Trial state for best-effort `finally` teardown (#7595).
    const trial = { typeName: null, itemId: null, itemName: null, purged: false };
    try {
      const typeName = await createTrialTypeViaWizard(page, "JourneyD", (n) => {
        trial.typeName = n;
      });
      // Create the trial item BEFORE registering the rule: the registered
      // ext rule rejects every save on the type (item/create itself 500s
      // with the rule active), so the item must already exist for the
      // firing proof below. The name is recorded before the fallible
      // create/checkout/checkin steps (Codex P2, #7595).
      const newRuleItemName = uniqueName("journeyDitem");
      trial.itemName = newRuleItemName;
      // The id is recorded inside the helper right after the create
      // response parses, before checkout/checkin (Codex P2, #7595).
      const { itemId: ruleItemId, createdName: ruleItemName } =
        await createTrialItemViaRest(page, typeName, newRuleItemName, (created) => {
          trial.itemId = created.itemId;
          // An empty echo never overwrites the requested-name fallback.
          if (created.createdName) {
            trial.itemName = created.createdName;
          }
        });
      trial.itemId = ruleItemId;
      trial.itemName = ruleItemName;
      // Field-rule expressions live on the detail panel's Field Config tab
      // (#7991/#8019); the default Fields tab keeps it hidden.
      const fieldConfigTab = page.locator('[data-testid="developer-ct-tab-field-config"]');
      await expect(fieldConfigTab).toBeVisible({ timeout: 30_000 });
      await fieldConfigTab.click();
      const fieldSelect = page.locator('[data-testid="developer-ct-fr-field"]');
      await expect(fieldSelect).toBeVisible({ timeout: 20_000 });
      // Drive all rule writes at sys_title (not the select default): UI
      // writes invalidate the design cache the save path reads, so the
      // firing proof below cannot go stale (see #7582).
      await fieldSelect.selectOption("sys_title");
      await expect(fieldSelect).toHaveValue("sys_title", { timeout: 10_000 });
      const fieldName = "sys_title";
      const validation = page.locator('[data-testid="developer-ct-fr-validation"]');
      await expect(validation).toBeVisible();
      await expect(page.locator('[data-testid="developer-ct-fr-loading"]')).toHaveCount(0, {
        timeout: 20_000,
      });

      const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
      const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
      const status = page.locator('[data-testid="developer-ct-lock-icon"]');
      const ctNotice = page.locator('[data-testid="developer-ct-detail-notice"]');
      const ctError = page.locator('[data-testid="developer-ct-detail-error"]');
      const frError = page.locator('[data-testid="developer-ct-fr-error"]');

      await expect(lockBtn).toBeEnabled({ timeout: 30_000 });
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await expect(validation).toBeEnabled();

      const originalText = await validation.inputValue();
      const extensionLine = `ext:${EXTENSION_REF}`;
      const fullText = [originalText, extensionLine]
        .filter((s) => s && s.length > 0)
        .join("\n");
      await validation.fill(fullText);
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      await expect(ctNotice.or(ctError).or(frError).first()).toBeVisible({ timeout: 20_000 });
      if (await ctError.isVisible()) {
        throw new Error(`Save failed: ${(await ctError.innerText()).trim()}`);
      }
      if (await frError.isVisible()) {
        throw new Error(`Field-rule save failed: ${(await frError.innerText()).trim()}`);
      }
      await expect(ctNotice).toContainText(/saved/i);
      // Save persists and releases the design lock (#8000).
      await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });

      const ruleUrl =
        `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}` +
        `/fields/${encodeURIComponent(fieldName)}/ruleExpressions`;
      const afterRes = await page.request.get(ruleUrl);
      expect(afterRes.ok(), `GET ruleExpressions HTTP ${afterRes.status()}`).toBe(true);
      const afterBody = JSON.stringify(await afterRes.json());
      expect(
        afterBody.includes(EXTENSION_REF),
        `GET ruleExpressions must round-trip ${EXTENSION_REF}`,
      ).toBe(true);
      await page.screenshot({ path: "test-results/live-proof-7529-journey-d.png" });

      // Item-save + firing half (#7582, named rejection #7604): the live save path evaluates the
      // registered extension rule. The shipped ToUpperCase UDF cannot pass
      // Boolean validation, so every save is rejected (the rule fires):
      // expect HTTP 400 with a body naming the failing field, and the stored value must be
      // unchanged (no save). The server log names the rule implementation on failure.
      // The item already exists (created before the rule was registered);
      // the violating save below must be rejected and persist nothing.
      await saveTrialItemTitleViaRestRejects(
        page,
        ruleItemId,
        fieldName,
        uniqueName("JourneyD"),
        ruleItemName
      );
      const ruleAfterSaveRes = await page.request.get(ruleUrl);
      expect(ruleAfterSaveRes.ok(), `ruleExpressions after item save HTTP ${ruleAfterSaveRes.status()}`).toBe(true);
      const ruleAfterSaveBody = JSON.stringify(await ruleAfterSaveRes.json());
      expect(
        ruleAfterSaveBody.includes(EXTENSION_REF),
        "rule must survive a rejected item save",
      ).toBe(true);
      await page.screenshot({ path: "test-results/live-proof-7582-journey-d.png" });

      // Restore the original expressions now that the firing proof is done.
      // The first Save released the lock, so re-acquire Edit first.
      await expect(lockBtn).toBeEnabled({ timeout: 20_000 });
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
      await expect(validation).toBeEnabled();
      await validation.fill(originalText);
      if ((await validation.inputValue()) !== originalText) {
        throw new Error("restore fill did not take");
      }
      if (originalText !== fullText) {
        await expect(saveBtn).toBeEnabled();
        await saveBtn.click();
        await expect(ctNotice.or(ctError).or(frError).first()).toBeVisible({ timeout: 20_000 });
        if (await ctError.isVisible()) {
          throw new Error(`Restore save failed: ${(await ctError.innerText()).trim()}`);
        }
        if (await frError.isVisible()) {
          throw new Error(`Restore field-rule save failed: ${(await frError.innerText()).trim()}`);
        }
        const restoredRes = await page.request.get(ruleUrl);
        expect(restoredRes.ok()).toBe(true);
        const restoredBody = JSON.stringify(await restoredRes.json());
        expect(restoredBody.includes(EXTENSION_REF)).toBe(false);
      }

      // With the rule restored away, the item saves normally (proves the
      // rule was the blocker and the item-save surface works end to end).
      await saveTrialItemTitleViaRest(page, ruleItemId, fieldName, ruleItemName);

      await recycleTrialItemViaRest(page, ruleItemId, ruleItemName);

      // Purge the recycled item, let the index queue flush (a 30s settle;
      // deleting the type with queued events logs a server ERROR), then
      // clean up the trial type.
      await purgeTrialItemViaRest(page, ruleItemId);
      // Already purged: skip the finally teardown's recycle/checkout retry,
      // which would log a server ERROR for the purged content id.
      trial.purged = true;
      await page.waitForTimeout(30_000);
      await deleteTrialTypeViaUi(page, typeName);

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      await cleanupJourneyDTrial(page, trial);
    }
  });
});
