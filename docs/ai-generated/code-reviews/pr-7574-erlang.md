# Pre-push local code review — PR #7574 (issue #7551)

Scope: `cloneItemToFolder.ts` (`CloneRenamePartialError` + guard + rename-step
throw), `CloneToFolderDialog.tsx` (partial-copy state + rename-only retry),
`ContentExplorerShell.tsx` (refresh-then-rethrow), `ReducedActions.tsx`
(rename-only retry handler), `messages.ts` (new copy), Vitest suites,
Playwright spec, product-docs row. Base: origin/main.
Persona: Erlang Shen (strict, independent of implementer).

## Static gate

Author evidence: `mkd-code-review --machine-only` 0 findings; Codex clean;
full WebUI suite green, `tsc` clean, C5 Tier L live proof green. Checks on
this PR: all COMPLETED SUCCESS/SKIPPED/NEUTRAL, 0 failures.

## Erlang this-run verdict: LGTM

- Partial failure carries the persisted generated-name copy path, so the copy
  is never silently dropped; resubmit stays disabled until rename-only retry
  succeeds or cancel — retry renames the copy without a second copy POST, so
  retrying cannot duplicate.
- Shell refreshes list+tree on the partial path (persisted copy becomes
  visible), then rethrows so the dialog shows the partial message — exactly
  one refresh per outcome, no double-refresh.
- Retry-failure path preserves the copy path (`copyPath` fallback when the new
  error is not itself partial) — the dialog never loses the retry target.
- `onRetryRename` optional: without a handler the dialog still names the copy
  path; submit stays enabled only in that handler-less case (documented).
- Type guard accepts cross-realm errors by `name` + `createdCopyPath` shape,
  not just `instanceof` — robust across bundle boundaries.
- Tests behavioral (retry renames without second POST, dialog disables
  resubmit until retry, shell refresh on partial); product-docs row updated.

Findings: none blocking. Non-blocking note: the rename-step `catch`
discards the underlying server reason (status-specific text from
`formatCloneItemError` is replaced by the partial message); acceptable for
this slice since the copy path — the actionable datum — is always surfaced,
but a future slice could chain `cause` for diagnosability.
