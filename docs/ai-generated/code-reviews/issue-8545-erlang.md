# Pre-push local code review — issue #8545

## Erlang static gate (mkd-code-review --machine-only)

Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/api/developer/contentTypeLists.ts:85 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `normalizeContentTypeStringList` cognitive=17 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/contenttypes/ContentTypesResource.java:1117` -- *Justification*: : adjudicated intentional (issue #6525) — (via in_source_mkd)

</details>


### LLM review (agy / gemini-pro-orchestrator-neon)

Command: `agy --mode plan --model gemini-pro-orchestrator-neon --print-timeout 15m --output-format text --disable-slash-commands`

Reviewed `git diff origin/main...HEAD` (23 files across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs/8.2`, and `docs/ai-generated`) against `AGENTS.md` and module `AGENTS.md` rules.

### Findings

- **[NON-BLOCKING]** [developer-content-types.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/admin/developer-content-types.md#L616-L642): Minor prose polish — line 618 is missing a conjunction before `"parent mapper order"`, and step 2 (lines 639–641, *"The first field in a set provisions its child backend table"*) slightly lags step 1 and lines 438–440, which already explain that `POST .../fieldSets` provisions the child table via its seeded initial field.
- **[NON-BLOCKING]** [issue-8545-erlang.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/docs/ai-generated/code-reviews/issue-8545-erlang.md#L56-L63): Reflects commit `51da2dbe26` (21 files) prior to follow-up commits `bfdf97e194` and `fd54ca2518`, which added seeded initial-field validation and already resolved the `onChange` `!canEdit` guard note in `ContentTypeDetailPanel.tsx`.

### Verdict

**no actionable regressions** (0 `[BLOCK]` findings). All change-class companions are in lockstep: REST DTO/resource/interface + both Spring test adaptors, `ContentTypeAdaptor` lock/admin/validation-before-mutation/seed-field/DDL/metadata/rename/delete logic + `ContentTypeAdaptorFieldSetTest` & `ContentTypesResourceFieldSetTest`, WebUI API/normalization/panel + Vitest tests, `DeveloperUi.tmx` + portable `PSDeveloperContentTypeFieldSetKeysTmxTest`, Playwright E2E spec, `product-docs/8.2/` updates, and 2026 Intersoft Data Labs Apache-2.0 headers on all new files.
