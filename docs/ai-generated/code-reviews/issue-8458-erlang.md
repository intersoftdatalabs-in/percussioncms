# Pre-push local code review — issue #8458

Erlang static gate (`mkd-code-review`, pack `percussion`, machine-only, no
Ollama) against `origin/main`, followed by the independent LLM review
(`agy` / `gemini-pro-orchestrator-neon`, plan mode). Both outputs sanitized
with `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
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

- File: WebUI/src/main/ts/editor/tiptap/tiptapPercussionNodes.ts:760 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `addNodeView` cognitive=18 (max 15), cyclomatic=8 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — no actionable regressions.

All `AGENTS.md` change-class companions are present (production fixes, Vitest behavioral regressions, Playwright live-browser proof, and `product-docs/8.2/admin/content-explorer.md` update), and the ProseMirror `NodeView.update()` and CSS cascade logic are sound.

### Findings

- **[NON-BLOCKING]** [tiptapTextStyle.ts:256](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-221041/WebUI/src/main/ts/editor/tiptap/tiptapTextStyle.ts#L256-L260) — `const assign = ...` is allocated inside the `for` loop on every style declaration; hoisting it above the loop avoids per-iteration closure creation (pure style/micro-perf nit).
- **[NON-BLOCKING]** [editor-host-tiptap-span-color-anchor.spec.js:417](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-221041/modules/perc-qa-automation/frontend/tests/editor-host-tiptap-span-color-anchor.spec.js#L417) — `page.keyboard.press("Home")` moves the caret to line start on Linux/Windows Chromium, whereas on macOS Chromium `Home` scrolls instead of moving the caret (`Meta+ArrowLeft`). Matches the preexisting `End` usage at line 381 and Linux/Windows CI, so non-blocking.
