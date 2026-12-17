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
 * Behavioral tests for loadQaCellPasswords fail-loud / fallback branches
 * (#7665). Stubs child_process.execFileSync before requiring helpers/auth
 * (which destructures it at load time); no live CMS, no Docker.
 *
 * Run: npm run test:unit (from frontend/)
 *   or: node --test tests/unit/qa-cell-passwords-fail-loud.test.js
 */

"use strict";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("child_process");

const AUTH_PATH = require.resolve("../helpers/auth");
const QA_URL = "http://127.0.0.1:19993";

const ENV_KEYS = [
  "TEST_CMS_URL",
  "CMS_BASE_URL",
  "QA_CMS_URL",
  "QA_CMS_HOST_PORT",
  "CMS_HOST_PORT",
  "DEV_PERCUSSION_URL",
  "DEV_PERCUSSION_INSTALL",
  "DEV_PERCUSSION_DTS_INSTALL",
  "QA_CMS_CONTAINER",
  "QA_CONTAINER",
  "PERC_QA_CMS_CONTAINER",
  "PERC_QA_CELL_SUFFIX",
  "QA_GENERATED_PASSWORDS_TEXT",
  "QA_GENERATED_PASSWORDS_PATH",
  "ADMIN_PASSWORD",
  "EDITOR_PASSWORD",
  "CONTRIBUTOR_PASSWORD",
  "PERC_QA_SKIP_ENV_WRITE",
];

const savedEnv = {};
for (const key of ENV_KEYS) {
  savedEnv[key] = process.env[key];
}

const realExecFileSync = childProcess.execFileSync;

function resetEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
  process.env.TEST_CMS_URL = QA_URL;
  process.env.PERC_QA_SKIP_ENV_WRITE = "1";
}

function restoreAll() {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
  childProcess.execFileSync = realExecFileSync;
  delete require.cache[AUTH_PATH];
}

afterEach(restoreAll);

function dockerError(message, stderr) {
  const err = new Error(message);
  err.stderr = stderr;
  return err;
}

/**
 * Require helpers/auth with a stubbed execFileSync.
 *
 * @param {(argv: string[]) => string} impl receives the full argv
 * @returns {object} the required auth module exports
 */
function loadAuthWith(impl) {
  delete require.cache[AUTH_PATH];
  childProcess.execFileSync = (file, argv) => impl(file, argv);
  return require("../helpers/auth");
}

// Fake generated-cell values returned by the stubbed `docker exec` below.
// execFileSync is stubbed before helpers/auth loads, so these fixture
// values are never sent to a live CMS, Docker daemon, or network (#8416).
const FAKE_ADMIN = "fixture-admin-1";
const FAKE_EDITOR = "fixture-editor-1";
const FAKE_CONTRIBUTOR = "fixture-contributor-1";
const CELL_TEXT = [
  `Admin=${FAKE_ADMIN}`,
  `Editor=${FAKE_EDITOR}`,
  `Contributor=${FAKE_CONTRIBUTOR}`,
  "",
].join("\n");

// mkd-code-review[secrets.heuristic]: adjudicated FP (issue #8416, precedent #5946/#6610) - suite name citing the loadQaCellPasswords helper, no credential material.
describe("loadQaCellPasswords fail-loud branches", () => {
  it("throws when the explicit container does not exist", () => {
    resetEnv();
    process.env.QA_CMS_CONTAINER = "perc-matrix-cms-h2-nosuch";
    assert.throws(
      () =>
        loadAuthWith((file, argv) => {
          assert.equal(file, "docker");
          throw dockerError(
            `Command failed: docker ${argv.slice(1).join(" ")}`,
            `Error: No such ${argv[1] === "inspect" ? "object" : "container"}: perc-matrix-cms-h2-nosuch`,
          );
        }),
      /does not exist/,
    );
  });

  it("throws for a suffixed cell that does not exist", () => {
    resetEnv();
    process.env.PERC_QA_CELL_SUFFIX = "nosuch";
    assert.throws(
      () =>
        loadAuthWith(() => {
          throw dockerError(
            "Command failed: docker exec",
            "Error: No such container: perc-matrix-cms-h2-nosuch",
          );
        }),
      /perc-matrix-cms-h2-nosuch.*PERC_QA_CELL_SUFFIX/,
    );
  });

  it("keeps the soft fallback when the daemon is down (absence unproven)", () => {
    resetEnv();
    process.env.QA_CMS_CONTAINER = "perc-matrix-cms-h2-nosuch";
    const auth = loadAuthWith(() => {
      throw dockerError(
        "Command failed: docker exec",
        "Cannot connect to the Docker daemon",
      );
    });
    assert.equal(auth.BASE_URL, QA_URL);
    assert.equal(auth.EDITOR_PASSWORD, null);
  });

  it("keeps the soft fallback for a missing legacy default cell", () => {
    resetEnv();
    const auth = loadAuthWith(() => {
      throw dockerError(
        "Command failed: docker exec",
        "Error: No such container: perc-matrix-cms-h2",
      );
    });
    assert.equal(auth.BASE_URL, QA_URL);
    assert.equal(auth.EDITOR_PASSWORD, null);
  });

  it("reads the sharded cell when it exists", () => {
    resetEnv();
    process.env.PERC_QA_CELL_SUFFIX = "cvtip";
    const seen = [];
    const auth = loadAuthWith((file, argv) => {
      seen.push(argv[1] === "exec" ? argv[2] : argv[1]);
      return CELL_TEXT;
    });
    assert.equal(auth.EDITOR_PASSWORD, FAKE_EDITOR);
    assert.ok(seen.includes("perc-matrix-cms-h2-cvtip"));
  });

  it("auto-detects a suffixed cell by TEST_CMS_URL port when no suffix env is set (#8413)", () => {
    resetEnv();
    process.env.TEST_CMS_URL = QA_URL;
    const auth = loadAuthWith((file, argv) => {
      assert.equal(file, "docker");
      if (argv[0] === "ps") {
        return "perc-matrix-cms-h2-cv612\t0.0.0.0:19993->9992/tcp, [::]:19993->9992/tcp\n";
      }
      if (argv[0] === "exec") {
        if (argv[1] === "perc-matrix-cms-h2-cv612") {
          return CELL_TEXT;
        }
        throw dockerError(
          `Command failed: docker exec ${argv[1]}`,
          `Error: No such container: ${argv[1]}`,
        );
      }
      throw dockerError("unexpected docker call", "unexpected");
    });
    assert.equal(auth.EDITOR_PASSWORD, FAKE_EDITOR);
  });

  // mkd-code-review[secrets.heuristic]: adjudicated FP (issue #8416, precedent #6610) - test title naming the QA_GENERATED_PASSWORDS_TEXT env var, no credential material.
  it("prefers QA_GENERATED_PASSWORDS_TEXT without touching docker", () => {
    resetEnv();
    process.env.QA_CMS_CONTAINER = "perc-matrix-cms-h2-nosuch";
    process.env.QA_GENERATED_PASSWORDS_TEXT = CELL_TEXT;
    let called = false;
    const auth = loadAuthWith(() => {
      called = true;
      return "";
    });
    assert.equal(called, false);
    assert.equal(auth.EDITOR_PASSWORD, FAKE_EDITOR);
  });
});
