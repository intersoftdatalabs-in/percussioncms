# Pre-push local code review — issue #8487 (batch-B explorer translations, first 60 keys)

Refreshed after rebasing onto `origin/main` (`31f06911f0`, which includes the
#8502 batch-A merge): the shared cache `i18n_translate.json` conflict was
resolved as the union of batch-A (590 entries) and batch-B (600 entries);
`CmsUi.tmx` and `PSExplorerMessagesTmxParityTest.java` hunks auto-merged.

## Static gate (mkd-code-review 0.4.0, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions** (0 `[BLOCK]` findings).

### Verification
- **XML & TMX integrity** ([CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx)): `xmllint --noout` exits `0`. Exactly 60 `<tu>` entries modified, adding 600 inline `<tuv>` elements (60 keys × 10 Batch-B locales: `ar`, `bn`, `he`, `hi`, `ja-jp`, `ru`, `te`, `uk`, `zh-cn`, `zh-tw`). Zero removed or altered preexisting `<tuv>`s, zero duplicate `xml:lang` tags per `<tu>`, zero blank or untranslated segments, zero double-escaped entities, and intact `{placeholder}` tokens across all 600 translations.
- **Translation cache parity** ([i18n_translate.json](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/scripts/cache/i18n_translate.json)): Valid JSON; 600 keys added, 0 removed, 0 modified; exact multiset match with the 600 added `<seg>` values in `CmsUi.tmx` (per [modules/perc-i18n/AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/AGENTS.md)).
- **Behavioral tests** ([PSExplorerMessagesTmxParityTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java#L337-L451)): `BATCH_B_8487_ENGLISH` matches the 60 modified TUs in exact document order. `./mvnw -pl modules/perc-i18n test` passes all **127** tests (0 failures, 0 errors, 0 skipped), including `PSExplorerMessagesTmxParityTest`, `PSTmxCatalogIntegrityTest`, and `PSZhTwTraditionalTmxTest`.
- **Repo gates**: No agent-rule files modified, no cross-platform path/file I/O defects, and no `product-docs/` update required for an existing-key translation backfill.

### Non-blocking findings
- `[NON-BLOCKING]` [PSExplorerMessagesTmxParityTest.java:416-451](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java#L416-L451): `batchBLocales_haveNonBlankCoverageForBatch8487Keys` duplicates the TMX parsing and gap-check loop from `batchALocales_haveNonBlankCoverageForBatch8486Keys` ([PSExplorerMessagesTmxParityTest.java:237-272](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java#L237-L272)); could share a small private helper in a future cleanup.
- `[NON-BLOCKING]` [issue-8487-erlang.md:31-43](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/docs/ai-generated/code-reviews/issue-8487-erlang.md#L31-L43): Review report links point to a local worktree path (`file://~/.opencode/worktrees/.../night-cycle-lane-a/...`), and the cited line range (`#L231-L337`) and test count (`125`) are slightly stale after rebase onto `#8486` (now `#L337-L451` and `127` tests).
- `[NON-BLOCKING]` [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261218/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx): Machine-translated `ru` segment for `perc.ui.explorer@Take down (unpublish) {name} from its site?` reads `Удалить (отменить публикацию) пользователя {name} с его сайта?` (inserts `"пользователя"` / "user" before `{name}`, though `{name}` is a content item); safe to leave as-is or refine in a translation QA pass.
