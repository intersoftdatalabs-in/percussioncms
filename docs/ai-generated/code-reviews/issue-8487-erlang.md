# Issue #8487 batch-B slice 3 — Erlang pre-push review

Branch `fix/issue-8487-batch-b-explorer-slice-3` vs `origin/main`. Work seat model `deepseek-v4.1-flash` ran the review itself via the skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract.

## mkd-code-review (machine-only, gate advisory)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._


LLM stage skipped by `--machine-only` per operator direction (no local Ollama); the independent LLM review below was run via Codex primary, which reported a usage limit (`codex` unavailable), so the `agy` fallback ran instead.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (`45c303b214`, 3 files: [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json), [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx), [PSExplorerMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java)):

- `CmsUi.tmx` parses as valid XML; all 60 updated TU lines have non-empty `<seg>` values, no duplicate `xml:lang` attributes within added fragments, and consistent `{...}` placeholders across added locales.
- `i18n_translate.json` parses as valid JSON.
- `PSExplorerMessagesTmxParityTest` passes (`cd modules/perc-i18n && ../../mvnw -o -Dtest=PSExplorerMessagesTmxParityTest test` → 13/13 passed, 0 failures/errors/skipped).

## Independent diff audit (Work seat)

- Scope: next 60 `perc.ui.explorer@` keys in `CmsUi.tmx` document order missing `ar` after `Compact` (through `No pages or assets were moved`), across the ten batch-B locales `ar, bn, he, hi, ja-jp, ru, te, uk, zh-cn, zh-tw`.
- Exactly 60 `<tu>` entries changed; +600 TUVs added; 0 pre-existing `<seg>` texts modified or removed; 0 duplicate `tuid`; 0 duplicate `xml:lang` per `<tu>`.
- Placeholder parity: 0 mismatches (same placeholder token order as `en-us` for all 600 new segments); 0 blank segments; 0 `u200c`/`u200b` escape artifacts.
- `zh-tw` derived from `zh-cn` via OpenCC `s2tw` (60/60 match; 1 segment legitimately identical script; `PSZhTwTraditionalTmxTest` 3/3 green).
- Cache: `i18n_translate.json` +540/-0/0-changed vs `origin/main` (the 6 keys x 10 locales already cached identically); all 600 slice entries agree with the injected TMX segments.
- `PSExplorerMessagesTmxParityTest` pin extended 120 -> 180 keys; `PSExplorerMessagesTmxParityTest` 13/13, `PSTmxCatalogIntegrityTest` 6/6, `PSZhTwTraditionalTmxTest` 3/3 green.
- Module suite (`cd modules/perc-i18n && ../../mvnw clean package`): 318/320 pass; the 2 failures are pre-existing on `origin/main` from open PR #9084 (`PSAssemblyMessagesTmxParityTest` missing 25 `perc.ui.assembly@` keys, `PSDesignArchitectureMessagesTmxParityTest` missing 18 `perc.ui.design.modern@` keys), confirmed absent on `origin/main` and untouched by this diff.
- Translation provenance: translate-shell engine rate-limited (HTTP 429) and MyMemory quota exhausted from this host at run time; segments authored in-seat using shipped catalog terminology, seeded into the checked-in cache, then injected through the sanctioned `i18n_translate_direct` cache/insert path with `batch_size=25` (0 engine calls).
