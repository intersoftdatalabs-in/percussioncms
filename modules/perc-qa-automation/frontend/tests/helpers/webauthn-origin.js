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

"use strict";

/**
 * Base-URL rewrite for WebAuthn (passkey) browser flows.
 *
 * Chromium rejects WebAuthn ceremonies on IP-literal origins entirely:
 * `navigator.credentials.create` fails with "127.0.0.1 is an invalid
 * domain" (SecurityError) no matter which rpId the server sends, because
 * an IP literal is not a valid registrable domain. The same cell served
 * as `http://localhost:<port>` is a secure-context loopback domain and
 * ceremonies succeed with rpId `localhost` (verified live, #8886).
 *
 * QA mode (`perc-devctl qa-up`) publishes `TEST_CMS_URL` as
 * `http://127.0.0.1:<port>`; the published port answers on `localhost`
 * too, so passkey specs rewrite just the hostname and keep the session
 * by carrying cookies to the localhost origin (see the passkey spec).
 *
 * Non-loopback bases (real hostnames / HTTPS deployments) are returned
 * unchanged, as are unparseable inputs.
 */
function toWebAuthnBaseUrl(baseUrl) {
  try {
    const url = new URL(String(baseUrl || ""));
    const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
    if (host === "127.0.0.1" || host === "::1") {
      url.hostname = "localhost";
    }
    return url.origin;
  } catch {
    return baseUrl;
  }
}

module.exports = { toWebAuthnBaseUrl };
