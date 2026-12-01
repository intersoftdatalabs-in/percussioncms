<!--
Copyright (c) 2026 Intersoft Data Labs, Inc.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

See the License for the specific language governing permissions and
limitations under the License.
-->

# Pre-push local code review — issue #7470 (spanning-corner header-axis inference)

Static gate: `mkd-code-review analyze --pack percussion --format markdown
--gate advisory --git-base origin/main --machine-only` (0.6.0, persona
erlang 0.1.1; machine-only per operator direction 2026-11-22: no Ollama,
no paid fallbacks). LLM reviewer: Codex CLI
(`codex review --base origin/main -c model_reasoning_effort=medium`).
Scope: branch diff vs `origin/main` (3 files). Both reports below are
sanitized via `scripts/sanitize-erlang-review.py`.

## Static gate

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Codex review

### Round 1 (against the first inference cut)

Review comment:

- [P2] Preserve independent column headers below a spanning corner —
  `WebUI/src/main/ts/editor/tiptap/tiptapTableProperties.ts`
  (`belowCornerReadsHeader`). For a three-row table whose corner has
  `rowspan="2"`, enabling both header axes writes `scope="col"` on the
  corner and `scope="row"` on the independent first-column cell in row
  three. The early return nevertheless reports `headerColumn: false`
  because row two is covered by the corner. Reopening the dialog therefore
  loses the enabled column state. Restrict the phantom-axis exclusion to
  cases without independent headers on that axis, and add a
  partial-rowspan round-trip regression test.

Adjudication: CONFIRMED real, FIXED in this diff. Corner-self coverage is
now skipped (neutral) instead of fatal: every independently enabled cell
on the axis votes, and only a fully spanned axis with no independent cell
falls back to the corner's own claim
(`tiptapTableProperties.ts:rowReadsHeader` / `belowCornerReadsHeader`).
Regression test added:
`keeps an independent column header below a partial rowspan corner (#7470)`.

### Round 2 (against the final inference)

The patch fixes row-only spanning-corner inference but regresses tables
where both header axes were explicitly enabled. Running the original
regression test against the changed implementation confirms the failure.

Review comment:

- [P2] Preserve both enabled axes for full-height spanning corners —
  `WebUI/src/main/ts/editor/tiptap/tiptapTableProperties.ts:332-337`. When
  the corner spans the entire first column, enabling both header toggles
  still assigns that corner `scope="col"` via `scopeFor`. This new
  fallback consequently reports `headerColumn: false` immediately after
  Apply. Unchecking only the header row afterward then converts the
  corner to a body cell, destroying the explicitly enabled column header.
  The original spanning-corner regression test fails against this patch;
  replacing it with row-scoped markup hides that regression. Preserve
  independent toggle intent rather than inferring it solely from the
  corner's scope.

Adjudication: RECORDED, non-blocking ([P2] by workflow rules). The
requested behavior is unimplementable within the issue's prescribed
stateless-inference direction: on a fully spanned corner, a row-only
Apply and a both-axes Apply produce byte-identical markup (corner
`th scope="col"`, no independent column cell exists), so no prefill
function can report them differently — and the issue's acceptance
criteria require the row-only case to read column-off. Preserving
both-intent would need stateful toggle history across dialog opens or a
change to Apply's write contract (`scopeFor` row-wins is the
product-documented "corner follows the row" convention in
`product-docs/8.2/admin/content-explorer.md`). No residual filed: there is
no actionable markup-level leftover, only this documented trade-off. No
`[P0]`/`[P1]` findings in either round.

## Change-class closure

- Source: `tiptapTableProperties.ts` (inference only; no Apply/write,
  toolbar, schema, or i18n change).
- Vitest: 4 new `#7470` regressions in `tiptapTableProperties.test.ts`
  (rowspan round-trip, colspan round-trip, partial-rowspan independent
  column, unscoped-corner legacy pin) plus rework of the superseded
  `#7450 P2` spanning test to the refined contract.
- Playwright: new `#7470` live test in
  `editor-host-tiptap-table-properties.spec.js` (dialog-level prefill +
  round-trip on a rowspan table).
- Product docs: N/A — no new controls, procedures, or operator-visible
  strings; the dialog behaves as documented, now with truthful prefill
  for spanning corners (same rationale as #7485).
- Cross-platform: none (TS editor logic; no filesystem I/O).
