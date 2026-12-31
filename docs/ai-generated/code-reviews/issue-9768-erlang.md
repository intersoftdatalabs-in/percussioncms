# Pre-push local code review — issue #9768

- Base: `origin/main`
- Branch: `fix/issue-9768-assemblyhost-modes-load-timeout`
- Scope: 1 test-only file (`WebUI/src/test/ts/assembly/AssemblyHost.modes.test.tsx`)

## Static gate (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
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

- Codex review: unavailable (usage limit reached / interrupted; see `scratch/codex-review-9768.log`).

### LLM review (agy / gemini-helium-low)

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (`a48ce0e8d1`): 1 test-only file changed
(`WebUI/src/test/ts/assembly/AssemblyHost.modes.test.tsx`). Adding
`await waitFor(() => expect(loadChoices).toHaveBeenCalled(), { timeout: CHOICE_CATALOG_WAIT_TIMEOUT })`
before `resolveChoices(...)` and passing `{ timeout: CHOICE_CATALOG_WAIT_TIMEOUT }`
to the subsequent catalog-arrival `waitFor` calls is safe and preserves existing
assertions.

- `[NON-BLOCKING]` `AssemblyHost.modes.test.tsx:37`: `CHOICE_CATALOG_WAIT_TIMEOUT`
  is `8_000` ms, which exceeds Vitest's default 5s per-test timeout if
  `vitest.config` doesn't raise `testTimeout`; under extreme worker starvation,
  the test timeout could fire before the `waitFor` timeout. (Note: `WebUI/src/main/frontend/vite.config.ts`
  sets `testTimeout: 20_000`, so the 8s backstop stays under the per-test ceiling.)
