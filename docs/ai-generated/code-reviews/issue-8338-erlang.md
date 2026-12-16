# Pre-push code review - issue #8338

Branch: `fix/issue-8338-jexl-publish-context` (reviewed revision `bb59ab6ce0`).

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: system/services/src/com/percussion/services/assembly/impl/PSAssemblyService.java:2275 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getLandingPageLink` cognitive=39 (max 20), cyclomatic=26 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (`bb59ab6ce0`, 6 files) against repo `AGENTS.md` and `system/AGENTS.md`, and verified all 11 new unit tests pass (`./mvnw -pl system test -Dtest=PSAssemblyServiceLandingPageLinkTest,PSContentRepositoryCtypeSessionTest,PSServiceJexlEvaluatorBaseContextTest`).

No `[BLOCK]` findings (no actionable regressions).

### Findings

- `[NON-BLOCKING]` [PSContentRepository.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/system/services/src/com/percussion/services/contentmgr/impl/legacy/PSContentRepository.java#L1574-L1575) (`PSContentRepository.java:1574-1575`): `this.ctypeDataSource = null;` runs before `this.ctypeFactory = hibConfig.buildSessionFactory();`. A concurrent `getSession()` reading the old `ctypeFactory` during rebuild can repopulate `ctypeDataSource` before the new `ctypeFactory` is published. Harmless in practice because both factories copy from the same `sessionFactory` properties, but clearing `ctypeDataSource` after assigning `ctypeFactory` avoids the race.
- `[NON-BLOCKING]` [PSContentRepository.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/system/services/src/com/percussion/services/contentmgr/impl/legacy/PSContentRepository.java#L237) (`PSContentRepository.java:237`): `DataSourceUtils.getConnection(dataSource)` is called unconditionally without checking `TransactionSynchronizationManager.isSynchronizationActive()`. In normal operation `PSContentRepository` is `@Transactional(REQUIRED)` and `SpringSessionContext` only creates `LogicalConnectionProvidedImpl` sessions when synchronization is active, so the connection is transaction-managed; however, if a disconnected provided-connection session were ever bound without active synchronization, `DataSourceUtils.getConnection` would check out an unmanaged physical connection that `LogicalConnectionProvidedImpl` does not close.
- `[NON-BLOCKING]` [PSAssemblyServiceLandingPageLinkTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/system/src/test/java/com/percussion/services/assembly/impl/PSAssemblyServiceLandingPageLinkTest.java#L58-L67) (`PSAssemblyServiceLandingPageLinkTest.java:58-67`): `interfaceCallDelegatesToImplementation` stubs the target overload with `any(...)` matchers rather than verifying the exact `result`, `node`, and `templateId` instances are forwarded.

### Summary Checks
- **Contracts & correctness:** `PSServiceJexlEvaluatorBase.java:315-316` matches `IPSExtensionManager.getExtensionNames(handlerNamePattern, context, interfacePattern, extensionNamePattern)`; `PSAssemblyService.java:2269-2273` safely widens `IPSAssemblyResult -> IPSAssemblyItem` and `IPSNode -> Node` to override the `IPSAssemblyService` default without recursion; `PSContentRepository.java:207-279` mirrors `SpringSessionContext.determineDataSource` and reconnects disconnected `LogicalConnectionProvidedImpl` sessions.
- **Repo gates:** Apache 2.0 headers on all 3 new test files use `Copyright (c) 2026 Intersoft Data Labs, Inc.`; no path/file I/O changes; internal bugfix exempt from `product-docs/`.
