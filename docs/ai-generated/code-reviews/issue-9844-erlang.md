## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1383 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1312 (max 20), cyclomatic=1243 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

> Codex was unavailable (usage limit reached); agy read-only plan-mode fallback per night-gates 6a. Verdict: no actionable regressions; one NON-BLOCKING stale-state note, fixed by owner-scoping the criteria state (see commit).

no actionable regressions

Checked `git diff origin/main...HEAD` (16 files, 1135 insertions / 23 deletions on `2d9880f442`):

- **`WebUI/src/main/ts/api/assetDropCriteria.ts`**: Clean unwrapper for bare array and `AssetDropCriteria`-rooted payloads; `fetchAssetWidgetDropCriteria` URL-encodes `ownerId`, passes `true`/`false`, and propagates failures so callers fail closed.
- **`WebUI/src/main/ts/assembly/pageLayoutOverrides.ts` & `pageCanvasDrop.ts`**: `assetDropCriteriaVerdict` fails closed on `null` (`lookup-failed`), blank `payload.type` (`incompatible`), and empty/non-matching `supportedCtypes` (`incompatible`); `placeSharedAssetWidget` checks region lock, then server verdict, then catalog heuristic.
- **`WebUI/src/main/ts/assembly/AssemblyHost.tsx`**: Preloads criteria with cancellation guard, threads `assetDropCriteria` (`null` while loading or failed) into both `handleDropSharedAsset` and `planCanvasDrop`, and surfaces distinct notices for `lookup-failed` vs `incompatible`.
- **Tests, i18n, and docs**: Unit tests cover unwrapping, error propagation, fail-closed `null`/empty/rejected verdicts, and `AssemblyHost` drop handling; Playwright spec covers all three verdicts with portable `path.join`; `CmsUi.tmx` + `PSAssemblyAuthMessagesTmxParityTest.java` match (246 → 248); `product-docs/8.2/admin/active-assembly.md` documents the behavior.

### Notes
- **[NON-BLOCKING]** [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L4022-L4025): If `contentId` or `pageOverrideContext` transitions back to `null`, `assetDropCriteriaState` is not reset to `{ status: "loading" }`. (Low risk since placement runs only when a page override context is active, and it immediately reloads on a new context.)
