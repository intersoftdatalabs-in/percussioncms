## Summary

Machine analysis found **6** finding(s) (4 suppressed), **1** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
- In-diff: 1 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 1
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1142 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=909 (max 20), cyclomatic=837 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/visualCanvas/canvasHostBridge.ts:209 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `subscribeCanvasHostSelection` cognitive=26 (max 20), cyclomatic=9 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:183` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — stale bridge teardown is best-effort; a failed dispose must not block reinstall or log console errors. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:209` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — listener teardown is best-effort during iframe document unload/dispose; each listener removal is independent. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:251` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — selector is a fixed constant; an unsupported/legacy matches() call simply continues the ancestor walk. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:704` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — target origin is validated http(s) (never *); a vanished/detached parent window must not throw a console error from an input listener. (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

(codex review unavailable: usage limit; fell back to agy plan mode)

No blocking issues found.

- `[NON-BLOCKING]` `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts` (`commitInline`, ~line 492): `lastInlineKeys[resolved.fieldName] = value` is updated before the host responds with `host/inline-ack`. If a commit is rejected and the host restores the DOM value, re-entering that exact same invalid value later will be deduplicated and will not re-emit `canvas/inline-commit` until a different value is committed.
- `[NON-BLOCKING]` `WebUI/src/main/ts/assembly/AssemblyHost.tsx` (`handleCanvasInlineCommit`, line 6310, and `handleCanvasDrop`, line 6406): unused parameters `kind` and `index` are explicitly silenced with `void kind;` / `void index;`.

Other checks passed:
- Origin, source window, channel/version/direction, and payload validation are enforced on both sides (`canvasSenderBridge.ts` `onHostMessage` and `canvasHostBridge.ts` / `AssemblyHost.tsx`).
- `showInlineAck` writes via `textContent` (no HTML injection sink).
- Locked page regions are refused in both `handleCanvasDropTarget` and `handleCanvasDrop`.
- `product-docs/8.2/admin/active-assembly.md` is updated alongside unit tests (`AssemblyHost.canvasProtocol.test.tsx`, `canvasHostBridge.test.ts`, `canvasSenderBridge.test.ts`) and Playwright spec (`assembly-canvas-protocol.spec.js`).
