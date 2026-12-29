# Issue #8487 batch-B slice 4 — Erlang pre-push review

Branch `fix/issue-8487-backfill-explorer-batch-b` vs `origin/main`. Work seat model `muse-ember-1.1` ran the review itself via the skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract.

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

LLM stage skipped by `--machine-only` per operator direction (no local Ollama); the independent LLM review below was run via Codex primary.

### Codex review

No actionable defects were found. Added translations preserve placeholders and match the shared cache; the targeted parity tests and Maven package build passed under JDK 25.

## Independent diff audit (Work seat)

- Scope: next 60 `perc.ui.explorer@` keys in `CmsUi.tmx` document order missing `ar` after `No pages or assets were moved` (through `That site name is not valid. Use letters, digits, spaces, hyphens, or underscores.`), across the ten batch-B locales `ar, bn, he, hi, ja-jp, ru, te, uk, zh-cn, zh-tw`, via `i18n_translate_direct.py --tuid-prefix perc.ui.explorer@ --batch-size 25` per-locale doc-order limits.
- Exactly 60 `<tu>` entries changed; +598 TUVs added (`ru` already carried `Item`/`Target site`); 0 pre-existing `<seg>` texts modified or removed (verified cell-by-cell vs base TMX).
- Placeholder parity: 6 bn/hi engine cells initially translated placeholder names (`{details}`, `{count}`, `{names}`); restored in TMX + cache with count-checked exact replacements; final scan of all 598 new cells: 0 placeholder mismatches, 0 blanks.
- Telugu ASCII `u200c` escape artifacts (29 occurrences in new te cells, dropped-backslash ZWNJ from engine output) converted to real U+200C in TMX + cache; `PSTmxCatalogIntegrityTest` green.
- Interleaved doc-order extras (52 bn/hi/te/zh-tw cells for ar-complete keys such as `Schedule`/`OK`/`Removed`) were filled en route to the slice tail, then reverted to keep the slice exact (they also moved `PSCrossNamespaceVariantTmxParityTest` Removed/hi pin and shared cache entries serving other namespaces; 32 shared base cache entries restored verbatim).
- `zh-tw` derived from `zh-cn` via OpenCC `s2tw` (60 slice cells; 4 legitimately identical-script segments); cache-seeded then inserted through the script cache path (0 engine calls for zh-tw).
- Cache: +550 net entries vs base (598 cells; remainder cache hits); all slice TMX segments agree with cache (admin cache-agreement tests green).
- `PSExplorerMessagesTmxParityTest` pin extended 180 -> 240 keys.
- Full module suite (`cd modules/perc-i18n && ../../mvnw package`, JDK 25): Tests run: 349, Failures: 2, Errors: 0. Both failures proven baseline-on-main and deduped to open sibling PRs, not fixed here: `PSDesignArchitectureMessagesTmxParityTest` (read-only hint key absent at base; PR #9183) and `PSZhTwTraditionalTmxTest` (DeveloperUi.tmx `perc.ui.developer@Catalog...` identical zh-cn/zh-tw seg at origin/main; PR #9180). All other 347 tests pass, including `PSExplorerMessagesTmxParityTest` batch-B pin, `PSTmxCatalogIntegrityTest`, `PSCrossNamespaceVariantTmxParityTest`, and cache-agreement tests.
- Remaining explorer missing after slice 4: ar 812, bn 859, he 812, hi 845, ja-jp 812, ru 811, te 857, uk 812, zh-cn 812, zh-tw 816. Issue stays open with these counts.
# Issue #8487 final batch-B slice — Erlang pre-push review

Branch `fix/issue-8487-explorer-batch-b-i18n` vs `origin/main`. Work seat model `muse-ember-1.1` ran the review itself via the skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract.

## mkd-code-review (machine-only, gate advisory)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

LLM stage skipped by `--machine-only` per operator direction (no local Ollama); the independent LLM review follows after Codex/agy runs.
