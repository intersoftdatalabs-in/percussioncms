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
