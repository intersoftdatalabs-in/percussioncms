# Pre-push code review - issue #8345

Branch: `fix/issue-8345-developer-template-wizard-delete` (revision `744df2677e`).

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 24 analyzed
- In-diff: 2 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/TemplateCreatePanel.tsx:220 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildBody` cognitive=29 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/TemplateDetailPanel.tsx:1450 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `templateSavePayload` cognitive=30 (max 20), cyclomatic=31 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java:439 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `createTemplate` cognitive=21 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (26 files across `rest/`, `projects/sitemanage/`, `WebUI/`, `modules/perc-i18n/`, `modules/perc-qa-automation/`, `product-docs/`, and `docs/ai-generated/proofs/`) against [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/AGENTS.md):

- **Backend (`TemplateAdaptor`, `TemplateDetail`, `TemplatesResource`)**: Assembly/publishing enum parsing and `globalTemplate` GUID validation run before template creation/mutation so invalid inputs return 400 with no partial writes; `createTemplate` rolls back both partial content-type associations and the newly created template on association failure; `TestTemplatesAdaptor` remains source-compatible.
- **Frontend (`TemplateCreatePanel`, `TemplateDetailPanel`, `TemplatesPanel`, `assemblyApi`, `templateProperties`)**: Create wizard name validation matches `TemplateAdaptor.validateCreateName`; `Global` template kind maps to `Shared` + `Global` output format; all 11 new property fields are wired through initial load, `dirty` tracking, `discardTemplateDrafts`, `templateSavePayload`, and post-save state; delete confirms via `CatalogConfirmDialog` and releases any held lock before `DELETE`.
- **Tests, i18n, docs, and headers**: Behavioral unit tests cover create/update/rollback/serialization (Java), wizard/properties/delete/wire wrapping (Vitest), TMX English keys (`PSDeveloperTemplatePropertiesKeysTmxTest`), and live E2E + empty-state Playwright specs; `product-docs/8.2/` pages are updated with stable frontmatter `id`s; all newly added source/test files carry the 2026 Intersoft Data Labs Apache-2.0 header; no agent rule files were modified.

### Gate

- Static blocking bugs: 0 (cognitive-complexity suggestions only; no in-diff bugs, missing tests, or non-portable paths).
- LLM review: no actionable regressions (0 `[BLOCK]` findings).
- Earlier review rounds' blocking findings were fixed and re-reviewed before this revision.
