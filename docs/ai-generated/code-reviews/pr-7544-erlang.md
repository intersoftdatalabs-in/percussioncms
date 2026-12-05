# Erlang review — PR #7544: fix(WebUI): clone item to another folder (#7527)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction.
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7544
- Files (10): `cloneItemToFolder.ts` (new orchestrator + delta resolver),
  `CloneToFolderDialog.tsx`, shell/reduced-actions wiring, `messages.ts`,
  Vitest ×2 (29 tests), Playwright spec, product-docs.

## Static gate (this review, sanitized)

Machine analysis: **0 findings, 0 blocking bugs**. Recommendation: approve
(static only — Codex overrules, see below).

## Independent pass (this review)

- Read `cloneItemToFolder.ts` (`resolveCloneCopyPath` + `runCloneItemToFolder`)
  in full. The Codex P1 below is confirmed real: when `added.length > 1` and
  one entry case-matches `sourceName`, the resolver prefers the same-name
  match even though the delta is ambiguous. A concurrent same-folder,
  same-name creation in the list→copy→list window makes the subsequent
  `renameOne` hit another user's item while reporting success. Narrow window,
  silent wrong-target write — a genuine in-diff bug, not a theoretical nit.
- Minimal in-diff fix direction (for erlang-fix, not this turn): treat a
  multi-added delta as ambiguous (`return null` → named conflict error,
  dialog stays open) unless the copy identity can come from the server;
  never rename a same-name match out of an ambiguous set. The P2
  partial-completion note (rename-fail leaves a persisted generated-name
  copy, dialog reports only failure, no refresh/retry) is recorded for the
  same pass but is non-blocking.

### Codex review

One in-diff `[P1]` (**blocking**) + one `[P2]` (recorded); 29 focused tests
passed but do not cover these paths:

- [P1] Identify the created copy by server-issued identity —
  `WebUI/src/main/ts/contentExplorer/cloneItemToFolder.ts:176-178`. If
  another user creates an item with the source name between the destination
  listings while this copy receives a uniquified name, this branch selects
  the unrelated source-name match even though multiple items were added.
  The subsequent rename modifies the other user's item and reports success,
  leaving the actual clone unchanged. → **BLOCKS merge.**
- [P2] Preserve partial completion when the rename fails —
  `WebUI/src/main/ts/contentExplorer/cloneItemToFolder.ts:267-270`. Copy
  succeeds but rename fails → persisted generated-name copy, dialog reports
  only failure, no refresh; resubmit duplicates. Non-blocking; handle in the
  fix pass or a follow-up at host discretion.

## Verdict

**request-changes (BLOCK).** Real in-diff P1: ambiguous listing-delta
resolution can rename another user's item and report success. Do NOT merge;
handing to erlang-fix. Re-run the static gate + Codex after the fix.

---

# Re-review (Erlang, 2026-12-02 UTC) — after erlang-fix `f8a0eecb68`

- Head reviewed: `f8a0eecb68` ("fail closed on ambiguous clone delta"), 3 commits. Cycle stonemonkey-20261201T214051Z.
- Prior verdict: request-changes on one real in-diff P1 (ambiguous same-name delta resolve).

## Static gate (re-review, sanitized)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent pass (re-review)

- `resolveCloneCopyPath` no longer prefers a same-name match out of a multi-added delta: exactly one added child resolves, else `null` → named conflict error, dialog stays open, no rename attempted. P1 wrong-target-rename path closed.
- Regression cover verified: "returns null on an ambiguous delta", "fails closed when a concurrent same-name creation makes the delta ambiguous", "never renames when a concurrent same-name creation makes the delta ambiguous" (`renameOne` never called). 31 `it`/`test` blocks across the two Vitest files.

### Codex review (re-run, sanitized)

No `[P0]`/`[P1]`. Two `[P2]`, non-blocking: rename-fail partial completion (genuine; already residual #7551) and destination-prefill (assessed false positive — in-repo `folderPath`-is-the-repository-folder contract in `sitePath.ts`, same peer pattern as Copy/Move, live H2 Playwright 2/2 through this prefill).

The clone flow leaves persistent duplicates after rename failures and initializes its destination from an item path rather than a folder. All 31 focused tests passed, but they do not prevent these defects.

Full review comments:

- [P2] Preserve the created copy when the rename fails — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/contentExplorer/cloneItemToFolder.ts:267-270
  If copying succeeds but renaming returns an error, the copy remains persisted while the dialog reports failure. Submitting again runs another copy operation, accumulating unwanted duplicates; the shell also skips its refresh because the handler rejected. Retain the created copy for a rename-only retry, or explicitly surface partial completion and refresh the destination.

- [P2] Initialize the destination with the containing folder — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/contentExplorer/ReducedActions.tsx:618-618
  For listed assets and pages, the server populates `PSPathItem.folderPath` with the full repository path including the item name, not its containing folder (`PSPathItemService.findItems` and `PSSitePathItemService` both append the name). Consequently, entering a new name while retaining this prefilled destination attempts to list an item as a folder and fails. Derive the parent finder path or use the currently open folder instead.

## Verdict (re-review)

**approve — Erlang LGTM.** Checks green (incl. CodeQL javascript-typescript). Residual: #7551 (recorded previously). Merging per host `allow_erlang_squash_merge=true`.
