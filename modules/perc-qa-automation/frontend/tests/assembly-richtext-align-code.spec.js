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
 * Assembly host — rich-text alignment, indent/outdent, inline code, and
 * code block controls (#9914, parent #8960; TipTap parity for the inline
 * overlay).
 *
 * <p>Tags: {@code @assembly-richtext-align-code} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-richtext-align-code.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const OLD_HTML = "<p>About the site</p>";

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

function fieldsBody(html) {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    fields: [
      { name: "displaytitle", value: "Welcome" },
      { name: "description", value: html },
    ],
  };
}

function previewHtml(html) {
  return `<!DOCTYPE html><html><body>
    <h1 data-perc-field="displaytitle">Welcome</h1>
    <div class="PsAaField" id='[3,42,7,0,0,0,0,1,0,0,0,"description",42,"Body",0]'>${html}</div>
  </body></html>`;
}

/**
 * Hermetic assembly host routes (mirrors assembly-richtext-toolbar.spec.js):
 * item 42 fields are stubbed so the save/reload round-trip is driven by the
 * captured PUT body, not live-cell item state.
 *
 * @param {import("@playwright/test").Page} page
 * @param {{ html?: { current: string } }} options
 */
async function installAssemblyRoutes(page, options) {
  const htmlState = options.html || { current: OLD_HTML };
  const puts = [];
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            type: "MENUITEM",
          },
        ],
      }),
    });
  });
  await page.route("**/services/assembly/preview-location**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
    });
  });
  await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
    });
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/rest/pages/*/layout-style-overrides**", async (route) => {
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "not a page" }),
    });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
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
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      puts.push(route.request().postData() || "");
      try {
        const parsed = JSON.parse(route.request().postData() || "{}");
        const rows = parsed.fields || parsed.Fields || [];
        const description = rows.find((row) => (row.name || row.Name) === "description");
        if (description) {
          htmlState.current = String(description.value ?? description.Value ?? htmlState.current);
        }
      } catch {
        // Keep the previous HTML when the body cannot be read.
      }
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsBody(htmlState.current)),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          {
            name: "description",
            label: "Body",
            control: "sys_default_richtext_editor",
          },
        ],
      }),
    });
  });
  await page.route("**/assembler/render**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: previewHtml(htmlState.current),
    });
  });
  return puts;
}

function watchNoise(page) {
  const blocked = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("request", (req) => {
    const u = req.url();
    if (
      u.includes("sys_cxItemAssembly") ||
      u.includes("itemassembly.html") ||
      u.includes("variantlistwithslots.html") ||
      u.includes("checkoutedit.xml") ||
      u.includes("contenteditorurls.html") ||
      u.includes("sys_ceSupport") ||
      u.includes("sys_cxSupport/")
    ) {
      blocked.push(u);
    }
  });
  return { blocked, consoleErrors };
}

function assertQuiet(blocked, consoleErrors) {
  expect(blocked, `leftover AA/CE HTML must not be requested: ${blocked.join(" ")}`).toEqual([]);
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

/** Open the assembly host on the stubbed item and focus the Body region. */
async function openToolbar(page) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
  const body = frame.locator('[data-testid="assembly-inline-field-description"]');
  await expect(body).toBeVisible({ timeout: 20_000 });
  await body.locator("p").click();
  const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
  await expect(toolbar).toBeVisible({ timeout: 10_000 });
  return { frame, body, toolbar };
}

/** Save fields, assert the saved notice, and return the stubbed PUT bodies. */
async function saveFields(page, puts) {
  await page.locator('[data-testid="assembly-field-save"]').click();
  await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(/saved/i, {
    timeout: 10_000,
  });
  expect(puts.length).toBeGreaterThan(0);
  return puts;
}

/** Reload the host and read back the Body region markup. */
async function reloadBodyHtml(page) {
  await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
  await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
    timeout: 20_000,
  });
  const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
  const body = frame.locator('[data-testid="assembly-inline-field-description"]');
  await expect(body).toBeVisible({ timeout: 20_000 });
  return body;
}

test.describe("assembly rich-text alignment, indent/code (#9914)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "Align center marks the block, reports pressed, and persists through Save (#9914)",
    { tag: ["@assembly-richtext-align-code", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const center = page.locator('[data-testid="assembly-rich-align-center"]');
      await expect(center).toHaveAttribute("aria-pressed", "false");
      await center.click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("text-align: center");
      await expect(center).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator('[data-testid="assembly-rich-align-left"]'),
      ).toHaveAttribute("aria-pressed", "false");
      expect(puts, "alignment without Save must not write").toEqual([]);

      // C5 Live Proof (#9914): capture the passing surface with the center
      // alignment pressed. Committed copy:
      // docs/ai-generated/proofs/issue-9914-richtext-align-code.png
      await page.screenshot({
        path: "test-results/live-proof-9914-richtext-align-code.png",
        fullPage: true,
      });

      await saveFields(page, puts);
      expect(puts.some((bodyText) => bodyText.includes("text-align: center"))).toBeTruthy();

      // Reload keeps the alignment style verbatim.
      const reloaded = await reloadBodyHtml(page);
      await expect
        .poll(async () => reloaded.evaluate((el) => el.innerHTML))
        .toContain("text-align: center");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "Indent nests a list item and Outdent lifts it back (#9914)",
    { tag: ["@assembly-richtext-align-code", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: "<ul><li>one</li><li>two</li><li>three</li></ul>" };
      const puts = await installAssemblyRoutes(page, { html });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const body = frame.locator('[data-testid="assembly-inline-field-description"]');
      await expect(body).toBeVisible({ timeout: 20_000 });
      await body.locator("li").filter({ hasText: "two" }).click();
      const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
      await expect(toolbar).toBeVisible({ timeout: 10_000 });

      await page.locator('[data-testid="assembly-rich-indent"]').click();
      await expect
        .poll(async () =>
          body.evaluate((el) => el.querySelector("li ul > li")?.textContent ?? ""),
        )
        .toBe("two");

      await page.locator('[data-testid="assembly-rich-outdent"]').click();
      await expect
        .poll(async () =>
          body.evaluate((el) => el.querySelector("li ul") === null),
        )
        .toBe(true);
      await expect
        .poll(async () =>
          body.evaluate((el) =>
            [...el.querySelectorAll(":scope > ul > li")].map((item) => item.textContent),
          ),
        )
        .toEqual(["one", "two", "three"]);
      expect(puts, "indent/outdent without Save must not write").toEqual([]);
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "Indent pads a plain block and persists through Save (#9914)",
    { tag: ["@assembly-richtext-align-code", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      await page.locator('[data-testid="assembly-rich-indent"]').click();
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML))
        .toContain("padding-inline-start: 40px");
      expect(puts, "indent without Save must not write").toEqual([]);

      await saveFields(page, puts);
      expect(
        puts.some((bodyText) => bodyText.includes("padding-inline-start: 40px")),
      ).toBeTruthy();

      const reloaded = await reloadBodyHtml(page);
      await expect
        .poll(async () => reloaded.evaluate((el) => el.innerHTML))
        .toContain("padding-inline-start: 40px");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "Inline code wraps the selection and persists through Save (#9914)",
    { tag: ["@assembly-richtext-align-code", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      // Select the leading "About" word inside the paragraph.
      await body.evaluate((el) => {
        const text = el.querySelector("p").firstChild;
        const range = el.ownerDocument.createRange();
        range.setStart(text, 0);
        range.setEnd(text, 5);
        const selection = el.ownerDocument.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      });

      const inlineCode = page.locator('[data-testid="assembly-rich-code-inline"]');
      await expect(inlineCode).toHaveAttribute("aria-pressed", "false");
      await inlineCode.click();
      await expect
        .poll(async () =>
          body.evaluate((el) => el.querySelector("p code")?.textContent ?? ""),
        )
        .toBe("About");
      await expect(inlineCode).toHaveAttribute("aria-pressed", "true");
      expect(puts, "inline code without Save must not write").toEqual([]);

      await saveFields(page, puts);
      expect(puts.some((bodyText) => bodyText.includes("<code>About</code>"))).toBeTruthy();

      const reloaded = await reloadBodyHtml(page);
      await expect
        .poll(async () => reloaded.evaluate((el) => el.querySelector("code")?.textContent ?? ""))
        .toBe("About");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "Code block converts the paragraph, persists, and unwraps after reload (#9914)",
    { tag: ["@assembly-richtext-align-code", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      const { body } = await openToolbar(page);

      const codeBlock = page.locator('[data-testid="assembly-rich-code-block"]');
      await expect(codeBlock).toHaveAttribute("aria-pressed", "false");
      await codeBlock.click();
      await expect
        .poll(async () =>
          body.evaluate((el) => el.querySelector("pre > code")?.textContent ?? ""),
        )
        .toBe("About the site");
      await expect(codeBlock).toHaveAttribute("aria-pressed", "true");
      expect(puts, "code block without Save must not write").toEqual([]);

      await saveFields(page, puts);
      expect(puts.some((bodyText) => bodyText.includes("<pre><code>"))).toBeTruthy();

      // Reload keeps the code block; toggling again unwraps it to text.
      const reloaded = await reloadBodyHtml(page);
      await expect
        .poll(async () =>
          reloaded.evaluate((el) => el.querySelector("pre > code")?.textContent ?? ""),
        )
        .toBe("About the site");
      await reloaded.locator("pre").click();
      const toolbar = page.locator('[data-testid="assembly-rich-toolbar"]');
      await expect(toolbar).toBeVisible({ timeout: 10_000 });
      await expect(codeBlock).toHaveAttribute("aria-pressed", "true");
      await codeBlock.click();
      await expect
        .poll(async () => reloaded.evaluate((el) => el.querySelector("pre") === null))
        .toBe(true);
      await expect
        .poll(async () => reloaded.evaluate((el) => el.textContent?.trim() ?? ""))
        .toBe("About the site");
      assertQuiet(blocked, consoleErrors);
    },
  );
});
