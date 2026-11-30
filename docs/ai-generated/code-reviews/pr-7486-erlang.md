# Erlang review — PR #7486: fix(WebUI): reject blank updater key-column entries client-side (#7481)

Status: **LGTM — approve**. No blocking findings. Checks green (all pass at review time,
including Analyze javascript-typescript and product-docs build smoke).
Reviewer: Erlang (independent third eye; not the Work implementer). Persona: erlang 0.1.1.
Engine: mkd-code-review 0.6.0, pack `percussion`, `--gate advisory --machine-only`
(machine-only per operator direction 2026-11-22: no Ollama, no paid fallbacks, no
`--require-llm`). LLM reviewer: Codex CLI (`codex review --base origin/main`,
`model_reasoning_effort=medium`). Scope: Base origin/main, Head `fix/issue-7481-panel-residual`, 6 files.

## Recommendation

**approve** — machine 0 findings, Codex clean, behavioral tests + Playwright + product-docs all present.

## Gate

- Blocking bugs: 0. May commit/push: yes.
- Missing behavioral tests: none — pure `resolveUpdaterKeyColumns` unit cases
  (`""`/`"   "` → clear; `"TYPE,  NAME "` → trimmed list; `"sku,,name"`/`","`/`"sku, "` →
  blank-error) plus panel interaction tests (blank entry blocks the PUT with the named error and
  `putUpdater` not called; lone comma blocked; whitespace-only clears with PUT called).
- Non-portable paths: none (TS string shaping; no filesystem I/O).
- Change-class closure: complete (parser + message key + unit/interaction tests + Playwright spec
  per WebUI AGENTS.md + live-proof PNG + product-docs key-column paragraph update matching the
  new client contract).

## Issues

Machine: **0 findings, 0 blocking bugs**. No issues.

### Codex review

No actionable regressions: the validation rejects blank comma-separated entries while preserving
valid key parsing and empty-field clearing. Behavioral tests, Playwright coverage, and product
documentation accompany the change. (Static analysis also clean; runtime tests not run by Codex —
covered by the PR's C5 surface evidence instead.)

## Erlang adjudication

- Logic manually traced: `resolveUpdaterKeyColumns` — whitespace-only input trims to empty → explicit
  clear (preserves the documented "Leave empty to persist no keys" contract, now including
  whitespace-only); any blank token in nonempty input → `PIPE_UPDATER_KEY_COLUMNS_BLANK` error
  surfaced via the existing `setUpdaterError` path with the PUT never issued; valid input trimmed
  per-entry as before (server still fail-closed validates; wire contract unchanged).
- Message key follows the `perc.ui.developer@` convention of its neighbors; error display reuses
  the panel's existing error test-id asserted by the new tests.
- Server remains fail-closed authoritative (UPD-03 400s pinned by #7478 adaptor tests); this slice
  only makes the client surface the same rejection instead of silently stripping — exactly the
  direction #7481 prescribed.

## Close evidence — Fixes #7481

Acceptance (the issue's suggested fix direction) is met: empty field = empty list (clear allowed),
blank entries in nonempty input are preserved-or-rejected client-side (rejected here, surfacing
the same 400 the server returns); editor tests cover `sku,,name` and `\,` (lone comma) plus the
whitespace-clear case; the PUT is asserted not-called on rejection. Full C5 surface proof per
Work evidence.

## Residuals

None — zero machine findings, Codex clean. `bugs_found`: 0.
