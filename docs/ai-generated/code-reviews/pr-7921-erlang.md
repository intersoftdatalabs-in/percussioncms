# Erlang review — PR #7921

Status: LGTM (approve)

Stamps: operator opencode / night-issue-prs, model:muse-spark-1.3-contributor, tool OpenCode 2.4.6.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7921, `fix/issue-7913-relationship-type-user-properties`)
- Files: 7 analyzed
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

- File: WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:477 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeBody` cognitive=18 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## Manual review (Erlang, independent)

Diff read in full (`relationshipTypesApi.ts`, `RelationshipTypeDetailPanel.tsx`,
`messages.ts`, Vitest file, Playwright spec, product-docs, own report).
Change class: Developer relationship-type editor user-properties slice
(issue #7913, parent #1690), fixing VERIFY-FIRST delta (Properties tab
read-only + edit-save wipe).

- Round-trip semantics sound: edit PUT always sends the full list
  (including `[]` to clear) via `applyUserPropsWrite`; create sends only
  non-empty. The old wipe path (omitted list defaulting to empty
  server-side) is closed because the SPA now always transmits state.
- Validation matches server contract: duplicate compare is
  case-sensitive with an inline comment citing
  `PSPropertySet.getProperty` `String.equals` semantics, so existing
  `slotid`/`SlotId` configurations stay editable (the earlier Codex P2 on
  this exact point is already fixed in-branch with Vitest covering
  exact-duplicate block + case-variant allow). Blank-name rows block save;
  name-present/value-empty rows are allowed — consistent with a
  name/value property bag.
- Dirty tracking extends `serializeUserPropRows` (sorted, deterministic
  within one runtime) into the existing `dirty`/`canSave` chain alongside
  the clone/effects gates — no save-enable bypass: `userPropsBlocked`
  feeds `canSave`.
- Read-only branch for system types reuses the preexisting `userProps`
  table (defined line 585, `userWritable` line 411, `fieldsDisabled`
  line 594) — no undefined references; `tsc --noEmit` clean per build
  evidence. System types expose no add/remove inputs and hide Save.
- No bypass path: both edit-save and create-wizard behaviors-step save
  route through the same `applyUserPropsWrite`; `isRelationshipTypeWriteReady`
  unchanged otherwise.
- Tests are behavioral, not token-grep: round-trip asserts the PUT body
  carries `userProperties`, clear asserts `[]` is sent, blank/dup gates
  assert save disabled + re-enabled on fix, wizard asserts create body,
  system-type asserts read-only. Playwright leg covers the full
  add → save → blank-gate → reload round-trip → clear → delete loop.
- Change-class closure complete: source + Vitest (6 new) + Playwright
  surface (+8/8 H2) + product-docs user-properties row. No new source
  files (no header question), no path/file I/O (N/A cross-platform
  checklist — no filesystem paths in diff), no secrets, no rule files
  (new file is a review artifact under `docs/ai-generated/`, not agent
  instructions — human-review gate not triggered).
- Nit (non-blocking, not filed): duplicate-message `<p>` reuses the
  `developer-rt-userprop-incomplete` testid for both blank and dup
  states — mutually exclusive branches, unambiguous in tests.

## Residuals

- #7923 (p8, filed by this review): preexisting `complexity.cognitive`
  on `writeBody` (18 vs max 15) in a PR-touched file. Out of scope: a
  zero-behavior-change decomposition belongs in a dedicated split slice
  per repo precedent, not inside this behavior slice. No open duplicate
  found (dedupe searched `RelationshipTypeDetailPanel` + `cognitive
  writeBody`; #1690 umbrella + #7920 parity debt do not cover it).
- Work-filed #7920 (parity debt: function-properties dialog, effect
  extension add/remove, clone-override conditions) acknowledged, owned
  by the implementer — not an Erlang residual.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`,
medium reasoning):

> No actionable regressions were identified against the specified merge base. All 20 focused component tests passed, and diff whitespace checks passed. Full Maven and live-CMS Playwright verification were not run.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).
(Codex reviews the static diff only; live Playwright + Vitest evidence is the
implementer's C5 section above, corroborated by green CI including the QA
wiring job.)

## Verdict

LGTM. All checks green at review time (CodeQL, Analyze JS/TS, product-docs
smoke, QA wiring, signed-commits). Squash-merge authorized under
dual-model approval (Erlang LGTM + Codex zero in-diff P0/P1).
`Fixes #7913` close claim is supported: user types gain add/edit/remove
user-property rows, every edit-save round-trips the list (no wipe),
blank/duplicate names block save, system types stay read-only.
