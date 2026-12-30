# Issue #9625 — pre-push local code review

## Pre-push local code review

### Erlang machine review (mkd-code-review analyze --pack percussion --gate advisory --machine-only, sanitized)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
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

LLM review (codex): unavailable (usage limit reached; exit 1 before findings) — agy fallback used instead.

### LLM review (agy / gemini-helium-low) — final round after fixes, sanitized

Reviewed `git diff origin/main...HEAD` (7 files, commit `4d9b1f94c3`).

No actionable regressions.

Earlier rounds (both NON-BLOCKING, fixed before the final run):
- Round 1: `PSAssemblyDesignWs.saveTemplateWs` mutated the managed template (`fromXML`) before preflighting the region rename, so a checked preflight rejection could leave a dirty entity in the session. Fixed by planning the migration against the persisted template and the incoming WS template before `setVersion`/`fromXML`.
- Round 2: `PSAssemblyTemplateRegionRenameHook.PendingMigration.compensate()` passed `PSSerializerUtils.unmarshal(...)` directly to `setRegionBranches`; if unmarshal returned `null`, the page could be saved with null branches. Fixed with a null guard that logs and skips the save.

### Verified clean
- **Order of operations / rollback**: `PSAssemblyDesignWs.saveTemplateWs` preflights `planRegionRenameMigration` against the persisted template and incoming markup before mutating or saving anything; applies page migrations only after the template and site associations are saved; compensates pages on apply failure and registers `TransactionSynchronization.afterCompletion` compensation when the enclosing `saveAssemblyTemplates` transaction does not commit.
- **Fail-safe guards**: ambiguous pairings, pages already carrying the new region id, pages checked out to someone else (unverifiable checkout state fails safe), and unparseable region markup on templates referenced by pages all reject the save with actionable errors before any write.
- **Optional hook wiring**: `PSAssemblyDesignWs` resolves `IPSAssemblyTemplateRegionRenameHook` through an `ObjectProvider` (null when page management is absent) so legacy saves keep working without `sitemanage`; the sitemanage implementation is `@PSSiteManageBean` + `@Lazy`.
- **Tests & docs**: `PSAssemblyDesignWsRegionRenameHookTest` (8 tests: snapshot/preflight order, apply ordering, rejection, apply failure compensation, lazy provider resolution, missing provider) and `PSAssemblyTemplateRegionRenameHookTest` (12 tests mirroring the #9582 save-layer cases plus rollback/commit transaction synchronization, unparseable markup, and idempotency); `product-docs/8.2/admin/developer-templates.md` documents the legacy save-path behavior and notes theme region CSS on this path is not migrated yet.
