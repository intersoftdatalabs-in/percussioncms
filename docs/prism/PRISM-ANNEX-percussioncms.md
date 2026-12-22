# PRISM Instantiation — Percussion CMS

Filled annex for **this repository**. Rows match the portable template in [PRISM-ANNEX.md](PRISM-ANNEX.md). Seats here read this file for commands, paths, and tools.

| PRISM element | Percussion CMS |
|---|---|
| Constitution embed | `docs/policies/UC-EMBED-v1.0.2.md` (hashsealed; wins over global copies) |
| Root contract | `AGENTS.md` |
| Phase 7 cadence | `.grok/workflows/README.md` (wins over mirrors) + `night-gates` skill + `.opencode/agents/*` |
| Rule-file classes (human gate) | `AGENTS*.md`, `Claude.md`, `modules/ai-shared-develop/src/main/resources/{skills,agents,prompts}/**`, `.kilocode/**`, `.grok/**`, `.opencode/**` |
| Supported platforms | Windows, Linux, macOS; Java 25 |
| Workspace mechanism | git worktrees; `scripts/night-seed-worktree.py`; cleanup `scripts/prune-stale-worktrees.py` |
| Forge, change request, tracker | GitHub PRs and issues (`intersoftdatalabs-in/percussioncms`) |
| Claim mechanism | Queue-time: GitHub `in progress` label + `night-claim:v1` HTML comment via `scripts/night-queue-claim.py` (Work re-verifies at start and pre-PR; released on non-PR exit; never strip another runner's label) |
| Push / history-rewrite policy | Never push to `main`. History rewrites: `--force-with-lease` only when the contract allows; no lease-less force-push. |
| Forge wait policy | No remote-CI polling. Follow-up is conflicts and review threads only. |
| Follow-up order | Oldest first; finish all threads on a change before the next change. |
| Triage debt | Additive debt quota plus backfill; recently blocked items rotate behind fresh product work. |
| Live-proof teardown | Always tear down the QA cell (`perc-devctl qa-down` / stop the cell) after live proof. |
| Cycle-verify human routing | None. Failures lead the next cycle; no assumed human-QA handoff. |
| Proof ladder — one item | Reactor or standalone `mvnw package`, tests on, outputs in workspace `target/`; no feature-branch SNAPSHOTs into a shared local repo. Affected `-Dtest=` per 2026-12-01 tiering; full module `package` for shared Spring/CXF contexts, static shared state, rest/sitemanage adaptor surfaces. Vitest affected specs for UI. Reverse deps recorded as `downstream_checked`. If a seat must install: `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository`. |
| Proof ladder — integration tip | `clean install` of touched modules on the integration tip only (Workflow step 35) |
| Live / UI proof | `perc-devctl qa-up` → `qa-health` → surface-filtered Playwright (`modules/perc-qa-automation/`); Tier L (TS-only) on the warm cell, Tier F for installer/startup/auth/packaging; screenshots as absolute GitHub URLs |
| Interactive-only fallback | None needed today; return unverified per Phase 4 |
| Reviewer | Erlang persona via `mkd-code-review` + Codex, sanitized by `scripts/sanitize-erlang-review.py`; reports in `docs/ai-generated/code-reviews/` + PR-body review section. CLI on the Work seat is evidence; merge judgment is the Erlang seat. |
| Pattern memory | `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`; harvest `scripts/erlang-harvest-review-patterns.py --apply` |
| Suppression ledger | `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md` + `.github/codeql/` config/models |
| Docs tree | `product-docs/8.2/` (stable frontmatter `id:`; `scripts/build-cms-docs.*` / `scripts/ci-smoke-product-docs.*`) |
| License rule | Apache-2.0; owner by file birth year per `AGENTS.md` |
| Close action | `Fixes #N` / `Closes #N` only with per-criterion evidence on the integration tip |
| Phase 7 mapping | Workflow Phase 7 as written (steps 23–36). Local night names: Decision front → Reconcile → PR follow-up PRE → Triage → Peer review → leftover drain → Work seats → Review & merge this run → PR follow-up POST → Cluster → Security audit → Cycle verify → Report |
| Known contract drift | Root `AGENTS.md` (*Pre-PR Maven verification*, change-class step 5) and `.grok/workflows/README.md` (C1, C2, B1, B2) still prescribe per-seat `clean install`. Stale relative to the isolation decision above; reconciling it is a human-gated rule change. Until then the contract formally outranks this row. |
