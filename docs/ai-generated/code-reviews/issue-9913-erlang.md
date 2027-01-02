# Pre-push local code review — issue #9913

Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, sanitized) and independent LLM review (`codex review --base origin/main`, rounds 1-4, sanitized; `--machine-only` skips the LLM stage inside mkd-code-review per host direction — no Ollama used).

Round history: r1 found two in-diff P2s (Preview-Only regions still intercepted paste; nested HTML regions double-inserted) — both fixed with regression tests. r2 found nested non-HTML fields' pastes were claimed by the outer HTML region — fixed with an origin-ownership check plus test. r3 found whitespace-only plain pastes were swallowed — fixed (every line break preserved exactly) plus tests. r4: no actionable defects. Static gate stayed at 0 findings / approve on every round.

## Erlang static gate (final round)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._


### Codex review — round 1 (fixed: Preview-Only + nested double-insert)

The focused suite passes all 12 tests, but additional regression checks reproduce paste mutations in Preview Only mode and duplicate insertion in nested regions.

Full review comments:

- [P2] Skip paste handling when the region is not editable — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextPaste.ts:289-291
  When Preview Only is enabled, `setPreviewOnly()` sets `contenteditable="false"` but retains `data-assembly-value="html"` and this listener. Pasting over the region therefore still passes this check; when native insertion fails, the Range fallback edits the supposedly read-only preview and dispatches an input event. Check the region's current editability before intercepting the paste.

- [P2] Handle a bubbling paste only in its owning region — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextPaste.ts:336-338
  When explicit field markers are nested, `collectExplicitHits()` mounts both regions, so a paste in the inner HTML region reaches both listeners. The outer handler does not check whether the event was already handled, and its containment check also accepts the inner selection, inserting the clipboard contents twice. Restrict handling to the nearest owning field or skip an already-prevented event; a nested-region regression test reproduces the duplicate insertion.

### Codex review — round 2 (fixed: nested non-HTML origin)

The 14 added unit tests pass, but an additional regression probe confirmed that a paste into a nested non-HTML field is incorrectly intercepted by the outer HTML region.

Review comment:

- [P2] Exclude pastes owned by nested non-HTML fields — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextPaste.ts:358-359
  When an HTML overlay contains a nested text, number, or link overlay, its paste event bubbles to this listener without being default-prevented. Passing the outer element unconditionally makes the handler treat that paste as rich HTML, overriding the nested field's native behavior. For nested input controls, this can cancel the paste into the input and insert content into the surrounding HTML instead. Check the event's originating field/control before claiming it; the existing nested-region test only covers two HTML regions.

### Codex review — round 3 (fixed: whitespace-only plain paste)

The interceptor introduces a plain-text paste regression by swallowing valid whitespace-only content. The focused Vitest suite passes, but currently asserts this lossy behavior.

Review comment:

- [P2] Preserve whitespace-only plain-text pastes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270102T015954Z/WebUI/src/main/ts/assembly/richTextPaste.ts:120-125
  When the clipboard contains only a space or line breaks, this check discards the entire payload. `handleRichTextPaste` then prevents the browser's default paste, so users cannot paste a space between words or replace a selection with whitespace. Preserve whitespace as valid text rather than treating it as an empty clipboard; also preserve repeated blank lines instead of collapsing them.

### Codex review — round 4 (final)

No actionable defects were identified in the changes. All 16 rich-text paste unit tests passed, and TypeScript checking passed. Live-browser validation was blocked by sandbox restrictions.
