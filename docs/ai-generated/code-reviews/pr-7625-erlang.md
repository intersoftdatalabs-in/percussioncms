# Erlang review — PR #7625 (fix/issue-7624-journey-d-500-vs-400)

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7625
- Issue: #7624 (Journey D save rejects with empty HTTP 500 instead of HTTP 400)
- Persona: erlang 0.1.1 (`~/.local/share/mkd/agents/erlang`)
- Reviewer: independent Erlang session (did NOT author the change)
- Static gate: `mkd-code-review analyze --pack percussion --format markdown
  --gate advisory --git-base origin/main --machine-only` (no Ollama, no
  provider keys; LLM stage skipped by operator direction — not a merge block
  with 0 in-diff machine findings)
- Codex review: `codex review --base origin/main
  -c model_reasoning_effort=medium` (Codex v0.172.0, read-only)
- Verdict: **LGTM / approve** — 0 in-diff bugs, 0 in-diff Codex P0/P1

## Summary

Machine analysis found **6** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 6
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

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2356` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2494` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2503` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2496` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2505` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2514` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)

</details>

### Codex review

Codex (v0.172.0, `codex review --base origin/main`, reasoning effort
medium) verdict: **no actionable defects in the diff; static analysis
found no new issues — zero in-diff P0/P1.** Codex noted its own sandbox
could not execute the focused tests (Mockito Byte Buddy agent would not
attach inside its sandbox); that is a limitation of Codex's cell, not a
finding against the diff — the PR body carries real build evidence
(FULL `projects/sitemanage` suite: 4585 tests, 0 failures).

Raw Codex stdout (sanitized):

> No actionable defects were identified in the diff. Static analysis
> found no new issues. Focused tests could not execute because Mockito's
> Byte Buddy agent failed to attach to the JVM, limiting runtime
> verification.

### Independent reviewer notes (Erlang, diff read)

Change: `PSItemService.fieldRuleRejection` now also maps a buried
`PSEvaluationException` / `PSConversionException` (rule-UDF evaluation
failure, e.g. bare `ext:` arity mismatch) to HTTP 400, reusing the same
chain walk (`enqueueNestedFailures`, cycle-guarded) as the #7612
`PSFieldValidationException` mapping. Persistence semantics unchanged
(legacy save throws before commit either way).

- **Tests (blocking gate):** satisfied — two new behavioral tests cover
  both chain shapes (`PSEvaluationException → RuntimeException →
  PSErrorException → PSErrorResultsException → SaveException`, and raw
  `PSConversionException → SaveException`), asserting 400 status, field
  naming, and evaluation detail. Pre-existing non-rule-failure test
  retained (internal-error surface unchanged).
- **Change-class closure:** complete — production mapping + unit tests +
  Journey D spec stale-comment refresh + `product-docs/8.2/admin/
  developer-content-types.md` paragraph. No WebUI src change, no REST
  adaptor interface change (internal `WebApplicationException` mapping
  CXF passes through), so no further companions owed.
- **Cross-platform:** no new file I/O or path logic in this diff.
- **Nits (non-blocking, not filed):**
  - `PSItemServiceSaveEditorFieldsTest.java` has a duplicate
    `import com.percussion.share.dao.impl.PSLegacyExceptionUtils;`
    (lines ~59 and ~61). Legal Java, build-clean — remove on next touch.
  - Same file: the `nonRuleSaveFailureKeepsItemServiceException`
    signature line absorbed the following `when(...)` onto one line.
    Compiles, formatting-only.
- **Residuals:** none to file. The 6 preexisting `paths.hardcoded_sep`
  rows in the touched file are inline-suppressed and adjudicated
  intentional (issue #7615, PR #7618) — not re-filed.

Recommendation: **approve**. Dual-model approval holds (Erlang LGTM +
Codex zero in-diff P0/P1); with green checks this authorizes
squash-merge.
