# PRISM Workflow

Operational runbook for executing an AI-assisted task under the **PRISM Method**. Commands, test runners, and review tools come from the **project's agent contract** (see the Instantiation Annex). This file is the sequence, not the stack. Phases 0–6 are one seat's work. Phase 7 is the host's unattended cycle, in portable form; concrete phase names and tools live in the annex.

---

## Phase 0 — Isolated workspace
1. **Give the task its own workspace** when work will run in parallel with other agents: a dedicated worktree, clone, or project copy from current upstream. Never share one workspace between concurrent tasks; never do task work in the primary checkout.
2. **Prove identity before touching anything**: confirm the working-tree top-level is the assigned workspace; abort the turn if not.
3. **Seed local overrides** from the primary workspace (personal identity, host notes) and run the project's seed check—if the primary has an override the workspace lacks, stop before committing anything. Never commit those override files; never assume "absent here" means "no overrides exist."

## Phase 1 — Bootstrap, Context & Classification
4. **Load governance**: read the project's vendored, integrity-sealed constitution embed and verify its seal (an older global copy never overrides the in-repo embed), then the root agent contract.
5. **Resolve rule hierarchy**: for each area you will touch, check local override → area/module contract → root contract.
6. **Classify the task**: name the change class (product/API/UI/config, internal fix, trivial/docs, or rule/policy update), whether user-facing docs apply, and—**now, not later**—whether any rule, skill, or policy files will be edited. A yes means the Phase 6 human gate is already armed; carry that flag through every phase.
7. **Claim-check** (shared queues): verify the item is open, unclaimed by others, and has no covering open change. If a covering change exists, absorb into it—never open a second. Never clear another runner's claim or label.

## Phase 2 — Companion Discovery & Checklist
8. **Inspect peers**: locate an existing implementation of the same change class. Inventory every artifact kind it touches:
   - Production code and any public contracts (plus their known reverse dependents)
   - Unit tests, integration/runtime tests, and end-to-end coverage for user-visible surfaces
   - Packaging, installers, and required scripts (with platform counterparts where the project requires them)
   - Customer/operator documentation
9. **Build the closure checklist**: write down the exact companion set before editing. Treat "unit test for my new unit" as one item, not the checklist. For oversized work, cut 1–2 fat *vertical* slices (complete user-visible increments, companions included)—never split one increment into layer-wise changes.

## Phase 3 — Implementation
10. **Implement production + companions together**: keep diffs scoped; match surrounding style without repo-wide reformatting.
11. **Match production types in tests**: stub and fake with the same types and wiring production uses; restore shared state in teardown.
12. **Maintain portability and safety**: use the project's portable path and I/O APIs; apply its license and copyright rules on new files (including a birth-year/owner rule where the contract has one). Never print or commit secrets; prefer read-only auth checks. Never run privileged or host-namespace containers or host-console-affecting commands.
13. **Diagnose from the first failure**: when suites cascade, trace the earliest root cause rather than patching symptoms.

## Phase 4 — Blast-Radius Verification
14. **Prove the blast radius, isolation-safe.** Never skip tests; introduce no new warnings; record exact commands and counts as evidence. Use **workspace-local outputs**. Do not publish branch artifacts into a shared store other seats consume.
    - *Tiering:* affected-scope runs are enough only where the contract allows; shared runtime contexts, shared static or global state, and public cross-module contracts keep the full suite per seat. Public-contract changes also build known reverse dependents; record that check explicitly.
    - *Serialized integration / cycle verify:* the full suite on the integration tip, once, for the whole cycle.
15. **Smoke-check docs** (when customer-facing docs changed): verify stable identifiers, links, and the project's doc build or smoke.

## Phase 5 — Independent Review & Suppression Hygiene
16. **Run independent strict review** (the reviewer role named in the contract):
    - The implementer may run the review CLI and attach a sanitized report (**evidence**). Merge judgment is a distinct seat or model.
    - Fix all in-scope bug, missing-test, companion-gap, and portability findings; the fix pass goes on the same change, then **one re-review**. Out-of-scope leftovers become capped residual issues recorded on the change; pre-existing findings in touched files are filed as debt residuals, never silently dropped and never blocking in-scope merge.
    - For verified false positives only, add a minimal suppression on the exact sink line citing rule id, justification, and precedent, and record it in the suppression ledger. Where the contract mandates sanitizing review output before writing or pasting it, sanitize first—always.
17. **Persist the review artifact**: sanitized report in the designated permanent directory (never a wipeable temp path), summarized in the change request's review section. Harvest recurring findings into the contract's single canonical pattern-memory location.

## Phase 6 — Human Gate, Publication & Follow-up
18. **Check the armed flag from step 6**: if any agent rules, skills, prompts, or policy files were edited, **stop before commit**, present that diff explicitly, and wait for explicit human approval. Product fixes may proceed; rule files may not ride along unreviewed.
19. **Commit, push, and open the change request** (only after all gates clear): include the review summary/artifact, exact build/test commands with results (including any test-filter used), reverse-dependent check, and the product-documentation item (updated, or **N/A** with reason). The implementer does not approve or merge their own change.
20. **Post-open follow-up**: reply inline to each review comment with the mitigation (commit hash, what changed, backing tests), then resolve the thread; re-verify resolution state rather than assuming it. Outdated threads get the same reply + resolve.
21. **Close only through the close gate**: a close keyword asserts every acceptance criterion with evidence on the integration tip. Partial slices leave trackers open.
22. **Clean up**: keep the isolated workspace while the change is in flight; remove it when the task ends (merged, closed, or abandoned) and prune stale registrations. State the removal (or the keep reason) in the handoff.

## Phase 7 — Unattended cycle (host)

When the project runs unattended cycles, the **host** walks the portable host rules in `PRISM-METHOD.md` → **Orchestration** and spawns seats only on signal. Each seat executes Phases 0–6 and returns structured evidence. Concrete phase names, skip matrix, models, and live-proof tools are in the Instantiation Annex and the project's night-cycle contract.

The host:

1. Runs a thin decision/preflight pass (fail-open skips; implement queue of one item per parent).
2. Reconciles fully-implemented items through the close gate.
3. Follows up owned in-flight changes when blockers exist (conflicts, open threads).
4. Triages product-first, gate-checks blockers, claims, and fills seats.
5. Sends other-operator or other-model changes through the independent reviewer (who may approve and merge).
6. Drains owned open changes: reviewer merges accepted green work; findings get one fix pass + re-review; leftovers become residuals.
7. Spawns work seats (`disposition=skip` spawns nothing): claim-check → Phases 0–6 → structured result with build evidence.
8. Merges this-run clean changes via the reviewer. Same-login approval limits degrade per the contract; they never become implementer self-merge.
9. Follows up this-run changes (and any leftover blockers).
10. Unions conflicting in-flight changes only when the contract recommends it, and only after that union branch is green.
11. Audits security findings on known open alerts (unknown runs fail-open).
12. Cycle-verifies full suites on the integration tip; live proof of user-visible surfaces only when those surfaces were built. Waited-on steps carry a heartbeat and a hard timeout (one retry, different method); live-proof retries are capped, then the seat fails structured.
13. Writes the report from seat artifacts (no report agent). Audits every close against the close gate and reopens unverified ones. The cycle ends at verify.

---

## Instantiation Annex (fill per project)

| PRISM element | Percussion CMS instantiation |
|---|---|
| Constitution embed | `docs/policies/UC-EMBED-v1.0.2.md` (hashsealed; wins over a global older copy) |
| Root contract | `AGENTS.md` (daytime gates) |
| Night-cycle contract | `.grok/workflows/README.md` (wins over mirrors) + `night-gates` skill + `.opencode/agents/*` |
| Host loop (this repo) | Decision front → Reconcile → PR follow-up PRE → Triage → Peer review → leftover drain → Work seats → Review & merge this run → PR follow-up POST → Cluster → Security audit → Cycle verify → Report |
| Reviewer | Erlang persona via `mkd-code-review` + Codex, sanitized by `scripts/sanitize-erlang-review.py`; reports in `docs/ai-generated/code-reviews/` + PR-body review section. CLI on the Work seat is evidence; merge judgment is the Erlang seat. |
| Build proof | Isolation-safe default: reactor or standalone `mvnw package` with tests on (workspace `target/`, no feature-branch SNAPSHOTs into a shared local repo). Affected `-Dtest=` per 2026-12-01 tiering; full module `package` for shared Spring/CXF contexts, static shared state, and rest/sitemanage adaptor surfaces. Reverse dependents recorded as `downstream_checked`. Serialized cycle-verify may use `clean install`. Per-worktree `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository` when a seat must install. Evidence in the PR body. |
| UI live proof | `perc-devctl qa-up` → `qa-health` → surface-filtered Playwright (`modules/perc-qa-automation/`). Tier L (TS-only) on the warm cell; Tier F for installer/startup/auth/packaging. Screenshots as absolute GitHub URLs. |
| Docs tree | `product-docs/8.2/` (frontmatter `id:` stable; smoke via `scripts/build-cms-docs.*` / `scripts/ci-smoke-product-docs.*`) |
| Suppression ledger | `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md` + `.github/codeql/` config/models |
| Pattern memory | `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md` (canonical); harvest via `scripts/erlang-harvest-review-patterns.py --apply` |
| Workspace seeding | `scripts/night-seed-worktree.py`; cleanup `scripts/prune-stale-worktrees.py` |
| Close keyword | GitHub `Fixes #N` / `Closes #N` only with per-criterion evidence on the integration tip |
