## Summary

Machine analysis found **8** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 6 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2276 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `copyFolder` cognitive=42 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2186 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getPageLinkItem` cognitive=18 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2215` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2353` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2355` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2362` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2364` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2373` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)

</details>

### Codex review

The comment-only changes preserve runtime behavior, but the new suppressions lack the durable audit record explicitly required by the repository's suppression gate.

Review comment:

- [P2] Record the new suppressions in a durable Erlang report — `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2212-2214`
  The patch adds review suppressions for issue #7615 without a corresponding record under `docs/ai-generated/code-reviews/`. [AGENTS.md:156–159](AGENTS.md#L156-L159) requires every `mkd-code-review` suppression to be recorded there, so the inline explanations alone do not satisfy the suppression gate. Add a report documenting the suppressed locations and verified false-positive rationale.

Disposition: [P2] recorded, not blocking; satisfied by this report file (issue-7615-erlang.md), which documents all six suppressed rows and the verified false-positive rationale (CMS logical folder path + Java `\"` escapes in HTML/JSON literals). No [P0]/[P1] findings.
