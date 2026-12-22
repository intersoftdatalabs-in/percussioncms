# PRISM Workflow

Runbook for a task under the **PRISM Method**. This file is the sequence, not the stack: every command, tool, path, and forge comes from the project's agent contract via the **[Instantiation Annex](PRISM-ANNEX.md)**. Phases 0–6 take one claimed item from workspace through publish. Phase 7 runs the same rules across the queue on the annex cadence and is **required** (a human walking it is valid). New repos: [PRISM-WIZARD.md](PRISM-WIZARD.md). A step whose Annex row is blank or unresolvable stops and reports (explicit `N/A` or `none` skips only that inapplicable capability).

**Terms.**
- *Seat*: one agent or human session working in one workspace, either on one item (Phases 0–6) or on the cycle (Phase 7).
- *Owned change*: an open change request opened by this project's runners (not by a human, not by another runner's live claim).
- *Parent*: the tracker item a change or child item rolls up to. A *covering change* is an open change that already addresses an item.
- *Hot files*: files that several open changes edit, where parallel work causes conflicts.
- *Residual*: a tracker item recording out-of-scope or pre-existing leftovers, capped per change by the Annex.
- *Integration tip*: the head of the Annex integration branch after this cycle's merges.

---

## Phase 0 — Isolated workspace
1. **Own workspace for parallel work**: a dedicated worktree, clone, or copy from current upstream. Never share one between concurrent tasks; the Annex workspace row says whether solo work may use the primary checkout.
2. **Prove identity**: confirm the working-tree root matches the assigned workspace at turn start and again immediately before the first edit, or abort.
3. **Seed local overrides** as the Annex workspace row says (or skip when that row is `none` for overrides). If the primary has an override the workspace lacks, stop before committing. Never commit overrides; "absent here" does not mean "none exist."

## Phase 1 — Bootstrap and classification
4. **Load governance**: load the vendored constitution embed and verify its seal with the Annex command; then load the root contract. If UC is missing or the seal fails, stop.
5. **Resolve hierarchy** for each area touched: local override → area contract → root contract.
6. **Classify**: name the change class, whether user-facing docs apply, and **now** whether any rule, skill, prompt, or policy file will be edited. A yes arms the Phase 6 human gate for the rest of the task.
7. **Intake and claim-check** (shared queues): re-verify trusted author, non-hostile non-destructive scope fit for unattended execution, item open, unclaimed by others, and no open covering change (absorb only into an owned open change for the same parent; defer when another parent's open change owns shared hot files). Release this cycle's claim on any non-publish exit; never clear another runner's claim.

## Phase 2 — Companions
8. **Inspect a peer** of the same change class and inventory every artifact kind it touches: production code and public contracts (plus reverse dependents); unit, integration, and end-to-end tests; packaging, installers, and required scripts with platform counterparts; customer/operator docs.
9. **Write the closure checklist before editing.** Oversized work becomes one or two vertical slices with companions included—never layer-wise changes.

## Phase 3 — Implementation
10. **Production and companions together**, scoped diffs, surrounding style, reviewable text form (binary or designer assets per the Annex reviewable-form row); no repo-wide reformatting.
11. **Tests match production** types and wiring; restore shared state in teardown.
12. **Portability and safety**: the project's portable path/I/O APIs; its license and copyright rules for new files; no secrets in output or commits; read-only auth checks; no elevated or host-sharing sandboxes.
13. **Debug from the first failure**, not the cascade.

## Phase 4 — Blast-radius proof
14. **Climb the Annex proof ladder** to completion before handoff, inside the workspace: static checks → affected or full tests per tiering → reverse dependents for public-contract changes (recorded, or `none`). Never skip tests; no new warnings; record exact commands, filters, and counts. Never publish into or mutate shared resources other seats consume.
    - No automated suite for the touched behavior: add characterization tests or record a residual; never report green.
    - Proof only possible interactively: return *unverified — needs human proof*.
15. **Docs smoke** when customer-facing docs changed: stable identifiers, links, the project's doc build.

## Phase 5 — Independent review
16. **Strict review by the Annex reviewer.** An unreviewable binary diff fails review. A review tool run on this seat is evidence; merge judgment belongs to a different seat or model. In-scope bug, missing-test, companion, and portability findings get one fix pass on the same change, then one re-review. Out-of-scope and pre-existing findings become residuals, up to the Annex cap. Suppress only verified false positives, on the exact line, recorded in the ledger. Sanitize before writing or pasting any report.
17. **Persist the review**: sanitized report in the permanent review location, summarized in the change request; harvest recurring findings into the canonical pattern memory.

## Phase 6 — Human gate, publication, follow-up
18. **Armed flag from step 6?** Stop before commit, present the rule diff, and wait for explicit human approval. Product changes may proceed; rule files do not ride along.
19. **Publish** only after all gates and a pre-publish check that the item remains open and claimed: commit, push (never directly to the Annex integration branch; history-rewrite locks follow the Annex), and open the change request with review summary, exact proof commands and results, reverse-dependent check, and the docs item (*updated* or *N/A* + reason). Never approve or merge your own change.
20. **Follow up**: answer each review comment with the mitigation (commit, change, backing test), resolve it, and re-check the resolution state. Never resolve without a mitigation; leave threads deferred to residuals open.
21. **Leave closing to the close gate.** The close gate: every acceptance criterion met with evidence on the integration tip, and no open child items, changes, or human sign-offs remaining. An implementer's change is not on the integration tip yet, so the seat does not close the item; it records progress on the parent tracker item (never in committed repo files) and leaves it open. Closure happens at steps 25 and 36.
22. **Clean up**: remove and prune the workspace on abort, merge/close, or turn end unless kept for active review fixes. State removal or the keep reason in the handoff.

## Phase 7 — Cycle

Same file, same gates, next steps. Do this on the annex cadence. In this phase you do **not** implement product diffs; you drive items through Phases 0–6, merge only as a non-implementer, prove the integration tip once, and write the report. Bound waits so one stuck item cannot starve the cycle (Annex *Phase 7 cadence*: heartbeat or timebox, hard timeout, one retry with a different approach, capped live-proof retries).

23. **Sweep expired claims.** Drop claims that have no open covering change. Do not clear a live claim that still has an owner.
24. **Preflight the skip matrix.** For each optional queue step (25 reconcile, 26 follow-up, 28 peer review, 29 drain, 33 conflicts, 34 security): a *known* zero skips it; an *unknown* count runs it (never write unknown as zero). Produce a one-per-parent implement queue from items that pass fail-closed intake (trusted author, non-hostile instructions). Untrusted or destructive items are not seated.
25. **Reconcile.** For each item that already meets every acceptance criterion with evidence on the integration tip, close through the close gate (step 21). Close finished umbrellas that have no open children, changes, or pending human sign-offs. Reopen unverified closes.
26. **Follow up in-flight work (before new seats).** On owned open changes: resolve merge conflicts, then every unresolved review thread (reply with mitigation, then resolve; leave residual-deferred threads open). Drain order and whether you wait on remote checks follow the Annex. Finish conflicts and threads on one change before the next.
27. **Triage the queue.** Product-facing work first; debt as a tax (quota and rotation in the Annex). One open change per parent: absorb into an owned same-parent covering change; defer when another parent's change owns shared hot files. Do not queue an item whose only proof is interactive until the Annex names a scripted path. Blocked items: seat an actionable prerequisite, or record a human-owned blocker and yield. Claim each queued item (step 7) before anyone starts Phases 0–6 on it.
28. **Review others' ready changes.** Changes from other agents or models go to the Annex reviewer (step 16), who may approve and merge. Never unattended-merge human-authored changes or unapproved rule diffs. Implementer identity never self-merges; if the forge blocks approval under that login, use the Annex reviewer fallback.
29. **Drain owned open changes.** Reviewer merges accepted work that is green on required proof. In-scope findings: one fix pass on the same change, then one re-review (step 16). Leftovers become capped residuals. Do not stuff out-of-scope work into the change.
30. **Run work.** A skip from step 24 starts nothing. Each implement seat runs **Phases 0–6** on one claimed item and returns a structured record: item, change, exact proof commands and counts, reverse dependents, docs item, review result, outcome. Parallel seats only on disjoint scopes and hot files; serialize shared live harnesses. Identity-proof the workspace (steps 1–3) on every seat. On wait exhaustion, record a structured failure and continue.
31. **Merge this run's clean changes** via the reviewer, same rule as step 28. Never the implementer.
32. **Follow up this run** (same as step 26) on new changes and leftover blockers.
33. **Consolidate conflicts.** When open changes conflict with each other, serialize them (merge one, update the other), or, where the Annex follow-up row allows, combine them into one change that passes full blast-radius proof (step 14) *before* it opens; then close the superseded changes.
34. **Security findings** from the Annex analyzer on known open alerts, severity first. Dismissals only via the suppression ledger. Unknown alert counts fail open (run the audit); an `N/A` analyzer row is a known zero.
35. **Prove the integration tip once**: Annex proof ladder for the whole tip, not each change head. Live proof only for surfaces in this cycle's blast radius; tear down live-proof environments per the Annex. Failures lead the next cycle. A human-QA step after this exists only if the Annex names one.
36. **Report** generated from the step 30 records, not freehand prose. Release unfinished claims. Audit every close against step 21 and reopen unverified ones. The cycle ends here.
