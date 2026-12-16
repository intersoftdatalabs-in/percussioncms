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
 * React Content Editor schema-driven field fidelity (#8204, parent #4530):
 * rows follow the content-type {@code sequence}, {@code sys_HiddenInput}
 * fields stay invisible while round-tripping on save, the catalog
 * {@code errorLabel} prefixes the validation message, and a managed-link row
 * offers the Content Picker plus a resolved target preview.
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-schema-fidelity.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

function editorSpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  params.set("entry", "editor");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

const TYPE = {
  ContentTypeDetail: {
    name: "percFidelity",
    fields: [
      // Deliberately out of sequence order: the editor must reorder.
      { name: "third", label: "Third", control: "sys_EditBox", sequence: 2 },
      { name: "sys_title", label: "Title", control: "sys_EditBox", sequence: 0 },
      { name: "secret_token", label: "Secret token", control: "sys_HiddenInput", sequence: 3 },
      {
        name: "second",
        label: "Second",
        control: "sys_EditBox",
        required: true,
        errorLabel: "Second is not valid",
        sequence: 1,
      },
      { name: "target", label: "Target", control: "sys_PageLink", dataType: "link", sequence: 4 },
    ],
  },
};

function fieldsPayload(state) {
  return {
    ItemEditorFields: {
      contentId: "42",
      contentType: "percFidelity",
      name: "Fidelity",
      checkoutUser: "admin",
      revision: 1,
      fields: [
        { name: "sys_title", value: state.title },
        { name: "third", value: "third value" },
        { name: "secret_token", value: state.secret },
        { name: "second", value: state.second },
        { name: "target", value: state.target },
      ],
    },
  };
}

function wireFields(body) {
  const parsed = JSON.parse(body);
  const root = parsed.ItemEditorFields ?? parsed.itemEditorFields ?? parsed;
  const list = root.fields ?? root.Fields ?? [];
  const out = {};
  for (const row of list) {
    out[row.name ?? row.Name] = row.value ?? row.Value ?? "";
  }
  return out;
}

async function mockEditorCell(page, state) {
  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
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
        },
      }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ItemWorkflowChoices: { itemId: "42", choices: [] } }),
    }),
  );
  await page.route("**/rest/content-explorer/translations/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ itemId: 42, locale: "en-us", variants: [] }),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postData() || "{}";
      state.puts.push(body);
      const wired = wireFields(body);
      if (wired.secret_token !== undefined) state.secret = wired.secret_token;
      if (wired.second !== undefined) state.second = wired.second;
      if (wired.target !== undefined) state.target = wired.target;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsPayload(state)),
    });
  });
}

test.describe("React Content Editor schema fidelity", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "sequence order, hidden round-trip, errorLabel, and link browse/preview",
    { tag: ["@explorer-content-editor", "@editor"] },
    async ({ page }) => {
      const state = {
        title: "Fidelity",
        secret: "s3cr3t",
        second: "",
        target: "",
        puts: [],
      };
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() === "error" && !msg.text().includes("Failed to load resource")) {
          pageErrors.push(msg.text());
        }
      });
      await mockEditorCell(page, state);

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator('[data-testid="editor-field-second"]')).toBeVisible({
        timeout: 20_000,
      });

      // Content-type sequence wins over payload order.
      const rows = await page.locator('[data-testid^="editor-field-row-"]').evaluateAll(
        (els) => els.map((el) => el.getAttribute("data-testid")),
      );
      expect(rows).toEqual([
        "editor-field-row-sys_title",
        "editor-field-row-second",
        "editor-field-row-third",
        "editor-field-row-target",
      ]);

      // sys_HiddenInput renders no visible row.
      const secret = page.locator('[data-testid="editor-field-secret_token"]');
      expect(await secret.getAttribute("type")).toBe("hidden");
      await expect(page.getByText("Secret token")).toHaveCount(0);

      // Required empty field blocks save with the catalog errorLabel.
      await page.locator('[data-testid="editor-save"]').click();
      await expect(
        page.locator('[data-testid="editor-field-error-second"]'),
      ).toContainText("Second is not valid");
      expect(state.puts).toEqual([]);

      // Hidden value round-trips on save; a manual path previews as-is.
      await page.locator('[data-testid="editor-field-second"]').fill("filled");
      await page.locator('[data-testid="editor-field-target"]').fill("//Sites/Corporate");
      await page.locator('[data-testid="editor-field-target"]').blur();
      await expect(page.locator('[data-testid="editor-link-preview-target"]')).toContainText(
        "//Sites/Corporate",
      );
      await page.locator('[data-testid="editor-save"]').click();
      await expect.poll(() => state.puts.length).toBeGreaterThan(0);
      const wired = wireFields(state.puts[0]);
      expect(wired.secret_token).toBe("s3cr3t");
      expect(wired.second).toBe("filled");

      // Browse opens the Content Picker; close returns to the form and
      // restores focus to the Browse button that opened it (#8324).
      await page.locator('[data-testid="editor-link-browse-target"]').click();
      const picker = page.locator('[data-testid="tiptap-content-picker-target"]');
      await expect(picker).toBeVisible({ timeout: 20_000 });
      await page.locator('[data-testid="tiptap-content-picker-close-target"]').click();
      await expect(picker).toHaveCount(0);
      await expect(
        page.locator('[data-testid="editor-link-browse-target"]'),
      ).toBeFocused();

      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    },
  );
});
