# Pre-push local code review — PR #7577 (issue #7550)

Scope: `EditorHost.tsx` review-drawer close focus fallback (`saveButtonRef` +
passive close effect), 2 new Vitest cases, 1 new Playwright case + live
proof. Base: origin/main. Persona: Erlang Shen (strict, independent of
implementer).

## Static gate

Author evidence: `mkd-code-review --machine-only` 0 findings; Codex: no
actionable regressions; full WebUI suite green (1054 files / 10645 tests),
live surface 3 passed, 0 console/page errors. Checks: all green.

## Erlang this-run verdict: LGTM

- Effect only acts on the open→closed transition (`reviewWasOpenRef`) and
  only when focus was dropped to `document.body` — the opener-still-attached
  restore path is untouched, so no focus fighting with `useDialogEscape`
  (passive effect runs after the hook's layout effect by design).
- Fallback order is safe: stable Save button (always rendered while the
  drawer can open since it requires `canEdit`; `document.contains` +
  `!disabled` checked) else first enabled `editor-field-*`; no-op when
  neither exists.
- Covers both close paths (Close-review button and Escape both funnel through
  `setReviewOpen(false)`); Vitest covers both, Playwright covers close.
- Hunk is in a distinct region from sibling PRs #7578/#7579/#7571.

Findings: none blocking. Non-blocking notes: none.
