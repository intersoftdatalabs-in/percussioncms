# Erlang review — PR #7485: fix(WebUI): pin table-properties Apply to the opener table (#7479)

Status: **LGTM — approve**. No blocking findings. Checks green.
Reviewer: Erlang (independent third eye; not the Work implementer). Persona: erlang 0.1.1.
Engine: mkd-code-review 0.6.0, pack `percussion`, `--gate advisory --machine-only`
(machine-only per operator direction 2026-11-22: no Ollama, no paid fallbacks, no
`--require-llm`). LLM reviewer: Codex CLI (`codex review --base origin/main`,
`model_reasoning_effort=medium`). Scope: Base origin/main, Head `fix/issue-7479-toolbar-residual`, 6 files.

## Recommendation

**approve** — machine 0 findings; one Codex [P2] recorded as non-blocking tech-debt (#7490);
behavioral tests pin the fixed behavior; close evidence complete.

## Gate

- Blocking bugs: 0 (Codex [P2] is a hardening suggestion for a contrived concurrent-edit
  sequence — recorded, not blocking).
- Missing behavioral tests: none — new `tiptapTableProperties` tests (opener-pin apply with
  selection moved to table B asserting B untouched + single `aria-label`; stale-pin refusal),
  `TipTapToolbar` snapshot tests, and a Playwright spec for the dialog flow.
- Non-portable paths: none (TS editor code; no filesystem I/O).
- Change-class closure: complete (command + toolbar wiring + unit tests + Playwright spec per
  WebUI AGENTS.md + live-proof PNG; no product-docs — table dialog behavior unchanged from the
  user's perspective, still applies to "the table you opened it on", which is the documented contract).

## Issues

Machine: **0 findings, 0 blocking bugs**. No issues.

### Codex review

- [P2] Track the opener table through document transactions — `WebUI/src/main/ts/editor/tiptap/tiptapTableProperties.ts` (`resolvePinnedTable`).
  The opener pin stores an unmapped document offset: edits before the opener table while the
  non-modal dialog is open shift its position (Apply then safely refuses), and deleting the
  opener when another table immediately follows can slide that table onto the captured offset,
  which the check accepts. Suggested: map the captured position through subsequent transactions
  and invalidate on opener delete.

## Erlang adjudication

- Codex [P2] mechanism CONFIRMED real but narrow: raw offset, no transaction mapping. Downgraded
  to non-blocking because (a) the reported #7479 bug (caret wander with an unchanged document,
  where the offset is exact) is fixed; (b) the failure mode needs concurrent document edits while
  the dialog is open — explicit multi-step user action; (c) the common shift case degrades to a
  safe refusal; only the delete-plus-slide case can mis-target, a strict subset of the original
  bug's window. Filed as p8 residual #7490; the issue's prescribed direction (capture opener
  position) is exactly what this PR implements.
- Logic manually traced: `getTablePos` null outside tables; `applyPropsEditor` always snapshots
  before arming (button only arms inside a table); `tablePos: snapshot?.tablePos ?? null` falls
  back to live-selection behavior when unpinned (direct command callers unaffected);
  `resolvePinnedTable` guards non-integer/negative/over-size offsets and try/catches `nodeAt`
  (which throws past the fragment end), and requires `node.type.name === "table"`; snapshot
  cleared on close/Escape so no stale pin survives. Stale-pin refusal returns false = no-op Apply.
- No overreach: single-transaction Apply, undo, prefill, and Escape-focus contract untouched.

## Close evidence — Fixes #7479

Acceptance (the issue's suggested fix direction) is met point-for-point: opener table position
captured in `openPropsEditor` alongside the toggle snapshot; Apply resolves against the opener
table even when the selection moved; tests open on table A, move the caret into table B, Apply,
and assert B is byte-untouched and only the opener carries the accessible name; stale-pin
refusal tested; Playwright leg added; live-proof PNG in-PR. Full C5 proof per Work evidence.

## Residuals (out-of-scope leftovers, never blocking)

- #7490 — `Residual: tiptapTableProperties.ts: opener pin is a raw document offset` (p8, Codex P2)

`bugs_found` (in-diff blockers): 0.
