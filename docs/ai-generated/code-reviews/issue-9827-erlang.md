## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1398 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1314 (max 20), cyclomatic=1245 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex was usage-limited (recorded in PR body); agy fallback in read-only plan mode. Sanitized output:

Reviewed `git diff origin/main...HEAD` (9 files, +191 / -13).

No `[BLOCK]` findings.

- **[NON-BLOCKING]** [pageTemplates.ts](WebUI/src/main/ts/editor/pageTemplates.ts#L50-L79): The JSDoc states "Exact name/id matches win; otherwise a name matching with spaces/underscores folded wins," but the single loop returns the first entry matching any of the four conditions. If an earlier site matches the folded form and a later site is an exact name/id match, the folded match would win. Two passes (exact match first, folded fallback second) would match the documented precedence.

> Fixed post-review: `matchSiteDbName` is now two-pass (exact name/id first, folded fallback) with a precedence regression test in pageTemplates.test.ts.

Everything else looks clean:
- [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L8678-L8706): `resolveCreateFromPageSiteName` safely resolves and normalizes the site DB name with a fallback to the candidate on error.
- [controlKinds.ts](WebUI/src/main/ts/editor/controlKinds.ts#L544-L550) & [controlKinds.ts](WebUI/src/main/ts/editor/controlKinds.ts#L653): `String(... ?? "")` coercion handles numeric CXF/JAXB JSON values cleanly in both `orderAndErrorFields` and `applyContentTypeDefaults`.
- [PSSiteTemplateService.java](projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteTemplateService.java#L605-L613): Server-side error logging is null-safe on `pageToTemplatePair` and uses `PSExceptionUtils.getMessageForLog(e)`.
- [assembly-create-template-from-page.spec.js](modules/perc-qa-automation/frontend/tests/assembly-create-template-from-page.spec.js#L265-L272): Screenshot path uses `path.join(...)` (cross-platform portable).
- Unit tests in [AssemblyHost.createTemplateFromPage.test.tsx](WebUI/src/test/ts/assembly/AssemblyHost.createTemplateFromPage.test.tsx#L213-L259), [controlKinds.test.ts](WebUI/src/test/ts/editor/controlKinds.test.ts#L218-L239), and [pageTemplates.test.ts](WebUI/src/test/ts/editor/pageTemplates.test.ts#L55-L75) provide focused behavioral coverage.

No actionable regressions.
