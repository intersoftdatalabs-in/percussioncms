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
 * Benign default lookups for Explorer specs that drive route-mocked rows
 * (#8813, parent #4530).
 *
 * <p>Specs that inject synthetic row ids (42/43/44) mock the write endpoint
 * under test, but the shell still asks the real server for the selected
 * row's checkout owner, allowed templates, and workflow transitions. Those
 * lookups for ids that do not exist in H2 log server.log ERROR entries.
 * Register these defaults <em>before</em> spec-specific routes; Playwright
 * resolves routes last-registered-first, so any case that needs a specific
 * lock/template/transition response overrides these.</p>
 *
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<void>}
 */
async function stubMockedItemLookups(page) {
  await page.route("**/rest/editor/items/**/checkout-owner**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        EditorItemLockInfo: {
          itemName: "",
          checkOutUser: "",
          currentUser: "Admin",
          assignmentType: "Reader",
        },
      }),
    });
  });
  await page.route("**/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ActionMenuList: { ActionMenu: [] } }),
    });
  });
  await page.route(
    "**/itemmanagement/workflow/getTransitions/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemStateTransition: {
            transitionTriggers: [],
            commentRequiredTriggers: [],
          },
        }),
      });
    },
  );
}

module.exports = { stubMockedItemLookups };
