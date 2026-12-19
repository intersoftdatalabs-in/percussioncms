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
 * importTemplate.jsp reflected-XSS fix (issue #8541).
 *
 * <p>Tags: {@code @classic-ui} {@code @ui}</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/classic-import-template-xss.spec.js}</p>
 *
 * <p>Covers the {@code <%=message%>} reflected XSS: the classic
 * importTemplate host (kept alive as the common_js.jsp Playwright host
 * until #8077) now HTML-escapes the reflected {@code message} request
 * parameter with {@code StringEscapeUtils.escapeHtml4}. A script payload
 * in the query string must render as inert text inside
 * {@code #per-import-message} — never as a live script element.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const XSS_MARKER = "xss-8541";

test.describe("importTemplate.jsp reflected message XSS escape (issue #8541)", () => {
  test(
    "script payload in message renders as inert text, not a script element @ui",
    { tag: ["@classic-ui", "@ui"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const pageErrors = [];
      page.on("pageerror", (err) => {
        if (String((err && err.stack) || err).includes(XSS_MARKER)) {
          pageErrors.push(String(err));
        }
      });

      await loginAsAdmin(page);

      // The payload sets the very flag asserted below, so the execution
      // check is not vacuous: if the script ever runs, the flag flips.
      const payload = `<script>window.__xss8541_fired=true;/*${XSS_MARKER}*/</script>`;
      const query = new URLSearchParams({
        status: "PERC_ERROR",
        message: payload,
      });
      await page.goto(`${BASE_URL}/Rhythmyx/cm/app/importTemplate.jsp?${query}`, {
        waitUntil: "networkidle",
      });

      const box = page.locator("#per-import-message");
      await expect(box).toBeVisible();
      // The payload is present as literal text (escaped), so the user still
      // sees the message that was reported...
      await expect(box).toContainText("<script>");
      await expect(box).toContainText(XSS_MARKER);
      // ...but no script element was injected into the message box, and the
      // payload never executed.
      const probe = await page.evaluate(() => {
        const el = document.getElementById("per-import-message");
        return {
          messageScripts: el.querySelectorAll("script").length,
          text: el.textContent,
          alertFired: Boolean(window.__xss8541_fired),
        };
      });
      expect(probe.messageScripts, "script element injected via message").toBe(0);
      expect(probe.text).toContain(payload);
      expect(probe.alertFired, "XSS payload executed").toBe(false);
      expect(
        pageErrors,
        `XSS payload page errors:\n${pageErrors.join("\n")}`,
      ).toEqual([]);
    },
  );
});
