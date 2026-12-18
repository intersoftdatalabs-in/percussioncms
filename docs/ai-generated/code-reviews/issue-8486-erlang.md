# Pre-push local code review — issue #8486 (batch-A explorer translations, first 60 keys)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java:61 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `allContentExplorerKeys_areCatalogedInCmsUiTmx` cognitive=35 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon) — run 1 (before de fix)

Reviewed `git diff origin/main...HEAD` (commit `1861b7d07e`, 3 files: [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx), [i18n_translate.json](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/scripts/cache/i18n_translate.json), and [PSExplorerMessagesTmxParityTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java)).

### Findings

- **[BLOCK]** [CmsUi.tmx:30005](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L30005) (and matching cache entry [i18n_translate.json:14678](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/scripts/cache/i18n_translate.json#L14678)): The newly added `de` translation for `perc.ui.explorer@Could not rename the cloned copy of {name} to {newName}; the copy remains at {copy}. Retry the rename or open the destination folder to find it.` leaves the middle clause untranslated in English:
  `Die geklonte Kopie von {name} konnte nicht in {newName} umbenannt werden. the copy remains at {copy}. Versuchen Sie die Umbenennung erneut oder öffnen Sie den Zielordner, um ihn zu finden.`
  Translate that clause (e.g., `die Kopie verbleibt unter {copy}.`) in both `CmsUi.tmx` and the matching cache key `3fd9dc28253eb898e55a21adc85d82ab46ca469f972998f191583c3c6dc55a26` so German users do not see a half-English error message and the cache stays in sync.

- **[NON-BLOCKING]** [CmsUi.tmx:30](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L30) / [PSExplorerMessagesTmxParityTest.java:234](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java#L234) (preexisting / out-of-scope): `nb` is back-filled for these 60 keys (joining 2,585 preexisting `nb` TUVs on `origin/main`), but `nb` is not declared as a `<prop type="supportedlanguage">` in any TMX `<header>`, so `PSTmxResourceBundle.addResourcesToCache` skips `xml:lang="nb"` buckets at runtime until `nb` is registered across the TMX header, `RXLOCALE`, and `RXLOCALEFORMAT`.

### Verification Performed
- `xmllint --noout modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx`: valid XML.
- Verified all 60 changed `<tu>` elements: 0 existing TUVs modified/removed, 600 `(tuid, lang)` pairs added, 0 duplicate `xml:lang` attributes, 0 placeholder mismatches, and 0 cache mismatches against `i18n_translate.json`.
- `./mvnw -pl modules/perc-i18n test`: 124 tests run, 0 failures, 0 errors, 0 skipped.

### LLM review (agy / gemini-pro-orchestrator-neon) — run 2 (after de fix, commit 9791926a4d)

**no actionable regressions** (0 `[BLOCK]` findings).

### Findings

- `[NON-BLOCKING]` [CmsUi.tmx:29945](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L29945) — In `perc.ui.explorer@Use Rename Site to rename a site. Folder Rename does not rename sites.`, the machine-translated `fr`, `nl`, `sv`, and `nb` segments leave the UI action phrase `"Folder Rename"` in English while translating `"Rename Site"`. Minor MT polish nit; XML, placeholders, and cache sync are unaffected.
- `[NON-BLOCKING]` [CmsUi.tmx:31-88](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L31-L88) — Preexisting/out-of-scope: `nb` is not listed as a `<prop type="supportedlanguage">` in the TMX `<header>` (already has 2,585 `<tuv xml:lang="nb">` entries on `origin/main`).

### Verification Summary

- **Diff scope**: 3 files (`CmsUi.tmx`, `i18n_translate.json`, `PSExplorerMessagesTmxParityTest.java`), 60 `perc.ui.explorer@` keys × 10 batch-A locales (`de`, `es`, `fr`, `it`, `nl`, `pt`, `sv`, `nb`, `pl`, `tr`).
- **XML & TMX integrity**: `xmllint --noout modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` passed; 0 duplicate `tuid` or `xml:lang` entries introduced; all 600 added `<seg>` values are non-blank and preserve exact `{placeholder}` tokens.
- **Cache sync**: [i18n_translate.json](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/scripts/cache/i18n_translate.json) is valid JSON, strictly additive (`+590 / -0`), and matches all 600 added TMX segments (including the `9791926a4d` German clone-rename fix).
- **Tests**: [PSExplorerMessagesTmxParityTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-a/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java#L168-L272) guards the exact 60 modified keys (all present in `WebUI/src/main/ts/contentExplorer/messages.ts`, so placeholder parity is also enforced). `./mvnw -pl modules/perc-i18n test` passed (124 tests, 0 failures, 0 errors).
