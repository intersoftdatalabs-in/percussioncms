# Pre-push local code review — issue #8113 (Full item metadata parity)

> `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (0 blocking, approve).
> LLM review: `agy --mode plan --model gemini-pro-orchestrator-neon` (`no actionable regressions`, 2 non-blocking notes addressed/noted).

## mkd-code-review (machine)

## Summary

Machine analysis found **9** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 1 finding(s); preexisting: 8
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:272 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 272)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:533 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 533)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:657 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 657)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:745 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 745)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:852 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 852)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:1048 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1048)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:1423 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1423)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2021` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2287` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)

</details>


## LLM review (agy / gemini-pro-orchestrator-neon)

`no actionable regressions`

Reviewed the staged diff (`git diff --cached`, 15 files across `rest/`, `projects/sitemanage/`, `WebUI/`, `modules/perc-qa-automation/`, and `product-docs/`):

- **Backend (`rest/`, `projects/sitemanage/`):** Backward-compatible additive fields/constructors on [ItemProperties.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/com/percussion/rest/folders/ItemProperties.java), independent best-effort enrichment in [FolderAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L2165-L2302) with properly justified `mkd-code-review[paths.hardcoded_sep]` suppression for CMS logical path joining, and behavioral/serialization tests in [FolderAdaptorSaveItemPropertiesTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/apibridge/FolderAdaptorSaveItemPropertiesTest.java#L420-L607) and [JacksonContextResolverOptionalTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/test/java/com/percussion/rest/JacksonContextResolverOptionalTest.java#L826-L875).
- **Frontend (`WebUI/`):** Typed unwrapping in [pathApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/api/contentExplorer/pathApi.ts#L599-L680), size/text helpers in [itemPropertiesMetadata.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/itemPropertiesMetadata.ts) (2026 Intersoft Apache 2.0 header), read-only Details group refreshed on load and post-save reload in [ItemPropertiesPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/ItemPropertiesPanel.tsx#L393-L492), and Vitest + a11y coverage in [ItemPropertiesMetadata.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/ItemPropertiesMetadata.test.tsx) and [pathApi.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/pathApi.test.ts#L886-L951).
- **QA & Docs:** Playwright companion updated in [explorer-item-properties.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-item-properties.spec.js#L54-L176) and product documentation updated in [content-explorer.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/content-explorer.md#L22).

Minor non-blocking notes:
- `[NON-BLOCKING]` [contentTypeFieldPropertiesAndIconUpload.test.ts:160-167](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/developer/contentTypeFieldPropertiesAndIconUpload.test.ts#L160-L167): Out-of-scope drive-by `afterEach` cleanup fix for `#8109` (harmless and improves full-suite test stability).
- `[NON-BLOCKING]` [FolderAdaptor.java:2246-2267](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L2246-L2267): `percImageAsset` (`"img"`) branch in `loadItemPropertiesSize` is not explicitly exercised by a unit test (only `percFileAsset` / `"item_file_attachment"` is tested).
