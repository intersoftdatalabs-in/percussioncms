# Erlang pre-push review — issue #8346

Branch: `fix/issue-8346-dev-searches-views-fts-folder-scope` · base: `origin/main` · generated 2026-12-16T22:58Z

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 25 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (26 files across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs/8.2/admin`, and `docs/ai-generated/code-reviews`) against repo `AGENTS.md`:

**Verdict:** **no actionable regressions** (0 `[BLOCK]` findings).

### Findings

- **[NON-BLOCKING]** [issue-8346-erlang.md:33-34](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/docs/ai-generated/code-reviews/issue-8346-erlang.md#L33-L34) — The committed review report contains worktree-specific `file://~/.opencode/worktrees/.../night-lane-e1/...` links and predates the follow-up commits (`a119f9926e`, `60272bdb23`, `0d57bb8a35`) that already resolved its two non-blocking notes.

### Verification summary

- **Backend wire contract & adaptors:** [SearchDef.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/com/percussion/rest/searches/SearchDef.java), [ViewDef.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/com/percussion/rest/views/ViewDef.java), [SearchAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java), and [ViewAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/ViewAdaptor.java) cleanly map all FTS and folder-scope properties (`null` preserves, blank clears via `PSSearch.removeProperty(name, null)`, `useExternalSearch=true` falls back to `external` only when `searchEngineType` is `null`, packaged searches reject option edits with `409`, protected views remain guarded before `applyWritableFields`). Both Spring test stubs ([TestSearchAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/test/java/com/percussion/rest/test/apibridge/TestSearchAdaptor.java), [TestViewAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/rest/src/test/java/com/percussion/rest/test/apibridge/TestViewAdaptor.java)) and behavioral unit/serialization tests are in place.
- **WebUI, i18n, QA & docs:** [SearchDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/SearchDetailPanel.tsx), [ViewDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/ViewDetailPanel.tsx), and [ftsOptions.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/ftsOptions.ts) lock-gate all new controls, reset them on cancel via `applySaved`, coerce numeric wire scalars (preserving `0`), normalize JAXB scalar `designGaps`, and align absent `includeSubFolders` display with runtime default behavior. All 16 `FTS_*` keys in [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/developer/messages.ts) exist in valid XML in [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx), Playwright round-trip coverage is added in [developer-search-view-fts-folder-scope.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/developer-search-view-fts-folder-scope.spec.js), product docs are updated in [developer-searches.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/developer-searches.md) and [developer-views.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/developer-views.md), and all new source files carry 2026 Intersoft Apache-2.0 headers.
