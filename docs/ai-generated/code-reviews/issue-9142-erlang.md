<!--
  Copyright (c) 2026 Intersoft Data Labs, Inc.
  SPDX-License-Identifier: Apache-2.0
-->

# Issue #9142 — Pre-push local code review

Erlang review run in-seat by the Work agent (branch
`fix/issue-9142-scim-real-translations`, base `origin/main`):
`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`
(no Ollama; LLM stage skipped in machine-only mode). Followed by the
independent LLM step: `codex review` was unavailable (usage limit,
retry after 2026-12-27), so the `agy --mode plan --model gemini-helium-low`
fallback ran. Both reports below are sanitized with
`scripts/sanitize-erlang-review.py`.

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

### LLM review (agy / gemini-helium-low)

`codex review` unavailable — usage limit (verified this session); agy
fallback result:

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (`431a7d62b3`, 3 files):
- [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json): Valid JSON (158,654 entries); adds 300 translation cache entries for the SCIM backfill.
- [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx): Well-formed XML (6,042 `<tu>` elements); updates the 17 `perc.ui.admin.scim@*` TUs with per-locale translations.
- [PSAdminMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSAdminMessagesTmxParityTest.java): Updates `EXPECTED_BACKFILLED_COUNT` (289 → 306), adds all 17 SCIM TUs to `BACKFILLED_TUIDS`, pins terminology/sense fixes in `SENSE_PINS`, and adds `scimTus_carryRealTranslations()` to guard against blank or `en-us` fallback regressions (excluding `lou`).
