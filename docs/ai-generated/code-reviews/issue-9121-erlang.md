# Pre-push local code review — issue #9121

Machine gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, sanitized):

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Suppression adjudication

The first machine run flagged one in-diff `paths.hardcoded_sep` finding in
`ConfigurationCatalogFileStoreTest` (adversarial backup-ID literals). Adjudicated
false positive per AGENTS.md (issue #9121): the literals are traversal inputs
under test, rejected before any filesystem resolution — never path construction.
The hardcoded `/tmp/...` shape was first replaced with a `File.separator`-built
absolute shape, and the remaining traversal literals carry an inline
`// mkd-code-review[paths.hardcoded_sep]` suppression citing #9121. Re-run after
the fix: 0 findings (above).

### LLM review (agy / gemini-helium-low)

`codex review` was unavailable (usage limit reached; recorded, not blocking when
the static gate is clean). Fallback `agy --mode plan --model gemini-helium-low`
(sanitized):

No actionable regressions found in `git diff origin/main...HEAD`.

Summary of review across all 17 changed files:
- **Security & access control**: `history(String key)` calls `requireWriteAccess()` before any lookup (no existence oracle for non-Admin callers). Secrets are masked at the adaptor boundary via `ConfigurationCatalog.maskValue(...)` in both `history` responses and audit logs; `changed` compares raw values internally without leaking them.
- **Path portability & traversal safety**: `ConfigurationCatalogFileStore` uses portable `Path` operations (`parent.resolve(...)`, `normalize()`, `getFileName()`), rejects separators, NUL bytes, parent references, and non-matching prefixes with `IllegalArgumentException` (HTTP 400), and returns `NoSuchFileException` (HTTP 404) for well-formed missing backup IDs.
- **Retention & atomicity**: `pruneBackups` runs after `backup` and deletes only `<name>.bak.*` siblings beyond `MAX_BACKUPS_PER_SOURCE` (20), logging individual deletion failures without failing the triggering write.
- **Companions & tests**: Unit tests cover adaptor, file store, REST resource, and WebUI API/component layers, along with the Playwright E2E spec and `product-docs/8.2/admin/configuration-catalog.md`.
