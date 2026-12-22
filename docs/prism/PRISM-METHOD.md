# PRISM Method

**Principle-driven · Reviewed · Integrity-gated · Stewardship**

A governance model for AI-assisted engineering on long-lived systems. Agents work as high-capability collaborators under human authority and objective exit gates. The aim is safe, complete, auditable change: incompleteness, unreviewed rule drift, and ungrounded claims are made expensive.

PRISM is stack-agnostic. It applies to any application language or framework **once the project vendors Universal Code and fills the [Instantiation Annex](PRISM-ANNEX.md)**. Workflow Phase 7 (the host loop) is required. Without those, PRISM is intent, not instructions. New repos: [PRISM-WIZARD.md](PRISM-WIZARD.md).

**Layering.** This file is the *why*. [Workflow](PRISM-WORKFLOW.md) Phases 0–6 are one seat's *how*; Phase 7 is the host's required unattended cycle; the [Annex](PRISM-ANNEX.md) binds both to one project. Build tools, frameworks, reviewers, forges, trackers, and doc trees are named only in the Annex and the project's contract. How PRISM relates to OpenSpec, GitHub Spec Kit, and BMAD: [PRISM-COMPARE.md](PRISM-COMPARE.md).

---

## Authority

1. **Universal Code** is the moral constitution and is **required**. Its Supreme Principle (prevent physical harm to humans) overrides everything. Vendor an integrity-sealed copy in the repo; it wins over older global copies, kept verbatim with its seal **verified**, not just read. A project that has not vendored UC has not instantiated PRISM.
2. **The project's agent contract** (root, area, and local instruction files) is the binding instantiation. Inside it: local/personal override → area contract → root contract.
3. **PRISM** is the portable model. On conflict: constitution, then contract, then PRISM.

A blank or unresolvable Annex row is a stop, not an invitation: the seat reports the gap instead of inventing a substitute tool, path, or gate (inapplicable rows must state `N/A` with a reason, or `none`). When the Annex and the contract disagree, the contract wins until a human-approved rule change reconciles them; the Annex records known drift explicitly.

---

## The Four Pillars

### 1. Principle-driven

- Every session starts under Universal Code. All ten foundational principles apply; engineering most often turns on **truthfulness** (verify before asserting—an unverified "done" is false witness), **stewardship**, **restraint**, and **accountability**.
- Conflict resolution: Supreme Principle first; then the path that best protects human safety and dignity; no loopholes; refusals explain and offer a lawful alternative.
- Legacy systems are living environments. Agents do not assume modernity or invent parallel conventions.

### 2. Reviewed — separation of authority

No agent grades its own homework, merges its own work, or rewrites its own rules.

- **Humans own the rules.** Agents may draft changes to instructions, skills, prompts, tool-host rules, or pattern memory, but do not commit or publish them until the human owner approves that diff.
- **Implementer opens; someone else merges.** Implementer, reviewer, and merger are distinct authorities. A review tool run on the implementer seat is *evidence*, not judgment. Merge judgment belongs to a different seat—ideally a different model—which may hold merge authority in unattended cycles. Extra analyzers block only where the contract says so.
- **Findings converge, not loop.** In-scope findings get one fix pass on the same change, then one re-review. Out-of-scope and pre-existing leftovers become capped residual items—never silently dropped, never blocking the in-scope merge.
- **Review is durable.** Reports are sanitized (no local paths, provider ids, or credential names), stored in a permanent project location, and summarized in the change request. A one-line approval is not a review.
- **One canonical memory.** Recurring findings are harvested into a single named pattern-memory home; other copies are pointers or mirrors with a named sync owner.

### 3. Integrity-gated — objective exit criteria

Gates scale with the **change class**; progress stops until that class's exits pass.

- **Companion completeness.** Name the change class, inspect a peer that already did it, and deliver the full companion set: production change, behavioral tests, packaging/distribution, and user/operator docs when the surface is user-facing. "A test for my new unit" is one companion, not the set. One increment's companions ship together—never split by layer.
- **Blast-radius proof.** Prove what can break, not just what was added, using the strongest executable proof the stack offers (see *Proof without a build*). Never skip tests to green a handoff; add no new warnings. Public-contract changes also prove known reverse dependents, recorded explicitly (`none` only when inapplicable).
- **Tiered verification with named exclusions.** Affected-scope runs suffice per seat only where the contract allows. Shared runtime contexts, shared static/global state, and public cross-boundary contracts keep the full suite per seat—a green focused test is necessary but not sufficient. The full suite always runs once more on the integration tip.
- **Isolation.** Prove inside the workspace. Seats never publish into, or mutate, a shared resource other seats consume—artifact caches, package stores, databases, running servers, ports, published environments. Writing to shared state is a serialized integration privilege, even for a seat that happens to run alone.
- **Tests match production.** Fakes use the same types and wiring production uses; shared state stubbed in tests is restored afterward.
- **Portability.** Paths, I/O, and required scripts work on every platform and runtime the project claims—and only those.
- **Credential and host safety.** Never print, commit, or round-trip secrets (a redacted value written back destroys the credential—stop and report). Prefer read-only auth checks; never switch credentials unasked. No elevated or host-sharing sandboxes; evidence from them is invalid.
- **User-facing docs.** User-visible behavior ships with customer-facing docs; internal notes are not a substitute. The handoff marks docs *updated* or *N/A* with a reason.
- **Suppression hygiene.** Suppress only verified false positives, on the exact line, with the correct rule id and a justification recorded in a named ledger. The reviewer re-verifies each; an unjustified suppression is itself blocking. Re-flagged alerts are dismissed by ledger reference, not re-suppressed.
- **Close gate.** Closing a tracker item claims *every* acceptance criterion with evidence on the integration tip; quantitative criteria need the number. Umbrella items stay open across partial slices and close once no open children, changes, or human sign-offs remain. Unverified closes are reopened.

### 4. Stewardship — durable, portable governance

- **Vendor-neutral home** for shared agents, skills, prompts, and policy so multiple AI hosts follow one contract.
- **One canonical source per rule**; mirrors point rather than restate, and the contract names the winner.
- **Tracker-resident progress**: multi-slice status lives on the parent tracker item, never in committed status files that conflict across concurrent changes.
- **Generalize over patch**: close a gap by strengthening the change-class rule, not with a ticket footnote.
- **One workspace per parallel task**: isolated, seeded with uncommitted personal overrides from the primary, identity-proven at start and before edits, removed on completion or abort.

---

## Proof without a build

Many stacks have no compile step, no headless test runner, or binary source. The gates do not relax; the Annex names how each is met.

- **Proof ladder.** Use every rung the stack offers: static checks (parse/lint/type) → automated tests → integration or in-engine harness → live proof. "No build" never means "no proof"; interpreted code still needs executed tests.
- **No suite yet.** Add characterization tests around the touched behavior before changing it, or record the missing coverage as a residual. Never report "suite green" when no suite ran.
- **Interactive-only proof** (IDE-, editor-, or device-bound). If the Annex has no scripted path, the result is *unverified*: the seat returns it as needing human proof, and unattended triage does not seat such items until a scripted path exists.
- **Reviewable form.** Changes must be reviewable as text. Binary or designer-generated sources need a text-serialized form or an Annex-named review method; an unreviewable diff fails review.
- **Isolation without artifacts.** When there are no build outputs, isolation applies to the mutable resources the stack does use (databases, dev servers, published places or environments, shared config).

---

## Orchestration — unattended multi-seat cycles

Orchestration is a **mode** of the four pillars, not a fifth pillar, and it is **required**. Its purpose is merged, verified increments with residuals logged—not changes opened and abandoned for humans to babysit. A human walking Phase 7 on a cadence is a valid host; skipping the host is not. Workflow Phase 7 gives the sequence; these are the reasons behind it.

- **Host orchestrates; seats execute.** The host never implements product diffs; each seat runs one contract; implementers never merge.
- **Fail open on work; fail closed on intake.** A known zero skips a specialist; an unknown count runs it (never written as zero). Intake trust and safety are the inverse: untrusted authors and hostile or destructive instructions fail closed.
- **Product first, debt as a tax.** User-facing value fills seats first; debt backfills and rotates so blocked items yield. Oversized work becomes one or two fat vertical slices. At most one open change per parent (same-parent work absorbs; cross-parent hot-file collisions defer). Blocked items seat an actionable prerequisite or record a human-owned blocker.
- **Claim before work.** Items are claimed before a seat starts, re-verified at start and before publish, and released on non-publish exit; expired claims without an open covering change are swept; no seat clears another runner's claim. When the host claims (queue time vs seat start) is an Annex detail.
- **Structured handoff.** Seats return machine-readable results with proof evidence; hosts pass records, not prose; the report is generated from those records.
- **Verify once, at the tip.** The full suites run on the integration tip, not on each change head. Live proof runs only for surfaces in the blast radius. Failures lead the next cycle. A human handoff after verify exists only if the Annex names one.
- **Bounded waiting.** Every waited-on step has a heartbeat and a hard timeout with one retry by a different method; live-proof retries are capped. On exhaustion the seat fails structured and returns control, so one stuck item cannot starve the cycle.
- **Diversity is a feature.** Merge authority requires an independent agent reviewer (and a distinct model where required)—never implementer self-merge, and never unattended auto-merge of human-authored changes or unapproved rule diffs.

---

## Proportionality and deliberate non-gates

| Change class | Required gates |
|---|---|
| Product / API / UI / config | Full closure: peer companions, behavioral tests, isolated blast-radius proof, user-facing docs, independent review |
| Internal fix / pure refactor | Regression or behavioral tests, isolated blast-radius proof, independent review; docs *N/A* with reason |
| Trivial / docs-only / typo | Targeted verification and a clean diff |
| Agent rules / skills / prompts / policy | Draft in the working tree → **human review before commit** |
| Unattended cycle | Same per-seat gates, plus claim, structured handoff, reviewer-held merge, cycle verify, close gate |

**Non-gates:** PRISM gates correctness, completeness, isolation, and portability. Repo-wide formatting sweeps and cosmetic churn are excluded so diffs stay small and reviewable.

---

## Failure modes PRISM prevents

| Recurring failure | Countermeasure |
|---|---|
| "My test passed" while the shared runtime or wider suite fails | Tiered verification with full-suite exclusions; tests match production types and wiring |
| Primary artifact shipped without packaging, end-to-end coverage, or docs | Peer discovery and a companion checklist written before editing |
| Agent rules quietly rewritten; real findings suppressed | Human rule gate; reviewer-verified suppression ledger |
| Implementer approves or merges its own change | Implementer opens; a different seat or model merges |
| Works on the author's machine, fails elsewhere | Portability gate on paths, I/O, and scripts |
| Parallel seats poison a shared cache or database, causing phantom bugs | Workspace-local proof; shared state is serialized integration only |
| One increment split into conflicting layer-wise changes | Vertical slices; one covering change per parent; optional union |
| Unknown counts treated as zero, or untrusted intake seated | Specialist skips fail open; author and hostile-instruction checks fail closed |
| "Suite green" on a stack where nothing executed | Proof ladder; unverified is reported as unverified |
| Trackers closed early or left open empty | Per-criterion close gate on the integration tip; finished umbrellas close; report reopens unverified closes |
| Fix shipped, review discussion left open (or bare-resolved) | Reply with the mitigation, then resolve; leave deferred threads open |
| Workspaces accumulate; stuck seats starve the cycle | Remove on completion; heartbeats, timeouts, capped retries |
