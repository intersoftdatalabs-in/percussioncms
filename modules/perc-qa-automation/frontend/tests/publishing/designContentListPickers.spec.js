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
 * PublishingShell Design — content list generator/expander pickers, parameter
 * maps, processing type, and edition type (#8400 / parent #1690).
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/designContentListPickers.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

const FALLBACK_GENERATOR = "sys_SearchGenerator";
const FALLBACK_EXPANDER = "sys_SiteTemplateExpander";

function trackJsErrors(page) {
  const jsErrors = [];
  page.on("pageerror", (err) => jsErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (
      text.includes("Failed to load resource") ||
      text.includes("status of 400") ||
      text.includes("status of 403") ||
      text.includes("status of 409")
    ) {
      return;
    }
    jsErrors.push(text);
  });
  return jsErrors;
}

async function openContentLists(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&section=design&_=${Date.now()}`,
  );
  await expect(page.getByTestId("publishing-shell")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("publish-section-design")).toBeVisible();
  await page.getByRole("tab", { name: /Content lists/i }).click();
}

async function firstDatalistValue(page, datalistId) {
  const list = page.locator(`#${datalistId}`);
  await expect
    .poll(async () => list.locator("option").count(), { timeout: 20000 })
    .toBeGreaterThan(0);
  return list.locator("option").first().getAttribute("value");
}

async function chooseFilterIfAvailable(page) {
  const select = page.locator("#cl-item-filter");
  await expect(select).toBeEnabled({ timeout: 20000 });
  const chosen = await select.evaluate((el) => {
    const option = Array.from(el.options).find((opt) => opt.value);
    return option ? option.value : null;
  });
  if (chosen) {
    await select.selectOption(chosen);
  }
  return chosen;
}

async function saveEditor(page) {
  const response = page.waitForResponse(
    (res) =>
      ["POST", "PUT"].includes(res.request().method()) &&
      /\/publishingdesign\/contentlists(?:\/[^/]+)?(?:\?|$)/.test(res.url()),
    { timeout: 30000 },
  );
  await page.getByTestId("contentlist-save").click();
  const posted = await response;
  if (posted.status() !== 200 && posted.status() !== 201) {
    throw new Error(
      `content list save HTTP ${posted.status()} ${(await posted.text()).slice(0, 400)}`,
    );
  }
  await expect(page.getByTestId("contentlist-editor")).toBeHidden({
    timeout: 20000,
  });
}

async function reopenEditor(page, name) {
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByTestId("contentlist-editor")).toBeVisible();
}

test.describe("PublishingShell Design content list pickers and params", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("persists generator/expander pickers, param maps, and type/editionType across reload", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const stamp = Date.now().toString().slice(-8);
    const name = `ClPick${stamp}`;

    await openContentLists(page);
    await page.getByTestId("design-add-content-list").click();
    await expect(page.getByTestId("contentlist-editor")).toBeVisible();
    await page.locator("#cl-name").fill(name);
    await page.locator("#cl-desc").fill(`Picker proof ${stamp}`);

    const generator =
      (await firstDatalistValue(page, "contentlist-generators").catch(
        () => null,
      )) || FALLBACK_GENERATOR;
    const expander =
      (await firstDatalistValue(page, "contentlist-expanders").catch(
        () => null,
      )) || FALLBACK_EXPANDER;
    await page.locator("#cl-gen").fill(generator);
    await page.locator("#cl-expander").fill(expander);
    await page.getByTestId("contentlist-processing-type").selectOption("Incremental");
    await page
      .getByTestId("contentlist-edition-type")
      .selectOption("Unpublish Then Publish");
    await page.getByTestId("contentlist-generator-param-key-0").fill("query");
    await page
      .getByTestId("contentlist-generator-param-value-0")
      .fill("select 1");
    await page.getByTestId("contentlist-expander-param-key-0").fill("template");
    await page.getByTestId("contentlist-expander-param-value-0").fill("page");
    await chooseFilterIfAvailable(page);
    await saveEditor(page);
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible({
      timeout: 20000,
    });

    await reopenEditor(page, name);
    await expect(page.locator("#cl-gen")).toHaveValue(generator);
    await expect(page.locator("#cl-expander")).toHaveValue(expander);
    await expect(page.getByTestId("contentlist-processing-type")).toHaveValue(
      "Incremental",
    );
    await expect(page.getByTestId("contentlist-edition-type")).toHaveValue(
      "Unpublish Then Publish",
    );
    await expect(
      page.getByTestId("contentlist-generator-param-value-0"),
    ).toHaveValue("select 1");
    await expect(
      page.getByTestId("contentlist-expander-param-value-0"),
    ).toHaveValue("page");

    // Edit through the same controls: flip type/edition type, change a param
    // value, drop the expander param row, and add a generator param row.
    await page.getByTestId("contentlist-processing-type").selectOption("Normal");
    await page.getByTestId("contentlist-edition-type").selectOption("Publish");
    await page
      .getByTestId("contentlist-generator-param-value-0")
      .fill("select 2");
    await page.getByTestId("contentlist-expander-param-remove-0").click();
    await page.getByTestId("contentlist-generator-param-add").click();
    await page.getByTestId("contentlist-generator-param-key-1").fill("mode");
    await page.getByTestId("contentlist-generator-param-value-1").fill("fast");
    await saveEditor(page);

    // Reload the whole shell: everything must come back from the server.
    await page.reload();
    await expect(page.getByTestId("publishing-shell")).toBeVisible({
      timeout: 30000,
    });
    await page.getByRole("tab", { name: /Content lists/i }).click();
    await reopenEditor(page, name);
    await expect(page.locator("#cl-gen")).toHaveValue(generator);
    await expect(page.locator("#cl-expander")).toHaveValue(expander);
    await expect(page.getByTestId("contentlist-processing-type")).toHaveValue(
      "Normal",
    );
    await expect(page.getByTestId("contentlist-edition-type")).toHaveValue(
      "Publish",
    );
    // Stored param maps come back unordered (HashMap on the server), so
    // assert the key/value pair set rather than row positions.
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const pairs = [];
            for (let i = 0; i < 10; i += 1) {
              const keyEl = document.querySelector(
                `[data-testid="contentlist-generator-param-key-${i}"]`,
              );
              const valueEl = document.querySelector(
                `[data-testid="contentlist-generator-param-value-${i}"]`,
              );
              if (!keyEl || !valueEl) {
                break;
              }
              pairs.push(`${keyEl.value}=${valueEl.value}`);
            }
            return pairs.sort().join(",");
          }),
        { timeout: 20000 },
      )
      .toBe("mode=fast,query=select 2");
    // The removed expander row persisted as an empty map (one blank row in the editor).
    await expect(
      page.getByTestId("contentlist-expander-param-key-0"),
    ).toHaveValue("");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("a legacy list shows type selectors but no expander or param editors", async ({
    page,
  }) => {
    const jsErrors = trackJsErrors(page);
    const name = `ClLegPick${Date.now().toString().slice(-8)}`;

    await openContentLists(page);
    await page.getByTestId("design-add-content-list").click();
    await expect(page.getByTestId("contentlist-editor")).toBeVisible();
    await page.locator("#cl-name").fill(name);
    await page.locator("#cl-type").selectOption("legacy");
    await page.locator("#cl-url").fill(`/Rhythmyx/night-legacy-pick-${name}`);
    await page
      .getByTestId("contentlist-processing-type")
      .selectOption("Incremental");
    await expect(page.locator("#cl-expander")).toHaveCount(0);
    await expect(
      page.getByTestId("contentlist-generator-param-add"),
    ).toHaveCount(0);
    await saveEditor(page);

    await reopenEditor(page, name);
    await expect(page.getByTestId("contentlist-processing-type")).toHaveValue(
      "Incremental",
    );
    await expect(page.locator("#cl-expander")).toHaveCount(0);
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });
});
