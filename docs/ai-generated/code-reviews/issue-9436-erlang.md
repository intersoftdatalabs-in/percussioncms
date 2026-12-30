# Pre-push local code review — issue #9436

## Pre-push local code review

### Erlang static review (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

_Codex review unavailable: usage limit / rate-limited; agy read-only plan fallback ran._

`no actionable regressions`

### Summary of Review (`git diff origin/main...HEAD`)

- **Commit:** `be5112d4d1` (`fix(auth): WebAuthn attestation certificate-chain trust anchors (#9436)`)
- **Product docs & config:** [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md), [server.properties](system/config/server.properties), and [ConfigurationCatalog.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java) all stay in lockstep, with `auth.webauthn.trustAnchors.keystorePassword` marked secret and masked.
- **Core logic:** [PSPasskeyService.java](system/services/src/com/percussion/services/auth/mfa/impl/PSPasskeyService.java) and [PSWebAuthnTrustAnchorResolver.java](system/services/src/com/percussion/services/auth/mfa/impl/PSWebAuthnTrustAnchorResolver.java) fail closed on missing/invalid keystores, bad MDS signatures/chains, non-HTTPS URLs, expired `nextUpdate`, and revoked/compromised status reports; password is preserved verbatim and redacted in `toString()`; trust-anchor resolution is lazy so self-attestation is unaffected; HTTP reads are bounded and deadline-enforced.
- **Path portability:** Uses `Path.of(...)` and `Files.isRegularFile` / `Files.newInputStream` / `Files.readAllBytes` throughout.
- **Tests:** Comprehensive behavioral coverage added across `ConfigurationCatalogAdaptorTest`, `ConfigurationCatalogValidateEnumTest`, `PSPasskeyServiceTest`, and `PSWebAuthnTrustAnchorResolverTest`.
