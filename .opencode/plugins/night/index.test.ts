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

import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import {
  applyGooglePlanFallbacks,
  applyNightDefaults,
  deniedShellReason,
  GOOGLE_PLAN_FALLBACK_MODELS,
  isGoogleQuotaExhaustedError,
  readActiveCooldown,
  shouldPreemptivelyFallbackFromCatalog,
  writeCooldownMarker,
} from "./index.ts"

const REPO_TMP = resolve(dirname(fileURLToPath(import.meta.url)), "../../../tmp")

test("isGoogleQuotaExhaustedError detects explicit quota/allowance messages immediately", () => {
  assert.equal(
    isGoogleQuotaExhaustedError(
      { status: 429, message: "Monthly quota allowance exceeded for google-ai-plan" },
      undefined,
      1,
    ),
    true,
  )
  assert.equal(
    isGoogleQuotaExhaustedError(
      { status: 403 },
      '{"error":{"status":"RESOURCE_EXHAUSTED","message":"Quota exceeded"}}',
      1,
    ),
    true,
  )
})

test("isGoogleQuotaExhaustedError allows one transient 429 before triggering on retry >= 2", () => {
  assert.equal(
    isGoogleQuotaExhaustedError({ status: 429, message: "Too many requests" }, undefined, 1),
    false,
  )
  assert.equal(
    isGoogleQuotaExhaustedError({ status: 429, message: "Too many requests" }, undefined, 2),
    true,
  )
})

test("applyGooglePlanFallbacks switches google-ai-plan agents to muse spark / muse ember and preserves overrides", () => {
  const store = new Map<string, { model?: unknown }>([
    ["work", { model: { providerID: "google-ai-plan", id: "gemini-4-hydrogen", variant: "medium" } }],
    ["security-audit", { model: { providerID: "google-ai-plan", id: "gemini-4-hydrogen", variant: "high" } }],
    ["triage", { model: { providerID: "google-ai-plan", id: "gemini-4-neon", variant: "low" } }],
    ["pr-follow-up", { model: { providerID: "anthropic", id: "claude-sonnet-5-5" } }],
  ])

  const editor = {
    get: (id: string) => store.get(id),
    update: (id: string, fn: (agent: { model?: unknown }) => void) => {
      const item = store.get(id)
      if (item) fn(item)
    },
  }

  const updated = applyGooglePlanFallbacks(editor)
  assert.deepEqual(updated, ["work", "security-audit", "triage"])
  assert.deepEqual(store.get("work")?.model, {
    providerID: "opencode-go",
    id: "muse-spark-1.3-contributor",
    variant: "high",
  })
  assert.deepEqual(store.get("security-audit")?.model, {
    providerID: "opencode-go",
    id: "muse-spark-1.3-contributor",
    variant: "high",
  })
  assert.deepEqual(store.get("triage")?.model, {
    providerID: "opencode-go",
    id: "muse-ember-1.1-free",
  })
  assert.deepEqual(store.get("pr-follow-up")?.model, { providerID: "anthropic", id: "claude-sonnet-5-5" })
  assert.ok("pr-cluster" in GOOGLE_PLAN_FALLBACK_MODELS)
  assert.ok("erlang-fix" in GOOGLE_PLAN_FALLBACK_MODELS)
  assert.deepEqual(GOOGLE_PLAN_FALLBACK_MODELS["work-deepseek"], {
    providerID: "opencode-go",
    id: "deepseek-v4.1-flash",
    variant: "high",
  })
})

test("applyNightDefaults tracks primary vs fallback work model env vars", () => {
  const normalEnv: Record<string, string | undefined> = {}
  applyNightDefaults(normalEnv, false)
  assert.equal(normalEnv.NIGHT_GOOGLE_PLAN_FALLBACK, "0")
  assert.equal(normalEnv.NIGHT_WORK_MODEL_ID, "muse-spark-1.3-contributor")

  const fallbackEnv: Record<string, string | undefined> = {}
  applyNightDefaults(fallbackEnv, true)
  assert.equal(fallbackEnv.NIGHT_GOOGLE_PLAN_FALLBACK, "1")
  assert.equal(fallbackEnv.NIGHT_WORK_MODEL_ID, "muse-spark-1.3-contributor")
})

test("shouldPreemptivelyFallbackFromCatalog detects missing google-ai-plan when muse spark is available", () => {
  assert.equal(
    shouldPreemptivelyFallbackFromCatalog([
      { providerID: "google-ai-plan", id: "gemini-4-hydrogen", enabled: true },
      { providerID: "opencode-go", id: "muse-spark-1.3-contributor", enabled: true },
    ]),
    false,
  )
  assert.equal(
    shouldPreemptivelyFallbackFromCatalog([
      { providerID: "opencode-go", id: "muse-spark-1.3-contributor", enabled: true },
    ]),
    true,
  )
  assert.equal(
    shouldPreemptivelyFallbackFromCatalog([
      { providerID: "google-ai-plan", id: "gemini-4-hydrogen", enabled: false },
      { providerID: "opencode-go", id: "muse-spark-1.3-contributor", enabled: true },
    ]),
    true,
  )
})

test("writeCooldownMarker and readActiveCooldown honor expiry", async () => {
  await mkdir(REPO_TMP, { recursive: true })
  const dir = await mkdtemp(join(REPO_TMP, "night-plugin-test-"))
  try {
    const markerFile = join(dir, "scratch", "google-ai-plan-quota.json")
    const now = 1_700_000_000_000
    await writeCooldownMarker(markerFile, "http_429", now, 60_000)
    const active = await readActiveCooldown(markerFile, now + 30_000)
    assert.ok(active)
    assert.equal(active.reason, "http_429")
    assert.equal(active.fallback_work_model, "muse-spark-1.3-contributor")

    const expired = await readActiveCooldown(markerFile, now + 60_001)
    assert.equal(expired, undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("deniedShellReason blocks -DskipTests and protected branch pushes", () => {
  assert.ok(deniedShellReason(["mvn clean install -DskipTests"]))
  assert.ok(deniedShellReason(["git push origin main"]))
  assert.equal(deniedShellReason(["git push --force-with-lease origin fix/main-menu"]), undefined)
})
