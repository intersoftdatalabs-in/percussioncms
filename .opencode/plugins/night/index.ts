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

import { Model, Plugin } from "@opencode/plugin"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, posix } from "node:path"

const REPO_SLUG = "intersoft-workspace-percussioncms"
const COMPONENT = "night-issue-prs"

/**
 * V2 plugin id. Stable across reloads; plugin storage is scoped by this value.
 */
const PLUGIN_ID = "intersoft.percussioncms.night"

export const GOOGLE_PLAN_PROVIDER_ID = "google-ai-plan"
export const OPENCODE_GO_PROVIDER_ID = "opencode-go"
export const ICEMAN_MODEL_ID = "iceman-contributor-free"
export const BEAM_FALLBACK_MODEL_ID = "beam-contributor"
export const SUBQ_FALLBACK_MODEL_ID = "subq-savant-1.4-free"
export const PRIMARY_WORK_MODEL_ID = "muse-ember-1.1"
export const FALLBACK_WORK_MODEL_ID = "muse-ember-1.1"
export const DEEPSEEK_WORK_MODEL_ID = "deepseek-v4.1-flash"
export const MUSE_EMBER_MODEL_ID = "muse-ember-1.1"
export const QUOTA_MARKER_FILENAME = "google-ai-plan-quota.json"
export const ICEMAN_QUOTA_MARKER_FILENAME = "iceman-contributor-quota.json"
export const RELOAD_SENTINEL_FILENAME = "reload-agents"
export const DEFAULT_QUOTA_COOLDOWN_MS = 6 * 60 * 60 * 1000

export interface FallbackModelSpec {
  readonly providerID: string
  readonly id: string
  readonly variant?: string
}

export const BEAM_FALLBACK_MODEL: FallbackModelSpec = {
  providerID: OPENCODE_GO_PROVIDER_ID,
  id: BEAM_FALLBACK_MODEL_ID,
}

export interface QuotaMarker {
  readonly provider: string
  readonly exhausted_at: number
  readonly cooldown_until: number
  readonly reason: string
  readonly fallback_provider: string
  readonly fallback_work_model: string
}

/**
 * Cross-provider fallbacks when `google-ai-plan` quota is met or the
 * provider is unavailable on the host. Editing phases fall back to Muse Ember 1.1;
 * the DeepSeek A/B seat (`work-deepseek`) falls back to the same DeepSeek model
 * so seat parity (and its `model:deepseek-v4.1-flash` label) survives a blanket
 * override; triage falls back to Beam Contributor (muse-ember-1.1-free was
 * retired 2026-12-16).
 */
export const GOOGLE_PLAN_FALLBACK_MODELS: Readonly<Record<string, FallbackModelSpec>> = {
  work: { providerID: OPENCODE_GO_PROVIDER_ID, id: FALLBACK_WORK_MODEL_ID },
  "work-deepseek": { providerID: OPENCODE_GO_PROVIDER_ID, id: DEEPSEEK_WORK_MODEL_ID, variant: "high" },
  "security-audit": { providerID: OPENCODE_GO_PROVIDER_ID, id: FALLBACK_WORK_MODEL_ID },
  "pr-follow-up": { providerID: OPENCODE_GO_PROVIDER_ID, id: FALLBACK_WORK_MODEL_ID },
  "pr-cluster": { providerID: OPENCODE_GO_PROVIDER_ID, id: FALLBACK_WORK_MODEL_ID },
  "erlang-fix": { providerID: OPENCODE_GO_PROVIDER_ID, id: FALLBACK_WORK_MODEL_ID },
  triage: { providerID: OPENCODE_GO_PROVIDER_ID, id: BEAM_FALLBACK_MODEL_ID },
}

/**
 * Free-model fallback chain for `opencode-go` review/orchestration agents.
 * Order: Iceman Contributor → Beam Contributor → SubQ Savant → Muse Ember → DeepSeek.
 */
export const FREE_MODEL_FALLBACK_CHAIN: readonly FallbackModelSpec[] = [
  { providerID: OPENCODE_GO_PROVIDER_ID, id: ICEMAN_MODEL_ID },
  { providerID: OPENCODE_GO_PROVIDER_ID, id: BEAM_FALLBACK_MODEL_ID },
  { providerID: OPENCODE_GO_PROVIDER_ID, id: SUBQ_FALLBACK_MODEL_ID, variant: "high" },
  { providerID: OPENCODE_GO_PROVIDER_ID, id: MUSE_EMBER_MODEL_ID },
  { providerID: OPENCODE_GO_PROVIDER_ID, id: DEEPSEEK_WORK_MODEL_ID, variant: "high" },
]

/** Sub-agents whose primary model is a chain entry (host/orchestration/verify/review). */
export const FREE_MODEL_CHAIN_AGENTS: readonly string[] = [
  "night-worker",
  "triage",
  "preflight",
  "reconcile",
  "peer-pr-review",
  "erlang-review",
  "cycle-verify",
]

export const ALL_NIGHT_AGENTS: readonly string[] = [
  ...FREE_MODEL_CHAIN_AGENTS,
  "work",
  "work-deepseek",
  "security-audit",
  "pr-follow-up",
  "pr-cluster",
  "erlang-fix",
]

const DEFAULT_FALLBACK_MODEL: FallbackModelSpec = {
  providerID: OPENCODE_GO_PROVIDER_ID,
  id: FALLBACK_WORK_MODEL_ID,
}

const EXPLICIT_QUOTA_EXHAUSTED_RE =
  /quota|allowance|monthly\s+limit|resource_exhausted|insufficient_quota|exceeded\s+your\s+(?:current\s+)?quota|usage\s+limit|billing/i

const RATE_LIMIT_TEXT_RE = /rate[-_\s]?limit|too\s+many\s+requests|429/i

function defaultWorktreePath(): string {
  return join(homedir(), ".opencode", "worktrees", REPO_SLUG, COMPONENT)
}

function defaultReportPath(): string {
  // Relative to the night worktree. posix.join keeps the report path stable
  // in prompts and reports regardless of the host OS.
  return posix.join("scratch", "night-report.md")
}

export function quotaMarkerPath(worktreePath = process.env.NIGHT_WORKTREE_PATH || defaultWorktreePath()): string {
  return join(worktreePath, "scratch", QUOTA_MARKER_FILENAME)
}

export function icemanQuotaMarkerPath(worktreePath = process.env.NIGHT_WORKTREE_PATH || defaultWorktreePath()): string {
  return join(worktreePath, "scratch", ICEMAN_QUOTA_MARKER_FILENAME)
}

export function reloadSentinelPath(worktreePath = process.env.NIGHT_WORKTREE_PATH || defaultWorktreePath()): string {
  return join(worktreePath, "scratch", RELOAD_SENTINEL_FILENAME)
}

/**
 * Atomically check and clear the operator reload sentinel (`scratch/reload-agents`).
 * Returns true if the sentinel existed and was removed.
 */
export async function consumeReloadSentinel(sentinelPath: string): Promise<boolean> {
  try {
    await unlink(sentinelPath)
    return true
  } catch {
    return false
  }
}

function parseCooldownEnv(raw: string | undefined): number {
  if (!raw) return DEFAULT_QUOTA_COOLDOWN_MS
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_QUOTA_COOLDOWN_MS
  return Math.floor(parsed * 1000)
}

export function resolveCooldownMs(env: Record<string, string | undefined> = process.env): number {
  return parseCooldownEnv(env.NIGHT_GOOGLE_QUOTA_COOLDOWN_SECS)
}

export function resolveIcemanCooldownMs(env: Record<string, string | undefined> = process.env): number {
  return parseCooldownEnv(env.NIGHT_ICEMAN_QUOTA_COOLDOWN_SECS)
}

function detectNightSession(): boolean {
  return Boolean(
    process.env.NIGHT_WORKTREE_PATH ||
      process.env.NIGHT_BASE_BRANCH ||
      process.env.NIGHT_REPORT_PATH,
  )
}

export function applyNightDefaults(
  env: Record<string, string | undefined>,
  fallbackActive = false,
  icemanFallbackActive = false,
): void {
  if (!env.NIGHT_WORKTREE_PATH) env.NIGHT_WORKTREE_PATH = defaultWorktreePath()
  if (!env.NIGHT_BASE_BRANCH) env.NIGHT_BASE_BRANCH = "main"
  if (!env.NIGHT_REPORT_PATH) env.NIGHT_REPORT_PATH = defaultReportPath()
  if (!env.NIGHT_OPERATOR) env.NIGHT_OPERATOR = "opencode"
  if (!env.NIGHT_CODING_TOOL) env.NIGHT_CODING_TOOL = "OpenCode"
  if (!("NIGHT_MODEL_ID" in env)) env.NIGHT_MODEL_ID = ""
  if (!("NIGHT_CODING_TOOL_VERSION" in env)) env.NIGHT_CODING_TOOL_VERSION = ""
  if (fallbackActive) {
    env.NIGHT_GOOGLE_PLAN_FALLBACK = "1"
    env.NIGHT_WORK_MODEL_ID = FALLBACK_WORK_MODEL_ID
  } else {
    if (!("NIGHT_GOOGLE_PLAN_FALLBACK" in env)) env.NIGHT_GOOGLE_PLAN_FALLBACK = "0"
    if (!env.NIGHT_WORK_MODEL_ID) env.NIGHT_WORK_MODEL_ID = PRIMARY_WORK_MODEL_ID
  }
  if (icemanFallbackActive) {
    env.NIGHT_ICEMAN_FALLBACK = "1"
  } else if (!("NIGHT_ICEMAN_FALLBACK" in env)) {
    env.NIGHT_ICEMAN_FALLBACK = "0"
  }
}

export function formatModelRefString(spec: FallbackModelSpec): string {
  return spec.variant ? `${spec.providerID}/${spec.id}#${spec.variant}` : `${spec.providerID}/${spec.id}`
}

export function fallbackSpecForAgent(agentId: string): FallbackModelSpec {
  return GOOGLE_PLAN_FALLBACK_MODELS[agentId] ?? DEFAULT_FALLBACK_MODEL
}

const FREE_MODEL_UNAVAILABLE_RE =
  /model\s+.*(?:unavailable|not\s+found|unknown|disabled)|(?:unavailable|unknown)\s+model|model_not_found|model_disabled|provider\s+.*unavailable|no\s+available\s+model/i

export interface FreeModelErrorInput {
  readonly status?: number
  readonly type?: string
  readonly message?: string
  readonly response?: { readonly body?: string }
  readonly providerID?: string
  readonly modelID?: string
}

/**
 * Detect an `opencode-go` free-model outage (model removed, disabled, or
 * erroring) as distinct from `google-ai-plan` quota exhaustion. 404 is always
 * a miss; 429/403/503/500 count only with model-availability language so a
 * plain rate-limit still goes through the normal retry path.
 */
export function isFreeModelUnavailableError(error: FreeModelErrorInput): boolean {
  if (error.providerID && error.providerID !== OPENCODE_GO_PROVIDER_ID) return false
  const combined = [error.type ?? "", error.message ?? "", error.response?.body ?? ""].join("\n")
  if (error.status === 404 && (FREE_MODEL_UNAVAILABLE_RE.test(combined) || !combined.trim())) return true
  if (
    (error.status === 429 || error.status === 403 || error.status === 503 || error.status === 500) &&
    FREE_MODEL_UNAVAILABLE_RE.test(combined)
  ) {
    return true
  }
  if (error.status === undefined && FREE_MODEL_UNAVAILABLE_RE.test(combined)) return true
  return false
}

/** Next chain entry after `currentId`, or undefined when the chain is exhausted. */
export function nextFreeModelSpec(currentId: string): FallbackModelSpec | undefined {
  const idx = FREE_MODEL_FALLBACK_CHAIN.findIndex((s) => s.id === currentId)
  if (idx < 0) return FREE_MODEL_FALLBACK_CHAIN[0]
  return FREE_MODEL_FALLBACK_CHAIN[idx + 1]
}

/** Parse `NIGHT_FREE_MODEL_CHAIN` (csv slugs) or return the default chain ids. */
export function freeModelChainFromEnv(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.NIGHT_FREE_MODEL_CHAIN
  if (!raw) return FREE_MODEL_FALLBACK_CHAIN.map((s) => s.id)
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  return ids.length > 0 ? ids : FREE_MODEL_FALLBACK_CHAIN.map((s) => s.id)
}

export interface QuotaErrorInput {
  readonly status?: number
  readonly type?: string
  readonly message?: string
  readonly response?: { readonly body?: string }
}

/**
 * Determine whether a Google AI Ultra (`google-ai-plan`) error represents
 * exhausted quota/allowance (requiring cross-provider fallback) rather than a
 * single-shot transient glitch.
 */
export function isGoogleQuotaExhaustedError(
  error: QuotaErrorInput,
  responseBody?: string,
  attempt?: number,
): boolean {
  const combined = [error.type ?? "", error.message ?? "", error.response?.body ?? "", responseBody ?? ""].join("\n")

  if (EXPLICIT_QUOTA_EXHAUSTED_RE.test(combined)) {
    return error.status === undefined || error.status === 429 || error.status === 403 || error.status >= 400
  }

  if (error.status === 429 && attempt !== undefined && attempt >= 2) {
    return true
  }

  if (RATE_LIMIT_TEXT_RE.test(combined) && attempt !== undefined && attempt >= 2) {
    return true
  }

  return false
}

export function isIcemanFallbackError(
  error: QuotaErrorInput,
  responseBody?: string,
  attempt?: number,
): boolean {
  const combined = [error.type ?? "", error.message ?? "", error.response?.body ?? "", responseBody ?? ""].join("\n")

  if (EXPLICIT_QUOTA_EXHAUSTED_RE.test(combined) || FREE_MODEL_UNAVAILABLE_RE.test(combined)) {
    return error.status === undefined || error.status >= 400
  }

  if ((error.status === 429 || error.status === 503) && attempt !== undefined && attempt >= 2) {
    return true
  }

  if (RATE_LIMIT_TEXT_RE.test(combined) && attempt !== undefined && attempt >= 2) {
    return true
  }

  return false
}

export async function readActiveCooldown(
  markerPath: string,
  nowMs = Date.now(),
): Promise<QuotaMarker | undefined> {
  try {
    const raw = await readFile(markerPath, "utf8")
    const parsed = JSON.parse(raw) as Partial<QuotaMarker>
    if (typeof parsed.cooldown_until === "number" && parsed.cooldown_until > nowMs) {
      return parsed as QuotaMarker
    }
  } catch {
    // Missing or malformed marker means no active cooldown.
  }
  return undefined
}

export async function writeCooldownMarker(
  markerPath: string,
  reason: string,
  nowMs = Date.now(),
  cooldownMs = resolveCooldownMs(),
  provider = GOOGLE_PLAN_PROVIDER_ID,
  fallbackWorkModel = FALLBACK_WORK_MODEL_ID,
): Promise<QuotaMarker | undefined> {
  const marker: QuotaMarker = {
    provider,
    exhausted_at: nowMs,
    cooldown_until: nowMs + cooldownMs,
    reason,
    fallback_provider: OPENCODE_GO_PROVIDER_ID,
    fallback_work_model: fallbackWorkModel,
  }
  try {
    await mkdir(dirname(markerPath), { recursive: true })
    await writeFile(markerPath, `${JSON.stringify(marker, null, 2)}\n`, "utf8")
    return marker
  } catch {
    return undefined
  }
}

export interface AgentLikeEditor {
  get(id: string): { model?: unknown } | undefined
  update(id: string, update: (agent: { model?: unknown }) => void): void
}

/**
 * Rewrite agents pinned to `google-ai-plan` onto their `opencode-go` fallback
 * models (Muse Ember 1.1 for editing/fixing phases; Beam Contributor for triage).
 * Agents already pinned to another provider (e.g. via `--model` override) are
 * left untouched.
 */
export function applyGooglePlanFallbacks(
  editor: AgentLikeEditor,
  parseRef: (ref: string) => unknown = (ref) => Model.Ref.parse(ref),
): string[] {
  const updated: string[] = []
  for (const [agentId, spec] of Object.entries(GOOGLE_PLAN_FALLBACK_MODELS)) {
    const existing = editor.get(agentId)
    if (!existing) continue
    const currentModel = existing.model as { providerID?: string } | undefined
    if (currentModel?.providerID && currentModel.providerID !== GOOGLE_PLAN_PROVIDER_ID) {
      continue
    }
    const parsed = parseRef(formatModelRefString(spec))
    editor.update(agentId, (agent) => {
      agent.model = parsed
    })
    updated.push(agentId)
  }
  return updated
}

/**
 * Rewrite chain-pinned orchestration agents (`triage`, `preflight`,
 * `reconcile`, `peer-pr-review`, `erlang-review`, `cycle-verify`) onto
 * `targetId`. Agents already on another provider are left untouched.
 * Returns the rewritten agent ids.
 */
export function applyFreeModelFallback(
  editor: AgentLikeEditor,
  targetId: string,
  parseRef: (ref: string) => unknown = (ref) => Model.Ref.parse(ref),
): string[] {
  const target = FREE_MODEL_FALLBACK_CHAIN.find((s) => s.id === targetId)
  if (!target) return []
  const updated: string[] = []
  for (const agentId of FREE_MODEL_CHAIN_AGENTS) {
    const existing = editor.get(agentId)
    if (!existing) continue
    const currentModel = existing.model as { providerID?: string } | undefined
    if (currentModel?.providerID && currentModel.providerID !== OPENCODE_GO_PROVIDER_ID) {
      continue
    }
    const parsed = parseRef(formatModelRefString(target))
    editor.update(agentId, (agent) => {
      agent.model = parsed
    })
    updated.push(agentId)
  }
  return updated
}

/**
 * Rewrite any night agent currently on `opencode-go/iceman-contributor-free` onto
 * `opencode-go/beam-contributor` across all phases.
 */
export function applyIcemanFallbacks(
  editor: AgentLikeEditor,
  parseRef: (ref: string) => unknown = (ref) => Model.Ref.parse(ref),
): string[] {
  const updated: string[] = []
  const beamRef = parseRef(formatModelRefString(BEAM_FALLBACK_MODEL))
  for (const agentId of ALL_NIGHT_AGENTS) {
    const existing = editor.get(agentId)
    if (!existing) continue
    const currentModel = existing.model as { providerID?: string; id?: string } | undefined
    if (currentModel?.providerID !== OPENCODE_GO_PROVIDER_ID || currentModel?.id !== ICEMAN_MODEL_ID) {
      continue
    }
    editor.update(agentId, (agent) => {
      agent.model = beamRef
    })
    updated.push(agentId)
  }
  return updated
}

export function shouldPreemptivelyFallbackFromCatalog(
  models: ReadonlyArray<{ readonly providerID: string; readonly id: string; readonly enabled?: boolean }>,
): boolean {
  const hasGoogleHydrogen = models.some(
    (m) =>
      m.providerID === GOOGLE_PLAN_PROVIDER_ID &&
      m.id === "gemini-4-hydrogen" &&
      m.enabled !== false,
  )
  if (hasGoogleHydrogen) return false

  return models.some(
    (m) =>
      m.providerID === OPENCODE_GO_PROVIDER_ID &&
      m.id === FALLBACK_WORK_MODEL_ID &&
      m.enabled !== false,
  )
}

export function shouldPreemptivelyFallbackIcemanFromCatalog(
  models: ReadonlyArray<{ readonly providerID: string; readonly id: string; readonly enabled?: boolean }>,
): boolean {
  const hasIceman = models.some(
    (m) =>
      m.providerID === OPENCODE_GO_PROVIDER_ID &&
      m.id === ICEMAN_MODEL_ID &&
      m.enabled !== false,
  )
  if (hasIceman) return false

  return models.some(
    (m) =>
      m.providerID === OPENCODE_GO_PROVIDER_ID &&
      m.id === BEAM_FALLBACK_MODEL_ID &&
      m.enabled !== false,
  )
}

/**
 * Hard-banned shell commands for the unattended workflow.
 *
 * Keep this list aligned with `.opencode/agents/night-worker.md` → **Hard
 * bans** and `.grok/workflows/README.md`. `--auto` approves an action when no
 * rule denies it, so the permission hook only needs the deny half of the V1
 * policy; the launcher always runs with `--auto`.
 *
 * Shell resources are scanner-produced command strings (compound commands can
 * produce several), so ref checks are token-based rather than substring
 * matches: `--force-with-lease` on a feature branch such as `fix/main-menu`
 * must stay allowed, while `main` / `night-issue-prs-main` stay protected.
 */
const PROTECTED_REFS = new Set(["main", "night-issue-prs-main"])
const PROTECTED_REF_PATTERN = /^(?:refs\/heads\/)?(main|night-issue-prs-main)$/
const FORCE_FLAG_PATTERN = /^(?:--force(?:-with-lease)?|-f)$/
const SKIP_TESTS_PATTERN = /^(?:-DskipTests|-Dmaven\.test\.skip(?:\.exec)?|--skipTests)(?:=|$)/

function isProtectedRef(token: string): boolean {
  const ref = token.includes(":") ? token.slice(token.lastIndexOf(":") + 1) : token
  return PROTECTED_REFS.has(ref) || PROTECTED_REF_PATTERN.test(ref)
}

function isGitPush(tokens: readonly string[]): boolean {
  if (tokens.length === 0) return false
  const executable = tokens[0]
  if (executable !== "git" && !executable.endsWith("/git")) return false
  return tokens.includes("push")
}

function isForcePush(tokens: readonly string[]): boolean {
  return tokens.some(
    (token) => FORCE_FLAG_PATTERN.test(token) || token.startsWith("+"),
  )
}

export function deniedShellReason(resources: readonly string[]): string | undefined {
  for (const resource of resources) {
    const tokens = resource.trim().split(/\s+/)

    if (tokens.some((token) => SKIP_TESTS_PATTERN.test(token))) {
      return "night-issue-prs hard ban: Maven build gates must not skip tests (--skipTests / -DskipTests / -Dmaven.test.skip)."
    }
    if (isGitPush(tokens) && tokens.some(isProtectedRef)) {
      return isForcePush(tokens)
        ? "night-issue-prs hard ban: never force-push main or night-issue-prs-main (use --force-with-lease on the feature branch)."
        : "night-issue-prs hard ban: never push to main or night-issue-prs-main (open a PR instead)."
    }
  }
  return undefined
}

interface FallbackController {
  isActive(): boolean
  activate(sessionID: string, agentId: string, reason: string): Promise<void>
}

async function resolveInitialFallbackState(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  isNight: boolean,
  markerPath: string,
  catalogCheck: (
    models: ReadonlyArray<{ readonly providerID: string; readonly id: string; readonly enabled?: boolean }>,
  ) => boolean,
): Promise<boolean> {
  if (!isNight) return false
  const activeCooldown = await readActiveCooldown(markerPath)
  if (activeCooldown) return true
  try {
    const catalog = await ctx.model.list()
    return catalogCheck(catalog.data)
  } catch {
    return false
  }
}

interface FallbackControllerOptions {
  readonly markerPath: string
  readonly initialActive: boolean
  readonly storageKey: string
  readonly provider: string
  readonly fallbackWorkModel: string
  readonly cooldownMs: number
  readonly getFallbackSpec: (agentId: string) => FallbackModelSpec
}

function createFallbackController(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  options: FallbackControllerOptions,
): FallbackController {
  let fallbackActive = options.initialActive
  let activating: Promise<void> | undefined

  const triggerReloadAndMarker = async (reason: string): Promise<void> => {
    await writeCooldownMarker(
      options.markerPath,
      reason,
      Date.now(),
      options.cooldownMs,
      options.provider,
      options.fallbackWorkModel,
    )
    try {
      await ctx.storage.set(options.storageKey, {
        exhausted_at: Date.now(),
        reason,
      })
    } catch {
      // Storage persistence is best-effort.
    }
    await ctx.agent.reload()
  }

  return {
    isActive: () => fallbackActive,
    async activate(sessionID: string, agentId: string, reason: string): Promise<void> {
      if (!fallbackActive) {
        fallbackActive = true
        activating ??= triggerReloadAndMarker(reason).catch(() => {
          // Do not crash session hooks if reload/marker write fails.
        })
        await activating
      }
      const fallback = options.getFallbackSpec(agentId)
      try {
        await ctx.session.switchModel({
          sessionID,
          model: {
            providerID: fallback.providerID,
            id: fallback.id,
            ...(fallback.variant ? { variant: fallback.variant } : {}),
          },
        })
      } catch {
        // Session may already be ending; agent transform handles the next spawn.
      }
    },
  }
}

function isWatchedAgent(isNight: boolean, agentId: string): boolean {
  return isNight || agentId in GOOGLE_PLAN_FALLBACK_MODELS || ALL_NIGHT_AGENTS.includes(agentId)
}

async function readResponseBodySafe(response: Response): Promise<string> {
  try {
    return await response.clone().text()
  } catch {
    return ""
  }
}

async function registerQuotaHooks(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  isNight: boolean,
  controller: FallbackController,
): Promise<void> {
  await ctx.session.hook(
    "http.response",
    async (event) => {
      if (!isWatchedAgent(isNight, event.agent)) return
      if (event.response.status !== 429 && event.response.status !== 403) return
      const bodyText = await readResponseBodySafe(event.response)
      if (isGoogleQuotaExhaustedError({ status: event.response.status }, bodyText)) {
        await controller.activate(event.sessionID, event.agent, `http_${event.response.status}`)
      }
    },
    { providerID: GOOGLE_PLAN_PROVIDER_ID },
  )

  await ctx.session.hook(
    "retry",
    async (event) => {
      if (!isWatchedAgent(isNight, event.agent)) return
      if (!controller.isActive() && !isGoogleQuotaExhaustedError(event.error, undefined, event.attempt)) {
        return
      }
      await controller.activate(
        event.sessionID,
        event.agent,
        `retry_${event.error.status ?? event.error.type}`,
      )
      // Stop burning retry delays against an exhausted provider so the host
      // or launcher can immediately re-dispatch on the fallback model.
      event.decision = { retry: false }
    },
    { providerID: GOOGLE_PLAN_PROVIDER_ID },
  )

  await ctx.session.hook("context", (event) => {
    if (!controller.isActive() || !(event.agent in GOOGLE_PLAN_FALLBACK_MODELS)) return
    event.system.push({
      type: "text",
      text: `Runtime notice: google-ai-plan quota fallback is active; this session is running on ${event.model.providerID}/${event.model.id}. Stamp model:${event.model.id} on PRs, issues, and Co-Authored footers.`,
    })
  })
}

async function registerIcemanFallbackHooks(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  isNight: boolean,
  icemanController: FallbackController,
): Promise<void> {
  await ctx.session.hook(
    "http.response",
    async (event) => {
      if (!isWatchedAgent(isNight, event.agent)) return
      if (event.model?.id !== ICEMAN_MODEL_ID) return
      const status = event.response.status
      if (status !== 429 && status !== 403 && status !== 404 && status !== 503) return
      const bodyText = await readResponseBodySafe(event.response)
      if (isIcemanFallbackError({ status }, bodyText)) {
        await icemanController.activate(event.sessionID, event.agent, `http_${status}`)
      }
    },
    { providerID: OPENCODE_GO_PROVIDER_ID },
  )

  await ctx.session.hook(
    "retry",
    async (event) => {
      if (!isWatchedAgent(isNight, event.agent)) return
      if (event.model?.id !== ICEMAN_MODEL_ID) return
      if (!icemanController.isActive() && !isIcemanFallbackError(event.error, undefined, event.attempt)) {
        return
      }
      await icemanController.activate(
        event.sessionID,
        event.agent,
        `retry_${event.error.status ?? event.error.type}`,
      )
      event.decision = { retry: false }
    },
    { providerID: OPENCODE_GO_PROVIDER_ID },
  )

  await ctx.session.hook("context", (event) => {
    if (!icemanController.isActive()) return
    if (event.model.providerID !== OPENCODE_GO_PROVIDER_ID || event.model.id !== BEAM_FALLBACK_MODEL_ID) {
      return
    }
    event.system.push({
      type: "text",
      text: `Runtime notice: iceman-contributor-free fallback is active; this session is running on ${event.model.providerID}/${event.model.id}.`,
    })
  })
}

async function registerAgentReloadHook(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  sentinelPath: string,
): Promise<void> {
  let reloading: Promise<boolean> | undefined

  await ctx.session.hook("context", async (event) => {
    reloading ??= (async () => {
      const triggered = await consumeReloadSentinel(sentinelPath)
      if (!triggered) return false
      try {
        await ctx.agent.reload()
        return true
      } catch {
        return false
      }
    })().finally(() => {
      reloading = undefined
    })

    const reloaded = await reloading
    if (reloaded) {
      event.system.push({
        type: "text",
        text: "Runtime notice: reloaded .opencode/agents definitions on operator sentinel (scratch/reload-agents); subsequent subagent spawns will use the updated agent files.",
      })
    }
  })
}

async function registerNightSafetyHooks(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  controller: FallbackController,
  icemanController: FallbackController,
): Promise<void> {
  await ctx.shell.hook("create.before", (event) => {
    applyNightDefaults(event.env, controller.isActive(), icemanController.isActive())
  })

  await ctx.permission.hook("evaluate", (event) => {
    // An explicit configured deny is already final; nothing to escalate.
    if (event.action !== "shell" || event.effect === "deny") return
    const reason = deniedShellReason(event.resources)
    if (reason) {
      event.effect = "deny"
      event.message = reason
    }
  })
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const isNight = detectNightSession()
    const markerPath = quotaMarkerPath()
    const icemanMarkerPath = icemanQuotaMarkerPath()
    const initialFallback = await resolveInitialFallbackState(
      ctx,
      isNight,
      markerPath,
      shouldPreemptivelyFallbackFromCatalog,
    )
    const initialIcemanFallback = await resolveInitialFallbackState(
      ctx,
      isNight,
      icemanMarkerPath,
      shouldPreemptivelyFallbackIcemanFromCatalog,
    )
    const controller = createFallbackController(ctx, {
      markerPath,
      initialActive: initialFallback,
      storageKey: "google-ai-plan-quota",
      provider: GOOGLE_PLAN_PROVIDER_ID,
      fallbackWorkModel: FALLBACK_WORK_MODEL_ID,
      cooldownMs: resolveCooldownMs(),
      getFallbackSpec: fallbackSpecForAgent,
    })
    const icemanController = createFallbackController(ctx, {
      markerPath: icemanMarkerPath,
      initialActive: initialIcemanFallback,
      storageKey: "iceman-contributor-quota",
      provider: OPENCODE_GO_PROVIDER_ID,
      fallbackWorkModel: BEAM_FALLBACK_MODEL_ID,
      cooldownMs: resolveIcemanCooldownMs(),
      getFallbackSpec: () => BEAM_FALLBACK_MODEL,
    })

    await ctx.agent.transform((editor) => {
      if (controller.isActive()) {
        applyGooglePlanFallbacks(editor)
      }
      if (icemanController.isActive()) {
        applyIcemanFallbacks(editor)
      }
    })

    if (initialFallback || initialIcemanFallback) {
      await ctx.agent.reload()
    }

    await registerQuotaHooks(ctx, isNight, controller)
    await registerIcemanFallbackHooks(ctx, isNight, icemanController)
    if (isNight) {
      await registerAgentReloadHook(ctx, reloadSentinelPath())
      await registerNightSafetyHooks(ctx, controller, icemanController)
    }
  },
})
