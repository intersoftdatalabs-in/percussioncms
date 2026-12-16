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

Reviewed `git diff origin/main...HEAD` (`fbfd77017e`) against root [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/AGENTS.md) and [WebUI/AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/WebUI/AGENTS.md), and verified with `npx vitest run ../../test/ts/assembly/` (18 files, 357 tests passed) and `npx tsc --noEmit` (clean).

### Findings

- **[NON-BLOCKING]** [AssemblyHost.tsx:522](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L522): `pickFieldSaveNotice` is now an exported helper, but unconditionally falls back to `return texts.keywordNul` without checking `validation.nulKeyword.length > 0`. In `handleSaveFields` this is safe because the call at [AssemblyHost.tsx:1368](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L1368) is guarded by `if (validation.hasErrors)`, so an unguarded direct caller passing a clean snapshot would unexpectedly receive `FIELD_KEYWORD_NUL`. Returning `null` when `validation.nulKeyword.length === 0` (or documenting the `validation.hasErrors === true` precondition) would make the exported contract self-contained.
- **[NON-BLOCKING]** [assemblyHostFieldSave.test.ts:146-158](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/WebUI/src/test/ts/assembly/assemblyHostFieldSave.test.ts#L146-L158): Test title `"returns an error-free snapshot and no notice for valid edits"` overstates what the test asserts—it checks `validation.hasErrors === false` and `buildFieldSaveErrors(...) === {}`, but does not assert anything about a notice (related to the `pickFieldSaveNotice` fallback above).

### Summary

No `[BLOCK]` findings (`no actionable regressions`). The refactor preserves exact validation, error-map overwrite order, notice priority order, and refused-field restoration semantics; the new test file carries the required `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header; and as a pure behavior-preserving refactor, Playwright and `product-docs/` updates are not required.
