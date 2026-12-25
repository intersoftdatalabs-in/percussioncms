# Erlang review — issue #9125

## Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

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

## LLM review

Codex primary unavailable: `codex review` hit the account usage limit (retry after Dec 27 2026 5:23 PM). `agy` (`gemini-helium-low`) fallback ran in plan mode against `origin/main...HEAD`.

### LLM review (agy / gemini-helium-low)

Reviewed `git diff origin/main...HEAD` (7 files, commit `c8f772fe68`).

### Findings

- **[NON-BLOCKING]** [home-sitewide-framework-design-link.spec.js](modules/perc-qa-automation/frontend/tests/home-sitewide-framework-design-link.spec.js#L128-L140): The `if (addedGadget)` teardown that removes the temporarily added Sitewide Framework gadget runs inline at the end of the test rather than in a `finally` block. If an assertion between line 100 and line 125 fails, the gadget stays added for subsequent runs on that session.

No `[BLOCK]` findings — **no actionable regressions**.

### Checked
- [SitewideFrameworkWidget.tsx](WebUI/src/main/ts/dashboard/SitewideFrameworkWidget.tsx#L136-L142): Uses `withCmsContextPrefix("/cm/app/design")` (verified against [paths.ts](WebUI/src/main/ts/api/paths.ts#L50-L73) for both `/` and `/Rhythmyx` contexts) and removes the legacy `?view=design` link.
- [SitewideFrameworkWidget.test.tsx](WebUI/src/test/ts/dashboard/SitewideFrameworkWidget.test.tsx#L32-L42): Behavioral unit test asserts exact `href`, absence of `view=design`, and link text.
- `product-docs/8.2/admin/content-editor.md`, `product-docs/8.2/admin/content-explorer.md`, `specs/998-visual-page-template-editor/*`: Consistent cross-links and status updates. No agent rule files touched.

_Resolution note: the single [NON-BLOCKING] teardown observation was addressed — dashboard layout mutations are session-local React state (no server persist), so the post-navigation teardown was removed; the temporary gadget add is discarded by the full navigation to Design._
