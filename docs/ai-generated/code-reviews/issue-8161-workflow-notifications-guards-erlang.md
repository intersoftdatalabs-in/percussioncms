# Erlang review: issue #8161 WorkflowNotificationsSection attach-draft / name-change guards

**Branch:** `fix/issue-8161-workflow-notification-guards`
**Date:** 2026-12-13
**Reviewer persona:** Erlang (strict, independent of implementer), machine-only static gate plus agy LLM review
**Recommendation:** approve
**Gate:** May commit/push: **yes**

## Summary

Residual from the Erlang review of PR #8157 (#8122, parent #1690). Two guards land in
`WorkflowNotificationsSection.tsx`:

1. The attach-form draft (definition, recipient type, TO/CC) is cleared when the selected
   transition changes, so a draft typed for one transition cannot be carried into another.
   No write happens without an explicit Attach click.
2. Every post-await `setState` in the mutation handlers (definition save/delete, attach,
   detach, attachment reload) is now gated by a current-name ref check. A result that settles
   after the parent switches the workflow name can no longer write notices, errors, attached
   rows, or editor state into the newly selected workflow.

Vitest covers both shapes (draft clearing, stale definition save, stale attach) and the
existing `developer-workflow-notifications.spec.js` Playwright spec now asserts the draft
reset between transitions against a live H2 CMS.

## Scope

| Path | Change |
|------|--------|
| `WebUI/src/main/ts/developer/WorkflowNotificationsSection.tsx` | `nameRef`/`isCurrentWorkflow` guards; `clearAttachDraft` on transition change |
| `WebUI/src/test/ts/developer/WorkflowNotificationsSection.test.tsx` | 3 new Vitest cases (draft reset, stale save, stale attach) |
| `modules/perc-qa-automation/frontend/tests/developer-workflow-notifications.spec.js` | transition-switch draft-reset assertions |

## Static gate (mkd-code-review)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (`2c94975720`, 3 files) against repo `AGENTS.md`.
No `[BLOCK]` findings.

### Findings

- **[NON-BLOCKING]** `WorkflowNotificationsSection.tsx:155-157` — `isCurrentWorkflow` compares
  `nameRef.current === requestedName` rather than a monotonic epoch/generation counter (or mount
  ref). Two minor edge cases remain:
  1. **A → B → A switch**: switching away from workflow `A` (which clears `selectedKey` and
     `editorOpen`) and back to `A` while an `A` mutation is still in flight satisfies
     `isCurrentWorkflow("A") === true`, allowing `saveDefinition` to call `reloadAttachments()`
     with a stale `selected` closure even though `selectedKey` is now `""`.
  2. **Unmount**: if the component unmounts while `saveDefinition` or `confirmDeleteDefinition`
     is in flight, `nameRef.current` stays equal to `requestedName`, so post-mutation follow-up
     reads (`listWorkflowNotificationDefs` / `reloadAttachments`) still fire after unmount.
     Incrementing a `workflowEpochRef` on `name` change (and on unmount cleanup) would close both
     without adding complexity.

- **[NON-BLOCKING]** `WorkflowNotificationsSection.test.tsx:464` — In "drops an attach result
  that settles after the workflow switches", `otherGraph` has `edges: []` and `selectedKey`
  resets to `""`, so `selected` is `null` and the attachments container is unmounted.
  `expect(screen.queryAllByTestId(/developer-wf-notif-attached-/)).toHaveLength(0)` would
  therefore pass even if `setAttachments(...)` were unguarded. (The test is still non-vacuous
  because line 463 asserts `developer-wf-notif-notice` is `null`, which genuinely exercises the
  guard in `attach`.)

### Disposition of non-blocking findings

Both are recorded, not blocking. The A→B→A window writes only into the workflow the mutation
targeted (name equality is the issue's stated guard), and the unmount case is a React no-op
setState; neither can write into a *different* workflow's state, which is the defect #8161 fixes.
