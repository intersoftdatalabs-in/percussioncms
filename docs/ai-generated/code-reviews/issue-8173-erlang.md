# Pre-push local code review — issue #8173 (child of #4530)

Retire all 6 residual `PercModernUI.mount` bridge JSP hosts + Playwright re-home.
Branch: `fix/issue-8173-retire-residual-bridge-jsps`. Static gate clean; LLM
review (agy, second pass) verdict: no actionable regressions.

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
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

**Verdict:** no actionable regressions (`[BLOCK]` count: 0).

First pass found 3 [BLOCK] (search-in-picker coverage dropped without an SPA
home; us8 live test accepted error state on a synthetic id; us3 treated load
error as success) + 4 [NON-BLOCKING]; all addressed before push:

- search-in-picker: no SPA picker enables `enableSearch` — docs updated to
  shipped UI, residual #8290 filed for re-homing (`@content-browser-search`,
  `@issue-3714`).
- us8 live test rewritten to pilot-proven real id 1 with `ok` + dimension-row
  assertions (server-authoritative).
- us3 toolbar test now requires loadError 0 plus items-or-empty.
- NON-BLOCKING applied where cheap (docs wording, table label, site-name
  encoding, duplicate stays-deleted test removed, trailing whitespace);
  per-file assembly-stub duplication kept per repo self-contained-spec
  convention.
