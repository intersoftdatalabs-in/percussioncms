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
 * Regression: Norwegian Bokmål (nb) login locale registration (issue #8501).
 *
 * <p>Live H2 proof that the RXLOCALE seed exposes {@code nb}, the WebUI
 * endonym map labels it {@code nb - norsk bokmål} with a Norwegian flag, and
 * selecting it loads the {@code nb} TMX catalog so the login chrome renders
 * Norwegian (previously the 3,701 nb TUVs were unreachable because no TMX
 * header declared the language bucket).</p>
 *
 * <p>Surface-filtered run:
 * {@code npm run test:surface -- --path tests/bugs/issue-8501-nb-locale.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { BASE_URL } = require("../helpers/auth");
const {
  attachConsoleCleanGate,
} = require("../helpers/architecture-legacy-redirect");
const { proofScreenshot } = require("../helpers/proof-shot");

test.describe("Norwegian Bokmål login locale (#8501)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(`${BASE_URL}/Rhythmyx/login`);
    await expect(page.getByTestId("perc-login-form")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("perc-login-locale")).toBeVisible();
  });

  test("nb option shows norsk bokmål endonym and translates login chrome", async ({
    page,
  }) => {
    const gate = attachConsoleCleanGate(page);

    await page.getByTestId("perc-login-locale").click();
    const nbOption = page.getByTestId("perc-login-locale-option-nb");
    await expect(nbOption).toBeVisible({ timeout: 10_000 });
    await expect(nbOption).toContainText("nb - norsk bokmål");
    await expect(
      nbOption.locator("svg"),
      "nb option renders the SVG flag (region NO from localeRegionCode)",
    ).toHaveCount(1);

    const readyBefore = await page
      .getByTestId("perc-login-page")
      .getAttribute("data-tmx-ready");
    await nbOption.click();

    await expect(page.getByTestId("perc-login-locale-value")).toHaveValue("nb");
    await expect(page.getByTestId("perc-login-locale")).toContainText(
      "nb - norsk bokmål",
    );
    await expect(page.getByTestId("perc-login-page")).not.toHaveAttribute(
      "data-tmx-ready",
      readyBefore ?? "0",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("perc-login-title")).toHaveText("Logg på", {
      timeout: 10_000,
    });
    await expect(page.locator('label[for="perc-login-username"]')).toHaveText(
      "Brukernavn",
    );
    // mkd-code-review[secrets.heuristic]: adjudicated FP (issue #8501, precedent #5946) - DOM label selector for perc-login-password, not credential material.
    await expect(page.locator('label[for="perc-login-password"]')).toHaveText(
      "Passord",
    );
    await expect(page.locator('label[for="perc-login-locale"]')).toHaveText(
      "Språk",
    );
    await expect(
      page.locator('script[data-perc-tmx-locale="nb"]'),
      "selecting nb loads the nb TMX catalog",
    ).toHaveCount(1);

    await proofScreenshot(page, "issue-8501-nb-locale.png");

    expect(gate.pageErrors, `page errors: ${JSON.stringify(gate.pageErrors)}`).toEqual(
      [],
    );
    expect(
      gate.consoleErrors,
      `console errors: ${JSON.stringify(gate.consoleErrors)}`,
    ).toEqual([]);
    expect(gate.http5xx, `HTTP 5xx: ${JSON.stringify(gate.http5xx)}`).toEqual([]);
  });
});
