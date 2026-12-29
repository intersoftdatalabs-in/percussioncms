# Pre-push local code review — issue #9416

## Erlang machine review (mkd-code-review, sanitized)

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:314` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:323` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### Codex review

The new Playwright test leaks persistent provider configuration on every run. The two focused Vitest files passed all 83 tests.

Review comment:

- [P2] Include the transient provider in test cleanup — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-stonemonkey-20261228T210647Z/modules/perc-qa-automation/frontend/tests/admin-sso-idp.spec.js:702-704
  Every successful run leaves the saved provider in the CMS because `TRANSIENT_PROVIDER_ID` is absent from the `afterEach` cleanup list, and this test only cancels editing rather than deleting it. Since the ID includes `Date.now()`, repeated runs accumulate persistent QA providers. Add the new ID to the existing cleanup list so both passing and failing runs remove it, as required by [the module's cleanup rule](../../AGENTS.md#test-independence).

Resolution: the [P2] test-cleanup finding was fixed in the same branch
(`TRANSIENT_PROVIDER_ID` added to the spec's `afterEach` cleanup list) and the
surface re-run passed 9/9 with the cleanup in place. No [P0]/[P1] findings.
LLM review via `codex review` (medium reasoning); Erlang LLM stage skipped
(`--machine-only`, no local Ollama per operator direction).
