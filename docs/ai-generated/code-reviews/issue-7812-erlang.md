## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- In-diff: 1 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2158 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getPager` cognitive=19 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:762` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1395` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### Codex review

The new UI hides valid sort settings for resources without paging. The two focused frontend test files passed all 137 tests, but do not cover this configuration.

Review comment:

- [P2] Render sort columns independently of pager presence — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3561-3562
  For classic query resources with sorting but no `PSResultPager`, `getPager()` returns `present=false` alongside populated `sort` entries. This condition hides the entire sort table, so administrators cannot inspect the configured ordering. This occurs in the shipped `sys_wfLookups` resource `Dataset4303`. Gate only the paging values on `present`, and render available sort columns independently.

**Disposition:** single [P2] (sort visibility when pager absent) — fixed in-branch: sort table now renders independently of `present`; values stay gated on `present`; new Vitest covers the sort-without-pager shape. No P0/P1. Erlang suggestion (getPager cognitive 19>15) recorded, non-blocking; method mirrors the files established guard-clause structure.
