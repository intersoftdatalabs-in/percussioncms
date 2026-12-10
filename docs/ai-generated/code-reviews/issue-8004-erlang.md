# Pre-push local code review — issue #8004

Branch: `fix/issue-8004-template-highlight-auto` → `main`
Date: 2026-12-10 (night-issue-prs, cycle stonemonkey-20261210T042612Z)

## Static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Persona: erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Codex review

The new overlay renders highlighted text with different line spacing from the
editable textarea, breaking visual caret and selection alignment for multiline
templates.

Review comment:

- [P1] Set the mirror line height after the font shorthand — `WebUI/src/main/ts/developer/TemplateDetailPanel.tsx` (highlight mirror `<pre>` style)
  For multiline source, `font: "inherit"` overrides the preceding `lineHeight:
  1.45`, while the textarea sets its line height after `font`. The highlighted
  mirror therefore uses a different line spacing from the transparent editor
  and gutter: visible text progressively diverges from the caret and selection,
  making edits target different positions from those displayed. Move the
  mirror's `lineHeight` after `font` (or use font longhands) so both layers
  have identical metrics.

### Mitigation (applied before PR)

Moved the highlight mirror's `lineHeight: 1.45` after `font: "inherit"` so
both overlay layers declare metrics in the same order (font → line-height →
white-space) and share identical text metrics with the line-number gutter.
Re-ran the static gate (0 blocking) and the affected Vitest specs
(`TemplateDetailPanel.test.tsx`, `templateSourceViewer.test.ts`: 93 passed).
