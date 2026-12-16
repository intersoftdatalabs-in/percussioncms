# Erlang pre-push code review — issue #8226

Legacy template-editor / new-site dialog JSP retirement. Static gate is machine-only (Ollama disabled on the night host); the skipped LLM stage did not block because machine findings are 0 in-diff.

## Static review (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings (no actionable regressions).

Verified against `origin/main...HEAD` (`91d111986b`):
- Dual-ship deletion parity is complete across `WebUI/src/main/webapp/cm/app/`, `WebUI/src/main/webapp/cm/pages/app/`, `WebUI/src/main/webapp/cm/`, and `WebUI/war/` for all 12 retired JSP/JS files, all 3 `finder_js.jsp` mirrors, and both `perc_finder_buttons.js` mirrors.
- `common-bundles.json` and `static-bundles.json` parse as valid JSON, modified JS files pass `node --check`, and `retired-legacy-template-editor.test.ts` + `verify-no-finder-jsp-references.test.ts` + `finderTransitionButtonsComplexity.test.js` pass (21/21 tests).
- No remaining shipped JS/JSP/Java/Maven references to the retired files or `$.perc_createNewSiteDialog`; Apache 2.0 / 2026 Intersoft copyright header and portable `node:path` usage in the new test conform to `AGENTS.md`.

### Non-blocking notes

- **[NON-BLOCKING]** [perc_finder_buttons.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/src/main/webapp/cm/widgets/perc_finder_buttons.js#L24) and [perc_finder_buttons.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/war/widgets/perc_finder_buttons.js#L26): The comment `// singleton to keep track of dirty state across various types of resources such as pages, templates and assets` is now orphaned after removing `var dirtyController = $.PercDirtyController;`.
- **[NON-BLOCKING]** [retired-legacy-template-editor.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-c2/WebUI/src/test/ts/scripts/retired-legacy-template-editor.test.ts#L69-L95): `walk()` reads every file under `src/main/webapp` and `war` (including binary images/fonts) with `readFileSync(file, "utf8")`. Safe in Node.js (invalid byte sequences decode to replacement chars without throwing) and fast enough today, though filtering to text extensions would avoid unnecessary binary reads.
