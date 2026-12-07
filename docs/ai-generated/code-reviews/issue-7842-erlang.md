## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/editor/EditorHost.tsx:4857 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `setReviewOpen` cognitive=19 (max 15), cyclomatic=9 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

The focused tests pass, but blocked storage access can interrupt validation, and confirmed discard paths leave stale persisted errors behind.

Full review comments:

- [P2] Guard access to the sessionStorage property — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/editorFieldErrors.ts:443-446
  When browser policy blocks storage, accessing `sessionStorage` itself can throw `SecurityError`, including inside `typeof`. This happens before the persistence helpers' try/catch blocks. A blocked validation attempt can therefore reject before `setSaving(false)`, leaving the editor stuck saving instead of merely disabling persistence. Wrap the storage accessor in try/catch and return null on failure.

- [P2] Clear persisted errors on confirmed draft discard — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx:4831-4834
  After a failed save, choosing Discard in the leave dialog calls `discardUnsavedEdits()` directly, bypassing this cleanup in `handleRevert()`. Reopening that item restores errors and focuses fields belonging to the discarded draft, even though the form now contains the stored values. Move the persisted-error cleanup into the shared discard path and clear it when confirming an autosaved-draft discard too.

### Disposition (same turn)

Both Codex [P2]s were real and fixed on this branch before the PR:

- Storage-accessor guard: `browserFieldErrorAnchorStorage()` now wraps
  the `sessionStorage` probe in try/catch and returns null on failure, so
  a blocked-storage browser degrades to in-memory-only errors instead of
  rejecting the save path.
- Discard-path cleanup moved into the shared `discardUnsavedEdits()`
  (covers revert, leave-dialog discard, and sync confirm-leave, with the
  in-memory summary cleared alongside the anchors), and
  `handleConfirmDiscardAutosave()` drops persisted + in-memory anchors
  with the discarded autosave draft. Covered by the new
  `editor-host-field-error-anchor.spec.js` second leg
  ("discarding the draft drops anchors so reload stays clean").

Erlang static gate re-ran on the final diff: 0 in-diff findings
(1 preexisting cognitive-complexity suggestion on untouched
`setReviewOpen`, non-blocking); gate approve, may commit/push.

### Codex review (final diff)

The persistence helpers and 582 existing EditorHost tests pass, but restored focus fails for schema-only fields when type loading is asynchronous. A targeted reproduction confirmed this regression.

Review comment:

- [P2] Keep restored focus queued until the schema finishes loading — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx:2271-2274
  When the persisted error targets a schema-only field (such as a date control omitted from GET fields), the scalar rows load before `loadType()` completes. Since `rows` is already nonempty, this branch clears the focus queue before the invalid row exists. The summary subsequently appears, but focus never returns to the invalid field. A delayed-schema regression test reproduces this. Preserve the queue while `loading` is true, then resolve the target after schema loading completes.

### Disposition — final Codex [P2] (same turn)

The schema-only-row edge was real (`mergeEditorRows` injects rows for
schema kinds absent from the GET payload, so a nonempty row list does
not prove the target row exists until loading lifts). Fixed by also
keeping the focus queue while `loading` is true; the existing
`loading` dep retries the pass when the skeleton lifts. No new
Playwright leg stages a schema-absent field (the stub harness always
returns fields in GET); the two existing legs re-ran green on the
final bundle as the no-regression proof.
