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
 * Empty Recycling residual coverage (#2207 / parent #944 slice 3).
 *
 * <p><strong>Depends on:</strong></p>
 * <ul>
 *   <li>#2205 — {@code DELETE /pathmanagement/recycle/empty} (on main)</li>
 *   <li>#2206 — classic Finder Actions menu entry + confirm dialog
 *       ({@code data-testid="perc-finder-empty-recycling"})</li>
 * </ul>
 *
 * <p>Client unit coverage for {@code PercRecycleService.emptyRecycling} is
 * shipped with #2206 as {@code WebUI/src/test/js/percEmptyRecycling.test.js}.
 * This residual adds live-CMS Playwright REST seed/empty coverage.</p>
 *
 * <p>The former classic-Finder happy/cancel UI tests were retired with
 * #8679: #8074 removed the classic Finder host (dashboard.jsp 301s to SPA
 * Home), so no page renders the Finder Actions menu they drove. Modern
 * Explorer parity lives in {@code explorer-empty-recycle.spec.js} —
 * confirm dialog lists the bin, a failed (409) empty leaves the seeded
 * row in place on dismiss, and a successful empty purges it and reloads
 * the list without it.</p>
 *
 * <h3>How to run</h3>
 * <pre>
 *   # QA mode (H2 docker — preferred unattended)
 *   python docker/scripts/perc-devctl.py qa-up
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=http://127.0.0.1:${QA_CMS_HOST_PORT} \
 *     ADMIN_USERNAME=Admin ADMIN_PASSWORD=&lt;from-qa-up&gt; \
 *     npm run test:surface -- --path tests/bugs/bug-2207-empty-recycling.spec.js
 *
 *   # Or focused:
 *   npm test -- tests/bugs/bug-2207-empty-recycling.spec.js
 *
 *   # Pure helpers (no live CMS):
 *   npm run test:unit
 * </pre>
 *
 * <p>Surface filter tag: {@code @empty-recycling}. Prefer i18n/stable
 * selectors ({@code data-testid}, confirm button ids) — no machine paths.</p>
 */

const { test, expect } = require("@playwright/test");
const { BASE_URL, adminBasicAuthHeaders } = require("../helpers/auth");
const {
  listFolderChildren,
  seedRecycledFolder,
  emptyRecyclingViaApi,
  emptyApiFailureMessage,
  recyclingHasName,
  RECYCLE_EMPTY_PATH,
} = require("../helpers/empty-recycling");

test.describe("Empty Recycling (#2207 / parent #944 slice 3) @empty-recycling", () => {
  test("REST: empty Recycling is idempotent for Admin @empty-recycling", async ({
    request,
  }) => {
    test.setTimeout(60_000);
    const headers = adminBasicAuthHeaders();

    // First empty may purge residual content; second should still be 2xx
    // (alreadyEmpty=true when no top-level children remain).
    const first = await emptyRecyclingViaApi(request, BASE_URL, headers);
    expect(
      first.status >= 200 && first.status < 300,
      emptyApiFailureMessage(first),
    ).toBe(true);

    const second = await emptyRecyclingViaApi(request, BASE_URL, headers);
    expect(
      second.status >= 200 && second.status < 300,
      emptyApiFailureMessage(second),
    ).toBe(true);
    // When the bin has no children, body may report alreadyEmpty=true.
    // Structural installs that re-materialize Sites/Assets under Recycling may
    // return another 2xx purge instead — both are valid (status asserted above).

    // Endpoint must remain registered (regression for #2205 wiring).
    expect(RECYCLE_EMPTY_PATH).toMatch(/recycle\/empty$/);
  });

  test("REST: seed recycle item then empty purges it @empty-recycling", async ({
    request,
  }) => {
    test.setTimeout(90_000);
    const headers = adminBasicAuthHeaders();

    const pre = await emptyRecyclingViaApi(request, BASE_URL, headers);
    expect(
      pre.status >= 200 && pre.status < 300,
      emptyApiFailureMessage(pre),
    ).toBe(true);

    const seeded = await seedRecycledFolder(request, BASE_URL, headers);
    const before = await listFolderChildren(
      request,
      BASE_URL,
      headers,
      "Recycling",
    );
    // Recycled folders often land under /Recycling/Assets/… or /Recycling/Sites/…
    // so search top-level and, if needed, known structural children.
    // Do not treat "any children exist" as seed present (structural roots).
    let found = recyclingHasName(before, seeded.name);
    if (!found) {
      for (const root of ["Assets", "Sites"]) {
        const nested = await listFolderChildren(
          request,
          BASE_URL,
          headers,
          `Recycling/${root}`,
        ).catch(() => []);
        if (recyclingHasName(nested, seeded.name)) {
          found = true;
          break;
        }
      }
    }
    expect(
      found,
      `expected recycled seed ${seeded.name} under Recycling; top=${JSON.stringify(before)}`,
    ).toBe(true);

    const emptied = await emptyRecyclingViaApi(request, BASE_URL, headers);
    expect(
      emptied.status >= 200 && emptied.status < 300,
      emptyApiFailureMessage(emptied),
    ).toBe(true);

    const afterTop = await listFolderChildren(
      request,
      BASE_URL,
      headers,
      "Recycling",
    );
    let stillThere = recyclingHasName(afterTop, seeded.name);
    if (!stillThere) {
      for (const root of ["Assets", "Sites"]) {
        const nested = await listFolderChildren(
          request,
          BASE_URL,
          headers,
          `Recycling/${root}`,
        ).catch(() => []);
        if (recyclingHasName(nested, seeded.name)) {
          stillThere = true;
          break;
        }
      }
    }
    expect(
      stillThere,
      `seed ${seeded.name} should be gone after empty; after top=${JSON.stringify(afterTop)}`,
    ).toBe(false);
  });
});
