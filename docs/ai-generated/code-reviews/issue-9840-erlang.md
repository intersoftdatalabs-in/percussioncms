# Pre-push local code review — issue #9840

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `system/src/test/java/com/percussion/services/auth/readiness/impl/PSAuthReadinessServiceTest.java:1042` -- *Justification*: : test-only fixture keystore password proving it never (via in_source_mkd)

</details>

## Independent LLM review

Codex review unavailable: `codex review --base origin/main` reported the usage limit was
reached (`You’ve hit your usage limit ... try again at 6:22 AM`). Fallback: `agy --mode plan
--model gemini-helium-low`.

### LLM review (agy / gemini-helium-low)

**No actionable regressions.**

Reviewed `git diff origin/main...HEAD` (6 files: `PSAuthReadinessService.java`, `PSAuthReadinessServiceTest.java`, `AuthReadinessPanel.test.tsx`, `admin-auth-readiness.spec.js`, `product-docs/8.2/admin/authentication-mfa.md`, and proof screenshot).

- **Security / secret handling:** Keystore `char[] password` is zeroed in `finally` and never echoed into summaries, remediation, or logs. Certificate material is not exposed.
- **Path portability:** Uses `Path.of(...)` via `toPathOrNull(...)` and `Files.isRegularFile(...)` / `Files.newInputStream(...)`.
- **Change-class completeness:** Includes unit tests, WebUI Vitest, Playwright E2E test, and `product-docs/8.2/admin/authentication-mfa.md` update.

**Notes:**
- `[NON-BLOCKING]` [PSAuthReadinessService.java](system/services/src/com/percussion/services/auth/readiness/impl/PSAuthReadinessService.java#L1593-L1606): `parseTrustAnchorCertificate` manually strips PEM headers and Base64-decodes; `CertificateFactory.generateCertificate` already handles single-cert PEM natively, and extra text/headers around the block would raise `IllegalArgumentException` (safely caught by the caller as an invalid X.509 certificate).
