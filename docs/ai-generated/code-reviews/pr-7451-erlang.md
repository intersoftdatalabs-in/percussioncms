# Erlang review — PR #7451: fix(WebUI): TipTap table caption editing with PUT round-trip (#7448)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Machine gate taken from the
  PR-body static report (mkd-code-review --machine-only, 0 findings); independent
  manual pass over the full diff below.
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7451
- Files (18): new `tiptapTableCaption.ts`, Toolbar dialog, tiptapSetup swap,
  tiptapWordPaste caption normalization, messages.ts, TMX (5 keys x 22 locales),
  PSTipTapEditorKeysTmxTest pins, tiptapI18n TIPTIP_KEYS, 4 Vitest suites/corpus,
  2 Playwright specs, product-docs cell, issue-7448 review + live-proof PNG

## Evidence check (C1–C3/C5)

- modules_built: [WebUI, perc-i18n] — present
- build_evidence: WebUI BUILD SUCCESS (Java 84 + full Vitest 10428 passed),
  `tsc --noEmit` clean; perc-i18n BUILD SUCCESS (82 tests, new-keys test 5/5) — present
- downstream_checked: none (TS-only schema addition + additive TMX; no
  final/sealed/public Java API touched) — acceptable
- product-docs checkbox: checked (content-explorer.md TipTap cell: dialog,
  `<caption>` first-child placement, empty-removes, PUT + zero-drift proof) — present
- C5 live proof: H2 QA cell healthy before/after `qa-deploy-webui`; caption spec
  1/1 (add -> edit -> PUT `<caption>` first-child -> reload zero-drift ->
  empty-apply removal) + regression 1/1 + 10/10; zero console/page errors;
  zero non-INFO ERROR/FATAL; screenshot attached — present
- Conclusion: evidence complete.

## Static gate (from PR body, sanitized)

Machine analysis: 0 findings, 0 blocking bugs. Recommendation: approve.

### Codex review

Final pass: no actionable regressions (78 focused caption/toolbar/table-paste
tests + tsc clean). History: first Codex pass caught a real in-diff [P1]
(caption-as-child breaks `TableMap` with `RangeError` on structure commands)
plus two [P2]s — redesigned to attribute storage + caption view, re-reviewed;
second-pass [P2] (editable-but-unsaved live caption text) fixed with
`contenteditable="false"`. The hard-gate loop worked as designed.

## Independent pass (this review)

Diff read in full (1651 lines). Verified:

- Attribute-not-child design is correct: `TableMap` counts children as rows and
  the stock renderer wraps children in `<tbody>`; the plain-text `caption`
  attribute keeps the row model untouched. parseHTML detaches the first direct
  `<caption>` (transient parse input — side-effect free) and normalizes marks
  to text (TinyMCE parity); renderHTML strips the attr from table attributes
  (no invalid `caption="..."` DOM attr) and splices `<caption>` ahead of
  `<tbody>`.
- Commands: empty-value-removes parity with the link dialog; `can()` path
  correct (non-empty probe inside tables; `removeCaption` returns false with
  no caption so `deleteTableCaption` reports false); toolbar button disabled
  outside tables via `canRun(... setTableCaption("caption") ...)`; null guard
  on open; focus-in + select-on-edit + Escape-refocus dialog contract.
- View: caption element is view-only (`contenteditable="false"`, outside the
  row-body content root so it never persists); recreation via stock
  `sameMarkup` on markup change — no stale-caption path.
- Word paste: top-level captions merge to a single leading `<caption>` (schema
  accepts first-child only); nested-table captions hoist to a paragraph so the
  `[Nested table]` flattening cannot drop them; whitespace-only captions drop.
- XSS: view uses `textContent`; serialization goes through ProseMirror
  `DOMOutputSpec` text escaping. No injection surface.
- i18n: 5 keys in messages.ts + all 22 TMX locales + test pins + TIPTAP_KEYS —
  full closure, no nightly-refresh gap for this slice.
- Change-class closure complete: schema + toolbar + paste + messages + TMX +
  pins + 4 Vitest suites + Playwright caption spec + regression specs +
  product-docs. Epic #5622 stays open with #7449/#7450 backlog — documented.
- Copyright headers: new TS file carries 2026 Intersoft + Apache block. Correct.
- No path/file-IO, no secrets, no rule files.

Non-blocking suggestion (not a gate item): `takeCaptionElement` (parse path)
stores raw text while the dialog and paste paths trim — a whitespace-only
`<caption>` arriving via stored/legacy HTML would render an empty caption
element instead of being treated as absent. Cosmetic only; no crash, no data
loss, no TableMap risk. May be polished in a follow-on; no issue filed.

Findings: no bugs. One suggestion (above). No nits worth recording.

Preexisting/complexity in touched files: none observed; open-residual dedupe
shows no issue naming these files. Residuals filed: none.

## Verdict

**LGTM — approve. May merge once checks are green.**

> Co-Authored by OpenCode 2.4.2 using muse-spark-1.3-contributor with agent night-issue-prs.
