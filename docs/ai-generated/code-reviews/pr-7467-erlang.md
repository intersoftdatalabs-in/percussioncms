# Erlang independent review — PR #7467 (fix(WebUI): table header scope + summary a11y dialog parity)

Status: LGTM (clean) — merge held for `Analyze (java-kotlin)` (pending at review time; all other checks green).

- Persona: erlang 0.1.1 (`PATTERNS.md` loaded). Review-only; no fixes authored.
- Scope: base `origin/main`, head `7ddd49b068e7444e0d8df69dede1bbe0392b2116`. Files: 13 analyzed.
- Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, operator direction 2026-11-22; no `--models`, no `--require-llm`).
- Leftover pass: re-review on the PRE-rebased head (prior pass covered the pre-rebase head). Cycle `stonemonkey-20261130T195543Z`.

## Static gate

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- Persona: erlang 0.1.1

Recommendation: approve. Blocking bugs: 0. May commit/push: yes.

## Independent diff pass (0 in-diff bugs)

- `AccessibleTable` + `ScopedTableHeader` (`tiptapTableProperties.ts`, new, 656 lines): summary rides the table node (parses `aria-label`, legacy `summary` fallback; serializes as `aria-label` only); header toggles convert first row/column `td`↔`th` in one transaction and stamp `scope` (`col` row headers, `row` column headers, corner follows the row per the TinyMCE convention). `td` never renders scope; converting back drops it. Extension swap (`CaptionableTable`→`AccessibleTable`, `TableHeader`→`ScopedTableHeader`) preserves schema node names — existing commands/serializers unaffected.
- Delta Apply is genuinely delta: prefill snapshot vs current toggles, `null` = untouched, so a summary-only Apply never destroys mixed headers the toggles cannot show. No-change Apply is a no-op (`changed=false`, single undo step preserved).
- Span handling: `TableMap` logical coordinates with physical-order fallback; only direct-child rows/cells walked, so nested tables keep their own headers/summaries. `setNodeMarkup` calls use pre-transaction positions safely (attribute/type changes do not alter node sizes).
- Prefill truthfulness holds for the pinned cases (unscoped single-column headers read as header rows; single-row ties read row-wins; prefill==snapshot yields null/null).
- Dialog contract matches the caption/link precedent: labelled `role=dialog`, focus to first control on open, Enter applies, Escape closes with focus return, `onMouseDown preventDefault` on Apply/Close, label-forwarding guard (#5650) preserved via `stopPropagation` on checkbox rows (pinned by a widget-level regression test — standalone jsdom never saw it).
- Change-class closure complete: schema/dialog + toolbar wiring + 45-case unit suite (`tiptapTableProperties.test.ts`) + toolbar/a11y/i18n/corpus tests + TMX (7 keys × locales) + `PSTipTapEditorKeysTmxTest` pins + Playwright spec + proof PNG + product-docs (`content-explorer.md` editor page documents the dialog).
- No filesystem I/O; no secrets; new files carry the 2026 Intersoft Apache header; no rule/instruction files; no suppressions in-diff.
- Cross-platform: no hardcoded OS separators in the TS/JS diff; test assertions are markup-string based, no OS path shapes.

## Codex review

Two [P2] suggestions, both deduped to already-open issues (non-blocking; valid markup and no data loss in all cases).

- [P2] Lone spanning corner reads the wrong axis — `WebUI/src/main/ts/editor/tiptap/tiptapTableProperties.ts:299-301`: `<table><tr><td colspan="2">A</td></tr></table>` with only Header column enabled reads back header-row checked / header-column unchecked (`width === 1` exception misses a lone corner spanning multiple logical columns). Same root cause and fix direction as the spanning-corner inference debt already tracked in #7470 (deduped, not refiled).
- [P2] Per-render full-table scan in the toolbar enablement check — `WebUI/src/main/ts/editor/tiptap/TipTapToolbar.tsx:544`: `propsArmed` calls `getTablePropertiesState` (one `TableMap.findCell` grid scan per cell → quadratic) on every render, ~477 ms on a 200×200 probe. Already tracked as #7480 (deduped, not refiled).

Deduped (already open): #7470 (p8) — spanning-corner header-axis inference; #7480 (p8) — enablement scan cost; #7479 (p8) — dialog-target binding (selection table vs opener table, unchanged by the rebase).

<details>
<summary>Full sanitized Codex output</summary>

The changes misidentify header settings for colspan-only rows and introduce quadratic table scanning into the editor's per-transaction rendering path. Targeted probes reproduced both issues.

- [P2] Detect a lone spanning corner independently of grid width — `WebUI/src/main/ts/editor/tiptap/tiptapTableProperties.ts:299-301`
- [P2] Avoid collecting all table properties on every toolbar render — `WebUI/src/main/ts/editor/tiptap/TipTapToolbar.tsx:544`

</details>

## CI snapshot (at review time)

CodeQL skipping (no Java-relevant scan gating this head), Analyze (javascript-typescript) success, QA wiring success, Detect language changes success, signed-commits ubuntu+windows success, product-docs build smoke success; H2 live skipped. **Analyze (java-kotlin) PENDING** — merge waits for it. 0 failed.

## Residuals

- Filed this run: none. No preexisting bug/complexity machine rows in touched files; Codex [P2]s dedupe to #7470/#7480.
- Deduped (already open): #7470, #7479, #7480.

## Close evidence — issue #7450

- `th scope` row/col assignment: dialog toggles + 45-case unit suite + Playwright prefill/apply/reload proof. OK.
- Table-summary control with axe gates: summary field + 3 a11y gate tests + host-level `expectNoSeriousA11yViolations`, PUT carries `aria-label`, reload zero drift. OK.
- Vitest + Playwright H2 + product-docs editor page: Vitest 1037 files / 10454 tests pass; Playwright spec 1 passed with zero console errors and `server.log` 0 ERROR/FATAL; `content-explorer.md` documents the dialog. OK (quantitative, not bare BUILD SUCCESS).

## Verdict

LGTM (clean) — APPROVE once `Analyze (java-kotlin)` greens; merge after green. No BLOCK findings.
