## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1115 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=857 (max 20), cyclomatic=791 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex review unavailable (usage limit); agy fallback:

### Review of `git diff origin/main...HEAD` (`8eec874db3`)

**Summary:** The refactoring cleanly extracts pure helpers and `AssemblyMetadataRow` from [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx) into [assemblyEditorSession.ts](WebUI/src/main/ts/assembly/assemblyEditorSession.ts), [pageOverrideHistory.ts](WebUI/src/main/ts/assembly/pageOverrideHistory.ts), [canvasHostBridge.ts](WebUI/src/main/ts/visualCanvas/canvasHostBridge.ts), and [AssemblyMetadataRow.tsx](WebUI/src/main/ts/assembly/AssemblyMetadataRow.tsx), with matching unit tests added for each.

**Findings:**
- `[NON-BLOCKING]` [canvasHostBridge.ts](WebUI/src/main/ts/visualCanvas/canvasHostBridge.ts#L156-L157): `resolveCanvasHostMessage` returns `clearNotice` on `select` updates, but `subscribeCanvasHostSelection` does not pass it to `onSelect` (the host instead infers it from `slotId != null` in [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L6292-L6294)). Behavior is preserved; just a minor API redundancy.
- `[NON-BLOCKING]` [pageOverrideHistory.ts](WebUI/src/main/ts/assembly/pageOverrideHistory.ts#L254-L255): Extra blank line before `OverrideHistoryShortcutCommand`.

**Verdict:** no actionable regressions.


---

## Slice 2 — `mergeWorkingPageRegions` decomposition (cycle stonemonkey-20261230T121128Z)

Verify-first on current `origin/main` (`mkd-code-review analyze --pack percussion --machine-only` on the two files): `mergeWorkingPageRegions` cognitive=65/cyclomatic=25 at `pageLayoutOverrides.ts:1208` (this slice brings it and every extracted helper to <=20; file-mode after: 0 findings) and `AssemblyHost` cognitive=1218/cyclomatic=1151 at `AssemblyHost.tsx:1253` (remains tracked on #9385).

### Erlang static gate (`mkd-code-review --git-base origin/main --machine-only`, sanitized)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

Codex unavailable — usage limit (`codex review` exit 1, "You've hit your usage limit"); agy fallback used.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Pure extraction refactor of `mergeWorkingPageRegions` in [pageLayoutOverrides.ts](WebUI/src/main/ts/assembly/pageLayoutOverrides.ts#L1208-L1422). All helper extractions preserve existing behavior:
- `freshWidgetsById`, `uniquifyIdlessWidgetName`, `spliceFreshAssetAndScope`, `mergeWorkingWidget`, and `mergeWorkingRegion` match the prior inline logic.
- Hoisting `freshNames` and `reservedNames` out of the `freshRegions.map(...)` loop produces identical sets without recomputing per region; `allocatedNames` remains shared across regions as before.
- Dropping the explicit `baselineRegions != null` check in `mergeWorkingRegion` is equivalent because `baselineInspectorIndex(undefined)` yields an empty `regionByName` map.

- `[NON-BLOCKING]` [pageLayoutOverrides.ts:1242](WebUI/src/main/ts/assembly/pageLayoutOverrides.ts#L1242), [pageLayoutOverrides.ts:1295](WebUI/src/main/ts/assembly/pageLayoutOverrides.ts#L1295): JSDoc uses Javadoc `{@code ...}` tags instead of TypeScript/TSDoc backticks (`` `regions` ``, `` `mergedWidget` ``).

Disposition of the `[NON-BLOCKING]` JSDoc-tag nit: the file's established doc convention uses `{@code ...}` (e.g. `widgetAssetScope`, `applyBaselineInspectorFields` in the same file), so the new helper docs match surrounding style; recorded, not changed.


---

## Slice 3 — canvas drop + inline-commit helper extraction (cycle stonemonkey-20270101T084535Z)

Verify-first on `origin/main` (`4fc0550e14`, file-mode `mkd-code-review analyze --pack percussion --machine-only --threshold-cognitive 20` on `WebUI/src/main/ts/assembly/AssemblyHost.tsx`): function `AssemblyHost` cognitive=1377, cyclomatic=1292 at `AssemblyHost.tsx:1361`. After this slice, file-mode on the three production files reports `AssemblyHost` cognitive=1299, cyclomatic=1233 at `AssemblyHost.tsx:1369` (max 20); both new modules (`pageCanvasDrop.ts`, `assemblyCanvasInlineCommit.ts`) report 0 findings (every extracted function <= 20). The preexisting `AssemblyHost` row remains tracked on #9385.

### Erlang static gate (`mkd-code-review --git-base origin/main --machine-only`, sanitized)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1369 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1299 (max 20), cyclomatic=1233 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low) — codex unavailable (usage limit)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (2 commits on `fix/issue-9385-assemblyhost-complexity-slice3`, 5 files changed):
- [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx): pure refactor delegating inline-commit and canvas-drop logic to the extracted helpers with no behavioral change.
- [assemblyCanvasInlineCommit.ts](WebUI/src/main/ts/assembly/assemblyCanvasInlineCommit.ts): pure, owner-keyed helpers matching the previous inline implementation.
- [pageCanvasDrop.ts](WebUI/src/main/ts/assembly/pageCanvasDrop.ts): pure drop-target/drop-plan helpers matching the previous inline implementation (`planCanvasAssetDrop` normalizes CMS logical asset paths, not OS paths).
- [assemblyCanvasInlineCommit.test.ts](WebUI/src/test/ts/assembly/assemblyCanvasInlineCommit.test.ts) & [pageCanvasDrop.test.ts](WebUI/src/test/ts/assembly/pageCanvasDrop.test.ts): focused behavioral unit tests covering the extracted helpers.

No `[BLOCK]` or `[NON-BLOCKING]` findings.
