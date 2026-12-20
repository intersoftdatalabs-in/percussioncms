## Summary

Machine analysis found **8** finding(s) (7 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 7 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:256 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `openSitesThenPages` cognitive=33 (max 15), cyclomatic=28 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (7)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:270` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional Sites settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:292` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional site-node settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:392` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional folder-open settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:572` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional post-select settle wait; rejection means already settled or still polling. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:596` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional popup load-state wait; rejection means already settled or closed. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:657` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — optional popup load-state wait; rejection means already settled or closed. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js:680` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8725; precedent #7211) — popup cleanup close; rejection means already closed. (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

no actionable regressions

- Diff is comment-only in [explorer-preview-view.spec.js](modules/perc-qa-automation/frontend/tests/explorer-preview-view.spec.js) (lines 266–270, 289–292, 389–392, 569–572, 593–596, 653–657, 677–680), adding `// mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #8725; precedent #7211)` inline suppressions above the 7 existing `.catch(() => {})` sinks.
- Format, rule ID, and rationale match the existing precedent in [explorer-content-editor.spec.js](modules/perc-qa-automation/frontend/tests/explorer-content-editor.spec.js) (`#7211`) and [auth.js](modules/perc-qa-automation/frontend/tests/helpers/auth.js) (`#5946`).
- [NON-BLOCKING] Reminder per [AGENTS.md](AGENTS.md): ensure these `// mkd-code-review[patterns.hard_gate]` suppressions are also recorded in the Erlang report under `docs/ai-generated/code-reviews/` and in the PR body's **Pre-push local code review** section.
