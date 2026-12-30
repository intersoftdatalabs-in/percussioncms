# Issue #9582 — pre-push local code review

## Pre-push local code review

### Erlang machine review (mkd-code-review analyze --pack percussion --gate advisory --machine-only, sanitized)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low) — round 2, sanitized

Codex review was unavailable this seat (usage limit reached; exit 1 before findings), so the agy plan-mode fallback ran. Round 1 reported no actionable regressions and one NON-BLOCKING hardening note (unsafe new region ids written into markup carriers), fixed in be9ed667d4. Round 2 (below) reported no [BLOCK] findings and two NON-BLOCKING nits, addressed in 7650c2eec4.

Reviewed `git diff origin/main...HEAD` (commits `8d0d30cc06`, `be9ed667d4`).

No actionable regressions (`[BLOCK]` findings).

### `[NON-BLOCKING]`
- [PSRegionRenameUtils.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/data/PSRegionRenameUtils.java#L418-L420): `changed |= applyToAttributes(region, oldId, newId);` is immediately followed by `changed = true;`, so the `|=` result is always overwritten (harmless, since `applyToAttributes` still runs for its side effect).
- [PSTemplateService.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSTemplateService.java#L790-L793): unrelated Javadoc rewrap on `validateForSave`.

### Verified clean
- **Safety / injection**: `SAFE_REGION_ID` (`[A-Za-z][A-Za-z0-9_.-]*`) is enforced in both `detectRegionRenames` (routing unsafe targets to `ambiguousRemovedIds`) and `applyRegionRenames` (defense in depth), and `rewriteRegionMacros` uses `Matcher.quoteReplacement`.
- **Atomicity / guards**: `planRegionRenameMigration` preflights every affected page (ambiguous pairings, target-id collisions, checkout state failing safe on error, and XML marshal/unmarshal preflight) before `templateDao.save`, and `migratePageRegionBranches` restores the stored template and already-migrated pages best-effort on partial failure.
- **Set mutation**: `applyToAssociations` rebuilds the `Set<PSRegionWidgets>` after updating `regionId`.
- **Tests & docs**: `PSRegionRenameUtilsTest`, `PSRegionRenameMergeTest`, and `PSTemplateServiceRegionRenameMigrationTest` cover pairing, rewriting, idempotency, unsafe IDs, merge-layer behavior, guards, compensation, and blank-id create-on-save; [design-templates.md](product-docs/8.2/admin/design-templates.md) is updated to match.

### Codex review

LLM review (codex): unavailable (usage limit reached) — agy fallback above used instead; static Erlang gate clean.
