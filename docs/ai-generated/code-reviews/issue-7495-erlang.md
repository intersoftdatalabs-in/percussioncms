## Summary

Machine analysis found **9** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 25 analyzed
- In-diff: 7 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:1343 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveHttpTank` cognitive=18 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:651 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putHttpBackendTank` cognitive=27 (max 15), cyclomatic=26 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:798 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putDatasourceBackend` cognitive=21 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:306 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyHeaders` cognitive=16 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpHeaders.java:111 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `normalizeParams` cognitive=16 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpResponsePath.java:84 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `select` cognitive=19 (max 15), cyclomatic=13 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpUrl.java:161 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toRequestUri` cognitive=24 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:643` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1314` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### Codex review

The new trace-link builder generates incorrect URLs for supported application names containing URI-special characters. Those applications can execute successfully but their response viewer's Trace link does not reach the trace endpoint.

Review comment:

- [P2] Encode the application name in the trace URI — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:626-627
  For an application named `catalog#v2`, which passes both application-name validators, this concatenation produces `pipelines/catalog#v2/lastTrace`. The browser interprets everything after `#` as a fragment and requests the catalog-detail endpoint instead of the trace endpoint. Names containing spaces also trigger the relative-link fallback, resolving against the SPA rather than the services base. Percent-encode the application name as a single URI path segment before resolving the link.

**Disposition (all Codex rounds addressed on this branch):**
- Round 1-2 [P1] (TOCTOU snapshot gate; trace-auth) — fixed: load-once snapshot + admin-only trace embed, with tests.
- Round 3 [P2] (double-encoding; Accept append; persist/execute rule agreement) — fixed: string-assembled URIs (wire-proven single encoding via getRawQuery), Accept replace semantics, one shared header-value definition, parser-delegated allow-list.
- Round 4 [P2] (trace-URI encoding for special app names) — fixed: path-segment encoding with test.
