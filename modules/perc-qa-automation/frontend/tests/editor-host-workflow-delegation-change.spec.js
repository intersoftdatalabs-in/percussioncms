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
 * React Content Editor host — workflow delegation and assignee change
 * save/reload (#7811 / parent #4532).
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @workflow}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-workflow-delegation-change.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const {
  TEST_IDS,
  editorSpaUrl,
} = require("./helpers/editor-host-workflow");

const DELEGATION = "editor-workflow-delegation";

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "admin",
    fields: [{ name: "sys_title", value: "Home" }],
  },
};

const TYPE = {
  ContentTypeDetail: {
    name: "percPage",
    fields: [{ name: "sys_title", label: "Title", control: "sys_EditBox" }],
  },
};

function consoleOn(page, pageErrors) {
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (
      /Failed to load resource: the server responded with a status of (400|403|404|409|500)/.test(
        text,
      )
    ) {
      return;
    }
    pageErrors.push(text);
  });
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ failStatus?: number, rejectNames?: string[] }} [opts]
 */
async function stubEditorApis(page, opts = {}) {
  const assigneesCalls = [];
  let serverAssignees = ["alice"];
  const failStatus = opts.failStatus ?? 0;
  const rejectNames = opts.rejectNames ?? [];
  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(FIELDS),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ItemWorkflowChoices: { choices: [] } }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "42",
          stateName: "Draft",
          transitionTriggers: ["Submit"],
          assigneeRequiredTriggers: [],
        },
      }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/assignees/**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = req.postDataJSON() || {};
      const names = body?.ItemAssignees?.assignees ?? body.assignees ?? null;
      assigneesCalls.push(names);
      const unplaced = (names ?? []).filter((name) =>
        rejectNames.includes(name),
      );
      if (unplaced.length > 0) {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            message: `These users cannot be delegated this item: ${unplaced.join(", ")}`,
          }),
        });
        return;
      }
      if (failStatus) {
        await route.fulfill({
          status: failStatus,
          contentType: "application/json",
          body: JSON.stringify({ message: "rejected" }),
        });
        return;
      }
      serverAssignees = [...(names ?? [])];
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemAssignees: { itemId: "42", assignees: serverAssignees },
      }),
    });
  });
  return assigneesCalls;
}

async function openEditor(page, query = "contentId=42&mode=edit", expectSection = true) {
  await page.goto(editorSpaUrl(BASE_URL, query));
  await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
    timeout: 20_000,
  });
  if (expectSection) {
    await expect(page.getByTestId("editor-delegation-toggle")).toBeVisible();
    await page.getByTestId("editor-delegation-toggle").click();
    await expect(page.getByTestId(DELEGATION)).toBeVisible();
  }
}

test.describe("React Content Editor delegation save/reload", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(45_000);
    await loginAsAdmin(page);
  });

  test(
    "save posts the draft and the section reloads the persisted assignees",
    { tag: ["@explorer-content-editor", "@editor", "@workflow"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const calls = await stubEditorApis(page);
      await openEditor(page);
      await expect(page.getByTestId("editor-workflow-delegation-current")).toContainText(
        "alice",
      );

      await page.getByTestId("editor-workflow-delegation-input").fill("bob");
      await page.getByTestId("editor-workflow-delegation-add").click();
      await expect(
        page.getByTestId("editor-workflow-delegation-assignee-bob"),
      ).toBeVisible();
      await page.getByTestId("editor-workflow-delegation-save").click();

      // The draft is posted once; the section then reloads from the server.
      await expect(page.getByTestId("editor-workflow-delegation-saved")).toBeVisible();
      expect(calls).toEqual([["alice", "bob"]]);
      await expect(page.getByTestId("editor-workflow-delegation-current")).toContainText(
        "alice, bob",
      );
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      // Delegation surface only. The editor also mounts Translations, whose
      // unstubbed "Item not found" alert is outside this slice.
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${DELEGATION}"]`,
      });
    },
  );

  test(
    "cancel sends no request and restores the loaded draft",
    { tag: ["@explorer-content-editor", "@editor", "@workflow"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const calls = await stubEditorApis(page);
      await openEditor(page);
      await page.getByTestId("editor-workflow-delegation-input").fill("bob");
      await page.getByTestId("editor-workflow-delegation-add").click();
      await expect(
        page.getByTestId("editor-workflow-delegation-assignee-bob"),
      ).toBeVisible();

      await page.getByTestId("editor-workflow-delegation-cancel").click();
      expect(calls).toEqual([]);
      await expect(
        page.getByTestId("editor-workflow-delegation-assignee-bob"),
      ).toHaveCount(0);
      await expect(page.getByTestId("editor-workflow-delegation-saved")).toHaveCount(0);
      await expect(page.getByTestId("editor-workflow-delegation-current")).toContainText(
        "alice",
      );
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "HTTP 400, 403, and 409 keep the draft and show an error, never the saved notice",
    { tag: ["@explorer-content-editor", "@editor", "@workflow"] },
    async ({ page }) => {
      for (const status of [400, 403, 409]) {
        const pageErrors = [];
        consoleOn(page, pageErrors);
        const calls = await stubEditorApis(page, { failStatus: status });
        await openEditor(page);
        await page.getByTestId("editor-workflow-delegation-input").fill("cara");
        await page.getByTestId("editor-workflow-delegation-add").click();
        await page.getByTestId("editor-workflow-delegation-save").click();
        await expect.poll(() => calls.length).toBe(1);
        await expect(page.getByTestId("editor-workflow-delegation-error")).toBeVisible();
        await expect(page.getByTestId("editor-workflow-delegation-saved")).toHaveCount(0);
        // The draft survives the failure and the current row is unchanged.
        await expect(
          page.getByTestId("editor-workflow-delegation-assignee-cara"),
        ).toBeVisible();
        await expect(page.getByTestId("editor-workflow-delegation-current")).toContainText(
          "alice",
        );
        expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
      }
    },
  );

  test(
    "a name no eligible role accepts is refused naming that user",
    { tag: ["@explorer-content-editor", "@editor", "@workflow"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const calls = await stubEditorApis(page, { rejectNames: ["ghost"] });
      await openEditor(page);
      await page.getByTestId("editor-workflow-delegation-input").fill("ghost");
      await page.getByTestId("editor-workflow-delegation-add").click();
      await page.getByTestId("editor-workflow-delegation-save").click();
      await expect.poll(() => calls.length).toBe(1);
      await expect(page.getByTestId("editor-workflow-delegation-error")).toContainText(
        /ghost/,
      );
      await expect(page.getByTestId("editor-workflow-delegation-saved")).toHaveCount(0);
      await expect(page.getByTestId("editor-workflow-delegation-current")).toContainText(
        "alice",
      );
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );

  test(
    "view mode shows no delegation toggle and loads no assignees",
    { tag: ["@explorer-content-editor", "@editor", "@workflow"] },
    async ({ page }) => {
      const pageErrors = [];
      consoleOn(page, pageErrors);
      const calls = await stubEditorApis(page);
      await openEditor(page, "contentId=42&mode=view", false);
      await expect(page.locator(`[data-testid="${TEST_IDS.form}"]`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("editor-delegation-toggle")).toHaveCount(0);
      await expect(page.getByTestId(DELEGATION)).toHaveCount(0);
      expect(calls).toEqual([]);
      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
