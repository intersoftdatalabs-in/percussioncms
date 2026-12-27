## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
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

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:309` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:318` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex was unavailable (usage limit), so the agy fallback ran per night-gates step 6a. Sanitized output (round 2, after the ForceAuthn wire fix):

**no actionable regressions**

Reviewed the uncommitted diff against `origin/main` across the backend (`SsoIdpConfig.java`, `SsoIdpConfigAdaptor.java`, `SamlAssertionDecryptor.java`, `SsoSamlLoginService.java`), frontend (`types.ts`, `ssoIdpApi.ts`, `SsoIdpSection.tsx`, `messages.ts`), i18n, tests, and product docs:

- **Security / write-only secrets**: `secondarySigningPrivateKey`, `secondaryEncryptionPrivateKey`, `clearSecondarySigningKeypair`, and `clearSecondaryEncryptionKeypair` remain write-only in `SsoIdpConfig` / `ssoIdpApi.ts` and are included in key rotation (`rotateSecrets()`).
- **Clear / pairing semantics**: Staged secondary keypairs follow the same all-or-nothing and explicit-clear rules as the primary encryption keypair (`#9272`), without clearing form state on checkbox toggle.
- **Metadata & decryption rollover**: Both primary and staged secondary certificates are validated and published as `KeyDescriptor` entries, and `SamlAssertionDecryptor` accepts both private keys during rollover while failing closed on half-configured pairs.
- **Companions**: Includes unit tests (Java + Vitest), TMX parity test updates, Playwright spec updates, and `product-docs/8.2/admin/authentication-mfa.md`.

*(Note: `docs/ai-generated/code-reviews/issue-9317-erlang.md` and `docs/ai-generated/proofs/live-proof-9317-saml-protocol-options.png` are untracked files in the working tree.)*
