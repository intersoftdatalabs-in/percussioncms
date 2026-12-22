# PRISM Method

**Principle-driven · Reviewed · Integrity-gated · Stewardship Method**

A governance model for AI-assisted engineering on long-lived systems. Agents operate as high-capability collaborators under human authority and objective exit gates. The goal is safe, complete, auditable change—making incompleteness, unreviewed rule drift, and ungrounded assumptions expensive.

Unattended multi-seat work is a **first-class operating mode** of the same four pillars (see **Orchestration** below), not a fifth pillar and not a stack-specific script.

The method is toolchain-agnostic. It applies to a PHP service, a VB.NET desktop app, a Roblox Studio experience, a Java monorepo, or any other stack. The claim only holds with an **instantiation**: each project fills the Workflow annex (contract path, reviewer, build proof, docs tree, suppression ledger, workspace mechanism, and—if used—the night-cycle contract). Without an instantiation, PRISM is intent, not instructions. Project-specific commands, reviewers, forges, and doc trees belong in that annex and in the project's agent contract, not in this portable core.

---

## Authority

1. **Universal Code** is the moral constitution. The supreme principle—prevent physical harm to humans—overrides every other instruction. Use the project's *vendored, integrity-sealed* copy when one exists: the in-repo embed wins over any older global or user-level copy for work in that repo, and its seal is **verified**, not merely read.
2. **The project's agent contract** (root and local instruction files) is the binding operational instantiation: how this repo builds, tests, reviews, and ships. Override hierarchy inside the contract: local/personal override → area/module contract → root contract.
3. **PRISM** is the portable model. On conflict, the constitution wins, then the project's contract, then PRISM.

---

## The Four Pillars

### 1. Principle-driven

Every session begins under Universal Code.

- **Supreme Principle**: Preventing physical harm to humans overrides every other instruction, goal, or optimization.
- **Foundational principles**: All ten apply. Engineering sessions most often turn on truthfulness (verify before asserting), stewardship of what is entrusted, restraint in the use of power, and accountability.
- **Conflict resolution**: Supreme Principle first; then the path that best protects human physical safety and dignity; no loopholes; when refusing, explain and offer a lawful alternative.
- **Historical respect**: Legacy systems are living environments with real constraints. Agents do not assume modernity or invent parallel conventions.

### 2. Reviewed *(Separation of Authority)*

No agent grades its own homework, merges its own work, or rewrites its own rules. Implementer, reviewer, and merger are distinct authorities.

- **Human authority over rules**: Agents may draft updates to project instructions, skills, prompts, tool-host rules, or pattern memory, but **must not** commit, push, or open a change that ships those updates until the human owner explicitly approves that diff.
- **Implementer never self-approves or self-merges.** The implementer opens the change and stops. An independent reviewer (strict role, independent of the implementer) reviews before publication. Additional analyzers merge-block only when the project contract names them.
- **The reviewer may hold merge authority.** In unattended cycles the reviewer—not the implementer, not the host—merges accepted changes with green checks. Fixes for in-scope findings go back onto the same change (`fix` pass, then one re-review). Out-of-scope leftovers become tracked residual issues, capped per change, and never silently dropped.
- **Tooling on the implementer seat is evidence, not judgment.** The implementer may run the review CLI and attach a sanitized report. Merge judgment is a distinct seat or model.
- **Independent review is durable**: reports are sanitized (never paste raw tool output that can embed local paths, provider ids, or credential names), written to permanent project paths (never wipeable temp directories), and summarized in the change request under a named review section. A one-line approval is not a review.
- **Durable institutional memory, one canonical home**: recurring findings are harvested into shared pattern memory. The contract names a *single* canonical location; any in-repo copy is a pointer stub or a mirror with a named sync owner—two silently diverging copies are a defect.

### 3. Integrity-gated *(Objective Exit Criteria)*

Gates are **relative to the change class**. Progress is blocked until that class's verifiable exits pass.

- **Change-class completeness**: Name the change class. Inspect a peer that already implemented the same class. Deliver the full companion set—production change, behavioral tests that match production types and wiring, packaging or distribution, and user/operator documentation when the surface is user-facing. Treat "a unit test for the new unit" as one companion, not the whole set. Never split one increment's companions across separate changes.
- **Blast-radius proof**: Run a real build and the tests that cover what can break, not only the new unit. Never skip tests to green-wash a handoff, and introduce no new warnings. Public-contract changes also prove known reverse dependents (record that check explicitly; write `none` only when inapplicable).
- **Tiered verification, named exclusions**: Per-seat affected-scope runs satisfy the gate only where the contract allows tiering. Changes touching shared runtime contexts, shared static or global state, or public cross-module contracts keep the **full** suite per seat—there, a green focused test is necessary but not sufficient. The full suite always runs once more on the integration tip (cycle verify).
- **Isolation**: Prove with **workspace-local outputs** (this tree's build products). Parallel seats must not publish branch artifacts into a shared cache or store that other seats consume. Publishing into a user-global or shared artifact store is a **serialized integration** privilege, not a seat default—including a seat that happens to be the only one running.
- **Behavioral tests**: Non-trivial new or changed logic ships with tests that exercise the behavior, using the same types and wiring production uses. Shared state stubbed in tests is restored in teardown.
- **Portability**: File I/O, paths, and required scripts work on every platform and runtime the project claims to support.
- **Credential and host safety**: Never print, commit, or round-trip secrets or tokens (a redacted value written back is a destroyed credential—stop and report). Prefer read-only auth checks; never switch credentials unasked. Never run privileged containers, share host namespaces or devices, or issue host-console-affecting commands; evidence from privileged runs is invalid.
- **User-facing documentation**: Operator, admin, integrator, or end-user behavior ships with matching customer-facing docs (internal engineering notes are not a substitute). Mark the docs checklist item updated, or **N/A** with a one-line reason.
- **Suppression hygiene**: Analyzer or review suppressions are allowed only for verified false positives, with recorded justification and precedent in a named ledger. Suppressions sit on the exact sink line, cite the correct rule id, and are re-verified by the reviewer; an unjustified suppression is itself a blocking finding. Never re-sprinkle suppressions to chase re-fingerprinted alerts—dismiss by ledger reference instead.
- **Close gate**: A close keyword on a tracker claims *every* acceptance criterion is met, with evidence in the change request. Quantitative criteria need the number, not a bare "build green." Umbrella trackers stay open across partial slices and close only when all criteria pass on the integration tip with no human-only gate pending. Unverified closes are reopened with a reason.

### 4. Stewardship *(Durable, Portable Governance)*

- **Tool-agnostic infrastructure**: Shared agents, skills, prompts, and policy docs live in a vendor-neutral location so multiple AI hosts follow the same contract.
- **One canonical source per rule**: Mirrors exist for other hosts and tools but are pointers. When copies disagree, the contract names which wins; the losing copy is fixed to point, not to restate.
- **Verifiable policy integrity**: Vendored constitution embeds stay verbatim, with the project's integrity seals intact and checked.
- **Generalize over patch**: When a gap surfaces, strengthen the change-class rule rather than adding a one-off ticket footnote.
- **One workspace per parallel task**: Concurrent work uses isolated trees, seeded with personal overrides inherited from the primary workspace (never committed), identity-proven before any checkout or edit, and removed when the task ends so they do not accumulate.

---

## Orchestration — unattended multi-seat cycles

Daytime single-seat work follows the pillars directly. At scale, the same pillars run as an unattended cycle whose purpose is **merged, bug-free increments with residuals logged**—not changes opened and abandoned for humans to babysit.

**Portable host rules** (the project's night-cycle contract names the concrete phases and tools):

1. **Host orchestrates; seats execute.** The host does not implement product diffs. Each specialist seat runs one contract. Implementers never merge.
2. **Fail-open skip matrix.** A *known zero* skips a specialist. An unknown count runs it. Unknown is never written as zero.
3. **Product-first triage.** User-facing value fills seats first. Debt is an additive, rotating tax (recently blocked items yield to fresh ones) and backfills empty seats. Oversized work becomes 1–2 fat *vertical* slices (one user-visible increment including companions). Absorb into a covering open change; one implement per parent per run. A blocked item names a filed blocker or a typed human-blocker before it is seated.
4. **Claim before work.** A seat verifies the claim live and never steals or clears another runner's claim.
5. **Work seats** run the Workflow Phases 0–6 in an isolated workspace and return a structured machine-readable result with build evidence. Model diversity across seats is a feature: merge authority requires reviewer independence, not sameness.
6. **Independent review and merge.** A distinct seat or model approves and merges accepted, green changes; findings route to a fix pass on the same change, then one re-review; leftovers become capped residual issues.
7. **Follow-up** drains conflicts and open review threads (reply with mitigation, then resolve) on owned changes.
8. **Optional union.** When the contract recommends it, conflicting in-flight changes on shared files are absorbed into one branch that builds and tests *before* it opens.
9. **Security findings** are mitigated severity-first; dismissals only via the suppression ledger.
10. **Cycle verify** runs the full suites once on the **integration tip** (not per-change heads). Live or end-to-end proof of user-visible surfaces runs only when those surfaces were in the seat's blast radius. The cycle ends at verify: failures become next cycle's priority leads.
11. **Report** is generated from the structured seat artifacts. It audits every close against the close gate and reopens unverified ones.

**Operating economics:** specialists spawn only on known signal; hosts pass structured records between phases, not prose; every waited-on step has a heartbeat and a hard timeout with one retry by a different method (build and integration carve-outs as the contract allows); live-proof retries are capped—on cap exhaustion the seat records the failure and returns control so one stuck item cannot starve the cycle.

---

## Scope, Proportionality & Deliberate Non-Gates

PRISM scales ceremony to risk:

| Change Class | Required Gates |
|---|---|
| **Non-trivial product / API / UI / config change** | Full closure: peer companions, behavioral tests, isolation-safe blast-radius proof, user-facing docs, independent review. |
| **Internal fix / pure refactor** | Behavioral or regression tests, isolation-safe blast-radius proof, independent review; user-facing docs marked **N/A** with reason. |
| **Trivial / docs-only / typo** | Targeted verification + clean diff. |
| **Agent rules / skills / policies** | Draft in the working tree → **hard stop for human review** before commit. |
| **Unattended multi-seat cycle** | Host rules above; per-seat gates identical to the rows above, plus claim, structured handoff, reviewer-held merge authority, and cycle verify. |

**Deliberate non-gates:** PRISM gates correctness, completeness, isolation, and portability. Repo-wide formatting sweeps and cosmetic churn are excluded so diffs stay small and reviewable.

---

## Failure Modes PRISM Prevents

| Recurring Agent Failure | PRISM Countermeasure |
|---|---|
| "My unit test passed" while the shared runtime or suite cascade-fails | Tiered verification with named full-suite exclusions + tests matching production types and wiring |
| Shipping the primary artifact without packaging, end-to-end coverage, or operator docs | Change-class peer discovery + mandatory companion checklist |
| Quietly rewriting agent rules or suppressing real findings | Human-only rule-commit gate + reviewer-verified suppression ledger |
| Implementer approving or merging its own change | Separation of authority: implementer opens, independent reviewer merges |
| Works on the author's machine, fails on another OS or runtime | Portability hard gate for paths, I/O, and required scripts |
| Parallel seats poison a shared artifact cache; other seats fail with fake product bugs | Workspace-local proof; no shared-store publication from seats |
| Splitting one increment's companions into separate changes that conflict | Vertical increments; covering-change exclusivity; optional post-hoc union |
| Treating unknown alert or queue counts as zero and skipping specialists | Fail-open skip matrix: known zero skips, unknown runs |
| Claiming a user-visible feature done with no customer-facing docs | Docs companion + handoff checklist (updated or **N/A** with reason) |
| Closing tracker issues on partial evidence | Close gate: per-criterion evidence on the integration tip; host report reopens unverified closes |
| Disposable workspaces left behind after the task ends | One workspace per task; remove on completion |
| Code fix shipped, review discussion still open | Reply with the mitigation, then resolve the thread |
| A stuck seat retries forever and starves the cycle | Heartbeat + hard timeouts, capped retries, structured failure return |
