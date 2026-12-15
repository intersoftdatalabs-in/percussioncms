# Erlang re-review (one retry) — PR #8304 at 97fcd0261a

Persona: erlang 0.1.1. Base: main. Head: 97fcd0261a7906aacb6baf78a1539abb39a9bfc2.

**Verdict: LGTM — approve.** All three prior BLOCKs from scratch/erlang-8304.json are
verified fixed in-diff; static gate 0 blocking bugs; fresh independent LLM review
(`agy` gemini-pro-orchestrator-neon) 0 in-diff [BLOCK]; all non-skipped PR checks green
(SKIPPED: H2 qa-up + Playwright live, Windows JDK 25).

## Prior BLOCK verification (dbcce5574f -> 97fcd0261a)

1. GET binary guard — `PSItemEditorFieldsMapper.java` `childCellString()` now returns
   null early when field meta `isBinary()` (mirrors PUT guard) and when the value is
   `instanceof PSBinaryValue`; `childCells()` omits nulls, so binary cells never emit
   `""`/Base64 into the text grid. Meta getter is documented non-null simple accessor
   (PSItemField.java:74); null-meta guarded.
2. Behavioral tests — `omitsBinaryMetaCells` (binary meta omitted, `getValue()` never
   touched) and `omitsBinaryValueCells` (exact-type PSBinaryValue mock omitted) in
   `PSItemEditorChildTablesTest`. Independently re-run: 14 tests, 0 failures.
3. Date/datetime child cells — `ChildTableWidget.tsx` date/datetime branch renders
   `toWidgetValue(kind, value)` and emits `fromWidgetValue(kind, ...)` on change,
   identical to scalar `DateFieldWidget.tsx`; grid model keeps CMS text end to end.
   New `ChildTableWidget.test.tsx` round-trips date + datetime (incl. time preserved
   as 2026-01-01T09:00, edits back with seconds). Independently re-run: 12/12 passed
   (ChildTableWidget + childTable).

Erlang-fix evidence at this head: sitemanage FULL standalone clean install BUILD
SUCCESS (5181 tests, 0 failures), WebUI Vitest + tsc clean (scratch/erlang-fix-8304.json).

## Non-blocking recorded

- 4 in-diff cognitive-complexity suggestions (childTable.ts:218/292,
  PSItemEditorFieldsMapper.java:434/498) — previously recorded every round, non-blocking.
- agy [NON-BLOCKING]: childTable.ts:400,422 comparator returns 1 not 0 on equal names;
  EditorHost.tsx childFieldSets not reset at load-effect start (mirrors preexisting
  schema handling).
- Preexisting suppressed `paths.hardcoded_sep` PSItemService.java:2488 (adjudicated #7615).

Residual #8306: its full scope (save-and-close, binary PUT wipe, GET binary guard +
test gap, date/datetime conversion) is implemented on this branch; closed via PR
evidence note at merge.

## Pre-push local code review (mkd-code-review machine-only)

## Summary

Machine analysis found **5** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
- In-diff: 4 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/editor/childTable.ts:218 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildChildTableRenderModels` cognitive=30 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/editor/childTable.ts:292 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `childTablesForEditorSave` cognitive=29 (max 20), cyclomatic=8 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemEditorFieldsMapper.java:434 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `rejectEmbeddedNulInChildTables` cognitive=25 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemEditorFieldsMapper.java:498 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyChildTable` cognitive=23 (max 20), cyclomatic=13 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2488` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** no actionable regressions (`0 [BLOCK]`, `2 [NON-BLOCKING]`).

### Findings

- **[NON-BLOCKING]** [childTable.ts:400](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/childTable.ts#L400) and [childTable.ts:422](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/childTable.ts#L422): `normalizeChildTables` and `normalizeChildDraft` sort tables with `(left, right) => (left.name < right.name ? -1 : 1)` instead of returning `0` on equal names (unlike `normalizeCells` at line 371). Harmless for distinct table names, but a strict three-way comparator is cleaner.
- **[NON-BLOCKING]** [EditorHost.tsx:2098-2195](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx#L2098-L2195): `childFieldSets` is not reset at the start of the `contentId` load effect (or when `fields.contentType` is blank), so switching items keeps the previous item's `childFieldSets` until `loadType` resolves. This mirrors the preexisting `schema` state handling.

### Summary of Checked Gates
- **Backend mapping & service** ([PSItemEditorFieldsMapper.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemEditorFieldsMapper.java), [PSItemService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java)): binary cells are omitted on GET and preserved on PUT; duplicate positive `rowId`s insert instead of aliasing; `IdentityHashMap` and reverse-order `moveToPosition` avoid `PSItemChildEntry.equals` aliasing on sequenced children; NUL/numeric/yes-no validation runs before save; scalar-only PUTs leave stored child tables untouched.
- **Frontend state & UI** ([EditorHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/EditorHost.tsx), [childTable.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/childTable.ts), [ChildTableWidget.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/widgets/ChildTableWidget.tsx), [itemFieldsApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/editor/itemFieldsApi.ts)): complex-child sets are excluded from `scalarSchema` without stripping nested simple-child fields; `childDraftIsDirty` and `syncChildDraft` are wired through load, save, save-and-close, revert, revision restore, preview confirm, `beforeunload`, and 409 retry; date/datetime cells round-trip through `toWidgetValue`/`fromWidgetValue`; table-scoped errors clear on edit/remove/move.
- **Tests, docs, & headers**: behavioral unit tests (Java mapper/service including real `PSItemChild`, Vitest, and Playwright E2E with a11y), `product-docs/8.2/` updates, and `2026 Intersoft Data Labs, Inc.` license headers are in place across all new files.

LLM review verdict: 0 in-diff [BLOCK] — dual-model precondition met.
