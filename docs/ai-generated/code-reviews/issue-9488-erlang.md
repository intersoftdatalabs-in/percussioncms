## Summary

Machine analysis found **8** finding(s) (3 suppressed), **3** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- In-diff: 3 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 3
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1237 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1184 (max 20), cyclomatic=1123 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: bug

- File: WebUI/src/main/ts/assembly/pageLayoutOverrides.ts:957 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mergeWorkingPageRegions` cognitive=65 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:471 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `assertProposedWidgetNamesUnique` cognitive=43 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:519 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateRegionInfo` cognitive=134 (max 20), cyclomatic=49 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:740 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getRegionInfo` cognitive=70 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1650` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:2005` -- *Justification*: : adjudicated intentional (issue #8969, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:2370` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)

</details>

### Codex review

> Disposition: one unique [P2] (region cssClass persists as page-branch metadata but is not yet consumed by assembled markup — same semantics as Template Design region cssClass today). Verified against PSRegionTreeWriter/startTag and the sys_assembly.vm #region macro; wiring page-branch cssClass into rendered headers is filed as residual #9522 and does not block #9488, whose acceptance is edit + persist via PUT /pages/{id}/layout-style-overrides. No [P0]/[P1] findings.

The region CSS-class feature persists metadata without applying it to rendered pages. The four focused frontend suites passed (106 tests), but they do not exercise this assembly-path gap.

Review comment:

- [P2] Apply the region CSS override to assembled markup — projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:450-453
  Changing an unlocked region's CSS class saves and reloads successfully, but only updates the model's `cssClass` metadata. The rendering path does not consume that field: `PSRegionTreeWriter` emits `startTag` verbatim, and the `region` Velocity macro uses the template-supplied wrapper. Consequently, the new class appears in the inspector/style sketch but not in the preview or published page. Wire the page override into the rendered region wrapper and add a regression assertion against assembled HTML.
