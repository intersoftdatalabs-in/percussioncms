# PRISM Instantiation Annex

Project-specific answers for the [PRISM Method](PRISM-METHOD.md) and [Workflow](PRISM-WORKFLOW.md). The portable files stay stack-agnostic; this file binds them to one repo.

Fill the middle column for your project. Use explicit `N/A` (with reason) or `none` when a row does not apply. Blank or unresolvable rows make dependent Workflow steps stop and report. The right column is this repository's instantiation.

| PRISM element | Fill with | Percussion CMS |
|---|---|---|
| Constitution embed | Vendored, sealed path (or `global` if none) | `docs/policies/UC-EMBED-v1.0.2.md` (hashsealed; wins over global copies) |
| Root contract | Primary repository contract (defines area/local overrides) | `AGENTS.md` |
| Unattended-cycle contract | Host/seat contract and canonical winner (or `N/A`) | `.grok/workflows/README.md` (wins over mirrors) + `night-gates` skill + `.opencode/agents/*` |
| Rule-file classes (human gate) | Paths that need human approval | `AGENTS*.md`, `Claude.md`, `modules/ai-shared-develop/src/main/resources/{skills,agents,prompts}/**`, `.kilocode/**`, `.grok/**`, `.opencode/**` |
| Supported platforms | OS, runtimes, and engines portability must cover | Windows, Linux, macOS; Java 25 |
| Workspace mechanism | Isolation, override seeding, cleanup, shared resources not to mutate | git worktrees; `scripts/night-seed-worktree.py`; cleanup `scripts/prune-stale-worktrees.py` |
| Forge, change request, tracker | Where changes open, items track, and trusted authors resolve | GitHub PRs and issues (`intersoftdatalabs-in/percussioncms`) |
| Claim mechanism | How items are claimed, verified, expired, and released; queue-time vs seat-start | Queue-time: GitHub `in progress` label + `night-claim:v1` HTML comment via `scripts/night-queue-claim.py` (Work re-verifies at start and pre-PR; released on non-PR exit; never strip another runner's label) |
| Push / history-rewrite policy | Base-branch protection; whether force-push needs a lease/lock | Never push to `main`. History rewrites: `--force-with-lease` only when the contract allows; no lease-less force-push. |
| Forge wait policy | Whether seats poll remote CI/checks | No remote-CI polling. Follow-up is conflicts and review threads only. |
| Follow-up order | How in-flight threads and conflicts are drained | Oldest first; finish all threads on a change before the next change. |
| Triage debt | How debt competes with product work | Additive debt quota plus backfill; recently blocked items rotate behind fresh product work. |
| Live-proof teardown | How harnesses/environments are torn down | Always tear down the QA cell (`perc-devctl qa-down` / stop the cell) after live proof. |
| Cycle-verify human routing | Human-QA phase after verify, or none | None. Failures lead the next cycle; no assumed human-QA handoff. |
| Proof ladder — seat | Static checks, tests, tiering/exclusions, isolated caches | Reactor or standalone `mvnw package`, tests on, outputs in workspace `target/`; no feature-branch SNAPSHOTs into a shared local repo. Affected `-Dtest=` per 2026-12-01 tiering; full module `package` for shared Spring/CXF contexts, static shared state, rest/sitemanage adaptor surfaces. Vitest affected specs for UI. Reverse deps recorded as `downstream_checked`. If a seat must install: `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository`. |
| Proof ladder — cycle verify | Serialized full-suite proof | `clean install` of touched modules on the integration tip only |
| Live / UI proof | Runtime/UI harness and tiers (or `N/A`) | `perc-devctl qa-up` → `qa-health` → surface-filtered Playwright (`modules/perc-qa-automation/`); Tier L (TS-only) on the warm cell, Tier F for installer/startup/auth/packaging; screenshots as absolute GitHub URLs |
| Interactive-only fallback | What happens when no scripted proof exists | None needed today; return unverified per Phase 4 |
| Reviewer | Role, tool, binary/designer text form, sanitizer, report path | Erlang persona via `mkd-code-review` + Codex, sanitized by `scripts/sanitize-erlang-review.py`; reports in `docs/ai-generated/code-reviews/` + PR-body review section. CLI on the Work seat is evidence; merge judgment is the Erlang seat. |
| Pattern memory | Single canonical home | `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`; harvest `scripts/erlang-harvest-review-patterns.py --apply` |
| Suppression ledger | Ledger and analyzer config | `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md` + `.github/codeql/` config/models |
| Docs tree | Customer-facing docs and smoke (or `N/A`) | `product-docs/8.2/` (stable frontmatter `id:`; `scripts/build-cms-docs.*` / `scripts/ci-smoke-product-docs.*`) |
| License rule | Header rule for new files | Apache-2.0; owner by file birth year per `AGENTS.md` |
| Close action | Close syntax and evidence | `Fixes #N` / `Closes #N` only with per-criterion evidence on the integration tip |
| Host loop | Concrete phase names (or `N/A`) | Decision front → Reconcile → PR follow-up PRE → Triage → Peer review → leftover drain → Work seats → Review & merge this run → PR follow-up POST → Cluster → Security audit → Cycle verify → Report |
| Known contract drift | Contract text that disagrees with this Annex (or `none`) | Root `AGENTS.md` (*Pre-PR Maven verification*, change-class step 5) and `.grok/workflows/README.md` (C1, C2, B1, B2) still prescribe per-seat `clean install`. Stale relative to the isolation decision above; reconciling it is a human-gated rule change. Until then the contract formally outranks this row. |
