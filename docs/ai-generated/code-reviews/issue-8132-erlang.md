# Pre-push local code review — issue #8132

> Residual: ExplorerTree.tsx: complexity.cognitive (tech-debt, behavior-preserving refactor).
> Static gate re-run AFTER the LLM-review nit fixes below; everything quoted here is sanitized
> (`scripts/sanitize-erlang-review.py`).

## Static gate (mkd-code-review --pack percussion --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

Acceptance note: the cited preexisting row (`ExplorerTreeNodeView` cognitive=22, max 20 at
`WebUI/src/main/ts/contentExplorer/ExplorerTree.tsx:856` via arborist-metrics) no longer reports —
the component body is now thin inline handlers over extracted module-level helpers, and the
in-diff analysis is clean with no new rows.

### LLM review (agy / gemini-pro-orchestrator-neon)

Note: `HEAD` (`fix/issue-8132-explorertree-complexity`) is currently at `origin/main`, so the review
covers the uncommitted working-tree diff in `ExplorerTree.tsx` and `ExplorerTree.complexity.test.ts`.

**Verdict: no actionable regressions** (0 `[BLOCK]` findings; 2 minor `[NON-BLOCKING]` nits).

### Findings

- `[NON-BLOCKING]` `ExplorerTree.tsx`: `path: string` in `handleExplorerTreeNodeKeyDown`'s `ctx`
  parameter is unused (already closed over by `ctx.onSelect` / `ctx.onToggle`).
  → Applied: dropped from the parameter type and call site.
- `[NON-BLOCKING]` `ExplorerTree.tsx`: JSDoc on `ExplorerTreeNodeChildren` said
  "Renders nothing when the row is closed", but the caller gates on `folderish && isOpen`.
  → Applied: JSDoc now states the caller owns the open gate.

Post-fix verification: `tsc --noEmit` clean, affected Vitest suites 119/119 green
(7 ExplorerTree suites + explorerDragDrop + shell dragDrop/treeContextMenu),
`npm run build:modern` (tsc + vite) BUILD SUCCESS, static gate re-run clean (above).
