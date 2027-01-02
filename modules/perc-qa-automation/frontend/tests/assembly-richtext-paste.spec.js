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
 * Assembly host — paste into an inline HTML region is cleaned before it
 * persists (#9913, parent #8960).
 *
 * <p>Tags: {@code @assembly-richtext-paste} {@code @explorer-active-assembly}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-richtext-paste.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const OLD_HTML = "<p>About the site</p>";

// Word/Office-flavoured clipboard HTML plus an unsafe payload: Office
// namespaces and mso-* metadata must be stripped, list paragraphs must
// rebuild into a real list, the table/link must survive, and the script,
// handler, and javascript: address must never reach the stored value.
const WORD_PASTE_HTML =
  `<html xmlns:o="urn:schemas-microsoft-com:office:office" ` +
  `xmlns:w="urn:schemas-microsoft-com:office:word"><head>` +
  `<style><!-- p.MsoNormal { mso-style-name: Normal; } --></style></head><body>` +
  `<p class="MsoNormal" style="mso-margin-top-alt: 0cm;"><b>Quarterly</b> results<o:p></o:p></p>` +
  `<p class="MsoNormal">See <a href="https://example.com/report">the report</a>` +
  ` and <a href="javascript:alert(4)">this bad link</a><o:p></o:p></p>` +
  `<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1;">` +
  `<span style="font-family:Symbol;">·</span> First point<o:p></o:p></p>` +
  `<p class="MsoListParagraph"><span>·</span> Second point<o:p></o:p></p>` +
  `<table class="MsoTable"><tbody><tr><th>Head</th><td>Cell</td></tr></tbody></table>` +
  `<p onclick="alert(1)">Clickable text</p>` +
  `<script>alert(2)<\/script>` +
  `<img src="x" onerror="alert(3)">` +
  `</body></html>`;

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
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }) });
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  // Incidental page-overrides probe for fixture item 42: 404 (filtered by
  // the console guard) instead of depending on live-cell item state.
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
          { name: "description", label: "Body", control: "sys_default_richtext_editor" },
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

/**
 * Dispatch a paste carrying the given clipboard flavours at the end of
 * the inline HTML region, inside the preview frame realm. The synthetic
 * event reaches the region's own paste listener exactly as a browser
 * paste would, without depending on OS clipboard permissions.
 */
async function dispatchPaste(frame, payload) {
  const body = frame.locator('[data-testid="assembly-inline-field-description"]');
  await body.evaluate(
    (el, flavours) => {
      el.focus();
      const doc = el.ownerDocument;
      const range = doc.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const transfer = new DataTransfer();
      for (const [format, value] of Object.entries(flavours)) {
        transfer.setData(format, value);
      }
      let event = null;
      try {
        event = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: transfer,
        });
      } catch {
        event = null;
      }
      if (event == null || event.clipboardData !== transfer) {
        event = new Event("paste", { bubbles: true, cancelable: true });
        Object.defineProperty(event, "clipboardData", { value: transfer });
      }
      el.dispatchEvent(event);
    },
    payload,
  );
  return body;
}

test.describe("assembly inline rich-text paste (#9913)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  test(
    "Word/Office paste is cleaned, saved, and still clean after reload",
    { tag: ["@assembly-richtext-paste", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      const puts = await installAssemblyRoutes(page, { html });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect(
        frame.locator('[data-testid="assembly-inline-field-description"]'),
      ).toBeVisible({ timeout: 15_000 });

      const body = await dispatchPaste(frame, {
        "text/html": WORD_PASTE_HTML,
        "text/plain": "Quarterly results (plain rendition)",
      });
      await expect
        .poll(async () => body.evaluate((el) => el.innerHTML), { timeout: 10_000 })
        .toContain("First point");
      const pasted = await body.evaluate((el) => el.innerHTML);
      expect(pasted).toContain("<b>Quarterly</b>");
      expect(pasted).toContain('href="https://example.com/report"');
      expect(pasted).toContain("the report");
      expect(pasted).toContain("<li>First point</li>");
      expect(pasted).toContain("<li>Second point</li>");
      expect(pasted).toContain("<th>Head</th>");
      expect(pasted).toContain("Clickable text");
      expect(pasted).toContain("this bad link");
      expect(pasted).not.toContain("mso-");
      expect(pasted).not.toContain("MsoNormal");
      expect(pasted).not.toContain("o:p");
      expect(pasted).not.toContain("<script");
      expect(pasted).not.toContain("onclick");
      expect(pasted).not.toContain("onerror");
      expect(pasted).not.toContain("javascript:");
      expect(pasted).not.toContain("Quarterly results (plain rendition)");

      // C5 proof capture: the cleaned paste sitting in the inline region.
      const proofPath = path.join(
        __dirname,
        "..",
        "..",
        "..",
        "..",
        "docs",
        "ai-generated",
        "proofs",
        "issue-9913-assembly-paste.png",
      );
      fs.mkdirSync(path.dirname(proofPath), { recursive: true });
      await page.screenshot({ path: proofPath });

      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );
      expect(puts.length).toBeGreaterThan(0);
      const savedPut = puts[puts.length - 1];
      expect(savedPut).toContain("First point");
      expect(savedPut).not.toContain("mso-");
      expect(savedPut).not.toContain("javascript:");
      expect(savedPut).not.toContain("<script");

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const reloaded = page.frameLocator('[data-testid="assembly-preview-frame"]');
      const reloadedBody = reloaded.locator(
        '[data-testid="assembly-inline-field-description"]',
      );
      await expect(reloadedBody).toBeVisible({ timeout: 15_000 });
      await expect
        .poll(async () => reloadedBody.evaluate((el) => el.innerHTML), {
          timeout: 10_000,
        })
        .toContain("<li>First point</li>");
      const afterReload = await reloadedBody.evaluate((el) => el.innerHTML);
      expect(afterReload).not.toContain("mso-");
      expect(afterReload).not.toContain("javascript:");
      assertQuiet(blocked, consoleErrors);
    },
  );

  test(
    "plain-text paste inserts literal text with line breaks",
    { tag: ["@assembly-richtext-paste", "@explorer"] },
    async ({ page }) => {
      const { blocked, consoleErrors } = watchNoise(page);
      const html = { current: OLD_HTML };
      await installAssemblyRoutes(page, { html });
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const frame = page.frameLocator('[data-testid="assembly-preview-frame"]');
      await expect(
        frame.locator('[data-testid="assembly-inline-field-description"]'),
      ).toBeVisible({ timeout: 15_000 });

      const body = await dispatchPaste(frame, {
        "text/plain": "Plain line one\nSecond <line> stays literal",
      });
      await expect
        .poll(async () => body.evaluate((el) => el.textContent || ""), {
          timeout: 10_000,
        })
        .toContain("Second <line> stays literal");
      const info = await body.evaluate((el) => ({
        html: el.innerHTML,
        lineElements: el.querySelectorAll("line").length,
      }));
      expect(info.lineElements).toBe(0);
      // The line break lands as <br> or as a paragraph split depending on
      // where the caret sat (end of the existing <p> here); either way the
      // second line is preserved as literal text, never as an element.
      expect(info.html).toContain("Plain line one");
      expect(
        info.html.includes("<br>") || info.html.includes("</p>Second"),
        `line break preserved (br or paragraph split): ${info.html}`,
      ).toBe(true);
      expect(info.html).toContain("&lt;line&gt;");
      assertQuiet(blocked, consoleErrors);
    },
  );
});
