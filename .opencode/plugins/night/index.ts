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
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, posix } from "node:path"

const REPO_SLUG = "intersoft-workspace-percussioncms"
const COMPONENT = "night-issue-prs"

/**
 * V2 plugin id. Stable across reloads; plugin storage is scoped by this value.
 */
const PLUGIN_ID = "intersoft.percussioncms.night"

export const GOOGLE_PLAN_PROVIDER_ID = "google-ai-plan"
export const PRIMARY_WORK_MODEL_ID = "subq-savant-1.4-free"
export const FALLBACK_WORK_MODEL_ID = "subq-savant-1.4-free"
export const DEEPSEEK_WORK_MODEL_ID = "deepseek-v4.1-flash"
export const QUOTA_MARKER_FILENAME = "google-ai-plan-quota.json"
export const DEFAULT_QUOTA_COOLDOWN_MS = 6 * 60 * 60 * 1000

export interface FallbackModelSpec {
  readonly providerID: string
  readonly id: string
  readonly variant?: string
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
 * provider is unavailable on the host. Editing phases fall back to SubQ Savant 1.4 Free;
 * the DeepSeek A/B seat (`work-deepseek`) falls back to the same DeepSeek model
 * so seat parity (and its `model:deepseek-v4.1-flash` label) survives a blanket
 * override; triage falls back to Muse Ember 1.1 Free.
 */
export const GOOGLE_PLAN_FALLBACK_MODELS: Readonly<Record<string, FallbackModelSpec>> = {
  work: { providerID: "opencode-go", id: FALLBACK_WORK_MODEL_ID, variant: "high" },
  "work-deepseek": { providerID: "opencode-go", id: DEEPSEEK_WORK_MODEL_ID, variant: "high" },
  "security-audit": { providerID: "opencode-go", id: FALLBACK_WORK_MODEL_ID, variant: "high" },
  "pr-follow-up": { providerID: "opencode-go", id: FALLBACK_WORK_MODEL_ID, variant: "high" },
  "pr-cluster": { providerID: "opencode-go", id: FALLBACK_WORK_MODEL_ID, variant: "high" },
  "erlang-fix": { providerID: "opencode-go", id: FALLBACK_WORK_MODEL_ID, variant: "high" },
  triage: { providerID: "opencode-go", id: "muse-ember-1.1-free" },
}

const DEFAULT_FALLBACK_MODEL: FallbackModelSpec = {
  providerID: "opencode-go",
  id: FALLBACK_WORK_MODEL_ID,
  variant: "high",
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

export function resolveCooldownMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.NIGHT_GOOGLE_QUOTA_COOLDOWN_SECS
  if (!raw) return DEFAULT_QUOTA_COOLDOWN_MS
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_QUOTA_COOLDOWN_MS
  return Math.floor(parsed * 1000)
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
}

export function formatModelRefString(spec: FallbackModelSpec): string {
  return spec.variant ? `${spec.providerID}/${spec.id}#${spec.variant}` : `${spec.providerID}/${spec.id}`
}

export function fallbackSpecForAgent(agentId: string): FallbackModelSpec {
  return GOOGLE_PLAN_FALLBACK_MODELS[agentId] ?? DEFAULT_FALLBACK_MODEL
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
): Promise<QuotaMarker | undefined> {
  const marker: QuotaMarker = {
    provider: GOOGLE_PLAN_PROVIDER_ID,
    exhausted_at: nowMs,
    cooldown_until: nowMs + cooldownMs,
    reason,
    fallback_provider: "opencode-go",
    fallback_work_model: FALLBACK_WORK_MODEL_ID,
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
 * models (SubQ Savant 1.4 Free for editing/fixing phases; Muse Ember 1.1 Free for triage).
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
      m.providerID === "opencode-go" &&
      m.id === FALLBACK_WORK_MODEL_ID &&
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
): Promise<boolean> {
  if (!isNight) return false
  const activeCooldown = await readActiveCooldown(markerPath)
  if (activeCooldown) return true
  try {
    const catalog = await ctx.model.list()
    return shouldPreemptivelyFallbackFromCatalog(catalog.data)
  } catch {
    return false
  }
}

function createFallbackController(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  markerPath: string,
  initialActive: boolean,
): FallbackController {
  let fallbackActive = initialActive
  let activating: Promise<void> | undefined

  const triggerReloadAndMarker = async (reason: string): Promise<void> => {
    await writeCooldownMarker(markerPath, reason)
    try {
      await ctx.storage.set("google-ai-plan-quota", {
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
      const fallback = fallbackSpecForAgent(agentId)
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
  return isNight || agentId in GOOGLE_PLAN_FALLBACK_MODELS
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
      // or launcher can immediately re-dispatch on SubQ Savant 1.4 Free.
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

async function registerNightSafetyHooks(
  ctx: Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0],
  controller: FallbackController,
): Promise<void> {
  await ctx.shell.hook("create.before", (event) => {
    applyNightDefaults(event.env, controller.isActive())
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
    const initialFallback = await resolveInitialFallbackState(ctx, isNight, markerPath)
    const controller = createFallbackController(ctx, markerPath, initialFallback)

    await ctx.agent.transform((editor) => {
      if (controller.isActive()) {
        applyGooglePlanFallbacks(editor)
      }
    })

    if (initialFallback) {
      await ctx.agent.reload()
    }

    await registerQuotaHooks(ctx, isNight, controller)
    if (isNight) {
      await registerNightSafetyHooks(ctx, controller)
    }
  },
})
