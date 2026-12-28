# Pre-push local code review — #9407

## Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

LLM stage skipped by `--machine-only` (no local Ollama per operator direction
2026-11-22); the independent LLM review below covers that stage.

## Codex review (independent LLM review, rounds 1-5)

Round 1 — two [P2] findings, both fixed and re-verified:

- Create-path defaults: a minimally specified create lost the DTO
  `https`/`index.html` protocol/default-document defaults. Fixed by applying
  the DTO defaults on create while update omission preserves stored values;
  covered by `create_omittedSettings_applyDtoDefaults`.
- Playwright restore: restoration moved into `finally` (later rounds extended
  this to a disposable test-owned site, below).

Round 2 — one [P2] finding, fixed:

- Accessible names: the new protocol/default-document/extension inputs now
  carry translated `aria-label`s, pinned in `SiteDetailPanel.test.tsx`.

Round 3 — one [P2] finding, fixed:

- The cleanup `finally` scope now starts before the mutating Save click, so a
  persisted write followed by a failed save-notice assertion still restores.

Round 4 — one [P2] finding, fixed:

- The spec now creates a disposable site via the New-site wizard, mutates it,
  restores exact captured values, and deletes it in nested `finally` cleanup,
  so no pre-existing shared site can be left modified (including sites whose
  legacy protocol/default-document are unset).

Round 5 — clean:

> No actionable regressions introduced by the diff were identified.

Fix rounds re-verified with: SitesAdaptor focused reactor tests (42 in
`SitesAdaptorCreateUpdateDeleteTest`), Vitest SiteDetailPanel + sitesApi CUD
(38 passed), and Playwright `developer-site-injection.spec.js` 2/2 on the H2
QA cell with zero `server.log` ERROR/FATAL.
