## Summary

Machine analysis found **4** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:435 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getRegionInfo` cognitive=42 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1170` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1485` -- *Justification*: : adjudicated intentional (issue #8969, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1850` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)

</details>

### Codex review

LLM review (codex/agy): codex unavailable (usage limit reached); fell back to agy (gemini-helium-low).

### LLM review (agy / gemini-helium-low)

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (`8f3373e967`, 16 files, +1811/-21):
- **WebUI (`assetBinaryUpload.ts`, `PageRegionOverridesPanel.tsx`, `AssemblyHost.tsx`, `messages.ts`, `AssemblyHost.module.css`)**: Fail-closed binary target resolution, client-side validation mirroring Content Editor rules (`isImageFile`, 50 MiB cap, NUL filename refusal), shared-asset confirmation warning with **Detach to local** and **Cancel**, checkout lock gate (`assetBinaryUploadLocked`), inline error handling, and best-effort override reload + preview refresh.
- **Backend (`PageAdaptor.java`)**: `localWidgetAsset(PSAsset)` populates `id`, `name`, `type`, and scalar fields on the newly constructed `Asset` wire object; replacing the empty `new Asset()` at `PageAdaptor.java:537` preserves prior behavior while enabling binary upload targeting.
- **Tests, i18n, and docs**: Unit tests (`assetBinaryUpload.test.ts`, `AssemblyHost.pageOverrides.test.tsx`, `PageAdaptorWidgetAssetsTest.java`), Playwright E2E (`assembly-asset-binary-upload.spec.js`), TMX parity updates (`CmsUi.tmx`, `PSAssemblyAuthMessagesTmxParityTest.java`), and `product-docs/8.2/admin/` updates are all included.

One minor note:
- `[NON-BLOCKING]` [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L3576) — `runWidgetAssetBinaryUpload` checks `assetBinaryBusyKey != null` before starting an upload, which prevents concurrent uploads cleanly across rows, though it relies on React state rather than a ref if two `change` events were ever fired in the same tick. Not a practical issue with file picker interaction.
