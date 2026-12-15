## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/design/objectstore/server/PSServerXmlObjectStore.java:2828 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `fixupFields` cognitive=70 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (`0ffd959907`, touching [PSServerXmlObjectStore.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/main/java/com/percussion/design/objectstore/server/PSServerXmlObjectStore.java) and [PSServerXmlObjectStoreFixupRetryTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/test/java/com/percussion/design/objectstore/server/PSServerXmlObjectStoreFixupRetryTest.java)) per `AGENTS.md` and `system/AGENTS.md`.

### Findings

- **[NON-BLOCKING]** [PSServerXmlObjectStore.java:3001-3009](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/main/java/com/percussion/design/objectstore/server/PSServerXmlObjectStore.java#L3001-L3009): Javadoc says *"True when `e` (or a chained cause) is a missing backend column"*, while the loop walks `cur.getNextException()` (JDBC next-exception chain) rather than `Throwable.getCause()`. Minor wording/edge-case mismatch since `PSTableMetaData` throws `new SQLException("no such column ...")` directly and JDBC drivers chain via `nextException`.
- **[NON-BLOCKING]** [PSServerXmlObjectStoreFixupRetryTest.java:71-74](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/test/java/com/percussion/design/objectstore/server/PSServerXmlObjectStoreFixupRetryTest.java#L71-L74): The vendor-code assertions for `904` and `207` also pass matching message substrings (`"ORA-00904 oops"` and `"Invalid column name"`), so they would still pass via message matching even if the `getErrorCode()` check regressed. Using neutral messages (e.g. `"x"`) would isolate the vendor-code branch.

### Verdict

**No actionable regressions** (no `[BLOCK]` findings).
- Verified `PSDatabaseMetaData.getTableMetaData(origin, tableName)` vs `PSDatabaseMetaData.flushTableMetaData(tableName, origin)` parameter ordering, single-retry bound, `Locale.ROOT` case folding, JUnit 5 behavioral test coverage, and 2026 Intersoft Data Labs Apache-2.0 header on the new test file.
- Verified `./mvnw -pl system test -Dtest=PSServerXmlObjectStoreFixupRetryTest` passes (`6/6`).

> Post-review follow-ups applied on the branch: Javadoc now says "chained nextException" (matches the getNextException walk) and the 904/207 assertions use neutral messages to isolate the vendor-code branch. Re-ran tiered suite: 6/6 green. Final static re-run at HEAD: 3 files, 0 in-diff, 0 blocking.
