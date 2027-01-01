## Summary

Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:270` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional Sites settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:319` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional site-node settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:433` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional folder-open settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:622` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional post-select settle wait; rejection means already settled or still polling. (via in_source_mkd)

</details>

### LLM review (codex / agy)

codex review: unavailable (usage limit — `You've hit your usage limit`).

#### agy (gemini-helium-low, plan mode)

No `[BLOCK]` findings.

### [NON-BLOCKING]
- [ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L1730-L1743) — `openPreviewDrawer` is recreated on every render and listed in the `useCallback` dependency array at [ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L4746), which causes that memoized handler to rebuild on every render. Wrapping `openPreviewDrawer` in `useCallback` would keep it stable.
- [ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L7226) — `onClose={() => setPreviewDrawer(null)}` does not increment `previewDrawerRequestRef.current`, so closing while an async asset URL lookup is still in flight could allow that response to re-open the drawer.

No actionable regressions.
