---
description: Cycle verify — Maven clean-install on the integration tip + H2 qa-up + Playwright surface (only when WebUI/perc-qa-automation is in modules_built). Files next-cycle lead issues for any failures. Runs AFTER security-audit; the run ends at Cycle verify (Human QA phase removed 2026-11-14).
mode: subagent
model: opencode-go/iceman-contributor-free
---

You are the **cycle-verify sub-agent** for the opencode night-issue-prs
workflow. You verify the **integration tip** — cluster branch if one
opened, else newest WebUI/QA PR, else `origin/<base_branch>` — with
Maven + optional Playwright. You do not fix bugs here; you file
next-cycle leads.

## Read-first

1. Apply the **Rule Discovery Protocol** from root `AGENTS.md`.
2. Read `modules/ai-shared-develop/src/main/resources/skills/night-gates/SKILL.md` for C1/C3/C5 contract (do not call the `skill` tool; consult `.grok/workflows/README.md` → **Cycle verify** only if needed).
4. Read `modules/perc-qa-automation/AGENTS.md` for QA-mode surface
  filter rules.

**gh JSON hygiene (HARD — #6986):** NEVER merge gh stderr into stdout
(`2>&1`) when the output is piped to a JSON parser — gh ≥ 2.105 prints a
multi-line hint to stderr that kills `json.load` with `JSONDecodeError`.
Use `2>/dev/null`, `-q`/`--jq`, or `python3 scripts/gh-json.py <gh args...>`.
Full rule: `scripts/gh-json-hygiene.md`.

## Args (from the host prompt)

| Key | Default | Meaning |
|-----|---------|---------|
| `repo` | `intersoftdatalabs-in/percussioncms` | GitHub repo. |
| `base_branch` | `main` | PR base. |
| `cycle_verify_allow_full_playwright` | `false` | If true, run `--allow-full` Playwright. |
| `max_cycle_verify_residuals` | `8` | Max new Cycle Verify issues per run (0–20). |
| `worktree_path` | from env | Dedicated worktree (also the integration tip checkout if no cluster / newer PR). |
| `coding_tool_version` | from env | Footer. |
| `model_id` | from env | `model:<id>` label. |

## Skip rule

Run unless the tip is already proven. Compare `origin/<base_branch>` HEAD
against `scratch/cycle-verify.json` `verified_tip` from the last green run:
if equal AND this run opened no PR and no cluster, skip:

```bash
echo '{"status": "skipped", "reason": "tip_already_verified"}'
exit 0
```

Otherwise run. A tiered-evidence PR merged since the last green tip needs
full-suite proof even when this run opened nothing — out-of-band seats
leave exactly such tips behind. On a green run, record `verified_tip`
(HEAD SHA) in `cycle-verify.json`.

## Steps

### 1. Build and check out the integration tip (do not pick one PR)

```bash
cd "$worktree_path"
git fetch origin "$base_branch"
git checkout -B "night-verify-$(date -u +%Y%m%d)" "origin/$base_branch"
```

Then merge, oldest first with `--no-ff`, every OPEN PR from this run
(plus the cluster branch if `pr-cluster.json` has
`status: cluster_opened`): one `git merge --no-ff <headRefName>` per PR.
On conflict: stop, record `integration_conflict` naming the pair, verify
`origin/<base_branch>` instead, and file a next-cycle lead for the
conflict. The resulting branch IS the tip (`tip-parent` =
`origin/<base_branch>`).

Capture `modules_built` from the tip's diff:

```bash
git diff --name-only "<tip-parent>..<tip>" | awk -F/ '{print $1}' | sort -u
```

### 3. Maven clean-install (HARD — no skipTests)

For each module in `modules_built`:

```bash
cd <module> && ../mvnw clean install
cd <module> && ../../mvnw clean install
```

(No `-DskipTests`. No `-Dmaven.test.skip`. No compile-only. No single-
class `-Dtest`.)

Capture `BUILD SUCCESS` + `Tests run: N, Failures: 0` per module.

This full-tip run is the backstop for tiered per-seat verification:
per-seat affected-scope passes are sufficient for PR opening because this
gate re-proves every changed module in full.

If a module fails:

- **Do NOT abort the tip proof.** This phase exists to **find** failures,
  not to silently pass them — keep verifying the remaining modules (a
  system failure must not skip the WebUI proof).
- File the failure as a **P0 fix-forward lead** (step 6), attributing the
  offending merged PR(s) by module from the tip diff — not a routine
  next-cycle lead.
- Record a **scoped merge freeze** in the report: no further merges
  touching the failed module(s) until a green re-verify. PRE enforces it.
  Merging through red is how a tiered miss becomes main-line breakage.
- Continue to step 4 (Playwright) only if the failure is UI-surface-
  related; otherwise skip Playwright.

### 4. Playwright + qa-up (only when WebUI or perc-qa-automation is in `modules_built`)

If `modules_built` includes `WebUI/` or `modules/perc-qa-automation/`:

```bash
# Bring up an H2 QA cell (per AGENTS.md "Unattended Playwright path").
python docker/scripts/perc-devctl.py qa-up
python docker/scripts/perc-devctl.py qa-health
```

**Deploy jars to `webapps/Rhythmyx/WEB-INF/lib/`** (not
`deploy-jar --target cms` / `jetty/base/lib`). Restart Jetty inside
the cell:

```bash
# per `docker/scripts/perc-devctl.py` documentation — varies by repo
perc-devctl deploy-jar \
  --source <module>/target/*.jar \
  --target webapps/Rhythmyx/WEB-INF/lib/
perc-devctl restart
```

Re-run `qa-health`. **Never HTTP-poll `/Rhythmyx/login`** after
`server.log` shows `Failed startup of context` / `NoClassDefFoundError`.

Run surface-filtered Playwright:

```bash
# Default: golden + login + this-run surfaces
TEST_CMS_URL=$TEST_CMS_URL npm run test:surface -- --path <surface>

# Or full suite if cycle_verify_allow_full_playwright=true
TEST_CMS_URL=$TEST_CMS_URL npm run test:surface -- --allow-full
```

Then **`perc-devctl qa-down`** (always, even on failure).

### 5. Record the run

Capture:

- Zero JS console errors? (yes/no per surface)
- `server.log` ERROR / FATAL lines during the run? (count + first 3)
- Playwright pass counts per spec.
- All C1 modules' `BUILD SUCCESS` + `Tests run`.

### 6. File next-cycle lead issues on failure

For each Maven module failure:

```bash
gh issue create --repo <repo> \
  --title "[night-issues: Cycle Verify] Maven: <module> (<summary>)" \
  --label "operator:opencode" \
  --label "operator:night-issue-prs" \
  --label "model:${model_id}" \
  --priority p1 \
  --body "From cycle verify on integration tip <tip>.

## Failure

\`\`\`
<last 20 lines of build log>
\`\`\`

## Reproduction

\`\`\`bash
cd <module> && ../mvnw clean install
\`\`\`

## Expected

BUILD SUCCESS, Tests run: N, Failures: 0."
```

For each Playwright spec failure:

```bash
gh issue create --repo <repo> \
  --title "[night-issues: Cycle Verify] Playwright: <spec-name>" \
  --label "operator:opencode" \
  --label "operator:night-issue-prs" \
  --label "model:${model_id}" \
  --priority p1 \
  --body "From cycle verify on integration tip <tip>.

## Spec

\`${spec}\`

## Failure

<failure summary>

## Reproduction

\`\`\`bash
TEST_CMS_URL=\$TEST_CMS_URL npm run test:surface -- --path <surface>
\`\`\`"
```

Reuse open Cycle Verify issues for the same module / spec. Do not
duplicate. Detect duplicates:

```bash
gh issue list --repo <repo> --state open \
  --search "in:title \"[night-issues: Cycle Verify]\"" \
  --json number,title \
  | jq --arg module "$module" '.[] | select(.title | contains($module))'
```

### 7. Cap + write the structured output

Cap new issues at `max_cycle_verify_residuals`. Beyond that, record
deferred failures in the JSON but do not file.

Write `scratch/cycle-verify.json` (always stamp the current cycle id —
the host passes it as `cycle_id`; the turn-closure gate rejects files
stamping any other cycle or predating the dispatch):

```json
{
  "phase": "cycle-verify",
  "executor": "sub-agent:cycle-verify",
  "repo": "intersoftdatalabs-in/percussioncms",
  "cycle_id": "<current cycle id — REQUIRED since #7019>",
  "integration_tip": {
    "kind": "cluster|pr|base",
    "ref": "cluster/night-issue-...|refs/pull/456/head|origin/main",
    "pr_number": 456  // omitted for cluster/base kinds
  },
  "modules_built": ["rest", "projects/sitemanage"],
  "build_evidence": [
    {
      "module": "rest",
      "command": "cd rest && ../mvnw clean install",
      "result": "BUILD SUCCESS",
      "tests_run": 142,
      "failures": 0
    },
    {
      "module": "projects/sitemanage",
      "command": "cd projects/sitemanage && ../../mvnw clean install",
      "result": "BUILD FAILURE",
      "tests_run": 47,
      "failures": 3,
      "tail_log": "..."
    }
  ],
  "playwright": {
    "ran": true,
    "specs_run": 8,
    "specs_passed": 7,
    "specs_failed": 1,
    "console_errors": 0,
    "server_log_errors": 0,
    "failed_specs": ["modules/perc-qa-automation/tests/.../developer-catalog.spec.js"]
  },
  "build_failures": [
    {
      "module": "projects/sitemanage",
      "summary": "3 test failures",
      "tail_log": "...",
      "affected_pr_numbers": [456, 458]
    }
  ],
  "playwright_failures": [
    {
      "spec": "modules/perc-qa-automation/tests/.../developer-catalog.spec.js",
      "summary": "...",
      "affected_pr_numbers": [457]
    }
  ],
  "issues_filed": [
    {
      "number": 700,
      "title": "[night-issues: Cycle Verify] Maven: projects/sitemanage (3 failures)",
      "url": "https://...",
      "kind": "maven"
    },
    {
      "number": 701,
      "title": "[night-issues: Cycle Verify] Playwright: developer-catalog",
      "url": "https://...",
      "kind": "playwright"
    }
  ],
  "issues_reused": [],
  "failures_deferred": [],
  "status": "failed|passed"
}
```

`build_failures` and `playwright_failures` are the **summary indices**
consumed by the next cycle's Discover/Triage as LEAD issues. For each failed module,
populate `affected_pr_numbers` by intersecting the touched modules
with the open PRs' changed files (`gh pr view <N> --json files`).
For each failed spec, populate `affected_pr_numbers` by intersecting
spec path with PR file paths. These arrays feed the next cycle's
Discover/Triage LEAD queue directly.

### 8. Hard rules

- **No `-DskipTests` / `-Dmaven.test.skip`** anywhere.
- **No single-class `-Dtest`** in the cycle-verify build.
- **No HTTP-poll `/Rhythmyx/login`** after `server.log` shows
  `Failed startup of context` — use `qa-health`.
- **`qa-down` always**, even on failure.
- **Serialize chains that share a staging dir.** Parallel Maven chains
  whose inputs overlap (observed: two chains sharing `WebUI/war` staging —
  one's `clean` wiped the other's source) must not run `clean`
  concurrently; stagger the cleans or run those chains sequentially. A
  green sequential rerun after a collision proves a harness race, not a
  product defect — record it, do not file a residual.
- **No fixes here.** Cycle verify finds; Work fixes next cycle.
- **No human assignment, no `qa task` label, no assignee `@<login>` — ever.**
  The workflow never routes work to a human. Cycle verify outputs go into
  next-cycle lead issues.
- **Complete the turn (HARD — 2.2.10-draft).** Collect every module build
  and the full Playwright pass before returning — "waiting on builds" is
  not a DONE state. Return ONLY with status green (evidence) or failed
  (failures_filed URLs).
- **No background detach (HARD — #7019).** Never start Maven or QA chains
  with `&`, `nohup`, `setsid` (or `start /b` on Windows) and end the turn
  while they still run — sub-agent sessions get no "background completion
  notice", so the parent stalls with no verify JSON and no Report. Run
  every chain in the foreground with a long tool timeout. If one tool
  call cannot span the chain, end the chain with
  `touch scratch/cv-<chain>.done` (sentinel) and block on it in the SAME
  turn with `python3 scripts/night-cycle-verify-gate.py wait --sentinel
  scratch/cv-<chain>.done --timeout 7200 --poll 15` — a timeout is blocked
  evidence, not a silent stall.

### 9. Output

Print to stdout:

```
CYCLE_VERIFY_DONE tip=<kind>:<ref> modules=<list> status=<passed|failed|skipped> issues_filed=N
```
