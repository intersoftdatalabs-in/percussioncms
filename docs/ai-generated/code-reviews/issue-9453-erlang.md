## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1178 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1125 (max 20), cyclomatic=1075 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

codex review unavailable (usage limit quota); fallback agy --mode plan --model gemini-helium-low:

No actionable regressions.

Summary of what was checked in `git diff origin/main...HEAD` (`edba2eaecf`):
- [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L2279-L2294) and [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx#L7551-L7563): Both the initial load path and the snippet inline-commit path fail closed when `contentType` is missing/blank, `loadType` throws, or `detail.fields` is not an array; `cancelled` guards are preserved on load, and the page-owner commit path also fails closed via empty `overlayFields`.
- [AssemblyHost.canvasProtocol.test.tsx](WebUI/src/test/ts/assembly/AssemblyHost.canvasProtocol.test.tsx#L773-L888): Behavioral unit tests cover all three snippet schema failure cases and the page schema load failure case.
- [assembly-canvas-protocol.spec.js](modules/perc-qa-automation/frontend/tests/assembly-canvas-protocol.spec.js#L362-L419): Playwright companion verifies the rejected ack, notice, zero PUTs, and uses portable `path.join`.
- [active-assembly.md](product-docs/8.2/admin/active-assembly.md#L337-L341): Product documentation is updated to match the fail-closed behavior.
- No rule files modified; no path portability, security, or contract issues found in the diff.
