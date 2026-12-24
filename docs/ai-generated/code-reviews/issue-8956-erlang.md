# Pre-push local code review — issue #8956

## mkd-code-review analyze (machine-only, advisory gate)

## Summary

Machine analysis found **14** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 14
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:71 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 71)
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:111 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 111)
- Status: open

### Issue 3 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:113 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 113)
- Status: open

### Issue 4 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:116 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 116)
- Status: open

### Issue 5 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:130 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 130)
- Status: open

### Issue 6 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:132 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 132)
- Status: open

### Issue 7 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:137 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 137)
- Status: open

### Issue 8 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:293 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 293)
- Status: open

### Issue 9 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:353 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 353)
- Status: open

### Issue 10 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:355 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 355)
- Status: open

### Issue 11 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:385 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 385)
- Status: open

### Issue 12 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:594 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 594)
- Status: open

### Issue 13 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:596 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 596)
- Status: open

### Issue 14 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-translations.spec.js:725 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 725)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex primary unavailable (usage limit until Dec 27, 2026) — agy fallback run per night-gates. No local Ollama used.

Reviewed the uncommitted working-tree diff (`git diff origin/main`, since `HEAD` is `origin/main` at `f67c7278f6a09127336406b807a175684df42eae`) across the four modified Playwright specs (no rule files touched; untracked proof screenshot `docs/ai-generated/proofs/issue-8956-site-operations.png` not part of the text diff).

No `[BLOCK]` findings.

### Findings

- [NON-BLOCKING] [explorer-restore-revision.spec.js](modules/perc-qa-automation/frontend/tests/explorer-restore-revision.spec.js#L347): Extra blank line added before the new `test(...)` block.
- [NON-BLOCKING] [siteOperations.spec.js](modules/perc-qa-automation/frontend/tests/publishing/siteOperations.spec.js#L81-L83): `if (text.startsWith("Failed to load resource:")) return;` drops all resource-load console errors unconditionally rather than scoping to known noise.
- [NON-BLOCKING] [siteOperations.spec.js](modules/perc-qa-automation/frontend/tests/publishing/siteOperations.spec.js#L303-L308): The comment says the severity filter narrows client-side `(no refetch)`, but `captured.stagedGets.length` is not re-asserted after `selectOption("failure")`.

Disposition of [NON-BLOCKING] findings: extra blank line removed; severity no-refetch now asserted via captured stagedGets count; unconditional resource-load console filter matches the publish-sites-staged-status peer-spec precedent (uncaught pageerrors still fail) — accepted.
