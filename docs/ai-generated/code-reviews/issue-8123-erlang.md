# Erlang review: issue #8123 — Developer API key revoke/delete lifecycle

**Date:** 2026-12-13
**Scope:** Branch diff `origin/main...HEAD` for `fix/issue-8123-apikey-delete-revoke`
**Base:** `main`
**Static command:** `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`
**LLM command:** `agy --mode plan --model gemini-pro-orchestrator-neon` (read-only)

## Static machine review

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 13 analyzed
- Persona: erlang 0.1.1
- Persona source: `~/.local/share/mkd/agents/erlang`

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions**.

All change-class companions per `AGENTS.md` are present and coherent: `IApiKeyScopeAdaptor` + `ApiKeysResource` (`DELETE /developer/apikeys/keys/{name}` returning `204`) + `TestApiKeyScopeAdaptor` Spring stub + `ApiKeysResourceTest`; `ApiKeyScopeAdaptor` + `ApiKeyScopeAdaptorTest`; `apiKeysApi.ts` + `ApiKeysPanel.tsx` + `messages.ts` + Vitest specs; Playwright spec `developer-api-key-revoke.spec.js` (waiting for `developer-api-keys-panel` before the post-reload negative assertion); and `product-docs/8.2/admin/developer-api-keys.md` with stable frontmatter `id`.

### `[NON-BLOCKING]`

- `ApiKeysResource.java` — `catch (Exception e)` after `catch (RuntimeException e)` is unreachable dead code because `requireAdaptor()`, `deleteKey(String)`, and `Response.noContent().build()` declare no checked exceptions. Left as-is for parity with the peer `ApplicationFilesResource.deletePath` shape.
- `ApiKeyScopeAdaptor.java` — `deleteKey` performs an unsynchronized read-modify-write, matching the preexisting `saveKey` class-level design (no new race introduced).
- `ApiKeysPanel.tsx` — the confirm message resolves on every render even when the dialog is closed (`pendingDelete == null`); harmless empty-arg tracking.
- `ApiKeysPanel.test.tsx` — delete `403` maps to `API_KEYS_DELETE_FORBIDDEN` but only `404` is exercised for the delete path.

A first-pass `agy` review flagged a vacuous post-reload assertion in the Playwright spec; it was fixed by waiting for the loaded panel (and failing loudly on an error state) before asserting the deleted row is absent, and the final review above is the rerun on the fixed diff.
