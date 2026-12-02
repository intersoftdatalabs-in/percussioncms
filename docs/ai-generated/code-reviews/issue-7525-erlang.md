## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The bulk-attach flow introduces a reproducible folder-listing race and loses modal focus handling after a successful attachment refresh. Existing focused tests pass, but additional review probes confirmed both defects.

Full review comments:

- [P2] Keep the bulk report mounted while refreshing relationships — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/editor/EditorRelatedContentPanel.tsx:725-727
  After any successful attachment, this reload sets `loading` and clears `choices`, unmounting the enclosing insert form and bulk dialog. When the refresh completes, the dialog remounts while `bulkOpen` remains true, so `useDialogFocusTrap` does not rerun: focus is lost and Tab can escape the modal report. A failed refresh can leave the report inaccessible altogether. Keep the report mounted independently of the relationship-loading condition.

- [P2] Prevent stale folder responses from replacing the current listing — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/editor/EditorRelatedContentPanel.tsx:658-659
  Folder navigation buttons remain enabled during loading, allowing overlapping requests. If an author clicks folders A then B and A responds last, `bulkPath` still displays B while this assignment replaces its rows with A's items. The author can then select and attach items from the wrong folder. Disable navigation while loading or use a request-generation check so only the latest response updates rows, errors, and busy state.

### Mitigation of Codex [P2] findings (same turn)

- Report-remount focus loss: reload moved from apply-time to dialog dismiss (
  dismissBulk reloads only when attached > 0), so the report stays mounted and
  focus-trapped across the refresh.
- Stale folder listing: bulk folder-navigation buttons now
  disabled while listing or attaching.
- Re-ran mkd-code-review --machine-only after the fixes: 0 findings, approve.
  Affected Vitest suites re-run green.
