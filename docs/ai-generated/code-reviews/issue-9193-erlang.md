# Pre-push local code review — issue #9193

## Erlang (mkd-code-review, machine-only)

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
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

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:299` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:308` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

_codex review unavailable (usage limit); agy fallback used per contract. Findings below were adjudicated: no [BLOCK]; the 3 [NON-BLOCKING] items were fixed in the follow-up commit._

No `[BLOCK]` findings — the diff is XXE-hardened, SSRF-safe, handles multi-cert rollover and single-use `InResponseTo` SLO correlation cleanly, and includes unit tests, a Playwright test, and `product-docs` updates.

### `[NON-BLOCKING]`

1. **[messages.ts:561](WebUI/src/main/ts/admin/messages.ts#L561)** — `SSO_METADATA_IMPORT_BUTTON` uses `"perc.ui.admin.sso@import Metadata"` (lowercase `i`). Change to `"Import Metadata"` to match the surrounding button labels.
2. **[SamlIdpMetadataParser.java:105-137](projects/sitemanage/src/main/java/com/percussion/apibridge/SamlIdpMetadataParser.java#L105-L137)** — `findIdpEntityDescriptor` falls back to a namespace-less `EntityDescriptor` root, but line 105 calls `firstChild(entityDescriptor, NS_MD, "IdPSSODescriptor")` with no local-name fallback, so a namespace-less fixture always returns `null` for `idpDescriptor` and fails with `"IdP metadata has no SingleSignOnService Location"`. Either add the same local-name fallback there or drop the unreachable fallback in `findIdpEntityDescriptor`.
3. **[SsoIdpConfigAdaptor.java:109](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L109) vs [SamlIdpMetadataParser.java:56](projects/sitemanage/src/main/java/com/percussion/apibridge/SamlIdpMetadataParser.java#L56)** — `SsoIdpConfigAdaptor.MAX_IDP_CERTIFICATES = 5` caps *additional* certs (1 primary + 5 additional = 6 total), while `SamlIdpMetadataParser.MAX_CERTIFICATES = 5` caps *total* imported certs at 5 (1 primary + 4 additional). Minor consistency note.
