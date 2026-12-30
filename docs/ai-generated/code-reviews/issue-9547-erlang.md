# Pre-push local code review — issue #9547

Residual: migrate OIDC pending logins onto IPSSsoStateStore (from #9533).
Base: `origin/main`. Erlang static gate (`mkd-code-review analyze --pack percussion
--format markdown --gate advisory --machine-only`), LLM stage skipped in machine-only
mode per operator direction (no local Ollama). Sanitized via
`scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review (rounds 1-2; round 3 unavailable — usage limit)

Round 1 (`[P1]` + `[P2]`, fixed before PR):

- `[P1]` Revalidate CMS ownership before completing account linking — linking start/callback now
  requires the current authenticated CMS session to match the pending `linkingUserName` both
  before the token exchange and again before linking (`authenticatedAs`); covered by
  `linkingCallbackRejectsWhenAuthenticatedSessionIsMissingOrMismatched`.
- `[P2]` Preserve browser bindings across concurrent login starts — replaced the merged
  state-list cookie with per-handshake `PERC_OIDC_STATE_<hash>` cookies (one per pending state),
  so concurrent starts never overwrite each other's binding; the concurrent test starts two logins
  with an empty cookie jar and proves both bindings survive.

Round 2 (`[P2]`, fixed before PR):

- `[P2]` Bound and clear per-handshake browser cookies — the callback clears the matching binding
  cookie when it consumes the state, and login start caps outstanding state cookies at 8 by
  clearing an existing cookie at capacity; both covered by tests.

Round 3: `codex review` hit the ChatGPT usage limit, so `agy` (`gemini-helium-low`, read-only
plan mode) was used per the night-gates fallback contract.

### LLM review (agy / gemini-helium-low)

No `[BLOCK]` findings. Two `[NON-BLOCKING]` notes:

- `takePendingLogin` consumes the shared pending transaction before checking the browser binding
  cookie. This is intentional single-use behavior matching the SAML #9533 burned-on-mismatch
  semantics, and the OIDC `state` value is a high-entropy server-generated token.
- `rememberPendingState` clears excess binding cookies in request cookie order, which browsers do
  not strictly guarantee as creation order, so the "oldest" wording in the product docs was
  approximate; the docs now say an existing cookie is cleared at the bound.
