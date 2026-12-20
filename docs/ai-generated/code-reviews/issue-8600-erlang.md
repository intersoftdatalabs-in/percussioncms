# Erlang review — issue #8600

Behavior-preserving `complexity.cognitive` extraction for
`extractRestErrorMessage` (`WebUI/src/main/ts/api/client.ts`).

Complexity re-measure (`mkd-code-review analyze --pack percussion
--machine-only --threshold-cognitive 15 --threshold-cyclomatic 15
WebUI/src/main/ts/api/client.ts`):

- Before: `extractRestErrorMessage` cognitive=20 (max 15), cyclomatic=15 — 1 finding at `client.ts:124` (matches the issue body, CLI 0.4.0 origin).
- After: 0 findings at the same max-15 thresholds. Exact counts (threshold-0 probe): `extractRestErrorMessage` cognitive=4, cyclomatic=5; new helpers `extractFromWrappedRecords` 6/4, `extractFromErrorsRecord` 1/2, `extractFromPathItem` 3/4.

## Pre-push local code review

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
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

no actionable regressions

### Findings

- [NON-BLOCKING] `WebUI/src/main/ts/api/client.ts:124` — JSDoc uses Javadoc `{@code ...}` syntax (`{@code message} / {@code detailMessage} / {@code detail}`) instead of TypeScript/TSDoc backticks (`` `message` `` / `` `detailMessage` `` / `` `detail` ``).

### Summary

- `firstRestErrorMessage`, `REST_ERROR_WRAP_KEYS`, `extractFromWrappedRecords`, `extractFromErrorsRecord`, and `extractFromPathItem` preserve the exact precedence, blank-string filtering, `??` fallthrough, and `PathItem[0]` semantics of the original `extractRestErrorMessage`.
- `WebUI/src/test/ts/api/clientErrors.test.ts` adds characterization coverage for string/empty/non-object inputs, field precedence, `Errors`/`errors` and `PathItem[0]` envelopes, nested causes, and `formatApiError` fallbacks.
- No rule, security, path-portability, or contract defects found.

Disposition of the NON-BLOCKING nit: fixed in the amended signed
commit (comment-only change to backticks on the new helper's JSDoc);
static gate re-run clean after the amend. The LLM review ran on the
pre-amend diff; the amend changed only that comment line.
