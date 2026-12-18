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
 * PublishingShell Design — edition type, publish server, and pre/post tasks (#8399 / parent #1690).
 *
 * Surface filter (H2 QA / agent path):
 *   cd modules/perc-qa-automation/frontend
 *   npm run test:surface -- --path tests/publishing/designEditionTasks.spec.js
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("../helpers/auth");

const ANT_TASK = "Java/global/percussion/task/perc_AntEditionTask";
const SITEMAP_TASK = "Java/global/percussion/task/perc_SitemapGeneratorTask";

async function openDesign(page) {
  await page.goto(
    `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=publish&section=design`,
  );
  await expect(page.getByTestId("publishing-shell")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByTestId("publish-section-design")).toBeVisible();
}

async function createAndOpenEdition(page, name) {
  await page.getByRole("tab", { name: /Editions/i }).click();
  await page.getByTestId("design-add-edition").click();
  await expect(page.getByTestId("edition-editor")).toBeVisible();
  await page.locator("#ed-name").fill(name);
  await page.getByTestId("edition-save").click();
  await expect(page.getByTestId("edition-editor")).toBeHidden({
    timeout: 20000,
  });
  await page.getByRole("button", { name }).click();
  await expect(page.getByTestId("edition-editor")).toBeVisible();
  await expect(page.getByTestId("edition-tasks")).toBeVisible();
}

async function addTask(page, { phase, extension, paramKey, paramValue, continueOnFailure }) {
  await page.getByTestId("edition-task-phase").selectOption(phase);
  await page.getByTestId("edition-task-extension").fill(extension);
  if (paramKey) {
    await page.getByTestId("edition-task-param-key-0").fill(paramKey);
    await page.getByTestId("edition-task-param-value-0").fill(paramValue);
  }
  const checkbox = page.getByTestId("edition-task-continue");
  if (continueOnFailure && !(await checkbox.isChecked())) {
    await checkbox.check();
  }
  await page.getByTestId("edition-task-save").click();
  // The form resets only after the create/update round-trip; waiting for the
  // reset serializes back-to-back addTask calls (a refill raced with it clears).
  await expect(page.getByTestId("edition-task-extension")).toHaveValue("");
}

async function firstServerValue(page) {
  const server = page.getByTestId("edition-pub-server");
  return server.locator("option").evaluateAll((opts) => {
    const found = opts.map((opt) => opt.value).find((id) => id);
    return found || "";
  });
}

test.describe("PublishingShell Design edition tasks", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("persists edition type, publish server, and pre/post tasks across reload", async ({
    page,
  }) => {
    const jsErrors = [];
    page.on("pageerror", (err) => jsErrors.push(String(err)));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        jsErrors.push(msg.text());
      }
    });

    const stamp = Date.now();
    const editionName = `NightEdTasks-${stamp}`;
    await openDesign(page);
    await createAndOpenEdition(page, editionName);

    // Edition type + publish server round-trip through the edition save.
    await expect(page.getByTestId("edition-type")).toBeVisible();
    await page.getByTestId("edition-type").selectOption("NORMAL");
    await expect(page.getByTestId("edition-pub-server")).toBeVisible();
    const serverValue = await firstServerValue(page);
    if (serverValue) {
      await page.getByTestId("edition-pub-server").selectOption(serverValue);
    }
    await page.getByTestId("edition-save").click();
    await expect(page.getByTestId("edition-editor")).toBeHidden({
      timeout: 20000,
    });
    await page.getByRole("button", { name: editionName }).click();
    await expect(page.getByTestId("edition-editor")).toBeVisible();
    await expect(page.getByTestId("edition-type")).toHaveValue("NORMAL");
    if (serverValue) {
      await expect(page.getByTestId("edition-pub-server")).toHaveValue(
        serverValue,
      );
    }

    // Two pre tasks (with params + continue-on-failure), then reorder B above A.
    await expect(page.getByTestId("edition-tasks-pre-empty")).toBeVisible();
    await expect(page.getByTestId("edition-tasks-post-empty")).toBeVisible();
    await addTask(page, {
      phase: "pre",
      extension: ANT_TASK,
      paramKey: "ant_file",
      paramValue: "copy-resources.xml",
      continueOnFailure: true,
    });
    await addTask(page, { phase: "pre", extension: SITEMAP_TASK });
    await expect(page.getByTestId("edition-tasks-pre-list")).toContainText(
      ANT_TASK,
    );
    await expect(
      page.locator('[data-testid="edition-tasks-pre-list"] li'),
    ).toHaveCount(2);

    // Move the second pre task up and confirm the rendered order flipped.
    const rows = page.locator('[data-testid="edition-tasks-pre-list"] li');
    const secondRowText = await rows.nth(1).textContent();
    const secondTaskId = await rows
      .nth(1)
      .getAttribute("data-testid")
      .then((testId) => testId.replace("edition-task-row-", ""));
    expect(secondRowText).toContain(SITEMAP_TASK);
    await page.getByTestId(`edition-task-move-up-${secondTaskId}`).click();
    await expect(rows.nth(0)).toContainText(SITEMAP_TASK, { timeout: 20000 });

    await addTask(page, { phase: "post", extension: ANT_TASK });
    await expect(page.getByTestId("edition-tasks-post-list")).toContainText(
      ANT_TASK,
    );
    await expect(page.getByRole("alert")).toHaveCount(0);

    // Reload the whole shell: everything must come back from the server.
    await page.reload();
    await expect(page.getByTestId("publishing-shell")).toBeVisible({
      timeout: 30000,
    });
    await page.getByRole("tab", { name: /Editions/i }).click();
    await page.getByRole("button", { name: editionName }).click();
    await expect(page.getByTestId("edition-editor")).toBeVisible();
    await expect(page.getByTestId("edition-type")).toHaveValue("NORMAL");
    if (serverValue) {
      await expect(page.getByTestId("edition-pub-server")).toHaveValue(
        serverValue,
      );
    }
    await expect(page.getByTestId("edition-tasks-pre-list")).toContainText(
      SITEMAP_TASK,
    );
    await expect(
      page.locator('[data-testid="edition-tasks-pre-list"] li').first(),
    ).toContainText(SITEMAP_TASK);
    await expect(page.getByTestId("edition-tasks-post-list")).toContainText(
      ANT_TASK,
    );
    expect(jsErrors, `console/page errors: ${jsErrors.join("\n")}`).toEqual([]);
  });

  test("moves a task to the post phase when its phase is edited", async ({
    page,
  }) => {
    const editionName = `NightEdTaskMove-${Date.now()}`;
    await openDesign(page);
    await createAndOpenEdition(page, editionName);
    await addTask(page, {
      phase: "pre",
      extension: ANT_TASK,
      paramKey: "ant_file",
      paramValue: "move.xml",
      continueOnFailure: true,
    });
    await expect(page.getByTestId("edition-tasks-pre-list")).toContainText(
      ANT_TASK,
    );

    const row = page.locator('[data-testid="edition-tasks-pre-list"] li').first();
    const taskId = (await row.getAttribute("data-testid")).replace(
      "edition-task-row-",
      "",
    );
    await page.getByTestId(`edition-task-edit-${taskId}`).click();
    await expect(page.getByTestId("edition-task-extension")).toHaveValue(
      ANT_TASK,
    );
    await page.getByTestId("edition-task-phase").selectOption("post");
    await page.getByTestId("edition-task-save").click();
    await expect(page.getByTestId("edition-task-extension")).toHaveValue("");

    await expect(page.getByTestId("edition-tasks-pre-empty")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByTestId("edition-tasks-post-list")).toContainText(
      ANT_TASK,
    );
    await expect(
      page.getByTestId(`edition-task-params-${taskId}`),
    ).toContainText("ant_file=move.xml");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("refuses a task with a blank extension name without calling the server", async ({
    page,
  }) => {
    const editionName = `NightEdTaskBlank-${Date.now()}`;
    await openDesign(page);
    await createAndOpenEdition(page, editionName);
    await page.getByTestId("edition-task-save").click();
    await expect(page.getByRole("alert")).toContainText(
      "Extension name is required",
    );
    await expect(page.getByTestId("edition-tasks-pre-empty")).toBeVisible();
  });
});
