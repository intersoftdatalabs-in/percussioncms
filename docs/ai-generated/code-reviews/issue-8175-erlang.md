# Code review record — issue #8175 (React Server Console)

Static gate re-ran clean on the final tip after all agy BLOCK fixes.

## mkd-code-review (machine-only, final tip)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 24 analyzed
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

All five [BLOCK] findings were fixed and verified before PR (see mitigation notes below), static gate re-ran clean.

### Review of `git diff origin/main...HEAD` (`853ff934af`)

#### `[BLOCK]` Findings

1. **`[BLOCK]` [ServerConsoleAdaptor.java:117-129](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/ServerConsoleAdaptor.java#L117-L129)** — **Data loss / broken command output for structured and `dump *` console commands.**  
   `toResult` only reads `<resultCode>`, `<resultText>`, and `<command>` from `PSXConsoleCommandResults`, discarding all sibling XML nodes and defaulting a missing `<resultCode>` to `"-1"`:
   - Commands such as `show status server` ([PSConsoleCommandShowStatusServer.java:105-114](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/system/src/main/java/com/percussion/server/command/PSConsoleCommandShowStatusServer.java#L105-L114)) and `show applications` ([PSConsoleCommandShowApplications.java:86-111](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/system/src/main/java/com/percussion/server/command/PSConsoleCommandShowApplications.java#L86-L111)) emit an empty `<resultText/>` and put their actual payload in sibling elements (`<PSXServerStatus>`, `<Applications>`, etc.), so `resultText` becomes `""` and the UI only displays `(0)`.
   - `dump *` commands such as `dump usersessions` ([PSConsoleCommandDumpUserSessions.java:46-58](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/system/src/main/java/com/percussion/server/command/PSConsoleCommandDumpUserSessions.java#L46-L58)), `dump cache`, `dump datasources`, `dump handlers`, `dump serverresources`, `dump foldercache`, and `dump itemsummarycache` emit neither `<resultCode>` nor `<resultText>` — so `toResult` drops their entire XML output and reports `resultCode="-1"` / `success=false` (rendered as red error text `(-1)`).  
   **Fix:** Serialize the XML document (or non-metadata child elements) into `resultText` when `<resultText>` is blank/absent or additional payload elements exist, and default missing `<resultCode>` on a normal result document to `"0"` rather than `"-1"`.

2. **`[BLOCK]` [ServerConsolePanel.tsx:118-120](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/admin/tools/ServerConsolePanel.tsx#L118-L120)** — **Unhandled promise rejection on session expiry.**  
   `runCommand` is invoked with `void runCommand()` from `onKeyDown` (line 138) and `onClick` (line 192). Rethrowing inside `if (isSessionRedirectError(err)) { throw err; }` produces an unhandled promise rejection instead of exiting cleanly while the session redirect navigates. Sibling admin panels ([AuthReadinessPanel.tsx:101-103](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/admin/tools/AuthReadinessPanel.tsx#L101-L103), `SecurityAuditLogViewer.tsx:229`) use `return;`.

3. **`[BLOCK]` [adminconsole.ts:34-141](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/api/adminconsole.ts#L34-L141)** — **Missing behavioral unit tests for the new API client module.**  
   `ServerConsolePanel.test.tsx` mocks `executeServerConsoleCommand`, leaving all of `adminconsole.ts` (`wrapServerConsoleCommandForWire`, `unwrapResultRoot`, `asServerConsoleResult`, blank-command rejection, and 400/403 `rethrowMapped` error translation) completely untested. Add a Vitest spec (e.g., `WebUI/src/test/ts/api/adminconsole.test.ts`).

4. **`[BLOCK]` [ServerConsoleAdaptorTest.java:96-104](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/test/java/com/percussion/apibridge/ServerConsoleAdaptorTest.java#L96-L104)** — **Vacuous parser-rejection test and untested `isCurrentUserAdmin()`.**  
   `executeParserRejectionPropagatesAsIllegalArgument` injects a lambda that directly throws `IllegalArgumentException`, so `ServerConsoleAdaptor.runCommand` (lines 106-115) and its `PSConsoleCommandParser.parse` → `PSIllegalArgumentException` → `IllegalArgumentException` translation are never exercised (note `PSConsoleCommandParser.parse("bogus")` runs without server singletons). Additionally, `isCurrentUserAdmin()` ([ServerConsoleAdaptor.java:155-169](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/projects/sitemanage/src/main/java/com/percussion/apibridge/ServerConsoleAdaptor.java#L155-L169)) has no unit tests (null `userService`, null/blank user, admin vs. non-admin, `PSDataServiceException`).

5. **`[BLOCK]` [server-ops.md:138-139](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/product-docs/8.2/admin/server-ops.md#L138-L139)** — **Broken integrator REST contract in product docs.**  
   Documents `POST /services/admin/console/execute` with bare `{"command": "show version"}`, which [adminconsole.ts:34](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/api/adminconsole.ts#L34) explicitly notes returns HTTP 400 under CXF `UNWRAP_ROOT_VALUE` (it requires `{"ServerConsoleRequest": {"command": "show version"}}`). Update the doc (and the matching doc comment in [paths.ts:966](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/api/paths.ts#L966) / [adminconsole.ts:80](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/api/adminconsole.ts#L80)) or add a JSON reader accepting both wrapped and flat payloads.

---

#### `[NON-BLOCKING]` Findings

1. **`[NON-BLOCKING]` [TestServerConsoleAdaptor.java:1-19](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/rest/src/test/java/com/percussion/rest/test/apibridge/TestServerConsoleAdaptor.java#L1-L19)** — New 2026 source file omits the standard Apache 2.0 license block required by `AGENTS.md` (and omits `@Lazy` recommended in `rest/AGENTS.md` for `MainTest` Spring stubs).
2. **`[NON-BLOCKING]` [WelcomeWidget.tsx:72](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/dashboard/WelcomeWidget.tsx#L72)** — Hardcodes `/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=tools` while sibling links on lines 57, 62, and 67 use root-relative `/cm/app/*` paths, and `tab=tools` opens the default `security-audit` tool rather than `server-console`.
3. **`[NON-BLOCKING]` [messages.ts:132](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/admin/messages.ts#L132)** — Accidental single-line merge of `AUTH_READINESS_TITLE` and `AUTH_READINESS_DESCRIPTION`.
4. **`[NON-BLOCKING]` [ServerConsolePanel.tsx:173](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261214/WebUI/src/main/ts/admin/tools/ServerConsolePanel.tsx#L173)** — `style={{ display: "none" }}` on `<label>` hides the label from assistive technologies in some browsers; prefer `aria-label` on the `<input>` or visually-hidden (`sr-only`) styling.
