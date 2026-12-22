# Issue #8897 DeveloperUi Batch 2 (D-G) non-en backfill — Erlang pre-push review

Branch `fix/issue-8897-developerui-non-en-batch2` vs `origin/main`. Work seat model `deepseek-v4.1-flash` ran the review itself via the skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract.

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

No actionable defects were identified in the translation additions or regression tests. The TMX parses successfully, English source strings remain unchanged, and added translations preserve source placeholders.

## Diff audit (Work seat)

- 351 Batch 2 D-G missing-all-21 keys back-filled across all 21 ship-matrix
  locales: 7,371 non-blank TUVs added; Batch 1 partials `Date`/`Flat` left
  to #8896.
- Protected-token sweep on all 351 keys: every embedded executable literal,
  extension/FQN path, URL, dotted/underscore/camel identifier, key=value
  fragment, MessageFormat placeholder, ALLCAPS code literal (`USER`,
  `COMMUNITY`, `DATE`, `FAIL`, `GET`/`PUT`/`POST`/`PATCH`/`DELETE`,
  `QUERY`/`UPDATE`), numeric GUID (`0-4-42` etc.), and `sys_title`/
  `sys_cxViews` stays byte-identical in every locale; only surrounding
  prose is translated. No `u200c`/`u200b`/`u003d`/`u200e` ASCII artifacts.
- `zh-tw` derived from `zh-cn` with OpenCC `s2tw` (+ catalog `發佈`→`發布`,
  `隻讀`→`唯讀`) and checked Traditional; `lou` seeded offline via
  `i18n_lou_draft.py` draft seed.
- `i18n_translate.json`: +6,719 entries added, 4 existing zh-tw entries
  re-synced to derived values; no other keys changed.
