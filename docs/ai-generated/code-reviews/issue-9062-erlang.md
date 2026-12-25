# Pre-push local code review — issue 9062 (Slice 2 typed config writes)

Machine gate (`mkd-code-review analyze --pack percussion --gate advisory --machine-only`, no Ollama):

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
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

Codex (`codex review`) was unavailable (usage limit); agy fallback used per contract.

**Review of `git diff origin/main...HEAD` (`ccd041f968`)**

No `[BLOCK]` findings.

### [NON-BLOCKING]
- [ConfigurationCatalog.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java#L320): `value.split(",")` omits the negative limit (`split(",", -1)`), so a trailing comma like `"a,b,"` silently drops the empty trailing token instead of rejecting it as a blank list entry (whereas `",a"` and `"a,,b"` are rejected).

### Summary of checks
- **Validation & injection safety**: Pure pre-write validation in `ConfigurationCatalog.validateAndNormalize`; integers bounded per key, booleans preserve `yes`/`no` vs `true`/`false`, CR/LF (and NUL for strings/paths) rejected.
- **RBAC & secret handling**: Writes and rollback require Admin (`requireWriteAccess()`); reads remain Admin/Designer. Blank/`********` on secret writes keeps the stored value without writing/auditing; audit records and responses mask secret values via `ConfigurationCatalog.maskValue`.
- **Persistence & portability**: `ConfigurationCatalogFileStore` uses portable `Path` joins, sibling backups, same-directory temp files + `ATOMIC_MOVE` with fallback, and best-effort backup restore on failure. XML parsing/serialization uses `PSSecureXMLUtils`.
- **Change-class completeness**: Includes REST resource/DTO/adaptor + Spring test stub (`TestConfigurationCatalogAdaptor`), sitemanage adaptor write tests, WebUI API/component updates and tests, Playwright spec (`admin-config-catalog.spec.js`), and `product-docs/8.2/admin/configuration-catalog.md`.

### Post-review fix

- The [NON-BLOCKING] trailing-comma list-validation nit above was fixed in the same branch (`value.split(",", -1)` in `ConfigurationCatalog.validateAndNormalize`) with a regression assertion in `ConfigurationCatalogAdaptorWriteTest.invalidTypedValuesRejectedBeforeAnyFileWrite`; focused reactor re-run green (11 tests).
