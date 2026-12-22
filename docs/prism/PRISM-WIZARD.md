# PRISM new-project wizard

Walk a repository from zero to a runnable PRISM instantiation. **Universal Code** and the full **Workflow (Phases 0–7, steps 1–36)** are required. Spec Kit, OpenSpec, and BMAD are not.

Do not start Phases 0–6 on real items until every annex row is filled (`N/A` + reason, or `none`, is a fill; blank is not).

---

## 1. Vendor Universal Code (required)

PRISM's moral constitution is **Universal Code** (currently v1.0.2; record the version you vendor). Every PRISM repo vendors it; a global or user-level copy does not substitute.

1. Fetch the canonical file: [UC-v1.0.2.md](https://github.com/monkeyking-hq/universal-code/blob/main/UC-v1.0.2.md).
2. Store it in-repo **verbatim**, including its `hashseal` / signature frontmatter. Do not strip the frontmatter; without it nothing can be verified.
3. Vendor the signer's public key: copy upstream's [`.hashseal/allowed_signers`](https://github.com/monkeyking-hq/universal-code/blob/main/.hashseal/allowed_signers) into the repo. The key embedded in the signature block is not a trust anchor; a forger embeds their own.
4. Verify the signature against that pinned key (for example `hashseal check --require-signature --allowed-signers <key file> <UC path>`). A digest-only check proves the text matches its own hash, not who sealed it.
5. Record the UC path, key file, and exact verify command in **Constitution embed**. Seats rerun the command at Workflow step 4.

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

Optional: [PRISM-COMPARE.md](PRISM-COMPARE.md). This folder's `README.md` is a per-repo index; write your own or omit it.

## 3. Write a root agent contract

A short instruction file at the repo root (whatever your tools already load: `AGENTS.md`, `CLAUDE.md`, or equivalent) that:

- Points at the vendored Universal Code, METHOD, Workflow, and the **filled** annex
- Names local override files (personal identity) and forbids committing them
- Defers stack commands to the annex (do not fork METHOD)
- Names which extra analyzers, if any, block merge

Record its path in **Root contract**.

## 4. Fill the annex (required rows first)

Walk [PRISM-ANNEX.md](PRISM-ANNEX.md) top to bottom. It is the single source of truth for which rows are `(required)` versus `(or N/A + reason)` or `(or none)`. Fill every row; leave nothing blank. Proof rows hold exact commands a seat can run, not descriptions.

**Known contract drift:** `none` until you have drift. Do not invent it.

## 5. Run Phase 7 (required)

Steps 23–36 in [PRISM-WORKFLOW.md](PRISM-WORKFLOW.md) are the rest of the same runbook. To make Phase 7 operational:

1. **Name the cadence** (nightly, weekly, every Friday).
2. **Name who walks steps 23–36** (a human with the checklist, or an agent that does not implement product diffs in this phase).
3. **Record both in `Phase 7 cadence`** and map local names (or `"Workflow Phase 7 as written"`) in **`Phase 7 mapping`**. If `Phase 7 cadence` is `N/A`, the wizard is not done.

## 6. First proofs

1. **One-item smoke.** One trivial change through Phases 0–6: isolated workspace, annex-driven proof, independent review, human gate if rules moved, publish without self-merge.
2. **Cycle smoke.** One Phase 7 pass (steps 23–36) that may run no work items. Prove claim sweep, skip matrix, tip proof, and a report still happen.
3. **Fail-closed intake.** Confirm an untrusted or hostile tracker item is not seated.

## 7. Done when

- [ ] Sealed Universal Code and the pinned signer key are in-repo, the signature verifies with the recorded command, and the annex points at both
- [ ] METHOD and Workflow are present unmodified
- [ ] Filled annex has **no blank rows**
- [ ] Phase 7 cadence and Phase 7 mapping are filled (steps 23–36 will actually run)
- [ ] Root contract points at UC, PRISM, and the filled annex
- [ ] One-item smoke and cycle smoke have each run once

Until then, PRISM is still intent. Do not tell agents they are "on PRISM."
