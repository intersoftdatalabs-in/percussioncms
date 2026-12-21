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
 * Admin Scheduled Tasks + Task Notifications (#8679 / parent #4530).
 *
 * Dedicated flows beyond the us6 surface smoke: Create Task validation
 * (empty name blocked, cancel closes), a real create → card → delete
 * round-trip against the H2 destructive-cleanup contract (unique name,
 * card removed), and the Notification Settings template editor
 * (open first template when present, cancel back to the list).
 *
 * Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/admin-scheduled-tasks.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.
 *
 * Tags: {@code @admin-scheduled-tasks} {@code @admin} {@code @scheduled-tasks}
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const { proofScreenshot } = require("./helpers/proof-shot");

function adminTabUrl(tab) {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=${tab}&_=${Date.now()}`;
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string[]} pageErrors
 * @param {string[]} consoleErrors
 */
function watchPageErrors(page, pageErrors, consoleErrors) {
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (!/favicon|Failed to load resource/i.test(text)) {
      consoleErrors.push(text);
    }
  });
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} tab
 */
async function openAdminTab(page, tab) {
  await page.goto(adminTabUrl(tab), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  const tabButton = page.getByTestId(`tab-${tab}`);
  await expect(tabButton).toBeVisible({ timeout: 15_000 });
  if ((await tabButton.getAttribute("aria-selected")) !== "true") {
    await tabButton.click();
  }
  await expect(tabButton).toHaveAttribute("aria-selected", "true", {
    timeout: 15_000,
  });
}

test.describe("Admin Scheduled Tasks & Notifications (#8679) @admin-scheduled-tasks @admin", () => {
  test("Scheduled Tasks tab renders section and Create Task affordance", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = [];
    const consoleErrors = [];
    watchPageErrors(page, pageErrors, consoleErrors);

    await loginAsAdmin(page);
    await openAdminTab(page, "tasks");

    await expect(page.getByTestId("perc-tasks-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("create-task-btn")).toBeVisible();
    await expect(page.getByTestId("create-task-btn")).toBeEnabled();
    await expect(page.getByTestId("tasks-error")).toHaveCount(0);

    await proofScreenshot(page, "issue-8679-admin-scheduled-tasks.png");
    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test("Create Task validation blocks an empty name; Cancel closes the dialog", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = [];
    watchPageErrors(page, pageErrors, []);

    await loginAsAdmin(page);
    await openAdminTab(page, "tasks");
    await expect(page.getByTestId("perc-tasks-section")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("create-task-btn").click();
    const dialog = page.getByTestId("task-dialog");
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("task-name-input")).toBeVisible();

    // Name is required (TasksSection.handleSave validates before POST).
    await page.getByTestId("save-task-btn").click();
    await expect(page.getByTestId("tasks-error")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("tasks-error")).toContainText(/required/i);
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: /cancel/i }).click();
    await expect(dialog).toHaveCount(0, { timeout: 10_000 });
    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  });

  test("Create Task saves a uniquely named task and Delete removes its card", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const pageErrors = [];
    const consoleErrors = [];
    watchPageErrors(page, pageErrors, consoleErrors);
    // TasksSection.handleDelete still uses window.confirm; accept it.
    // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #8679) — a dialog already dismissed needs no accept; the delete assertion below is the real check.
    page.on("dialog", (dialog) => dialog.accept().catch(() => {}));

    await loginAsAdmin(page);
    await openAdminTab(page, "tasks");
    await expect(page.getByTestId("perc-tasks-section")).toBeVisible({
      timeout: 20_000,
    });

    const taskName = `qa8679task-${Date.now().toString(36)}`;
    let taskId = null;
    try {
      await page.getByTestId("create-task-btn").click();
      await expect(page.getByTestId("task-dialog")).toBeVisible({
        timeout: 15_000,
      });
      await page.getByTestId("task-name-input").fill(taskName);
      // Cron default is prefilled by the create dialog contract.
      await expect(page.getByTestId("task-cron-input")).not.toHaveValue("");
      await page.getByTestId("save-task-btn").click();

      const card = page.locator('[data-testid^="task-card-"]').filter({
        hasText: taskName,
      });
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("task-dialog")).toHaveCount(0, {
        timeout: 10_000,
      });
      const cardTestId = await card.getAttribute("data-testid");
      taskId = String(cardTestId || "").replace("task-card-", "") || null;
      expect(taskId, "created task card id").toBeTruthy();

      await card.getByTestId(`delete-task-${taskId}`).click();
      await expect(card).toHaveCount(0, { timeout: 20_000 });
      taskId = null;
    } finally {
      if (taskId) {
        // Best-effort cleanup so a failed UI delete never leaks fixtures.
        await request
          .delete(
            `${BASE_URL}/Rhythmyx/services/taskmanagement/tasks/${taskId}`,
            { headers: adminBasicAuthHeaders() },
          )
          // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #8679) — cleanup only; the missing-card assertion above already failed the test if the UI delete did not run.
          .catch(() => {});
      }
    }

    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });

  test("Notification Settings lists templates and opens the editor when present", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors = [];
    const consoleErrors = [];
    watchPageErrors(page, pageErrors, consoleErrors);

    await loginAsAdmin(page);
    await openAdminTab(page, "notifications");

    await expect(page.getByTestId("perc-task-notifications")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("notifications-error")).toHaveCount(0);

    const templates = page.locator('[data-testid^="template-card-"]');
    if ((await templates.count()) > 0) {
      await templates.first().click();
      const form = page.getByTestId("edit-template-form");
      await expect(form).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("template-subject-input")).toBeVisible();
      await expect(page.getByTestId("template-body-input")).toBeVisible();
      await form.getByRole("button", { name: /cancel/i }).click();
      await expect(form).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByTestId("perc-task-notifications")).toBeVisible();
    }
    // Zero templates is a valid cell state: the section above already
    // asserted the container renders with no error.

    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });
});
