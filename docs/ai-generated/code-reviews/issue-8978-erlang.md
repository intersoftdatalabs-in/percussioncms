# Pre-push review — issue #8978 (SSO IdP config model, REST & Admin UI)

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 27 analyzed
- In-diff: 2 finding(s); preexisting: 0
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

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:220` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:229` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

## Pre-push local code review

### Codex review

Independent LLM review via `codex review --base origin/main -c model_reasoning_effort=medium`
(8 rounds; every in-diff finding below was fixed and re-reviewed):

- Round 1: [P1] CXF service-bean registration missing for `restSsoIdpConfigsResource`;
  [P1] flat PUT body incompatible with UNWRAP_ROOT_VALUE mapper (now wrapped, wire tests);
  [P2] registry lost updates under concurrency (now serialized transactions + test).
- Round 2: [P1] Jackson 3 (`tools.jackson`) import in wire test; [P1] production
  `{"ArrayList":[...]}` list envelope not unwrapped in the UI (now handled + tested).
- Round 3: [P2] secret whitespace trimmed (now preserved exactly, both sides);
  [P2] server-side `index.jsp` ADMIN_TABS missing `sso` (both dual-tree copies synced).
- Round 4: [P2] corrupt registry could be destructively overwritten (mutations now
  fail closed with 500); [P2] bracketed IPv6 loopback rejected (normalized both sides).
- Round 5: [P2] secure-dir path missing trailing separator (cluster key bypassed);
  [P2] no key-rotation re-encryption (rotation listener added, peer pattern).
- Round 6: [P1] lock-order inversion deadlock between save and rotation listener
  (listener now hands off asynchronously; prompt-return regression test).
- Round 7: [P2] startup rotation fires before listener registration (post-registration
  reconciliation added + migration test).
- Round 8 (final): "No actionable defects were identified in the changes relative to
  the supplied merge base."

Erlang suppressions in this diff (verified false positives, recorded per AGENTS.md):
2x `secrets.heuristic` on fake fixture PEM values in `SsoIdpConfigAdaptorTest.java`
(lines ~206/~215, adjudicated #8978 — the fixtures prove plaintext never reaches disk).
LLM stage of mkd-code-review skipped (`--machine-only`, no local Ollama per operator
direction 2026-11-22); the independent Codex review above is the LLM gate.
