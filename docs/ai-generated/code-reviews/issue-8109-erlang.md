## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

Note: `git diff origin/main...HEAD` is currently empty because `HEAD` is at `origin/main` and the changes are staged in the index (`git diff --cached`). This review covers the staged diff ([ContentTypeDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx), [contentTypeFieldPropertiesAndIconUpload.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/developer/contentTypeFieldPropertiesAndIconUpload.test.ts), and `docs/ai-generated/proofs/issue-8109-icon-badge.png`).

### Findings

1. **`[BLOCK]` [WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:622-624](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx#L622-L624) — Percent-encoded filenames are not decoded before rendering `title` / extension**
   - `safeContentTypeIconPreviewSrc` (`:592`, `:602`) applies `encodeURIComponent()` to each path segment (e.g. `"my icon.png"` → `"/Rhythmyx/rx_resources/images/ContentTypeIcons/my%20icon.png"`, explicitly tested in [contentTypeFieldPropertiesAndIconUpload.test.ts:127](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/developer/contentTypeFieldPropertiesAndIconUpload.test.ts#L127)).
   - `SpecifiedContentTypeIconPreview` derives `fileName = src.split("/").pop() ?? src` directly from the encoded URL without `decodeURIComponent` (wrapped in `try/catch`), so filenames containing spaces or special characters show raw percent-escapes (e.g. `title="my%20icon.png"`) instead of the actual file name.
   - Fix: decode the last segment via `try { decodeURIComponent(rawSegment); } catch { rawSegment }` before computing `fileName` and `extension`, and add a unit test covering an encoded filename (e.g. from `safeContentTypeIconPreviewSrc("my icon.png")`) and an extensionless filename.

2. **`[BLOCK]` [WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:4586](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx#L4586) — Missing Playwright companion for user-visible UI bug fix (`WebUI/AGENTS.md` HARD GATE)**
   - Replacing the `<img data-testid="developer-ct-icon-preview">` with a non-requesting badge alters user-visible behavior on a product screen to fix UI bug #8109. Per [WebUI/AGENTS.md:33](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/AGENTS.md#L33) and [WebUI/AGENTS.md:209-239](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/AGENTS.md#L209-L239), product UI screen bug fixes must create or update a Playwright spec in `modules/perc-qa-automation/frontend/tests/` asserting the new behavior.
   - The existing spec [developer-content-type-field-properties-icon-upload.spec.js:55-58](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-content-type-field-properties-icon-upload.spec.js#L55-L58) currently filters out `/Failed to load resource/i` and at [line 125](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-content-type-field-properties-icon-upload.spec.js#L125) only checks `toBeVisible()`, so it does not regress-test #8109 (no `rx_resources` 404 console error and non-`<img>` badge rendering).

3. **`[NON-BLOCKING]` [WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:623](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx#L623) — Dead nullish fallback on `split("/").pop()`**
   - `String.prototype.split("/")` always returns a non-empty array, so `.pop()` is never `undefined` and `?? src` is unreachable (if `src` ends with `/`, `.pop()` returns `""`, not `undefined`). Use `|| src` if an empty-segment fallback is intended.

4. **`[NON-BLOCKING]` [WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx:639-641](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx#L639-L641) — Hardcoded light-theme hex colors**
   - `#4a5568`, `#edf2f7`, and `#cbd5e0` bypass `catalogColors` / `ui-themes` tokens ([WebUI/AGENTS.md:149](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/AGENTS.md#L149)). Prefer theme tokens so the badge adapts to dark/alternate themes.

**Disposition of agy [BLOCK] findings (all addressed in this diff):**
- Percent-encoded `title`/extension: fixed via `decodeURIComponent` with fallback + 2 new unit tests.
- Playwright companion: extended `developer-content-type-field-properties-icon-upload.spec.js` with explicit non-`IMG` badge assertions (the bug-3712 spec's strict zero-console gate is the regression proof).
- NON-BLOCKING nits adopted: empty-segment fallback (`|| src`), theme tokens (`catalogColors.muted/rowBorder/softBorder`).
