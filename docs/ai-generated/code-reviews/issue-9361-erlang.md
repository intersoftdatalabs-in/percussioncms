# Pre-push code review — issue #9361 (OIDC private_key_jwt client authentication)

## mkd-code-review (machine-only static gate)

## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:1540 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `refreshOidcDiscovery` cognitive=36 (max 20), cyclomatic=28 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:314` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:323` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

## Independent LLM review — Codex

### Codex review, round 1 (findings addressed in commit)

The patch blocks a supported Automatic configuration in the UI and does not produce the certificate-identification header needed for the advertised Entra integration. The focused frontend suites passed all 89 tests, but do not cover these scenarios.

Full review comments:

- [P2] Allow keypair-only providers to remain on Automatic — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261229T101922Z/WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx:342-348
  When a provider has a signing keypair but no client secret, selecting Automatic still triggers the client-secret-required error. Consequently, administrators cannot switch a working private_key_jwt provider to discovery-driven authentication or edit an Automatic keypair-only provider created through the API. The server explicitly accepts this configuration; make the UI validation honor the same Automatic-with-keypair exemption.

- [P2] Include a certificate thumbprint for Entra client assertions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261229T101922Z/projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcClientAssertionSigner.java:106-109
  For Microsoft Entra ID certificate-upload registrations, which the new setup documentation explicitly advertises, the assertion needs an X.509 certificate thumbprint header (`x5t` or `x5t#S256`). The RFC 7638 public-key thumbprint emitted solely as `kid` is not that identifier, so uploading the configured certificate does not make these assertions authenticate successfully. Emit the supported certificate-thumbprint header and cover certificate-based key selection in an interoperability test; the current mock verifies against a directly supplied public key and misses this failure.

### Codex review, round 2 (finding addressed in commit)

Automatic-mode saves can discard signing credentials that client-side validation accepts. The existing focused frontend suites passed all 90 tests, but do not cover this transition.

Review comment:

- [P2] Include newly supplied signing material in Automatic saves — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261229T101922Z/WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx:584-587
  When an administrator selects Private key JWT, enters a signing pair, then switches to Automatic before saving, validation accepts the pair and waives the client-secret requirement, but payload construction drops both signing fields. Creating a secret-less Automatic provider therefore fails server-side despite passing client validation; editing an existing provider silently discards the newly entered pair. Include supplied signing material for Automatic mode as well, consistently with its validation and discovery-based authentication support.

### Codex review, round 3 (post-fix)

No actionable defects were identified in the changes relative to the supplied merge base. The focused WebUI suites passed all 91 tests; backend and live integration suites were not rerun.
