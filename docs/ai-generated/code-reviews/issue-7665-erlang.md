## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 3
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

- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/helpers/auth.js:581` -- *Justification*: : adjudicated false positive (issue #5946) — runtime credential parameter from env, never a literal secret. (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/helpers/auth.js:618` -- *Justification*: : adjudicated false positive (issue #5946) — runtime credential parameter from env, never a literal secret. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/helpers/auth.js:455` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #5946) — best-effort listbox dismiss; rejection means already closed. (via in_source_mkd)

</details>
