# Issue #9234 — Erlang / codex pre-push review

Branch: `fix/issue-9234-configcatalog-tmx-backfill` against `origin/main`.

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by operator direction; no local Ollama).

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

### Codex review

No actionable defects were identified. The 31 added translation units parse successfully, preserve placeholders, include all expected locales, and agree with the translation cache; the parity-test counts match the additions.

Earlier codex review rounds (all in-diff [P2] findings fixed and re-reviewed; final round above found no
actionable defects):

- Round 1 — `Pending restart since {0} by {1}`: `{1}` is the actor (`changedBy`), but fr/hi/ja-jp/pl/pt/tr/uk/zh-cn/zh-tw rendered it as a deadline (`d'ici`, `até`, `至`, `до`, `kadar`, `までに`). Fixed to the actor sense, cache synced, pinned in `SENSE_PINS`.
- Round 2 — `Close audit` hides the audit panel, but de/he/fr/ja-jp/nb/sv rendered "close" as complete-the-audit / near-or-tight audit. Fixed to the dismiss-panel verb, cache synced, pinned in `SENSE_PINS`.
- Round 3 — `Since (ISO-8601)` used the causal "because" sense in bn/hi/ru/uk and hi transliterated the `ISO-8601` literal in Since/Until. Fixed to temporal wording + literal restored, cache synced, `ISO-8601` added to the embedded-literal guard, pinned in `SENSE_PINS`.
- Round 4 — `Before (masked)` / `After (masked)` used a face-covering sense in he/ru/uk/zh-cn/zh-tw. Aligned to the sibling data-masking vocabulary (`Configured (masked)` / masked secrets), cache synced, pinned in `SENSE_PINS`.

Full `perc-i18n` module suite (`cd modules/perc-i18n && JAVA_HOME=<jdk25> ../../mvnw clean package`):
359 tests, 1 failure — only the pre-existing `PSEditorMessagesTmxParityTest`
missing `perc.ui.editor@` key from #9212, already absent on `origin/main`
(tracked by queued #9246). `PSAdminConfigCatalogMessagesTmxParityTest` 7/7 and
`PSAdminMessagesTmxParityTest` 7/7 green.
