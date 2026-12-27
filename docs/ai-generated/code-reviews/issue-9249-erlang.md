# Pre-push local code review — issue #9249

## Erlang (mkd-code-review, machine-only)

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

### Issue 1 -- Severity: bug

- File: modules/TableFactory/src/main/java/com/percussion/tablefactory/PSJdbcStatementFactory.java:1224 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getForeignKeyConstraint` cognitive=41 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


## Codex review (round 1)

GUID validation rejects legitimate optional empty parameters in existing CMS requests. The newly enabled database-load tests also pass despite confirmed connection failures, leaving their intended behavior unverified.

Full review comments:

- [P2] Preserve empty optional ID parameters when enabling GUID validation — /home/nate/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261227T064038Z/modules/servletutils/src/main/java/com/percussion/servlet_utils/servlet/PSInputValidatorFilter.java:111-111
  When request validation is enabled, this pattern rejects empty `sys_folderid` and `sys_siteid` values that existing CMS flows legitimately submit. For example, `system/cms/content/applications/sys_searchSupport/ApplicationFiles/SearchResults.xsl` submits these optional hidden fields, and shipped sample image URLs contain `sys_folderid=`. These requests previously passed but now receive HTTP 422. Preserve empty values for optional ID parameters and add regression coverage for those existing request forms.

- [P2] Restore the Derby client before enabling the load tests — /home/nate/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261227T064038Z/modules/TableFactory/src/test/java/com/percussion/tablefactory/PSTablefactoryLoadTest.java:44-45
  Re-enabling this class currently reports successful database-load tests without performing the loads. Running its Maven package test scope produces `Unable to connect to database server: org/apache/derby/client/ClientAutoloadedDriver` for both `testAOCase` and `testNetworkedDerby`, yet all tests pass because `PSJdbcTableFactory.main` catches and logs the failures. Add the required Derby client test dependency and assert the resulting database state so connection or import failures fail the newly enabled tests.


Both P2 findings were verified genuine and fixed in the second commit
(GUID empty-value allowance + regression test; real Derby load tests via
derbyclient dependency, shim removal, DB-state assertions, multichild
fixture parent-def transplant, and owning-table-qualified default FK
constraint names in PSJdbcStatementFactory). Codex round 2 was
unavailable (usage limit); agy fallback used instead.

## LLM review (agy / gemini-helium-low, round 2 fallback)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (14 files across `modules/TableFactory` and `modules/servletutils`):
- **Production fixes** are minimal, targeted, and address real defects: `PSJdbcDataTypeMap.setCreateForeignKeyIndexes` no longer overwrites `false` with `true`, `PSJdbcStatementFactory.getForeignKeyConstraint` qualifies default FK names with the owning table (`schema.getName()`), `PSInputValidatorFilter` adds the missing `GUID` `RestrictType` and fixes the duplicate `NOQUOTES` entry in `isParamNameValid` to `NOCONTROLCODE`, and `PSTomcatUtils.saveHttpConnectors` copies the connector element into `newDoc` using `connector.getProperties()`.
- **Test changes** replace no-op shims/disabled tests with real behavioral assertions (`assertLoadedRows` with `derbyclient` and readiness wait in `PSTablefactoryLoadTest`, field-by-field connector round-trip checks in `PSTomcatUtilsTest`, and real certificate accept/reject assertions in `WrappedTrustManagerTest`), and use portable `Path.of(...)` / `derby.system.home` handling.

