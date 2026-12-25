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
 * Best-effort Playwright step helpers (issue #9046).
 *
 * <p>Guarded UI interactions (row click retries after a list re-render,
 * {@code networkidle} settle waits, optional folder-icon clicks) may
 * legitimately fail and be recovered by the caller. The failure must stay
 * <em>visible</em> instead of being silently swallowed: each caught error is
 * reported through an injectable reporter (default {@code console.warn}) and
 * returned to the caller so it can continue or assert. {@link retryOnce}
 * reports the first failed attempt and surfaces both failures when the retry
 * also fails.</p>
 */

"use strict";

/**
 * @param {string} label
 * @param {unknown} err
 */
function defaultReport(label, err) {
  const message = err && err.message ? err.message : String(err);
  console.warn(`[best-effort] ${label}: ${message}`);
}

/**
 * Run a best-effort action, reporting (never swallowing) a failure.
 *
 * @param {string} label identifies the guarded step in logs
 * @param {() => Promise<T>|T} action
 * @param {{ onFailure?: (label: string, err: unknown) => void }} [options]
 * @returns {Promise<{ ok: boolean, value?: T, error: unknown }>}
 * @template T
 */
async function bestEffort(label, action, options = {}) {
  const report = options.onFailure || defaultReport;
  try {
    const value = await action();
    return { ok: true, value, error: null };
  } catch (error) {
    report(label, error);
    return { ok: false, value: undefined, error };
  }
}

/**
 * Run an action once, and on failure report attempt 1 and retry once.
 * Returns the value from whichever attempt succeeds; when both attempts fail,
 * throws an error naming both failure messages (failure visibility).
 *
 * @param {string} label identifies the guarded step in logs / thrown error
 * @param {() => Promise<T>|T} action
 * @param {{ onFailure?: (label: string, err: unknown) => void }} [options]
 * @returns {Promise<T>}
 * @template T
 */
async function retryOnce(label, action, options = {}) {
  const report = options.onFailure || defaultReport;
  try {
    return await action();
  } catch (first) {
    report(`${label} (attempt 1)`, first);
    try {
      return await action();
    } catch (second) {
      const firstMessage =
        first && first.message ? first.message : String(first);
      const secondMessage =
        second && second.message ? second.message : String(second);
      const error = new Error(
        `${label} failed twice; attempt 1: ${firstMessage}; retry: ${secondMessage}`,
      );
      error.cause = second;
      throw error;
    }
  }
}

module.exports = { bestEffort, retryOnce };
