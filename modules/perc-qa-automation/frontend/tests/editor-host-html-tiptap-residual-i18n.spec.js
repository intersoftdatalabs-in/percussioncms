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
 * TipTap slice-4 residual chrome ships translated (#7949 back-fill of the
 * #7694 deferred matrix).
 *
 * <p>The more-link edit-time badge text ({@code perc.ui.editor@More}) and its
 * screen-reader name ({@code perc.ui.editor@More link marker}) carried only
 * the en-us segment, so every non-English session silently rendered English
 * for exactly those two strings while the rest of the toolbar/dialog chrome
 * translated. This spec is the live proof that the rebuilt {@code CmsUi.tmx}
 * serves translated segments for both keys in floor + above-floor locales
 * (German, French, Hindi stand-ins), while the locale-invariant placeholder
 * hints ({@code https://…}, {@code /Sites/…}, {@code /Assets/…}) keep serving
 * the identical English segment in every locale by design.</p>
 *
 * <p>Rendering from catalog values is already proven headlessly
 * ({@code tiptapI18n.test.tsx} badge/placeholder legs) and against a stubbed
 * catalog ({@code editor-host-html-tiptap-i18n.spec.js}); this spec closes the
 * chain at the real catalog. Exact translated wording is deliberately NOT
 * pinned here — machine-assisted back-fill wording may be refined by later
 * review — only that a non-empty, non-English, non-key segment is served.</p>
 *
 * <p>The fr leg fetches the FULL {@code perc.ui.editor@} prefix with a
 * strict {@code response.json()} parse — the end-to-end proof that
 * {@code tmx.jsp mode=json} emits strict JSON (no {@code \'} escapes) after
 * the #7955/#7958 fix. Before that fix the full fr prefix did not parse in
 * apostrophe locales, so the spec stayed narrowed to
 * {@code perc.ui.editor@More}.</p>
 *
 * <p>Cell setup (once per C5 run, before this spec): copy the rebuilt
 * {@code CmsUi.tmx} into the cell — no Jetty restart. The first test below
 * then reloads the server i18n cache over the remote console transport so
 * {@code tmx.jsp} serves the new TUVs:</p>
 * <pre>
 *   docker cp modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx \
 *     &lt;cell&gt;:/opt/Percussion/rxconfig/i18n/CmsUi.tmx
 * </pre>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-html-tiptap-residual-i18n.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 *
 * <p>Tags: {@code @editor} {@code @html} {@code @tiptap} {@code @i18n}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  TEST_IDS,
  editorSpaUrl,
} = require("./helpers/editor-host-html-fields");

/** Remote-console success for {@code reload i18nresources} (RCONSOLE_I18NRESOURCES_RELOADED). */
const I18N_RELOADED_RESULT_CODE = "1542";

const BADGE_KEY = "perc.ui.editor@More";
const BADGE_LABEL_KEY = "perc.ui.editor@More link marker";

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percRichText",
    name: "Intro",
    checkoutUser: "admin",
    revision: 2,
    fields: [
      { name: "sys_title", value: "Intro" },
      { name: "text", value: "<p>Hi</p><p><span class=\"perc-blog-more-link\"></span></p>" },
    ],
  },
};

const TYPE = {
  ContentTypeDetail: {
    name: "percRichText",
    fields: [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      { name: "text", label: "Body", control: "sys_default_richtext_editor" },
    ],
  },
};

/** Item-API stubs only: the TMX JS catalog is deliberately NOT stubbed here so
 * the host boots against the real refreshed cell catalog. */
async function stubEditorApisLiveCatalog(page) {
  await page.route("**/services/itemmanagement/workflow/checkOut/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkout", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  await page.route("**/rest/editor/items/**/checkin", (route) =>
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
  await page.route("**/rest/content-explorer/translations/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ itemId: 42, variants: [] }),
    }),
  );
  await page.route("**/services/itemmanagement/workflow/allowedWorkflows/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ choices: [] }),
    }),
  );
  await page.route("**/services/assembly/slot-relationships/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ SlotCanvas: { ownerId: 42, slots: [] } }),
    }),
  );
  await page.route("**/services/contenttypes/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TYPE),
    }),
  );
  await page.route("**/services/itemmanagement/item/fields/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(FIELDS),
    }),
  );
}

async function catalog(page, sysLang, prefix = "perc.ui.editor@") {
  const url =
    `${BASE_URL}/Rhythmyx/tmx/tmx.jsp?mode=json&prefix=${encodeURIComponent(prefix)}` +
    `&sys_lang=${sysLang}`;
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  // The reload test above swaps the server catalog without a restart: the
  // first fetch may catch a torn (truncated mid-escape) response while the
  // new TUVs flush, so retry the parse a few times before failing.
  let lastError = null;
  let current = response;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const body = JSON.parse(await current.text());
      return body.tmxmessages ?? {};
    } catch (err) {
      lastError = err;
      await page.waitForTimeout(2000);
      current = await page.request.get(url);
    }
  }
  throw lastError;
}

function expectTranslated(messages, key, en) {
  const seg = messages[key];
  expect(seg, `catalog serves ${key}`).toBeTruthy();
  expect(seg, `${key} is translated`).not.toBe(key);
  expect(seg, `${key} is not English fallback`).not.toBe(en);
}

/** Strict single-attempt parse of a prefixed catalog: the end-to-end proof
 * that {@code tmx.jsp mode=json} emits strict JSON (no {@code \'} escapes)
 * after the #7955/#7958 fix. No torn-read retry here — by the time this leg
 * runs the reload-test flush has settled (the en-us leg above already
 * fetched the full prefix), so a parse failure is the genuine regression
 * signal, not a race. */
async function catalogStrict(page, sysLang, prefix = "perc.ui.editor@") {
  const url =
    `${BASE_URL}/Rhythmyx/tmx/tmx.jsp?mode=json&prefix=${encodeURIComponent(prefix)}` +
    `&sys_lang=${sysLang}`;
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  const body = await response.json();
  return body.tmxmessages ?? {};
}

test.describe("TipTap residual chrome matrix back-fill (#7949)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "reload the i18n resource cache without a restart",
    {
      tag: ["@editor", "@html", "@tiptap", "@i18n"],
    },
    async ({ page }) => {
      // No-restart TMX pickup: POST the remote-console command the same way
      // PSRemoteConsole does (Designer servlet + PS-Request-Type: admin).
      const res = await page.request.post(`${BASE_URL}/Rhythmyx/Designer`, {
        data: "<PSXRemoteConsoleCommand><command>reload i18nresources</command></PSXRemoteConsoleCommand>",
        headers: {
          "Content-Type": "text/xml",
          "PS-Request-Type": "admin",
        },
      });
      expect(res.status()).toBe(200);
      const text = await res.text();
      expect(text).toContain(
        `<resultCode>${I18N_RELOADED_RESULT_CODE}</resultCode>`,
      );
    },
  );

  test(
    "en-us serves the English residual chrome",
    {
      tag: ["@editor", "@html", "@tiptap", "@i18n"],
    },
    async ({ page }) => {
      const messages = await catalog(page, "en-us");
      expect(messages[BADGE_KEY]).toBe("More");
      expect(messages[BADGE_LABEL_KEY]).toBe("More link marker");
      expect(messages["perc.ui.editor@https://…"]).toBe("https://…");
      expect(messages["perc.ui.editor@/Sites/…"]).toBe("/Sites/…");
      expect(messages["perc.ui.editor@/Assets/…"]).toBe("/Assets/…");
    },
  );

  test(
    "floor locales serve translated badge chrome, invariant placeholders",
    {
      tag: ["@editor", "@html", "@tiptap", "@i18n"],
    },
    async ({ page }) => {
      // Full-prefix canary on de (no apostrophe segments in the de editor
      // matrix, so the stock mode=json payload parses).
      const de = await catalog(page, "de");
      // Canary: the toolbar matrix the slice builds on.
      expect(de["perc.ui.editor@Bold"], "Bold [de]").toBeTruthy();
      expectTranslated(de, BADGE_KEY, "More");
      expectTranslated(de, BADGE_LABEL_KEY, "More link marker");
      // Locale-invariant identifiers render identically everywhere.
      expect(de["perc.ui.editor@https://…"]).toBe("https://…");
      expect(de["perc.ui.editor@/Sites/…"]).toBe("/Sites/…");
      expect(de["perc.ui.editor@/Assets/…"]).toBe("/Assets/…");

      // Full-prefix fr (strict): tmx.jsp mode=json escaped apostrophes as
      // \' (valid JS, invalid JSON) before the #7955/#7958 fix, so the full
      // editor prefix did not parse in apostrophe locales. The fix ships
      // strict-JSON escaping — response.json() parsing the FULL prefix here
      // is the end-to-end proof, with the back-fill keys asserted translated.
      const fr = await catalogStrict(page, "fr");
      // Canary: the toolbar matrix the slice builds on, full prefix.
      expect(fr["perc.ui.editor@Bold"], "Bold [fr]").toBeTruthy();
      expectTranslated(fr, BADGE_KEY, "More");
      expectTranslated(fr, BADGE_LABEL_KEY, "More link marker");
    },
  );

  test(
    "above-floor locale serves translated badge chrome",
    {
      tag: ["@editor", "@html", "@tiptap", "@i18n"],
    },
    async ({ page }) => {
      const messages = await catalog(page, "hi", "perc.ui.editor@More");
      expectTranslated(messages, BADGE_KEY, "More");
      expectTranslated(messages, BADGE_LABEL_KEY, "More link marker");
    },
  );

  test(
    "editor host boots cleanly on the refreshed catalog",
    {
      tag: ["@editor", "@html", "@tiptap", "@i18n"],
    },
    async ({ page }) => {
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("console", (msg) => {
        if (msg.type() !== "error") {
          return;
        }
        const text = msg.text();
        if (/Failed to load resource/.test(text)) {
          return;
        }
        pageErrors.push(text);
      });
      // Real cell catalog (no tmx.jsp stub): the TMX refresh must not break
      // the host. English session renders the English badge.
      await stubEditorApisLiveCatalog(page);
      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const toolbar = page.locator('[data-testid="editor-tiptap-toolbar-text"]');
      await expect(toolbar).toBeVisible();
      const badge = page.locator('span[class*="perc-more-link-edit"]');
      await expect(badge).toContainText("More");
      await expect(badge).toHaveAttribute("aria-label", "More link marker");
      await page.screenshot({
        path: "test-results/live-proof-7949-tiptap-residual-i18n.png",
      });
      expect(pageErrors, pageErrors.join(" | ")).toEqual([]);
    },
  );
});
