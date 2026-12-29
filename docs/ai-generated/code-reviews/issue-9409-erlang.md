# Pre-push review — issue #9409 (DisplayFormat properties editor & invalidFolderFieldNames warning)

## Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **5** finding(s) (4 suppressed), **1** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- In-diff: 1 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 1
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1148 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1026 (max 20), cyclomatic=991 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:183` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — stale bridge teardown is best-effort; a failed dispose must not block reinstall or log console errors. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:204` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — listener teardown is best-effort during iframe document unload/dispose; each listener removal is independent. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:246` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — selector is a fixed constant; an unsupported/legacy matches() call simply continues the ancestor walk. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:428` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — target origin is validated http(s) (never *); a vanished/detached parent window must not throw a console error from an input listener. (via in_source_mkd)

</details>

Notes on the static run:

- First run flagged one in-diff complexity finding in `DisplayFormatAdaptor.applyDisplayFormatProperties` (cognitive 54 / cyclomatic 29); the method was refactored into small helpers (`validateDisplayFormatProperties`, `validatePropertyRow`, `requireValidCustomPropertyName`, `validatedPropertyValues`, `removeStoredCustomProperties`, `writePendingProperty`) and the re-run has **zero findings in this change's files**.
- The remaining `AssemblyHost.tsx` complexity row is preexisting/out-of-scope: `origin/main` advanced during the cycle (assembly #9405/#9439) after this branch point, so the two-dot diff includes main-side files. This change does not touch that file.
- LLM stage skipped (`--machine-only`, no Ollama per operator direction); see the independent LLM review below.

### LLM review (agy / gemini-helium-low)

Codex (`codex review`) was attempted first and is unavailable (usage limit); the agy fallback in read-only plan mode reported no actionable regressions:

No actionable regressions found in the uncommitted working-tree diff (`git diff HEAD` plus untracked files for `#9409` display format custom properties and `invalidFolderFieldNames`).

Note: `git diff origin/main...HEAD` is empty; `git diff origin/main` additionally includes unrelated upstream `origin/main` changes (e.g. `canvasProtocol` / `issue-9405`) that are not part of the working-tree edits.

### Summary of verified areas
- **Backend & REST contract** ([DisplayFormatAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/DisplayFormatAdaptor.java), [DisplayFormat.java](rest/src/main/java/com/percussion/rest/displayformat/DisplayFormat.java), [DisplayFormatAdaptorWriteTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/DisplayFormatAdaptorWriteTest.java)): `applyDisplayFormatProperties` validates before mutating, ignores managed properties case-insensitively with `Locale.ROOT`, preserves stored properties when `null`, and copies `properties` on format copy.
- **WebUI** ([displayFormatProperties.ts](WebUI/src/main/ts/developer/displayFormatProperties.ts), [displayFormatSavePayload.ts](WebUI/src/main/ts/developer/displayFormatSavePayload.ts), [DisplayFormatDetailPanel.tsx](WebUI/src/main/ts/developer/DisplayFormatDetailPanel.tsx), [displayFormatProperties.test.ts](WebUI/src/test/ts/developer/displayFormatProperties.test.ts), [DisplayFormatDetailPanel.test.tsx](WebUI/src/test/ts/developer/DisplayFormatDetailPanel.test.tsx)): handles plain array, single-object, and JAXB-wrapped shapes, filters managed rows, preserves untouched multi-valued entries, gates edits behind lock state, and previews the invalid-folder warning.
- **i18n, QA & Docs** ([DeveloperUi.tmx](modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx), [PSDeveloperDisplayFormatPropertiesKeysTmxTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperDisplayFormatPropertiesKeysTmxTest.java), [developer-display-format-properties.spec.js](modules/perc-qa-automation/frontend/tests/developer-display-format-properties.spec.js), [developer-display-formats.md](product-docs/8.2/admin/developer-display-formats.md)): parity test covers all 21 locales and cache agreement; Playwright E2E and product docs companions are present.
