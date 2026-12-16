# Issue #8330 — Pre-push local code review

Branch: `fix/issue-8330-archive-location-portable-path`
Base: `origin/main`

## Static review (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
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

Reviewed `git diff origin/main...HEAD` (commit `6573eb9be0`) against repo `AGENTS.md` and `system/AGENTS.md`, and verified [PSRxPublisherServiceArchiveLocationTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-g0655/system/src/test/java/com/percussion/rx/publisher/impl/PSRxPublisherServiceArchiveLocationTest.java) compiles and passes (`8/8` tests).

**Verdict:** no actionable regressions (no `[BLOCK]` findings).

### Findings

- `[NON-BLOCKING]` [PSRxPublisherServiceArchiveLocationTest.java:38-39](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-g0655/system/src/test/java/com/percussion/rx/publisher/impl/PSRxPublisherServiceArchiveLocationTest.java#L38-L39): `RX_ROOT` is constructed via `Path.of(System.getProperty("java.io.tmpdir"), "rxroot")` without `.toAbsolutePath()`. On standard JVMs `java.io.tmpdir` is already absolute, so this passes everywhere today, but appending `.toAbsolutePath().normalize()` on `RX_ROOT` would make the expected paths resilient even if a runner sets a relative `-Djava.io.tmpdir`.

### Verified checks
- **Portability & contract**: Both `getArchiveLocation()` and `getDefaultArchiveLocation()` in [PSRxPublisherService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-g0655/system/business/src/com/percussion/rx/publisher/impl/PSRxPublisherService.java#L856-L913) delegate to `resolveArchivePath`, keeping `defaultDir.equals(archiveDir)` in `archivePubLog()` consistent, removing hardcoded `'/'` joins and `replace('\\', '/')`. No other callers depend on forward-slash normalization.
- **Tests**: Covers relative, absolute, trailing-separator/dot-segment, relative `rxDir`, platform-separator, default, and `server.properties` caching/fallback paths using portable `Path`/`File.separator` assertions.
- **Gates**: New test file carries the 2026 Intersoft Data Labs Apache 2.0 header; internal portability refactor requires no `product-docs/` update.

### Resolution

The single `[BLOCK]` from the first LLM pass (relative `rxDir` losing the
`.getAbsolutePath()` guarantee) was fixed in `resolveArchivePath` with
`toAbsolutePath()` and covered by `relativeRxRootIsMadeAbsolute()`; the
re-run above is clean. The remaining `[NON-BLOCKING]` note is left as-is:
`java.io.tmpdir` is absolute on supported JVMs.
