## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1360 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1375 (max 20), cyclomatic=1291 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (21 files, commit `738a74bb9d`, #9802) across `sitemanage`, `WebUI`, `perc-i18n`, Playwright QA, and `product-docs`:

- **Server (`PSSiteTemplateService.java`, `PSPageToTemplatePair.java`)**: Optional `templateName` is validated and duplicate-checked (case-insensitive) against existing site templates before any reads or writes; blank names preserve generated-name behavior; caller-correctable `PSPageToTemplateException` / `IllegalArgumentException` errors preserve their messages in `WebApplicationException`. Page-owned head fields (`additionalHeadContent`, `afterBodyStartContent`, `beforeBodyCloseContent`, `description`) are now captured before clearing the page so `template.setHtmlHeader(...)` no longer writes `""`.
- **WebUI (`pageTemplateLayoutApi.ts`, `paths.ts`, `createTemplateFromPage.ts`, `CreateTemplateFromPageDialog.tsx`, `AssemblyHost.tsx`, `DesignRoute.tsx`, `DesignShell.tsx`)**: Client validation regex and whitespace rules match the server contract; `AssemblyHost` serializes create-from-page with template switches via shared session guards, lock/generation refs, and `refreshAfterPageTemplateWrite`, and resets state on `contentId` change; `DesignRoute`/`DesignShell` handle `?templateName=` cleanly.
- **Companions**: Behavioral unit tests cover the server service, API/helper, `AssemblyHost` flow, and TMX key parity; Playwright spec and `product-docs/8.2/admin/` pages are included.
