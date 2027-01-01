# Issue #9651 — pre-push local code review

## Pre-push local code review

### Erlang machine review (mkd-code-review analyze --pack percussion --gate advisory --machine-only, sanitized)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSRegionCssRenameGuard.java:117 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `findSharedThemeConflicts` cognitive=24 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

LLM review (codex): unavailable (usage limit reached; exit 1 before findings) — agy fallback used instead.

### LLM review (agy / gemini-helium-low), sanitized

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `873fc8fc59`, 6 files changed: `product-docs/8.2/admin/developer-templates.md`, `PSAssemblyTemplateRegionRenameHook.java`, `PSRegionCssRenameGuard.java`, `PSTemplateService.java`, `PSAssemblyTemplateRegionRenameHookTest.java`, `PSAssemblyTemplateRegionRenameThemeCssTest.java`):

- Shared theme CSS scope and conflict logic is cleanly extracted from `PSTemplateService` into [PSRegionCssRenameGuard.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSRegionCssRenameGuard.java) and reused by both save paths with identical behavior.
- [PSAssemblyTemplateRegionRenameHook.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSAssemblyTemplateRegionRenameHook.java) preflights all themes (sorted for deterministic ordering) and shared-theme conflicts before writing, applies CSS plans and page saves inside `PendingMigration.apply()`, and compensates both in reverse order on failure or rollback.
- Unparseable markup, theme lookup failure, and shared-theme lookup failure fail closed before any write when consumers exist, while preserving legacy saves when no pages or theme region CSS are present.
- Behavioral tests and `product-docs/8.2/admin/developer-templates.md` are updated to match the new behavior.
