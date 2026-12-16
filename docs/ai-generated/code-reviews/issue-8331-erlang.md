# Pre-push local code review - issue #8331

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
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

`no actionable regressions`

### Summary of reviewed diff (`origin/main...HEAD`, commit `a7a7568608`)

- [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L859-L878): Rejects `INTO` as a whole word (`\bINTO\b`) outside single-quoted string literals in `validateNativeSelectStatement`, closing `SELECT ... INTO` table creation and MySQL `INTO OUTFILE`/`DUMPFILE` without false-positiving on string literals or identifiers containing `INTO` as a substring.
- [PSPipelineSqlPlannerNativeSelectValidationTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/system/src/test/java/com/percussion/services/pipeline/sql/PSPipelineSqlPlannerNativeSelectValidationTest.java#L102-L123): Covers `SELECT ... INTO new_table`, `SELECT ... INTO OUTFILE`, and `'INTO ...'` inside a string literal. Verified passing via `cd system && ../mvnw test -Dtest=PSPipelineSqlPlannerNativeSelectValidationTest`.
- [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1551-L1604): `requireLocalFileUrl` inspects `uri.getRawAuthority()` (catching standard, registry-based, percent-encoded, credentialed, and port-bearing authorities) while allowing hostless `file:///...` and RFC 8089 `file://localhost/...`, and rejects empty/root-only paths as well as UNC-style `//` (and backslash-normalized) paths while preserving local Windows drive URIs (`file:///C:/...`).
- [PipelinesAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L2489-L2522): Covers `file://localhost/...` acceptance and 400 rejection across remote, underscored, percent-encoded, credentialed, port-bearing, and four-slash UNC `file` URIs.
- [developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d2/product-docs/8.2/admin/developer-pipelines.md#L397-L418): Product documentation updated in lockstep for both validation rules.
