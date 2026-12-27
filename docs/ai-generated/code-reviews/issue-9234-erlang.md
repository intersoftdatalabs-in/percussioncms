# Issue #9234 — Erlang / codex pre-push review

Branch: `fix/issue-9234-configcatalog-tmx-backfill` against `origin/main`. Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by operator direction; no local Ollama).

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

The new pending-restart translations misrepresent actor metadata in several locales. The focused Maven package build passed, and structural checks confirmed locale coverage, placeholder preservation, and cache agreement.

Review comment:

- [P2] Preserve actor attribution in the pending-restart translations — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261226T2249/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx:39812-39812
  When restart metadata includes a username, `pendingRestartDetail()` supplies `changedBy` as `{1}`, but several new translations interpret it as an end date or deadline: French uses `d'ici {1}`, Portuguese uses `até {1}`, and Chinese uses `至 {1}`. Administrators therefore see a username presented as a deadline rather than the person who changed the configuration. Correct the affected translations to express actor attribution and synchronize their cache entries as required by [the translation-pipeline contract](modules/perc-i18n/AGENTS.md#L127-L129).

**Remediation (in-diff [P2] fixed before PR):** corrected the `{1}` actor sense for
"Pending restart since {0} by {1}" in fr, hi, ja-jp, pl, pt, tr, uk, zh-cn, zh-tw
(`d'ici`/`até`/`至`/`до`/`kadar`/`までに` deadline readings replaced with the "by actor"
form), synced the nine shared-cache entries, and pinned the reviewed segments in
`PSAdminConfigCatalogMessagesTmxParityTest.SENSE_PINS`. Re-ran the full `perc-i18n`
suite: 359 tests, 1 failure — only the pre-existing `PSEditorMessagesTmxParityTest`
missing editor key from #9212 (tracked by #9246), present on `origin/main`;
`PSAdminConfigCatalogMessagesTmxParityTest` 7/7 and `PSAdminMessagesTmxParityTest`
7/7 green.
