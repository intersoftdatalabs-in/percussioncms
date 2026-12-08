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
 * US3 remaining DTS-backed widget operations (#7737 / #7844 / #7851,
 * parent #6238): the live HTTP contracts the aggregate interaction
 * matrix (#6241) does not cover — likes on the comments war (percLiked),
 * consent logging plus its CSV export, blog-visit tracking plus
 * top-post ranking, and the archive blog query on the metadata war
 * (percCookieConsent, percMostReadBlogPosts, percArchiveList), the
 * metadata aggregation reads the list widgets call directly
 * (percCategoryList, percTagList, percBlogPost), plus the feeds-war
 * external-fetch refusal (percRss) and the membership-war
 * reset/confirm contract (percRegistration).
 *
 * <p>Tags: {@code @dts} plus {@code @dts-remaining} and one
 * {@code @dts-remaining-<operation>} tag per case.</p>
 *
 * <p>The suite is data-driven from
 * {@code tests/helpers/dts-remaining-interactions.js} (closed inventory,
 * 9 operations). {@code afterAll} assembles one results-matrix row per
 * operation, validates every row against
 * {@code contracts/results-matrix.schema.json}, and writes the matrix to
 * {@code test-results/dts-remaining-interactions.json}. Two-level skip
 * contract: without {@code DTS_BASE_URL} every case skips naming its
 * operation (green on the CMS-only cell); with a base URL each case
 * probes war liveness (the likes root has no csrf of its own, so it rides
 * the sibling {@code /comment/csrf} in the same war) and then its
 * fixture — self-seeding legs (likes, consent-submit, blog-tracker) go
 * green with unique per-run markers, while the consent-export retrieval
 * (deliverymanager-gated, #6375) skips by name without the credential
 * and the archive-list query skips by name when the index is
 * unreachable or answers 404 for the probe site (any other non-OK with
 * a valid query fails instead of hiding behind the fixture skip). The
 * categories/tags/blogPost aggregation reads (#7844) assert the
 * endpoint contract (200 + result shape): a fresh cell answers empty
 * shapes, so only an unreachable war or a 404 probe site skips by name
 * there. The rssExternal leg (#7851) posts a plaintext URL to
 * {@code /rss/readExternalFeed}: the served contract is 200-with-empty
 * body (or 404 on plaintext rejection) — feed bytes must never come
 * back unencrypted, with no fixture and no internet needed. The
 * membershipPwd leg (#7851) posts unknown-account and bogus-key
 * payloads to the reset/confirm endpoints: every endpoint answers 200
 * with a JSON STATUS body, so the served contract is the negative
 * status (no fixture, no mail relay needed).</p>
 *
 * <p>Run (needs the DTS-providing cell for green legs):
 * {@code DTS_BASE_URL=https://<dts-cell-origin>} (or {@code DTS_URL},
 * the {@code qa-up --with-dts} banner alias)
 * DTS_FIXTURE_SITE=EnterpriseInvestments
 * DTS_HTTPS_URL=https://<dts-cell-host>:<https-port>
 * DTS_DELIVERY_USER=<deliverymanager-user>
 * DTS_DELIVERY_PASSWORD=<from-seed-step>
 * npm run test:surface -- --path tests/dts-remaining-interactions.spec.js}
 * from {@code modules/perc-qa-automation/frontend}. Without
 * {@code DTS_BASE_URL} (or its {@code DTS_URL} alias) every case skips
 * with the named reason.</p>
 */

const fs = require("node:fs");
const path = require("node:path");
const { test, expect, request: baseRequest } = require("@playwright/test");
const { openDtsHttpsContext } = require("./helpers/dts-cell");
const {
  REMAINING_OPERATIONS,
  MATRIX_SPEC,
  CASE_INTERACT,
  skipNoDts,
  skipServiceDown,
  skipNoFixture,
  skipNoRetrieval,
  deliveryAuthHeader,
  tagForService,
  dtsBaseUrl,
  dtsLivenessUrl,
  dtsServiceUrl,
  fixtureValue,
  buildRemainingRow,
  validateRemainingRow,
  validateBlogPostResult,
  validateMembershipPwdResult,
  validateRssExternalRefusal,
} = require("./helpers/dts-remaining-interactions");

const caseOutcomes = new Map();

function recordCase(entry) {
  caseOutcomes.set(entry.name, "pass");
}

function originOf(base) {
  return base.origin;
}

async function probeLiveness(request, base, entry) {
  // Likes shares the comments war with the aggregate comments service
  // but has no csrf of its own — probe the sibling /comment/csrf.
  // Only transport failure and 404 (undeployed context) name the
  // missing war; any other non-OK (500/503/...) is a broken deployment
  // and fails instead of hiding behind the fixture skip.
  const url = dtsLivenessUrl(base, entry);
  let response = null;
  try {
    response = await request.head(url);
  } catch (error) {
    test.skip(
      true,
      `${skipServiceDown(entry, originOf(base))} ` +
        `(probe unreachable: ${String((error && error.message) || error).slice(0, 120)})`,
    );
  }
  test.skip(
    response.status() === 404,
    skipServiceDown(entry, originOf(base)),
  );
  expect(
    response.ok(),
    `liveness probe ${url} must answer (HTTP ${response.status()})`,
  ).toBe(true);
  return response;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function interactLikes(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const site = fixtureValue(entry);
  const type = "PAGE";
  // Unique per-run id: the leg is self-seeding (like() creates the row
  // with total 1), so no pre-provisioned fixture is needed. The baseline
  // read makes the assertions deterministic even if a residue row exists
  // (PSLikesService returns 0 for unknown ids, so a non-OK baseline is
  // a product failure, not a missing fixture).
  const likeId = `qamatrix-like-${Date.now()}`;
  const totalUrl = `${svc}/total/${encodeURIComponent(site)}/${type}/${encodeURIComponent(likeId)}`;
  const likeUrl = `${svc}/like/${encodeURIComponent(site)}/${type}/${encodeURIComponent(likeId)}`;
  const unlikeUrl = `${svc}/unlike/${encodeURIComponent(site)}/${type}/${encodeURIComponent(likeId)}`;
  const before = await request.post(totalUrl);
  expect(
    before.ok(),
    `likes: baseline total for '${likeId}' must answer (HTTP ${before.status()})`,
  ).toBe(true);
  const t0 = await readJson(before);
  const like = await request.post(likeUrl);
  expect(like.ok(), `likes: like for '${likeId}' must be accepted (HTTP ${like.status()})`).toBe(true);
  const t1 = await readJson(like);
  expect(t1, `likes: like for '${likeId}' must persist (total ${t0} -> ${t1})`).toBe(t0 + 1);
  const reread = await request.post(totalUrl);
  expect(reread.ok(), `likes: re-read of '${likeId}' must stay 200`).toBe(true);
  expect(await readJson(reread), `likes: total for '${likeId}' must read back the vote`).toBe(t0 + 1);
  const unlike = await request.post(unlikeUrl);
  expect(unlike.ok(), `likes: unlike for '${likeId}' must be accepted (HTTP ${unlike.status()})`).toBe(true);
  expect(await readJson(unlike), `likes: unlike for '${likeId}' must restore the total`).toBe(t0);
  recordCase(entry);
}

async function interactConsent(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const site = fixtureValue(entry);
  // Self-seeding: the log path only queues the entry (async visit-service
  // executor), so the submit answers deterministically with no fixture.
  const submit = await request.post(`${svc}/consent/log`, {
    data: {
      siteName: site,
      services: ["qamatrix"],
      optIn: true,
      consentDate: new Date().toISOString(),
    },
  });
  expect(
    submit.ok(),
    `consent: submit for site '${site}' must be accepted (HTTP ${submit.status()})`,
  ).toBe(true);
  // The CSV export is BASIC + CONFIDENTIAL, so it rides the published
  // DTS HTTPS origin with the provisioned deliverymanager credential
  // (same contract as the aggregate forms summaries retrieval, #6375).
  // The export reflects the async queue, so the leg asserts the endpoint
  // shape (200 + CSV), never the just-queued row. An empty table still
  // answers 200 with the header row, so any other non-OK with the
  // credential configured is a product failure, not a fixture gap.
  let httpsRequest = null;
  let httpsBase = null;
  try {
    ({ httpsBase, httpsRequest } = await openDtsHttpsContext(test, baseRequest, {
      label: `dts remaining interactions (${entry.name})`,
    }));
  } catch (error) {
    test.skip(
      true,
      skipNoRetrieval(entry, `DTS HTTPS origin unreachable (${String((error && error.message) || error).slice(0, 120)})`),
    );
  }
  try {
    const read = await httpsRequest.get(
      `${httpsBase.origin}/${entry.context}${entry.root}/consent/log/${encodeURIComponent(site)}/qamatrix-consent.csv`,
      { headers: deliveryAuthHeader() },
    );
    test.skip(
      !read.ok() && [401, 403, 302].includes(read.status()),
      skipNoRetrieval(
        entry,
        `GET /consent/log/${site}/qamatrix-consent.csv answered HTTP ${read.status()} ` +
          `(deliverymanager-gated retrieval needs DTS_DELIVERY_USER / DTS_DELIVERY_PASSWORD)`,
      ),
    );
    expect(
      read.ok(),
      `consent: export for site '${site}' must serve CSV (HTTP ${read.status()})`,
    ).toBe(true);
    const contentType = read.headers()["content-type"] || "";
    expect(
      /csv|text\/plain/i.test(contentType),
      `consent: export for site '${site}' must serve CSV (content-type=${contentType})`,
    ).toBe(true);
  } finally {
    if (httpsRequest) {
      await httpsRequest.dispose();
    }
  }
  recordCase(entry);
}

async function interactBlogTracker(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  // Self-seeding: tracking only records the visit, so a unique per-run
  // page path turns the write leg green with no fixture. The tracked
  // visit sits in the service in-memory map until the scheduler flushes
  // it, so the read leg asserts the endpoint contract (200 + visit
  // list), never the just-tracked row. The section path is widget-shaped
  // (the shipped widget defaults it to "", the query-side "%"); a null
  // section would query pagepath LIKE 'null%' and pass vacuously.
  const pagePath = `/qamatrix/track-${Date.now()}`;
  const track = await request.post(`${svc}/trackblogpost`, {
    data: { pagePath },
  });
  expect(
    track.ok(),
    `blogTracker: track of '${pagePath}' must be accepted (HTTP ${track.status()})`,
  ).toBe(true);
  const top = await request.post(`${svc}/topblogposts`, {
    data: { sectionPath: "/qamatrix", limit: "5" },
  });
  expect(
    top.ok(),
    `blogTracker: top-post ranking must answer (HTTP ${top.status()})`,
  ).toBe(true);
  const ranking = await readJson(top);
  expect(
    Array.isArray(ranking),
    "blogTracker: top-post ranking must answer a visit list",
  ).toBe(true);
  recordCase(entry);
}

async function interactArchiveList(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const site = fixtureValue(entry);
  // The archive answers from the metadata index. Transport failure
  // (unseeded index redirect chain) and 404 both name the missing
  // fixture instead of failing; any other non-OK with a valid query is
  // a product failure (an empty index still answers 200 with empty
  // year buckets via PSBlogsHelper).
  let query = null;
  try {
    query = await request.post(`${svc}/blogs/get`, {
      data: { criteria: [`site = '${site}'`], maxResults: 5, startIndex: 0 },
    });
  } catch (error) {
    test.skip(
      true,
      skipNoFixture(entry, `index holds no blog rows for site '${site}' yet (probe unreachable or redirected: ${String((error && error.message) || error).slice(0, 120)})`),
    );
  }
  test.skip(
    query.status() === 404,
    skipNoFixture(entry, `POST /blogs/get answered HTTP 404 (no index rows for site '${site}' yet)`),
  );
  expect(
    query.ok(),
    `archiveList: archive query for site '${site}' must answer (HTTP ${query.status()})`,
  ).toBe(true);
  const body = await readJson(query);
  // A 200 with no blog-list shape (malformed JSON, HTML, null) violates
  // the endpoint contract — an unseeded index still answers a valid
  // object with empty year buckets, so this fails instead of skipping.
  expect(
    body !== null && typeof body === "object",
    `archiveList: archive query for site '${site}' must answer the blog-list shape`,
  ).toBe(true);
  // Year buckets may be empty on a fresh cell — the endpoint contract
  // (200 + blog-list shape) is the green signal; content proof stays with
  // the metadata-index deep matrix.
  expect(
    Array.isArray(body.years),
    "archiveList: blog query must answer the year-bucketed list shape",
  ).toBe(true);
  recordCase(entry);
}

/**
 * Shared interactor for the metadata aggregation reads (#7844):
 * categories ({@code POST /categories/get} answers a JSON array),
 * tags ({@code POST /tags/get} answers the tag-list object). Both are
 * read-only aggregations over the metadata index, so a fresh cell
 * answers 200 with empty shapes — transport failure and 404 name the
 * missing fixture instead of failing; any other non-OK with a valid
 * query is a product failure. Empty shapes stay green: content proof
 * stays with the metadata-index deep matrix.
 */
async function interactAggregation(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const site = fixtureValue(entry);
  const leaf = entry.name === "categories" ? "categories/get" : "tags/get";
  let answered = null;
  try {
    answered = await request.post(`${svc}/${leaf}`, {
      data: { criteria: [`site = '${site}'`], maxResults: 5, startIndex: 0 },
    });
  } catch (error) {
    test.skip(
      true,
      skipNoFixture(entry, `index holds no rows for site '${site}' yet (probe unreachable or redirected: ${String((error && error.message) || error).slice(0, 120)})`),
    );
  }
  test.skip(
    answered.status() === 404,
    skipNoFixture(entry, `POST /${leaf} answered HTTP 404 (no index rows for site '${site}' yet)`),
  );
  expect(
    answered.ok(),
    `${entry.name}: aggregation query for site '${site}' must answer (HTTP ${answered.status()})`,
  ).toBe(true);
  const body = await readJson(answered);
  if (entry.name === "categories") {
    expect(
      Array.isArray(body),
      `categories: aggregation for site '${site}' must answer the category summary list`,
    ).toBe(true);
  } else {
    expect(
      body !== null && typeof body === "object" && Array.isArray(body.properties),
      `tags: aggregation for site '${site}' must answer the tag list shape`,
    ).toBe(true);
  }
  recordCase(entry);
}

/**
 * Interactor for the blog-post resolution read (#7844):
 * {@code POST /blog/getCurrent} answers the current/next/previous blog
 * result shape. The endpoint requires {@code currentPageId}, so the leg
 * sends a per-run bogus page id — the query stays valid, the index
 * answers 200 with an empty result, and no seeded blog row is needed.
 * Transport failure and 404 name the missing fixture; any other non-OK
 * is a product failure.
 */
async function interactBlogPost(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const site = fixtureValue(entry);
  let answered = null;
  try {
    answered = await request.post(`${svc}/blog/getCurrent`, {
      data: {
        criteria: [`site = '${site}'`],
        maxResults: 5,
        startIndex: 0,
        currentPageId: `/qamatrix/nonexistent-${Date.now()}`,
      },
    });
  } catch (error) {
    test.skip(
      true,
      skipNoFixture(entry, `index holds no rows for site '${site}' yet (probe unreachable or redirected: ${String((error && error.message) || error).slice(0, 120)})`),
    );
  }
  test.skip(
    answered.status() === 404,
    skipNoFixture(entry, `POST /blog/getCurrent answered HTTP 404 (no index rows for site '${site}' yet)`),
  );
  expect(
    answered.ok(),
    `blogPost: resolution query for site '${site}' must answer (HTTP ${answered.status()})`,
  ).toBe(true);
  const body = await readJson(answered);
  // PSMetadataBlogResult serializes {previous, current, next} (nulls
  // omitted when Jackson drops them). The shape check stays strict
  // (#7876): an unrelated JSON object (e.g. {"error": ...}) answering
  // HTTP 200 must fail, not pass. An empty result ({} / all-null slots)
  // is the valid answer for an unknown page id on a fresh cell, so the
  // leg stays green against the real contract.
  const shapeErrors = validateBlogPostResult(body);
  expect(
    shapeErrors.length === 0,
    `blogPost: resolution for site '${site}' must answer the blog result shape` +
      (shapeErrors.length > 0 ? ` (${shapeErrors.join("; ")})` : ""),
  ).toBe(true);
  recordCase(entry);
}

/**
 * Interactor for the feeds-war external-fetch refusal (#7851):
 * {@code POST /rss/readExternalFeed} only serves encrypted feed URLs
 * (the shipped {@code percRss} client sends the CMS-encrypted URL), so
 * a plaintext probe must never come back with feed bytes. The probe
 * URL is unique per run but stays plaintext, so the leg is
 * self-contained: no fixture, no internet (rejection happens before
 * any fetch). Transport failure and 404 name the missing war instead
 * of failing; a 200 must carry an empty body and a 404 is the explicit
 * plaintext rejection — any other status, or a 200 with bytes, fails.
 */
async function interactRssExternal(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const probeUrl = `https://example.com/qamatrix-external-${Date.now()}.xml`;
  let answered = null;
  try {
    answered = await request.post(`${svc}/readExternalFeed`, {
      data: { feedsUrl: probeUrl },
    });
  } catch (error) {
    test.skip(
      true,
      skipNoFixture(entry, `feeds war unreachable for '${probeUrl}' (probe failed: ${String((error && error.message) || error).slice(0, 120)})`),
    );
  }
  // The war is up (the liveness probe passed): a 404 here is the
  // explicit plaintext rejection, a 200 must carry an empty body.
  const raw = await answered.text().catch(() => null);
  const shapeErrors = validateRssExternalRefusal(answered.status(), raw === null ? "" : raw);
  expect(
    shapeErrors.length === 0,
    `rssExternal: plaintext URL '${probeUrl}' must be refused (HTTP ${answered.status()})` +
      (shapeErrors.length > 0 ? ` (${shapeErrors.join("; ")})` : ""),
  ).toBe(true);
  recordCase(entry);
}

/**
 * Interactor for the membership-war reset/confirm contract (#7851):
 * the shipped {@code percRegistration} view drives
 * {@code POST /membership/pwd/requestReset},
 * {@code POST /membership/pwd/validate/<key>},
 * {@code POST /membership/pwd/reset/<key>}, and
 * {@code POST /membership/registration/confirm/<key>}. Every endpoint
 * answers HTTP 200 with a JSON {@code PSMembershipResult STATUS} body,
 * so the leg asserts the served negative contract with unknown-account
 * and bogus-key payloads — deterministic on any cell (both fail before
 * the mail relay, which the H2 cell does not provision), with no
 * fixture. Transport failure names the missing war instead of failing.
 */
async function interactMembershipPwd(request, base, entry) {
  const svc = dtsServiceUrl(base, entry);
  const probeEmail = `qamatrix-pwd-${Date.now()}@example.com`;
  const bogusKey = `qamatrix-bogus-${Date.now()}`;
  async function postJson(leaf, data) {
    let answered = null;
    try {
      answered = await request.post(`${svc}${leaf}`, { data });
    } catch (error) {
      test.skip(
        true,
        skipNoFixture(entry, `membership war unreachable for '${leaf}' (probe failed: ${String((error && error.message) || error).slice(0, 120)})`),
      );
    }
    expect(
      answered.ok(),
      `${entry.name}: POST ${leaf} must answer (HTTP ${answered.status()})`,
    ).toBe(true);
    return readJson(answered);
  }
  // Unknown account fails closed before the mail relay: AUTH_FAILED.
  const resetBody = await postJson("/pwd/requestReset", {
    email: probeEmail,
    redirectPage: "https://example.com/qamatrix-reset",
  });
  const resetErrors = validateMembershipPwdResult(resetBody);
  expect(
    resetErrors.length === 0,
    `membershipPwd: requestReset for unknown '${probeEmail}' must answer the negative contract` +
      (resetErrors.length > 0 ? ` (${resetErrors.join("; ")})` : ""),
  ).toBe(true);
  // Bogus keys fail closed: AUTH_FAILED (no member) or INVALID_RESET_KEY.
  for (const leaf of [
    `/pwd/validate/${encodeURIComponent(bogusKey)}`,
    `/pwd/reset/${encodeURIComponent(bogusKey)}`,
    `/registration/confirm/${encodeURIComponent(bogusKey)}`,
  ]) {
    const data = leaf.startsWith("/pwd/reset/")
      ? { email: probeEmail, password: `Qamatrix-${Date.now()}!` }
      : {};
    const body = await postJson(leaf, data);
    const errors = validateMembershipPwdResult(body);
    expect(
      errors.length === 0,
      `membershipPwd: POST ${leaf} must answer the negative contract` +
        (errors.length > 0 ? ` (${errors.join("; ")})` : ""),
    ).toBe(true);
  }
  recordCase(entry);
}

const INTERACTORS = {
  likes: interactLikes,
  consent: interactConsent,
  blogTracker: interactBlogTracker,
  archiveList: interactArchiveList,
  categories: interactAggregation,
  tags: interactAggregation,
  blogPost: interactBlogPost,
  rssExternal: interactRssExternal,
  membershipPwd: interactMembershipPwd,
};

test.describe("dts remaining interactions", () => {
  test.afterAll(async () => {
    // One row per pinned operation. A case that never ran (grep-filtered
    // run) or never recorded (its test failed) is reported as skipped; a
    // red run is still red because the failing test itself fails.
    const rows = REMAINING_OPERATIONS.map((entry) =>
      buildRemainingRow(
        entry,
        { [CASE_INTERACT]: caseOutcomes.get(entry.name) || "skip" },
        { spec: MATRIX_SPEC },
      ),
    );
    const problems = [];
    for (const row of rows) {
      for (const error of validateRemainingRow(row)) {
        problems.push(`${row.contentType}: ${error}`);
      }
    }
    if (problems.length > 0) {
      throw new Error(`matrix rows fail schema validation: ${problems.join(" | ")}`);
    }
    const dir = path.join(__dirname, "..", "test-results");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "dts-remaining-interactions.json"),
      `${JSON.stringify(rows, null, 2)}\n`,
      "utf8",
    );
  });

  REMAINING_OPERATIONS.forEach((entry) => {
    test(
      `${entry.name}: ${entry.interaction}`,
      { tag: ["@dts", "@dts-remaining", tagForService(entry.name)] },
      async ({ request }) => {
        test.setTimeout(90_000);
        const base = dtsBaseUrl();
        test.skip(!base, skipNoDts(entry));

        await probeLiveness(request, base, entry);
        await INTERACTORS[entry.name](request, base, entry);
      },
    );
  });
});
