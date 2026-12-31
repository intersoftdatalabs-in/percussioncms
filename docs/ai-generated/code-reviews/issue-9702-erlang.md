## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java:1777 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resetEntriesLocked` cognitive=22 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex review was unavailable (usage limit), so the agy fallback ran per the night-gates contract. Sanitized output:

Note: `git diff origin/main...HEAD` returned empty because the changes are currently uncommitted in the working tree (17 modified files, 6 untracked files). I reviewed the uncommitted working tree diff and untracked files instead.

Result: **no actionable regressions**.

### Summary of checks
- **Concurrency & locking** (`projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java`): Per-file `ReentrantLock` (`FILE_WRITE_LOCKS`) is keyed by `canonicalFileId(Path)` using portable `Path.toRealPath()` / `toAbsolutePath().normalize()`, deduplicated and acquired in ascending canonical order via `TreeMap` in `withFileWriteLocks` to prevent deadlocks, and unlocked in reverse order in `finally`.
- **File-wide rollback & masking** (`ConfigurationCatalogAdaptor.java`, `CatalogRollbackConfirmDialog.tsx`): `rollback` computes all changed catalog keys before writing, backs up the current file before `atomicWrite`, and applies live refresh, pending-restart flags, and `ACTION_ROLLBACK` audit records using `maskedForAudit`. `rollbackDiff` and the confirmation dialog expose only masked values, enforce Admin access / read-only rejection, and validate `backupId` via `ConfigurationCatalogFileStore`.
- **Dialog safety & UX** (`WebUI/src/main/ts/admin/configuration/CatalogRollbackConfirmDialog.tsx`): Uses `useDialogEscape` and `useDialogFocusTrap` with initial focus on Cancel; Cancel/Escape perform no writes.
- **Companions**: Includes `TestConfigurationCatalogAdaptor` stub updates, unit tests (`ConfigurationCatalogResourceTest`, `ConfigurationCatalogRollbackFileWideTest`, `ConfigurationCatalogSection.test.tsx`, `configcatalog.test.ts`), Playwright spec (`admin-config-catalog.spec.js`), and `product-docs/8.2/admin/configuration-catalog.md`.
