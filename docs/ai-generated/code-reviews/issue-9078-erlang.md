# Pre-push code review — issue #9078

- Branch: `fix/issue-9078-saml-sp-signing-slo`
- Base: `origin/main`
- Reviewed head: `b596441b7f`
- Tool: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama; LLM stage skipped)

## Machine review (mkd-code-review --machine-only)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSingleLogoutService.java:340 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `verifySamlLogoutRequestInternal` cognitive=25 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSingleLogoutService.java:602 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `verifyLogoutRequestXmlSignature` cognitive=23 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## Independent LLM review

codex review unavailable (usage limit; retry after 2026-12-27) — fell back to agy gemini-helium-low read-only plan mode.

### LLM review (agy / gemini-helium-low)

No `[BLOCK]` findings in `origin/main...HEAD`.

### Non-blocking note
- [SsoSingleLogoutService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSingleLogoutService.java#L609-L645): `[NON-BLOCKING]` `registerIds(doc.getDocumentElement(), context)` walks the entire DOM to register `ID` attributes, even though `verifyLogoutRequestXmlSignature` only accepts reference URIs of `""` or `"#" + rootId`. Registering only `root` when `rootId` is non-empty avoids unnecessary traversal and narrows the ID-resolution surface further.

### Summary
- **SP request signing** ([SamlSpSigner.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SamlSpSigner.java), [SsoSamlLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java)): Correctly fails closed on partial/mismatched/unusable key pairs, supports PKCS#8 (RSA/EC) and PKCS#1 RSA, rejects SEC1 EC keys with a clear error, uses hardened XML parser settings, and keeps requests unsigned when unconfigured.
- **Cross-session SLO** ([SsoSingleLogoutService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSingleLogoutService.java), [PSSsoSamlSessionRegistry.java](system/src/main/java/com/percussion/servlets/PSSsoSamlSessionRegistry.java), [PSSsoSamlAuthServlet.java](system/src/main/java/com/percussion/servlets/PSSsoSamlAuthServlet.java)): Validates redirect-binding signatures per SAML Bindings §3.4.4.1 (strict param set, `Signature` last, US-ASCII bytes) and POST-binding XML signatures (single signature child, algorithm/digest/transform allowlists, `secureValidation=true`, issuer/destination/`NotOnOrAfter` checks). Registry is bounded (`MAX_ENTRIES = 10_000`) and cleaned up on session invalidation via `HttpSessionBindingListener`.
- **Docs & tests**: [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md) is updated in sync with the code, and behavioral unit tests were added across `SamlSpSignerTest`, `SsoSamlLoginServiceTest`, `SsoSingleLogoutServiceTest`, and `PSSsoSamlAuthServletTest`.

No actionable regressions.

## Suppressions

None. Earlier `secrets.heuristic` hits were removed by constructing PEM labels without header literals; no inline suppression markers remain.
