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
 * Playwright spec: T092d / Edge Cases #7 — cross-frame session + CSRF.
 *
 * <p>Drives two isolated browser contexts against the live H2 QA cell:
 * both log in as Admin and mount the modern Content Explorer
 * ({@code spa.jsp?entry=explorer}). The spec verifies the real server
 * token contract rather than a shape assertion:</p>
 * <ol>
 *   <li>Each context receives a non-empty CSRF token via the
 *       {@code _csrf} meta tag with header name
 *       {@code OWASP-CSRFTOKEN}.</li>
 *   <li>Separate browser sessions get distinct tokens; context A's token
 *       never appears in context B's document (no cross-context
 *       leakage).</li>
 *   <li>A same-origin iframe inside context A shares the parent's
 *       session-bound token across the frame boundary.</li>
 *   <li>A real same-origin POST carrying a stale CSRF header is rejected
 *       by the server ({@code 403 CSRF_OR_ORIGIN_INVALID}), and a reload
 *       of the explorer re-renders a valid non-empty token without
 *       dropping the authenticated session.</li>
 * </ol>
 *
 * <p>Run from <code>modules/perc-qa-automation/frontend</code>:</p>
 * <pre>
 *   npm run test:surface -- --path tests/us8-edge-cases-cross-frame.spec.js
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  isKnownExplorerSitesConsoleNoise,
} = require("./helpers/explorer-sites-list-create");

const EXPLORER_URL = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`;
const EXPLORER_SHELL = '[data-testid="content-explorer-shell"]';

async function readExplorerCsrfToken(page) {
  return page.evaluate(() => {
    const globalToken =
      window.OWASP_CSRFTOKEN && typeof window.OWASP_CSRFTOKEN.token === "string"
        ? window.OWASP_CSRFTOKEN.token
        : "";
    const metaToken = document.querySelector('meta[name="_csrf"]');
    const metaHeader = document.querySelector('meta[name="_csrf_header"]');
    return {
      token: globalToken || (metaToken && metaToken.content) || "",
      headerName:
        (metaHeader && metaHeader.content) || "OWASP-CSRFTOKEN",
    };
  });
}

test.describe("T092d / Edge Cases #7 — cross-frame session + CSRF", () => {
  test("isolated contexts hold distinct non-empty CSRF tokens; iframe shares session token; stale header rejected; reload refreshes cleanly", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    try {
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      const pageErrorsA = [];
      const pageErrorsB = [];
      const consoleErrorsA = [];
      const consoleErrorsB = [];
      pageA.on("pageerror", (err) => pageErrorsA.push(String(err)));
      pageA.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrorsA.push(msg.text());
        }
      });
      pageB.on("pageerror", (err) => pageErrorsB.push(String(err)));
      pageB.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrorsB.push(msg.text());
        }
      });

      await loginAsAdmin(pageA);
      await loginAsAdmin(pageB);
      await pageA.goto(EXPLORER_URL, { waitUntil: "networkidle" });
      await pageB.goto(
        `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}`,
        { waitUntil: "networkidle" },
      );
      await expect(pageA.locator(EXPLORER_SHELL)).toBeVisible({
        timeout: 20_000,
      });
      await expect(pageB.locator(EXPLORER_SHELL)).toBeVisible({
        timeout: 20_000,
      });

      const tokenA = await readExplorerCsrfToken(pageA);
      const tokenB = await readExplorerCsrfToken(pageB);
      expect(
        tokenA.token.length,
        "context A explorer must render a non-empty CSRF token",
      ).toBeGreaterThanOrEqual(16);
      expect(
        tokenB.token.length,
        "context B explorer must render a non-empty CSRF token",
      ).toBeGreaterThanOrEqual(16);
      expect(tokenA.headerName).toBe("OWASP-CSRFTOKEN");
      expect(tokenB.headerName).toBe("OWASP-CSRFTOKEN");
      expect(
        tokenA.token === tokenB.token,
        "isolated browser contexts must use distinct session CSRF tokens",
      ).toBe(false);

      const htmlB = await pageB.content();
      expect(
        htmlB.includes(tokenA.token),
        "context A's CSRF token must not leak into context B's document",
      ).toBe(false);

      // Same-origin frame in context A shares the parent's session token.
      const frameUrl = `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=${Date.now()}&frame=1`;
      await pageA.evaluate((url) => {
        const frame = document.createElement("iframe");
        frame.id = "cs8-cross-frame-probe";
        frame.style.width = "10px";
        frame.style.height = "10px";
        frame.src = url;
        document.body.appendChild(frame);
      }, frameUrl);
      await pageA.waitForFunction(
        () => {
          const frame = document.getElementById("cs8-cross-frame-probe");
          const doc = frame && frame.contentDocument;
          if (!doc || doc.readyState !== "complete") {
            return false;
          }
          const meta = doc.querySelector('meta[name="_csrf"]');
          return !!(meta && meta.content);
        },
        null,
        { timeout: 30_000 },
      );
      const frameToken = await pageA.evaluate(() => {
        const frame = document.getElementById("cs8-cross-frame-probe");
        const doc = frame.contentDocument;
        const meta = doc.querySelector('meta[name="_csrf"]');
        const header = doc.querySelector('meta[name="_csrf_header"]');
        return {
          token: (meta && meta.content) || "",
          headerName: (header && header.content) || "",
        };
      });
      expect(
        frameToken.token.length,
        "iframe explorer must render a non-empty CSRF token",
      ).toBeGreaterThanOrEqual(16);
      expect(frameToken.headerName).toBe("OWASP-CSRFTOKEN");
      expect(
        frameToken.token,
        "same-origin iframe must share its parent's session CSRF token",
      ).toBe(tokenA.token);

      // A real mutating POST with a stale CSRF header is rejected by the
      // server before any state change.
      const staleResponse = await pageA.evaluate(async () => {
        const res = await fetch("/Rhythmyx/auth/cancel", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-Perc-Auth-Csrf": "qa8955-stale-csrf-token",
          },
          body: JSON.stringify({}),
        });
        return { status: res.status, body: await res.text() };
      });
      expect(
        staleResponse.status,
        "stale CSRF header POST must be rejected with 403",
      ).toBe(403);
      expect(staleResponse.body).toContain("CSRF_OR_ORIGIN_INVALID");

      // Reloading the host page re-renders a valid CSRF token and keeps
      // the authenticated explorer mounted (clean token refresh).
      await pageA.reload({ waitUntil: "networkidle" });
      await expect(pageA.locator(EXPLORER_SHELL)).toBeVisible({
        timeout: 20_000,
      });
      const tokenAfterReload = await readExplorerCsrfToken(pageA);
      expect(
        tokenAfterReload.token.length,
        "reloaded explorer must expose a non-empty CSRF token",
      ).toBeGreaterThanOrEqual(16);
      expect(tokenAfterReload.headerName).toBe("OWASP-CSRFTOKEN");

      expect(pageErrorsA, "pageA errors").toEqual([]);
      expect(pageErrorsB, "pageB errors").toEqual([]);
      const unexpectedA = consoleErrorsA.filter(
        (text) => !isKnownExplorerSitesConsoleNoise(text),
      );
      const unexpectedB = consoleErrorsB.filter(
        (text) => !isKnownExplorerSitesConsoleNoise(text),
      );
      expect(
        unexpectedA,
        `pageA console errors: ${unexpectedA.join(" | ")}`,
      ).toEqual([]);
      expect(
        unexpectedB,
        `pageB console errors: ${unexpectedB.join(" | ")}`,
      ).toEqual([]);
    } finally {
      await ctxA.close().catch(() => undefined);
      await ctxB.close().catch(() => undefined);
    }
  });
});
