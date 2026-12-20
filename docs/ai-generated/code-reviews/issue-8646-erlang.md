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

### LLM review (agy / gemini-helium-low)

No actionable regressions.

Summary of what was checked against `origin/main...HEAD` (7 files, +587/-4):
- [ActionMenuAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ActionMenuAdaptor.java): `loadActions`, `requireValidActionGuids`, `toActionGuid`, and `toRequestedOrder` validate/deduplicate action GUIDs before calling `service.loadActions(..., false, false, ...)`, enforce a session user (403), map lock errors to 409 and missing/unloaded IDs to a generic 404 without echoing requested GUIDs, preserve request order, and clear the request Hibernate index in `finally`.
- [ActionMenuResource.java](rest/src/main/java/com/percussion/rest/actions/ActionMenuResource.java) and [IActionMenuAdaptor.java](rest/src/main/java/com/percussion/rest/actions/IActionMenuAdaptor.java): `POST /services/actions/load` cleanly delegates to `loadActions`, checks `requireAdaptor()` first, short-circuits null/empty inputs, and maps status codes (200/400/403/404/409/500) as documented.
- [ActionMenuAdaptorLoadActionsTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/ActionMenuAdaptorLoadActionsTest.java), [ActionMenuResourceTest.java](rest/src/test/java/com/percussion/rest/actions/ActionMenuResourceTest.java), and [ActionsTestAdaptor.java](rest/src/test/java/com/percussion/rest/actions/ActionsTestAdaptor.java): behavioral unit tests cover all branches and wire-body shapes; new file carries the required `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 header.
- [rest.md](product-docs/8.2/developer/rest.md): product documentation updated for the new endpoint.
