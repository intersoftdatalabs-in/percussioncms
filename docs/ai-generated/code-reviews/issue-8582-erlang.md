# Erlang review: issue #8582 sitemanage `paths.hardcoded_sep`

**Date:** 2026-12-19
**Branch:** `fix/issue-8582-sitemanage-hardcoded-sep`
**Base:** `origin/main` (`d7303357f9`)
**Reviewer persona:** Erlang (pre-commit gate, `mkd-code-review 0.4.0`, pack `percussion`, machine-only — Ollama not used)
**Recommendation:** approve
**Gate:** 0 blocking bugs; May commit/push: **yes**

## Adjudication (2/2 residual rows — issue #8582)

Both preexisting rows from PR #8580 are in-diff again because the file
`projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java`
is touched by this slice. Neither is an OS filesystem path:

| Row (post-edit line) | Sink | Classification | Disposition |
|---|---|---|---|
| `SearchAdaptor.java:635` (orig 632) | `p = "/" + p;` in `normalizeFolderPath` | Verified false positive — CMS logical repository folder path (`//Sites/...` prefix required by `getIdByPath`), not an OS path | Inline `// mkd-code-review[paths.hardcoded_sep]` marker citing issue #8582 + precedent #5978/#6145; behavior unchanged |
| `SearchAdaptor.java:642` (orig 637) | `return "/" + p;` in `normalizeFolderPath` | Verified false positive — `//` repository-root prefix for CMS logical folder path, not an OS path | Inline `// mkd-code-review[paths.hardcoded_sep]` marker citing issue #8582 + precedent #5978/#6145; behavior unchanged |

No `// codeql[...]` suppression was added (mkd-code-review markers only; no
`suppressions.md` row required).

Guard test added: `SearchAdaptorExecuteTest.normalizationSourceKeepsHardcodedSepAdjudicationMarkers`
pins both in-source markers adjacent to their logical-path sinks so a later
"portability" rewrite cannot strip them. Existing behavioral coverage of
`normalizeFolderPath` (`normalizeFolderPath_convertsExplorerSlashAndDropsRoot`)
still passes unchanged.

## Quantified acceptance

- Residual rows adjudicated: **2 / 2** (`0` remaining active rows).
- `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`:
  in-diff findings **0 active** (2 suppressed), blocking bugs **0**, recommendation **approve**.
- C1 build: `cd projects/sitemanage && ../../mvnw package -Dtest='SearchAdaptor*Test,DesignGapsListDedupTest' -Dsurefire.failIfNoSpecifiedTests=false`
  → **BUILD SUCCESS**, **Tests run: 108, Failures: 0, Errors: 0, Skipped: 0**.

## Machine review (sanitized `mkd-code-review` output)

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java:635` -- *Justification*: : adjudicated intentional (issue #8582, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java:642` -- *Justification*: : adjudicated intentional (issue #8582, same as (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

`agy --mode plan --model gemini-pro-orchestrator-neon` unavailable: HTTP 429
`RESOURCE_EXHAUSTED` (individual quota reached, resets in 8h). Fell back to
`codex review --base origin/main -c model_reasoning_effort=medium` per §6a.

### Codex review

The changes add justified logical-path suppression comments and a regression
test without altering production behavior. No actionable correctness issues
were identified; tests were not run.
