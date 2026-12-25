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
 * Live CMS-cell LDAP wiring verification (issue #9059, parent #9026).
 *
 * <p>Proves the product's own directory surfaces against the seeded
 * OpenLDAP sidecar — no route stubs (the mocked dialog contract lives
 * in {@code admin-ldap-import.spec.js}, #8679; the raw directory-server
 * probes live in {@code ldap-openldap-integration.spec.js}, #9026):</p>
 *
 * <ul>
 *   <li>{@code GET /services/user/user/external/status} answers
 *       {@code ENABLED} once the cell is wired by
 *       {@code perc-devctl.py qa-ldap-configure};</li>
 *   <li>{@code GET /external/find/{query}} returns the seeded
 *       {@code qa.ldap.user};</li>
 *   <li>{@code POST /user/user/import} imports that directory user
 *       (SUCCESS, or DUPLICATE on a re-run);</li>
 *   <li>the imported directory user logs in to the CMS with its LDAP
 *       password (DirectoryConn provider).</li>
 * </ul>
 *
 * <p>Prereq:</p>
 *
 * <pre>
 * python docker/scripts/perc-devctl.py qa-up --with-openldap
 * python docker/scripts/perc-devctl.py qa-ldap-configure
 * python docker/scripts/perc-devctl.py qa-health
 * TEST_CMS_URL=http://127.0.0.1:&lt;port&gt; QA_LDAP_CMS_CONFIGURED=1 \
 *   npm run test:surface -- --path tests/ldap-cms-cell-integration.spec.js
 * </pre>
 *
 * <p>Skips cleanly by name unless {@code QA_LDAP_CMS_CONFIGURED=1}
 * (printed by the configure helper's banner), so default non-LDAP QA
 * cells and suites are unaffected.</p>
 *
 * <p>Tags: {@code @ldap} {@code @openldap} {@code @ldap-cms}</p>
 */

const { test, expect } = require("@playwright/test");
const { login, loginAsAdmin, BASE_URL } = require("./helpers/auth");

const LDAP_TEST_USER_UID = "qa.ldap.user";
const LDAP_TEST_USER_PASSWORD =
  process.env.LDAP_TEST_USER_PASSWORD || "qa-ldap-user-pass";

const SKIP_NOT_CONFIGURED =
  "needs a CMS cell wired to the OpenLDAP sidecar by " +
  "perc-devctl.py qa-ldap-configure (#9059), with " +
  "QA_LDAP_CMS_CONFIGURED=1 + TEST_CMS_URL exported";

const STATUS_PATH = "/Rhythmyx/services/user/user/external/status";
const FIND_BASE_PATH = "/Rhythmyx/services/user/user/external/find";
const IMPORT_PATH = "/Rhythmyx/services/user/user/import";

/**
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
function ldapCmsConfigured(env = process.env) {
  return String(env.QA_LDAP_CMS_CONFIGURED || "").trim() === "1";
}

/**
 * Extract a status string from the directory-status payload regardless
 * of the exact JSON wrapping ({@code DirectoryServiceStatus.status}).
 * @param {unknown} body
 * @returns {string}
 */
function directoryStatusOf(body) {
  if (body && typeof body === "object") {
    const wrapped = /** @type {Record<string, any>} */ (body)
      .DirectoryServiceStatus;
    if (wrapped && typeof wrapped.status === "string") {
      return wrapped.status;
    }
    const direct = /** @type {Record<string, any>} */ (body).status;
    if (typeof direct === "string") {
      return direct;
    }
  }
  return "";
}

/**
 * Normalize a find/import payload to a flat list of {@code {name, status?}}
 * entries across the known wrappings (bare array, named list members).
 * @param {unknown} body
 * @returns {Array<Record<string, any>>}
 */
function userEntriesOf(body) {
  if (Array.isArray(body)) {
    return body;
  }
  if (body && typeof body === "object") {
    const record = /** @type {Record<string, any>} */ (body);
    for (const key of Object.keys(record)) {
      if (Array.isArray(record[key])) {
        const entries = record[key].filter(
          (entry) => entry && typeof entry === "object" && "name" in entry,
        );
        if (entries.length > 0) {
          return entries;
        }
      }
    }
  }
  return [];
}

test.describe("Live CMS cell LDAP wiring (#9059) @ldap @openldap @ldap-cms", () => {
  test.beforeEach(() => {
    test.skip(!ldapCmsConfigured(), SKIP_NOT_CONFIGURED);
  });

  test(
    "directory status is ENABLED and find returns the seeded user",
    async ({ page }) => {
      test.setTimeout(120_000);
      await loginAsAdmin(page);

      const statusRes = await page.request.get(`${BASE_URL}${STATUS_PATH}`);
      expect(
        statusRes.status(),
        `external/status failed: ${await statusRes.text()}`,
      ).toBe(200);
      expect(directoryStatusOf(await statusRes.json())).toBe("ENABLED");

      // Exact-uid query (the dialog encodes the typed query the same
      // way; wildcards are opt-in via a literal '*', #9059 live proof).
      const findRes = await page.request.get(
        `${BASE_URL}${FIND_BASE_PATH}/${encodeURIComponent(LDAP_TEST_USER_UID)}`,
      );
      expect(
        findRes.status(),
        `external/find failed: ${await findRes.text()}`,
      ).toBe(200);
      const found = userEntriesOf(await findRes.json());
      expect(found.map((entry) => entry.name)).toContain(LDAP_TEST_USER_UID);
    },
  );

  test(
    "import of the seeded directory user succeeds (or reports DUPLICATE on re-run)",
    async ({ page }) => {
      test.setTimeout(120_000);
      await loginAsAdmin(page);

      const importRes = await page.request.post(`${BASE_URL}${IMPORT_PATH}`, {
        data: {
          ImportUsers: {
            externalUsers: [{ name: LDAP_TEST_USER_UID }],
          },
        },
        headers: { "Content-Type": "application/json" },
      });
      expect(
        importRes.status(),
        `user/import failed: ${await importRes.text()}`,
      ).toBe(200);
      const imported = userEntriesOf(await importRes.json()).find(
        (entry) => entry.name === LDAP_TEST_USER_UID,
      );
      expect(imported, "import result must name the seeded user").toBeTruthy();
      // First run against a fresh cell imports (SUCCESS); a re-run
      // against the same cell legitimately reports DUPLICATE.
      expect(String(imported.status || "")).toMatch(/SUCCESS|DUPLICATE/);
    },
  );

  test(
    "seeded directory user logs in to the CMS with its LDAP password",
    async ({ page }) => {
      test.setTimeout(120_000);
      const pageErrors = [];
      page.on("pageerror", (err) => pageErrors.push(String(err)));

      // Import first (idempotent) so the directory login has the
      // backend user/role assignment the import creates.
      await loginAsAdmin(page);
      const importRes = await page.request.post(`${BASE_URL}${IMPORT_PATH}`, {
        data: {
          ImportUsers: {
            externalUsers: [{ name: LDAP_TEST_USER_UID }],
          },
        },
        headers: { "Content-Type": "application/json" },
      });
      expect(
        importRes.status(),
        `user/import failed: ${await importRes.text()}`,
      ).toBe(200);

      await page.context().clearCookies();
      // login() throws unless the browser leaves the login surface, so
      // reaching the next line is the directory-auth assertion.
      await login(page, LDAP_TEST_USER_UID, LDAP_TEST_USER_PASSWORD);
      expect(page.url()).not.toContain("/login");
      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    },
  );
});
