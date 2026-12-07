## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemWorkflowService.java:1521 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1521)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemWorkflowService.java:490 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `changeWorkflow` cognitive=25 (max 15), cyclomatic=25 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSPageChangeHandler.java:200 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateBlogPostWidgetTitle` cognitive=17 (max 15), cyclomatic=8 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Delegation rejects valid group-derived workflow members and can overwrite assignments established by a concurrent workflow transition.

Full review comments:

- [P2] Include group-derived roles when classifying delegates — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c/projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemWorkflowService.java:823-826
  When a user belongs to a workflow role through a security-provider group, this lookup omits that membership. `PSRoleManager.memberRoleList` explicitly adds group roles, and the existing transition classifier uses that expanded lookup through `request.getSubjectRoles`. Consequently, valid delegates receive HTTP 400 or are incorrectly placed into anonymous roles. Use the effective-membership lookup rather than querying only the user principal.

- [P2] Coordinate delegation replacement with workflow transitions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c/projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemWorkflowService.java:942-949
  If a workflow transition commits after this state check but before the replacement finishes, the endpoint can persist assignments calculated for the previous state over the transition's new delegation. `delegationWriteLock` coordinates only delegation requests; the transition path does not acquire it, and the transaction does not lock the item's state. Protect both operations with shared item-level concurrency control or an atomic state/version check covering the replacement.
