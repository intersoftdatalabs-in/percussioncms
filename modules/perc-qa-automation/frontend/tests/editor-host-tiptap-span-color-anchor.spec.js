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
 * React Content Editor TipTap styled-span + bookmark slice (#8397, parent #4530).
 *
 * <p>Proves the rich-text parity gaps closed here: stored styled
 * {@code <span>} runs (text color, safe class) and an empty
 * {@code <a name>} bookmark survive load; the toolbar text/highlight
 * color pickers author one combined styled span; the Bookmark dialog
 * wraps a selection and inserts an empty anchor at a caret; and every
 * construct persists through the fields PUT and the post-save reload
 * with zero drift.</p>
 *
 * <p>Tags: {@code @explorer-content-editor} {@code @editor} {@code @html} {@code @tiptap}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/editor-host-tiptap-span-color-anchor.spec.js}</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");
const { proofScreenshot } = require("./helpers/proof-shot");
const {
  TEST_IDS,
  editorSpaUrl,
  isItemFieldsPutUrl,
} = require("./helpers/editor-host-html-fields");

const SEEDED_HTML =
  "<p>Pick a color</p>" +
  '<p>Top <a name="section-1" id="section-1"></a>Middle ' +
  '<span class="note" style="color: rgb(255, 0, 0);">Red note</span></p>';

const FIELDS = {
  ItemEditorFields: {
    contentId: "42",
    contentType: "percRichText",
    name: "Intro",
    checkoutUser: "admin",
    revision: 2,
    fields: [
      { name: "sys_title", value: "Intro" },
      { name: "text", value: SEEDED_HTML },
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

async function stubEditorApis(page, { onPut } = {}) {
  const state = { current: FIELDS };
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
  await page.route("**/services/itemmanagement/item/fields/**", async (route) => {
    if (route.request().method() === "PUT") {
      if (typeof onPut === "function") {
        onPut(route.request());
      }
      try {
        const sent = JSON.parse(route.request().postData() || "{}");
        const payload = sent.ItemEditorFields || sent;
        state.current = {
          ItemEditorFields: { ...payload, revision: 3 },
        };
      } catch {
        state.current = FIELDS;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(state.current),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(state.current),
    });
  });
}

test.describe("React Content Editor TipTap span color + bookmark slice", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
  });

  function watchErrors(page) {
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
    return pageErrors;
  }

  function savedText(putReq) {
    const body = JSON.parse(putReq.postData() || "{}");
    const payload = body.ItemEditorFields || body;
    const text = (payload.fields || []).find((f) => f.name === "text");
    return (text && text.value) || "";
  }

  test(
    "styled span and bookmarks round-trip; color pickers and bookmark dialog author them",
    { tag: ["@explorer-content-editor", "@editor", "@html", "@tiptap"] },
    async ({ page }) => {
      const puts = [];
      const pageErrors = watchErrors(page);
      await stubEditorApis(page, {
        onPut: (req) => puts.push(req),
      });

      await page.goto(editorSpaUrl(BASE_URL, "contentId=42&mode=edit"));
      await expect(page.locator(`[data-testid="${TEST_IDS.host}"]`)).toBeVisible({
        timeout: 20_000,
      });
      const editable = page.locator(`[data-testid="${TEST_IDS.fieldText}"]`);

      // Stored constructs survive load: the classed red span and the
      // empty section-1 bookmark render in the editor surface.
      await expect(editable.locator('span.note')).toContainText("Red note");
      await expect(editable.locator('a[name="section-1"]')).toHaveCount(1);

      // Select the first paragraph's text and apply text + highlight color:
      // both land on ONE combined styled span. The pickers are driven the
      // way a completed native color-picker choice behaves (native value
      // setter + input/change dispatch, WITHOUT focusing the input):
      // fill() focuses first and steals the editor selection, and a plain
      // el.value assignment is swallowed by React's value tracker.
      const setPicker = async (testId, value) => {
        await page.locator(`[data-testid="${testId}"]`).evaluate((el, v) => {
          const setter = Object.getOwnPropertyDescriptor(
            window.HTMLInputElement.prototype,
            "value",
          )?.set;
          const set = setter ? (x) => setter.call(el, x) : (x) => { el.value = x; };
          const fire = () => {
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          };
          if (el.value === v) {
            // React's value tracker compares against the previous value and
            // swallows a same-value change event (the highlight picker's
            // defaultValue is already #ffff00), so move through a distinct
            // value first to guarantee onChange fires.
            set("#010203");
            fire();
          }
          set(v);
          fire();
        }, value);
      };
      // Color serialization differs per engine (jsdom rewrites hex to rgb(),
      // Chromium cssText can emit rgb()/named spellings), so assertions
      // normalize the declaration's color to an rgb triple before comparing.
      const NAMED_COLORS = {
        aqua: [0, 255, 255],
        black: [0, 0, 0],
        blue: [0, 0, 255],
        cyan: [0, 255, 255],
        fuchsia: [255, 0, 255],
        green: [0, 128, 0],
        lime: [0, 255, 0],
        magenta: [255, 0, 255],
        maroon: [128, 0, 0],
        navy: [0, 0, 128],
        olive: [128, 128, 0],
        orange: [255, 165, 0],
        purple: [128, 0, 128],
        red: [255, 0, 0],
        silver: [192, 192, 192],
        teal: [0, 128, 128],
        white: [255, 255, 255],
        yellow: [255, 255, 0],
      };
      const normalizeColor = (raw) => {
        const value = String(raw || "").trim().toLowerCase();
        if (NAMED_COLORS[value]) {
          return NAMED_COLORS[value].join(",");
        }
        const hex = /^#([0-9a-f]{3,8})$/.exec(value);
        if (hex) {
          let digits = hex[1];
          if (digits.length === 3 || digits.length === 4) {
            digits = digits
              .slice(0, 3)
              .split("")
              .map((c) => c + c)
              .join("");
          } else if (digits.length === 6 || digits.length === 8) {
            digits = digits.slice(0, 6);
          } else {
            return null;
          }
          return [0, 2, 4]
            .map((i) => parseInt(digits.slice(i, i + 2), 16))
            .join(",");
        }
        const rgb = /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*[0-9.]+%?)?\s*\)$/.exec(
          value,
        );
        if (rgb) {
          const channels = rgb.slice(1, 4).map((part) => {
            const n = parseFloat(part);
            return Math.round(
              part.endsWith("%") ? (n / 100) * 255 : n,
            );
          });
          if (channels.every((c) => Number.isFinite(c) && c >= 0 && c <= 255)) {
            return channels.join(",");
          }
        }
        return null;
      };
      const styleDeclarations = (source) => {
        const text = String(source || "");
        const maps = [];
        const styleAttrs = /style\s*=\s*["']([^"']*)["']/gi;
        let match;
        while ((match = styleAttrs.exec(text)) !== null) {
          maps.push(match[1]);
        }
        if (maps.length === 0) {
          maps.push(text);
        }
        return maps.map((style) => {
          const decls = {};
          for (const part of style.split(";")) {
            const colon = part.indexOf(":");
            if (colon > 0) {
              decls[part.slice(0, colon).trim().toLowerCase()] =
                part.slice(colon + 1).trim();
            }
          }
          return decls;
        });
      };
      const hasStyleColor = (source, property, expected) => {
        const want = normalizeColor(expected);
        if (!want) {
          return false;
        }
        return styleDeclarations(source).some(
          (decls) =>
            Object.prototype.hasOwnProperty.call(decls, property) &&
            normalizeColor(decls[property]) === want,
        );
      };
      // Browsers dispatch selectionchange asynchronously after a selection
      // change; ProseMirror mirrors it into editor state in that task. Force
      // the flush once the DOM selection is in place so the picker's
      // onChange command never reads a stale collapsed selection.
      const syncEditorSelection = async () => {
        await page.evaluate(() => {
          document.dispatchEvent(new Event("selectionchange"));
        });
        await page.evaluate(
          () => new Promise((resolve) => setTimeout(resolve, 0)),
        );
      };
      await editable.locator("text=Pick a color").click();
      await page.keyboard.press("Home");
      await page.keyboard.press("Shift+End");
      await expect
        .poll(() =>
          page.evaluate(() => window.getSelection()?.toString() || ""),
        )
        .toContain("Pick a color");
      await syncEditorSelection();
      await setPicker("tiptap-text-color-text", "#00ff00");
      const styled = editable.locator("span", { hasText: "Pick a color" });
      await expect(styled).toBeVisible();
      expect(
        hasStyleColor(
          await styled.first().getAttribute("style"),
          "color",
          "#00ff00",
        ),
      ).toBe(true);
      await setPicker("tiptap-highlight-color-text", "#ffff00");
      const highlightStyle = (await styled.first().getAttribute("style")) || "";
      expect(hasStyleColor(highlightStyle, "background-color", "#ffff00")).toBe(
        true,
      );
      expect(hasStyleColor(highlightStyle, "color", "#00ff00")).toBe(true);
      await expect(
        editable.locator("span", { hasText: "Pick a color" }),
      ).toHaveCount(1);

      // Bookmark dialog wraps the current selection.
      await page.locator('[data-testid="tiptap-bookmark-text"]').click();
      const anchorInput = page.locator('[data-testid="tiptap-anchor-name-text"]');
      await expect(anchorInput).toBeVisible();
      await anchorInput.fill("picked-color");
      await page.locator('[data-testid="tiptap-anchor-apply-text"]').click();
      await expect(
        editable.locator('a[name="picked-color"]', { hasText: "Pick a color" }),
      ).toBeVisible();

      // Empty-caret bookmark at the end of the second paragraph.
      await editable.locator("text=Red note").click();
      await page.keyboard.press("End");
      await expect
        .poll(() =>
          page.evaluate(() => {
            const sel = window.getSelection();
            return Boolean(sel && sel.isCollapsed);
          }),
        )
        .toBe(true);
      await syncEditorSelection();
      await page.locator('[data-testid="tiptap-bookmark-text"]').click();
      await page
        .locator('[data-testid="tiptap-anchor-name-text"]')
        .fill("end-mark");
      await page.locator('[data-testid="tiptap-anchor-apply-text"]').click();
      await expect(editable.locator('a[name="end-mark"]')).toHaveCount(1);

      // #8458: the empty-bookmark ⚓ badge tracks content live, driven
      // here in the delete direction (#8496): a caret cannot reliably
      // be placed inside a zero-width empty anchor from outside (arrow
      // keys step over it, and the badge is a node-view sibling), so
      // start from a bookmark that already holds text the caret can
      // enter, then delete that text. Wrap the seeded "Top" run (the
      // save assertions below never check this run), rename it through
      // the Bookmark dialog with the caret inside (the prefill + live
      // name sync prove the node-view update() rename path), then:
      // delete "Top" -> anchor empty, badge appears live; undo ->
      // text restored inside the anchor, badge hides live again (see
      // the hide-direction note below). The seeded text ends restored
      // inside the renamed bookmark for the save tail.
      const endMarkBadge = editable.locator(
        '.perc-anchor-edit:has(a[name="end-mark"]) span[aria-hidden="true"]',
      );
      await expect(endMarkBadge).toHaveCount(1);
      await editable.locator("text=Red note").click();
      await page.keyboard.press("Home");
      for (let i = 0; i < 3; i += 1) {
        await page.keyboard.press("Shift+ArrowRight");
      }
      await expect
        .poll(() =>
          page.evaluate(() => window.getSelection()?.toString() || ""),
        )
        .toBe("Top");
      await syncEditorSelection();
      await page.locator('[data-testid="tiptap-bookmark-text"]').click();
      await expect(anchorInput).toBeVisible();
      await anchorInput.fill("top-mark");
      await page.locator('[data-testid="tiptap-anchor-apply-text"]').click();
      const topMark = editable.locator('a[name="top-mark"]', {
        hasText: "Top",
      });
      await expect(topMark).toBeVisible();
      const topMarkBadge = editable.locator(
        '.perc-anchor-edit:has(a[name="top-mark"]) span[aria-hidden="true"]',
      );
      await expect(topMarkBadge).toHaveCount(0);

      // Rename with the caret inside the bookmark: the dialog prefills
      // the current name and the anchor's name/id attributes sync live.
      await topMark.click();
      await syncEditorSelection();
      await page.locator('[data-testid="tiptap-bookmark-text"]').click();
      await expect(anchorInput).toBeVisible();
      await expect(anchorInput).toHaveValue("top-mark");
      await anchorInput.fill("top-mark-live");
      await page.locator('[data-testid="tiptap-anchor-apply-text"]').click();
      await expect(
        editable.locator('a[name="top-mark-live"]', { hasText: "Top" }),
      ).toBeVisible();
      await expect(editable.locator('a[name="top-mark"]')).toHaveCount(0);
      const topMarkLiveBadge = editable.locator(
        '.perc-anchor-edit:has(a[name="top-mark-live"]) span[aria-hidden="true"]',
      );
      await expect(topMarkLiveBadge).toHaveCount(0);

      // Delete direction: double-click selects the bookmarked word with
      // the selection inside the anchor; deleting it empties the anchor
      // in place, so the badge must appear without a re-render. Pause
      // past ProseMirror's history newGroupDelay (500ms) first so the
      // delete is its own undo event; otherwise the wrap/rename dialog
      // transactions are grouped with it and the undo below rolls the
      // bookmark wrap back instead of restoring the deleted text.
      await page.waitForTimeout(700);
      await editable.locator('a[name="top-mark-live"]').dblclick();
      await expect
        .poll(() =>
          page.evaluate(() => window.getSelection()?.toString() || ""),
        )
        .toBe("Top");
      await syncEditorSelection();
      await page.keyboard.press("Backspace");
      await expect(topMarkLiveBadge).toHaveCount(1);
      await expect
        .poll(() =>
          editable.locator('a[name="top-mark-live"]').textContent(),
        )
        .toBe("");
      // Hide direction: typing into the zero-width anchor cannot be
      // driven by keyboard in Chromium — every caret route (badge
      // click, a DOM caret placed inside the empty contentDOM, arrow
      // keys) lands outside the anchor: ProseMirror maps the
      // empty-anchor boundary caret to the before-node position and
      // arrow keys gap-step over the node, and before the badge was
      // made contenteditable=false the typed character even leaked
      // into the badge span itself (live probe dumps; fix in
      // tiptapPercussionNodes.ts). The badge hide is therefore proven
      // live through the same node-view update() path by undo: Ctrl+Z
      // restores the deleted text inside the anchor as a content
      // transaction, and the badge must hide without a re-render.
      // Typing at an inside selection is covered by the Vitest
      // regression in tiptapTextStyle.test.tsx (#8458).
      await page.keyboard.press("ControlOrMeta+z");
      await expect(topMarkLiveBadge).toHaveCount(0);
      await expect(
        editable.locator('a[name="top-mark-live"]', { hasText: "Top" }),
      ).toBeVisible();
      await proofScreenshot(editable, "issue-8397-span-color-anchor.png");

      // Save: every construct persists through the fields PUT.
      await page.locator(`[data-testid="${TEST_IDS.save}"]`).click();
      await expect.poll(() => puts.length).toBeGreaterThan(0);
      const putReq = puts.find((r) => isItemFieldsPutUrl(r.url()));
      expect(putReq).toBeTruthy();
      const saved = savedText(putReq);
      expect(hasStyleColor(saved, "color", "#00ff00")).toBe(true);
      expect(hasStyleColor(saved, "background-color", "#ffff00")).toBe(true);
      expect(saved).toContain('name="picked-color"');
      expect(saved).toContain('name="end-mark"');
      expect(saved).toContain('name="section-1"');
      expect(saved).toContain('class="note"');
      await expect(page.getByText(/^Saved$/)).toBeVisible();

      // Post-save reload (stateful stub echoes the PUT): the authored
      // styling and bookmarks survive the full round-trip.
      await expect(editable.locator('a[name="picked-color"]')).toBeVisible();
      await expect(editable.locator('a[name="end-mark"]')).toHaveCount(1);
      await expect(editable.locator('a[name="section-1"]')).toHaveCount(1);
      await expect(editable.locator("span.note")).toContainText("Red note");

      expect(pageErrors, `console/page errors: ${pageErrors.join(" | ")}`).toEqual(
        [],
      );
      await expectNoSeriousA11yViolations(page, {
        scope: `[data-testid="${TEST_IDS.host}"]`,
        // The spec intentionally authors arbitrary low-contrast text/highlight
        // colors and seeds a red note; color-contrast applies to the content
        // the user styles, not the editor chrome under test.
        exclude: [`[data-testid="${TEST_IDS.fieldText}"]`],
      });
    },
  );
});
