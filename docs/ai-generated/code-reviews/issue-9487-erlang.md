# Issue #9487 — pre-push local code review (sanitized)

## Pre-push local code review

## Summary

Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (4)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:247` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — stale bridge teardown is best-effort; a failed dispose must not block reinstall or log console errors. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:281` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — listener teardown is best-effort during iframe document unload/dispose; each listener removal is independent. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:323` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — selector is a fixed constant; an unsupported/legacy matches() call simply continues the ancestor walk. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:1274` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — target origin is validated http(s) (never *); a vanished/detached parent window must not throw a console error from an input listener. (via in_source_mkd)

</details>

### Codex review

Round 1 reported one in-diff [P2] (nested annotations stamped by host highlights); fixed in the follow-up commit (owning-marker restriction + nested-annotation Vitest). Round 2:

No actionable regressions were identified against the specified merge base. All 23 sender-bridge unit tests and the TypeScript type check passed; live-CMS Playwright tests were not run.

Round 1 (fixed):

The 22 sender-bridge tests pass, but nested annotations cause unrelated descendant fields to receive target highlights. This behavior was independently reproduced with a slot containing title and body fields.

Review comment:

- [P2] Highlight only the target's owning annotation — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-stonemonkey-20261229T0549/WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:1052-1055
  When a slot or widget contains annotated inline fields, `resolveTarget(el)` resolves those descendants to their enclosing slot/widget, so every field also receives the selection or hover outline. For example, selecting a slot containing annotated title and body fields stamps all three elements, producing multiple nested outlines rather than highlighting only the selected slot. Resolve the owning marker and stamp that element instead of every candidate whose ancestor resolves to the target; add coverage for nested annotations.
