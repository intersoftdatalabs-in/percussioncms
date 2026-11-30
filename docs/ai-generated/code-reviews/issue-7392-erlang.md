## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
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

- File: WebUI/src/main/ts/developer/TemplateDetailPanel.tsx:691 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleLabelSave` cognitive=10 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

The new validation is bypassed for templates whose stored label is already blank, leaving the required-field behavior incomplete.

Review comment:

- [P2] Validate blank labels before the unchanged-label return — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/developer/TemplateDetailPanel.tsx:715-715
  When a template already has an empty or missing stored label, `templateLabelWrite(detail, labelDraft)` returns `"unchanged"` for an empty or whitespace-only draft. The preceding branch therefore closes the editor before this validation runs, so no required-field alert appears. Check for a blank draft before handling unchanged values, and add coverage with an initially empty stored label.
