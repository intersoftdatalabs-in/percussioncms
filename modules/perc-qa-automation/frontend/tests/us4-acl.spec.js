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
 * Playwright spec: US4 P-ACL — folder security panel (SC-004 / FR-014, FR-015, FR-016).
 *
 * <p>Asserts the modern React {@code FolderSecurityPanel} inside the
 * Explorer SPA shell (<code>spa.jsp?entry=explorer</code> view-tools
 * security toggle). The retired <code>folderSecurityModern.jsp</code>
 * pilot bridge was removed in #8075 — the SPA shell is the sole product
 * path, so this spec navigates the explorer directly. The dev CMS image
 * has no installed folder ACL data by default, so SC-004's "edit / save /
 * second-user effect" acceptance is documented as gated on a
 * system-installed CMS — exactly the same coverage pattern used for
 * {@code tests/us3-menus.spec.js}.</p>
 *
 * <p>The Vitest suites cover the structural surface
 * ({@code aclLockout.test.ts}, {@code FolderSecurityPanel.test.tsx});
 * this Playwright spec exercises the wiring against the live CMS
 * shell.</p>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm test -- tests/us4-acl.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

function flattenPrincipals(raw) {
  if (Array.isArray(raw)) {
    return raw;
  }
  if (raw && Array.isArray(raw.Principal)) {
    return raw.Principal;
  }
  if (raw && raw.Principal) {
    return [raw.Principal];
  }
  return [];
}

/**
 * Normalize a pathmanagement children response to a plain array. The
 * `childFolders` / `folder` endpoints wrap as `{"PathItem":[...]}` while
 * other surfaces may return a bare array or a single object.
 */
function asPathItemArray(body) {
  if (!body) {
    return [];
  }
  const wrapped = body.PathItem !== undefined ? body.PathItem : body;
  if (Array.isArray(wrapped)) {
    return wrapped;
  }
  return [wrapped];
}

/**
 * Resolve a real folder content id for `folderProperties/{id}`.
 *
 * <p>Finder roots (`Sites`, `Folders`, …) are virtual aggregation nodes:
 * `PSPathItemService.findRoot()` sets no id by design (clients must not
 * probe `path/item/` for roots, #3468), and `folderProperties` requires a
 * real folder GUID (`loadFolder(id)`). List the root's children and use
 * the first child folder id instead (#8095).</p>
 */
async function resolveChildFolderId(request, base, headers, root, diag) {
  const res = await request.get(
    `${base}/Rhythmyx/services/pathmanagement/path/childFolders/${root}`,
    { headers },
  );
  const text = await res.text();
  if (diag) {
    diag.push(`${root}: status=${res.status()} body=${text.slice(0, 200)}`);
  }
  if (res.status() !== 200) {
    return null;
  }
  let body = null;
  try {
    body = JSON.parse(text);
  } catch (e) {
    return null;
  }
  const kids = asPathItemArray(body);
  const folder = kids.find((e) => e && e.id && e.leaf === false)
    || kids.find((e) => e && e.id);
  return (folder && folder.id) || null;
}

test.describe("US4 P-ACL — folder security panel (SC-004)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsAdmin(page);
  });

  test("Explorer shell security toggle opens panel or folder-select hint (#2410)", async ({
    page,
  }) => {
    // Product path: spa.jsp?entry=explorer — ADMIN opens folder security
    // from view tools. Without a resolved folder id the shell shows a
    // polite hint; with a tree folder the panel mounts (folderProperties).
    const explorerUrl = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
    await page.goto(explorerUrl, { waitUntil: "networkidle" });
    const shell = page.locator('[data-testid="content-explorer-shell"]');
    await expect(shell).toBeVisible({ timeout: 15_000 });
    // The security toggle is an always-visible view-tools toolbar control
    // (#3268 / #2410) — do NOT open the View menu first: the open dropdown
    // overlays the toolbar and its items (e.g. explorer-toggle-recent)
    // intercept the click (#8095).
    const toggle = page.locator('[data-testid="explorer-toggle-security"]');
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await toggle.click();
    // Either the security panel region or the select-folder hint is shown.
    const panelOrHint = page.locator(
      '[data-testid="explorer-security-panel"], [data-testid="explorer-security-hint"]',
    );
    await expect(panelOrHint.first()).toBeVisible({ timeout: 15_000 });
  });

  test("Explorer shell security surface has no miller-column chrome (#2410)", async ({
    page,
  }) => {
    const explorerUrl = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
    await page.goto(explorerUrl, { waitUntil: "networkidle" });
    await expect(
      page.locator('[data-testid="content-explorer-shell"]'),
    ).toBeVisible({ timeout: 15_000 });
    // Always-visible toolbar toggle — opening the View menu overlays the
    // toolbar and intercepts the click (#8095).
    await expect(page.locator('[data-testid="explorer-toggle-security"]')).toBeVisible({
      timeout: 10_000,
    });
    await page.locator('[data-testid="explorer-toggle-security"]').click();
    await expect(page.locator(".perc-mcol")).toHaveCount(0);
  });

  test("axe-core a11y gate — Explorer security surface (T082b, #8075)", async ({
    page,
  }) => {
    // Re-homed from the retired folderSecurityModern.jsp pilot: the SPA
    // shell security toggle is now the only automated a11y gate for the
    // FolderSecurityPanel surface. Select a real folder first so the
    // panel (not just the no-folder hint) mounts under the axe scope.
    const explorerUrl = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
    await page.goto(explorerUrl, { waitUntil: "networkidle" });
    const shell = page.locator('[data-testid="content-explorer-shell"]');
    await expect(shell).toBeVisible({ timeout: 15_000 });
    const tree = page.locator('[data-testid="explorer-tree"]');
    await expect(tree).toBeVisible({ timeout: 15_000 });
    const foldersNode = tree.locator(
      '[data-testid="tree-node-/Folders/"], [data-testid="tree-node-/Folders"]',
    );
    await expect(foldersNode.first()).toBeVisible({ timeout: 20_000 });
    await foldersNode.first().locator('[role="treeitem"]').click();
    const anyRow = page.locator('[data-testid^="detail-row-"]');
    await expect(anyRow.first()).toBeVisible({ timeout: 15_000 });
    await anyRow.first().click();
    // Toolbar toggle directly — the open View dropdown would overlay it (#8095).
    await page.locator('[data-testid="explorer-toggle-security"]').click();
    const panel = page.locator('[data-testid="folder-security-panel"]');
    await expect(panel).toBeVisible({ timeout: 25_000 });
    await expectNoSeriousA11yViolations(page, {
      scope: '[data-testid="explorer-security-panel"]',
    });
  });

  /**
   * #2749 — the retired pilot host asserted the panel stays mounted for a
   * real folderId. That coverage now lives in the SPA shell: the #3206
   * Explorer test further below opens the security panel on a live folder
   * and asserts the mounted surface end to end.
   */
  test("REST: Folders child folderProperties lists ROLE identities and locale (#3206)", async ({
    request,
  }) => {
    test.setTimeout(30_000);
    const headers = adminBasicAuthHeaders();
    // Finder roots are virtual aggregation nodes with no folder id
    // (findRoot sets none by design, #3468). Resolve a real child folder
    // id first — Folders children are guaranteed by the seeded tree the
    // Explorer test above navigates; Sites is the fallback.
    const diag = [];
    let folderId = await resolveChildFolderId(
      request,
      BASE_URL,
      headers,
      "Folders",
      diag,
    );
    if (!folderId) {
      folderId = await resolveChildFolderId(request, BASE_URL, headers, "Sites", diag);
    }
    expect(folderId, `childFolders should yield a real folder id | ${diag.join(" | ")}`).toBeTruthy();
    const propsRes = await request.get(
      `${BASE_URL}/Rhythmyx/services/pathmanagement/path/folderProperties/${encodeURIComponent(folderId)}`,
      { headers },
    );
    const propsText = await propsRes.text();
    expect(
      propsRes.status(),
      `folderProperties: ${propsText.slice(0, 500)}`,
    ).toBe(200);
    expect(propsText).not.toContain("The validated object is null");
    const propsBody = JSON.parse(propsText);
    const props = propsBody.FolderProperties || propsBody;
    expect(props.name || props.id).toBeTruthy();
    const admins = flattenPrincipals(props.permission && props.permission.adminPrincipals);
    const names = admins.map((pr) => pr && pr.name).filter(Boolean);
    expect(
      names,
      `admin principals should include Admin role: ${propsText.slice(0, 800)}`,
    ).toContain("Admin");
  });

  test("Explorer Folder Security shows properties and Admin identity (#3206)", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() !== "error") {
        return;
      }
      const text = msg.text();
      if (/Failed to load resource/i.test(text)) {
        return;
      }
      pageErrors.push(text);
    });

    const explorerUrl = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
    await page.goto(explorerUrl, { waitUntil: "networkidle" });
    await expect(
      page.locator('[data-testid="content-explorer-shell"]'),
    ).toBeVisible({ timeout: 20_000 });
    const tree = page.locator('[data-testid="explorer-tree"]');
    await expect(tree).toBeVisible({ timeout: 15_000 });

    const foldersNode = tree.locator(
      '[data-testid="tree-node-/Folders/"], [data-testid="tree-node-/Folders"]',
    );
    await expect(foldersNode.first()).toBeVisible({ timeout: 20_000 });
    await foldersNode.first().locator('[role="treeitem"]').click();
    const systemNode = tree.locator(
      '[data-testid="tree-node-/Folders/$/"], [data-testid="tree-node-/Folders/$"]',
    );
    const systemRow = page.locator('[data-testid="detail-row-16777215-101-4"]');
    if ((await systemNode.count()) > 0) {
      await systemNode.first().locator('[role="treeitem"]').click();
    } else if ((await systemRow.count()) > 0) {
      await systemRow.first().click();
    } else {
      const anyRow = page.locator('[data-testid^="detail-row-"]');
      await expect(anyRow.first()).toBeVisible({ timeout: 15_000 });
      await anyRow.first().click();
    }

    // Toolbar toggle directly — the open View dropdown would overlay it (#8095).
    const toggle = page.locator('[data-testid="explorer-toggle-security"]');
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await toggle.click();
    const panel = page.locator('[data-testid="folder-security-panel"]');
    await expect(panel).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('[data-testid="folder-properties"]')).toBeVisible();
    await expect(page.locator('[data-testid="folder-props-locale"]')).toBeVisible();
    await expect(
      page.locator('[data-testid="folder-security-list-adminPrincipals"]'),
    ).toBeVisible();
    const adminRemove = page.locator(
      '[data-testid="folder-security-list-adminPrincipals-remove-Admin"]',
    );
    await expect(adminRemove).toBeVisible();

    const locale = page.locator('[data-testid="folder-props-locale"]');
    const currentLocale = await locale.inputValue();
    const nextLocale = currentLocale || "en-us";
    await locale.fill(`${nextLocale}-x`);
    await expect(page.locator('[data-testid="folder-security-dirty"]')).toHaveText(
      "●",
    );
    await locale.fill(nextLocale);
    const save = page.locator('[data-testid="folder-security-save"]');
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.locator('[data-testid="folder-security-error"]')).toHaveCount(
      0,
    );
    await expect(page.locator('[data-testid="folder-security-dirty"]')).toHaveText(
      "○",
      { timeout: 20_000 },
    );
    expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual(
      [],
    );
  });
});
