## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/overlayFields.ts:2111 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `readNodeValue` cognitive=34 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex rounds 1–6 findings were fixed in-branch (catalog remount, bar-only choice/alt painting, pending-draft consumption, content-id keyed drafts, catalog-ready gating, retry-subset semantics, unresolved-after-save retention, identity-tracked apply). Codex round 7 hit the account usage limit, so the final round ran via the agy fallback:

**no actionable regressions**

I reviewed `git diff origin/main...HEAD` (12 files, `+3659 / -137`) against repo `AGENTS.md`:

- **`WebUI/src/main/ts/assembly/assemblyEditorSession.ts`**: Pure session helpers (`ASSEMBLY_EDITOR_MODES`, tablist keyboard travel, baseline-relative dirty tracking, content-id keyed autosave draft conversion, `perc-assembly-autosave` namespace isolation, `beforeunload` guard, and shared `editorLockErrorReason`/`editorSaveErrorReason` wrappers) are clean and consistent with `overlayFields.ts`.
- **`WebUI/src/main/ts/assembly/overlayFields.ts`**: Properly hides paired `<image>_alt` siblings behind their `imagealt` row to avoid double rendering, keeps `singlechoice`/`multichoice`/`imagealt` bar-only, normalizes multi-select order with `selected.sort()`, and avoids clearing selections when choice catalogs have not loaded yet.
- **`WebUI/src/main/ts/assembly/AssemblyHost.tsx`**: Correctly wires mode tabs (`Content` / `Layout` / `Style`), dirty-guarded check-in, autosave restore/discard, unresolved draft entry retention across saves, catalog-gated choice `<select>` remounting, and `403`/`409` error messaging.
- **`WebUI/src/main/ts/assembly/messages.ts`**: Adds all new `ASSEMBLY_MSG` keys cleanly.
- **Companions & gates**: Includes unit tests (`assemblyEditorSession.test.ts`, `overlayFields.content.test.ts`, `AssemblyHost.modes.test.tsx`), Playwright E2E spec (`assembly-editor-modes.spec.js`), `product-docs/8.2/admin/active-assembly.md` updates, and the Erlang review report (`docs/ai-generated/code-reviews/issue-8966-erlang.md`).

One minor observation (not a defect introduced by this diff):
- **`[NON-BLOCKING]`** [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L2156-L2183): In the `handleSaveFields` `catch` block, `restoreOverlayValues` reverts edits to the loaded values and clears `dirtyFieldNames` / `pendingRestoreDraftRef`, matching the preexisting save-failure behavior.
