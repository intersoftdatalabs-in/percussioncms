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
 * Unit tests for the US3 remaining DTS-backed widget operations inventory
 * + row helpers (#7737 / parent #6238). No live CMS, no DTS cell, and no
 * seeded fixtures required: {@code npm run test:unit}.
 */

"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const {
  MATRIX_SUITE,
  MATRIX_SPEC,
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
  validateBlogPostResult,
  MEMBERSHIP_PWD_NEGATIVE_STATUSES,
  validateMembershipPwdResult,
  validateRssExternalRefusal,
} = require("../helpers/dts-remaining-interactions");

const MODULE_DIR = path.join(__dirname, "..", "..", "..");

function goodRow() {
  return buildRemainingRow(
    REMAINING_OPERATIONS.find((entry) => entry.name === "likes"),
    { [CASE_INTERACT]: "pass" },
    { spec: MATRIX_SPEC, updated: "2026-12-06" },
  );
}

function withEnv(name, value, fn) {
  const previous = process.env[name];
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
  try {
    fn();
  } finally {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
}

describe("dts-remaining-interactions helpers (#7737 / #7844 / #7851)", () => {
  it("pins a closed, duplicate-free inventory of remaining operations", () => {
    assert.equal(REMAINING_OPERATIONS.length, 9);
    const names = REMAINING_OPERATIONS.map((entry) => entry.name);
    assert.equal(new Set(names).size, names.length);
    for (const entry of REMAINING_OPERATIONS) {
      assert.match(entry.name, /^(likes|consent|blogTracker|archiveList|categories|tags|blogPost|rssExternal|membershipPwd)$/, `${entry.name} name`);
      assert.ok(entry.label.length > 0, `${entry.name} label`);
      assert.ok(entry.widget.length > 0, `${entry.name} widget`);
      // Deployment context (war name) pins where Tomcat serves the
      // operation — the matrix must not probe the DTS origin root.
      assert.ok(entry.context.length > 0, `${entry.name} context`);
      assert.ok(entry.root.startsWith("/"), `${entry.name} root`);
      assert.ok(entry.csrf.endsWith("/csrf"), `${entry.name} csrf probe`);
      assert.ok(entry.fixtureEnv.startsWith("DTS_FIXTURE_"), `${entry.name} fixture env`);
      assert.ok(entry.interaction.length > 0, `${entry.name} interaction`);
      assert.ok(tagForService(entry.name).startsWith("@dts-remaining-"), "per-operation tag");
    }
    // Contexts mirror the deployed war names: likes shares the comments
    // war (no csrf of its own, rides the sibling comment root); the
    // metadata operations share the metadata war; rssExternal rides the
    // feeds war and membershipPwd the membership war (both have their
    // own csrf probe).
    assert.deepEqual(
      Object.fromEntries(REMAINING_OPERATIONS.map((entry) => [entry.name, entry.context])),
      {
        likes: "perc-comments-services",
        consent: "perc-metadata-services",
        blogTracker: "perc-metadata-services",
        archiveList: "perc-metadata-services",
        categories: "perc-metadata-services",
        tags: "perc-metadata-services",
        blogPost: "perc-metadata-services",
        rssExternal: "feeds",
        membershipPwd: "perc-membership-services",
      },
    );
    const byName = new Map(REMAINING_OPERATIONS.map((entry) => [entry.name, entry]));
    assert.equal(byName.get("likes").root, "/likes", "likes root (comments war)");
    assert.equal(byName.get("likes").livenessRoot, "/comment", "likes liveness rides the sibling comment root");
    // Aggregation reads (#7844) share the metadata war root and probe;
    // the leaf selects the endpoint inside the shared interactor.
    for (const name of ["categories", "tags", "blogPost"]) {
      assert.equal(byName.get(name).root, "/metadata", `${name} root (metadata war)`);
      assert.equal(byName.get(name).livenessRoot, "/metadata", `${name} liveness rides the war csrf`);
      assert.equal(byName.get(name).csrf, "/metadata/csrf", `${name} csrf probe`);
    }
    assert.equal(byName.get("categories").widget, "percCategoryList", "categories proving widget");
    assert.equal(byName.get("tags").widget, "percTagList", "tags proving widget");
    assert.equal(byName.get("blogPost").widget, "percBlogPost", "blogPost proving widget");
    // New legs (#7851) prove the widgets whose shipped clients call the
    // newly covered roots.
    assert.equal(byName.get("rssExternal").widget, "percRss", "rssExternal proving widget");
    assert.equal(byName.get("rssExternal").root, "/rss", "rssExternal root (feeds war)");
    assert.equal(byName.get("rssExternal").csrf, "/rss/csrf", "rssExternal csrf probe");
    assert.equal(byName.get("membershipPwd").widget, "percRegistration", "membershipPwd proving widget");
    assert.equal(byName.get("membershipPwd").root, "/membership", "membershipPwd root (membership war)");
    assert.equal(byName.get("membershipPwd").csrf, "/membership/csrf", "membershipPwd csrf probe");
    assert.ok(SKIP_NO_DTS_BASE.includes("DTS_BASE_URL"), "skip names the missing env");
    assert.ok(
      SKIP_NO_DTS_BASE.includes("DTS_URL"),
      "skip names the banner alias (shared cell contract)",
    );
    assert.ok(
      skipNoDts(REMAINING_OPERATIONS[0]).includes("DTS_BASE_URL"),
      "no-cell skip names the missing env",
    );
    assert.ok(
      skipServiceDown(REMAINING_OPERATIONS[0], "https://dts.example").includes(
        "/perc-comments-services/comment/csrf",
      ),
      "likes service-down skip names the sibling war probe",
    );
    assert.ok(
      skipServiceDown(REMAINING_OPERATIONS[1], "https://dts.example").includes(
        "/perc-metadata-services/metadata/csrf",
      ),
      "metadata service-down skip names the war probe",
    );
    assert.ok(
      skipNoFixture(REMAINING_OPERATIONS[3], "index holds no blog rows").includes("no blog rows"),
      "fixture skip names the gap",
    );
    assert.ok(
      skipNoRetrieval(REMAINING_OPERATIONS[1], "export answered HTTP 401").includes("DTS_DELIVERY_PASSWORD"),
      "retrieval skip names the credential gap",
    );
    assert.ok(
      SKIP_NO_DTS_HTTPS.includes("DTS_HTTPS_URL"),
      "https skip names the missing origin env",
    );
    // Retrieval rides the same cell-provisioned deliverymanager credential
    // as the aggregate matrix (single source of truth, no drift).
    const aggregate = require("../helpers/dts-interaction-matrix");
    withEnv("DTS_DELIVERY_USER", undefined, () => {
      withEnv("DTS_DELIVERY_PASSWORD", undefined, () => {
        assert.deepEqual(deliveryAuthHeader(), aggregate.deliveryAuthHeader());
      });
    });
    withEnv("DTS_DELIVERY_USER", "qa_mgr", () => {
      withEnv("DTS_DELIVERY_PASSWORD", "qa_pw", () => {
        assert.deepEqual(deliveryAuthHeader(), aggregate.deliveryAuthHeader());
      });
    });
    assert.equal(fixtureValue(REMAINING_OPERATIONS[0]), "EnterpriseInvestments", "fixture default");
  });

  it("honors DTS_URL as an alias for DTS_BASE_URL (shared cell contract)", () => {
    withEnv("DTS_BASE_URL", undefined, () => {
      withEnv("DTS_URL", undefined, () => {
        assert.equal(dtsBaseUrl(), null, "no env: CMS-only cell skips");
      });
      withEnv("DTS_URL", "https://dts.example", () => {
        assert.equal(dtsBaseUrl().origin, "https://dts.example");
      });
    });
    withEnv("DTS_BASE_URL", "https://dts.example", () => {
      withEnv("DTS_URL", "http://127.0.0.1:9983/", () => {
        assert.equal(dtsBaseUrl().origin, "https://dts.example");
      });
    });
  });

  it("builds rows the validator accepts", () => {
    const row = goodRow();
    assert.equal(row.suite, MATRIX_SUITE);
    assert.deepEqual(row.cases, { [CASE_INTERACT]: "pass" });
    assert.equal(row.status, "pass");
    assert.equal(row.cell, MATRIX_CELLS[0]);
    assert.deepEqual(validateRemainingRow(row), []);
    assert.ok(CASE_NAMES.includes(CASE_INTERACT));
    assert.ok(RESULT_STATUSES.includes("skip"));
    const skipped = buildRemainingRow(
      REMAINING_OPERATIONS[0],
      { [CASE_INTERACT]: "skip" },
      { spec: MATRIX_SPEC, updated: "2026-12-06" },
    );
    assert.equal(skipped.status, "skip");
    assert.deepEqual(validateRemainingRow(skipped), []);
  });

  it("rejects rows that break the contract", () => {
    assert.ok(validateRemainingRow(null).length > 0);
    assert.ok(validateRemainingRow([]).length > 0);
    const extra = { ...goodRow(), bogus: 1 };
    assert.ok(validateRemainingRow(extra).some((e) => e.includes("unexpected property")));
    const badSuite = { ...goodRow(), suite: "dts-interaction-matrix" };
    assert.ok(validateRemainingRow(badSuite).length > 0);
    const badName = { ...goodRow(), contentType: "polls" };
    assert.ok(validateRemainingRow(badName).some((e) => e.includes("pinned remaining-operation")));
    const badCell = { ...goodRow(), cell: "cms-only" };
    assert.ok(validateRemainingRow(badCell).length > 0);
    const badCase = { ...goodRow(), cases: { [CASE_INTERACT]: "maybe" } };
    assert.ok(validateRemainingRow(badCase).length > 0);
    const missingCase = { ...goodRow(), cases: {} };
    assert.ok(validateRemainingRow(missingCase).length > 0);
    const wrongCase = { ...goodRow(), cases: { staticRender: "pass" } };
    assert.ok(validateRemainingRow(wrongCase).length > 0);
    const badStatus = { ...goodRow(), status: "unknown" };
    assert.ok(validateRemainingRow(badStatus).length > 0);
    const badDate = { ...goodRow(), updated: "12/06/2026" };
    assert.ok(validateRemainingRow(badDate).length > 0);
    assert.ok(OPERATION_NAME_PATTERN.test("likes"));
    assert.ok(!OPERATION_NAME_PATTERN.test("polls"), "aggregate services stay out of this matrix");
  });

  it("ships a schema covering the remaining suite and a valid example matrix", () => {
    const schemaPath = path.join(MODULE_DIR, "contracts", "results-matrix.schema.json");
    const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
    assert.equal(schema.title, "Content/widget results-matrix row");
    assert.ok(Array.isArray(schema.required) && schema.required.includes("contentType"));
    assert.ok(
      schema.properties.suite.enum.includes("dts-remaining-interactions"),
      "schema suite enum covers the remaining-operations matrix",
    );
    assert.ok(
      schema.properties.cell.enum.includes("dts-cell"),
      "schema cell enum covers the DTS cell",
    );
    assert.ok(
      schema.properties.cases.anyOf.some((branch) => (branch.required || []).includes("interact")),
      "schema cases cover the interact case",
    );
    const examplePath = path.join(MODULE_DIR, "contracts", "results-matrix-dts-remaining.example.json");
    const example = JSON.parse(fs.readFileSync(examplePath, "utf8"));
    assert.ok(Array.isArray(example) && example.length === 9);
    const contentTypePattern = new RegExp(schema.properties.contentType.pattern);
    for (const row of example) {
      assert.deepEqual(validateRemainingRow(row), []);
      // Helper validator and published JSON Schema agree: the example
      // rows pass both (Codex P2 on #7737 — the pre-existing pattern
      // rejected every US3 name).
      assert.ok(
        schema.properties.suite.enum.includes(row.suite),
        `schema suite enum covers ${row.suite}`,
      );
      assert.ok(
        contentTypePattern.test(row.contentType),
        `schema contentType pattern covers ${row.contentType}`,
      );
    }
  });

  it("builds operation URLs through the deployment context path", () => {
    const dts = new URL("http://127.0.0.1:9983/");
    const byName = new Map(REMAINING_OPERATIONS.map((entry) => [entry.name, entry]));
    // Same shape as the aggregate dtsServiceUrl: origin + context (war
    // name) + JAX-RS root, never the origin root.
    assert.equal(
      dtsContextUrl(dts, byName.get("likes")),
      "http://127.0.0.1:9983/perc-comments-services",
    );
    assert.equal(
      dtsLivenessUrl(dts, byName.get("likes")),
      "http://127.0.0.1:9983/perc-comments-services/comment/csrf",
    );
    assert.equal(
      dtsServiceUrl(dts, byName.get("likes")),
      "http://127.0.0.1:9983/perc-comments-services/likes",
    );
    assert.equal(
      dtsServiceUrl(dts, byName.get("consent")),
      "http://127.0.0.1:9983/perc-metadata-services/metadata",
    );
    // New legs (#7851) ride their own war roots.
    assert.equal(
      dtsLivenessUrl(dts, byName.get("rssExternal")),
      "http://127.0.0.1:9983/feeds/rss/csrf",
      "rssExternal liveness probe",
    );
    assert.equal(
      dtsServiceUrl(dts, byName.get("rssExternal")),
      "http://127.0.0.1:9983/feeds/rss",
      "rssExternal service base",
    );
    assert.equal(
      dtsLivenessUrl(dts, byName.get("membershipPwd")),
      "http://127.0.0.1:9983/perc-membership-services/membership/csrf",
      "membershipPwd liveness probe",
    );
    assert.equal(
      dtsServiceUrl(dts, byName.get("membershipPwd")),
      "http://127.0.0.1:9983/perc-membership-services/membership",
      "membershipPwd service base",
    );
    // Aggregation reads (#7844) share the metadata service base; the
    // leaf (categories/get, tags/get, blog/getCurrent) is appended by
    // the interactor, never baked into the entry root.
    for (const name of ["categories", "tags", "blogPost"]) {
      assert.equal(
        dtsLivenessUrl(dts, byName.get(name)),
        "http://127.0.0.1:9983/perc-metadata-services/metadata/csrf",
        `${name} liveness probe`,
      );
      assert.equal(
        dtsServiceUrl(dts, byName.get(name)),
        "http://127.0.0.1:9983/perc-metadata-services/metadata",
        `${name} service base`,
      );
    }
  });

  describe("validateBlogPostResult (#7876)", () => {
    it("accepts the empty result a fresh cell answers for an unknown page id", () => {
      assert.deepEqual(validateBlogPostResult({}), []);
      assert.deepEqual(
        validateBlogPostResult({ previous: null, current: null, next: null }),
        [],
      );
    });

    it("accepts present blog-entry objects and null slots", () => {
      assert.deepEqual(
        validateBlogPostResult({
          previous: { pageId: "/a" },
          current: { pageId: "/b" },
          next: null,
        }),
        [],
      );
    });

    it("rejects an unrelated non-array object answering HTTP 200", () => {
      const errors = validateBlogPostResult({ error: "failed" });
      assert.ok(errors.length > 0, "expected validation errors");
      assert.ok(
        errors.some((message) => message.includes("unexpected property 'error'")),
        `expected an unexpected-key error, got: ${errors.join("; ")}`,
      );
    });

    it("rejects unexpected top-level keys mixed into an otherwise valid result", () => {
      const errors = validateBlogPostResult({ current: { pageId: "/b" }, traceId: "abc" });
      assert.ok(
        errors.some((message) => message.includes("unexpected property 'traceId'")),
        `expected an unexpected-key error, got: ${errors.join("; ")}`,
      );
    });

    it("rejects non-object bodies outright", () => {
      for (const body of [null, undefined, [], [{ current: null }], "ok", 200]) {
        assert.deepEqual(validateBlogPostResult(body), ["result must be an object"], `body: ${JSON.stringify(body)}`);
      }
    });

    it("rejects slots holding primitives or arrays", () => {
      assert.deepEqual(validateBlogPostResult({ current: "entry" }), [
        "slot 'current' must hold a blog entry or null",
      ]);
      assert.deepEqual(validateBlogPostResult({ next: [{ pageId: "/c" }] }), [
        "slot 'next' must hold a blog entry or null",
      ]);
    });
  });

  describe("validateMembershipPwdResult (#7851)", () => {
    it("accepts the served negative statuses for unknown accounts and bogus keys", () => {
      for (const status of MEMBERSHIP_PWD_NEGATIVE_STATUSES) {
        assert.deepEqual(validateMembershipPwdResult({ status }), []);
        // Wire values compare case-insensitively (same convention as
        // the registration matrix isSuccessStatus helper).
        assert.deepEqual(validateMembershipPwdResult({ status: status.toLowerCase() }), []);
      }
    });

    it("rejects SUCCESS and unknown statuses outright", () => {
      for (const body of [{ status: "SUCCESS" }, { status: "MEMBER_EXISTS" }, { status: "" }, {}]) {
        const errors = validateMembershipPwdResult(body);
        assert.ok(errors.length > 0, `expected validation errors for ${JSON.stringify(body)}`);
        assert.ok(
          errors.some((message) => message.includes("status must be one of")),
          `expected a status error, got: ${errors.join("; ")}`,
        );
      }
    });

    it("rejects non-object bodies outright", () => {
      for (const body of [null, undefined, [], "AUTH_FAILED", 200]) {
        assert.deepEqual(validateMembershipPwdResult(body), ["result must be an object"], `body: ${JSON.stringify(body)}`);
      }
    });
  });

  describe("validateRssExternalRefusal (#7851)", () => {
    it("accepts the served refusal shapes (200 empty or 404)", () => {
      assert.deepEqual(validateRssExternalRefusal(200, ""), []);
      assert.deepEqual(validateRssExternalRefusal(404, ""), []);
      assert.deepEqual(validateRssExternalRefusal(404, "<html>not found</html>"), []);
    });

    it("rejects a 200 that carries feed bytes", () => {
      const errors = validateRssExternalRefusal(200, "<rss><channel /></rss>");
      assert.ok(errors.length > 0, "expected validation errors");
      assert.ok(
        errors.some((message) => message.includes("empty body")),
        `expected an empty-body error, got: ${errors.join("; ")}`,
      );
    });

    it("rejects unexpected HTTP statuses", () => {
      for (const status of [201, 302, 401, 500]) {
        const errors = validateRssExternalRefusal(status, "");
        assert.ok(errors.length > 0, `expected validation errors for HTTP ${status}`);
        assert.ok(
          errors.some((message) => message.includes("must be refused")),
          `expected a refusal error, got: ${errors.join("; ")}`,
        );
      }
    });
  });
});
