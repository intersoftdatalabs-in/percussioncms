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
 * Home Create BlogWizard fetch-failure surface (issue #9288, parent #4530).
 *
 * <p>A failed {@code fetchAllBlogs()} must show the formatted error with a
 * Retry affordance instead of the "No blogs are configured" empty state,
 * which is reserved for a genuinely empty successful response. The blogs
 * endpoint is intercepted: first call 500, retry call 200 empty.</p>
 *
 * <p>Tags: {@code @home} {@code @blog-wizard}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/home-blog-wizard-fetch-error-9288.spec.js}</p>
 */

const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function spaUrl(params) {
  const q = new URLSearchParams({ ...params, _: String(Date.now()) });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

test.describe("Home Create BlogWizard fetch error (#9288)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "failed blogs fetch shows the error with Retry, not the empty-blogs copy",
    { tag: ["@home", "@blog-wizard"] },
    async ({ page }) => {
      const consoleErrors = [];
      page.on("pageerror", (err) => {
        consoleErrors.push(String(err && err.message ? err.message : err));
      });
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });

      let blogsCalls = 0;
      await page.route("**/sitemanage/section/allBlogs**", async (route) => {
        blogsCalls += 1;
        if (blogsCalls === 1) {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({
              message: "Blog load exploded (#9288)",
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ SiteBlogProperties: [] }),
        });
      });

      await page.goto(spaUrl({ entry: "home" }), {
        waitUntil: "domcontentloaded",
      });
      await expect(page.getByTestId("home-shell")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId("home-nav-create").click();
      await expect(page.getByTestId("create-type-chooser")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId("create-choose-blog").click();

      const error = page.getByTestId("blog-wizard-error");
      await expect(error).toBeVisible({ timeout: 20_000 });
      await expect(error).toContainText("Blog load exploded (#9288)");
      await expect(page.getByTestId("blog-wizard-retry")).toBeVisible();
      await expect(
        page.getByTestId("blog-wizard-empty"),
      ).not.toContainText(/No blogs are configured/i);

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9288-blog-wizard-fetch-error.png",
        ),
      });

      // Retry re-fetches; a genuinely empty success restores the empty copy.
      await page.getByTestId("blog-wizard-retry").click();
      await expect(page.getByTestId("blog-wizard-empty")).toContainText(
        /No blogs are configured/i,
        { timeout: 20_000 },
      );
      await expect(page.getByTestId("blog-wizard-error")).toHaveCount(0);
      expect(blogsCalls).toBe(2);

      // The injected 500 itself logs a resource-load console line; everything
      // else must be clean.
      const unexpected = consoleErrors.filter(
        (t) =>
          !/favicon|404|net::ERR|Failed to load resource|ResizeObserver/i.test(
            t,
          ) && !/Download the React DevTools/i.test(t),
      );
      expect(
        unexpected,
        `JS console errors: ${unexpected.join(" | ")}`,
      ).toEqual([]);
    },
  );
});
