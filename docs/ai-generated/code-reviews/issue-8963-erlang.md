# Pre-push local code review — issue #8963

## Erlang static gate

mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Codex review — rounds 1–2 (round 3 unavailable: usage limit)

Round 1 reported three [P2] findings — widget selection identity by index across reorder/remove, missing visible tree-widget highlight, region focus handler overriding widget focus. Each was fixed in follow-up commits on this branch with Vitest regression coverage (34/34). Round 2 reported one [P2] — child-to-parent canvas hover restore — also fixed with a Vitest regression test. Round 3 was interrupted by the Codex usage limit before emitting findings.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (8 files: `PageTemplateLayoutEditor.tsx`, `pageTemplateLayoutModel.ts`, `messages.ts`, unit tests, Playwright E2E, `product-docs/8.2/admin/design-templates.md`, and `specs/998-visual-page-template-editor/tasks.md`):

- **Undo/redo & dirty guard**: Pure `LayoutHistory` helpers in [pageTemplateLayoutModel.ts](WebUI/src/main/ts/design/pageTemplateLayoutModel.ts) handle no-op deduplication, redo-stack clearing on new edits, and `MAX_LAYOUT_HISTORY` capping; [PageTemplateLayoutEditor.tsx](WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx) resets history on load/save, guards Back navigation and `beforeunload` when dirty, and skips keyboard undo/redo inside editable inputs/textareas/selects/contenteditable elements.
- **Canvas ↔ tree sync**: Selection/hover state uses stable `regionId` / `widgetId` resolution, restores parent hover on nested `mouseLeave`, and drops stale highlights when undo or removal deletes the target.
- **Tests & docs**: Vitest unit/component tests, Playwright E2E coverage, and `product-docs/8.2/admin/design-templates.md` are all present and aligned with the implementation. No path portability, security, or contract defects found.
