# Pre-push code review — PR #7973 (toolbar parity remainder)

Branch: `fix/issue-7969-toolbar-2` → `main`. Independent Erlang re-review
of the implementer's `issue-7969-erlang.md` report. Static gate:
`mkd-code-review analyze --pack percussion --format markdown --gate
advisory --git-base origin/main --machine-only` (Ollama forbidden on the
night host; LLM stage skipped by design). Followed by the Codex CLI as the
LLM reviewer (`codex review --base origin/main`, read-only).

## Static gate (sanitized)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Codex review

`codex review --base origin/main` (Codex CLI 0.174.0, read-only): no
actionable defects in the toolbar additions, localization updates, or
accompanying tests — zero in-diff `[P0]`/`[P1]`, zero `[P2]`/`[P3]`
leftovers. Verdict recorded, not blocking. Sanitized stdout:

> No actionable defects were found in the toolbar additions, localization
> updates, or accompanying tests. Both affected Vitest suites passed
> (53 tests); Maven and browser-based tests were not run.

## Erlang independent verification (reviewer-run, PR head `2c1577ae`)

- **Vitest (2 files):** `TipTapToolbar.test.tsx` +
  `tiptapI18n.test.tsx` → 2 files passed, **53 passed** (matches claim).
- **Vitest (4 files):** `TipTapToolbar.a11y.test.tsx` +
  `TipTapFieldWidget.test.tsx` + `tiptapRoundTrip.test.ts` +
  `TipTapPercussionBar.test.tsx` → 4 files passed, **90 passed**
  (a11y uses `toBeGreaterThan(10)` tabbable assertions — robust to the
  4 new controls; single-tab-stop + axe gate hold).
- **tsc:** `npx tsc --noEmit` in `WebUI` → clean.
- **perc-i18n:** `mvnw clean install` (JDK 25) → BUILD SUCCESS,
  Tests run: 87, Failures: 0, Errors: 0
  (`PSTipTapEditorKeysTmxTest`: 6 passed).
- **TMX matrix:** all 4 new keys (`Strikethrough`, `Blockquote`,
  `Merge cells`, `Split cell`) carry 22 TUVs each (en-us + 9 floor +
  12 above-floor), no duplicate langs.
- **Live QA (lane-b warm cell, `qa-health` RESULT:OK):** surface spec
  `editor-host-tiptap-toolbar-remainder.spec.js` → **2 passed**
  (strike/quote/H4 + merge/split, PUT persist + reload zero drift,
  zero console/page errors asserted in-spec, a11y gate in-spec);
  `server.log` ERROR/FATAL count 0. First attempt failed on missing
  `ADMIN_PASSWORD` (reviewer env, not product); re-ran with
  `PERC_QA_CELL_SUFFIX=lane-b` per the helper contract → green.
- **Change-class closure:** toolbar + `messages.ts` keys + `CmsUi.tmx`
  matrix + `TmxTest` pins + Vitest rows + Playwright spec +
  `product-docs` mapping-table rows — complete. No shared Spring/CXF
  contexts, DI wiring, or adaptor interfaces touched (TS-only UI + TMX
  catalog), so no reverse-deps build required. No filesystem path code
  in the diff — cross-platform path checklist N/A. New spec file carries
  the 2026 Intersoft Apache header.
- **Preexisting residuals:** machine found 0 rows in or out of the
  diff — nothing to file.

## Verdict

Erlang LGTM + Codex zero in-diff P0/P1 = recorded dual-model approval.
No in-diff bugs; no residuals owed. Merge when checks are green.
