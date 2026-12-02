# Pre-push local review — issue #7570 (Design template version history UI)

Scope: branch `fix/issue-7570-template-version-history-ui` vs `origin/main`
(WebUI TS-only + product-docs + 1 Playwright surface spec).
Date: 2026-12-02. Static gate: `mkd-code-review analyze --pack percussion
--format markdown --gate advisory --git-base origin/main --machine-only`
(0 in-diff findings, approve). LLM gate: `codex review --base origin/main`
(medium); all [P0]/[P1] fixed pre-push, [P2]s fixed or recorded below.

## Static gate (sanitized)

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

### Codex review

Restore and compare do not honor the existing REST serialization contract. Comparison defaults also break the added Playwright scenario, and save/restore mutations can race. The 18 focused Vitest tests pass but do not cover these defects.

Full review comments:

- [P1] Wrap the restore request in its Jackson root — WebUI/src/main/ts/api/developer/templateVersionsApi.ts (restore POST)
  On the configured CMS REST server, `TemplateVersionRestoreRequest` uses `UNWRAP_ROOT_VALUE` and declares the root name `TemplateVersionRestoreRequest`. Sending bare `{ revision }` therefore fails deserialization instead of restoring the template. Send `{ TemplateVersionRestoreRequest: { revision } }` and test that wire shape rather than only the mocked flat request.
  → FIXED pre-push: `wrapRestoreForWire()` posts the rooted envelope (peer convention: TemplateDetail/action menus); API test asserts the exact wire JSON.

- [P2] Unwrap the comparison response before reading its fields — WebUI/src/main/ts/api/developer/templateVersionsApi.ts (compare GET)
  `TemplateVersionComparison` is in the REST package and declares a Jackson root name, so `JacksonContextResolver` serializes it as `{ TemplateVersionComparison: { ... } }`. This cast does not unwrap that envelope: revision numbers become MKD-REDAC and notes read as empty, falsely reporting no changes even when the server returned change notes. Unwrap the response and cover the production envelope in the API tests.
  → FIXED pre-push: `unwrapComparison()` prefers the envelope, accepts flat;
  notes tolerate the JAXB single-element collapse (bare string → [string],
  same variance as #6477); all shapes covered in tests. Single
  `PSTemplateVersion` bodies are enveloped live (`{"PSTemplateVersion": …}`,
  both GET one and POST restore) — `unwrapSnapshot()` added and applied to
  both readers (flat tolerated); initial "bare" assumption corrected after
  the live C5 run below.

- [P2] Update comparison defaults when a second revision arrives — WebUI/src/main/ts/design/TemplateVersionHistoryPanel.tsx
  Opening a newly created template initializes both selections to revision 1. After saving revision 2, the `prev || ...` updates preserve both values as `1`, so Compare silently compares revision 1 with itself. The new Playwright scenario explicitly expects From=1 and To=2 here and will fail. Initialize comparison defaults when the list first becomes comparable, while preserving deliberate user selections afterward.
  → FIXED pre-push: `compareTouchedRef` tracks explicit user picks (reset on template change); untouched defaults recompute to the newest pair on every load. Covered by two new Vitest cases (defaults advance 1→2; explicit picks survive refresh).

- [P2] Serialize restore and save through shared busy state — WebUI/src/main/ts/design/TemplateSourceEditor.tsx + panel
  While a restore request is pending, the editor's Save action remains enabled; conversely, Restore remains enabled during a save. Both acquire the same template lock, and lock reacquisition by the current user is permitted, so the lock does not serialize these operations. A concurrent save can overwrite the restored definition or leave the editor displaying a different head from the server. Share mutation state between the editor and history panel and disable conflicting actions until the operation and resync finish.
  → FIXED pre-push: panel takes `actionsDisabled` (editor busy/deleteBusy) disabling Restore/Compare, and reports restore busy via `onBusyChange` so the editor disables Save; covered by a Vitest case.

### Live C5 findings (fixed pre-push, all covered by new Vitest live-shape tests)

The surface run against the H2 QA cell exposed three more wire-contract
variances that flat mocks had hidden (same root cause as the Codex [P1] —
the suite assumed bare bodies where the server envelopes):

- Live `GET .../template-versions?templateId=` returns
  `{"ArrayList": [...]}` (empty: `{"ArrayList": []}`) — the list reader
  treated the envelope as one row, so count assertions passed vacuously.
  Fixed with the established `ArrayList`-unwrap convention (peer:
  contentTypesApi); array/envelope/empty/single shapes all tested.
- Live `GET .../compare` returns a single note as a bare **string**
  (`"notes": "template text changed (0 chars -> 36 chars)"`) — JAXB
  single-element collapse (same variance as #6477). Fixed with
  string→[string] normalization; the spec's `toContainText("template")`
  now matches live.
- Live `GET .../{rev}` and `POST .../restore` return
  `{"PSTemplateVersion": {...}}` (not bare). Fixed with `unwrapSnapshot`
  (flat tolerated); the spec's raw-body assertion reads the envelope too.
  Verified live: restore of revision 1 wrote head revision 3, editor
  resynced, history shows 3 rows, zero JS console errors, and the boot's
  `server.log` has 0 ERROR/FATAL.

### Round-2 review (final diff, pre-push)

- Static gate re-run on the final 11-file diff: 0 in-diff findings, approve.
- Codex re-run: no `[P0]`/`[P1]`. Two notes, both addressed:
  - `[P2]` notify-after-unlock ordering — `onRestored` now fires after the
    `finally` unlock completes (local `restored` holder); editor resync can
    no longer overlap the restore lock window. Covered by the existing
    restore test (unlock-then-notify order asserted via mocks).
  - `[P3]` i18n count labels — `bindings {n}` / `slots {n}` now go through
    parameterized `DESIGN_MSG.HIST_SUMMARY_BINDINGS/SLOTS` keys per the
    module's no-raw-chrome rule; summary test builds expectations from the
    keys.
- Final C5 (suffixed warm cell `perc-matrix-cms-h2-b7570`, isolated port):
  `qa-health` healthy, surface spec **1 passed**, in-spec zero-console-error
  assertion green, boot `server.log` 0 ERROR/FATAL.
