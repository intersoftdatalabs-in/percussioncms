# Pre-push local code review — issue #8208

Static gate: mkd-code-review --machine-only (advisory). LLM: agy plan review.

## mkd-code-review (machine-only)

## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 34 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:736 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleSaveFields` cognitive=64 (max 20), cyclomatic=59 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:1949 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveHttpTank` cognitive=24 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:774 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putHttpBackendTank` cognitive=27 (max 20), cyclomatic=26 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (agy / gemini-pro-orchestrator-neon)

Note: `git diff origin/main...HEAD` is currently empty (`HEAD` at `d9974d2b53` has no commits ahead of `origin/main`); the 10 modified files (plus untracked [issue-8208-audit-log-export.png](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/docs/ai-generated/proofs/issue-8208-audit-log-export.png)) are uncommitted in the working tree. Reviewing the working-tree `git diff` against repo `AGENTS.md` (with `WebUI` Vitest 33/33 passing and `tsc --noEmit` clean):

**No `[BLOCK]` findings** (contracts match `AuditLogResource` / `SystemAuditLogExport`, behavioral unit + Playwright tests and `product-docs/8.2/admin/index.md` + `CmsUi.tmx` companions are present and consistent).

### Findings

- **[NON-BLOCKING]** [auditLogApi.ts:426-432](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/WebUI/src/main/ts/api/auditlog/auditLogApi.ts#L426-L432) — `downloadAuditLogExport` unconditionally decodes `result.bytes` with `TextDecoder` and builds an `encodeURIComponent` `data:` URI even when `URL.createObjectURL` is available and immediately overwrites `href`. For large exports (up to the 10,000-row cap), this allocates a large throwaway string on every download; move the `TextDecoder` / `data:` URI construction into the `else` fallback branch.
- **[NON-BLOCKING]** [SecurityAuditLogViewer.tsx:318-352](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/WebUI/src/main/ts/admin/tools/SecurityAuditLogViewer.tsx#L318-L352) — Unlike `loadPage`, `onExport` does not check `mountedRef.current` after `await exportAuditLog(...)`, so an in-flight export that settles after navigating away will still invoke `downloadAuditLogExport(result)` and update state.
- **[NON-BLOCKING]** [auditLogApi.ts:335-341](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2/WebUI/src/main/ts/api/auditlog/auditLogApi.ts#L335-L341) — `buildAuditLogExportQueryString` checks `params.maxRows > 0` before flooring, so a fractional value in `(0, 1)` would emit `maxRows=0`. Floor first (`const floored = Math.floor(params.maxRows); if (floored > 0) ...`).
