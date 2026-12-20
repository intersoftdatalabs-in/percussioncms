## Summary

Machine analysis found **7** finding(s) (7 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 1 finding(s); preexisting: 6
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (7)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:270` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional Sites settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:319` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional site-node settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:433` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional folder-open settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:613` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional post-select settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:637` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional popup load-state wait; rejection means already settled or closed. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:698` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional popup load-state wait; rejection means already settled or closed. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:721` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — popup cleanup close; rejection means already closed. (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

`no actionable regressions`

Reviewed `git diff origin/main...HEAD` (3 files in `modules/perc-qa-automation/frontend/tests/`):
- [explorer-preview-view.spec.js](modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js): Decomposes `openSitesThenPages` into `openSitesTree`, `collectSiteTreeNodes`, `trySiteTreeNode`, `trySiteTreeNodes`, and `trySiteDetailRows`, preserving phase order, diagnostic formatting, and the existing `mkd-code-review[patterns.hard_gate]` suppression (`#8725` / `#7211`).
- [explorer-preview-view.js](modules/perc-qa-automation/frontend/tests/helpers/explorer-preview-view.js): Extracts pure helpers (`formatSiteTreeSeenEntry`, `siteTreeNodeMatchesWanted`, `classifySiteTreeNodes`, `detailSiteRowMatchesWanted`, `nonMatchingSiteTestIds`, `shouldThrowNoPreviewableRow`, `formatNoPreviewableRowError`) with no path/security/contract defects.
- [explorer-preview-view.test.js](modules/perc-qa-automation/frontend/tests/unit/explorer-preview-view.test.js): Adds behavioral unit tests for all 7 new helpers and updates the spec check; `node --test modules/perc-qa-automation/frontend/tests/unit/explorer-preview-view.test.js` passed (44/44).
- Product docs / rules: Test-only refactor; no `product-docs/` or rule-file updates required.
