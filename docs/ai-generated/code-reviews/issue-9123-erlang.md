## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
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

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:297` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:306` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

> Codex was unavailable (usage limit reached); agy fallback used per night-gates step 6a. No local Ollama was started.

Reviewed `git diff origin/main...HEAD` (commit `ac3fd64f19`, 19 files: `WebUI`, `rest`, `projects/sitemanage`, `modules/perc-qa-automation`, `product-docs`).

No `[BLOCK]` findings.

### [NON-BLOCKING]
- `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoLiveIdpProbe.java:149-157`: `readLimited` allocates a new single-thread `ExecutorService` per probe request and shuts it down in `finally`. Safe and bounded, matching `SsoOidcLoginService`, though a shared bounded executor could avoid per-call thread churn if probed frequently.
- `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoLiveIdpProbe.java:301`: `discoveryUrl` appends `/.well-known/openid-configuration` directly to the trimmed issuer string without checking for an existing query string or fragment. Standard issuers do not include them and `validateProbeTarget` re-checks the derived URL, so this is a minor edge case.
- `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoLiveIdpProbe.java:399-402`: `asList(Outcome)` is unused dead code (no callers in diff).

Overall: no actionable regressions.
