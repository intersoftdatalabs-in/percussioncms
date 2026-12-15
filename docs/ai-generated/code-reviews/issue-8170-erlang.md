# Erlang review — issue #8170 (Choice-catalog & multi-value field controls)

Scope: branch `fix/issue-8170-choice-catalog-multi-value-controls` vs `origin/main`
(16 product files: backend mapper + tests, controlKinds, choiceField, 2 widgets,
EditorHost, messages, CSS, 5 test files, Playwright spec, product-docs).

## Static gate (`mkd-code-review --machine-only`, no Ollama per operator direction)

- Round 1 (pre-fix diff): **0 in-diff findings, gate approve** (4 suppressed preexisting).
- Round 2 (post round-1 fixes): **0 in-diff findings, gate approve**.
- Round 3 (final diff incl. round-2 fixes): **0 in-diff findings, gate
  approve, may commit/push**.

```
## Summary
Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s).
- In-diff: 0 finding(s); preexisting: 4
## Gate
- Blocking bugs: 0
- May commit/push: yes
```

## LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 (pre-fix code) returned 3 [BLOCK] + 3 [NON-BLOCKING]; all fixed:

1. **[BLOCK] Multi-line scalar corruption on save** — `applyUpdates` split any
   value containing `\n` into a `List`. Verified against `PSContentItemDao`
   / `PSItemField`: single-value slots clear per `addValue`, so this would
   have destroyed long-text/HTML fields. Fixed: split only when the stored
   shape is a `Collection`; multi-line scalars keep the `String` store
   (regression test added asserting `"line one\nline two"` survives).
2. **[BLOCK] Missing 400/403 save-failure mapping** — docs promised the
   mapping but `SAVE_FAILURE_KIND_RULES` had no choice entry. Fixed: rule
   for `["singlechoice", "multichoice"]` + `CHOICE_BAD_REQUEST` /
   `CHOICE_FORBIDDEN` keys + host 400-mapping test.
3. **[BLOCK] `nullEntry` handling** — injecting `{value:""}` duplicated the
   empty select option and made a self-clearing multi checkbox. Fixed:
   `choiceOptionsForCatalog` excludes the null entry (widgets own the empty
   choice) + test.
4. NON-BLOCKING: unused `useMemo` import removed; radio variant renders the
   outside-catalog draft; `choiceChoicesRef` cleared on content-type change;
   redundant `sys_listboxsingle` condition dropped.

Round 2 (post-fix code) returned 1 [BLOCK] + 3 [NON-BLOCKING]; all fixed:

1. **[BLOCK] Nested labels / unnamed groups** — the row `<label>` wrapper
   wrapped per-option inner `<label>`s for radio/checkbox rows (invalid HTML,
   outer-label clicks toggle the first input, groups unnamed). Fixed:
   grouped rows render a `<div>` wrapper with the label text as the group's
   `aria-labelledby` target (`editorFieldLabelId`); fallback/loading
   controls in grouped rows carry the same `aria-labelledby`; single-control
   rows keep the implicit label. Form-scope a11y gates (Vitest + Playwright)
   verify the final DOM.
2. NON-BLOCKING: multi drafts deduped (React key safety); clear buttons
   suppressed until the catalog loads; redundant condition removed.

Codex fallback was not needed (agy available both rounds).
