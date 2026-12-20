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
 * Developer template Sites tab (#5742 / parent #1690 §7.3, write path #8177 / AS-04).
 *
 * The template editor lists associated sites for publishing usage (name + GUID)
 * with an empty state when no site uses the template. Since #8177 the tab is
 * writable in Edit mode: adding/removing a site then Save persists through
 * `PUT /services/templates/{idOrName}` (`associatedSites` full replace).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-template-sites.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function developerTemplatesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "templates",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function unwrapTemplateDetail(payload) {
  if (payload == null) {
    return {};
  }
  if (payload.TemplateDetail && typeof payload.TemplateDetail === "object") {
    return payload.TemplateDetail;
  }
  return payload;
}

function asNamedObjectRefList(raw) {
  if (raw == null) {
    return [];
  }
  if (Array.isArray(raw)) {
    return raw;
  }
  if (typeof raw !== "object") {
    return [];
  }
  if (Array.isArray(raw.NamedObjectRef)) {
    return raw.NamedObjectRef;
  }
  if (raw.NamedObjectRef && typeof raw.NamedObjectRef === "object") {
    return asNamedObjectRefList(raw.NamedObjectRef);
  }
  if (raw.name || raw.label || raw.guid) {
    return [raw];
  }
  return [];
}

function asSiteNameList(raw) {
  if (raw == null) {
    return [];
  }
  const root =
    raw.SiteList && typeof raw.SiteList === "object" ? raw.SiteList : raw;
  const rows = Array.isArray(root)
    ? root
    : Array.isArray(root.Site)
      ? root.Site
      : Array.isArray(root.sites)
        ? root.sites
        : [];
  return rows
    .map((s) => String((s && (s.name || s.label)) || "").trim())
    .filter((n) => n.length > 0);
}

async function readTemplateSites(request, templateName) {
  const getRes = await request.get(
    `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(templateName)}`,
  );
  expect(getRes.status(), `GET template ${getRes.status()}`).toBe(200);
  return asNamedObjectRefList(
    unwrapTemplateDetail(await getRes.json()).associatedSites,
  );
}

async function lockForEdit(page) {
  await page.locator('[data-testid="developer-tpl-lock-edit"]').click();
  await expect(page.locator('[data-testid="developer-tpl-lock-icon"]')).toBeVisible({
    timeout: 20_000,
  });
}

async function saveTemplate(page) {
  await page.locator('[data-testid="developer-tpl-lock-save"]').click();
  await expect(page.locator('[data-testid="developer-tpl-lock-edit"]')).toBeEnabled({
    timeout: 30_000,
  });
}

async function openTemplateDetail(page, namePattern) {
  await page.goto(developerTemplatesUrl(), { waitUntil: "networkidle" });

  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });

  const panel = page.locator('[data-testid="developer-tpl-panel"]');
  const empty = page.locator('[data-testid="developer-tpl-empty"]');
  const listError = page.locator('[data-testid="developer-tpl-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });

  if (await listError.isVisible()) {
    throw new Error(
      `Developer templates catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error(
      "No templates in catalog — fail closed (H2 QA must include sample templates)",
    );
  }

  const table = page.locator('[data-testid="developer-tpl-table"]');
  await expect(table).toBeVisible({ timeout: 15_000 });
  const wantName = namePattern || "perc.page";
  const byNameAttr = table.locator(`[data-tpl-name="${wantName}"]`);
  const named =
    (await byNameAttr.count()) > 0
      ? byNameAttr
      : table.locator('[data-testid^="developer-tpl-row-"]').filter({
          has: page.locator("td", {
            hasText: new RegExp(
              `^${wantName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
            ),
          }),
        });
  if ((await named.count()) === 0) {
    throw new Error(
      `Template ${wantName} not in Developer catalog — fail closed (do not fall back to row 0)`,
    );
  }
  const targetRow = named.first();
  await expect(targetRow).toBeVisible();
  const openBtn = targetRow.locator('button[aria-label^="Open "]');
  if (await openBtn.count()) {
    await openBtn.click();
  } else {
    await targetRow.click();
  }

  const detail = page.locator('[data-testid="developer-tpl-detail"]');
  const detailError = page.locator('[data-testid="developer-tpl-detail-error"]');
  await expect(detail.or(detailError).first()).toBeVisible({ timeout: 30_000 });
  if (await detailError.isVisible()) {
    throw new Error(
      `Template detail error: ${(await detailError.innerText()).trim()}`,
    );
  }
  await expect(page.locator('[data-testid="developer-tpl-lock-toolbar"]')).toBeVisible({
    timeout: 30_000,
  });
  return detail;
}

test.describe("Developer template Sites tab (#5742)", () => {
  test("Sites section lists associated sites or empty state (read-only)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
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

    await loginAsAdmin(page);
    await openTemplateDetail(page);
    await page.locator('[data-testid="developer-tpl-tab-sites"]').click();

    const sites = page.locator('[data-testid="developer-tpl-sites"]');
    await expect(sites).toBeVisible({ timeout: 20_000 });

    const name = (await page.locator('[data-testid="developer-tpl-detail-name"]').innerText()).trim();
    const getRes = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/templates/${encodeURIComponent(name)}`,
    );
    expect(getRes.status(), `GET template ${getRes.status()}`).toBe(200);
    const wireSites = asNamedObjectRefList(
      unwrapTemplateDetail(await getRes.json()).associatedSites,
    );
    expect(
      Array.isArray(wireSites),
      "associatedSites must be present on GET (empty list is ok)",
    ).toBeTruthy();
    for (const row of wireSites) {
      expect(
        String((row && (row.name || row.label)) || "").trim(),
        `site row must have a name: ${JSON.stringify(row)}`,
      ).not.toBe("");
      expect(
        row.guid && (row.guid.stringValue || row.guid.uuid != null),
        `site row must include guid: ${JSON.stringify(row)}`,
      ).toBeTruthy();
    }

    if (wireSites.length === 0) {
      await expect(
        page.locator('[data-testid="developer-tpl-sites-empty"]'),
      ).toBeVisible({ timeout: 20_000 });
    } else {
      const sitesTable = page.locator('[data-testid="developer-tpl-sites-table"]');
      await expect(sitesTable).toBeVisible({ timeout: 20_000 });
      // #8654: SimpleCatalogTable chrome keeps the 4-column site table.
      await expect(sitesTable).toHaveJSProperty("tagName", "TABLE");
      await expect(sitesTable.locator("thead th")).toHaveCount(4);
      await expect(
        sitesTable.locator('tbody tr[data-testid="developer-tpl-sites-row-0"]'),
      ).toHaveCount(1);
      await expect(
        page.locator('[data-testid="developer-tpl-sites-name-0"]'),
      ).toContainText(wireSites[0].name || wireSites[0].label);
    }

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `console error: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("Sites tab round-trips add/remove through PUT (#8177)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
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

    await loginAsAdmin(page);
    await openTemplateDetail(page);
    await page.locator('[data-testid="developer-tpl-tab-sites"]').click();
    const name = (await page.locator('[data-testid="developer-tpl-detail-name"]').innerText()).trim();

    const before = await readTemplateSites(page.request, name);
    const beforeNames = new Set(
      before.map((r) => String(r.name || r.label || "").trim()),
    );
    const sitesRes = await page.request.get(`${BASE_URL}/Rhythmyx/services/sites`);
    expect(sitesRes.status(), `GET sites ${sitesRes.status()}`).toBe(200);
    const catalog = asSiteNameList(await sitesRes.json());
    expect(catalog.length, "H2 QA must include at least one site").toBeGreaterThan(0);
    const candidate =
      catalog.find((n) => !beforeNames.has(n)) || catalog[0];
    const wasAssociated = beforeNames.has(candidate);

    if (!wasAssociated) {
      await lockForEdit(page);
      await page.locator('[data-testid="developer-tpl-sites-input"]').fill(candidate);
      await page.locator('[data-testid="developer-tpl-sites-add"]').click();
      const row = page
        .locator('[data-testid^="developer-tpl-sites-row-"]', { hasText: candidate })
        .first();
      await expect(row).toBeVisible({ timeout: 20_000 });
      await saveTemplate(page);
      const afterAdd = await readTemplateSites(page.request, name);
      expect(
        afterAdd.map((r) => String(r.name || r.label || "")),
        `PUT should associate ${candidate}`,
      ).toContain(candidate);
    }

    await lockForEdit(page);
    const row = page
      .locator('[data-testid^="developer-tpl-sites-row-"]', { hasText: candidate })
      .first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row.locator('[data-testid^="developer-tpl-sites-remove-"]').click();
    await expect(
      page.locator('[data-testid^="developer-tpl-sites-row-"]', { hasText: candidate }),
    ).toHaveCount(0, { timeout: 20_000 });
    await saveTemplate(page);
    const afterRemove = await readTemplateSites(page.request, name);
    expect(
      afterRemove.map((r) => String(r.name || r.label || "")),
      `PUT should dissociate ${candidate}`,
    ).not.toContain(candidate);

    if (!wasAssociated) {
      // Restore is unnecessary (candidate started dissociated); the remove
      // above already returned the template to its original associations.
      const restored = await readTemplateSites(page.request, name);
      expect(restored.length).toBe(before.length);
    } else {
      // Candidate started associated: re-add to leave QA data unchanged.
      await lockForEdit(page);
      await page.locator('[data-testid="developer-tpl-sites-input"]').fill(candidate);
      await page.locator('[data-testid="developer-tpl-sites-add"]').click();
      await expect(
        page
          .locator('[data-testid^="developer-tpl-sites-row-"]', { hasText: candidate })
          .first(),
      ).toBeVisible({ timeout: 20_000 });
      await saveTemplate(page);
      const restored = await readTemplateSites(page.request, name);
      expect(
        restored.map((r) => String(r.name || r.label || "")),
      ).toContain(candidate);
    }

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `console error: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
