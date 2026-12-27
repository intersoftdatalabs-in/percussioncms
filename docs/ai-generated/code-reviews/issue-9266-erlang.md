# Issue #9266 — Erlang / codex pre-push review

Branch: `fix/issue-9266-i18n-parity-pins` against `origin/main`.

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by operator direction; no local Ollama).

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

### Codex review

No actionable defects were found. The translation unit covers all 21 non-English ship locales, and the updated parity counts match the resources. The Maven package build passed with all 13 affected tests passing.

Review corrections applied before the codex pass (translation-sense review against sibling editor/assembly catalog segments; all cache entries synced):

- fr: "état de paiement" (payment) -> "état d'extraction" and "planification" -> "calendrier", matching sibling `perc.ui.editor@Check Out` / schedule keys.
- ru: "состояние оформления заказа" (order checkout) -> "состояние извлечения"; "Расписание сохранено" matching `Schedule saved.`.
- uk: "стан виписки" -> "стан вилучення".
- es: "estado de salida" (exit) -> "estado de extracción"; lowercase clause after semicolon.
- tr: "kullanıma alma durumu" -> "teslim alma durumu", matching sibling check-out vocabulary.
- ar: "الجدول الزمني" + "يتم الاحتفاظ بتغييراتك" aligned with sibling schedule/preserved wording.
- zh-cn/zh-tw: "时间表已保存" aligns with `Schedule saved.`; zh-tw derived via OpenCC s2tw.
- te: two literal ASCII `u200c` artifacts repaired to real U+200C (virama positions) via the checked-in repair rules (repair was applied to the new segment only; unrelated cache entries were restored so the cache diff stays scoped).

Verification: `cd modules/perc-i18n && JAVA_HOME=<jdk25> ../../mvnw package` -> BUILD SUCCESS, Tests run: 360, Failures: 0, Errors: 0, Skipped: 0 (full module suite).
