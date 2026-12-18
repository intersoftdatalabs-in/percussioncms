## Summary

Machine analysis found **9** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 4 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2094 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `putPageTank` cognitive=25 (max 15), cyclomatic=24 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2481 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `isRxCatalogFile` cognitive=16 (max 15), cyclomatic=9 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2524 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `attachPageTank` cognitive=23 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3550 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toMapperStageIr` cognitive=16 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3763 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requireBackendsInTank` cognitive=17 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1536` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4751` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2334` -- *Justification*: : adjudicated intentional (BIN-03, same (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2352` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon) — round 3 (final)

No `[BLOCK]` findings — **no actionable regressions** across `git diff origin/main...HEAD` (20 files; `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs/8.2`). All `AGENTS.md` hard gates are satisfied (no agent-rule diffs, 2026 Intersoft Apache 2.0 headers on all new source files, full change-class companion closure including `TestPipelinesAdaptor`, TMX + test, Playwright spec + proof, and `product-docs`, portable NIO path handling, and real-path symlink containment on both catalog walk and `putPageTank`).

### Non-blocking notes

- **[NON-BLOCKING]** [PipelinesAdaptor.java:3817-3819](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L3817-L3819) — `requireBackendRowInTank` splits qualified `COLUMN` backends with `backend.indexOf('.')` (`dot > 0`), whereas `bareColumnName` ([PipelinesAdaptor.java:4314](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4314)) and `groupKeysByAlias` ([PipelinesAdaptor.java:7270](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L7270)) use `lastIndexOf('.')` (`dot >= 0`). Using `lastIndexOf('.')` (and rejecting a leading `.COL` with an empty qualifier) keeps parsing consistent for any classic-imported schema-qualified table name (`schema.TABLE.COL`).
- **[NON-BLOCKING]** [PipelinesAdaptorTest.java:4571](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L4571) (and [PipelinesAdaptorTest.java:4687](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L4687)) — `Assumptions.assumeTrue(symlinkCreated, ...)` aborts the entire multi-assertion test when symlinks are unavailable (e.g., unprivileged Windows); at line 4571 it also precedes the `no_such_app` 404 assertion (lines 4576-4582), skipping that check on Windows. Putting the symlink check inside `if (symlinkCreated)` or in a dedicated `@Test` keeps the non-symlink assertions running and reported as passed on Windows.

### LLM review (agy) — rounds 1-2 (findings fixed in follow-up commits)

Round 1 BLOCKs (symlink/percent-NUL/drive handling, catalog contract scope, separator-only
document fields, missing negative tests) and the round 2 BLOCK (catalog walk symlink
containment) were fixed in commits 14b10021dd and 60e4639af8; round 3 reported no BLOCK
findings. Of the two round-3 NON-BLOCKING notes, the symlink-assumption test guard was
fixed in bddd04b78e; the indexOf-vs-lastIndexOf backend qualifier split was kept (both
forms fail closed with 400 for schema-qualified table spellings).

### Suppressions ledger

- mkd-code-review[paths.hardcoded_sep] in PipelinesAdaptorTest (JSON Schema payload
  string): adjudicated intentional (issue #8484) — payload/logical-path text, not an OS
  filesystem join. Recorded here and in the PR body per AGENTS.md suppression rules.
