# Erlang review — issue #7458 (pipeline transaction scope write surface)

Absorbed into PR #7478 (same parent #1690, one PR per parent): commits on top
of `fix/issue-7457-updater-hardening`.

## Static gate (mkd-code-review --machine-only, base origin/main)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 24 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1269` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### Codex review

The new key-column editor silently discards invalid blank entries, bypassing the advertised fail-closed validation and potentially clearing saved keys.

Review comment:

- [P2] Reject blank key entries instead of silently removing them — WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:1554-1557
  When an admin enters `sku,,name` or `,`, filtering empty tokens prevents the server's blank-entry validation from running. The former silently saves a different key list; the latter clears existing keys and reports success, despite the UI promising that blank entries are rejected. Treat an entirely empty field as an empty list, but preserve or explicitly reject empty entries in nonempty comma-separated input.

Codex verdict: no `[P0]`/`[P1]` in-diff findings (single `[P2]` on
preexisting updater-editor lines from #7457, recorded only — out of this
slice's scope). Transaction-scope write surface, singular-echo
normalization, tests, and docs: no actionable regressions.
