# Pre-push local code review — #9849

Branch: `fix/issue-9849-explorer-url-deep-linking-history` (base `origin/main`)

## Erlang static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/app/deepLinks/parseEntryQuery.ts:426 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toSpaEntryUrl` cognitive=29 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

LLM review (codex): unavailable (usage limit reached at the time of the run); fell back to `agy` (`gemini-helium-low`).

### LLM review (agy / gemini-helium-low)

No actionable regressions (`[BLOCK]`: none).

Summary of changes reviewed (`git diff origin/main...HEAD`):
- Pure URL state contract (`parse` / `serialize` / allowlist validation) in [explorerUrlState.ts](WebUI/src/main/ts/contentExplorer/explorerUrlState.ts) drops invalid `path`, `view`, `search` (NUL / >512 chars), and unknown `panel` values, with canonical ordering and idempotent serialization.
- Server entry forwarding in [parseEntryQuery.ts](WebUI/src/main/ts/app/deepLinks/parseEntryQuery.ts) and router sync in [ExplorerRoute.tsx](WebUI/src/main/ts/app/routes/ExplorerRoute.tsx) use the same normalizers and push/replace semantics.
- Shell sync in [ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx) debounces and replaces search-only edits while pushing navigation/panel changes, and guards against ping-pong with `lastSyncedUrlKeyRef` / `pendingWriteRef`.
- Product docs ([content-explorer.md](product-docs/8.2/admin/content-explorer.md)), unit tests, and Playwright E2E ([explorer-url-deep-linking.spec.js](modules/perc-qa-automation/tests/explorer-url-deep-linking.spec.js)) are included.

### Findings
- `[NON-BLOCKING]` [ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx) (URL → shell state `useEffect`): `selection.folderPath`, `pendingUrlView`, `selectedViewKey`, and `urlSearchQuery` are in the dependency array even though the effect short-circuits when `incomingUrlKey === lastSyncedUrlKeyRef.current`. Harmless, just minor extra effect checks on local state updates.

*(Note: Review was performed via static diff inspection; tests were not re-run in this turn.)*

Non-blocking finding noted: the URL -> shell sync effect keeps current shell values in its dependency list intentionally (closure correctness); the `lastSyncedUrlKeyRef` guard makes the extra checks cheap no-ops.
