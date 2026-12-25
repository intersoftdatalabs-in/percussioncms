# Erlang pre-push code review — issue #9120

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (0 blocking bugs, 1 non-blocking complexity suggestion).

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java:221 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `importEntries` cognitive=29 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

codex review unavailable (usage limit, retry after 2026-12-27 17:23) → agy --mode plan --model gemini-helium-low fallback.

No actionable regressions found in `git diff origin/main...HEAD`.

### Summary of Review
- **Backend (`projects/sitemanage/.../ConfigurationCatalogAdaptor.java`, `rest/.../configcatalog/*`)**:
  - `importEntries` enforces fail-closed Admin RBAC (`requireWriteAccess()`) before inspecting the payload.
  - Validates `schemaVersion`, rejects missing/duplicate keys, and blocks `dryRun=false` applies all-or-nothing when any row is `INVALID` or `UNKNOWN_KEY`.
  - Secret entries proposed as blank or `MASKED_VALUE` are marked `SKIPPED_SECRET` and never overwritten or echoed raw.
  - Applies use two-phase staging (compute bytes for all touched files before taking backups or writing), atomic writes, best-effort `restoreWritten` rollback on failure, live value updates, `pendingRestartKeys` tracking, and masked `ACTION_IMPORT` audit records.
- **REST & Test Stub (`ConfigurationCatalogResource.java`, `TestConfigurationCatalogAdaptor.java`)**:
  - `POST /configcatalog/import` does not collide with `GET /{key}` or `POST /{key}/rollback`, wraps `IllegalArgumentException` as `400`, and normalizes nullable lists.
  - Companion Spring test stub implements `importEntries` consistently.
- **WebUI (`WebUI/src/main/ts/api/configcatalog.ts`, `ConfigurationCatalogSection.tsx`, `messages.ts`)**:
  - Client-side `parseConfigurationCatalogImportJson` validates JSON/envelope shape and re-masks secret entries via `asConfigurationCatalogEntry`.
  - Any edit or file upload invalidates the previous dry-run diff so `apply` requires a fresh preview and explicit confirmation.
- **Docs & Tests**:
  - `product-docs/8.2/admin/configuration-catalog.md` is updated alongside unit and Playwright tests.
