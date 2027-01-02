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
 * Content Explorer recycle-bin restore to an alternate folder (#9919,
 * parent #4530).
 *
 * <p>Proves the single-item Restore confirm offers a destination picker
 * defaulting to the item's original parent, that confirming with an
 * alternate live folder restores the recycled folder under that folder
 * (not its original parent), and that a missing REST target is rejected
 * with HTTP 404 while the item stays in the bin.</p>
 *
 * <h3>Unattended surface (QA mode)</h3>
 * <pre>
 *   python docker/scripts/perc-devctl.py qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
 *     ADMIN_USERNAME=Admin ADMIN_PASSWORD=&lt;from-qa-up&gt; \
 *     npm run test:surface -- --path tests/explorer-restore-alternate.spec.js
 *   python docker/scripts/perc-devctl.py qa-down
 * </pre>
 */

const path = require("node:path");
const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const {
  probePathmanagementContext,
  createNamedFolder,
  recycleFolder,
  findInRecycling,
  findNamedPathItem,
  listFolderChildren,
  emptyRecyclingViaApi,
  contextDownFailureMessage,
} = require("./helpers/folder-recycle-smoke");
const {
  fuzzyTreeNodeSelector,
  SELECTORS,
  modernExplorerUrl,
  treeNodeSelectors,
  exactExplorerItemNameMatcher,
} = require("./helpers/explorer-recycle-restore-ui");

const PROOF_SCREENSHOT = path.resolve(
  __dirname,
  "../../../../docs/ai-generated/proofs/issue-9919-restore-alternate.png",
);

async function selectTreePath(page, treePath) {
  const selectors = treeNodeSelectors(treePath);
  for (const sel of selectors) {
    const node = page.locator(sel);
    if ((await node.count()) > 0) {
      const row = node.first().locator('[role="treeitem"]').first();
      if ((await row.count()) > 0) {
        await row.click({ timeout: 10_000 }).catch(async () => {
          await node.first().click({ timeout: 10_000 });
        });
      } else {
        await node.first().click({ timeout: 10_000 });
      }
      await page.waitForTimeout(500);
      return true;
    }
  }
  const segment = String(treePath || "")
    .split("/")
    .filter(Boolean)
    .pop();
  if (segment) {
    const fuzzy = page.locator(
      `${SELECTORS.explorerTree} ${fuzzyTreeNodeSelector(segment)}`,
    );
    if ((await fuzzy.count()) > 0) {
      await fuzzy.first().click({ timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(500);
      return true;
    }
  }
  return false;
}

async function selectDetailItemByName(page, name) {
  const match = exactExplorerItemNameMatcher(name);
  const list = page.locator(SELECTORS.detailList);
  await expect(list).toBeVisible({ timeout: 20_000 });
  const rows = list.locator('[data-testid^="detail-row-"]');
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    const text = await rows.nth(i).innerText().catch(() => "");
    const lines = String(text)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.some((l) => match(l)) || match(text)) {
      await rows.nth(i).click({ timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(400);
      return true;
    }
  }
  const byText = list.getByText(name, { exact: true });
  if ((await byText.count()) > 0) {
    await byText.first().click({ timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(400);
    return true;
  }
  return false;
}

async function cleanupFolder(request, headers, folder) {
  if (!folder) return;
  await recycleFolder(request, BASE_URL, headers, folder).catch(() => {});
  await emptyRecyclingViaApi(request, BASE_URL, headers).catch(() => {});
}

// Tags live on individual test() titles only — Playwright ignores @tags on describe names.
test.describe("Content Explorer recycle restore to alternate folder (#9919)", () => {
  test("UI: restore a recycled folder to an alternate destination @explorer-restore-alternate @folder-recycle", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const headers = adminBasicAuthHeaders();
    const probe = await probePathmanagementContext(request, BASE_URL, headers);
    expect(probe.ok, probe.message || contextDownFailureMessage({})).toBe(true);

    const dest = await createNamedFolder(request, BASE_URL, headers, {
      parentPath: "Assets",
    });
    const source = await createNamedFolder(request, BASE_URL, headers, {
      parentPath: "Assets",
    });
    expect(dest.name).toBeTruthy();
    expect(source.name).toBeTruthy();

    const restoreCalls = [];
    page.on("request", (req) => {
      const u = req.url();
      if (u.includes("/folders/recycle/restore/")) {
        restoreCalls.push(u);
      }
    });

    try {
      await recycleFolder(request, BASE_URL, headers, {
        path: source.path,
        guid: source.guid,
      });
      const recycled = await findInRecycling(request, BASE_URL, headers, source.name);
      expect(recycled.found, `expected ${source.name} in Recycling`).toBe(true);

      const destFinderPath = `/Assets/${dest.name}`;
      await loginAsAdmin(page);
      // Deep-link straight to the recycled Assets folder (#9849 URL state),
      // then poll for the row: a freshly booted cell lists children slowly.
      const explorerUrl = `${modernExplorerUrl(BASE_URL)}&path=${encodeURIComponent("/Recycling/Assets")}`;
      await page.goto(explorerUrl, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => {});
      await expect(page.locator(SELECTORS.shell)).toBeVisible({ timeout: 30_000 });

      let selected = false;
      await expect
        .poll(
          async () => {
            const list = page.locator(SELECTORS.detailList);
            if ((await list.count()) === 0) return false;
            const rows = list.locator('[data-testid^="detail-row-"]');
            const count = await rows.count();
            for (let i = 0; i < count; i++) {
              const text = await rows.nth(i).innerText().catch(() => "");
              if (String(text).includes(source.name)) {
                await rows.nth(i).click({ timeout: 5_000 }).catch(() => {});
                selected = true;
                return true;
              }
            }
            return false;
          },
          { timeout: 45_000 },
        )
        .toBe(true);
      if (!selected) {
        // Fallback: tree navigation (peer recycle-restore spec pattern).
        await selectTreePath(page, "/Recycling/Assets");
        selected = await selectDetailItemByName(page, source.name);
      }
      expect(selected, `expected recycled row ${source.name} selectable`).toBe(true);

      const restoreBtn = page.locator(SELECTORS.actionRestore);
      await expect(restoreBtn).toBeEnabled({ timeout: 15_000 });
      await restoreBtn.click();

      const dialog = page.getByTestId("explorer-restore-confirm");
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      const destInput = page.getByTestId("explorer-restore-dest");
      await expect(destInput).toBeVisible({ timeout: 15_000 });
      // Default is the original parent (Assets), not the alternate destination.
      await expect(destInput).toHaveValue(/Assets/);
      await destInput.fill(destFinderPath);
      await page.getByTestId("explorer-restore-ok").click();

      await expect
        .poll(() => restoreCalls.length > 0, { timeout: 30_000 })
        .toBe(true);
      expect(
        restoreCalls.some((u) => u.includes("targetFolderPath=")),
        `restore request should carry targetFolderPath: ${restoreCalls.join(",")}`,
      ).toBe(true);

      await expect
        .poll(
          async () => {
            const destChildren = await listFolderChildren(
              request,
              BASE_URL,
              headers,
              destFinderPath,
            ).catch(() => []);
            return !!findNamedPathItem(destChildren, source.name);
          },
          { timeout: 45_000 },
        )
        .toBe(true);

      await page.screenshot({ path: PROOF_SCREENSHOT }).catch(() => {});
    } finally {
      const destChildren = await listFolderChildren(
        request,
        BASE_URL,
        headers,
        `/Assets/${dest.name}`,
      ).catch(() => []);
      const restored = findNamedPathItem(destChildren, source.name);
      if (restored) {
        await cleanupFolder(request, headers, {
          path: `/Assets/${dest.name}/${source.name}`,
          guid: restored.id || restored.guid || "",
        });
      }
      await cleanupFolder(request, headers, dest);
      await emptyRecyclingViaApi(request, BASE_URL, headers).catch(() => {});
    }
  });

  test("REST: restore to a missing alternate target is 404 and the item stays in the bin @explorer-restore-alternate @folder-recycle", async ({
    request,
  }) => {
    test.setTimeout(180_000);
    const headers = adminBasicAuthHeaders();
    const probe = await probePathmanagementContext(request, BASE_URL, headers);
    expect(probe.ok, probe.message || contextDownFailureMessage({})).toBe(true);

    const source = await createNamedFolder(request, BASE_URL, headers, {
      parentPath: "Assets",
    });
    try {
      await recycleFolder(request, BASE_URL, headers, {
        path: source.path,
        guid: source.guid,
      });
      const recycled = await findInRecycling(request, BASE_URL, headers, source.name);
      expect(recycled.found, `expected ${source.name} in Recycling`).toBe(true);
      const guid = String(
        (recycled.item && (recycled.item.id || recycled.item.guid)) || source.guid || "",
      );
      expect(guid).toBeTruthy();

      const res = await request.fetch(
        `${BASE_URL}/Rhythmyx/rest/folders/recycle/restore/${encodeURIComponent(guid)}?targetFolderPath=${encodeURIComponent("/Assets/qa9919-no-such-folder")}`,
        {
          method: "PUT",
          headers: { ...headers, "Content-Type": "application/json", Accept: "application/json" },
          data: {},
        },
      );
      expect(res.status(), `missing target should be 404`).toBe(404);

      const stillThere = await findInRecycling(request, BASE_URL, headers, source.name);
      expect(stillThere.found, "rejected restore must leave the item in the bin").toBe(true);
    } finally {
      await emptyRecyclingViaApi(request, BASE_URL, headers).catch(() => {});
    }
  });
});
