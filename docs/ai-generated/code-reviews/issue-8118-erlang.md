## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:801 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleSaveFields` cognitive=64 (max 20), cyclomatic=59 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed the working-tree diff against `origin/main` (`git diff origin/main`, 10 files; note `git diff origin/main...HEAD` is currently empty because the changes are not yet committed).

**Verdict:** no actionable regressions (`[BLOCK]`: 0).

### Findings

- `[NON-BLOCKING]` [richTextCommands.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/assembly/richTextCommands.ts#L529-L542) (`clearRichFormatting`): Joining every text node with `" "` guarantees separation across block elements, but inserts extra spaces around inline tags adjacent to punctuation or mid-word splits (e.g. `<p>Hello <strong>world</strong>!</p>` becomes `"Hello world !"`).
- `[NON-BLOCKING]` [RichTextToolbar.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/assembly/RichTextToolbar.tsx#L359) (`RichTextToolbar`): `richInlineState(region)` only re-evaluates on React renders (toolbar button clicks or host re-renders), so direct typing/shortcuts inside the `contenteditable` region will not update `aria-pressed` until the next toolbar interaction.

### Verification & Repo Gates Checked

- **Typecheck & unit/component tests:** `npx tsc --noEmit` and `npx vitest run ../../test/ts/assembly/` passed (17 files, 340 tests, including 35 new tests across [richTextCommands.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/test/ts/assembly/richTextCommands.test.ts), [RichTextToolbar.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/test/ts/assembly/RichTextToolbar.test.tsx), and [AssemblyHost.richToolbar.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/test/ts/assembly/AssemblyHost.richToolbar.test.tsx)).
- **Playwright companion:** [assembly-richtext-toolbar.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/modules/perc-qa-automation/frontend/tests/assembly-richtext-toolbar.spec.js) syntax-checked (`node --check`) and covers toolbar visibility, Escape/arrow navigation, formatting + save/reload, unsafe-link rejection, and axe a11y checks.
- **Product docs, i18n, license headers, and rule gate:** [content-explorer.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/product-docs/8.2/admin/content-explorer.md#L324) updated in sync, all UI chrome uses `ASSEMBLY_MSG` keys, all new files carry the 2026 Intersoft Data Labs Apache-2.0 header, and no agent rule files were modified.
