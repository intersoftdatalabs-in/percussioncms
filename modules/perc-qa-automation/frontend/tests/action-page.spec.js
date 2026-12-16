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
 * Action Page SPA (#8206) — item actions, multi-folder chooser, no-access.
 *
 * <p>Tags: {@code @action-page} {@code @ui}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/action-page.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const CONTENT_ID = 42;

function actionPageUrl(extra = {}) {
  const q = new URLSearchParams({
    entry: "actionpage",
    contentId: String(CONTENT_ID),
    _: String(Date.now()),
    ...extra,
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ accessible?: boolean, placements?: object[], triggers?: string[] }} options
 */
async function installActionPageRoutes(page, options = {}) {
  const accessible = options.accessible !== false;
  const placements = options.placements || [];
  await page.route("**/services/actionpage/item/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionPageInfo: {
          contentId: CONTENT_ID,
          title: "QA Action Item",
          accessible,
          defaultTemplateId: 7,
          placements,
        },
      }),
    });
  });
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ActionMenuList: [] }),
    });
  });
  await page.route("**/itemmanagement/workflow/getTransitions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: String(CONTENT_ID),
          transitionTriggers: options.triggers || [],
        },
      }),
    });
  });
}

test.describe("Action Page SPA (#8206)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test("renders item actions and workflow transitions @action-page @ui", async ({
    page,
  }) => {
    await installActionPageRoutes(page, { triggers: ["Approve"] });
    await page.goto(actionPageUrl({ folderId: "10", siteId: "7" }), {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("action-page-panel")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("action-page-item-title")).toHaveText(
      "QA Action Item",
    );
    await expect(page.getByTestId("action-page-open-editor")).toBeVisible();
    await expect(page.getByTestId("action-page-active-assembly")).toBeEnabled();
    await expect(page.getByTestId("action-page-preview")).toBeVisible();
    await expect(page.getByTestId("action-page-transition")).toHaveCount(1);
  });

  test("chooser lists every site/folder placement @action-page @ui", async ({
    page,
  }) => {
    await installActionPageRoutes(page, {
      placements: [
        { siteName: "Site A", siteId: 7, folderPath: "/Sites/SiteA/folder", folderId: 10 },
        { siteName: "*", siteId: null, folderPath: "/Assets/loose", folderId: 11 },
      ],
    });
    await page.goto(actionPageUrl({ choose: "true" }), {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("action-page-chooser")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("action-page-placement")).toHaveCount(2);
    const hrefs = await page
      .getByTestId("action-page-placement")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(hrefs[0]).toContain("folderId=10");
    expect(hrefs[0]).toContain("siteId=7");
    expect(hrefs[1]).toContain("folderId=11");
  });

  test("no-access state is announced, not silent @action-page @ui", async ({
    page,
  }) => {
    await installActionPageRoutes(page, { accessible: false });
    await page.goto(actionPageUrl({ noAccess: "true" }), {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("action-page-no-access")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("status")).toContainText(/access/i);
  });
});
