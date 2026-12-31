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

- File: WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:86 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `PageTemplateLayoutPanel` cognitive=31 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

#### Round 1 ([P1], fixed in commit b7c61262b7)

The new metadata navigation permits a subsequent layout save to overwrite successfully saved metadata with stale values. Both affected Vitest suites pass (77 tests), but they do not exercise this persistence sequence.

Review comment:

- [P1] Reconcile saved metadata before returning to the mounted editor — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:315-319
  If a user opens HTML metadata from the layout editor, saves a head/body/doctype change, returns, and saves the layout, the metadata change is silently reverted. The mounted editor retains its original `layout.sourceXml`; `serializePageTemplateXml()` submits those old metadata fields with the layout, and `PSTemplateService.updateMetaData()` only inherits stored values when incoming fields are null. Reconcile freshly saved metadata into the editor's current state and save baseline while preserving unsaved layout edits, and cover the metadata-save → layout-save sequence with a regression test.

#### Round 2 ([P1]x2 + [P2], fixed in commit 5610c21f45)

Three targeted regression tests reproduced lost layout edits, stale metadata overwrites, and background keyboard mutations. The metadata reconciliation and mounted-editor lifecycle need additional synchronization.

Full review comments:

- [P1] Preserve current edits when metadata reconciliation completes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx:625-630
  If the metadata reload is slow, users can save metadata, return to the editor, and make further layout edits before it completes. This callback replaces those edits with the `current` snapshot captured before the request, silently losing them and resetting history. A deferred-response regression test reproduces this. Merge into the latest layout state and coordinate history updates, or block editing until reconciliation completes.

- [P1] Block stale layout saves after metadata refresh fails — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx:642-645
  When metadata saves successfully but the subsequent reload fails, this catch silently leaves the old `sourceXml` available for saving. Returning to the editor and saving the layout then overwrites the newly saved metadata because `serializePageTemplateXml` preserves metadata from that stale XML. A rejected-reload regression test confirms that the stale save proceeds. Surface the refresh failure and require successful reconciliation before allowing layout saves.

- [P2] Suspend editor shortcuts behind metadata and site dialogs — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:306-308
  Keeping the editor mounted also keeps its document-level keyboard listener active. With focus on a metadata button or a site-dialog checkbox/button, Ctrl+Z still undoes layout edits behind the foreground surface; widget duplicate/paste shortcuts can likewise mutate the background editor. The editable-target guard does not cover these controls. A regression test reproduces a theme edit disappearing after Ctrl+Z on the metadata Back button. Pass an inactive/modal state to suspend editor shortcuts while either surface is open.

#### Round 3 ([P1], fixed in commit 3533347559)

The existing 81 focused tests pass, but a deferred metadata-save regression exposes a persistence race that can silently overwrite metadata.

Review comment:

- [P1] Block layout persistence while a metadata save is pending — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:323-326
  If a user starts Save metadata, clicks Back, and accepts the dirty confirmation before the request completes, this callback restores the editor with Save enabled. The metadata request continues, but `metadataRefreshKey` only changes after it succeeds, allowing a layout save using stale `sourceXml` to overwrite the metadata. A deferred-request regression test reproduces the enabled Save button. Prevent leaving metadata during its save, or block layout persistence from metadata-save start through successful reconciliation.

#### Round 4 ([P1], fixed in commit 16be14c741)

The 83 existing focused tests pass, but a deferred-response regression test confirms that overlapping layout and metadata saves can silently revert saved metadata.

Review comment:

- [P1] Block the metadata jump while a layout save is pending — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx:1850-1851
  If a user starts a layout save and then opens HTML metadata before it finishes, this action remains enabled, allowing overlapping saves. A late layout-save response unconditionally replaces the editor state in `handleSave`, overwriting even successfully reconciled metadata with stale `sourceXml`; the next layout save silently reverts the saved metadata. This is reproducible with deferred save responses. Disable the metadata jump while `busy`, or serialize the two persistence flows so an older layout response cannot overwrite reconciled state.

#### Round 5 ([P2] correctness, fixed in commit f6df5cd8c0)

The new metadata jump permits an initialization race that can silently revert saved metadata. The two affected component test files passed all 85 tests, but do not cover this ordering.

Review comment:

- [P2] Block metadata navigation until the initial layout load settles — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx:1860-1861
  While the editor is loading, this action remains enabled because `busy` only covers saving. If the initial layout GET has returned but `Promise.all` is still waiting for themes or widgets, a user can open and save metadata before initialization finishes. Reconciliation then merges into null layout/baseline/history and marks itself complete; initialization subsequently installs the old XML. A later layout save silently reverts the saved metadata. Disable this jump during initialization or coordinate initialization with reconciliation so stale results cannot win.

#### Round 6 ([P2] focus hardening, recorded as residual per host cap — adjudicated by host Erlang phase)

The new Sites-from-editor flow leaves background editing controls keyboard-accessible while a modal is open. The two focused Vitest suites pass all 86 tests, but do not cover this focus behavior.

Review comment:

- [P2] Prevent keyboard interaction with the editor behind Sites — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:319-322
  When Sites is opened from the editor using the keyboard, focus remains on the opener: `PageTemplateSitesDialog` only installs `useDialogEscape`, without moving or trapping focus. The new `inactive` prop suspends shortcuts and canvas interaction but leaves ordinary editor controls enabled, so Tab reaches background theme/CSS inputs and Save instead of the site's checkboxes. Make the background editor inert while the dialog is open and move/trap focus inside the dialog.
