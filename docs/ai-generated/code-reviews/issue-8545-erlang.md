# Pre-push local code review — issue #8545

## Erlang static gate (mkd-code-review --machine-only)

Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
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

Reviewed `git diff origin/main...HEAD` (21 files, commit `51da2dbe26`) against `AGENTS.md`:

- **REST & sitemanage**: `ContentTypeFieldSet`, `ContentTypeDetail.fieldSets`, `ContentTypesResource`, `IContentTypesAdaptor`, `ContentTypeAdaptor`, and both REST test adaptors (`ContentTypesTestAdaptor`, `TestContentTypeAdaptor`) are in lockstep; lock/admin checks, validation-before-mutation, repeatability/count invariants, container-mapping sequence reordering, rename ref updates, and delete cleanup are solid and covered by `ContentTypesResourceFieldSetTest` and `ContentTypeAdaptorFieldSetTest`.
- **WebUI, i18n, QA & product docs**: API wrappers, Jackson/JAXB list normalization, `ContentTypeDetailPanel` Child sets tab + Fields tab child-set picker, `DeveloperUi.tmx` keys (verified by `PSDeveloperContentTypeFieldSetKeysTmxTest` with XXE protection and portable `Paths.get`), Vitest unit tests, Playwright E2E spec, `product-docs/8.2/` updates, and 2026 Intersoft Data Labs Apache-2.0 headers on all new files are all present.

### Findings

- **[NON-BLOCKING]** [ContentTypeDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx#L4498-L4568): The existing child-set row `onChange` handlers (`label`, `errorLabel`, `repeatability`, `count`) omit the defensive `if (!canEdit) return;` guard used in the add-form and rename `onChange` handlers (no functional impact since `disabled={!canEdit}` / `readOnly={!canEdit}` are set and `handleUpdateFieldSet` checks `heldLockRef.current`).

**Verdict:** no actionable regressions.
