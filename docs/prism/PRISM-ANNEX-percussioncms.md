# PRISM Instantiation — Percussion CMS

Filled annex for **this repository**. Rows match the portable template in [PRISM-ANNEX.md](PRISM-ANNEX.md). Seats here read this file for commands, paths, and tools.

| PRISM element | Percussion CMS |
|---|---|
| Constitution embed | `docs/policies/UC-EMBED-v1.0.2.md` (hashsealed; wins over global copies). Signer key `.hashseal/allowed_signers` (vendored from upstream `monkeyking-hq/universal-code`). From the repository root: `hashseal check --require-signature --allowed-signers .hashseal/allowed_signers docs/policies/UC-EMBED-v1.0.2.md`. hashseal 0.7.0 writes `hashseal-bundle/report.json` in the working directory; it is gitignored. |
| Root contract | `AGENTS.md` |
| Phase 7 cadence | Nightly scheduled OpenCode/Grok cycle; defined in `.grok/workflows/README.md` (wins over mirrors) + `night-gates` skill + `.opencode/agents/*`. Wait bounds follow that README (heartbeat, timeout, one retry, capped live-proof retries); on exhaustion record a structured failure and continue. |
| Rule-file classes (human gate) | `AGENTS*.md`, `Claude.md`, `modules/ai-shared-develop/src/main/resources/{skills,agents,prompts}/**`, `.kilocode/**`, `.grok/**`, `.opencode/**` |
| Supported platforms | Windows, Linux, macOS; Java 25 |
| Workspace mechanism | git worktrees; solo-on-primary per `AGENTS.md`; seeding `scripts/night-seed-worktree.py` (`--check` at seat start); cleanup `scripts/prune-stale-worktrees.py`. Seats must not mutate the shared local Maven repository (see proof ladder) or the warm QA cell outside a serialized live-proof slot. |
| Forge, change request, tracker | GitHub PRs and issues (`intersoftdatalabs-in/percussioncms`) |
| Claim mechanism | Queue-time: GitHub `in progress` label + `night-claim:v1` HTML comment via `scripts/night-queue-claim.py` (Work re-verifies at start and pre-PR; released on non-PR exit; stale sweep `night-queue-claim.py sweep-stale`; never strip another runner's label) |
| Integration branch and push policy | Integration branch `main`. Never push to `main`. History rewrites: `--force-with-lease` only when the contract allows; no lease-less force-push. |
| Forge wait policy | No remote-CI polling. Follow-up is conflicts and review threads only. |
| Follow-up order | Oldest first; finish all threads on a change before the next change. Conflicting leftovers may be combined by PR cluster (union branch) when preflight recommends it. |
| Triage debt and residuals | Additive debt quota plus backfill; recently blocked items rotate behind fresh product work. Residual cap per PR: `max_erlang_residuals` in `.grok/workflows/README.md`. |
| Live-proof teardown | Always tear down the QA cell (`perc-devctl qa-down` / stop the cell) after live proof. |
| Cycle-verify human routing | `none`. Failures lead the next cycle; no assumed human-QA handoff. |
| Proof ladder — one item | Reactor or standalone `mvnw package`, tests on, outputs in workspace `target/`; no feature-branch SNAPSHOTs into a shared local repo. Affected `-Dtest=` per the 2026-12-01 tiered verification (`.grok/workflows/README.md`, C1); full module `package` for shared Spring/CXF contexts, static shared state, rest/sitemanage adaptor surfaces. Vitest affected specs for UI. Reverse deps recorded as `downstream_checked`. If a seat must install: `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository`. |
| Proof ladder — integration tip | `clean install` of touched modules on the integration tip only (Workflow step 35). Widening to a larger suite is a human decision. |
| Live / UI proof | `perc-devctl qa-up` → `qa-health` → surface-filtered Playwright (`modules/perc-qa-automation/`); Tier L (TS-only) on the warm cell, Tier F for installer/startup/auth/packaging; screenshots as absolute GitHub URLs |
| Interactive-only fallback | `none`. Phase 4 still returns unverified when no scripted path exists. |
| Reviewable form | N/A — reviewed sources are text (Java, JS/TS, XML/XSL, JSP) |
| Reviewer | Erlang persona via `mkd-code-review` + Codex, sanitized by `scripts/sanitize-erlang-review.py`; reports in `docs/ai-generated/code-reviews/` + PR-body review section. CLI on the Work seat is evidence; merge judgment is the Erlang seat. Same-login APPROVE rejection: Erlang seat posts COMMENT LGTM and merges with `--admin`. |
| Pattern memory | `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`; harvest `scripts/erlang-harvest-review-patterns.py --apply` |
| Security analyzer and suppression ledger | GitHub code scanning (CodeQL) open alerts; ledger `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md`; config/models `.github/codeql/` |
| Docs tree | `product-docs/8.2/` (stable frontmatter `id:`; `scripts/build-cms-docs.*` / `scripts/ci-smoke-product-docs.*`) |
| License rule | Apache-2.0; owner by file birth year per `AGENTS.md` |
| Close action | `Fixes #N` / `Closes #N` only with per-criterion evidence on the integration tip. These auto-close at merge (steps 28/31), before tip proof (step 35), so the step 36 close audit is the effective gate. |
| Phase 7 mapping | Workflow Phase 7 as written. Local night names: Decision front (Preflight fallback, incl. stale claim cleanup) → 23–24 · Reconcile → 25 · PR follow-up PRE → 26 · Triage → 27 · Peer PR review → 28 · Erlang leftover → 29 · Work → 30 · Erlang review (this run) → 31 · PR follow-up POST → 32 · PR cluster → 33 · Security audit → 34 · Cycle verify → 35 · Report → 36. Night step 1 (Identity) records host and model before step 23. |
| Known contract drift | Root `AGENTS.md` (*Pre-PR Maven verification*, change-class step 5) and `.grok/workflows/README.md` (C1, C2, B1, B2) still prescribe per-seat `clean install`. Stale relative to the isolation decision above; reconciling it is a human-gated rule change. Until then the contract formally outranks this row. |
