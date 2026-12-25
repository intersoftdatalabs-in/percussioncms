# Erlang review — issue #9126

## Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review

Codex primary unavailable: `codex review` hit the account usage limit. `agy` (`gemini-helium-low`) fallback ran in plan mode against `origin/main...HEAD`.

### LLM review (agy / gemini-helium-low)

**no actionable regressions**

Summary of what was checked in `git diff origin/main...HEAD` (`fb5bba1b86`):

- **`WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx`**: Replaces `window.confirm(DESIGN_MSG.LAYOUT_DIRTY_CONFIRM)` with `useExplorerConfirmDialog("design-layout-confirm")` and renders `{dialogs.element}`. `handleBack()` is properly awaited fail-closed (Cancel, Escape, displaced request, and unmount resolve `false`).
- **`WebUI/src/test/ts/design/PageTemplateLayoutEditor.test.tsx`**: Covers `role="dialog"`, `aria-modal="true"`, body copy, initial focus on Cancel, Cancel and Escape preserving edits/dirty state, OK returning to the panel, and `window.confirm` never being called.
- **`modules/perc-qa-automation/frontend/tests/design-page-template-layout.spec.js`**: Updated to test the in-app dialog, initial focus on Cancel, Cancel/OK flows, and zero native dialogs via `trackNativeDialogs`.
- **`product-docs/8.2/admin/design-templates.md`**: Updated to document the in-app Confirm dialog behavior.
- **Doc comment cleanups** (`ClearScheduledDatesMultiDialog.tsx`, `EmptyRecycleDialog.tsx`, `TakedownConfirmDialog.tsx`, `messages.ts`, `editorRevisions.ts`, `publishingDialogs.tsx`): Stale `window.confirm` / `window.prompt` wording removed; no behavioral changes.

No `[BLOCK]` or `[NON-BLOCKING]` findings in the diff.

