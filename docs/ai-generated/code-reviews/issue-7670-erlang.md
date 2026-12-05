# Pre-push local code review — issue #7670

## Static gate (`mkd-code-review --machine-only`): INCONCLUSIVE (tool scale timeout)

Four attempts, all on the assigned lane worktree at the branch tip
(`fix/issue-7670-design-poll-tmx-review` vs `origin/main`, 2 files):

1. Skill-canonical command with `--git-base origin/main` → printed
   `diff files absent from checkout; falling back to walk`, then produced no
   output in 19 minutes (killed on the step time budget).
2. Same command with an explicit `--diff` patch + both files as PATHS →
   same fallback message, no output in 9.5 minutes.
3. After `git reset --soft HEAD~1` (staged, uncommitted diff — suspected the
   tool keys off working-tree diff) → same fallback, no output in 9 minutes.
4. TMX-only `--diff` patch (5 KB) + TMX path → same fallback, no output in
   9 minutes.

Changed files are multi-MB data files (`CmsUi.tmx` 4.8 MB,
`i18n_translate.json` 7.3 MB); the percussion pack's full-repo walk cannot
complete on this input scale within the per-step budget. No static findings
were produced — neither clean nor blocking. The deterministic gates below
plus the Codex LLM review are recorded instead, and host Erlang phase
re-review is requested to cover the static gate on this data-only diff.

Scope note for the host reviewer: the diff contains zero code — 15
`<seg>` text swaps in one TMX `<tu>` plus the 15 matching
`sha256(target + NUL + en-src)` cache value updates. No keys added/removed,
no en-us text touched, no structural TMX change.

## Codex review: clean (no actionable defects)

```
The changes correct translations of background polling without changing resource keys or locale coverage. The TMX and JSON parse successfully, and the updated translations match their cache entries. No actionable defects were found.
```

(Codex stdout, sanitized — identical pre/post sanitation. `codex review
--base origin/main -c model_reasoning_effort=medium`, exit 0. No `[P0]`–`[P3]`
findings; nothing to fix or record as residual beyond the locale-owner
follow-up note already in the issue thread.)

## Deterministic gates (all green)

- `xmllint --noout CmsUi.tmx` → OK.
- `cd modules/perc-i18n && ../../mvnw clean install` (JDK 25) →
  BUILD SUCCESS, Tests run: 83, Failures: 0, Errors: 0, Skipped: 0
  (includes `PSDesignBannerProvenanceKeysTmxTest`,
  `PSZhTwTraditionalTmxTest`, `PSTmxCatalogIntegrityTest`,
  `PSTmxResourceBundleScanTest`).
- `pytest test_i18n_cache.py test_i18n_glossary.py` → 31 passed.
- Cache/TMX consistency script: all 60 non-English, non-lou segs across the
  3 provenance TUs equal the script's `cache_key()` values (60/60).
