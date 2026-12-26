# Erlang review — issue #9175 (parent epic #9029)

Machine gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`), run after the codex-fix commit. LLM stage skipped by operator direction (no local Ollama); independent LLM review via `codex review` below.

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:678 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateInteger` cognitive=21 (max 20), cyclomatic=15 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:796 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateEnum` cognitive=33 (max 20), cyclomatic=30 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### Codex review

Round 1 (`codex review --base origin/main`, medium reasoning) reported 3 [P2] findings, all verified against production consumers and fixed in the follow-up commit (true/false-only boolean validation for true-only/false-only consumers, `importPageMax` restart-required, `noCacheTemplates` live-reload):

- [P2] Normalize boolean aliases for the newly exposed switches — /home/nate/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261226T094422Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:427-432
- [P2] Mark importPageMax as restart-required or refresh existing queues — /home/nate/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261226T094422Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:449-451
- [P2] Describe noCacheTemplates as live-applicable — /home/nate/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261226T094422Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:417-419

Round 2 after fixes:

No actionable regressions were identified in the diff. Maven verification with JDK 25 was blocked by a REST dependency/interface mismatch involving rollback(String, String), unrelated to the changed files.
