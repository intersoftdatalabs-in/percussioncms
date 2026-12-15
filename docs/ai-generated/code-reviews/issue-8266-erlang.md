# Pre-push local code review — issue #8266

## Static gate (mkd-code-review --machine-only, final diff)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

Read-only plan-mode review of the staged diff against `origin/main`.
Two `[BLOCK]` findings were raised and **both were fixed and re-verified**
before push; one `[NON-BLOCKING]` consistency note was also adopted.

### [BLOCK] 1 — Prototype-property lookup in normalizeAdminToolParam (FIXED)

Bare `ADMIN_TOOL_PARAM_ALIASES[n]` indexing echoed `Object.prototype`
members (`?tool=constructor` → a `Function`) into the client path and
crashed `ToolsSection.normalizeAdminTool` on `raw.trim()`.

**Mitigation:** own-property guard
(`Object.prototype.hasOwnProperty.call(...)`, ES2020-safe — no
`Object.hasOwn`) in
`WebUI/src/main/ts/app/deepLinks/allowlists.ts`; regression test
`drops Object.prototype member names as admin tools` covering
`constructor`, `__proto__`, `toString`, `hasOwnProperty` in
`parseEntryQuery.test.ts`. Re-ran affected Vitest (58 passed) + tsc clean.

### [BLOCK] 2 — WelcomeWidget deep-link omitted withCmsContextPrefix (FIXED)

Hardcoded `href` would 404 on `/Rhythmyx`-prefixed deployments.

**Mitigation:** wrapped with `withCmsContextPrefix(...)` in
`WelcomeWidget.tsx`; extended the `/Rhythmyx` context test to assert the
prefixed admin deep-link. Re-ran affected Vitest (58 passed).

### [NON-BLOCKING] 3 — initialTool not gated on tab === "tools" (ADOPTED)

`AdminRoute` now passes `initialTool` only when the `:tab` param resolves
to `tools` (via `normalizeAdminTab`), mirroring
`parseEntryQuery.buildAdminEntry` semantics for direct path visits like
`/admin/tasks?tool=`.

### Checked & clean (agy)

Unit tests, Playwright E2E spec, and product-docs touch present; new files
carry 2026 Intersoft Data Labs Apache headers. (Agy's note that Vitest
"could not be run" was a stale worktree observation — `npm ci` + affected
Vitest ran green in this seat: 58 passed, tsc clean.)
