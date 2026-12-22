# PRISM new-project wizard

Walk a repository from zero to a runnable PRISM instantiation. **Universal Code** and the full **Workflow (Phases 0–7, steps 1–36)** are required. Spec Kit, OpenSpec, and BMAD are not.

Do not start Phases 0–6 on real items until every annex row is filled (`N/A` + reason, or `none`, is a fill; blank is not).

A completed example (this factory only): [PRISM-ANNEX-percussioncms.md](PRISM-ANNEX-percussioncms.md).

---

## 1. Vendor Universal Code (required)

PRISM's moral constitution is **Universal Code v1.0.2**. Every PRISM repo vendors it; a global or user-level copy does not substitute.

1. Fetch the canonical file: [UC-v1.0.2.md](https://github.com/monkeyking-hq/universal-code/blob/main/UC-v1.0.2.md).
2. Store it in-repo **verbatim**, including its integrity seal (`hashseal` / signature frontmatter if present).
3. Record the path in the annex row **Constitution embed**.
4. Verify the seal once on install and at Workflow step 4.

Stop if you cannot vendor a sealed copy. PRISM does not run on an unstated ethics file.

## 2. Copy the portable files

Keep these unchanged except for the annex template's pointer to *this* repo's fill:

| File | Role |
|---|---|
| [PRISM-METHOD.md](PRISM-METHOD.md) | Why |
| [PRISM-WORKFLOW.md](PRISM-WORKFLOW.md) | How (steps 1–36) |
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
| Phase 7 cadence | Who or what runs Workflow steps 23–36, how often, and where that is written. A human on a calendar is valid. A scheduled agent is valid. Skipping steps 23–36 is not. |
| Phase 7 mapping | "Workflow Phase 7 as written" (steps 23–36) |
| Rule-file classes | Paths that need human approval before commit |
| Supported platforms | The OS/runtimes you actually claim |
| Workspace mechanism | How parallel work isolates (worktree, clone, or copy) and how overrides are seeded |
| Forge, change request, tracker | Where work is claimed, reviewed, and closed |
| Claim mechanism | How an item is claimed, re-verified, expired, released |
| Proof ladder — one item | How this stack proves a change inside one workspace (steps 14–15) |
| Proof ladder — integration tip | How the integration tip is proved once per cycle (step 35) |
| Reviewer | Independent reviewer role (not the implementer) |
| Close action | How a tracker item closes, and that it needs per-criterion evidence on the tip |

**May be `N/A` + reason:** Live/UI proof (no user surface), docs tree (library with no operator docs), interactive-only fallback (you already have scripted proof), suppression ledger (no analyzer yet — then you may not suppress).

**Known contract drift:** `none` until you have drift. Do not invent it.

## 5. Run Phase 7 (required)

Steps 23–36 are the rest of the same runbook. Even a one-human team walks them on a cadence: sweep claims, skip matrix, reconcile, follow up, triage, review, drain, spawn 0–6, merge as a non-implementer, prove the tip, report.

Minimum:

1. **Cadence** — name it (nightly, weekly, every Friday).
2. **Who walks 23–36** — a person with this checklist, or an agent that does not implement product diffs in this phase.
3. **Implement work** — Phases 0–6 only; they never merge.
4. **Reviewer** — a different person or model; human merge is allowed if the annex says the forge cannot record agent approval.
5. **Skip matrix** — known zero skips that work; unknown runs it.
6. **Tip proof** — full proof on the integration tip once per cycle (step 35), not on each change head.
7. **Report** — generated from structured records; unverified closes reopen.

Write cadence and who-walks-it into **Phase 7 cadence**. If that row is `N/A`, the wizard is not done.

## 6. First proofs

1. **One-item smoke.** One trivial change through Phases 0–6: isolated workspace, annex-driven proof, independent review, human gate if rules moved, publish without self-merge.
2. **Cycle smoke.** One Phase 7 pass (steps 23–36) that may spawn nothing. Prove claim sweep, skip matrix, tip proof, and a report still happen.
3. **Fail-closed intake.** Confirm an untrusted or hostile tracker item is not seated.

## 7. Done when

- [ ] Sealed Universal Code is in-repo and the annex points at it
- [ ] METHOD and Workflow are present unmodified
- [ ] Filled annex has **no blank rows**
- [ ] Phase 7 cadence and Phase 7 mapping are filled (steps 23–36 will actually run)
- [ ] Root contract points at UC, PRISM, and the filled annex
- [ ] One-item smoke and cycle smoke have each run once

Until then, PRISM is still intent. Do not tell agents they are "on PRISM."
