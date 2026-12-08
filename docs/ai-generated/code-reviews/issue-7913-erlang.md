## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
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

- File: WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:477 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeBody` cognitive=18 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

The new duplicate validation blocks saves for valid case-sensitive property names. All 20 focused component tests passed, but they do not cover this compatibility scenario.

Review comment:

- [P2] Compare property names case-sensitively — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-f/WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:277-279
  For an existing user type containing distinct properties such as `slotid` and `SlotId`, lowercasing marks them as duplicates and disables every save, including unrelated label changes. The server supports case-sensitive names (`PSPropertySet.getProperty()` uses `String.equals`, and `PSRelationshipConfig.getUserProperty()` performs an exact map lookup). Preserve that comparison behavior so valid existing configurations remain editable without renaming or deleting properties.

**Disposition:** one [P2] (case-sensitive duplicate compare) — fixed in this branch (comparator now case-sensitive to match `PSPropertySet.getProperty` `String.equals`; Vitest covers exact-duplicate block + case-variant allow). No [P0]/[P1]; static gate 0 in-diff.
