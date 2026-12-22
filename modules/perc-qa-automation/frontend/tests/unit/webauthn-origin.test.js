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
 * Unit tests for the WebAuthn origin rewrite helper (#8886): Chromium
 * rejects WebAuthn ceremonies on IP-literal origins, so loopback-IP QA
 * bases are rewritten to the localhost hostname (same published port).
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { toWebAuthnBaseUrl } = require("../helpers/webauthn-origin");

describe("toWebAuthnBaseUrl", () => {
  it("rewrites the 127.0.0.1 QA hostname to localhost, keeping scheme and port", () => {
    assert.equal(
      toWebAuthnBaseUrl("http://127.0.0.1:9993"),
      "http://localhost:9993",
    );
    assert.equal(
      toWebAuthnBaseUrl("http://127.0.0.1:9993/"),
      "http://localhost:9993",
    );
  });

  it("rewrites the ::1 loopback IP hostname to localhost", () => {
    assert.equal(
      toWebAuthnBaseUrl("http://[::1]:9993"),
      "http://localhost:9993",
    );
  });

  it("leaves localhost and real hostnames unchanged", () => {
    assert.equal(
      toWebAuthnBaseUrl("http://localhost:9993"),
      "http://localhost:9993",
    );
    assert.equal(
      toWebAuthnBaseUrl("https://cms.example.com:8443"),
      "https://cms.example.com:8443",
    );
  });

  it("passes unparseable input through unchanged", () => {
    assert.equal(toWebAuthnBaseUrl(""), "");
    assert.equal(toWebAuthnBaseUrl(undefined), undefined);
    assert.equal(toWebAuthnBaseUrl("not a url"), "not a url");
  });
});
