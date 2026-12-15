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
 * Closed inventory + results-matrix row helpers for the US3 remaining
 * DTS-backed widget operations (#7737, extended #7844 / #7851, parent
 * #6238): the live HTTP contracts the aggregate interaction matrix
 * (#6241) does not cover.
 *
 * <p>The six deployed DTS wars are covered one happy path each by
 * {@code tests/helpers/dts-interaction-matrix.js} (vote persists, feed
 * serves, form confirms, comment moderates, index answers, login
 * round-trips). The shipped widget clients call further DTS roots in the
 * same wars that had no skip-contract leg until this slice:</p>
 *
 * <ul>
 *   <li>likes — {@code percLiked} posts {@code /likes/like|unlike} and
 *   reads {@code /likes/total} on the comments war
 *   ({@code modules/perc-common-ui-bundle/src/main/js/services/PercLikedService.js});</li>
 *   <li>consent — {@code percCookieConsent} posts
 *   {@code /consent/log} on the metadata war
 *   ({@code .../services/PercCookieConsentService.js}), retrievable over
 *   the deliverymanager-gated CSV export;</li>
 *   <li>blogTracker — {@code percMostReadBlogPosts} posts
 *   {@code /trackblogpost} and reads {@code /topblogposts} on the
 *   metadata war;</li>
 *   <li>archiveList — {@code percArchiveList} posts {@code /blogs/get} on
 *   the metadata war.</li>
 *   <li>categories — {@code percCategoryList} posts
 *   {@code /categories/get} on the metadata war (#7844);</li>
 *   <li>tags — {@code percTagList} posts {@code /tags/get} on the
 *   metadata war (#7844);</li>
 *   <li>blogPost — {@code percBlogPost} posts {@code /blog/getCurrent}
 *   on the metadata war (#7844).</li>
 *   <li>rssExternal — {@code percRss} posts
 *   {@code /rss/readExternalFeed} on the feeds war (#7851,
 *   {@code .../services/PercRssService.js});</li>
 *   <li>membershipPwd — {@code percRegistration} drives the password
 *   reset + registration-confirm flow ({@code /membership/pwd/...} and
 *   {@code /membership/registration/confirm/...} on the membership war,
 *   #7851, {@code .../views/PercRegistrationView.js}).</li>
 * </ul>
 *
 * <p>Two-level skip contract (mirrors the aggregate): without
 * {@code DTS_BASE_URL} (or its {@code DTS_URL} banner alias) every case
 * skips naming its operation (verifiable on the CMS-only cell); with a
 * base URL each case probes war liveness, then its fixture — an
 * unseeded index skips with its own named reason instead of failing.
 * The likes, consent-submit, and blog-tracker legs self-seed with unique
 * per-run markers so they go green on any DTS cell; the consent-export
 * retrieval leg rides the deliverymanager credential and skips by name
 * without it (same shape as the forms summaries retrieval, #6375),
 * the archive-list leg skips by name when the cell index holds no rows
 * for the probe site yet (content proof stays with the metadata-index
 * deep matrix), the categories/tags/blogPost aggregation reads
 * (#7844) assert the endpoint contract (200 + result shape) — a fresh
 * cell answers empty shapes, so only an unreachable war or a 404 probe
 * skips by name, the rssExternal leg (#7851) asserts the
 * plaintext-URL refusal contract (200 empty or 404 — an unencrypted
 * URL is never fetched), and the membershipPwd legs (#7851) assert the
 * served reset/confirm contract for unknown accounts and bogus keys
 * (no fixture, no mail relay needed).</p>
 *
 * <p>URL paths below use {@code /} (web origins, not OS file paths). File
 * paths are joined with {@code node:path} so the suite stays portable.</p>
 */

"use strict";

const path = require("node:path");

const dtsCell = require("./dts-cell");
const aggregate = require("./dts-interaction-matrix");

const MATRIX_SUITE = "dts-remaining-interactions";
const MATRIX_SPEC = "tests/dts-remaining-interactions.spec.js";
const SCHEMA_FILE = "results-matrix.schema.json";
const EXAMPLE_FILE = "results-matrix-dts-remaining.example.json";

const CASE_INTERACT = "interact";
const CASE_NAMES = Object.freeze([CASE_INTERACT]);

const RESULT_STATUSES = Object.freeze(["pass", "fail", "skip"]);
const MATRIX_CELLS = Object.freeze(["dts-cell"]);

const OPERATION_NAME_PATTERN = /^(likes|consent|blogTracker|archiveList|categories|tags|blogPost|rssExternal|membershipPwd)$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Skip reason when no DTS-providing cell is configured (shared cell contract). */
const SKIP_NO_DTS_BASE = dtsCell.SKIP_NO_DTS_BASE;

/**
 * Skip reason when the cell serves no DTS HTTPS origin (shared cell
 * contract — the consent CSV export rides the published DTS HTTPS origin
 * from the {@code qa-up --with-dts} banner, #6375).
 */
const SKIP_NO_DTS_HTTPS = dtsCell.SKIP_NO_DTS_HTTPS;

/**
 * BASIC credential for the deliverymanager-gated retrieval surfaces.
 * Shared with the aggregate matrix (no committed default, #8220 — the
 * seeder provisions per-run credentials) so the two suites never drift
 * apart.
 *
 * @returns {{ Authorization: string }} BASIC auth header
 */
function deliveryAuthHeader() {
  return aggregate.deliveryAuthHeader();
}

/**
 * Skip reason when the DTS origin is configured but the war serving the
 * operation does not answer. A 401/403 still counts as "served" (the war
 * is up, the caller lacks the role); only unreachable / 404 probes land
 * here. The likes root has no csrf of its own, so its liveness rides the
 * sibling {@code /comment/csrf} in the same comments war.
 *
 * @param {{ name: string, label: string, livenessContext: string, livenessRoot: string, csrf: string }} entry remaining-operation entry
 * @param {string} baseUrl DTS origin that was probed
 * @returns {string}
 */
function skipServiceDown(entry, baseUrl) {
  return (
    `remaining ${entry.name} (${entry.label}): no liveness answer at ` +
    `${baseUrl}/${entry.livenessContext}${entry.csrf}; the DTS cell does not serve ${entry.livenessContext}${entry.livenessRoot} yet (#6237)`
  );
}

/**
 * Skip reason when no DTS-providing cell is configured.
 *
 * @param {{ name: string, label: string }} entry remaining-operation entry
 * @returns {string}
 */
function skipNoDts(entry) {
  return (
    `remaining ${entry.name} (${entry.label}): ${SKIP_NO_DTS_BASE}`
  );
}

/**
 * Skip reason when the war is up but the interaction fixture is not
 * seeded yet. Each skip names the exact gap so the fixture slice can
 * close it without touching the spec.
 *
 * @param {{ name: string, label: string }} entry remaining-operation entry
 * @param {string} detail what was probed and what is missing
 * @returns {string}
 */
function skipNoFixture(entry, detail) {
  return (
    `remaining ${entry.name} (${entry.label}): ${detail}; ` +
    "seed the US3 interaction fixture on the DTS cell (parent #6238) " +
    "to turn this case green"
  );
}

/**
 * Skip reason when the consent CSV export cannot run: no HTTPS origin
 * published, or the deliverymanager-gated endpoint answers 401/403/302.
 * Same shape as the aggregate forms summaries contract — the export
 * surface is BASIC + CONFIDENTIAL, so the credential gap is a cell
 * limitation, not a product failure.
 *
 * @param {{ name: string, label: string }} entry remaining-operation entry
 * @param {string} detail what was probed and what is missing
 * @returns {string}
 */
function skipNoRetrieval(entry, detail) {
  return (
    `remaining ${entry.name} (${entry.label}): ${detail}; ` +
    "the cell must publish the DTS HTTPS origin (DTS_HTTPS_URL) with the " +
    "provisioned deliverymanager credential (DTS_DELIVERY_USER / " +
    "DTS_DELIVERY_PASSWORD) to turn this case green (parent #6238)"
  );
}

/**
 * One entry per remaining DTS-backed widget operation.
 *
 * <p>{@code context} is the DTS Tomcat context path (the war name) and
 * {@code root} the JAX-RS root the shipped widget client addresses;
 * {@code livenessContext}/{@code livenessRoot} select the war whose
 * {@code HEAD <root>/csrf} probe the leg rides (likes shares the
 * comments war with the aggregate comments service, so it rides the
 * sibling {@code /comment/csrf}; every metadata-war operation rides the
 * shared {@code /metadata/csrf}); {@code fixtureEnv} names the env var
 * selecting the seeded fixture resource (with {@code fixtureDefault});
 * {@code widget} names the shipped widget whose client proves the call
 * shape. The categories/tags/blogPost legs (#7844) query the metadata
 * index read-only, so a fresh cell answers 200 with empty shapes (empty
 * array, empty tag list, empty blog result) — the fixture skip only
 * names an unreachable war or a 404 probe site, never an empty index;
 * content proof stays with the metadata-index deep matrix. The
 * rssExternal leg (#7851) posts a plaintext URL to the feeds war: the
 * endpoint only serves encrypted URLs (PSEncryptor), so the served
 * contract is 200-with-empty-body (or 404 when the cell rejects
 * plaintext) — feed bytes must never come back. The membershipPwd leg
 * (#7851) posts unknown-account/bogus-key payloads to the membership
 * war: every endpoint answers HTTP 200 with a JSON
 * {@code PSMembershipResult STATUS} body, so the served contract is the
 * negative status (unknown account and bogus keys fail before the mail
 * relay, which the H2 cell does not provision).</p>
 */
const REMAINING_OPERATIONS = Object.freeze([
  Object.freeze({
    name: "likes",
    label: "Likes",
    widget: "percLiked",
    context: "perc-comments-services",
    root: "/likes",
    livenessContext: "perc-comments-services",
    livenessRoot: "/comment",
    csrf: "/comment/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "like persists: POST /likes/like increments total, POST /likes/unlike restores it",
  }),
  Object.freeze({
    name: "consent",
    label: "Consent",
    widget: "percCookieConsent",
    context: "perc-metadata-services",
    root: "/metadata",
    livenessContext: "perc-metadata-services",
    livenessRoot: "/metadata",
    csrf: "/metadata/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "consent logs and exports: POST /consent/log is accepted, GET /consent/log/{site}/{csv} serves CSV over DTS HTTPS",
  }),
  Object.freeze({
    name: "blogTracker",
    label: "Blog tracker",
    widget: "percMostReadBlogPosts",
    context: "perc-metadata-services",
    root: "/metadata",
    livenessContext: "perc-metadata-services",
    livenessRoot: "/metadata",
    csrf: "/metadata/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "visit tracks and ranks: POST /trackblogpost is accepted, POST /topblogposts answers a visit list",
  }),
  Object.freeze({
    name: "archiveList",
    label: "Archive list",
    widget: "percArchiveList",
    context: "perc-metadata-services",
    root: "/metadata",
    livenessContext: "perc-metadata-services",
    livenessRoot: "/metadata",
    csrf: "/metadata/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "archive answers: POST /blogs/get returns the year-bucketed blog list for the probe site",
  }),
  Object.freeze({
    name: "categories",
    label: "Categories",
    widget: "percCategoryList",
    context: "perc-metadata-services",
    root: "/metadata",
    livenessContext: "perc-metadata-services",
    livenessRoot: "/metadata",
    csrf: "/metadata/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "categories aggregate: POST /categories/get returns the category summary list for the probe site",
  }),
  Object.freeze({
    name: "tags",
    label: "Tags",
    widget: "percTagList",
    context: "perc-metadata-services",
    root: "/metadata",
    livenessContext: "perc-metadata-services",
    livenessRoot: "/metadata",
    csrf: "/metadata/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "tags aggregate: POST /tags/get returns the tag list with page counts for the probe site",
  }),
  Object.freeze({
    name: "blogPost",
    label: "Blog post",
    widget: "percBlogPost",
    context: "perc-metadata-services",
    root: "/metadata",
    livenessContext: "perc-metadata-services",
    livenessRoot: "/metadata",
    csrf: "/metadata/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "blog resolves: POST /blog/getCurrent returns the current/next/previous blog result shape",
  }),
  Object.freeze({
    name: "rssExternal",
    label: "External feed",
    widget: "percRss",
    context: "feeds",
    root: "/rss",
    livenessContext: "feeds",
    livenessRoot: "/rss",
    csrf: "/rss/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "external fetch refuses plaintext: POST /rss/readExternalFeed with an unencrypted URL never returns feed bytes (200 empty or 404)",
  }),
  Object.freeze({
    name: "membershipPwd",
    label: "Password reset",
    widget: "percRegistration",
    context: "perc-membership-services",
    root: "/membership",
    livenessContext: "perc-membership-services",
    livenessRoot: "/membership",
    csrf: "/membership/csrf",
    fixtureEnv: "DTS_FIXTURE_SITE",
    fixtureDefault: "EnterpriseInvestments",
    interaction: "reset/confirm contracts hold without fixtures: requestReset for an unknown account answers AUTH_FAILED, bogus validate/reset/confirm keys answer AUTH_FAILED or INVALID_RESET_KEY",
  }),
]);

/**
 * @param {string} name remaining-operation name
 * @returns {string} Playwright tag for the operation's case
 */
function tagForService(name) {
  return `@dts-remaining-${name}`;
}

/**
 * DTS-providing cell origin, or null when the cell is CMS-only (default
 * H2 QA cell: every case skips named). Delegates to the shared cell
 * contract ({@code tests/helpers/dts-cell.js#dtsBaseUrl}): accepts the
 * {@code DTS_URL} banner alias.
 *
 * @returns {URL|null}
 */
function dtsBaseUrl() {
  return dtsCell.dtsBaseUrl();
}

/**
 * Deployment context URL for the operation's case: the DTS origin plus
 * the deployment context path (war name), without the JAX-RS root.
 *
 * @param {URL} dtsOrigin DTS-providing cell origin from {@link dtsBaseUrl}
 * @param {{ context: string }} entry remaining-operation entry
 * @returns {string} context URL (no trailing slash)
 */
function dtsContextUrl(dtsOrigin, entry) {
  return `${dtsOrigin.origin}/${entry.context}`;
}

/**
 * War liveness URL for the operation's case: the DTS origin plus the
 * liveness context path plus the JAX-RS csrf probe. Likes rides the
 * sibling comment root in the same war (it has no csrf of its own).
 *
 * @param {URL} dtsOrigin DTS-providing cell origin from {@link dtsBaseUrl}
 * @param {{ livenessContext: string, csrf: string }} entry remaining-operation entry
 * @returns {string} liveness probe URL
 */
function dtsLivenessUrl(dtsOrigin, entry) {
  return `${dtsOrigin.origin}/${entry.livenessContext}${entry.csrf}`;
}

/**
 * Service base URL for the operation's case: the DTS origin plus the
 * deployment context path (war name) plus the JAX-RS root, mirroring how
 * the published widgets address the services.
 *
 * @param {URL} dtsOrigin DTS-providing cell origin from {@link dtsBaseUrl}
 * @param {{ context: string, root: string }} entry remaining-operation entry
 * @returns {string} service base URL (no trailing slash)
 */
function dtsServiceUrl(dtsOrigin, entry) {
  return `${dtsContextUrl(dtsOrigin, entry)}${entry.root}`;
}

/**
 * @param {{ fixtureEnv: string, fixtureDefault: string }} entry remaining-operation entry
 * @returns {string} configured fixture resource name
 */
function fixtureValue(entry) {
  return process.env[entry.fixtureEnv] || entry.fixtureDefault;
}

/**
 * Builds one results-matrix row for a pinned remaining operation. The row
 * shape mirrors {@code contracts/results-matrix.schema.json}; see
 * {@link validateRemainingRow}.
 *
 * @param {{ name: string, label: string }} entry remaining-operation entry
 * @param {{ interact: string }} caseResults
 * @param {{ spec?: string, updated?: string }} [options]
 * @returns {object}
 */
function buildRemainingRow(entry, caseResults, options = {}) {
  return {
    suite: MATRIX_SUITE,
    spec: options.spec || MATRIX_SPEC,
    contentType: entry.name,
    label: entry.label,
    cell: MATRIX_CELLS[0],
    cases: {
      [CASE_INTERACT]: caseResults[CASE_INTERACT],
    },
    status: caseResults[CASE_INTERACT],
    updated: options.updated || new Date().toISOString().slice(0, 10),
  };
}

/**
 * Validates the scalar header of one remaining-interaction results-matrix row.
 *
 * @param {object} row
 * @returns {string[]} validation errors
 */
function validateRemainingRowHeader(row) {
  const errors = [];
  const allowed = ["suite", "spec", "contentType", "label", "cell", "cases", "status", "updated"];
  for (const key of Object.keys(row)) {
    if (!allowed.includes(key)) {
      errors.push(`unexpected property '${key}'`);
    }
  }
  if (row.suite !== MATRIX_SUITE) {
    errors.push(`suite must be '${MATRIX_SUITE}'`);
  }
  if (typeof row.spec !== "string" || row.spec.length === 0) {
    errors.push("spec must be a non-empty string");
  }
  if (typeof row.contentType !== "string" || !OPERATION_NAME_PATTERN.test(row.contentType)) {
    errors.push("contentType must be a pinned remaining-operation name");
  }
  if (typeof row.label !== "string" || row.label.length === 0) {
    errors.push("label must be a non-empty string");
  }
  if (!MATRIX_CELLS.includes(row.cell)) {
    errors.push(`cell must be one of ${MATRIX_CELLS.join(", ")}`);
  }
  return errors;
}

/**
 * Validates the per-case block of one remaining-interaction results-matrix row.
 *
 * @param {unknown} cases
 * @returns {string[]} validation errors
 */
function validateRemainingRowCases(cases) {
  if (cases == null || typeof cases !== "object" || Array.isArray(cases)) {
    return ["cases must be an object"];
  }
  const errors = [];
  for (const key of Object.keys(cases)) {
    if (!CASE_NAMES.includes(key)) {
      errors.push(`unexpected case '${key}'`);
    }
  }
  for (const key of CASE_NAMES) {
    if (!RESULT_STATUSES.includes(cases[key])) {
      errors.push(`cases.${key} must be one of ${RESULT_STATUSES.join(", ")}`);
    }
  }
  return errors;
}

/**
 * Validates one remaining-interaction results-matrix row against the contract.
 * Dependency-free so both Playwright specs and plain {@code node --test}
 * unit tests can use it.
 *
 * @param {unknown} row
 * @returns {string[]} validation errors, empty when the row is valid
 */
function validateRemainingRow(row) {
  if (row == null || typeof row !== "object" || Array.isArray(row)) {
    return ["row must be an object"];
  }
  const errors = [...validateRemainingRowHeader(row), ...validateRemainingRowCases(row.cases)];
  if (!RESULT_STATUSES.includes(row.status)) {
    errors.push(`status must be one of ${RESULT_STATUSES.join(", ")}`);
  }
  if (typeof row.updated !== "string" || !DATE_PATTERN.test(row.updated)) {
    errors.push("updated must be a YYYY-MM-DD date");
  }
  return errors;
}

/**
 * Blog-result slots serialized by {@code PSMetadataBlogResult}
 * ({@code POST /blog/getCurrent} on the metadata war).
 */
const BLOG_POST_SLOTS = Object.freeze(["previous", "current", "next"]);

/**
 * Validates the {@code POST /blog/getCurrent} response shape (#7844,
 * hardened #7876): {@code PSMetadataBlogResult} serializes
 * {@code {previous, current, next}} with nulls omitted when Jackson
 * drops them. Dependency-free so both Playwright specs and plain
 * {@code node --test} unit tests can use it.
 *
 * <p>Strict on purpose: every top-level key must be a known slot, so an
 * unrelated JSON object (e.g. {@code {"error": "failed"}}) answering
 * HTTP 200 fails instead of passing. An empty result ({}) or all-null
 * slots is the valid answer for an unknown page id on a fresh cell.</p>
 *
 * @param {unknown} body parsed response body
 * @returns {string[]} validation errors, empty when the body is valid
 */
function validateBlogPostResult(body) {
  if (body === null || body === undefined || typeof body !== "object" || Array.isArray(body)) {
    return ["result must be an object"];
  }
  const errors = [];
  for (const key of Object.keys(body)) {
    if (!BLOG_POST_SLOTS.includes(key)) {
      errors.push(`unexpected property '${key}'`);
    }
  }
  for (const slot of BLOG_POST_SLOTS) {
    const slotValue = body[slot];
    if (slotValue === undefined || slotValue === null) {
      continue;
    }
    if (typeof slotValue !== "object" || Array.isArray(slotValue)) {
      errors.push(`slot '${slot}' must hold a blog entry or null`);
    }
  }
  return errors;
}

/**
 * Negative {@code PSMembershipResult STATUS} values the served
 * reset/confirm contract answers for unknown accounts and bogus keys
 * (#7851). The endpoints always answer HTTP 200 with a JSON body, so
 * the wire status — not the HTTP code — carries the verdict: an
 * unknown {@code POST /pwd/requestReset} account fails closed with
 * {@code AUTH_FAILED} (account lookup precedes the mail relay, which
 * the H2 cell does not provision), and bogus
 * {@code POST /pwd/validate/...}, {@code POST /pwd/reset/...}, and
 * {@code POST /registration/confirm/...} keys answer
 * {@code AUTH_FAILED} (no member for the key) or
 * {@code INVALID_RESET_KEY} (member found, key expired).
 */
const MEMBERSHIP_PWD_NEGATIVE_STATUSES = Object.freeze([
  "AUTH_FAILED",
  "INVALID_RESET_KEY",
]);

/**
 * Validates one membership password-reset/confirm response body (#7851):
 * a JSON object whose {@code status} names the served negative
 * contract. Dependency-free so both Playwright specs and plain
 * {@code node --test} unit tests can use it.
 *
 * @param {unknown} body parsed response body
 * @returns {string[]} validation errors, empty when the body is valid
 */
function validateMembershipPwdResult(body) {
  if (body === null || body === undefined || typeof body !== "object" || Array.isArray(body)) {
    return ["result must be an object"];
  }
  const status = String(body.status || "").toUpperCase();
  if (!MEMBERSHIP_PWD_NEGATIVE_STATUSES.includes(status)) {
    return [
      `status must be one of ${MEMBERSHIP_PWD_NEGATIVE_STATUSES.join(", ")} (unknown account / bogus key), got '${body.status}'`,
    ];
  }
  return [];
}

/**
 * Validates the {@code POST /rss/readExternalFeed} plaintext refusal
 * (#7851): {@code PSFeedService} only serves encrypted feed URLs, so a
 * plaintext probe must never come back with feed bytes. On a keyed cell
 * AES-decrypting the plaintext URL fails and the endpoint returns 200
 * with an empty body; when the cell rejects plaintext outright it
 * answers 404. Either is the served contract — anything else (a 200
 * with bytes, a 5xx) is a product failure. Dependency-free so both
 * Playwright specs and plain {@code node --test} unit tests can use it.
 *
 * @param {number} status HTTP status of the readExternalFeed response
 * @param {unknown} text response body text
 * @returns {string[]} validation errors, empty when the refusal holds
 */
function validateRssExternalRefusal(status, text) {
  if (status === 404) {
    return [];
  }
  if (status !== 200) {
    return [`plaintext feed URL must be refused (200 empty or 404), got HTTP ${status}`];
  }
  if (String(text || "") !== "") {
    return ["plaintext feed URL must answer an empty body (feed bytes must never come back unencrypted)"];
  }
  return [];
}

/**
 * @param {string} moduleDir module root (has {@code contracts/} and {@code frontend/})
 * @returns {string} absolute path of the results-matrix JSON schema
 */
function schemaPathFor(moduleDir) {
  return path.join(String(moduleDir), "contracts", SCHEMA_FILE);
}

module.exports = {
  MATRIX_SUITE,
  MATRIX_SPEC,
  SCHEMA_FILE,
  EXAMPLE_FILE,
  CASE_INTERACT,
  CASE_NAMES,
  RESULT_STATUSES,
  MATRIX_CELLS,
  OPERATION_NAME_PATTERN,
  SKIP_NO_DTS_BASE,
  SKIP_NO_DTS_HTTPS,
  skipNoDts,
  skipServiceDown,
  skipNoFixture,
  skipNoRetrieval,
  deliveryAuthHeader,
  REMAINING_OPERATIONS,
  tagForService,
  dtsBaseUrl,
  dtsContextUrl,
  dtsLivenessUrl,
  dtsServiceUrl,
  fixtureValue,
  buildRemainingRow,
  validateRemainingRow,
  BLOG_POST_SLOTS,
  validateBlogPostResult,
  MEMBERSHIP_PWD_NEGATIVE_STATUSES,
  validateMembershipPwdResult,
  validateRssExternalRefusal,
  schemaPathFor,
};
