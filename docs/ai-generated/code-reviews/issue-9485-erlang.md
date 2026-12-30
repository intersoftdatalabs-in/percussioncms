## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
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

### LLM review (agy / gemini-helium-low)

Codex review was unavailable (usage limit reached); agy fallback in read-only plan mode reported:

Reviewed `git diff origin/main...HEAD` (14 files, commit `99f94782d6`: manual SAML binding selection and primary SP signing keypair clear for `#9485`):

- **REST wire contract**: [SsoIdpConfig.java](rest/src/main/java/com/percussion/rest/sso/SsoIdpConfig.java#L206-L207) marks `clearSigningKeypair` as `@JsonProperty(access = JsonProperty.Access.WRITE_ONLY)`, never echoed on read, matching `#9272`/`#9317` patterns.
- **Adaptor validation & secret handling**: [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L680-L686) honors `clearSigningKeypair` for both protocols, rejects combining it with new signing cert/key material, nulls both halves on clear, and preserves OIDC `private_key_jwt` validation.
- **WebUI**: [SsoIdpSection.tsx](WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx) sends `ssoServiceBinding`/`sloServiceBinding` only when the corresponding URL is present, disables cert/key fields while `clearSigningKeypair` is checked without wiping state (so unchecking restores values), and omits cert/key material when submitting the clear instruction.
- **Tests & companions**: Behavioral tests cover REST serialization, adaptor clear/conflict/OIDC stranding cases, WebUI interactions, i18n TMX parity, Playwright E2E, and `product-docs/8.2/admin/authentication-mfa.md`.

Result: **no actionable regressions**.
