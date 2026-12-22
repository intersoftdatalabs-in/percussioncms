/**
 * Unit tests for S3 empty-credentials footer warning pure helpers (no live CMS).
 *
 * Run from modules/perc-qa-automation/frontend:
 *   npm run test:unit
 *   node --test tests/unit/s3-empty-credentials-warning.test.js
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  PRODUCT_ISSUE,
  MESSAGE_KEYS,
  EN_US_CATALOG,
  SELECTORS,
  messageFnFromCatalog,
  collectEmptyS3CredentialFields,
  buildS3EmptyCredentialsWarning,
  isS3EmptyCredentialsWarningText,
  s3WarningSurfaceSkipReason,
} = require("../helpers/s3-empty-credentials-warning");

describe("s3-empty-credentials-warning helpers", () => {
  it("exposes product issue, I18N keys, and footer selectors", () => {
    assert.equal(PRODUCT_ISSUE, 2284);
    assert.equal(SELECTORS.accessKey, "#perc-access-key");
    assert.equal(SELECTORS.footerAlert, "#percFooterAlertTarget");
    assert.equal(
      MESSAGE_KEYS.emptyCredentialsWarning,
      "perc.ui.publish.servers.s3@Empty credentials warning",
    );
    assert.ok(EN_US_CATALOG[MESSAGE_KEYS.accessKey]);
  });

  it("collectEmptyS3CredentialFields lists Access/Security when blank", () => {
    assert.deepEqual(
      collectEmptyS3CredentialFields({
        accessKey: "",
        secretKey: "  ",
        arnRole: "",
        useAssumeRole: false,
      }),
      ["Access Key", "Security Key"],
    );
  });

  it("collectEmptyS3CredentialFields includes Role ARN only when Assume Role is on", () => {
    assert.deepEqual(
      collectEmptyS3CredentialFields({
        accessKey: "AKIA",
        secretKey: "secret",
        arnRole: "",
        useAssumeRole: true,
      }),
      ["Role ARN"],
    );
    assert.deepEqual(
      collectEmptyS3CredentialFields({
        accessKey: "AKIA",
        secretKey: "secret",
        arnRole: "",
        useAssumeRole: false,
      }),
      [],
    );
  });

  it("buildS3EmptyCredentialsWarning matches product footer copy (en-us catalog)", () => {
    assert.equal(buildS3EmptyCredentialsWarning([]), null);
    assert.equal(buildS3EmptyCredentialsWarning(null), null);
    const msg = buildS3EmptyCredentialsWarning(["Access Key", "Security Key"]);
    assert.ok(msg.includes("Amazon S3 fields are empty (Access Key, Security Key)"));
    assert.ok(msg.includes("Save will proceed"));
    assert.ok(msg.includes("HttpPutResponseHopLimit >= 2"));
    assert.ok(isS3EmptyCredentialsWarningText(msg));
  });

  it("resolves labels and warning body via custom I18N catalog (non-en)", () => {
    const de = messageFnFromCatalog({
      [MESSAGE_KEYS.accessKey]: "Zugriffsschlüssel",
      [MESSAGE_KEYS.securityKey]: "Sicherheitsschlüssel",
      [MESSAGE_KEYS.roleArn]: "Rollen-ARN",
      [MESSAGE_KEYS.emptyCredentialsWarning]:
        "Amazon-S3-Felder sind leer ({0}). Speichern fährt fort; HttpPutResponseHopLimit >= 2.",
    });
    const empty = collectEmptyS3CredentialFields(
      { accessKey: "", secretKey: "", useAssumeRole: false },
      de,
    );
    assert.deepEqual(empty, ["Zugriffsschlüssel", "Sicherheitsschlüssel"]);
    const msg = buildS3EmptyCredentialsWarning(empty, de);
    assert.ok(msg.includes("Amazon-S3-Felder sind leer (Zugriffsschlüssel, Sicherheitsschlüssel)"));
    assert.ok(isS3EmptyCredentialsWarningText(msg, de));
    // en-us matcher must not falsely accept German copy
    assert.equal(isS3EmptyCredentialsWarningText(msg), false);
  });

  it("documented-precondition skip reason embeds durable issue URL", () => {
    const reason = s3WarningSurfaceSkipReason("no Add Server");
    assert.ok(reason.includes("skip-documented-precondition"));
    assert.ok(reason.includes("not provisionable"));
    // Parse the embedded URL (host + path) instead of substring-matching the
    // full URL string — avoids js/incomplete-url-substring-sanitization.
    const urlToken = reason.match(/https:\/\/\S+/)?.[0];
    assert.ok(urlToken, "expected absolute product-issue URL in skip reason");
    const u = new URL(urlToken);
    assert.equal(u.hostname, "github.com");
    assert.equal(
      u.pathname,
      `/intersoftdatalabs-in/percussioncms/issues/${PRODUCT_ISSUE}`,
    );
  });

  it("live spec has no empty catch handlers (#8885)", () => {
    const specPath = path.join(
      __dirname,
      "..",
      "bugs",
      "bug-2284-s3-empty-credentials-warning.spec.js",
    );
    const src = fs.readFileSync(specPath, "utf8");
    assert.equal(
      /\.catch\(\(\)\s*=>\s*\{\s*\}\)/.test(src),
      false,
      "spec must not swallow failures with an empty promise catch handler",
    );
    assert.equal(
      /catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(src),
      false,
      "spec must not swallow failures with an empty catch block",
    );
  });
});
