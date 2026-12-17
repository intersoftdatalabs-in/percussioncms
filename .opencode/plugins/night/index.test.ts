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
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import {
  applyFreeModelFallback,
  applyGooglePlanFallbacks,
  applyNightDefaults,
  applyIcemanFallbacks,
  BEAM_FALLBACK_MODEL,
  consumeReloadSentinel,
  deniedShellReason,
  FREE_MODEL_CHAIN_AGENTS,
  FREE_MODEL_FALLBACK_CHAIN,
  freeModelChainFromEnv,
  GOOGLE_PLAN_FALLBACK_MODELS,
  isFreeModelUnavailableError,
  isGoogleQuotaExhaustedError,
  isIcemanFallbackError,
  nextFreeModelSpec,
  readActiveCooldown,
  reloadSentinelPath,
  shouldPreemptivelyFallbackFromCatalog,
  shouldPreemptivelyFallbackIcemanFromCatalog,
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

test("applyGooglePlanFallbacks switches google-ai-plan agents to muse ember / beam contributor and preserves overrides", () => {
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
    id: "muse-ember-1.1",
  })
  assert.deepEqual(store.get("security-audit")?.model, {
    providerID: "opencode-go",
    id: "muse-ember-1.1",
  })
  assert.deepEqual(store.get("triage")?.model, {
    providerID: "opencode-go",
    id: "beam-contributor",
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

test("applyNightDefaults tracks primary vs fallback work model env vars and iceman fallback", () => {
  const normalEnv: Record<string, string | undefined> = {}
  applyNightDefaults(normalEnv, false)
  assert.equal(normalEnv.NIGHT_GOOGLE_PLAN_FALLBACK, "0")
  assert.equal(normalEnv.NIGHT_WORK_MODEL_ID, "muse-ember-1.1")
  assert.equal(normalEnv.NIGHT_ICEMAN_FALLBACK, "0")

  const fallbackEnv: Record<string, string | undefined> = {}
  applyNightDefaults(fallbackEnv, true, true)
  assert.equal(fallbackEnv.NIGHT_GOOGLE_PLAN_FALLBACK, "1")
  assert.equal(fallbackEnv.NIGHT_WORK_MODEL_ID, "muse-ember-1.1")
  assert.equal(fallbackEnv.NIGHT_ICEMAN_FALLBACK, "1")
})

test("shouldPreemptivelyFallbackFromCatalog detects missing google-ai-plan when muse ember is available", () => {
  assert.equal(
    shouldPreemptivelyFallbackFromCatalog([
      { providerID: "google-ai-plan", id: "gemini-4-hydrogen", enabled: true },
      { providerID: "opencode-go", id: "muse-ember-1.1", enabled: true },
    ]),
    false,
  )
  assert.equal(
    shouldPreemptivelyFallbackFromCatalog([
      { providerID: "opencode-go", id: "muse-ember-1.1", enabled: true },
    ]),
    true,
  )
  assert.equal(
    shouldPreemptivelyFallbackFromCatalog([
      { providerID: "google-ai-plan", id: "gemini-4-hydrogen", enabled: false },
      { providerID: "opencode-go", id: "muse-ember-1.1", enabled: true },
    ]),
    true,
  )
})

test("isIcemanFallbackError detects quota/unavailable errors immediately and transient 429 on retry >= 2", () => {
  assert.equal(
    isIcemanFallbackError({ status: 404, message: "Model not found: opencode-go/iceman-contributor-free" }, undefined, 1),
    true,
  )
  assert.equal(
    isIcemanFallbackError({ status: 503 }, '{"error":"provider opencode-go unavailable"}', 1),
    true,
  )
  assert.equal(
    isIcemanFallbackError({ status: 429, message: "Too many requests" }, undefined, 1),
    false,
  )
  assert.equal(
    isIcemanFallbackError({ status: 429, message: "Too many requests" }, undefined, 2),
    true,
  )
})

test("applyIcemanFallbacks switches all iceman-contributor-free agents to beam-contributor and leaves others untouched", () => {
  const store = new Map<string, { model?: unknown }>([
    ...FREE_MODEL_CHAIN_AGENTS.map(
      (id): [string, { model?: unknown }] => [
        id,
        { model: { providerID: "opencode-go", id: "iceman-contributor-free" } },
      ],
    ),
    ["work", { model: { providerID: "opencode-go", id: "iceman-contributor-free" } }],
    ["erlang-fix", { model: { providerID: "opencode-go", id: "muse-ember-1.1" } }],
    ["work-deepseek", { model: { providerID: "opencode-go", id: "deepseek-v4.1-flash", variant: "high" } }],
    ["pr-follow-up", { model: { providerID: "anthropic", id: "claude-sonnet-5-5" } }],
  ])

  const editor = {
    get: (id: string) => store.get(id),
    update: (id: string, fn: (agent: { model?: unknown }) => void) => {
      const item = store.get(id)
      if (item) fn(item)
    },
  }

  const updated = applyIcemanFallbacks(editor)
  assert.deepEqual(updated, [...FREE_MODEL_CHAIN_AGENTS, "work"])
  for (const id of [...FREE_MODEL_CHAIN_AGENTS, "work"]) {
    assert.deepEqual(store.get(id)?.model, {
      providerID: BEAM_FALLBACK_MODEL.providerID,
      id: BEAM_FALLBACK_MODEL.id,
    })
  }
  assert.deepEqual(store.get("erlang-fix")?.model, { providerID: "opencode-go", id: "muse-ember-1.1" })
  assert.deepEqual(store.get("work-deepseek")?.model, {
    providerID: "opencode-go",
    id: "deepseek-v4.1-flash",
    variant: "high",
  })
  assert.deepEqual(store.get("pr-follow-up")?.model, { providerID: "anthropic", id: "claude-sonnet-5-5" })
})

test("shouldPreemptivelyFallbackIcemanFromCatalog detects missing/disabled iceman when beam-contributor is available", () => {
  assert.equal(
    shouldPreemptivelyFallbackIcemanFromCatalog([
      { providerID: "opencode-go", id: "iceman-contributor-free", enabled: true },
      { providerID: "opencode-go", id: "beam-contributor", enabled: true },
    ]),
    false,
  )
  assert.equal(
    shouldPreemptivelyFallbackIcemanFromCatalog([
      { providerID: "opencode-go", id: "beam-contributor", enabled: true },
    ]),
    true,
  )
  assert.equal(
    shouldPreemptivelyFallbackIcemanFromCatalog([
      { providerID: "opencode-go", id: "iceman-contributor-free", enabled: false },
      { providerID: "opencode-go", id: "beam-contributor", enabled: true },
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
    assert.equal(active.fallback_work_model, "muse-ember-1.1")

    const expired = await readActiveCooldown(markerFile, now + 60_001)
    assert.equal(expired, undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test("free-model chain order is iceman -> beam-contributor -> subq-savant-1.4-free -> muse-ember-1.1 -> deepseek", () => {
  assert.deepEqual(
    FREE_MODEL_FALLBACK_CHAIN.map((s) => s.id),
    ["iceman-contributor-free", "beam-contributor", "subq-savant-1.4-free", "muse-ember-1.1", "deepseek-v4.1-flash"],
  )
  assert.equal(nextFreeModelSpec("iceman-contributor-free")?.id, "beam-contributor")
  assert.equal(nextFreeModelSpec("beam-contributor")?.id, "subq-savant-1.4-free")
  assert.equal(nextFreeModelSpec("subq-savant-1.4-free")?.id, "muse-ember-1.1")
  assert.equal(nextFreeModelSpec("muse-ember-1.1")?.id, "deepseek-v4.1-flash")
  assert.equal(nextFreeModelSpec("deepseek-v4.1-flash"), undefined)
  assert.equal(nextFreeModelSpec("unknown-slug")?.id, "iceman-contributor-free")
  assert.ok(FREE_MODEL_CHAIN_AGENTS.includes("night-worker"))
})

test("isFreeModelUnavailableError detects model outage, ignores other providers", () => {
  assert.equal(isFreeModelUnavailableError({ status: 404, message: "model muse-ember-1.1-free unavailable" }), true)
  assert.equal(
    isFreeModelUnavailableError({ status: 503, message: "provider opencode-go unavailable for model X" }),
    true,
  )
  assert.equal(
    isFreeModelUnavailableError({ status: 429, message: "Too many requests", providerID: "opencode-go" }),
    false,
  )
  assert.equal(
    isFreeModelUnavailableError({ status: 404, message: "model unavailable", providerID: "anthropic" }),
    false,
  )
})

test("applyFreeModelFallback rewrites chain agents, preserves other providers", () => {
  const store = new Map<string, { model?: unknown }>([
    ["triage", { model: { providerID: "opencode-go", id: "muse-ember-1.1-free" } }],
    ["erlang-review", { model: { providerID: "opencode-go", id: "muse-ember-1.1-free" } }],
    ["preflight", { model: { providerID: "anthropic", id: "claude-sonnet-5-5" } }],
  ])
  const editor = {
    get: (id: string) => store.get(id),
    update: (id: string, fn: (agent: { model?: unknown }) => void) => {
      const item = store.get(id)
      if (item) fn(item)
    },
  }
  const updated = applyFreeModelFallback(editor, "subq-savant-1.4-free")
  assert.ok(updated.includes("triage"))
  assert.ok(updated.includes("erlang-review"))
  assert.deepEqual(store.get("triage")?.model, {
    providerID: "opencode-go",
    id: "subq-savant-1.4-free",
    variant: "high",
  })
  assert.deepEqual(store.get("preflight")?.model, { providerID: "anthropic", id: "claude-sonnet-5-5" })
  assert.ok(FREE_MODEL_CHAIN_AGENTS.includes("cycle-verify"))
})

test("freeModelChainFromEnv honors csv override", () => {
  assert.deepEqual(freeModelChainFromEnv({}), FREE_MODEL_FALLBACK_CHAIN.map((s) => s.id))
  assert.deepEqual(freeModelChainFromEnv({ NIGHT_FREE_MODEL_CHAIN: "subq-savant-1.4-free,deepseek-v4.1-flash" }), [
    "subq-savant-1.4-free",
    "deepseek-v4.1-flash",
  ])
})

test("deniedShellReason blocks -DskipTests and protected branch pushes", () => {
  assert.ok(deniedShellReason(["mvn clean install -DskipTests"]))
  assert.ok(deniedShellReason(["git push origin main"]))
  assert.equal(deniedShellReason(["git push --force-with-lease origin fix/main-menu"]), undefined)
})

test("reloadSentinelPath and consumeReloadSentinel atomically consume scratch/reload-agents", async () => {
  await mkdir(REPO_TMP, { recursive: true })
  const dir = await mkdtemp(join(REPO_TMP, "night-reload-test-"))
  try {
    const sentinel = reloadSentinelPath(dir)
    assert.equal(sentinel, join(dir, "scratch", "reload-agents"))
    assert.equal(await consumeReloadSentinel(sentinel), false)

    await mkdir(join(dir, "scratch"), { recursive: true })
    await writeFile(sentinel, "", "utf8")
    assert.equal(await consumeReloadSentinel(sentinel), true)
    assert.equal(await consumeReloadSentinel(sentinel), false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
