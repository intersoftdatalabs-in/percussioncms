# Issue #9584 — pre-push local code review

## Erlang static review (mkd-code-review --machine-only)

## Summary

Machine analysis found **5** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 2 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSThemeService.java:707 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resolveActiveDeletionOwners` cognitive=23 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSThemeService.java:874 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `remapAndDeleteMergedRegions` cognitive=23 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSThemeService.java:139` -- *Justification*: : adjudicated FP (issue #9412; same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSThemeService.java:147` -- *Justification*: : adjudicated FP (issue #9412; same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSThemeService.java:246` -- *Justification*: : adjudicated FP (issue #9412; same as (via in_source_mkd)

</details>

### Codex review

LLM review (codex): unavailable (codex review hit the account usage limit this seat); fallback agy used.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (25 commits, 15 files, +3758/-94 lines) against repo `AGENTS.md`:

- **Production changes**:
  - [PSRegionCSS.java](projects/sitemanage/src/main/java/com/percussion/theme/data/PSRegionCSS.java) — escapes dots in CSS region id selectors.
  - [PSRegionCSSMigration.java](projects/sitemanage/src/main/java/com/percussion/theme/data/PSRegionCSSMigration.java) & [IPSThemeService.java](projects/sitemanage/src/main/java/com/percussion/theme/service/IPSThemeService.java) — immutable plan DTO and plan/apply/restore API contract.
  - [PSTemplateService.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSTemplateService.java) — preflights rename detection, checks shared-theme conflicts across stored templates (including nested ancestor/descendant selectors), and performs compensating rollback on failure.
  - [PSRegionCSSFileService.java](projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSRegionCSSFileService.java) — single-pass selector token rewriting with CSS identifier escape/unescape and comment/string skipping; strict parse helper for migration/reconciliation.
  - [PSThemeService.java](projects/sitemanage/src/main/java/com/percussion/theme/service/impl/PSThemeService.java) — serializes region CSS I/O under `regionCssIoLock`, checks snapshot equality before apply/restore, scopes active deletions by owning template/outer id, and skips lossy `mergeFile` reserialization when cache and persisted CSS already match.
- **Docs & tests**: [design-templates.md](product-docs/8.2/admin/design-templates.md) updated per the product-docs gate, with behavioral tests across `PSTemplateServiceRegionCssMigrationTest`, `PSRegionCSSFileServiceTest`, `PSThemeServiceTest`, and `PSRegionCSSTest`.

No `[BLOCK]` or `[NON-BLOCKING]` defects identified in the reviewed diff.
