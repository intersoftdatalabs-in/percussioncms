# Erlang review — PR #8509 (issue #8405 nested JSON / JSON Schema contract)

Fresh independent Erlang pass (cycle stonemonkey-20261218T122616Z, this-run; reviewer did not author the change). Static gate re-run from the PR head checkout: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (CLI 0.4.0, persona erlang 0.1.1), output sanitized via `scripts/sanitize-erlang-review.py`. LLM stage of the CLI skipped by design (`--machine-only`); independent LLM review via fresh `agy` (gemini-pro-orchestrator-neon, plan mode) below — 0 in-diff [BLOCK] findings. Dual-model approval condition for own-model merge: Erlang LGTM + agy 0-BLOCK + green checks (CI state recorded in the PR body section at merge time).

## Reviewer notes (manual diff read)

- Recommendation: **approve (LGTM)** — 0 blocking bugs in fresh static gate; agy fresh verdict 0 [BLOCK].
- Suppressions verified: every in-diff `// mkd-code-review[paths.hardcoded_sep]` cites issue #8405 and adjudicates JSON-pointer/JSON-text literals in tests (no OS path construction) — correct rule id, justification matches code reality.
- `jsonSchemaRef` guards verified in both layers: save-time `requireValidJsonSchemaRef` (rejects absolute/drive/UNC/backslash/`..`/scheme spellings, length-capped) and runtime `resolveJsonSchemaText` (lexical containment + `toRealPath` symlink containment + 256 KiB cap, fail-closed). Portable `java.nio.file.Path` throughout; no hardcoded OS separators in filesystem paths.
- `PSPipelineNestedJson`: bounded array indexes (MAX 999, overflow rejected via parse failure), legacy flat/`@`-attribute fallback preserved; behavioral tests cover projection/extraction/validator/runtime contract.
- C5 evidence: screenshot `docs/ai-generated/proofs/issue-8405-nested-json.png` is committed in this diff (1280x720 PNG) and linked absolutely in the PR body. Spec `developer-pipelines-nested-json.spec.js` is a single behavioral test asserting nested invoke output, fail-closed runtime rejection, malformed-schema HTTP 400, and in-spec console-clean. Tier note: the run provisioned a fresh H2 cell via qa-rebuild-chain and hot-deployed final jars — that is the Tier F shape (stronger than the claimed Tier L warm-cell reuse), so the evidence meets/exceeds the claimed tier; the tier label is a non-blocking misnomer, not a wrong-tier defect.
- Preexisting complexity rows in PR-touched files are recorded as residuals (WebUI/sitemanage appended to existing module residual issues; rest + system/services filed new batched issues) — see PR body. In-diff complexity suggestions are recorded in the machine report below and do not block.


## Pre-push local code review (machine report, sanitized)

## Summary

Machine analysis found **34** finding(s) (12 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- In-diff: 22 finding(s); preexisting: 12
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3394 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSavePageTank` cognitive=31 (max 15), cyclomatic=31 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:1098 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `if` cognitive=21 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2085 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putPageTank` cognitive=23 (max 15), cyclomatic=22 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2173 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `attachPageTank` cognitive=23 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/pipelines/PipelineOpenApiGenerator.java:65 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toSpec` cognitive=28 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/pipelines/PipelineOpenApiGenerator.java:301 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resourceRowSchema` cognitive=16 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:125 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `checkSchema` cognitive=23 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 8 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:185 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `forEachSubschema` cognitive=23 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 9 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:220 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validate` cognitive=30 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 10 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:275 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateCombinators` cognitive=26 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 11 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:437 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateArray` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 12 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:668 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `jsonEquals` cognitive=27 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 13 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineNestedJson.java:152 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putNested` cognitive=16 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 14 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineNestedJson.java:242 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `findNested` cognitive=29 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 15 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:353 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `execute` cognitive=30 (max 15), cyclomatic=25 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 16 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:522 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapRows` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 17 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:594 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `conditionContext` cognitive=22 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 18 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:652 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `lookupBackend` cognitive=18 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 19 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1218 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resolveKeyValue` cognitive=19 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 20 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2339 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `columnMappings` cognitive=19 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 21 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2509 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `findValue` cognitive=16 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 22 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2826 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyNestedDocumentProjection` cognitive=18 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (12)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1527` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2133` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/pipelines/PipelineSelectorPageDataTankJsonTest.java:80` -- *Justification*: : adjudicated FP (issue #8405) — JSON wire (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2624` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaContractRuntimeTest.java:57` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaContractRuntimeTest.java:60` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaContractRuntimeTest.java:63` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:148` -- *Justification*: : adjudicated FP (issue #8405) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:157` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:160` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:163` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:217` -- *Justification*: : adjudicated FP (issue #8405) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions (`0` `[BLOCK]` findings across the 28-file diff against `origin/main`).

### Minor observations

- **[NON-BLOCKING]** [PSPipelineJsonSchemaValidator.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-rereview-8509/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java#L148-L155) (`checkSchema`) / [PSPipelineJsonSchemaValidator.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-rereview-8509/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java#L517-L534) (`matchesType`): an empty `"type": []` array passes `checkSchema` and matches everything via `return types.isEmpty()`, whereas JSON Schema requires `type` arrays to be non-empty.
- **[NON-BLOCKING]** [PSPipelineRuntimeService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-rereview-8509/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L403-L419) (`execute`): `invalidateCacheForMutation` runs after `validateJsonSchemaResponse`. Current SQL and HTTP mutations do not populate `result.getRows()` and already validated the schema in `validateJsonSchemaRequest`, so this is benign today, though invalidating immediately after a successful mutation would stay safe if mutation responses ever carry rows or if a `jsonSchemaRef` file disappears mid-request.
