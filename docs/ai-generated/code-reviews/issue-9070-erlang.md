# Pre-push local code review — issue #9070

## Erlang (mkd-code-review, machine-only)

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

Note: LLM stage skipped by --machine-only (no local Ollama per operator
direction 2026-11-22); covered by the independent LLM review below.

### LLM review (agy / gemini-helium-low)

`codex review` was attempted first and was unavailable (usage limit);
per contract the agy plan-mode fallback ran instead.

Round 1 (agy v1) returned 4 [BLOCK] findings: the MT engine had rendered
"passkey" as "password" in fr/nb/pl/pt/ru/sv/zh-cn/zh-tw for
"Sign in with a passkey" and in es/fr/nl/pl/ru/sv/uk for the three passkey
error strings. Fixed review-driven in commit 0ce53ef654 (27 segments
rewritten with the passkey terms already used by sibling segments in the
same TUs, translation cache synced in lockstep, fr + zh-cn sense pins
added to PSLoginPasskeyMessagesTmxParityTest; targeted tests re-run green).

Round 2 (agy v2, after the fix) reported no [BLOCK] findings and 2
[NON-BLOCKING] consistency nits (tr password-key term, shortened pl
access-key term), both fixed in commit 7d2bfa03d0 with cache sync;
targeted tests re-run green (PSLoginPasskeyMessagesTmxParityTest,
PSZhTwTraditionalTmxTest, PSTmxCatalogIntegrityTest: 15 tests, BUILD
SUCCESS). Sanitized round-2 report:

Reviewed `git diff origin/main...HEAD` (2 commits: `34c9798607`, `0ce53ef654`; 3 files: `CmsUi.tmx`, `i18n_translate.json`, `PSLoginPasskeyMessagesTmxParityTest.java`).

**No `[BLOCK]` findings.** All 7 passkey TUs cover `en-us` + `lou` + the 20 non-`lou` ship-matrix locales, the `passkey`→`password` mistranslations fixed in `0ce53ef654` are resolved, paths in the test are portable (`Paths.get(...)`), and `PSLoginPasskeyMessagesTmxParityTest` verifies matrix parity, placeholders, sense pins, Telugu U+200C artifacts, and cache agreement.

Minor `[NON-BLOCKING]` consistency nits:
- `[NON-BLOCKING]` [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L38099): `tr` uses `Şifre anahtarıyla` ("password key") on `Passkey sign-in is not available right now…`, while the other passkey TUs use `Geçiş anahtarıyla` ("passkey").
- `[NON-BLOCKING]` [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L38102): `pl` uses shortened `za pomocą klucza` on `Passkey sign-in failed…`, while the sibling passkey TUs use `za pomocą klucza dostępu`.

