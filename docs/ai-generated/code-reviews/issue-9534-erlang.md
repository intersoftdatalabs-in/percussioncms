# Pre-push local code review — issue #9534

HA SSO state store (2/2): DB-backed OIDC/SAML session registries & revocation tombstones.
Base: `origin/main`. Erlang static gate (`mkd-code-review analyze --pack percussion
--format markdown --gate advisory --machine-only`), LLM stage skipped in machine-only
mode per operator direction (no local Ollama). Sanitized via
`scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

unavailable (codex usage limit reached); fell back to `agy` (`gemini-helium-low`, read-only plan mode) per the night-gates contract.

### LLM review (agy / gemini-helium-low)

No `[BLOCK]` findings.

### `[NON-BLOCKING]`

- [PSSsoStateStoreDao.java](system/services/src/com/percussion/services/auth/impl/PSSsoStateStoreDao.java#L335-L337) and [PSSsoStateStoreDao.java](system/services/src/com/percussion/services/auth/impl/PSSsoStateStoreDao.java#L431-L433) (mirrored in [PSInMemorySsoStateStore.java](system/services/src/com/percussion/services/auth/sso/impl/PSInMemorySsoStateStore.java#L194-L195) and [PSInMemorySsoStateStore.java](system/services/src/com/percussion/services/auth/sso/impl/PSInMemorySsoStateStore.java#L255-L256)): `recordSessionRegistration` and `recordSessionRevocation` hash `subject` and `sessionKey` without `StringUtils.trimToNull(...)`, whereas `findSessionRegistrations` / `isSessionRevoked` trim (and `findSessionRegistrations` treats blank as `null`). Both servlet registries already trim before calling the store, so this is only a latent inconsistency for direct `IPSSsoStateStore` callers.
- [PSSsoOidcSessionRegistry.java](system/src/main/java/com/percussion/servlets/PSSsoOidcSessionRegistry.java#L329-L336) and [PSSsoSamlSessionRegistry.java](system/src/main/java/com/percussion/servlets/PSSsoSamlSessionRegistry.java#L218-L225): when the post-insert `storeIsRevoked(...)` check aborts registration, the `Registration` binding listener attribute stays on the `HttpSession` (harmless, since `remove(id)` is a no-op when the session later unbinds).

All required companions are present and consistent: `cmsTableDef.xml`, JPA entities, `PSAuthSecurityDao` schema checks, hermetic H2 `persistence.xml`/`schema.sql`, `product-docs/8.2/admin/authentication-mfa.md`, and behavioral unit/hermetic tests covering cross-node resolution, tombstones, restart survival, pruning, eviction, and outage propagation.

Disposition: both non-blocking findings fixed in the follow-up commit (shared `hashOrNull` trim normalization in both store implementations; refused registrations drop the listener attribute). Erlang static gate re-run clean (0 findings) after the fix.
