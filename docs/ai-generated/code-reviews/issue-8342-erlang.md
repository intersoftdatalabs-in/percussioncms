<!--
  Copyright (c) 2026 Intersoft Data Labs, Inc.
  SPDX-License-Identifier: Apache-2.0
-->
# Pre-push code review — issue #8342 (Active Assembly authoring depth)

Static gate: `mkd-code-review analyze --pack percussion --format markdown
--gate advisory --git-base origin/main --machine-only` (LLM stage skipped by
`--machine-only` per operator direction; the `agy` LLM review below ran
instead). All reports sanitized with `scripts/sanitize-erlang-review.py`.

## Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 25 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon) — round 1

Two [BLOCK] findings (preview-only unmounted uncontrolled field-bar inputs;
rich-text toolbar reopening in preview-only), both fixed with regression
tests before the round-2 re-review. Full round-1 text:

Reviewed the uncommitted working-tree changes on `fix/issue-8342-active-assembly-depth` (`git diff HEAD` plus the 3 untracked test files; note `HEAD` `2052031c5f` is 1 commit behind `origin/main` `63dcff43cc`, so `git diff origin/main` additionally shows the inverse of `#8300`, which is out of scope here).

### Findings

- **[BLOCK]** [AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L1955-L2161): **Preview-Only unmounts uncontrolled overlay field inputs, causing silent data loss and baseline drift.**
  - Rendering `{previewOnly ? (<span data-testid="assembly-field-preview-only">...</span>) : ... (<div data-testid="assembly-field-list">...</div>)}` unmounts all non-inline field controls in `assembly-field-list`. Because those inputs/textareas/selects are uncontrolled (`defaultValue={field.value}` at lines 1995–2139), toggling **Preview only** on and back off resets every unsaved non-inline edit to `field.value`, contradicting the documented contract ("Field values are not changed by the toggle").
  - In addition, if `paintFieldOverlay` runs while `previewOnly` is active and `!painted.preserved` ([AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L953-L955)), `snapshotFieldBaseline(ownerId, [doc, fieldBarNode()])` snapshots an empty field bar, dropping the baseline for all non-inline fields.
  - **Fix:** Keep `assembly-field-list` mounted and hide it while `previewOnly` is true (e.g. `hidden={previewOnly}` / `display: none`) alongside the `assembly-field-preview-only` notice, and add a test verifying an unsaved non-inline field edit is preserved across a Preview-Only toggle round-trip.

- **[BLOCK]** [AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L884-L905): **Clicking an inline HTML field in Preview-Only mode re-opens the rich-text editing toolbar.**
  - `setPreviewOnly(doc, true)` leaves `data-assembly-value="html"` and `data-assembly-field` on the node, and `showForEvent` in `attachRichToolbarListeners` does not check `previewOnlyRef.current`. Clicking an HTML field in the preview iframe while Preview-Only is active calls `setRichField(...)` and exposes the inline rich-text toolbar.
  - **Fix:** Return early (and clear `richField`) when `previewOnlyRef.current` is true inside `showForEvent`, and add a regression test for clicking an inline HTML node while Preview-Only is active.

- **[NON-BLOCKING]** [overlayFields.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/test/ts/assembly/overlayFields.test.ts#L2397-L2422): The test `"preview-only hides contenteditable and mounted inputs, then restores them"` only exercises a `sys_EditBox` (`contenteditable`) node and never covers the `isFormValueElement` branch (`<input>`/`<select>` for link/date/datetime/keyword/yesno).

- **[NON-BLOCKING]** [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/messages.ts#L56): `ASSEMBLY_MSG.PREVIEW_ONLY_OFF` (`perc.ui.assembly@Edit outlines shown`) is registered in `messages.ts` and `CmsUi.tmx` but not referenced in `AssemblyHost.tsx`.

## LLM review (agy / gemini-pro-orchestrator-neon) — round 2 (re-review)

Round 1 BLOCKs verified fixed. One new [BLOCK] (`.fieldList` display:flex
overriding `[hidden]`) fixed with explicit CSS plus live Playwright
hidden/visible assertions; the [NON-BLOCKING] unused `PREVIEW_ONLY_OFF` key
was dropped from messages.ts, CmsUi.tmx, and its TMX test. Re-review text:

### Re-review of `#8342` (working tree vs `origin/main`, ignoring out-of-scope `#8300` inverse)

#### Status of previous preview-only fixes
- **Rich-text toolbar suppression in Preview Only** ([AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L885-L890)): Fixed and covered by behavioral test ([AssemblyHost.authoringDepth.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/test/ts/assembly/AssemblyHost.authoringDepth.test.tsx#L295-L346)).
- **Explicit `contenteditable="false"` instead of attribute removal** ([overlayFields.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/overlayFields.ts#L1673-L1676)): Fixed and covered ([overlayFields.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/test/ts/assembly/overlayFields.test.ts#L2410-L2412)).
- **Repaint while Preview Only is on** ([AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L953-L956)): Fixed (`paintFieldOverlay` re-applies `setPreviewOnly(doc, true)`).
- **Preserving uncontrolled field-bar edits across a Preview Only round-trip** ([AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L1972-L1978)): **Regressed by CSS cascade** — see `[BLOCK]` finding below.

---

#### In-diff findings

1. **[BLOCK]** [AssemblyHost.module.css:249-254](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.module.css#L249-L254) & [AssemblyHost.tsx:1974-1978](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L1974-L1978) — **`hidden` on `assembly-field-list` is overridden by `.fieldList { display: flex; }`**
   - `AssemblyHost.tsx` keeps the uncontrolled field list mounted in Preview Only mode using `hidden={previewOnly || undefined}` on `<div className={styles.fieldList} data-testid="assembly-field-list">`.
   - Because `.fieldList` declares author-origin `display: flex`, it overrides the user-agent `[hidden] { display: none; }` rule in real browsers. Toggling Preview Only ON leaves all non-inline field inputs visible and editable alongside the `Preview only — edit outlines hidden` notice.
   - **Test gap:** [AssemblyHost.authoringDepth.test.tsx:280-282](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/test/ts/assembly/AssemblyHost.authoringDepth.test.tsx#L280-L282) only checks `hasAttribute("hidden")` in jsdom, and [assembly-authoring-depth.spec.js:305](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/modules/perc-qa-automation/frontend/tests/assembly-authoring-depth.spec.js#L305) checks `assembly-field-preview-only` visibility without asserting `expect(page.locator('[data-testid="assembly-field-list"]')).toBeHidden()`.
   - **Fix:** Add `.fieldList[hidden] { display: none; }` in [AssemblyHost.module.css](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/AssemblyHost.module.css#L249-L254) (and assert `assembly-field-list` is hidden in Preview Only and visible again after toggling back in [assembly-authoring-depth.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/modules/perc-qa-automation/frontend/tests/assembly-authoring-depth.spec.js#L305-L310)).

2. **[NON-BLOCKING]** [messages.ts:56](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/WebUI/src/main/ts/assembly/messages.ts#L56) (and [CmsUi.tmx:32785-32786](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L32785-L32786)) — **Unused message key `ASSEMBLY_MSG.PREVIEW_ONLY_OFF`**
   - `PREVIEW_ONLY_OFF` (`"perc.ui.assembly@Edit outlines shown"`) is defined in `messages.ts`, registered in `CmsUi.tmx`, and asserted in [PSAssemblyDepthKeysTmxTest.java:57](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-3/modules/perc-i18n/src/test/java/com/percussion/i18n/PSAssemblyDepthKeysTmxTest.java#L57), but is never referenced anywhere in `AssemblyHost.tsx` or other callers. Either use it (e.g., status announcement when restoring edit outlines) or drop the unused key/TMX entry.
