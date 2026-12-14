# Pre-push local code review — issue #8208

Static gate: mkd-code-review --machine-only (advisory). LLM: agy plan review.
Re-run on merged tip (merge of origin/main e08228fa55 into fix/issue-8208-audit-log-export, commit 25764d3cc1).

## mkd-code-review (machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (12 files; verified `tsc --noEmit` clean, Vitest 33/33 passing in `WebUI`, `CmsUi.tmx` valid XML, and contract alignment with `AuditLogResource#exportEntries` / `SystemAuditLogExport`).

**No `[BLOCK]` findings** — no actionable regressions. Change-class companions (API client, React UI, `messages.ts` + `CmsUi.tmx`, Vitest unit tests, Playwright spec, and `product-docs/8.2/admin/index.md`) are all present and consistent.

### Findings

- **[NON-BLOCKING]** [SecurityAuditLogViewer.tsx:350-352](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c1/WebUI/src/main/ts/admin/tools/SecurityAuditLogViewer.tsx#L350-L352) — `finally { setExporting(null); }` is not guarded by `if (mountedRef.current)` like `loadPage` at line 246 (safe no-op in React 19, consistency nit only).
- **[NON-BLOCKING]** [SecurityAuditLogViewer.test.tsx:306-331](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c1/WebUI/src/test/ts/admin/SecurityAuditLogViewer.test.tsx#L306-L331) — The test `"export 403 surfaces a permission error without download (#8208)"` asserts the error banner text but does not explicitly assert `expect(auditApi.downloadAuditLogExport).not.toHaveBeenCalled()`.
