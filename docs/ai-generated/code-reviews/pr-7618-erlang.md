# Erlang independent review — PR #7618

- PR: intersoftdatalabs-in/percussioncms#7618 (`fix/issue-7615-psitemservice-paths` → `main`)
- Head: `6b9cb2290e`
- Issue: #7615 (p7 debt — `paths.hardcoded_sep` adjudication in `PSItemService.java`)
- Reviewer: Erlang (independent of Work implementer; no fixes authored here)
- Persona: erlang 0.1.1 · Engine: `mkd-code-review` (percussion pack, machine-only, advisory gate)
- Verdict: **LGTM / approve** — 0 in-diff blocking bugs; Codex zero in-diff P0/P1.

## Summary

Machine analysis found **8** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 6 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2276 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `copyFolder` cognitive=42 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2186 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getPageLinkItem` cognitive=18 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2215` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2353` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2355` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2362` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2364` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2373` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)

</details>

## Erlang adjudication (independent verification)

Diff is comment-only (14 insertions: 5 suppression comment blocks in
`PSItemService.java` + durable report `issue-7615-erlang.md`). Zero
runtime-behavior impact; no signature change (C2 re-verified: no API shape
touched, `downstream_checked: none` accepted).

Suppression verification (all 6 in-diff rows, correct rule id
`paths.hardcoded_sep`, rationale matches code, issue #7615 cited):

| Sink (pre-suppression line) | Verdict |
|---|---|
| `pagePath = paths.get(0) + "/" + owner.getName()` | FP confirmed. `folderHelper.findPaths()` returns `item.getFolderPaths()` — CMS logical folder paths; `PSFolderPathUtils.PATH_SEPARATOR = "/"` (`system/business/.../PSFolderPathUtils.java:59`), `/`-separated on every OS by design. `Path.resolve` would be wrong here. |
| 2x `<form name=\"...\">` in `StringUtils.replaceOnce` | FP confirmed. Flagged backslash is the Java `\"` escape producing HTML attribute quotes, not a path separator. No `File`/`Path` use nearby. |
| 2x `<input value=\"...\">` in `StringUtils.replaceOnce` | FP confirmed — same escape-literal class as above. |
| `{"name\":\"...\"}` formData `replaceOnce` | FP confirmed. `\"` escapes produce JSON quotes, not path separators. |
| `{jQuery('#" + sumName` (unsuppressed) | Correctly unsuppressed — contains no `/` or `\`; not flagged. |

Cross-platform checklist (hard gate): no new filesystem path construction,
no separator literals introduced, no OS-specific assumptions; suppressions
preserve `/` for logical paths (correct — `File.separator` would corrupt
them on Windows). Pass.

Change-class closure: comment-only suppression slice — no production
companions, no test companions required (no behavior to pin beyond the
existing suite, which is green per build evidence: sitemanage clean install,
4582 tests, 0 failures). Product docs N/A (no operator-visible surface).

Non-blocking notes (suggestions, not gate blockers):

- Precedent family (`#5898/#5910/#5927`, `mkd-6325`/`mkd-6358`/`mkd-6359`/
  `mkd-6729`/`mkd-6730`) is not named in the inline comments, and no
  `mkd-7615` ledger row was added to
  `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md`. The repo
  contract for `// mkd-code-review` markers (issue citation + Erlang
  report + PR-body record) is satisfied; the ledger row is established
  practice for this FP family. Recommend a fast follow-up adding it.
- Preexisting rows in the PR-touched file residualized by this review:
  #7620 (`copyFolder` cognitive 42, p7), #7621 (`getPageLinkItem`
  cognitive 18, p8). `saveEditorFields` complexity remains with sibling
  residual #7616.

## Pre-push local code review

Sanitized CLI markdown above (home-directory paths, provider key names,
and route ids redacted via `scripts/sanitize-erlang-review.py`; `--check`
passes). Pasted into the PR body `## Pre-push local code review` section.

### Codex review

The changes add explanatory suppression comments and a durable review report without modifying executable code. The suppressions correctly distinguish CMS logical paths and escaped HTML/JSON quotes from filesystem paths; no actionable defects were found.

Codex verdict: zero in-diff P0/P1 — Codex approval recorded. (Prior
implementer-run P2 for the durable-report record is satisfied by the
in-PR `docs/ai-generated/code-reviews/issue-7615-erlang.md`; this
independent run finds no actionable regressions.)
