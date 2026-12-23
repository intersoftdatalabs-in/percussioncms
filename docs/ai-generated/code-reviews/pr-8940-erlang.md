# Erlang independent review — PR #8940 (fixes #8833)

- Cycle: stonemonkey-20261223T154048Z · Repo: intersoftdatalabs-in/percussioncms · Base: main
- Reviewer: Erlang Shen (independent second review; not the Work implementer) · Model: muse-ember-1.1
- Head reviewed: cdee0c8166b87e8015cbece67c05716b3145c54b · Date: 2026-12-23
- **Verdict: LGTM** — 0 in-diff bugs. Merge after green checks (dual-model trigger below).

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

No actionable defects were identified. Changed TMX resources parse successfully, English sources remain unchanged, and translated placeholders and cache entries remain consistent. The Maven suite was not rerun during this review.

Dual-model evidence: this is an own-model PR (author model muse-ember-1.1, host muse-ember-1.1). The independent `codex review --base origin/main` pass above reports **zero in-diff [BLOCK] findings** (no [P0]/[P1]; no findings at all). Together with this Erlang LGTM and green checks, the dual-model merge trigger is satisfied.

## Independent verification (re-derived from the diff, not the PR body)

- TMX audit (own parse of `CmsUi.tmx`): all 199 in-scope TUs present (121 `perc.ui.assembly*` + 78 `perc.ui.auth*`); 0 missing/blank cells across the 21 ship-matrix locales; 0 placeholder-multiset mismatches; 0 embedded-token failures (`itemmanagement`, `https://example.com`, `YubiKey`, `.txt`, scheme tokens). Zero ASCII `u200c`/`u200b` artifacts in `CmsUi.tmx`/`DeveloperUi.tmx`/`SystemResources.tmx`.
- English-copy spot-check: the only non-`lou` segments identical to en-us are `Active Assembly` (proper noun kept byte-identical by design, documented in the PR body) and the URL-only segment `https://example.com` (literal). All other locales carry real translations (spot-checked `de`/`fr`/`ru`/`zh-tw`).
- `lou`: 21 of 199 segments are multiword English copies — the disclosed offline `i18n_lou_draft` seed policy (draft leaves English untouched; speaker review is a parent-#4530 follow-up). Recorded as a NON-BLOCKING residual, not a regression vs shipped catalog policy.
- Parity test is genuinely behavioral: exact TU counts (121/78), non-blank 21-locale coverage, exact placeholder parity, boundary-aware embedded-identifier guard, cache-agreement guard, plus a boundary mutation unit test. **Mutation proof reproduced by this reviewer**: deleting the `de` segment of `perc.ui.assembly@Select a slot` fails `assemblyAuthKeys_haveNonBlankTranslationsForShipMatrix` with `perc.ui.assembly@Select a slot (missing/blank de)`; file restored clean afterwards.
- Own test run (JDK 25): `cd modules/perc-i18n && ../../mvnw clean install -Dtest=PSAssemblyAuthMessagesTmxParityTest,PSTmxCatalogIntegrityTest,PSZhTwTraditionalTmxTest` → BUILD SUCCESS, 15/15 (6+6+3). The 11 javadoc warnings are pre-existing on untouched files.
- Suppression verified: `PSAssemblyAuthMessagesTmxParityTest.java:484` `// mkd-code-review[paths.hardcoded_sep]` cites adjudication #7116 and matches sibling precedent (`PSDesignMessagesTmxParityTest.java:478`, etc.). The flagged text is a JSON-escape in an exception message, not an OS path — **justified FP suppression**, recorded here per AGENTS.md.
- Acceptance criteria vs #8833: (1) 199 TUs × 21 locales placeholder-preserving ✓ (2) zero ASCII artifacts + integrity test green ✓ (3) new parity test passes ✓ (4) product-docs N/A ✓. `Fixes #8833` is warranted.

> Co-Authored by OpenCode 2.6.6 using muse-ember-1.1 with agent night-issue-prs.
