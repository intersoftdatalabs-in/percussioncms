## Summary

Machine analysis found **5** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 32 analyzed
- In-diff: 0 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-create-folder.spec.js:224 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 224)
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-recycle-purge-one.spec.js:58 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 58)
- Status: open

### Issue 3 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-rx-folder-mutations.spec.js:86 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 86)
- Status: open

### Issue 4 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-rx-folder-mutations.spec.js:289 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 289)
- Status: open

### Issue 5 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/helpers/explorer-copy-item.js:268 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 268)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (32 files under `modules/perc-qa-automation/frontend/tests/`, commit `d1308c9bad`):
- New helpers [explorer-mock-lookups.js](modules/perc-qa-automation/frontend/tests/helpers/explorer-mock-lookups.js) and [native-dialogs.js](modules/perc-qa-automation/frontend/tests/helpers/native-dialogs.js) include the required `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header.
- Every spec registering `trackNativeDialogs(page)` has a 1:1 matching `expect(nativeDialogs).toEqual([])` assertion.
- Native `dialog.accept()` / `dialog.dismiss()` handlers are replaced with explicit assertions against the in-app dialogs (`explorer-native-confirm`, `explorer-create-folder-prompt`, `explorer-bulk-workflow-dialog`) and their confirm/cancel/close states.
- No product code, rule files, or path-portability defects are introduced.
