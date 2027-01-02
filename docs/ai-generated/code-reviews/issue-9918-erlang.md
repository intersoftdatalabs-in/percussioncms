# Pre-push local code review — issue #9918

Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, sanitized) and independent LLM review (`codex review --base origin/main` unavailable: account usage limit; `agy --mode plan --model gemini-helium-low` fallback, sanitized; `--machine-only` skips the mkd-code-review LLM stage per host direction — no Ollama used).

Static gate: approve, 0 blocking bugs. In-diff suggestions only (non-blocking): empty `.catch(() => undefined)` in the Playwright cleanup, cognitive complexity on `runUploadQueue` (22) and `PSAssetUploadServlet.doPost` (26); one documented CMS logical-path suppression in `PSAssetCreator.findExistingAsset`.

## Erlang static gate (final round)

## Summary

Machine analysis found **4** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 4 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-upload-dialog.spec.js:280 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 280)
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/contentExplorer/uploadQueue.ts:301 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `runUploadQueue` cognitive=22 (max 20), cyclomatic=12 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetUploadServlet.java:148 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `doPost` cognitive=26 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/importer/theme/PSAssetCreator.java:152` -- *Justification*: : adjudicated intentional — joins the CMS (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex review unavailable: `codex review` hit the account usage limit (no review produced). Fallback ran `agy --mode plan --model gemini-helium-low`.

No `[BLOCK]` findings. Reviewed `git diff origin/main...HEAD` (`4aaf3ccfd5`, 20 files, +3542/−43).

- **`[NON-BLOCKING]`** `projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetUploadServlet.java:189` — `skipped` and `overwritten` are single request-wide booleans and `newAsset` holds only the last processed part. That matches the single-file-per-POST contract used by `uploadAssetFile`, but if a caller sends multiple file parts in one request with mixed outcomes (e.g. one skipped, one created), the final JSON response will report `skipped: true` for the whole request with only the last asset's name.

Everything else checked out cleanly:
- **Backend contract & security**: `conflictMode` is validated against `UploadConflictMode`, non-file multipart fields are read from `Part`s for Jetty compatibility, `overwrite` is restricted to `percFileAsset` / `percImageAsset`, `fileName` is sanitized via `SecureStringUtils.sanitizeFileName`, and `PSAssetCreator.findExistingAsset` includes a valid `// mkd-code-review[paths.hardcoded_sep]` suppression for the CMS repository logical path.
- **WebUI**: `shellGadgetsApi.ts` keeps the `fetch` path for callers without progress/abort and uses `XMLHttpRequest` only when `onProgress` or `signal` is provided; `ReducedActions.tsx` gates the Upload button on `folderWrite`, `uploadFolder`, and `!isBusy`; `UploadAssetsDialog.tsx` cleans up and aborts in-flight uploads on unmount.
- **Companions**: Includes unit tests (`PSAssetUploadServletConflictTest`, `PSAssetCreatorUploadTest`, `uploadQueue.test.ts`, `UploadAssetsDialog.test.tsx`, `reducedActions.test.tsx`, `shellGadgetsApi.test.ts`), i18n (`CmsUi.tmx` + `PSExplorerUploadDialogKeysTmxTest`), Playwright spec (`explorer-upload-dialog.spec.js`), and product docs (`product-docs/8.2/admin/content-explorer.md`).
