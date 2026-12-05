# Erlang review — issue #7706 (FolderSecurityPanel cognitive complexity)

## Pre-push local review (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

Baseline before the refactor (same command, same pack): function
`FolderSecurityPanel` cognitive=27 (max 15), cyclomatic=21 (max 15).
After extracting `toPrincipalDrafts`, `confirmSaveWhenLockout`,
`persistSecurityProps`, `fetchSecurityProps`, the `useFolderSecurityState`
hook, and the `FolderSecuritySaveBar` presentational component, the
finding is gone and no new findings were introduced.

### Codex review

The refactor removes guaranteed save-state cleanup when the host callback throws. All 20 existing FolderSecurityPanel tests pass, but they do not cover this regression.

Review comment:

- [P2] Restore guaranteed cleanup around the post-save callback — `WebUI/src/main/ts/contentExplorer/FolderSecurityPanel.tsx` (`completeSecuritySave` / `attemptSave`)
  If a host-supplied `onSaved` callback throws, `attemptSave()` now rejects before `setPendingSave(false)`, leaving the mounted panel permanently unable to save further edits. Previously, the surrounding catch/finally surfaced the error and always cleared the pending flag. Preserve that exception handling around the callback and guarantee pending-state cleanup with `finally`.

Mitigation (applied): added module-scope `completeSecuritySave`
(success path runs `markSaved` + `onSaved` inside try/catch that
surfaces a throwing host callback as a save error — the exact
pre-refactor semantics) and wrapped the post-transport settle in
`attemptSave` with try/finally so `pendingSave` always clears.
Added a regression test ("throwing onSaved is surfaced as a save
error and the panel stays usable") to
`FolderSecurityPanel.test.tsx`: 21/21 pass. Re-ran the
machine-only gate after the fix: still 0 findings, approve.
