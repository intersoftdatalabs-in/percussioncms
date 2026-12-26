# Erlang review — issue #9168

## Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

Executed from the lane worktree on the branch diff (`fix/issue-9168-zhtw-traditional-tmx`,
3 data files: `CmsUi.tmx`, `DeveloperUi.tmx`, `scripts/cache/i18n_translate.json`).
The CLI logged `diff files absent from checkout; falling back to walk` for this
data-only TMX/JSON diff (canonical no-PATHS run, explicit-paths run, and
`--diff` run alike), so its machine rows are repo-wide pre-existing findings,
not in-diff findings. In-diff adjudication of the sanitized explicit-paths run
(200 findings under the walk fallback):

- `CmsUi.tmx` / `DeveloperUi.tmx` findings: **0**.
- `scripts/cache/i18n_translate.json`: 93 `secrets.gitleaks` heuristic rows on
  long translation lines; **none** at this diff's changed lines
  (44036 added, 129580 modified, 144217 added) — all pre-existing rows.
- No code files changed: no new paths/file-I/O logic, no API change.

**Gate (in-diff only): PASS** — 0 in-diff bugs, 0 non-portable paths,
behavioral guard already present (`PSZhTwTraditionalTmxTest`, unchanged and
not weakened). LLM stage skipped (`machine_only_mode`); no Ollama used.

## Codex review

The changes correct three zh-tw translations to Traditional Chinese and update the translation cache consistently. Both modified TMX files and the JSON cache parse successfully; no actionable defects were found.

## Notes

- The full `modules/perc-i18n` suite still fails one pre-existing test,
  `PSDesignArchitectureMessagesTmxParityTest` (missing
  `perc.ui.design.modern@Read-only base templates...` TU, 0 occurrences on
  `origin/main` as well), tracked separately in #9169. This diff does not
  touch that TU or test; scoped out per host instruction.
