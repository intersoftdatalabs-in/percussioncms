# Pre-push local code review — issue #8546

## Erlang static review (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 23 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java:4351 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyLocalFieldWorkbenchProperties` cognitive=15 (max 15), cyclomatic=22 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions (`[BLOCK]` findings: 0).

Reviewed `git diff origin/main...HEAD` (23 files across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-qa-automation`, and `product-docs`) against [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/AGENTS.md) and module guidelines:
- Backend DTOs, `DesignFieldPropertySupport`, and adaptor add/patch/readback paths preserve omitted properties, enforce `storageSize` immutability and display/search validation, and match `ContentTypeAdaptor` semantics.
- WebUI types, sparse patch builder, shared `DesignFieldPropertiesSection`, and both panel integrations wire add/edit/save/cancel cleanly without jQuery or legacy bridges.
- Java unit tests, Vitest suites, Playwright E2E spec, `product-docs/8.2/` updates, and 2026 Intersoft Apache headers on all new files are in place.

### Non-blocking nits

- `[NON-BLOCKING]` [DesignFieldPropertySupport.java:314-366](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/DesignFieldPropertySupport.java#L314-L366): `populateShared` and `populateSystem` duplicate the same field-extraction logic (only differing in the target DTO type).
- `[NON-BLOCKING]` [SharedFieldGroupDetailPanel.tsx:461-465](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/SharedFieldGroupDetailPanel.tsx#L461-L465): In `handleCancelEdit`, `applyDetail(detail)` (line 452) already resets `fieldPropDrafts` from `detail`, making the subsequent copy from `fieldPropInitials` into `resetDrafts` redundant.
