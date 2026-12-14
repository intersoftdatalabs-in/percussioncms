---
name: night-gates
description: >-
  Build / merge hard gates for the opencode night-issue-prs workflow
  (mirrors .grok/workflows/night-issue-prs.rhai v2.2.4). Use when a sub-agent
  opens a PR or clusters PRs, and when the host
  agent enforces C1–C5 / B1–B3. Skip if you are not running
  night-issue-prs.
---

# night-gates — opencode workflow build / merge gates

## Read first

- `.grok/workflows/README.md` — canonical phase list, skip matrix, hard bans.
  When this skill and the rhai README disagree, the rhai README wins.
- `.opencode/command/night-issue-prs.md` — args + phase table.
- `.opencode/agent/night-worker.md` — host dispatch contract.
- Root `AGENTS.md` — **Pre-PR Maven verification**, **Cross-Platform File
  I/O & Paths**, **Change-class completeness**, **Pre-commit code review
  (Erlang)**, **Git worktree hygiene**.

## Hard rules

These apply to **every** Work / Cluster step in the workflow. The
host agent enforces them; sub-agents produce the evidence. This list is the
distilled opencode subset of the exhaustive hard-bans catalogue in
`.grok/workflows/README.md` → "Hard bans" (C1–C5 / B1–B3 / hot-path / closing /
worktree); when in doubt, defer to that source of truth.

1. **Maven gates are non-negotiable.** No `-DskipTests`. No
   `-Dmaven.test.skip`. No "compile only." If the gate cannot run, the PR
   is **not** opened.
2. **Cross-platform paths only.** Java side uses NIO `Path` / `Path.of`;
   shell side uses `pathlib.Path` in Python and `Path` / `os.homedir()` in
   TS. Never hardcode `/` or `\` in filesystem joins.
3. **Evidence in the PR body.** Every gate references a section of the
   structured PR body the Work sub-agent must populate. A PR without
   `build_evidence` is **failed** by the host.
4. **Erlang is always a sub-agent** and **MAY APPROVE + squash-merge**
   when LGTM + checks green. Work must spawn Erlang before `gh pr create`
   (`allow_merge=false`). Host Erlang leftover (before Work) and this-run
   (after Work) merge clean PRs. Same-login APPROVE fail → COMMENT +
   `--admin` merge.
5. **Work never self-APPROVEs or self-merges.** Findings: **erlang-fix**
   on the same PR, then Erlang re-review (one retry). Out-of-scope
   leftovers become residual GitHub issues; they do not block merge of
   in-scope work. Goal: merged bug-free PRs with residuals logged.

## Work build gates (C1–C5)

Apply these to **every** Work sub-agent's PR. The host rejects a PR whose
body omits the matching `build_evidence` section.

### C1 — changed modules (HARD)

For **multi-module changes** (2+ modules, or any change touching `rest`,
`projects/sitemanage`, `WebUI`, or `modules/perc-distribution-tree`), prefer
a **single root reactor `package` build** from the worktree root:

```bash
./mvnw -pl <changed-modules> -am package
# or full reactor when broad / uncertain:
./mvnw package
```

Why `package` in a reactor: Maven resolves inter-module dependencies
directly from each module's `target/` directory inside the worktree without
writing `8.2.0-SNAPSHOT` jars into `~/.m2`, eliminating cross-worktree
SNAPSHOT poisoning.

For **single-module leaf changes** (1 module, no downstream reactor dependents),
a standalone `mvnw test` / `package` from the module directory is fine:

```bash
cd <module> && ../mvnw package        # 1-level submodule
cd <module> && ../../mvnw package     # 2-level submodule
```

Reserve `clean install` for `cycle-verify` or when explicitly justified in
the PR body.

**Tiered verification (2026-12-01):** per-seat runs affected scope —
`package -Dtest=<affected test classes>
-Dsurefire.failIfNoSpecifiedTests=false` (Vitest: affected spec files
only); the FULL module suite runs at cycle-verify on the integration tip.
`-DskipTests` / `-Dmaven.test.skip` / compile-only stay banned. Record the
`-Dtest` filter in `build_evidence`. Excluded from tiering: shared
Spring/CXF contexts, component-scanned beans, DI wiring, static shared
state, rest/sitemanage adaptor interfaces — those keep FULL per-seat
suites (change-class completeness: focused `-Dtest` is necessary but not
sufficient there).

**No** `-DskipTests`. **No** `-Dmaven.test.skip`. **No** `-Dmaven.test.skip.exec`.

PR body must record `modules_built` (list of modules) and `build_evidence`
(exact commands + `BUILD SUCCESS` + `Tests run: N, Failures: 0`).

### C2 — API shape / reverse-deps (HARD when applicable)

Triggers: a type becomes `final` / `sealed`, or any public / protected /
package-visible cross-module signature changes.

1. Monorepo grep: `extends <Type>` and `new <Type>() {` — find anonymous
   subclasses in tests.
2. Standalone clean install on **known reverse-deps**:
   - `system/objectstore` → `modules/perc-toolkit`
   - `rest` → `projects/sitemanage`

PR body must record `downstream_checked: none | <module-list>`.

### C3 — evidence in PR body (HARD)

Every Work PR body includes the structured sections:

```markdown
## Build evidence

- modules_built: [rest, projects/sitemanage]
- build_evidence:
  - `cd rest && ../mvnw clean install` → BUILD SUCCESS, Tests run: 142, Failures: 0
  - `cd projects/sitemanage && ../../mvnw clean install` → BUILD SUCCESS, Tests run: 88, Failures: 0
- downstream_checked: none   # or [modules/perc-toolkit]
```

If any section is missing, host rewrites status to `failed /
blocked=missing_build_evidence`.

### C5 — UI live proof (HARD for UI)

Triggers: WebUI / SPA / product chrome / user-visible browser flows change.

**Tiers (2026-12-01): Tier L (light)** — TS-only UI slices with green
Vitest + green C1: dev-mode proof on the persistent warm cell (hot-deploy
bundle, detached Jetty restart below, `qa-health` + surface Playwright; no
installer-chain reactor, no cell reprovision). **Tier F (full)** —
installer/packaging, server-startup Java, shell/login/auth, deploy
descriptors: full path below. Record tier in `work-<N>.json`; wrong tier is
an Erlang BLOCK.

1. Tier F: `python docker/scripts/perc-devctl.py qa-up` then `qa-health`
   (H2 Docker cell; freeport `TEST_CMS_URL`). Tier L: reuse the warm cell.
2. Deploy **every** C1 `modules_built` jar **and reverse-deps** into
   `webapps/Rhythmyx/WEB-INF/lib/` — not `deploy-jar --target cms` /
   `jetty/base/lib`. Restart Jetty **inside** the cell **detached**
   (`docker exec -d` — never wait on a foreground start script, it never
   returns), then poll **`qa-health`** (60s interval, 20min deadline).
3. Run **surface-filtered Playwright** for the feature
   (`npm run test:surface -- --path …`) and golden smoke when shell /
   login / explorer is touched.
4. **Zero** JS console errors and **zero** related `server.log` ERROR /
   FATAL during the run.
5. Record commands + pass counts + console-clean + server.log-clean in
   `build_evidence` / PR body.

**No** UI `pr_opened` without C5.

**Playwright retry cap (HARD — max 2 fix-and-retry attempts per seat):**
If a Playwright spec fails on the initial C5 run, you may fix the bug and
re-verify **at most twice** (3 total Playwright runs). On a retry, rebuild
only the touched module with `package` and hot-deploy directly from
`target/` (`hot-deploy-rhythmyx-war-jars.py` / `qa-deploy-webui`) +
detached Jetty restart — do **not** run full `clean install` loops. If
Playwright still fails on the 3rd run, **stop retrying**: record
`status: failed` and `blocked: playwright_retry_cap` with the screenshot
and trace paths in `work-<N>.json`, and return to the host so one stuck
issue cannot starve the cycle.

**Standing 20-minute default:** every waited-on step dies/fails at 20:00 —
kill the hung leaf, record `timeout_20m_<step>`, retry once by a different
method. Carve-outs: Maven module builds, end-of-cycle integration.

**Never** HTTP-poll `/Rhythmyx/login` after `server.log` shows
`Failed startup of context` / `NoClassDefFoundError` — use `qa-health` and
stop.

**Proof screenshots (absolute URLs only):** when a C5 pass-run capture is
committed (e.g. under `docs/ai-generated/proofs/`), embed it in the PR body
as an **absolute** URL —
`https://github.com/intersoftdatalabs-in/percussioncms/blob/<head-branch>/docs/ai-generated/proofs/<file>.png?raw=true`
while the PR is open (rewrite to `…/blob/main/…` after merge). GitHub does
**not** render repo-relative image paths (`docs/…png`) in PR/issue bodies —
they show as broken images (observed: #6306, #6323). Never use a relative
path for a PR-body image.

`docker restart perc-matrix-cms-h2` after a jar copy wipes copies. Do not.

## Cluster build gates (B1–B3, HARD)

Cycle verify runs later and can be skipped. The cluster PR is the merge
candidate, so it must compile and test **before** it exists.

| Gate | Requirement |
|------|-------------|
| **B1 — touched modules** | Every Maven module touched by any absorbed PR or by conflict-resolution edits: standalone `mvnw clean install`. |
| **B2 — API shape** | Same C2 reverse-dep greps + clean install if the union changes signatures. |
| **B3 — evidence** | Cluster PR body lists `modules_built` and `build_evidence` (exact commands + `BUILD SUCCESS` + `Tests run: N`). Docs-only unions use `modules_built=none`. |

**Host fail-close.** If cluster PR is opened without `BUILD SUCCESS` in
`build_evidence`, host rewrites status to `failed /
blocked=missing_build_evidence`.

## Cross-platform reminders (HARD)

- **Paths**: `pathlib.Path` (Python) / `Path.of` (Java) / `path.join`
  (TS). No `/` or `\` in joins. `File.separator` only when a `char` is
  required.
- **Line endings**: don't assert exact `\r\n` vs `\n` in tests.
- **Temp dirs**: never `%TEMP%` / `$TMPDIR`. Use `./tmp` or
  `Files.createTempDirectory`.
- **Shell scripts**: ops scripts in `scripts/` are cross-platform Python
  (spec 994 FR-001). Repo-root `mvnw` / `mvnw.cmd` are the cross-platform
  Maven entry points.

## Related skills (load on demand)

- `codeql-pr` — CodeQL disposition ladder, suppression placement, default
  setup off.
- `erlang-review` — pre-commit / pre-PR code review persona.
- `percussioncms-dev` — repo conventions, module map, build entry points.
- `java-unit-testing` — JUnit 5 + Mockito patterns, given-when-then.
- `maven-integrity-validator` — Maven enforcer / version pinning.
- `javadoc` — Javadoc authoring conventions.

## Why this skill exists

The rhai workflow records these gates in `.grok/workflows/README.md` so
they survive model / tool migrations. opencode has no equivalent runtime
that injects them. The host agent prompts reference this skill by name;
sub-agent prompts load it explicitly when they touch a gate.

When in doubt: re-derive from `.grok/workflows/README.md`. The rhai README
is the source of truth; this file is the opencode mirror.
