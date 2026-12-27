# Pre-push local code review — issue 9322
## Erlang (mkd-code-review, machine-only)
## Summary

Machine analysis found **4** finding(s) (4 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- In-diff: 4 finding(s); preexisting: 0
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

- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:183` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — stale bridge teardown is best-effort; a failed dispose must not block reinstall or log console errors. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:204` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — listener teardown is best-effort during iframe document unload/dispose; each listener removal is independent. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:246` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — selector is a fixed constant; an unsupported/legacy matches() call simply continues the ancestor walk. (via in_source_mkd)
- `patterns.hard_gate` on `WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:428` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9322; precedent #8957) — target origin is validated http(s) (never *); a vanished/detached parent window must not throw a console error from an input listener. (via in_source_mkd)

</details>

### Codex review
Converge rounds (max 3): round 1 P2 (classic psAaLabel-only slot fallback dropped) fixed by injecting the loaded slot catalog into the bridge; round 2 P2s (dependent-id snippet fallback dropped; stale host hover highlight after bridge replacement) fixed by mapping dependent ids through slot item hints and emitting a null hover on dispose; round 3 found no actionable regressions. Erlang static gate re-run clean on final HEAD.

#### Round 1 (fixed)

The bridge replacement drops existing label-based classic slot selection. All 71 tests in the five focused test files passed, but they do not cover this integration regression.

Review comment:

- [P2] Preserve label-based selection for classic slot markers — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261227T143140Z/WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:245-249
  For a classic marker such as `<div class="PsAaSlot" psAaLabel="Sidebar">` without a numeric object ID, the bridge now resolves the click to `null`, clearing selection instead of selecting the slot. The removed `resolveCanvasSlotSelection` listener supported matching `psAaLabel` against loaded slot names/labels, with an existing regression test in `overlayFields.test.ts`. Preserve that fallback through the bridge and host resolution so these previously supported previews remain selectable.

#### Round 2 (fixed)

The bridge drops an existing snippet-selection fallback and can leave stale hover highlights after reinjection. Both behaviors were confirmed with focused execution of the generated bridge.

Full review comments:

- [P2] Preserve dependent-ID fallback when resolving snippet selection — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261227T143140Z/WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:286-289
  For preview markers containing `data-assembly-slot-id` and `data-assembly-dependent-id` but no relationship ID, the bridge now emits only the slot ID. The removed `resolveCanvasSlotSelection` listener previously matched the dependent ID against `slot.items` and selected the corresponding snippet; the new host handler instead clears snippet selection. Preserve that fallback through the bridge and cover it with a regression test.

- [P2] Clear host hover state when replacing the sender bridge — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261227T143140Z/WebUI/src/main/ts/visualCanvas/canvasSenderBridge.ts:157-163
  If the slot catalog changes while a preview marker is hovered, reinjection disposes the old bridge without clearing its host highlight. The replacement initializes `lastHoverKey` to an empty string, so subsequently leaving the marker or iframe suppresses the null-hover message as a duplicate. The host slot remains highlighted until another annotated target is hovered. Clear the previous hover during disposal or ensure the replacement sends an initial clear.

#### Round 3 (clean)

No actionable regressions were identified in the diff. All 73 tests across the five affected Vitest suites passed; live-CMS Playwright tests were not run.
