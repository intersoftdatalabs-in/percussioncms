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
 * Developer Content Type item-level exits (CD-09 / #3895 chrome + #3905 persist).
 *
 * Chrome: Admin locks a type, edits item-level input translations, saves via
 * PUT .../itemExits, then GET lists the new set. Unlocked save is blocked;
 * lock is not stolen.
 *
 * Persist: After a held design lock, PUT reconstructed GET rows plus a valid
 * IPSItemInputTransformer (not field UDFs such as sys_ToUpperCase). Unlocked
 * PUT is 409. Pipe pre/post exits are omitted so percPage is unchanged.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-content-type-item-exits.spec.js
 *   perc-devctl qa-down
 * </pre>
 */
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { catalogRowSelector } = require("./helpers/developer-catalog-selectors");

/** Item-level IPSItemInputTransformer present on H2 sample types — not sys_ToUpperCase. */
const SAMPLE_FQN = "Java/global/percussion/content/sys_cleanReservedHtmlClasses";
const SAMPLE_PARAM = "sys_title";
const SAMPLE_TYPES = ["percRawHtmlAsset", "percPage", "percFileAsset"];

function unwrapItemExits(payload) {
  if (payload == null || typeof payload !== "object") {
    return {
      inputTranslations: [],
      outputTranslations: [],
      validations: [],
      preExits: [],
      postExits: [],
    };
  }
  const nested =
    payload.ContentTypeItemExits && typeof payload.ContentTypeItemExits === "object"
      ? payload.ContentTypeItemExits
      : payload.contentTypeItemExits && typeof payload.contentTypeItemExits === "object"
        ? payload.contentTypeItemExits
        : payload;
  const asList = (raw, itemKey) => {
    if (raw == null) {
      return [];
    }
    if (Array.isArray(raw)) {
      return raw;
    }
    if (typeof raw !== "object") {
      return [];
    }
    if (Array.isArray(raw[itemKey])) {
      return raw[itemKey];
    }
    if (raw[itemKey] && typeof raw[itemKey] === "object") {
      return [raw[itemKey]];
    }
    if (typeof raw.empty === "boolean" && Object.keys(raw).every((k) => k === "empty")) {
      return [];
    }
    if (
      raw.extension ||
      raw.name ||
      raw.type ||
      raw.conditionals ||
      raw.variable ||
      raw.summary ||
      "value" in raw
    ) {
      return [raw];
    }
    return [];
  };
  const normalizeParams = (raw) =>
    asList(raw, "ContentTypeItemExitParam").map((p) => {
      const out = {};
      if (p && typeof p.name === "string") {
        out.name = p.name;
      }
      out.value = p && p.value != null ? String(p.value) : "";
      return out;
    });
  const normalizeConditionals = (raw) =>
    asList(raw, "ContentTypeFieldConditional").map((c) => ({
      variable: c && c.variable != null ? String(c.variable) : "",
      operator: c && c.operator != null ? String(c.operator) : "",
      value: c && c.value != null ? String(c.value) : "",
    }));
  const normalizeApplyWhen = (raw) =>
    asList(raw, "ContentTypeFieldRule").map((rule) => ({
      type: rule && rule.type != null ? String(rule.type) : "",
      conditionals: normalizeConditionals(rule && rule.conditionals),
      summary: rule && rule.summary != null ? String(rule.summary) : "",
    }));
  const normalizeExits = (raw) =>
    asList(raw, "ContentTypeItemExit").map((item) => ({
      extension: exitExtension(item),
      parameters: normalizeParams(item && item.parameters),
      applyWhen: normalizeApplyWhen(item && item.applyWhen),
      condition: item && item.condition != null ? String(item.condition) : "",
    }));
  return {
    inputTranslations: normalizeExits(nested.inputTranslations),
    outputTranslations: normalizeExits(nested.outputTranslations),
    validations: normalizeExits(nested.validations),
    preExits: normalizeExits(nested.preExits),
    postExits: normalizeExits(nested.postExits),
    maxErrorsToStopValidation: nested.maxErrorsToStopValidation,
  };
}

function exitExtension(item) {
  if (!item || typeof item !== "object") {
    return "";
  }
  return String(item.extension || item.name || "").trim();
}

function firstParamValue(item) {
  if (!item || !Array.isArray(item.parameters) || item.parameters.length === 0) {
    return "";
  }
  const v = item.parameters[0] && item.parameters[0].value;
  return v != null ? String(v) : "";
}

function exitKey(item) {
  return `${exitExtension(item).toLowerCase()}|${firstParamValue(item)}`;
}

const SAMPLE_KEY = `${SAMPLE_FQN.toLowerCase()}|${SAMPLE_PARAM}`;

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
  expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual([]);
}

function itemExitsUrl(typeName) {
  return `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}/itemExits`;
}

function lockUrl(typeName) {
  return `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}/lock`;
}

function unlockUrl(typeName) {
  return `${BASE_URL}/Rhythmyx/services/contenttypes/${encodeURIComponent(typeName)}/unlock`;
}

async function getJson(page, url) {
  const res = await page.request.get(url, {
    headers: { Accept: "application/json" },
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Non-JSON GET ${res.status()} ${url}: ${String(text).slice(0, 400)}`);
  }
  return { status: res.status(), json, text };
}

async function postJson(page, url) {
  const res = await page.request.post(url, {
    headers: { Accept: "application/json" },
  });
  const text = await res.text();
  return { status: res.status(), text };
}

async function putItemExits(page, typeName, envelope) {
  const wrapRes = await page.request.put(itemExitsUrl(typeName), {
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    data: { ContentTypeItemExits: envelope },
  });
  return { status: wrapRes.status(), text: await wrapRes.text() };
}

function persistEnvelope(current, extraInput) {
  const inputs = [...(current.inputTranslations || [])];
  if (extraInput) {
    inputs.push(extraInput);
  }
  const envelope = {
    inputTranslations: inputs.map((item) => ({
      extension: exitExtension(item),
      parameters: item.parameters || [],
      applyWhen: item.applyWhen || [],
    })),
    outputTranslations: (current.outputTranslations || []).map((item) => ({
      extension: exitExtension(item),
      parameters: item.parameters || [],
      applyWhen: item.applyWhen || [],
    })),
    validations: (current.validations || []).map((item) => ({
      extension: exitExtension(item),
      parameters: item.parameters || [],
      applyWhen: item.applyWhen || [],
    })),
  };
  if (current.maxErrorsToStopValidation != null) {
    envelope.maxErrorsToStopValidation = current.maxErrorsToStopValidation;
  }
  return envelope;
}

async function resolveSampleType(page) {
  const failures = [];
  for (const name of SAMPLE_TYPES) {
    const got = await getJson(page, itemExitsUrl(name));
    if (got.status === 200) {
      return { typeName: name, current: unwrapItemExits(got.json) };
    }
    failures.push(`${name}:${got.status}:${String(got.text).slice(0, 180)}`);
  }
  throw new Error(
    `GET itemExits failed — fail closed: ${failures.join(" | ")}`,
  );
}

function developerContentTypesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "content-types",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

async function openContentTypeDetail(page, namePattern) {
  await page.goto(developerContentTypesUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });

  const panel = page.locator('[data-testid="developer-ct-panel"]');
  const empty = page.locator('[data-testid="developer-ct-empty"]');
  const listError = page.locator('[data-testid="developer-ct-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });

  if (await listError.isVisible()) {
    throw new Error(
      `Developer content types catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error(
      "No content types in catalog — fail closed (H2 QA must include sample types)",
    );
  }

  const table = page.locator('[data-testid="developer-ct-table"]');
  await expect(table).toBeVisible({ timeout: 15_000 });
  const named = table.locator('[data-testid^="developer-ct-row-"]').filter({
    hasText: namePattern || /percPage/,
  });
  const targetRow =
    (await named.count()) > 0
      ? named.first()
      : page.locator(catalogRowSelector("developer-ct-row", 0));
  await expect(targetRow).toBeVisible();
  const openBtn = targetRow.locator('button[aria-label^="Open "]');
  if (await openBtn.count()) {
    await openBtn.click();
  } else {
    await targetRow.click();
  }

  const detail = page.locator('[data-testid="developer-ct-detail"]');
  const detailError = page.locator('[data-testid="developer-ct-detail-error"]');
  await expect(detail.or(detailError).first()).toBeVisible({ timeout: 30_000 });
  if (await detailError.isVisible()) {
    throw new Error(
      `Content type detail error: ${(await detailError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-ct-lock-toolbar"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-ct-lock-edit"]')).toBeEnabled({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-ct-detail-loading"]')).toBeHidden({
    timeout: 15_000,
  });
  // Item-level exits live on the Exits & Security tab (hidden until selected).
  await page.locator('[data-testid="developer-ct-tab-security"]').click();
  await expect(page.locator('[data-testid="developer-ct-item-exits"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-ct-ie-in-add-fqn"]')).toBeDisabled({
    timeout: 15_000,
  });
  return detail;
}

async function getItemExitsViaRest(page, typeName) {
  const result = await page.evaluate(async (name) => {
    const res = await fetch(
      `/Rhythmyx/services/contenttypes/${encodeURIComponent(name)}/itemExits`,
      { credentials: "same-origin", headers: { Accept: "application/json" } },
    );
    const text = await res.text();
    return { status: res.status, text };
  }, typeName);
  expect(
    result.status,
    `GET itemExits ${result.status} ${String(result.text).slice(0, 400)}`,
  ).toBe(200);
  let json = {};
  try {
    json = JSON.parse(result.text);
  } catch {
    throw new Error(`GET itemExits non-JSON: ${String(result.text).slice(0, 400)}`);
  }
  return unwrapItemExits(json);
}

test.describe("Developer content type item-level exits (CD-09 / #3905)", () => {
  test("unlocked itemExits PUT is 409; lock is not stolen", async ({ page }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    const { typeName } = await resolveSampleType(page);
    const put = await putItemExits(page, typeName, persistEnvelope({
      inputTranslations: [],
      outputTranslations: [],
      validations: [],
    }));
    expect(put.status, `unlocked PUT ${put.status} ${put.text}`).toBe(409);

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin lock, PUT reconstructed item-level exits, GET reflects values", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    const { typeName, current } = await resolveSampleType(page);
    const originalFqns = current.inputTranslations.map(exitExtension).filter(Boolean);
    const originalKeys = current.inputTranslations.map(exitKey);
    const alreadyHasSample = originalKeys.includes(SAMPLE_KEY);

    const lock = await postJson(page, lockUrl(typeName));
    expect(lock.status, `POST lock ${lock.status} ${lock.text}`).toBe(200);

    const sample = {
      extension: SAMPLE_FQN,
      parameters: [{ value: SAMPLE_PARAM }],
    };

    try {
      const roundTrip = await putItemExits(page, typeName, persistEnvelope(current));
      expect(
        roundTrip.status,
        `Round-trip GET→PUT failed PUT ${roundTrip.status} ${roundTrip.text}`,
      ).toBe(200);

      if (alreadyHasSample) {
        const without = persistEnvelope({
          ...current,
          inputTranslations: current.inputTranslations.filter(
            (item) => exitKey(item) !== SAMPLE_KEY,
          ),
        });
        const removed = await putItemExits(page, typeName, without);
        expect(
          removed.status,
          `Remove item-exit save failed PUT ${removed.status} ${removed.text}`,
        ).toBe(200);
        const afterRemove = unwrapItemExits(JSON.parse(removed.text || "{}"));
        expect(afterRemove.inputTranslations.map(exitKey)).not.toContain(SAMPLE_KEY);

        const added = await putItemExits(page, typeName, persistEnvelope(afterRemove, sample));
        expect(
          added.status,
          `Add item-exit save failed PUT ${added.status} ${added.text}`,
        ).toBe(200);
      } else {
        const added = await putItemExits(page, typeName, persistEnvelope(current, sample));
        expect(
          added.status,
          `Add item-exit save failed PUT ${added.status} ${added.text}`,
        ).toBe(200);
        const afterAdd = unwrapItemExits(JSON.parse(added.text || "{}"));
        expect(afterAdd.inputTranslations.map(exitKey)).toContain(SAMPLE_KEY);
      }

      const restore = await putItemExits(page, typeName, persistEnvelope(current));
      expect(
        restore.status,
        `Restore item-exit save failed PUT ${restore.status} ${restore.text}`,
      ).toBe(200);
      const restoredGet = await getJson(page, itemExitsUrl(typeName));
      expect(restoredGet.status, `GET after restore ${restoredGet.text}`).toBe(200);
      const restoredFqns = unwrapItemExits(restoredGet.json)
        .inputTranslations.map(exitExtension)
        .filter(Boolean);
      expect([...restoredFqns].sort()).toEqual([...originalFqns].sort());

      const applyWhenRule = {
        type: "conditional",
        conditionals: [{ variable: "sys_communityid", operator: "=", value: "1001" }],
      };
      const withWhen =
        current.inputTranslations.length > 0
          ? persistEnvelope({
              ...current,
              inputTranslations: current.inputTranslations.map((item, i) =>
                i === 0 ? { ...item, applyWhen: [applyWhenRule] } : item,
              ),
            })
          : persistEnvelope(current, {
              extension: SAMPLE_FQN,
              parameters: [{ value: SAMPLE_PARAM }],
              applyWhen: [applyWhenRule],
            });
      const whenPut = await putItemExits(page, typeName, withWhen);
      expect(whenPut.status, `apply-when PUT ${whenPut.status} ${whenPut.text}`).toBe(200);
      const whenGet = unwrapItemExits(JSON.parse(whenPut.text || "{}"));
      const whenRow = whenGet.inputTranslations[0];
      expect(
        JSON.stringify(whenRow && whenRow.applyWhen),
        `GET applyWhen after PUT body=${whenPut.text.slice(0, 1800)}`,
      ).toMatch(/sys_communityid/);
      const restoreAfterWhen = await putItemExits(page, typeName, persistEnvelope(current));
      expect(
        restoreAfterWhen.status,
        `restore after apply-when ${restoreAfterWhen.status} ${restoreAfterWhen.text}`,
      ).toBe(200);
    } finally {
      const unlock = await postJson(page, unlockUrl(typeName));
      expect(
        unlock.status === 200 || unlock.status === 204,
        `POST unlock ${unlock.status} ${unlock.text}`,
      ).toBe(true);
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});

test.describe("Developer content type item-level exits (CD-09 / #3895)", () => {
  test("unlocked item-exit editors and save stay blocked; 409 lock is not stolen", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openContentTypeDetail(page);

    const addFqn = page.locator('[data-testid="developer-ct-ie-in-add-fqn"]');
    const addBtn = page.locator('[data-testid="developer-ct-ie-in-add"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');

    await expect(page.locator('[data-testid="developer-ct-item-exits"]')).toBeVisible();
    await expect(addFqn).toBeDisabled();
    await expect(addFqn).toHaveAttribute("readonly", "");
    await expect(addBtn).toBeDisabled();
    await expect(saveBtn).toBeDisabled();
    await expect(status).toHaveAttribute("title", "Not locked");

    await page.route("**/services/contenttypes/**/lock", async (route) => {
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ message: "Locked by another user" }),
      });
    });

    await lockBtn.click();
    await expect(page.locator('[data-testid="developer-ct-detail-error"]')).toBeVisible({
      timeout: 20_000,
    });
    await expect(status).toHaveAttribute("title", "Not locked");
    await expect(addFqn).toBeDisabled();
    await expect(saveBtn).toBeDisabled();

    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin lock, edit item-level exits, GET reflects values", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openContentTypeDetail(page, /percRawHtmlAsset/);

    const addFqn = page.locator('[data-testid="developer-ct-ie-in-add-fqn"]');
    const addParam = page.locator('[data-testid="developer-ct-ie-in-add-param"]');
    const addBtn = page.locator('[data-testid="developer-ct-ie-in-add"]');
    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const unlockBtn = page.locator('[data-testid="developer-ct-lock-cancel"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');
    const notice = page.locator('[data-testid="developer-ct-detail-notice"]');
    const saveError = page.locator('[data-testid="developer-ct-detail-error"]');

    await expect(page.locator('[data-testid="developer-ct-detail-name"]')).toBeVisible({
      timeout: 30_000,
    });
    const typeName = (
      await page.locator('[data-testid="developer-ct-detail-name"]').innerText()
    ).trim();
    expect(typeName.length, "detail name for GET").toBeGreaterThan(0);

    const original = await getItemExitsViaRest(page, typeName);
    const originalFqns = original.inputTranslations.map(exitExtension).filter(Boolean);
    const alreadyHasSample = originalFqns.some(
      (n) => n.toLowerCase() === SAMPLE_FQN.toLowerCase(),
    );

    const editAndExpectLocked = async () => {
      if (/Locked by/i.test((await status.getAttribute("title")) || "")) {
        return;
      }
      await expect(lockBtn).toBeEnabled();
      await lockBtn.click();
      await expect(status).toHaveAttribute("title", /Locked by/i, { timeout: 20_000 });
    };

    await expect(addFqn).toBeDisabled();
    await editAndExpectLocked();
    await expect(addFqn).toBeEnabled();
    await expect(addFqn).toBeEditable();
    await expect(unlockBtn).toBeEnabled();

    const saveItemExits = async (label) => {
      const putWait = page.waitForResponse(
        (res) =>
          res.request().method() === "PUT" &&
          /\/contenttypes\/[^/?]+\/itemExits(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      const putRes = await putWait;
      const putBody = putRes.request().postData() || "";
      await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(
          `${label}: ${(await saveError.innerText()).trim()} PUT ${putRes.status()} ${putBody}`,
        );
      }
      expect(putRes.status(), `${label} PUT itemExits ${putBody}`).toBe(200);
      expect(putBody, `${label} PUT wrap`).toContain("ContentTypeItemExits");
      await expect(notice).toContainText(/saved/i);
      return getItemExitsViaRest(page, typeName);
    };


    try {
      if (alreadyHasSample) {
        const idx = originalFqns.findIndex(
          (n) => n.toLowerCase() === SAMPLE_FQN.toLowerCase(),
        );
        await page.locator(`[data-testid="developer-ct-ie-in-remove-${idx}"]`).click();
        const afterRemove = await saveItemExits("Remove item-exit save failed");
        const afterFqns = afterRemove.inputTranslations.map(exitExtension);
        expect(afterFqns.map((n) => n.toLowerCase())).not.toContain(SAMPLE_FQN.toLowerCase());

        // Save releases the lock (#8000) — re-acquire before editing.
        await editAndExpectLocked();
        await addFqn.fill(SAMPLE_FQN);
        await addParam.fill(SAMPLE_PARAM);
        await addBtn.click();
      } else {
        await addFqn.fill(SAMPLE_FQN);
        await addParam.fill(SAMPLE_PARAM);
        await addBtn.click();
        const afterAdd = await saveItemExits("Add item-exit save failed");
        const afterFqns = afterAdd.inputTranslations.map(exitExtension);
        expect(afterFqns.map((n) => n.toLowerCase())).toContain(SAMPLE_FQN.toLowerCase());

        const rowCount = await page.locator('[data-testid^="developer-ct-ie-in-row-"]').count();
        // Save releases the lock (#8000) — re-acquire before editing.
        await editAndExpectLocked();
        await page.locator(`[data-testid="developer-ct-ie-in-remove-${rowCount - 1}"]`).click();
      }

      // Save releases the lock (#8000) — re-acquire before the restore save.
      await editAndExpectLocked();
      const restored = await saveItemExits("Restore item-exit save failed");
      const restoredFqns = restored.inputTranslations.map(exitExtension).filter(Boolean);
      expect([...restoredFqns].sort()).toEqual([...originalFqns].sort());
    } finally {
      if (await unlockBtn.isEnabled()) {
        await unlockBtn.click();
        await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });
      }
    }

    await expect(addFqn).toBeDisabled();
    await expect(saveBtn).toBeDisabled();
    assertConsoleClean(pageErrors, consoleErrors);
  });

  test("Admin lock, apply-when round-trips on GET, empty clears (#4447)", async ({ page }) => {
    test.setTimeout(180_000);
    const { pageErrors, consoleErrors } = attachConsoleGuards(page);

    await loginAsAdmin(page);
    await openContentTypeDetail(page, /percRawHtmlAsset/);

    const addFqn = page.locator('[data-testid="developer-ct-ie-in-add-fqn"]');
    const addParam = page.locator('[data-testid="developer-ct-ie-in-add-param"]');
    const addBtn = page.locator('[data-testid="developer-ct-ie-in-add"]');
    const lockBtn = page.locator('[data-testid="developer-ct-lock-edit"]');
    const saveBtn = page.locator('[data-testid="developer-ct-lock-save"]');
    const unlockBtn = page.locator('[data-testid="developer-ct-lock-cancel"]');
    const status = page.locator('[data-testid="developer-ct-lock-icon"]');
    const notice = page.locator('[data-testid="developer-ct-detail-notice"]');
    const saveError = page.locator('[data-testid="developer-ct-detail-error"]');

    await expect(page.locator('[data-testid="developer-ct-detail-name"]')).toBeVisible({
      timeout: 30_000,
    });
    const typeName = (
      await page.locator('[data-testid="developer-ct-detail-name"]').innerText()
    ).trim();
    expect(typeName.length, "detail name for GET").toBeGreaterThan(0);

    const original = await getItemExitsViaRest(page, typeName);
    const originalFqns = original.inputTranslations.map(exitExtension).filter(Boolean);

    const editAndExpectLocked = async () => {
      if (/Locked by/i.test((await status.getAttribute("title")) || "")) {
        return;
      }
      await expect(lockBtn).toBeEnabled();
      await lockBtn.click();
      await expect(status).toHaveAttribute('title', /Locked by/i, { timeout: 20_000 });
    };

    await editAndExpectLocked();

    const saveItemExits = async (label) => {
      const putWait = page.waitForResponse(
        (res) =>
          res.request().method() === "PUT" &&
          /\/contenttypes\/[^/?]+\/itemExits(?:\?|$)/.test(res.url()),
        { timeout: 20_000 },
      );
      await expect(saveBtn).toBeEnabled();
      await saveBtn.click();
      const putRes = await putWait;
      const putBody = putRes.request().postData() || "";
      await expect(notice.or(saveError).first()).toBeVisible({ timeout: 20_000 });
      if (await saveError.isVisible()) {
        throw new Error(
          `${label}: ${(await saveError.innerText()).trim()} PUT ${putRes.status()} ${putBody}`,
        );
      }
      expect(putRes.status(), `${label} PUT itemExits ${putBody}`).toBe(200);
      expect(putBody, `${label} PUT applyWhen`).toContain("applyWhen");
      await expect(notice).toContainText(/saved/i);
      // Save persists and releases the lock (#8000).
      await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });
      return getItemExitsViaRest(page, typeName);
    };

    try {
      let rowCount = await page.locator('[data-testid^="developer-ct-ie-in-row-"]').count();
      if (rowCount === 0) {
        await addFqn.fill(SAMPLE_FQN);
        await addParam.fill(SAMPLE_PARAM);
        await addBtn.click();
        rowCount = await page.locator('[data-testid^="developer-ct-ie-in-row-"]').count();
      }
      expect(rowCount, "need an input translation row for apply-when").toBeGreaterThan(0);

      const applyWhen = page.locator('[data-testid="developer-ct-ie-in-apply-when-0"]');
      await expect(applyWhen).toBeEnabled();
      await applyWhen.fill("sys_communityid = 1001");
      const afterSet = await saveItemExits("Apply-when save failed");
      const firstWhen = afterSet.inputTranslations[0] && afterSet.inputTranslations[0].applyWhen;
      const whenText = JSON.stringify(firstWhen || []);
      expect(whenText, `GET applyWhen ${whenText}`).toMatch(/sys_communityid/);

      // Save releases the lock (#8000) — re-acquire before editing.
      await editAndExpectLocked();
      await applyWhen.fill("");
      const afterClear = await saveItemExits("Clear apply-when save failed");
      const cleared = afterClear.inputTranslations[0] && afterClear.inputTranslations[0].applyWhen;
      expect(Array.isArray(cleared) ? cleared.length : 0, JSON.stringify(cleared)).toBe(0);

      // Save releases the lock (#8000) — re-acquire before the restore PUT.
      await editAndExpectLocked();
      const restore = await putItemExits(page, typeName, persistEnvelope(original));
      expect(restore.status, `restore PUT ${restore.status} ${restore.text}`).toBe(200);
      const restored = unwrapItemExits(JSON.parse(restore.text || "{}"));
      expect(restored.inputTranslations.map(exitExtension).filter(Boolean).sort()).toEqual(
        [...originalFqns].sort(),
      );
    } finally {
      if (await unlockBtn.isEnabled()) {
        await unlockBtn.click();
        await expect(status).toHaveAttribute("title", "Not locked", { timeout: 20_000 });
      }
    }

    assertConsoleClean(pageErrors, consoleErrors);
  });
});
