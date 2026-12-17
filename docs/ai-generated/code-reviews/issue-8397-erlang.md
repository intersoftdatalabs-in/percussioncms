## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts:704 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `addCommands` cognitive=26 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (17 files across `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs/8.2`, and `docs/ai-generated`) against `AGENTS.md`.

### Findings

- `[NON-BLOCKING]` [tiptapPercussionNodes.ts:677-702](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts#L677-L702) — `PercAnchor.addNodeView()` omits an `update` callback, so if a user types into an empty bookmark or deletes all text inside a non-empty bookmark without changing attributes, the edit-surface `⚓` badge will not dynamically hide/appear until re-render (visual edit-surface nit only; serialized HTML is unaffected).
- `[NON-BLOCKING]` [tiptapTextStyle.ts:244-277](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/main/ts/editor/tiptap/tiptapTextStyle.ts#L244-L277) — `parseSafeSpanStyles` unconditionally assigns `sanitize*(value)` for each declaration; a duplicate property whose later declaration is invalid (e.g., `color: red; color: notacolor`) resets the property to `null` rather than preserving the earlier valid value as CSS cascade would (fail-closed and safe).

### Summary

- **Security / Sanitization:** Allow-list sanitizers (`sanitizeCssColor`, `sanitizeClassList`, `sanitizeFontFamily`, `sanitizeAnchorName`) and `parseHTML: () => null` guards on `PercTextStyle` and `PercAnchor` prevent raw-attribute sanitizer bypasses; nested `<a>` prevention holds in both directions (`PercLink.setLink`, `PercAnchor.marks`, and `rangeHasNestedAnchorTarget`); non-inline parent checks (`canReplaceWith`) prevent data loss inside code blocks.
- **AGENTS.md Gates:** New source/test files carry 2026 Intersoft Data Labs Apache 2.0 headers; all 10 new `perc.ui.editor@*` keys match across `messages.ts`, `CmsUi.tmx`, and `PSTipTapEditorKeysTmxTest.java`; `product-docs/8.2/admin/content-explorer.md`, Vitest unit/toolbar/a11y/corpus tests, and the Playwright E2E spec are all present; no agent rule files were modified.

**Verdict:** no actionable regressions.
