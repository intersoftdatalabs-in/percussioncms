## Summary

Machine analysis found **15** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 0 finding(s); preexisting: 15
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/comments/service/impl/PSCommentsService.java:197 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 197)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/comments/service/impl/PSCommentsService.java:345 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 345)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:321 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 321)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:379 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 379)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:391 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 391)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:406 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 406)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:538 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 538)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 8 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1166 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1166)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 9 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2035 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2035)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 10 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2038 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2038)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 11 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2717 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2717)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 12 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2760 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2760)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 13 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2869 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2869)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 14 -- Severity: suggestion

- File: system/business/src/com/percussion/delivery/client/PSDeliveryClient.java:732 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `executeHttpRequest` cognitive=24 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 15 -- Severity: suggestion

- File: system/services/src/com/percussion/services/assembly/impl/nav/PSNavonNodeInvocationHandler.java:419 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `loadLandingPageUrl` cognitive=18 (max 15), cyclomatic=10 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions**.

### [NON-BLOCKING] Findings

1. **[PSCommentsServiceDegradationTest.java:167-182](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/projects/sitemanage/src/test/java/com/percussion/comments/service/impl/PSCommentsServiceDegradationTest.java#L167-L182)** — `[NON-BLOCKING]`: `getCommentsOnPage_unreachableCommentsServerReturnsEmptyWithoutClientErrors` asserts `captured.errors.isEmpty()` but omits the `captured.warnings.stream().anyMatch(m -> m.contains("Fatal transport error"))` check that `getCommentCountsForSite_unreachableCommentsServerReturnsEmptyWithoutClientErrors` includes at line 162. Adding the same WARN assertion would ensure a future setup regression cannot bypass the socket and pass vacuously.
2. **[PSCommentsServiceDegradationTest.java:151](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/projects/sitemanage/src/test/java/com/percussion/comments/service/impl/PSCommentsServiceDegradationTest.java#L151)** and **[PSCommentsServiceDegradationTest.java:170](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/projects/sitemanage/src/test/java/com/percussion/comments/service/impl/PSCommentsServiceDegradationTest.java#L170)** — `[NON-BLOCKING]`: Raw generic array declarations (`List<...> resultHolder[] = new List[1]`); `AtomicReference<List<...>>` avoids unchecked warnings and C-style array syntax.
3. **[PSNavonNodeInvocationHandler.java:466-469](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/system/services/src/com/percussion/services/assembly/impl/nav/PSNavonNodeInvocationHandler.java#L466-L469)** — `[NON-BLOCKING]`: Minor log-format nit (`"No landing page link for template {} Error: {}"` is missing punctuation between `{}` and `Error:`).

### Checklist Summary (per `AGENTS.md`)
- **Correctness & contracts:** All 5 production edits (`PSDeliveryClient`, `PSCommentsService`, `PSSiteSectionService`, `PSWidgetUtils`, `PSNavonNodeInvocationHandler`) preserve existing contracts, degrade cleanly to empty/default values with WARN logs, and avoid double-logging/masking transport exceptions.
- **Behavioral tests:** Every production change has focused behavioral regression tests covering both failure-degradation and happy-path/default modes.
- **Cross-platform paths / security / headers / rules:** No OS-specific path joins introduced; all new 2026 files carry the `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header; no agent-rule files modified; `product-docs/` N/A for internal error-degradation fix.
