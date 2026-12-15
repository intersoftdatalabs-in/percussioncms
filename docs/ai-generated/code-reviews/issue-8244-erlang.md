## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._


### LLM review (agy / gemini-pro-orchestrator-neon) — round 1

Note: `git diff origin/main...HEAD` is empty (`HEAD` and `origin/main` are both at `1673dfdc6e`). The review below covers the 9 unstaged modified files in the working tree (`git diff`).

### Findings

- **[BLOCK]** [ServerConsoleAdaptor.java:75-80](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/projects/sitemanage/src/main/java/com/percussion/apibridge/ServerConsoleAdaptor.java#L75-L80) — Moving `requireAdmin()` ahead of `StringUtils.isBlank(command)` does not actually close the non-Admin blank-vs-non-blank validation oracle on the HTTP endpoint. The REST entry point in [ServerConsoleResource.java:87-90](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/main/java/com/percussion/rest/adminconsole/ServerConsoleResource.java#L87-L90) still short-circuits `request == null || StringUtils.isBlank(request.getCommand())` with HTTP 400 **before** invoking `requireAdaptor().execute(...)`, so non-Admin HTTP callers still receive 400 for blank/null commands and 403 for non-blank commands. Delegate `request == null ? null : request.getCommand()` to `requireAdaptor().execute(...)` (which already throws `IllegalArgumentException("command is required")` mapped to 400 on line 94-95) and update [ServerConsoleResourceTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/test/java/com/percussion/rest/adminconsole/ServerConsoleResourceTest.java) accordingly.

- **[NON-BLOCKING]** [VariantMigrationPanel.tsx:227](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/main/ts/admin/tools/VariantMigrationPanel.tsx#L227) — `aria-label={`Select variant ${variant.name}`}` hardcodes an English UI string instead of using a TMX `message(...)` key (per `WebUI/AGENTS.md` i18n rule; compare with line 238 right below it which uses `message(ADMIN_MSG.VARIANT_COL_TEMPLATE)`).

### Other Diffed Files Checked (No Issues)
- [adminconsole.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/main/ts/api/adminconsole.ts) & [adminconsole.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/test/ts/api/adminconsole.test.ts): `extractRestErrorMessage` handles flat JSON, wrapped `RestError`, and plain-text bodies with safe fallback; tests cover all paths.
- [ToolsSection.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/test/ts/admin/ToolsSection.test.tsx), [VariantMigrationPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/test/ts/admin/VariantMigrationPanel.test.tsx), [ServerConsoleAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/projects/sitemanage/src/test/java/com/percussion/apibridge/ServerConsoleAdaptorTest.java), [ServerConsoleResultTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/test/java/com/percussion/rest/adminconsole/ServerConsoleResultTest.java), [TestServerConsoleAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/test/java/com/percussion/rest/test/apibridge/TestServerConsoleAdaptor.java): clean and consistent with module `AGENTS.md` rules.

### LLM review (agy / gemini-pro-orchestrator-neon) — round 2 (final)

Reviewed the unstaged `git diff` (since `git diff origin/main...HEAD` is empty) across all 12 modified files per [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/AGENTS.md).

### Prior-Round Findings Verification

1. **`ServerConsoleResource` blank-400-before-auth — Fixed**
   - [ServerConsoleResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/main/java/com/percussion/rest/adminconsole/ServerConsoleResource.java#L84-L92) removed `StringUtils.isBlank(request.getCommand())` (and the now-unused `StringUtils` import) so blank commands delegate to `requireAdaptor().execute(request.getCommand())`.
   - [ServerConsoleAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/projects/sitemanage/src/main/java/com/percussion/apibridge/ServerConsoleAdaptor.java#L74-L80) now runs `requireAdmin()` before `StringUtils.isBlank(command)`.
   - Behavioral tests cover both layers: [ServerConsoleResourceTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/test/java/com/percussion/rest/adminconsole/ServerConsoleResourceTest.java#L60-L82) and [ServerConsoleAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/projects/sitemanage/src/test/java/com/percussion/apibridge/ServerConsoleAdaptorTest.java#L96-L105).

2. **Hardcoded English `aria-label` in `VariantMigrationPanel` — Fixed**
   - [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/main/ts/admin/messages.ts#L119-L120) adds `ADMIN_MSG.VARIANT_ROW_SELECT` (`perc.ui.admin.variantmigration@Select variant {0}`).
   - [VariantMigrationPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/main/ts/admin/tools/VariantMigrationPanel.tsx#L227-L230) routes the row-checkbox `aria-label` through `message(ADMIN_MSG.VARIANT_ROW_SELECT)`, with a matching accessible-role assertion in [VariantMigrationPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/test/ts/admin/VariantMigrationPanel.test.tsx#L61-L64).

---

### In-Diff Findings

No `[BLOCK]` findings — **no actionable regressions**.

- `[NON-BLOCKING]` [VariantMigrationPanel.tsx:227-230](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/WebUI/src/main/ts/admin/tools/VariantMigrationPanel.tsx#L227-L230): Prefer `message(ADMIN_MSG.VARIANT_ROW_SELECT, [variant.name])` over `message(ADMIN_MSG.VARIANT_ROW_SELECT).replace("{0}", variant.name)`. `message()` natively interpolates `{0}` (both via `window.I18N.message(key, args)` and `fallbackLabelFromKey`) and avoids JS `String.prototype.replace` interpreting `$` replacement patterns if `variant.name` ever contains `$`.
- `[NON-BLOCKING]` [ServerConsoleResource.java:86-88](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261215-d/rest/src/main/java/com/percussion/rest/adminconsole/ServerConsoleResource.java#L86-L88): `request == null` still returns `400` before calling `requireAdaptor()` (unlike blank commands, which now hit the adaptor's `403` Admin gate first). Standard for a missing/unparseable HTTP body and pinned by `executeNullRequestIs400`, though passing `request != null ? request.getCommand() : null` to `requireAdaptor().execute(...)` would make null-body auth ordering uniform too.
