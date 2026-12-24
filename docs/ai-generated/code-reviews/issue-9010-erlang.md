## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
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

Codex review unavailable (usage limit reached; resets Dec 27, 2026) — agy fallback used per contract.

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `2be07de966`, 2 files: [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java) and [SsoIdpConfigAdaptorTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java)).

- The extracted `resolveEffectiveSecrets`, `effectiveEncryptedSecret`, `buildCandidate`, `oidcCandidate`, `samlCandidate`, and default/cleaning helpers preserve the exact evaluation order, secret-handling semantics (selected protocol only, blank preserves stored ciphertext, new value replaces and encrypts), and field defaults of the pre-refactor `saveConfigLocked`.
- The two added tests in [SsoIdpConfigAdaptorTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java#L160-L197) exercise secret rotation/explicit settings for OIDC and blank-keep/replace signing key behavior for SAML.
- No rule-file or product-doc changes are required for this pure internal refactor.
