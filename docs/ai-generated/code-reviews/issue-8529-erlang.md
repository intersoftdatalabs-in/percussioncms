# Erlang review — issue #8529

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM skipped, machine-only per operator direction; no Ollama). Sanitized with `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- In-diff: 1 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1537` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4751` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4827` -- *Justification*: : adjudicated intentional (issue #8529, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

Read-only plan-mode review of the branch diff. Verdict: 0 [BLOCK], 2 [NON-BLOCKING]. The TS JSDoc-syntax nit was fixed in a follow-up commit; the suppression-placement note is cosmetic (the analyzer registered the suppression).

**Verdict:** No actionable regressions (`0 [BLOCK]`, `2 [NON-BLOCKING]`).

### Findings

- **[NON-BLOCKING]** [pipelineCatalog.ts:305](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/pipelineCatalog.ts#L305) — JSDoc uses Javadoc syntax `{@code isCancelled}` in a TypeScript file; prefer TSDoc/Markdown backticks (`` `isCancelled` ``).
- **[NON-BLOCKING]** [PipelinesAdaptorTest.java:4824](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L4824) — The `// mkd-code-review[paths.hardcoded_sep]` suppression comment sits above the JSON schema string literal (`+ "\"address\":..."`), while the logical slash-separated literals in this test are on lines 4830 (`"schemas/item.json"`) and 4858 (`"address/city"`). Placement is cosmetic if the analyzer flagged that block, otherwise consider placing it on the actual flagged literal.

### Gate & Verification Summary

- **Correctness & security:** [PSPipelineJsonSchemaRefLoader.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaRefLoader.java) preserves the execute-time lexical containment, real-path symlink containment, regular-file check, and 256 KiB cap, and [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java) wires it fail-closed (HTTP 400) into MAP-08 with inline-schema precedence matching [PSPipelineRuntimeService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java). All complexity extractions (`putPageTank`, `isRxCatalogFile`, `toMapperStageIr`, `requireBackendsInTank`, `loadCatalogSchemaFiles`) are behavior-preserving.
- **Cross-platform I/O & headers:** Portable `Path`/`Files` APIs used throughout; both new Java files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 headers.
- **Product docs:** [developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/developer-pipelines.md) updated for `jsonSchemaRef`-backed MAP-08 validation and fail-closed 400 behavior.
- **Tests verified:** `./mvnw -pl system,projects/sitemanage test -Dtest=PSPipelineJsonSchemaRefLoaderTest,PipelinesAdaptorTest#putMapper_validatesDocumentFieldsAgainstJsonSchemaRef+putMapper_rejectsWhenJsonSchemaRefFileIsMissing+putMapper_inlineSchemaWinsOverDanglingJsonSchemaRef` passed (`6/6` + `3/3`).
