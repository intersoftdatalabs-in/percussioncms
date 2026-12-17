## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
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

- File: WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts:680 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `addCommands` cognitive=26 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Verified all three fixes from the previous round against the current uncommitted diff (`git diff origin/main` plus the three untracked files) and `@tiptap/core` 3.33.0's `injectExtensionAttributesToParseRule` behavior:

1. **TipTap default per-attribute `parseHTML` sanitizer bypass** — Fixed in [tiptapTextStyle.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/main/ts/editor/tiptap/tiptapTextStyle.ts#L320-L343) (`spanAttribute()` sets `parseHTML: () => null` on all 8 attributes) and [tiptapPercussionNodes.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts#L607-L616) (`PercAnchor` sets `parseHTML: () => null` on `name` and `id`), with regression tests in [tiptapTextStyle.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/test/ts/editor/tiptap/tiptapTextStyle.test.tsx#L168-L189). Verified in `@tiptap/core`'s `injectExtensionAttributesToParseRule` that returning `null` skips writing the key, preserving `getAttrs` output without falling back to raw `node.getAttribute(...)`.
2. **`PercLink` `name`/`id` sanitization** — Fixed in [tiptapPercussionNodes.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts#L149-L166) via `sanitizeAnchorName` on both `parseHTML` handlers.
3. **`insertPercAnchor` into `codeBlock` / non-inline parents** — Fixed in [tiptapPercussionNodes.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts#L711-L717) with `$from.parent.canReplaceWith($from.index(), $to.index(), anchorType)` (covering both collapsed carets and ranges), with regression tests in [tiptapTextStyle.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-a/WebUI/src/test/ts/editor/tiptap/tiptapTextStyle.test.tsx#L374-L391).

**Verdict:** no actionable regressions.
