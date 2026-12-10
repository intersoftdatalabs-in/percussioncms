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
 * Regression: Home Gadgets "Pages By Status" gadget must load (GH-8002).
 *
 * <p>The widget rendered {@code Something went wrong. ... : Server Error}
 * (HTTP 500 from {@code POST /services/.../path/item/wfState}) instead of
 * status buckets. Server fix: a single stale or inaccessible row under the
 * queried path no longer fails the whole summary — unresolvable rows are
 * skipped so the gadget renders the remaining buckets (or the empty state
 * when there is nothing to show).</p>
 *
 * <p>Requires live CMS (QA mode via {@code perc-devctl qa-up} +
 * {@code TEST_CMS_URL} preferred). Surface-filterable path — do not require
 * full suite.</p>
 *
 * <pre>
 *   # From repo root
 *   python docker/scripts/perc-devctl.py qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
 *     ADMIN_USERNAME=Admin ADMIN_PASSWORD=&lt;from-qa-up&gt; \
 *     npm run test:surface -- --path tests/bugs/bug-8002-pages-by-status.spec.js
 * </pre>
 *
 * <p>Tags: {@code @home} {@code @dashboard} {@code @gadget}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

function homeUrl() {
  // Cache-bust so the latest WebUI bundle is fetched.
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home&_=${Date.now()}`;
}

test.describe("Pages By Status gadget loads (GH-8002) @home @dashboard @gadget", () => {
  test("workflow-status widget renders buckets or empty state, never the error box", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await loginAsAdmin(page);

    await page.goto(homeUrl(), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle").catch(() => {});

    const widget = page.getByTestId("workflow-status-widget");
    await expect(widget).toBeVisible({ timeout: 45_000 });

    // Either the bucket list or the empty state must appear — the GH-8002
    // failure mode is the error box with "Something went wrong".
    const list = page.getByTestId("workflow-status-list");
    const empty = page.getByTestId("workflow-status-empty");
    await expect(list.or(empty).first()).toBeVisible({ timeout: 30_000 });

    const error = page.getByTestId("workflow-status-error");
    await expect(error).toHaveCount(0);

    // Live-proof capture for the C5 record (kept in test-results; committed
    // under docs/ai-generated/proofs/ when promoting a passing run).
    await page.screenshot({
      path: `test-results/live-proof-8002-pages-by-status.png`,
    });
  });
});
