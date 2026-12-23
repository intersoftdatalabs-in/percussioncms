# Issue #8898 DeveloperUi Batch 3 (H-L) non-en backfill — Erlang pre-push review

Branch `fix/issue-8898-developerui-batch3-hl` vs `origin/main`. Work seat model `deepseek-v4.1-flash` ran the review itself via the skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract.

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

LLM stage skipped by `--machine-only` per operator direction (no local Ollama); the independent LLM review below was run via Codex instead.

### Codex review

No actionable defects were identified in the translation updates or accompanying tests. The focused PSDeveloperMessagesTmxParityTest suite passes with JDK 25.

## Diff audit (Work seat)

- 319 Batch 3 H-L missing-all-21 keys back-filled across all 21 ship-matrix
  locales: 6,699 non-blank TUVs added; all 383 H-L Developer keys now carry
  all 21 locales; Batch 1/2 slices untouched.
- Protected-token sweep on all 319 keys: every embedded executable literal,
  extension/FQN path, URL, dotted/underscore/camel identifier, key=value
  fragment, MessageFormat placeholder, ALLCAPS acronym and numeric ID stays
  byte-identical in every locale; only surrounding prose is translated.
  Prose slash-pairs `input/output` and `pre/post` translate naturally.
- Technical/example segments pinned verbatim in all 21 locales: `ltr`,
  `items`, `ITEMS.NAME:asc`, `id, orderId, customerName` (machine translation
  had rendered `ltr` as litres in several locales).
- Closed-vocabulary mode literals preserved byte-identically in all 21
  locales (initial Codex review P2, fixed in `0ced2366a7`): icon strategy
  modes `none`/`specified`/`fromFileField` (both icon hint variants and the
  icon-upload success message) and the display-control / choice-source
  "Type none" token. `batch3DeveloperTranslations_preserveModeLiterals`
  guards all 5 keys x 21 locales.
- Fixed 4 pre-existing H-L `Loading ACL…` segments (ar/fr/hi/ru) that had
  translated the `ACL` token, and restored `ACL`/`JSON`/path token separation
  in the zh-cn/zh-tw segments flagged by the embedded-literal guard.
- `zh-tw` derived from `zh-cn` with OpenCC `s2tw`; `lou` seeded offline via
  `i18n_lou_draft.py` draft seed.
- `i18n_translate.json`: +5,996 entries added, cache synced for the H-L
  back-fill and mode-literal repairs; the shared `Import XML` hi cache entry
  is restored to the CmsUi translation so `PSDesignMessagesTmxParityTest`
  stays green (two TMX catalogs ship different hi renderings for that shared
  en-us string).
- Standalone JDK 25 `cd modules/perc-i18n && ../../mvnw clean package`:
  BUILD SUCCESS, Tests run: 205, Failures: 0, Errors: 0, Skipped: 0
  (`PSDeveloperMessagesTmxParityTest` 16/16, `PSTmxCatalogIntegrityTest`
  6/6). Only pre-existing javadoc warnings on untouched
  `PSLocaleCodeMigrator`/`PSLocaleCodeRewrite`.
