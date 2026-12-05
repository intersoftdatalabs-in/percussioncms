# Erlang review — PR #7512 (Fixes #7492, parent #1690)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode).
Corroborated by independent re-run from the PR-head checkout
(`mkd-code-review analyze --pack percussion --gate advisory --git-base origin/main
--machine-only`, 5 TS/TSX files): 0 findings. Codex step skipped (no new
static BLOCKs to spend it on; PR-embedded Codex section already records no
actionable regressions).

## Scope

- Base: origin/main
- Head: PR #7512 (`fix/issue-7492-ui-elements-menu-compose-field-visibility`)
- Files: 12 (4 production TSX + 1 new test + 2 Playwright specs + 3 product-docs + review/proof)
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

LGTM (review-only; own-model PR — no approve, no merge per hard ban).

## Gate

- Blocking bugs: 0
- May commit/push: n/a (review only)

## Issues

_No machine issues. Manual review notes (all non-blocking):_

1. **Enablement parity (verified, not a bug).** The shared `FieldSourcePicker`
   computes `addEnabled = !busy && canAdd`; each caller passes its original
   validator (`isValidColumnSource` / `isValidSearchFieldName` /
   `isValidViewFieldName`), so `disabled` states are identical to the three
   inlined controls they replace. One cosmetic delta: while `busy` with a
   valid selection the Add button now paints the disabled color instead of
   accent (old code keyed background off validity alone). Disabled either
   way; arguably more correct. Not a finding.
2. **Style-object swap (verified, not a bug).** `pickerActionButton` replaces
   `actionButton` as the spread base, but every differing key (padding,
   background, color, border, cursor) is overridden inline per state. No
   visual change.
3. **testid stability (verified).** All `data-testid` values preserved, so
   existing Playwright surfaces keep passing; the new shared-catalog spec
   asserts the subset relation (fresh user-format options ⊆ fresh user-view
   options). `Math.random` used only for QA unique names (non-security).
4. **Copyright header convention (verified, not a finding).**
   `FieldSourcePicker.test.tsx` carries the single-line Intersoft header,
   matching sibling WebUI test files (e.g. `DisplayFormatDetailPanel.test.tsx`).

## Change-class closure

- Production: 1 new shared component + 3 call-site conversions (pure
  extraction, no logic change).
- Tests: new behavioral Vitest (`FieldSourcePicker.test.tsx`, 6 cases:
  options rendering, change/add forwarding, invalid-add disabled,
  busy-disables-all, empty catalog, extras ordering) + new cross-surface
  Playwright spec + robustness fix to the view spec (single-criterion
  object-vs-array serialization).
- Docs: 3 product-docs pages updated (display-formats, searches, views).
- CI: CodeQL SUCCESS, product-docs smoke SUCCESS, signed-commits SUCCESS
  (both platforms). No red checks.

## Evidence cross-check (scratch/work-7492.json)

`close_verdict: fixes`, `status: pr_opened`. Claimed C1 (WebUI clean
install, Surefire 84, Vitest 10508) and Tier-L C5 are consistent with the
diff shape (TS-only + Playwright + docs); no Java touched, so the 84-test
Surefire count reads as the WebUI module's Java side, plausible.

## Residuals

Machine reports 0 findings on all touched files; no preexisting bug or
complexity rows qualify. Nothing filed.
