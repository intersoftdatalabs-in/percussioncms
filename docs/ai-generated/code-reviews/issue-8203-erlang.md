# Pre-push local code review — issue #8203

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (working tree at review time)
- Files: 6 analyzed + untracked Playwright spec
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

Two `agy` plan-mode passes ran on the working-tree diff.

### Pass 1 (pre-fix)

1. **[BLOCK] (spec)** — unawaited `evaluate` + `<input>`/`<select>` race on the
   shared `tiptap-perc-variable-name-text` test id.
   **Mitigation:** spec now locates `select[data-testid=...]` and asserts the
   two REST options before interacting; committed in the Playwright spec.
2. **[BLOCK] (product)** — failed second content pick left stale `managed`
   while clearing `templates`, silently dropping the variant id on Apply.
   **Mitigation:** `pickContent` now commits pick state only after the preview
   resolves and template choices only after the list loads (commit
   `fix/issue-8203-...`); covered by Vitest template-list-failure case.
3. **[NON-BLOCKING]** duplicate template ids → dedupe by id in
   `collectTemplateChoices` (done).
4. **[NON-BLOCKING]** wrong endpoint in a comment (`/services/metadata/...`)
   → corrected to `/services/metadatamanagement/metadata/...` (done).
5. **[NON-BLOCKING]** suggested extra unit cases (template-list error, manual
   path edit clearing) → both added as Vitest cases (done).

### Pass 2 (post-fix)

1. **[BLOCK] (product)** — async race: manual path edit while `loadTemplates`
   is in flight commits `templateId` with `managed == null`, writing an
   orphaned `sys_dependentvariantid`; an in-flight preview could also
   overwrite a manual path edit.
   **Mitigation:** monotonic `pickGen` generation guard (incremented on manual
   path edit; stale completions discarded at every await boundary, loading
   flags only cleared by the current generation) + `dependentVariantId` gated
   on `managed`; new Vitest race case
   ("drops a stale template list when the path is edited mid-load") proves the
   stale list is discarded and no ids leak. Static gate re-run clean.
2. **[NON-BLOCKING]** prototype-key lookup on the variable table → guarded
   with `Object.prototype.hasOwnProperty.call` in Apply (done).
3. **[NON-BLOCKING]** case-sensitive URL template-id param read → normalized
   case-insensitive query scan (done).

No unresolved in-diff BLOCKs remain. Playwright quirk (not a product defect):
`selectOption` on `<option>` nodes inside the host's wrapping
`label[editor-field-row-text]` is mis-retargeted by Playwright's
`follow-label` logic to the label's first control and reports "not enabled"
forever; the spec sets the value + dispatches bubbled `input`/`change`
(the same events a native dropdown pick produces) with an explanatory comment.
