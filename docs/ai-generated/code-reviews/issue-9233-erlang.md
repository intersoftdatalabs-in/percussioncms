# Pre-push local code review — issue #9233

Behavior-preserving extraction of the `handleRestoreOpen` revision-summary
selection logic in `EditorHost.tsx` into the pure `restoreOpenSelection`
helper in `editorRevisions.ts`.

## Complexity evidence (the rule that flagged #9233)

`mkd-code-review analyze --pack percussion --format markdown --gate advisory
--machine-only WebUI/src/main/ts/editor/EditorHost.tsx` (file-scoped,
`complexity.cognitive` / arborist-metrics):

- Before this change: 1 finding — `EditorHost.tsx:7684`, function
  `setCompareLeft` cognitive=25 (max 20), cyclomatic=18 (max 20).
- After this change (same command over `EditorHost.tsx` +
  `editorRevisions.ts`): 0 findings.

## Pre-push local code review

### Erlang static gate (mkd-code-review, diff-scoped)

Command: `mkd-code-review analyze --pack percussion --format markdown
--gate advisory --git-base origin/main --machine-only` (no Ollama; LLM
stage skipped by `--machine-only`).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

`codex review` was unavailable (usage limit: "You've hit your usage limit …
try again at 7:57 PM"), so the documented `agy --mode plan
--model gemini-helium-low` fallback ran against `git diff origin/main...HEAD`.
Output sanitized with `scripts/sanitize-erlang-review.py`:

no actionable regressions

Reviewed `git diff origin/main...HEAD` (`09f5950bd8`, 3 files changed):

- [EditorHost.tsx](WebUI/src/main/ts/editor/EditorHost.tsx#L7673-L7678): Behavior-preserving replacement with `restoreOpenSelection(summary)`.
- [editorRevisions.ts](WebUI/src/main/ts/editor/editorRevisions.ts#L126-L159): Matches the previous branching for empty `summary.revisions`, `ids.length === 0`, `ids.length === 1`, and `ids.length >= 2`, including sorting and finite filtering.
- [editorRevisions.test.ts](WebUI/src/test/ts/editor/editorRevisions.test.ts#L150-L209): Covers multi-revision sorting, single revision, mixed finite/`NaN` ids, non-finite-only (`Infinity`), and empty summary clearing `restorable`.

**[NON-BLOCKING]**
- [editorRevisions.ts](WebUI/src/main/ts/editor/editorRevisions.ts#L118-L124): JSDoc uses Javadoc `<p>...</p>` tags instead of plain Markdown paragraphs.

The JSDoc `<p>` style matches every peer helper in `editorRevisions.ts`;
kept intentionally.
