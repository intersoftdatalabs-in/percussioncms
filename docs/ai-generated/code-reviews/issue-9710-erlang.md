# Erlang pre-push review — issue #9710

Branch: `fix/issue-9710-compare-viewport-token-diff` vs `origin/main`.
Machine gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama per operator direction 2026-11-22), sanitized via `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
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

`codex review` was unavailable (usage limit — quota exhausted on this host), so the contract fallback `agy --mode plan --model gemini-helium-low` ran against the same diff. Output sanitized via `scripts/sanitize-erlang-review.py`.

`no actionable regressions`

One minor non-blocking observation:

- [NON-BLOCKING] [AssemblyCompareHost.tsx](WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L218-L224): When a changed field has an empty `value === ""`, `FieldValueCell` emits `data-diff-mode={mode}` (`"diff"`) while rendering the raw `"—"` placeholder rather than `"raw"`. This does not affect behavior or safety.

Summary of checks:
- **XSS / security:** `inlineTokenDiff.ts` produces plain-text segments only, and `FieldValueCell` renders React text nodes without `dangerouslySetInnerHTML`.
- **Correctness / bounds:** `diffInlineTokens` short-circuits identical values, round-trips all characters including Unicode/whitespace, and falls back cleanly beyond `MAX_INLINE_DIFF_TOKENS = 600`.
- **Viewport switcher:** Reuses shared `VIEWPORT_PRESETS` / `resolveViewportPreset` and `DESIGN_MSG` keys, keeps the last valid width on invalid custom input, and enables horizontal scrolling via `min-width: 0` on `.frameColumn` and `maxWidth: "none"` on the iframe.
- **Companions:** Unit tests (`inlineTokenDiff.test.ts`, `AssemblyCompareHost.test.tsx`), Playwright E2E (`explorer-assembly-compare.spec.js`), TMX keys + parity tests (`CmsUi.tmx`, `PSAssemblyAuthMessagesTmxParityTest.java`, `PSAssemblyCompareViewportDiffKeysTmxTest.java`), and `product-docs/8.2/admin/active-assembly.md` are all present and aligned.
- **Path portability:** No OS path or file I/O changes in the diff.
