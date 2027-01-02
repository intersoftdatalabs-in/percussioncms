# Erlang review — issue #9823 (Active Assembly inline rich-text attribute inspector)

Seat: work-deepseek (work seat 10) · cycle stonemonkey-20270101T213603Z
Branch: `fix/issue-9823-richtext-attr-inspector` · base: `origin/main`

## Static gate (mkd-code-review analyze --pack percussion --machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/assembly/RichTextToolbar.tsx:174 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `describeFormatButton` cognitive=3 (max 20), cyclomatic=22 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (codex)

### Codex review — round 1 (before fixes)

The inspector mishandles linked images and selection-free editing, and can remove decorative-image accessibility metadata. All 141 focused tests pass, but direct DOM reproductions confirm these uncovered defects.

Full review comments:

- [P2] Resolve selected images before their enclosing links — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270101T213603Z/WebUI/src/main/ts/assembly/richTextCommands.ts:2331-2335
  When an image inside an anchor is selected with `Range.selectNode(img)`, the range's start container is the anchor. This ancestor check therefore returns the link before inspecting the selected image, so the inspector displays link fields and all image attribute commands refuse the selection. Check for an explicitly selected image before falling back to its enclosing anchor.

- [P2] Preserve the fallback element when no selection exists — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270101T213603Z/WebUI/src/main/ts/assembly/RichTextToolbar.tsx:623-627
  When there is no selection and the region contains a single link or image, `richAttributeState` enables and populates the inspector, but the saved range is null. Apply then calls `restoreRichSelection`, which places a collapsed caret at the region end; resolving attributes now returns `none`, silently closing the inspector without applying any edits. Capture a range addressing the fallback element when opening the inspector, or retain that element explicitly.

- [P2] Preserve empty alt attributes on decorative images — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270101T213603Z/WebUI/src/main/ts/assembly/richTextCommands.ts:2431-2434
  For an existing decorative image with `alt=""`, applying the inspector—even when changing only its dimensions—unconditionally calls this setter and removes the empty attribute. Missing alt text is not equivalent to empty alt text: assistive technology may announce the image filename instead of ignoring it. Handle `alt` separately so an empty field stores `alt=""` rather than removing the attribute.

All three P2 findings were fixed (commits 2, 3): linked-image node selection resolves the image; the no-selection fallback materializes a selection on the lone element; empty alt stores `alt=""` (decorative) instead of removing the attribute.

### Codex review — round 2 (before fixes)

The inspector's validation-error path transfers keyboard focus to editable content, risking unintended edits while the dialog remains open. The existing 146 focused tests pass, but an additional focus regression test fails.

Review comment:

- [P2] Keep focus in the inspector when dimension validation fails — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270101T213603Z/WebUI/src/main/ts/assembly/RichTextToolbar.tsx:654-658
  When an author enters an invalid dimension such as `12.5` and presses Enter, `restoreRichSelection` focuses the editable region before validation runs. The error leaves the inspector open but focus remains on the selected image, so pressing Backspace to correct the number can delete the image instead. Validate before restoring editor focus, or return focus to the invalid field on failure. A focused regression test confirms that focus currently moves to the editable region.

Fixed (commit 3): image dimension validation runs before replaying editor focus, so a rejected value keeps focus in the dialog.

### Codex review — round 3 (before fixes)

The inspector mixes live selection state with its saved opening selection, causing inconsistent forms and partial attribute updates. The 146 existing focused tests pass, but an additional selection-change regression test reproduces the issue.

Review comment:

- [P2] Preserve the inspector's element kind until it closes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20270101T213603Z/WebUI/src/main/ts/assembly/RichTextToolbar.tsx:491-492
  If an author opens image attributes and then clicks a link elsewhere in the same editable region, `selectionchange` recomputes `attributeState` and switches the dialog to link controls without resetting its draft values. Apply nevertheless restores the original image selection, so the displayed form and edited element disagree. This also bypasses image-dimension validation, allowing partial edits to apply while invalid dimensions are silently discarded. Snapshot the element kind when opening the inspector, or close and reinitialize it when the selection changes.

Fixed (commit 4): the inspector snapshots the opened element kind; the dialog fields and Apply validation follow that snapshot and Apply closes without edits when the opener element is gone or changed kind.

### Codex review — round 4 (final)

No actionable defects were found in the changes. TypeScript checking succeeded, and both affected Vitest suites passed all 147 tests; Maven and live-CMS Playwright verification were not run.
