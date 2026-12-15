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
 * Developer site Templates tab (#8177 / parent #1690 AS-04).
 *
 * The site editor lists templates publishing through the site (name + GUID)
 * with an empty state when none is associated. Since #8177 the tab is writable
 * in Edit mode: adding/removing a template then Save persists through
 * `PUT /services/sites/{nameOrId}` (`associatedTemplates` full replace; an
 * unknown template id/name is 404 and saves nothing).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/developer-site-templates.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

/** Packaged template every H2 QA cell ships (fail closed when absent). */
const PACKAGED_TEMPLATE = "perc.page";

function developerSitesUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "sites",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function unwrapSite(payload) {
  if (payload == null) {
    return {};
  }
  if (payload.Site && typeof payload.Site === "object") {
    return payload.Site;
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

function templateNames(refs) {
  return refs.map((r) => String((r && (r.name || r.label)) || "").trim());
}

async function readSiteTemplates(request, siteName) {
  const getRes = await request.get(
    `${BASE_URL}/Rhythmyx/services/sites/${encodeURIComponent(siteName)}`,
  );
  expect(getRes.status(), `GET site ${getRes.status()}`).toBe(200);
  return asNamedObjectRefList(
    unwrapSite(await getRes.json()).associatedTemplates,
  );
}

async function openSiteDetail(page, siteName) {
  await page.goto(developerSitesUrl(), { waitUntil: "networkidle" });

  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });

  const panel = page.locator('[data-testid="developer-site-panel"]');
  const empty = page.locator('[data-testid="developer-site-empty"]');
  const listError = page.locator('[data-testid="developer-site-error"]');
  await expect(panel.or(empty).or(listError).first()).toBeVisible({
    timeout: 30_000,
  });

  if (await listError.isVisible()) {
    throw new Error(
      `Developer sites catalog error: ${(await listError.innerText()).trim()}`,
    );
  }
  if (await empty.isVisible()) {
    throw new Error("No sites in catalog — fail closed");
  }

  const row = panel
    .locator('[data-testid="developer-site-open"]', { hasText: siteName })
    .first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click();

  const detail = page.locator('[data-testid="developer-site-detail"]');
  const detailError = page.locator('[data-testid="developer-site-save-error"]');
  await expect(detail.first()).toBeVisible({ timeout: 30_000 });
  return detail;
}

test.describe("Developer site Templates tab (#8177)", () => {
  test("Templates section lists associated templates or empty state", async ({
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
    const sitesRes = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/sites`,
    );
    expect(sitesRes.status(), `GET sites ${sitesRes.status()}`).toBe(200);
    const catalog = asSiteNameList(await sitesRes.json());
    expect(catalog.length, "H2 QA must include at least one site").toBeGreaterThan(0);
    const siteName = catalog[0];

    await openSiteDetail(page, siteName);
    await page.locator('[data-testid="developer-site-tab-templates"]').click();

    const section = page.locator('[data-testid="developer-site-templates"]');
    await expect(section).toBeVisible({ timeout: 20_000 });

    const wireTemplates = await readSiteTemplates(page.request, siteName);
    for (const row of wireTemplates) {
      expect(
        String((row && (row.name || row.label)) || "").trim(),
        `template row must have a name: ${JSON.stringify(row)}`,
      ).not.toBe("");
      expect(
        row.guid && (row.guid.stringValue || row.guid.uuid != null),
        `template row must include guid: ${JSON.stringify(row)}`,
      ).toBeTruthy();
    }

    if (wireTemplates.length === 0) {
      await expect(
        page.locator('[data-testid="developer-site-templates-empty"]'),
      ).toBeVisible({ timeout: 20_000 });
    } else {
      await expect(
        page.locator('[data-testid="developer-site-templates-table"]'),
      ).toBeVisible({ timeout: 20_000 });
      const firstName = String(
        wireTemplates[0].name || wireTemplates[0].label,
      );
      await expect(
        page.locator('[data-testid="developer-site-templates-name-0"]'),
      ).toContainText(firstName);
    }

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `console error: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("Templates tab round-trips add/remove through PUT (#8177)", async ({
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
    const sitesRes = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/sites`,
    );
    expect(sitesRes.status(), `GET sites ${sitesRes.status()}`).toBe(200);
    const catalog = asSiteNameList(await sitesRes.json());
    expect(catalog.length, "H2 QA must include at least one site").toBeGreaterThan(0);
    const siteName = catalog[0];

    const before = await readSiteTemplates(page.request, siteName);
    const beforeNames = new Set(templateNames(before));
    const candidate = PACKAGED_TEMPLATE;
    const wasAssociated = beforeNames.has(candidate);

    await openSiteDetail(page, siteName);
    await page.locator('[data-testid="developer-site-tab-templates"]').click();
    await expect(
      page.locator('[data-testid="developer-site-templates"]'),
    ).toBeVisible({ timeout: 20_000 });

    async function lockForEdit() {
      await page.locator('[data-testid="developer-site-lock-edit"]').click();
      await expect(
        page.locator('[data-testid="developer-site-templates-input"]'),
      ).toBeEnabled({ timeout: 20_000 });
    }

    async function saveSite() {
      await page.locator('[data-testid="developer-site-lock-save"]').click();
      await expect(
        page.locator('[data-testid="developer-site-save-notice"]'),
      ).toBeVisible({ timeout: 30_000 });
    }

    if (!wasAssociated) {
      await lockForEdit();
      await page
        .locator('[data-testid="developer-site-templates-input"]')
        .fill(candidate);
      await page.locator('[data-testid="developer-site-templates-add"]').click();
      await expect(
        page
          .locator('[data-testid^="developer-site-templates-row-"]', {
            hasText: candidate,
          })
          .first(),
      ).toBeVisible({ timeout: 20_000 });
      await saveSite();
      const afterAdd = templateNames(
        await readSiteTemplates(page.request, siteName),
      );
      expect(
        afterAdd,
        `PUT should associate ${candidate}`,
      ).toContain(candidate);
    }

    await lockForEdit();
    const row = page
      .locator('[data-testid^="developer-site-templates-row-"]', {
        hasText: candidate,
      })
      .first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    await row
      .locator('[data-testid^="developer-site-templates-remove-"]')
      .click();
    await expect(
      page.locator('[data-testid^="developer-site-templates-row-"]', {
        hasText: candidate,
      }),
    ).toHaveCount(0, { timeout: 20_000 });
    await saveSite();
    const afterRemove = templateNames(
      await readSiteTemplates(page.request, siteName),
    );
    expect(
      afterRemove,
      `PUT should dissociate ${candidate}`,
    ).not.toContain(candidate);

    if (wasAssociated) {
      // Candidate started associated: re-add to leave QA data unchanged.
      await lockForEdit();
      await page
        .locator('[data-testid="developer-site-templates-input"]')
        .fill(candidate);
      await page.locator('[data-testid="developer-site-templates-add"]').click();
      await expect(
        page
          .locator('[data-testid^="developer-site-templates-row-"]', {
            hasText: candidate,
          })
          .first(),
      ).toBeVisible({ timeout: 20_000 });
      await saveSite();
      const restored = templateNames(
        await readSiteTemplates(page.request, siteName),
      );
      expect(restored).toContain(candidate);
    } else {
      // Candidate started dissociated; the remove above restored the baseline.
      const restored = await readSiteTemplates(page.request, siteName);
      expect(restored.length).toBe(before.length);
    }

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `console error: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
