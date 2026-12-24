# Issue #9018 — pre-push code review

## mkd-code-review (machine-only)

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

### LLM review (agy / gemini-helium-low)

_codex review attempted first and unavailable: usage limit reached (recorded, not blocking per work.md step 6a). Agy fallback below._

**Review summary for `origin/main...HEAD`** (`62230b77ce` — backfill 49 `perc.ui.design.modern@*` DnD keys for #9018)

**No `[BLOCK]` findings.**
- [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) parses cleanly as well-formed XML (`5816` `<tu>` entries, all unique, no duplicate `perc.ui.design.modern@*` keys).
- [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json) parses cleanly as valid JSON.
- [PSDesignModernDndKeysTmxTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSDesignModernDndKeysTmxTest.java) uses portable `Path`/`Paths.get(...)` resolution, disables DOCTYPE declarations in `DocumentBuilderFactory`, and has meaningful behavioral assertions (exact single `<tu>` per key, `en-us` fallback parity, all 21 non-en ship-matrix locales non-blank, placeholder preservation, and reviewed sense pins).

**`[NON-BLOCKING]` findings:**
- [CmsUi.tmx:37024](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L37024) — Minor indentation nit: `<tu tuid="perc.ui.design.modern@Add to selected region">` has 6 leading spaces instead of 4 like neighboring entries.
- [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json) — Three existing Telugu cache entries (`10cbfa60…`, `34f71dad…`, `ee7dbc8e…`) were rewritten in-place; these appear unrelated to the #9018 DnD backfill (likely a side effect of running the translation cache script).

**Note:** Tests were not executed in this review turn (diff/static inspection + XML/JSON validation only).

_Adjudication of the two [NON-BLOCKING] notes: (1) the CmsUi.tmx indentation nit was fixed in the follow-up commit. (2) The rewritten Telugu cache entries are the repair_tmx_escape_artifacts.py sync for the 12 new te segments in this change (literal u200c artifacts repaired per #6173 rules, cache kept in agreement with TMX) — related to this diff, not unrelated churn._
