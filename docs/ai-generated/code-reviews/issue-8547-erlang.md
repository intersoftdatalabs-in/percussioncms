## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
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

- File: rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java:608 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 608)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: WebUI/src/main/ts/developer/TemplateDetailPanel.tsx:1468 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `templateSavePayload` cognitive=34 (max 15), cyclomatic=35 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/TemplateDetailPanel.tsx:1065 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `discardTemplateDrafts` cognitive=15 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (23 files, `85053d53da`) against repo `AGENTS.md` (correctness, contracts, cross-platform paths, copyright headers, change-class companions, i18n, product-docs, and unit/Playwright tests).

**Verdict:** No `[BLOCK]` findings — no actionable regressions.

### Findings

- **[NON-BLOCKING]** [TemplatesPanel.tsx:456-464](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/TemplatesPanel.tsx#L456-L464): Each row's **Copy template** button shares the identical accessible name `"Copy template"`. Adding a row-specific `aria-label` (matching the row's `Open ${t.templateLabel || t.templateName || openKey}` button on line 395) would distinguish rows for screen-reader users.
- **[NON-BLOCKING]** [TemplateCopyDialog.tsx:117-126](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/TemplateCopyDialog.tsx#L117-L126): The dialog does not wrap the input/actions in a `<form onSubmit>` (or handle `Enter` on `#tpl-copy-name`), so pressing Enter in the new-name field does not submit when `canSubmit` is true.

### Gate Checks Passed
- **REST / Adaptor contract:** `POST /services/templates/{idOrName}/copy` (`TemplateCopy` root wrapper) matches between [TemplateCopyRequest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/templates/TemplateCopyRequest.java), [TemplatesResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java), [TemplateAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java), [TestTemplatesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/test/apibridge/TestTemplatesAdaptor.java), and [assemblyApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/api/developer/assemblyApi.ts). Partial content-type association failures roll back cleanly before deleting the created template.
- **Legacy variant fields:** `assemblyUrl` and `styleSheet` are trimmed/cleared on `PUT`, preserved on copy, and gated behind `detail.variant === true` and the design lock in [TemplateDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/TemplateDetailPanel.tsx).
- **Companions & headers:** 2026 Intersoft Data Labs Apache-2.0 headers on all new files; all new i18n keys registered in [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx) and tested in [PSDeveloperTemplatePropertiesKeysTmxTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperTemplatePropertiesKeysTmxTest.java); Playwright coverage added in [developer-template-copy-variant-props.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-template-copy-variant-props.spec.js); product docs updated in [developer-templates.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/admin/developer-templates.md) and [rest.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/developer/rest.md). No non-portable OS path or file I/O issues introduced.
