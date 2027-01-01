# Pre-push local code review — issue #9845

## Erlang static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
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

- File: WebUI/src/main/ts/assembly/RichTextToolbar.tsx:137 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `describeFormatButton` cognitive=3 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Codex rounds 1–3 raised six real in-diff [P2] findings, all fixed with behavioral tests before this report:

1. (r1) Block inserts nested inside the caret paragraph — fixed by splitting the leaf format block (attributes cloned, empty halves pruned).
2. (r1) Index-based column edits corrupting merged-cell tables — fixed by refusing structural edits on merged-cell tables.
3. (r2) Cross-cell selections collapsing into TR on deleteContents — fixed by refusing block inserts for cross-cell/table-structure-anchored selections before any deletion.
4. (r2) rowspan="0" treated as unmerged — fixed: rowspan 0 counts as merged.
5. (r3) Paragraph-hosted fields losing inserted blocks on reparse — fixed by refusing block inserts into phrasing-only hosts.
6. (r3) Column edits desyncing <colgroup> definitions — fixed by refusing column edits on colgroup tables (row edits still allowed).

Codex round 4 was quota-limited ("You've hit your usage limit... try again at 11:51 AM"), so the LLM gate fell back to agy (gemini-helium-low), plan mode, on the reviewed tip:

### LLM review (agy / gemini-helium-low)

no actionable regressions

Checked the diff across all 10 changed files (`git diff origin/main...HEAD`):
- **Commands (`WebUI/src/main/ts/assembly/richTextCommands.ts`)**: DOM-only node construction with `sanitizeRichDom()` after every mutation, safe ancestor walks (`ancestorTableOf`, `ownTableRows`, `caretTableContext`), guards for phrasing-only hosts (`targetCannotHostBlockInsert`), cross-cell/table-structure selections (`selectionCannotHostBlockInsert`), merged cells (`tableHasMergedCells`), and column definitions (`tableHasColumnDefinitions`).
- **Toolbar & i18n (`WebUI/src/main/ts/assembly/RichTextToolbar.tsx`, `messages.ts`, `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx`)**: Extended inline toggles (`S`/`SUB`/`SUP`), horizontal rule, and table insert/edit buttons are wired with `disabled: !state.inTable`, guarded `applied(region)` calls, and matching TMX entries.
- **Tests & Docs (`RichTextToolbar.test.tsx`, `richTextCommands.test.ts`, `PSAssemblyRichTextTableKeysTmxTest.java`, `PSAssemblyAuthMessagesTmxParityTest.java`, `assembly-richtext-toolbar.spec.js`, `product-docs/8.2/admin/active-assembly.md`)**: Unit, TMX parity, Playwright E2E, and product docs companions are all present.

Post-review Playwright fix (C5 run 1): the grown toolbar wrapped to three rows and Playwright's scroll-into-view put Unlink's click point under Clear formatting (preexisting #9665 leg timed out). Fixed product-side with a single-row horizontally scrollable toolbar strip (AssemblyHost.module.css); C5 run 2 then passed 11/11. Erlang static gate re-run on the final tip: approve, 0 in-diff findings (above).
