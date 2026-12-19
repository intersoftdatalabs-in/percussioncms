# Erlang review: issue #8583 system `paths.hardcoded_sep`

**Date:** 2026-12-19
**Branch:** `fix/issue-8583-system-hardcoded-sep`
**Base:** `origin/main` (`21868b9525`)
**Reviewer persona:** Erlang (pre-commit gate, `mkd-code-review`, pack `percussion`, machine-only — Ollama not used)
**Recommendation:** approve
**Gate:** 0 blocking bugs; May commit/push: **yes**

## Adjudication (6/6 residual rows — issue #8583)

All six preexisting rows from PR #8580 are in
`system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java`.
None is an OS filesystem path; no production behavior changes in this slice.

| Row (orig line) | Post-edit line | Sink | Classification | Disposition |
|---|---|---|---|---|
| 713 | 715 | `nodePath.insert(0, "/" + node.getName())` (root branch of `getNodePath`) | Verified FP — CMS hierarchy logical path segment; consumers (`findHierarchyNodes`) compare these paths in-memory with '/'-separated hierarchy paths | Inline `// mkd-code-review[paths.hardcoded_sep]` citing #8583, precedent #8582/#5978/#6145 |
| 718 | 721 | `nodePath.insert(0, "/" + node.getName())` (non-root branch) | Verified FP — same logical hierarchy path join as above | Inline marker citing #8583, precedent #8582/#5978/#6145 |
| 741 | 746 | `nodePath.insert(0, "/" + node.getName())` (orphan-parent branch) | Verified FP — same logical hierarchy path join as above | Inline marker citing #8583, precedent #8582/#5978/#6145 |
| 1759 | 1766 | `"Failed creating PSSearch with \"" + name + "\" and \"" + type` in `createSearch` | Verified FP — escaped double quotes in an exception message, not a separator (precedent #6730/#8445) | Inline marker citing #8583, precedent #6730/#8445 |
| 1760 | 1769 | `+ "\" type, due to exception: " + e` (continuation line) | Verified FP — escaped double quote in an exception message | Inline marker citing #8583, precedent #6730/#8445 |
| 1843 | 1854 | `"Failed to get next id for \"" + key + "\"` in `getNextId` | Verified FP — escaped double quotes in an exception message | Inline marker citing #8583, precedent #6730/#8445 |

No `// codeql[...]` suppression was added (mkd-code-review markers only; no
`suppressions.md` row required).

Guard tests added: `PSUiDesignWsHardcodedSepAdjudicationTest` pins (a) the
behavioral output of the private `getNodePath` — root `/slots`, child
`/slots/shared`, placeholder `/slots/shared/items`, never a backslash — driven
exactly as its production caller drives it, and (b) all six in-source markers
adjacent to their sinks (3 logical-path + 3 escaped-quote), so a portability
sweep cannot strip them.

Out-of-scope leftover discovered by the new test and filed separately as
#8590: `initializeHierarchyNodes()` compares the String `node.getType()` with
the `NodeType` enum (always false, maps stay empty) — preexisting defect,
not a separator row, behavior-changing to fix, hence residualized.

## Quantified acceptance

- Residual rows adjudicated: **6 / 6** (`0` remaining active rows); 0 genuine
  OS-path rows requiring an NIO fix.
- `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`:
  in-diff findings **0 active** (6 suppressed), blocking bugs **0**, recommendation **approve**.
- C1 build: `cd system && ../mvnw package -Dtest=PSUiDesignWsHardcodedSepAdjudicationTest,PSUiDesignWsHierarchyMapRebuildTest,PSUiDesignWsActionPersistTest,PSUiDesignWsChildRepairTest,PSUiDesignWsDisplayFormatPersistTest,PSUiDesignWsSaveRoutingTest,PSUiDesignWsSearchPersistTest,PSUiDesignWsViewPersistTest -Dsurefire.failIfNoSpecifiedTests=false`
  → **BUILD SUCCESS**, **Tests run: 64, Failures: 0, Errors: 0, Skipped: 0**.

## Machine review (sanitized `mkd-code-review` output)

## Summary

Machine analysis found **6** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 6 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java:715` -- *Justification*: : adjudicated intentional (issue #8583, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java:721` -- *Justification*: : adjudicated intentional (issue #8583, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java:746` -- *Justification*: : adjudicated intentional (issue #8583, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java:1766` -- *Justification*: : adjudicated FP (issue #8583, same as #6730/#8445) (via in_source_mkd)
- `paths.hardcoded_sep` on `system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java:1769` -- *Justification*: : adjudicated FP (issue #8583, same as #6730/#8445) (via in_source_mkd)
- `paths.hardcoded_sep` on `system/webservices/src/com/percussion/webservices/ui/impl/PSUiDesignWs.java:1854` -- *Justification*: : adjudicated FP (issue #8583, same as #6730/#8445) (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

`agy --mode plan --model gemini-pro-orchestrator-neon` unavailable: HTTP 429
`RESOURCE_EXHAUSTED` (individual quota reached). Fell back to
`codex review --base origin/main -c model_reasoning_effort=medium` per §6a.
No `[P0]`/`[P1]` (and no P2 correctness) findings — sanitized Codex stdout:

The production changes only add suppression comments, without changing runtime behavior. The new tests cover logical-path separators and suppression placement; existing test reports show both tests passing, though I did not rerun them.
