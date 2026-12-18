# Pre-push local code review — issue #8398

## Static gate (mkd-code-review — pack percussion, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (21 files, 4 commits on `fix/issue-8398-ppkg-upload-inspect-export`) against `AGENTS.md` and `WebUI/AGENTS.md` (security, cross-platform file I/O, copyright headers, i18n/TMX parity, unit & Playwright tests, and `product-docs`).

No `[BLOCK]` findings.

### Findings

- **[NON-BLOCKING]** [WebUI/src/main/ts/api/packages.ts:285-291](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-b/WebUI/src/main/ts/api/packages.ts#L285-L291), [WebUI/src/main/ts/api/packages.ts:375-386](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-b/WebUI/src/main/ts/api/packages.ts#L375-L386): Unlike `uploadAndInstallPackage` (lines 323–333), `fetchPackageElements` and `exportPackageArchive` do not unwrap `PSPkgUiResponse` (`{"Response": {"type": "FAILURE", "message": "..."}}`) on non-2xx responses. Because `extractRestErrorMessage` in [WebUI/src/main/ts/api/client.ts:136](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-b/WebUI/src/main/ts/api/client.ts#L136) only unwraps `Error`/`RestError` keys, server detail messages from `PSPackageService.failureResponse` (e.g., missing config file or package not found) will fall back to generic `formatApiError` HTTP status text in the Elements dialog and Export error banner.
- **[NON-BLOCKING]** [deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageService.java:632-648](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-b/deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageService.java#L632-L648): `packageInstaller` and `packageExporter` are lazily initialized without `volatile`/synchronization on the singleton `@Service("packageService")` bean. Benign under the JMM because `PSPackageExport` only has `final` fields and `PSLocalDeployerClient` is stateless, though marking the fields `volatile` would avoid a data race under concurrent first requests.
- **[NON-BLOCKING]** [deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageExport.java:363-372](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-b/deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageExport.java#L363-L372): `isSafeNameSegment(descriptor.getName())` runs inside `ensureConfigFiles` after the `configTempDir == null` early return. Production always sets `configTempDir`, so this is only reachable via the package-private test constructor, but validating `descriptor.getName()` directly in `export()` would keep the invariant unconditional.

### Summary
No actionable regressions.
