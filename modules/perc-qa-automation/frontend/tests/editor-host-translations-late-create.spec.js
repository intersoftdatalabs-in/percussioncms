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
 * Late translation-create landing is dropped after leaving the item (#9502).
 *
 * <p>TranslationsPanel awaits the create POST and only then fires
 * {@code onCreated}. EditorHost must validate that landing against the
 * guard captured <em>before</em> the POST (item/mode/epoch, keyed by the
 * create's own result — the #9471 AssemblyHost pattern, #9503 per-result
 * keying): a create on item 42 that resolves after the author switched to
 * item 46 must neither navigate to the created copy nor prompt to discard
 * 46's unsaved draft.</p>
 *
 * <p>The create POST is held at the route layer until the test releases
 * it, so the race is deterministic: submit create on 42 -> open variant
 * 46 -> dirty 46's title -> release the POST -> still on 46, draft
 * intact, no {@code editor-unsaved-close} prompt.</p>
 *
 * <p>Tags: {@code @editor} {@code @editor-translations}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-translations-late-create.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { TEST_IDS, editorSpaUrl } = require("./helpers/editor-host-translations");

const TYPE_DETAIL = {
  ContentTypeDetail: {
    name: "percPage",
    fields: [{ name: "sys_title", label: "Title", control: "sys_EditBox" }],
  },
};

function fields(id) {
  return {
    ItemEditorFields: {
      contentId: String(id),
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      revision: 1,
      fields: [{ name: "sys_title", value: `Title ${id}` }],
    },
  };
}

function variantsFor(itemId) {
  const id = Number(itemId);
  if (id === 42) {
    return {
      itemId: 42,
      locale: "en-us",
      variants: [
        { contentId: 42, locale: "en-us", role: "source" },
        { contentId: 46, locale: "fr-fr", role: "translation" },
      ],
    };
  }
  return {
    itemId: id,
    locale: "en-us",
    variants: [{ contentId: id, locale: "en-us", role: "source" }],
  };
}

const CATALOG = [
  { languageString: "fr-fr", label: "French", contentUsable: true },
  { languageString: "de-de", label: "German" },
];

/**
 * Stub the EditorHost chrome APIs (same harness as
 * editor-host-translation-targets.spec.js) with the create POST gated on
 * {@code createGate} so the test controls exactly when it resolves.
 */
async function stubApis(page, createGate) {
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE_DETAIL),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", (route) => {
    const url = route.request().url();
    const id = url.match(/fields\/(\d+)/)?.[1] ?? "42";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fields(id)),
    });
  });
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
      body: JSON.stringify({ ItemStateTransition: { transitionTriggers: [] } }),
    }),
  );
  await page.route("**/services/locales**", (route) => {
    if (route.request().method() !== "GET") {
      return route.continue();
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(CATALOG),
    });
  });
  await page.route("**/services/pathmanagement/path/item/id/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ PathItem: {} }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ choices: [] }),
    }),
  );
  await page.route("**/services/assembly/slot-relationships/canvas**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ SlotCanvas: { slots: [] } }),
    }),
  );
  // The create POST targets the bare collection URL (.../translations,
  // no trailing segment); the variants GET appends /{itemId}.
  await page.route("**/rest/content-explorer/translations**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      // Hold the create response until the test releases the gate: the
      // author switches items while this POST is still in flight (#9502).
      await createGate.promise;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          created: [{ contentId: 901, locale: "de-de", role: "translation" }],
        }),
      });
    }
    if (request.method() !== "GET") {
      return route.fallback();
    }
    const id = request.url().match(/translations\/(\d+)/)?.[1] ?? "42";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(variantsFor(id)),
    });
  });
}

function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") {
      return;
    }
    const text = msg.text();
    if (/Failed to load resource:.*40[34]/.test(text)) {
      return;
    }
    consoleErrors.push(`${text} @ ${msg.location()?.url ?? ""}`);
  });
  return consoleErrors;
}

test.describe("EditorHost late translation-create landing @editor @editor-translations", () => {
  test("create resolving after switching items neither navigates nor prompts (#9502)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    let releaseCreate;
    const createGate = {
      promise: new Promise((resolve) => {
        releaseCreate = resolve;
      }),
    };
    let createPosted = false;

    await loginAsAdmin(page);
    await stubApis(page, createGate);
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().includes("/rest/content-explorer/translations")
      ) {
        createPosted = true;
      }
    });

    await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
    await expect(page.getByTestId(TEST_IDS.host)).toBeVisible();
    await expect(page.getByTestId(TEST_IDS.panel)).toBeVisible();

    // Start the create on item 42 and hold its POST response.
    await page.getByTestId(TEST_IDS.localeDe).check();
    await page.getByTestId(TEST_IDS.create).click();
    await expect.poll(() => createPosted).toBe(true);

    // Switch to item 46 while the create is still in flight, then dirty
    // 46's title draft.
    await page.getByTestId("translations-open-variant-46").click();
    await expect(page.getByTestId(TEST_IDS.contentId)).toContainText("46");
    await page
      .getByTestId("editor-field-sys_title")
      .fill("B draft must survive the late landing");

    // The create on 42 resolves late. Its landing must be dropped as
    // stale: no navigation to 901, no discard prompt over 46's draft.
    releaseCreate();
    await page.waitForTimeout(1500);
    await expect(page.getByTestId(TEST_IDS.contentId)).toContainText("46");
    await expect(page.getByTestId("editor-unsaved-close")).toHaveCount(0);
    await expect(page.getByTestId("editor-field-sys_title")).toHaveValue(
      "B draft must survive the late landing",
    );

    await page.screenshot({
      path: "test-results/live-proof-9502-late-create.png",
    });
    expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
  });
});
