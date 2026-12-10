## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 42 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:2430 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleRequiredSave` cognitive=13 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:2554 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleSearchableSave` cognitive=12 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

All three Codex P2s below were mitigated in this slice before opening the PR (field-rule `reset()` handle wired into Cancel; unlock-failure-after-save keeps edit mode with a Cancel retry path, 404 treated as released; all round-trip specs updated to the save-releases-lock flow). No P0/P1 findings.

Cancellation leaves field-rule drafts intact, failed unlocks lose the release path, and migrated Playwright tests retain incompatible post-save expectations. The focused toolbar and detail-panel Vitest suites passed all 151 tests but do not cover these failures.

Full review comments:

- [P2] Reset field-rule drafts when cancelling edits — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w1/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:1540-1540
  After editing a field-rule expression and clicking Cancel, the child retains its drafts: `ContentTypeFieldRulesSection` resets only when `idOrName` or its field-name catalog changes, not when `canEdit` changes. Clearing only the parent's dirty flag leaves cancelled expressions visible on re-entry and can persist them alongside later rule edits. Reset or remount the child when discarding edits. The mounted-state behavior is confirmed in [the developer guidelines](WebUI/src/main/ts/developer/AGENTS.md#L16).

- [P2] Preserve lock ownership when release fails — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w1/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:2119-2126
  If saving succeeds but unlocking fails with a network error or HTTP 500, this catch still clears ownership and announces “Lock released.” The server can retain the lock for 30 minutes, while Cancel is disabled and unmount cleanup no longer attempts release because `heldLockRef` is false. Distinguish an already-expired lock from a failed release, retaining a release/retry path and reporting the latter accurately.

- [P2] Update round-trip specs for automatic release after Save — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-w1/modules/perc-qa-automation/frontend/tests/developer-content-type-field-rules.spec.js:310-311
  On a successful save, `handleSave` now releases the lock, so this assertion deterministically fails against the changed UI. The following restore also fills a disabled textarea without reacquiring the lock, potentially leaving the marker persisted after failure. Update the affected round-trip specs to expect “Not locked” after Save and click Edit before subsequent changes; the same stale expectation occurs later in this field-rules spec and other migrated specs.
