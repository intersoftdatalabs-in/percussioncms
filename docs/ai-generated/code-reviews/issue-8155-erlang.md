## Summary

Machine analysis found **164** finding(s), **163** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: (unspecified)
- Head: (unspecified)
- Files: 0 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 163
- May commit/push: yes

## In-diff verdict (issue #8155 scope)

- Changed file: `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` (+36 lines, 12 new `<tu>` segments, zero deletions).
- The `mkd-code-review --machine-only` run in this environment did not honor `--git-base`/`--diff` scoping (reported `Files: 0 analyzed` / fell back to a repo-wide walk with 164 preexisting findings). **Zero findings in the full machine report reference `CmsUi.tmx`** (verified by filename search over the sanitized output); all 164 rows name unrelated files (test fixtures, `modules/perc-i18n/scripts/cache/i18n_translate.json`, Spring XML configs).
- Per the night-gates contract, preexisting/out-of-scope rows do not BLOCK. **In-diff BLOCK count: 0.** No `mkd-code-review[...]` suppressions were added (no findings on the changed file to suppress).
- Data-only TMX change: no code paths, no file-I/O logic, encoding preserved (UTF-8, LF, no CR bytes), XML well-formedness validated via parser; `git diff` shows additions only.

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` ([CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L30815-L30850), 1 file, +36 lines) against root [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/AGENTS.md) and [modules/perc-i18n/AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/AGENTS.md):

- **Key & locale parity**: All 12 added `<tu>` entries (`Details`, `State`, `Checked out to`, `Last modified by`, `Created`, `Last modified`, `Last published`, `Scheduled publish`, `Scheduled unpublish`, `Size`, `Summary`, `—`) match `WebUI/src/main/ts/contentExplorer/messages.ts` verbatim in `tuid` and `en-us` `<seg>`, use canonical lowercase BCP-47 `xml:lang` tags (`en-us`, `lou`), and include non-blank `lou` draft `<seg>` values consistent with peer commits (`#8071`/`#8080`, `#8134`/`#8136`).
- **XML & catalog integrity**: `xmllint --noout modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` passed with zero errors and zero duplicate `tuid` entries across all 3,634 `<tu>` elements.
- **Verification**: `./mvnw -pl modules/perc-i18n test` passed (`Tests run: 104, Failures: 0, Errors: 0, Skipped: 0`), including [PSExplorerMessagesTmxParityTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java) and [PSTmxCatalogIntegrityTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxCatalogIntegrityTest.java).
