## Summary

Machine analysis found **11** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 76 analyzed
- In-diff: 1 finding(s); preexisting: 10
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-community-visibility.spec.js:132 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 132)
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-display-format-save.spec.js:112 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 112)
- Status: open

### Issue 3 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-display-format-save.spec.js:126 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 126)
- Status: open

### Issue 4 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-display-format-save.spec.js:135 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 135)
- Status: open

### Issue 5 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:124 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 124)
- Status: open

### Issue 6 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:187 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 187)
- Status: open

### Issue 7 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:188 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 188)
- Status: open

### Issue 8 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:459 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 459)
- Status: open

### Issue 9 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:723 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 723)
- Status: open

### Issue 10 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:789 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 789)
- Status: open

### Issue 11 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/developer-object-acl-product-path.spec.js:814 (preexisting)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 814)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

> Status: one [P2] reported against an intermediate diff; addressed in the final diff (nested rows now emit in parent-mapper order with per-set sequences, PUT routes simple-child groups to the parent mapper, round trip covered by ContentTypeAdaptorNestedSharedSetTest). No [P0]/[P1].

Nested shared fields are now exposed, but their newly supported ordering does not round-trip through GET. Saved order is therefore displayed incorrectly after reloading the Developer editor.

Review comment:

- [P2] Restore saved sequence order for nested simple-set rows — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-c/projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java:3465-3466
  After reordering `body` and `callout` in the `shared` set, PUT updates the parent display mapper, but GET still emits these rows in field-set declaration order without sequences. `assignParentFieldSequences` excludes rows with a `fieldSet`, while `assignChildFieldSequences` only resolves complex children. Consequently, `ContentTypeDetailPanel.childFieldOrdersFromDetail` restores the original order on reload, making a successful reorder appear lost. Stamp and sort simple-set rows using the same parent-mapper fallback used for writes, and cover a PUT-to-GET round trip.
