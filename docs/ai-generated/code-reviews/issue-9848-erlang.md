<!--
  Copyright (c) 2026 Intersoft Data Labs, Inc.
  SPDX-License-Identifier: Apache-2.0
-->
# Erlang pre-push review — issue #9848

Folder Security USER/ROLE selector & directory picker (parent #4530).
Static gate: `mkd-code-review analyze --pack percussion --format
markdown --gate advisory --git-base origin/main --machine-only`
(sanitized via `scripts/sanitize-erlang-review.py`). LLM stage skipped
(machine_only_mode; no local Ollama per operator direction 2026-11-22).

The 2 suggestion-severity `tests.empty-catch` rows flag the documented
best-effort `finally` editor-reset / panel-reopen catches in the
Playwright spec; the persisted ACL is verified by assertion after the
`finally` block, so failures are not silently swallowed. Non-blocking
per the gate (0 blocking bugs).

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-folder-security-principal-picker.spec.js:231 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 231)
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-folder-security-principal-picker.spec.js:252 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 252)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### Codex review

No actionable regressions were identified in the changes relative to the specified merge base. Both focused Vitest files passed, covering 38 tests; live-CMS Playwright tests were not run.
