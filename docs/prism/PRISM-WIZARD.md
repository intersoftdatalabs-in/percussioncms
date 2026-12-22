# PRISM new-project wizard

Walk a repository from zero to a runnable PRISM instantiation. Universal Code and Workflow **Phase 7** (the host loop) are required. Spec Kit, OpenSpec, and BMAD are not.

Do not start seats until every annex row is filled (`N/A` + reason, or `none`, is a fill; blank is not).

A completed example (this factory only): [PRISM-ANNEX-percussioncms.md](PRISM-ANNEX-percussioncms.md).

---

## 1. Vendor Universal Code (required)

PRISM's moral constitution is **Universal Code v1.0.2**. Every PRISM repo vendors it; a global or user-level copy does not substitute.

1. Fetch the canonical file: [UC-v1.0.2.md](https://github.com/monkeyking-hq/universal-code/blob/main/UC-v1.0.2.md).
2. Store it in-repo **verbatim**, including its integrity seal (`hashseal` / signature frontmatter if present).
3. Record the path in the annex row **Constitution embed**.
4. Verify the seal once on install and at the start of every seat (Workflow step 4).

Stop if you cannot vendor a sealed copy. PRISM does not run on an unstated ethics file.

## 2. Copy the portable files

Keep these four unchanged except for links that already point at the annex:

| File | Role |
|---|---|
| [PRISM-METHOD.md](PRISM-METHOD.md) | Why |
| [PRISM-WORKFLOW.md](PRISM-WORKFLOW.md) | Seat (0–6) and host (7) |
| [PRISM-ANNEX.md](PRISM-ANNEX.md) | Template — copy, then fill a project-named file |
| [PRISM-WIZARD.md](PRISM-WIZARD.md) | This checklist |

Copy the annex template to a project-named fill, for example `PRISM-ANNEX-<project>.md`. METHOD and Workflow keep linking the template; the template's first lines must point at **this** repo's fill.

Optional: [PRISM-COMPARE.md](PRISM-COMPARE.md).

## 3. Write a root agent contract

A short instruction file at the repo root (whatever your tools already load: `AGENTS.md`, `CLAUDE.md`, or equivalent) that:

- Points at the vendored Universal Code, METHOD, Workflow, and the **filled** annex
- Names local override files (personal identity) and forbids committing them
- Defers stack commands to the annex (do not fork METHOD)

Record its path in **Root contract**.

## 4. Fill the annex (required rows first)

Walk [PRISM-ANNEX.md](PRISM-ANNEX.md) top to bottom. For each row, write a concrete answer or `N/A` + reason.

**Never `N/A` these:**

| Row | Minimum that counts as filled |
|---|---|
| Constitution embed | In-repo path to sealed UC |
| Root contract | Path to the file from step 3 |
| Unattended-cycle contract | Who or what runs Phase 7, how often, and where that is written. A human walking Phase 7 on a calendar is valid. A scheduled agent is valid. "We will skip the host" is not. |
| Host loop | "Workflow Phase 7 as written" or named steps that cover Decide → … → Report |
| Rule-file classes | Paths that need human approval before commit |
| Supported platforms | The OS/runtimes you actually claim |
| Workspace mechanism | How parallel seats isolate (worktree, clone, or copy) and how overrides are seeded |
| Forge, change request, tracker | Where work is claimed, reviewed, and closed |
| Claim mechanism | How an item is claimed, re-verified, expired, released |
| Proof ladder — seat | How this stack proves a change inside one workspace |
| Proof ladder — cycle verify | How the integration tip is proved once per cycle |
| Reviewer | Independent reviewer role (not the implementer) |
| Close action | How a tracker item closes, and that it needs per-criterion evidence on the tip |

**May be `N/A` + reason:** Live/UI proof (no user surface), docs tree (library with no operator docs), interactive-only fallback (you already have scripted proof), suppression ledger (no analyzer yet — then you may not suppress).

**Known contract drift:** `none` until you have drift. Do not invent it.

## 5. Stand up Phase 7 (required)

Phase 7 is the host loop. It is not optional ceremony. Even a one-human team needs it: someone (or a schedule) must Decide, Reconcile, follow up, Triage, review, drain, spawn work, merge via a non-implementer, cycle-verify, and Report.

Minimum viable host:

1. **Cadence** — name it (nightly, weekly, every Friday).
2. **Host identity** — a person with this checklist, or an agent that only orchestrates (never implements).
3. **Seats** — implementer seats run Phases 0–6 only; they never merge.
4. **Reviewer** — a different seat or model; human merge is allowed if the annex says the forge cannot record agent approval.
5. **Skip matrix** — known zero skips a specialist; unknown runs it.
6. **Cycle verify** — full proof on the integration tip once per cycle, not on each change head.
7. **Report** — generated from seat records; unverified closes reopen.

Write the cadence and host identity into **Unattended-cycle contract**. If that row is `N/A`, the wizard is not done.

## 6. First proofs

1. **Seat smoke.** One trivial change through Phases 0–6: isolated workspace, annex-driven proof, independent review, human gate if rules moved, publish without self-merge.
2. **Host smoke.** One Phase 7 pass that may spawn nothing. Prove Decide → Report still runs (skip matrix, claim sweep, cycle verify, report file).
3. **Fail-closed intake.** Confirm an untrusted or hostile tracker item is not seated.

## 7. Done when

- [ ] Sealed Universal Code is in-repo and the annex points at it
- [ ] METHOD and Workflow are present unmodified
- [ ] Filled annex has **no blank rows**
- [ ] Unattended-cycle contract and Host loop are filled (Phase 7 will actually run)
- [ ] Root contract points at UC, PRISM, and the filled annex
- [ ] Seat smoke and host smoke have each run once

Until then, PRISM is still intent. Do not tell agents they are "on PRISM."
