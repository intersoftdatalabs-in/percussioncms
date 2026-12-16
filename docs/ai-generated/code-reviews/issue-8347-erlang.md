# Issue #8347 — pre-push local code review

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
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

- File: WebUI/src/main/ts/developer/DisplayFormatDetailPanel.tsx:533 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `persistDisplayFormatChanges` cognitive=24 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


## LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings.

### Findings

- `[NON-BLOCKING]` [developer-display-format-properties.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/modules/perc-qa-automation/frontend/tests/developer-display-format-properties.spec.js#L226-L354): The test creates a persisted `qa8347*` display format via `POST /Rhythmyx/services/displayformats` and never deletes it (e.g., in a `try`/`finally` `DELETE` cleanup like [developer-display-format-detail-readback.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/modules/perc-qa-automation/frontend/tests/developer-display-format-detail-readback.spec.js#L345-L353)), leaving a test format behind on each run.

### Verified Checks
- **Backend persistence & presence tracking**: [PSDisplayFormat.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/system/src/main/java/com/percussion/cms/objectstore/PSDisplayFormat.java), [DisplayFormat.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/rest/src/main/java/com/percussion/rest/displayformat/DisplayFormat.java), and [DisplayFormatAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/projects/sitemanage/src/main/java/com/percussion/apibridge/DisplayFormatAdaptor.java) properly distinguish omitted vs. explicit `false` usage flags, keep `@JsonIgnore`/`@XmlTransient` presence helpers off the wire, preserve derived behavior when omitted, and are covered by behavioral unit tests.
- **WebUI & API normalization**: [DisplayFormatDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/WebUI/src/main/ts/developer/DisplayFormatDetailPanel.tsx), [displayFormatColumns.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/WebUI/src/main/ts/developer/displayFormatColumns.ts), and both `displayFormatsApi.ts` files handle lock gating, packaged read-only mode, bare-singleton JAXB column shapes, and omitting usage flags on unrelated saves, with matching Vitest coverage.
- **Companions & repo gates**: i18n keys in [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx), product docs in [developer-display-formats.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-1612-b/product-docs/8.2/admin/developer-display-formats.md), and 2026 Intersoft Apache-2.0 headers on all new files are in place.

