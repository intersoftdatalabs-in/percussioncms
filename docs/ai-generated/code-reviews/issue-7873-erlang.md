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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java:6038 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `walkDisplayMapper` cognitive=27 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

The shared-field fallback does not respect content-type group inclusion, so valid definitions with overlapping field names can receive incorrect editor metadata. The focused controlKinds Vitest tests pass.

Review comment:

- [P2] Restrict shared-control lookup to the type's included groups — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java:6168-6170
  When two shared groups define the same simple field name but a content type includes only one, this lookup can select the other group's control and label. `findSharedGroup` returns the first matching group across the entire shared definition, whereas `PSContentEditorMapper.getMergedMapper` resolves fields using the type's shared-group includes. Consequently, a valid content type can receive the wrong editor widget and control parameters. Pass the content type's included groups into the gap-fill and restrict the lookup accordingly; add a regression with an excluded matching group preceding the included group.

> Note: the Codex [P2] (shared-group includes) was addressed after the review: the gap-fill now restricts lookups to the type's included groups with a dedicated regression test (see diff). Erlang re-ran clean (approve, 0 in-diff) after that fix.
