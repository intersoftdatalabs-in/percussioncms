<!--
Copyright (c) 2026 Intersoft Data Labs, Inc.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-->

# Issue #9320 — Pre-push local code review

## Erlang static gate (`mkd-code-review analyze --machine-only`)

Machine-only mode (no local Ollama per operator direction; LLM stage skipped,
does not block when machine-governed in-diff findings are zero).

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 44 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:781 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateInteger` cognitive=24 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review (final round)

No actionable regressions were identified in the changes against the specified merge base. All 30 focused frontend tests passed; the Java module suites were not rerun.

### Codex review — rounds 1–5 (all findings fixed in-diff)

- Round 1 [P1]: trusted-device issuance raced OIDC back-channel logout and
  stamped the post-logout SESSION_VERSION. Fixed: issuance moved inside the
  MFA session lock in `PSAuthServlet.finalizeMfaSession` and binds to the
  finalized session's stamped SESSION_VERSION.
- Round 2 [P1]: trusted-device validation→finalization race allowed a session
  surviving a concurrent SESSION_VERSION bump. Fixed: validated version is
  carried via request attribute and `finalizeAuthenticatedSession` rejects
  completion when the version changed; regression tests added.
- Round 2 [P2]: Playwright spec cleared the trusted cookie before asserting
  post-revoke challenge enforcement. Fixed: spec restores the revoked cookie.
- Round 3 [P2]: validation ignored a failed conditional touch after a
  concurrent profile revocation. Fixed: touch must update exactly one ACTIVE
  row; regression test added.
- Round 4 [P2]: panel revocation feedback used the always-English server
  message, shadowing localized TMX strings. Fixed: localized
  `message(PROFILE_MSG...)` used directly.
- Round 5: no actionable regressions.

