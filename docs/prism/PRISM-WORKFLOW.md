# PRISM Workflow

Runbook for a task under the **PRISM Method**. This file is the sequence, not the stack: every command, tool, path, and forge comes from the project's agent contract via the **Instantiation Annex** below. Phases 0–6 are one seat's work; Phase 7 is the host's unattended cycle. A step whose Annex row is empty stops and reports.

---

## Phase 0 — Isolated workspace
1. **Own workspace for parallel work**: a dedicated worktree, clone, or copy from current upstream. Never share one between concurrent tasks; follow the contract on whether solo work may use the primary checkout.
2. **Prove identity first**: the working-tree root is the assigned workspace, or abort the turn.
3. **Seed local overrides** from the primary (identity, host notes) and run the seed check; if the primary has an override the workspace lacks, stop before committing. Never commit overrides; "absent here" does not mean "none exist."

## Phase 1 — Bootstrap and classification
4. **Load governance**: the vendored constitution embed (verify its seal), then the root contract.
5. **Resolve hierarchy** for each area touched: local override → area contract → root contract.
6. **Classify**: name the change class, whether user-facing docs apply, and **now** whether any rule, skill, prompt, or policy file will be edited. A yes arms the Phase 6 human gate for the rest of the task.
7. **Claim-check** (shared queues): item open, unclaimed by others, no covering change. If one covers it, absorb into it. Never clear another runner's claim.

## Phase 2 — Companions
8. **Inspect a peer** of the same change class and inventory every artifact kind it touches: production code and public contracts (plus reverse dependents); unit, integration, and end-to-end tests; packaging, installers, and required scripts with platform counterparts; customer/operator docs.
9. **Write the closure checklist before editing.** Oversized work becomes one or two vertical slices with companions included—never layer-wise changes.

## Phase 3 — Implementation
10. **Production and companions together**, scoped diffs, surrounding style; no repo-wide reformatting.
11. **Tests match production** types and wiring; restore shared state in teardown.
12. **Portability and safety**: the project's portable path/I/O APIs; its license and copyright rules for new files; no secrets in output or commits; read-only auth checks; no elevated or host-sharing sandboxes.
13. **Debug from the first failure**, not the cascade.

## Phase 4 — Blast-radius proof
14. **Climb the Annex proof ladder** inside the workspace: static checks → affected or full tests per tiering → reverse dependents for public-contract changes (recorded, or `none`). Never skip tests; no new warnings; record exact commands, filters, and counts. Never publish into or mutate shared resources other seats consume.
    - No automated suite for the touched behavior: add characterization tests or record a residual; never report green.
    - Proof only possible interactively: return *unverified — needs human proof*.
15. **Docs smoke** when customer-facing docs changed: stable identifiers, links, the project's doc build.

## Phase 5 — Independent review
16. **Strict review by the Annex reviewer.** A review tool run on this seat is evidence; merge judgment belongs to a different seat or model. In-scope bug, missing-test, companion, and portability findings get one fix pass on the same change, then one re-review. Out-of-scope and pre-existing findings become capped residuals. Suppress only verified false positives, on the exact line, recorded in the ledger. Sanitize before writing or pasting any report.
17. **Persist the review**: sanitized report in the permanent review location, summarized in the change request; harvest recurring findings into the canonical pattern memory.

## Phase 6 — Human gate, publication, follow-up
18. **Armed flag from step 6?** Stop before commit, present the rule diff, and wait for explicit human approval. Product changes may proceed; rule files do not ride along.
19. **Publish** only after all gates: commit, push, open the change request with review summary, exact proof commands and results, reverse-dependent check, and the docs item (*updated* or *N/A* + reason). Never approve or merge your own change.
20. **Follow up**: answer each review comment with the mitigation (commit, change, backing test), resolve it, and re-check the resolution state.
21. **Close only through the close gate**: every acceptance criterion, with evidence on the integration tip. Partial slices leave items open.
22. **Clean up**: keep the workspace while the change is in flight; remove and prune it when the task ends. State removal or the keep reason in the handoff.

## Phase 7 — Unattended cycle (host)

The host does not implement. It spawns seats only on signal; each seat runs Phases 0–6 and returns a structured result. Every waited-on step carries a heartbeat and a hard timeout (one retry, different method).

1. **Decide**: thin preflight producing the skip matrix (known zero skips; unknown runs) and an implement queue of one item per parent.
2. **Reconcile** fully implemented items through the close gate.
3. **Follow up (pre)**: conflicts and open review threads on owned in-flight changes.
4. **Triage**: product first, debt backfill; gate-check blockers; claim; fill seats.
5. **Peer review**: other-operator or other-model changes go to the independent reviewer, who may approve and merge.
6. **Drain** owned open changes: reviewer merges accepted green work; findings get one fix pass and re-review; leftovers become residuals.
7. **Work seats**: a skip decision spawns nothing; otherwise claim-check → Phases 0–6 → structured result with proof evidence.
8. **Merge this run's clean changes** via the reviewer. Where the forge forbids approval under the implementer's identity, the contract names the fallback—never implementer self-merge.
9. **Follow up (post)** on this run's changes and leftover blockers.
10. **Union** conflicting in-flight changes only when the contract recommends it, and open the union only once it passes proof.
11. **Security audit** of known open alerts, severity first; dismissals only via the ledger.
12. **Cycle verify**: full suites once on the integration tip; live proof only for surfaces built this cycle; capped retries, then structured failure. The cycle ends here; failures lead the next cycle.
13. **Report** from seat artifacts (no report agent); audit every close and reopen unverified ones.

---

## Instantiation Annex

Fill the middle column's question for your project. Rows left empty make the dependent steps stop-and-report. The right column is this repository's instantiation.

| PRISM element | Fill with | Percussion CMS |
|---|---|---|
| Constitution embed | Vendored, sealed path | `docs/policies/UC-EMBED-v1.0.2.md` (hashsealed; wins over global copies) |
| Root contract | Daytime gates file | `AGENTS.md` |
| Unattended-cycle contract | Host/seat contract and which copy wins | `.grok/workflows/README.md` (wins over mirrors) + `night-gates` skill + `.opencode/agents/*` |
| Rule-file classes (human gate) | Paths that need human approval | `AGENTS*.md`, `Claude.md`, `modules/ai-shared-develop/src/main/resources/{skills,agents,prompts}/**`, `.kilocode/**`, `.grok/**`, `.opencode/**` |
| Supported platforms | OS/runtimes portability must cover | Windows, Linux, macOS; Java 25 |
| Workspace mechanism | Isolation and seeding | git worktrees; `scripts/night-seed-worktree.py`; cleanup `scripts/prune-stale-worktrees.py` |
| Forge, change request, tracker | Where changes open and items close | GitHub PRs and issues (`intersoftdatalabs-in/percussioncms`) |
| Claim mechanism | How seats claim items | Live Work claim-check per the unattended-cycle contract (author and claim re-verified at seat start) |
| Proof ladder — seat | Static checks, tests, tiering, exclusions | Reactor or standalone `mvnw package`, tests on, outputs in workspace `target/`; no feature-branch SNAPSHOTs into a shared local repo. Affected `-Dtest=` per 2026-12-01 tiering; full module `package` for shared Spring/CXF contexts, static shared state, rest/sitemanage adaptor surfaces. Vitest affected specs for UI. Reverse deps recorded as `downstream_checked`. If a seat must install: `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository`. |
| Proof ladder — cycle verify | Serialized full-suite proof | `clean install` of touched modules on the integration tip only |
| Live / UI proof | Tools and tiers | `perc-devctl qa-up` → `qa-health` → surface-filtered Playwright (`modules/perc-qa-automation/`); Tier L (TS-only) on the warm cell, Tier F for installer/startup/auth/packaging; screenshots as absolute GitHub URLs |
| Interactive-only fallback | What happens when no scripted proof exists | None needed today; return unverified per Phase 4 |
| Reviewer | Role, tool, sanitizer, report location | Erlang persona via `mkd-code-review` + Codex, sanitized by `scripts/sanitize-erlang-review.py`; reports in `docs/ai-generated/code-reviews/` + PR-body review section. CLI on the Work seat is evidence; merge judgment is the Erlang seat. |
| Pattern memory | Single canonical home | `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`; harvest `scripts/erlang-harvest-review-patterns.py --apply` |
| Suppression ledger | Ledger and analyzer config | `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md` + `.github/codeql/` config/models |
| Docs tree | Customer-facing docs and smoke | `product-docs/8.2/` (stable frontmatter `id:`; `scripts/build-cms-docs.*` / `scripts/ci-smoke-product-docs.*`) |
| License rule | Header rule for new files | Apache-2.0; owner by file birth year per `AGENTS.md` |
| Close action | Close syntax and evidence | `Fixes #N` / `Closes #N` only with per-criterion evidence on the integration tip |
| Host loop | Concrete phase names | Decision front → Reconcile → PR follow-up PRE → Triage → Peer review → leftover drain → Work seats → Review & merge this run → PR follow-up POST → Cluster → Security audit → Cycle verify → Report |
| Known contract drift | Contract text that disagrees with this Annex | Root `AGENTS.md` (*Pre-PR Maven verification*, change-class step 5) and `.grok/workflows/README.md` (C1, C2, B1, B2) still prescribe per-seat `clean install`. Stale relative to the isolation decision above; reconciling it is a human-gated rule change. Until then the contract formally outranks this row. |
