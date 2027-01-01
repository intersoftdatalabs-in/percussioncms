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
 * Playwright: #9848 / parent #4530 — Folder Security USER/ROLE selector
 * and directory autocomplete.
 *
 * Tags: @explorer-folder-security-principal-picker @explorer @folder @smoke
 *
 * npm run test:surface -- --path tests/explorer-folder-security-principal-picker.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");
const {
  ACL_TEST_IDS,
  explorerProductAclUrl,
  saveFolderPropertiesUrl,
  isSaveFolderPropertiesUrl,
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-folder-acl-save");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

const TAGS = ["@explorer-folder-security-principal-picker", "@explorer", "@folder", "@smoke"];
const WRITE = "folder-security-list-writePrincipals";

function directoryListUrl(kind) {
  // "*" segment: Jetty rejects %25 path segments (400 Ambiguous URI path
  // encoding, #9848); "*" is the server all-match filter for users and
  // the roles endpoint ignores the segment (returns every role).
  const root = String(BASE_URL || "").replace(/\/$/, "");
  return `${root}/Rhythmyx/services/${kind}/list/*`;
}

test.describe("Explorer folder security principal picker (#9848 / #4530)", () => {
  test(
    "REST: users + roles directory list endpoints answer for * pattern",
    { tag: TAGS },
    async ({ request }) => {
      test.setTimeout(30_000);
      const headers = adminBasicAuthHeaders();
      const users = await request.get(directoryListUrl("users"), { headers });
      expect(users.status(), "GET /services/users/list/* must be 200").toBe(200);
      const roles = await request.get(directoryListUrl("roles"), { headers });
      expect(roles.status(), "GET /services/roles/list/% must be 200").toBe(200);
      const rolesBody = await roles.text();
      expect(rolesBody, "roles list should contain the Admin role").toContain("Admin");
    },
  );

  test(
    "UI: ROLE principal via type selector + autocomplete suggestion saves and cleans up",
    { tag: TAGS },
    async ({ page, request }) => {
      test.setTimeout(180_000);
      const jsErrors = [];
      page.on("pageerror", (err) => jsErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          const text = msg.text();
          if (isKnownExplorerSitesConsoleNoise(text)) return;
          if (/Failed to load resource/i.test(text)) return;
          jsErrors.push(text);
        }
      });
      const saveStatuses = [];
      page.on("response", (res) => {
        if (isSaveFolderPropertiesUrl(res.url()) && res.request().method() !== "OPTIONS") {
          saveStatuses.push(res.status());
        }
      });
      // Capture the last save body so `finally` can restore the exact
      // original ACL through the API, independent of picker UI state
      // (codex r5, #9848).
      let capturedSaveBody = null;
      page.on("request", (req) => {
        if (isSaveFolderPropertiesUrl(req.url()) && req.method() === "POST") {
          try {
            capturedSaveBody = req.postDataJSON();
          } catch {
            // Non-JSON body: no restore template; finally falls back to DOM check.
          }
        }
      });

      await loginAsAdmin(page);
      await page.goto(explorerProductAclUrl(BASE_URL), { waitUntil: "networkidle" });

      await expect(page.locator(`[data-testid="${ACL_TEST_IDS.shell}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const tree = page.locator(`[data-testid="${ACL_TEST_IDS.tree}"]`);
      await expect(tree).toBeVisible({ timeout: 20_000 });
      const foldersNode = tree.locator(
        '[data-testid="tree-node-/Folders/"], [data-testid="tree-node-/Folders"]',
      );
      await expect(foldersNode.first()).toBeVisible({ timeout: 20_000 });
      await foldersNode.first().locator('[role="treeitem"]').click();
      const systemRow = page.locator('[data-testid="detail-row-16777215-101-4"]');
      await expect(systemRow.first()).toBeVisible({ timeout: 20_000 });
      await systemRow.first().click();

      await page.locator(`[data-testid="${ACL_TEST_IDS.toggleSecurity}"]`).click();
      const panel = page.locator(`[data-testid="${ACL_TEST_IDS.securityPanel}"]`);
      await expect(panel).toBeVisible({ timeout: 25_000 });

      const save = page.locator(`[data-testid="${ACL_TEST_IDS.save}"]`);
      const dirty = page.locator(`[data-testid="${ACL_TEST_IDS.dirty}"]`);
      const removeAdmin = page.locator(`[data-testid="${WRITE}-remove-Admin"]`);

      // Removing ROLE Admin from a list the signed-in Admin user holds
      // trips the panel self-lockout confirm (#8764); confirm through it.
      async function saveWithLockoutConfirm() {
        await expect(save).toBeEnabled({ timeout: 10_000 });
        await save.click();
        const ok = page.locator('[data-testid="folder-security-lockout-confirm-ok"]');
        const appeared = await ok
          .first()
          .waitFor({ state: "visible", timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
        if (appeared) {
          await ok.first().click();
        }
        await expect(dirty).toHaveText("○", { timeout: 20_000 });
      }

      // Snapshot the Admin rows originally on Write (name+type) so the
      // finally-restore below can put back exactly what was there —
      // running this spec must never permanently alter the fixture ACL
      // (codex review r1, #9848).
      const writeList = page.locator(`[data-testid="${WRITE}"]`);
      async function adminRowTypes() {
        const types = [];
        for (const li of await writeList.locator("li").all()) {
          const txt = ((await li.textContent()) || "").trim();
          if (!txt.startsWith("Admin")) continue;
          if (txt.includes("(ROLE)")) types.push("ROLE");
          else if (txt.includes("(USER)")) types.push("USER");
        }
        return types.sort();
      }
      async function removeAllAdminRows() {
        for (let i = 0; i < 3; i++) {
          if (!(await removeAdmin.count())) break;
          await removeAdmin.first().click();
          await saveWithLockoutConfirm();
        }
      }
      async function addAdminPrincipal(type, viaSuggestion) {
        await page.locator(`[data-testid="${WRITE}-add"]`).click();
        const typeSelect = page.locator(`[data-testid="${WRITE}-type"]`);
        await expect(typeSelect).toBeVisible({ timeout: 10_000 });
        await expect(typeSelect).toHaveValue("USER");
        await typeSelect.selectOption(type);
        await expect(typeSelect).toHaveValue(type);
        const input = page.locator(`[data-testid="${WRITE}-input"]`);
        if (viaSuggestion) {
          await input.fill("Adm");
          const suggestion = page.locator(`[data-testid="${WRITE}-suggestion-Admin"]`);
          await expect(suggestion, "Admin role suggestion from /roles/list").toBeVisible({
            timeout: 20_000,
          });
          // Live axe gate while the picker + suggestion list are visible,
          // scoped to the security panel (WebUI/AGENTS.md a11y gate).
          await expectNoSeriousA11yViolations(page, {
            scope: '[data-testid="folder-security-panel"]',
          });
          await suggestion.click();
        } else {
          await input.fill("Admin");
        }
        await expect(input).toHaveValue("Admin");
        await page.locator(`[data-testid="${WRITE}-add-confirm"]`).click();
        await expect(removeAdmin).toBeVisible({ timeout: 10_000 });
      }

      // Full original Write rows (name+type) captured from the panel
      // before any mutation; the finally block restores exactly these
      // through the API (codex r5: UI-driven restore breaks when the
      // picker editor is left open by an earlier failure).
      async function writeRows() {
        const rows = [];
        for (const li of await writeList.locator("li").all()) {
          // Row text is "Name (TYPE) Remove"; names may contain spaces
          // (e.g. "Content Editors"), so parse losslessly from the end
          // instead of a \S+ prefix (codex r6, #9848).
          const txt = ((await li.textContent()) || "")
            .trim()
            .replace(/\s*Remove\s*$/, "");
          const m = txt.match(/^(.+) \((USER|ROLE)\)$/);
          if (m) rows.push({ name: m[1].trim(), type: m[2] });
        }
        return rows.sort((a, b) => `${a.type}:${a.name}`.localeCompare(`${b.type}:${b.name}`));
      }
      const initialWriteRows = await writeRows();
      const initialAdminTypes = await adminRowTypes();

      try {
        // Clean slate regardless of what a previous run left behind.
        await removeAllAdminRows();

        await addAdminPrincipal("ROLE", true);
        const rowText = await removeAdmin.locator("xpath=ancestor::li").textContent();
        // The row format is "Name (TYPE)".
        expect(rowText).toContain("(ROLE)");

        await saveWithLockoutConfirm();
        await expect(page.locator(`[data-testid="${ACL_TEST_IDS.securityError}"]`)).toHaveCount(0);
        expect(saveStatuses[saveStatuses.length - 1]).toBe(200);
      } finally {
        // Reset any open add-principal editor, then restore the exact
        // original Write ACL via the API using the captured save body
        // as the template (independent of picker UI state).
        const cancel = page.locator(`[data-testid="${WRITE}-add-cancel"]`);
        if (await cancel.count()) {
          await cancel.first().click().catch(() => {});
        }
        if (capturedSaveBody?.FolderProperties?.id) {
          const body = JSON.parse(JSON.stringify(capturedSaveBody));
          body.FolderProperties.permission = {
            ...(body.FolderProperties.permission ?? {}),
            writePrincipals: initialWriteRows,
          };
          const res = await request.post(saveFolderPropertiesUrl(BASE_URL), {
            headers: { ...adminBasicAuthHeaders(), "Content-Type": "application/json" },
            data: body,
          });
          expect(res.status(), "ACL restore save must be 200").toBe(200);
          saveStatuses.push(res.status());
        }
      }
      // Verify the persisted ACL: reopen the panel (fresh server load,
      // so DOM rows reflect the API-restored state, not stale UI) and
      // compare the full Write row set to the captured original.
      const toggle = page.locator(`[data-testid="${ACL_TEST_IDS.toggleSecurity}"]`);
      await toggle.click();
      await expect(panel).toBeHidden({ timeout: 10_000 }).catch(() => {});
      await toggle.click();
      await expect(panel).toBeVisible({ timeout: 25_000 });
      expect(await writeRows()).toEqual(initialWriteRows);
      expect(await adminRowTypes()).toEqual(initialAdminTypes);
      expect(saveStatuses[saveStatuses.length - 1]).toBe(200);

      // USER directory path (live ArrayList envelope): browse a match
      // on the Read list, pick it, then cancel — no ACL mutation.
      const READ = "folder-security-list-readPrincipals";
      await page.locator(`[data-testid="${READ}-add"]`).click();
      await expect(page.locator(`[data-testid="${READ}-type"]`)).toHaveValue("USER");
      await page.locator(`[data-testid="${READ}-input"]`).fill("Contrib");
      const userSuggestion = page.locator(`[data-testid="${READ}-suggestion-Contributor"]`);
      await expect(userSuggestion, "Contributor user suggestion from /users/list").toBeVisible({
        timeout: 20_000,
      });
      await userSuggestion.click();
      await expect(page.locator(`[data-testid="${READ}-input"]`)).toHaveValue("Contributor");
      await page.locator(`[data-testid="${READ}-add-cancel"]`).click();

      await page.screenshot({
        path: `test-results/proof-explorer-folder-security-principal-picker.png`,
      });
      expect(jsErrors, `console/page errors: ${jsErrors.join(" | ")}`).toEqual([]);
    },
  );
});
