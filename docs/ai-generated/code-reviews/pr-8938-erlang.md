# Erlang independent review — PR #8938 (fixes #8898)

- Cycle: stonemonkey-20261223T154048Z · Repo: intersoftdatalabs-in/percussioncms · Base: main
- Reviewer: Erlang Shen (independent second review; not the Work implementer) · Model: muse-ember-1.1
- Head reviewed: 65455cf79d28990d04a5d9559ddfaedbcb42e4b9 · Date: 2026-12-23
- **Verdict: LGTM** — 0 in-diff bugs. Other-model PR (deepseek-v4.1-flash author); normal peer merge after green checks.

## Static gate (mkd-code-review, sanitized)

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

Run: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama per operator direction 2026-11-22).

### Codex review

No actionable defects were identified in the translation updates or accompanying tests. The TMX and translation cache parse successfully, English sources are unchanged, and changed translations preserve numeric placeholders. Maven tests were not run during this review.

Independent `codex review --base origin/main` pass: **zero in-diff [BLOCK] findings**. (The Work-seat first Codex pass flagged a [P2] on mode tokens, fixed in 0ced2366a7 with the `batch3DeveloperTranslations_preserveModeLiterals` guard — the test demonstrably caught a real defect class.)

## Independent verification (re-derived from the diff, not the PR body)

- TMX audit (own parse of `DeveloperUi.tmx` vs `origin/main`): exactly **319** TUs gain non-en TUVs (319 × 21 = 6,699), matching the issue scope; 0 missing/blank cells and 0 placeholder mismatches across all H–L keys in all 21 locales. Scope reconciles to the claimed 383 H–L keys: 370 uppercase-initial + 13 lowercase-initial (`h`/`i`/`l`), which the test's case-insensitive `resolveBatch3Scope8898` includes. 63 uppercase + 1 lowercase were already complete on main = the claimed 64.
- English-copy spot-check: non-`lou` identical-to-en segments are 4–6 per locale, all pinned technical literals (`HTTP JSON`, `ITEMS.NAME:asc`, `Java/global/...` paths, `JSON Schema`) that must stay byte-identical. Mode literals verified in place (`none`/`specified`/`fromFileField` preserved in fr/de icon-hint guidance).
- `lou`: 96 of the 319 newly added `lou` segments are multiword English copies — the disclosed offline draft-seed policy. Baseline on main is already 181/1096 (16.5%) multiword English copies in this catalog, so this is the established shipped `lou` draft policy, not a new regression class. Recorded as a NON-BLOCKING residual (speaker review follow-up under parent #1690).
- Parity guards are genuinely behavioral: ≥383-key scope assertion, 21-locale non-blank, boundary-aware embedded-literal preservation (≥62 keys), placeholder parity (≥5 keys), verbatim technical examples, closed-vocabulary mode literals (5 keys, with en-us source-carrier assertion so the guard cannot silently vacuate).
- Own test run (JDK 25): `cd modules/perc-i18n && ../../mvnw clean install -Dtest=PSDeveloperMessagesTmxParityTest,PSTmxCatalogIntegrityTest,PSZhTwTraditionalTmxTest` → BUILD SUCCESS, 25/25 (16+6+3), matching the PR body's full-suite counts for these classes.
- No suppressions added in the diff; no secrets; en-us sources unchanged (verified by both Codex and diff inspection).
- Acceptance criteria vs #8898: (1) 319 TUs non-empty faithful translations ×21, placeholders preserved, zh-tw Traditional ✓ (2) parity test extended and green, integrity test passes ✓ (3) product-docs N/A ✓. `Fixes #8898` is warranted.

> Co-Authored by OpenCode 2.6.6 using muse-ember-1.1 with agent night-issue-prs.
