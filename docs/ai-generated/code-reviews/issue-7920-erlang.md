## Summary

Machine analysis found **11** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- In-diff: 6 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:53 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 53)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:54 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 54)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:65 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 65)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:537 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeBody` cognitive=20 (max 15), cyclomatic=13 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReader.java:165 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `overrideFromNode` cognitive=22 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:112` -- *Justification*: : adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:114` -- *Justification*: : adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:131` -- *Justification*: : adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:143` -- *Justification*: : adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:155` -- *Justification*: : adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:167` -- *Justification*: : adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path. (via in_source_mkd)

</details>

### Codex review

Codex (`codex review --base origin/main -c model_reasoning_effort=medium`, read-only) ran on the pre-fix diff and returned 2 in-diff [P1] + 2 [P2] findings. All four were mitigated afterward and the static gate re-ran clean (0 blocking):

- [P1] dynamic clone-condition operands + [P1] dynamic effect params: server now retains stored rules/params verbatim on text-identical saves (`overrideConditionsMatch` + `paramTextsEqual` in `RelationshipTypeAdaptor`); edited rows rebuild as literals (documented chrome scope). New sitemanage unit tests with a non-literal `IPSReplacementValue` fake prove retention.
- [P2] boolean connectors: `ConditionRow` now carries `booleanOperator` end-to-end (detail → state → serialize → write body); new Vitest asserts OR round-trip.
- [P2] empty/whitespace singleton params: new `coerceParamTexts` preserves them verbatim; new Vitest asserts.

Sanitized Codex stdout:

The new editors can silently change stored conditions and effect parameters during ordinary saves. The added round-trip tests cover literal values but do not protect dynamic operands, Boolean connectors, or empty singleton parameters.

Full review comments:

- [P1] Preserve replacement-value types in clone conditions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/RelationshipTypeAdaptor.java:573-576
  When an override condition refers to a content field or other dynamic replacement value, this calls `toConditionRules`, which constructs the variable as `new PSTextLiteral(...)`. A condition such as `sys_title = yes` therefore compares two constant strings rather than inspecting the item. Saving existing Workbench conditions also loses their operand types. Preserve typed operands, or retain stored rules when unchanged, consistent with the [Workbench behavioral-reference requirement](rest/AGENTS.md#L27-L31).

- [P1] Preserve dynamic effect parameters on unrelated saves — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/RelationshipTypeAdaptor.java:714-715
  For an existing effect with dynamic parameters, GET reduces each replacement value to `getValueText()`, the editor always submits `functionParams`, and this replaces every parameter with a text literal. Saving only the relationship label can therefore turn a field/status lookup into a constant string and change effect execution. Preserve parameter types or omit unchanged parameters instead of rewriting them; Workbench compatibility is required by [the REST module rules](rest/AGENTS.md#L27-L31).

- [P2] Retain Boolean operators when saving clone conditions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:141-145
  If an existing clone override contains OR-connected clauses, loading and saving it drops every `booleanOperator`: `ConditionRow` retains only variable/operator/value, and this serialization omits the connector. The server defaults missing connectors to AND, silently changing the override's behavior even on an unrelated save. Carry the existing Boolean operators through editor state and serialization.

- [P2] Preserve empty and whitespace-only singleton parameters — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/api/developer/relationshipTypesApi.ts:209-209
  When CXF emits a one-element parameter list as a scalar, `coerceStringList` trims it and converts an empty string to an empty list. Consequently, a valid single empty parameter disappears after save/reload, while leading or trailing whitespace in a singleton parameter is altered. The next save persists the changed value or parameter count. Normalize parameter strings without trimming or discarding empty scalar values.
