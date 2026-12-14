## Pre-push local code review — issue #8126

### mkd-code-review (Erlang pack, machine-only)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:1971 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveHttpTank` cognitive=24 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:774 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putHttpBackendTank` cognitive=25 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions**.

All changes are currently unstaged in the working tree (plus untracked [HttpMutationResult.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/model/HttpMutationResult.java)); `git diff origin/main...HEAD` is empty.

### Findings

- **[NON-BLOCKING]** [HttpMutationResult.java:65-67](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/model/HttpMutationResult.java#L65-L67): `setMethod(String)` stores the raw argument while the 5-arg constructor (`L47`) trims and upper-cases it (`method.trim().toUpperCase(Locale.ROOT)`). All current callers use the constructor, so there is no runtime impact.
- **[NON-BLOCKING]** [PipelinesAdaptor.java:848-863](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L848-L863): When an existing SQL `UPDATE` resource with a persisted `transactionMode` is converted to an HTTP write tank via `putHttpBackendTank`, `resource.getTransactionMode()` is left populated in the IR (even though `putTransactionMode` rejects HTTP-backed resources and `executeHttpMutation` always reports `transactionMode: "none"`).

### Checks & Gates Verified

- **Security / SSRF & suppression ledger**: `PSPipelineHttpAdapter.mutate` re-validates URLs (`PSPipelineHttpUrl.requireSafe`), headers/params (`PSPipelineHttpHeaders`), and write methods (`requireWriteMethod`), refuses 3xx redirects (`Redirect.NEVER` + explicit 3xx check), and caps response bodies (`MAX_BODY_BYTES`). Inline `// codeql[java/ssrf]` on [PSPipelineHttpAdapter.java:284](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java#L284) has a matching row in [suppressions.md:182](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md#L182).
- **Companions & gates**: Product docs updated ([developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/admin/developer-pipelines.md), stable `id` preserved), Playwright E2E companion added ([developer-pipelines-http-execute.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-pipelines-http-execute.spec.js)), and new file [HttpMutationResult.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/model/HttpMutationResult.java) carries the 2026 Intersoft Apache 2.0 header.
- **Tests run**:
  - `PSPipelineHttpAdapterTest`: 21 passed
  - `PipelinesAdaptorTest`: 178 passed
  - `WebUI` `PipelineDetailPanel.test.tsx`: 97 passed
