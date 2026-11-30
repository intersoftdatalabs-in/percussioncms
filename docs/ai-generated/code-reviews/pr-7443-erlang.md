# Erlang independent review — PR #7443: fix(WebUI): reduce handleLabelSave complexity via extracted entry guards (#7399)

Status: LGTM — independent review, static gate clean, Codex clean, checks green.
Erlang version: 0.1.1. Branch: `fix/issue-7399-label-save-complexity`. Files in scope: TemplateDetailPanel.tsx / TemplateDetailPanel.test.tsx.
Closes parent residual #7399 (no-behavior-change residual slice; acceptance criteria met).

## Static gate (`mkd-code-review --machine-only`, no Ollama per operator direction)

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


### Codex review (LLM reviewer, read-only `codex review --base origin/main`)

The extracted guards preserve the existing save-blocking conditions and lock-error behavior. No actionable regressions were identified, and all 65 TemplateDetailPanel tests passed.

## Independent verification notes (Erlang, third eye)

- Read the full production diff. Guard extraction is condition-identical: the nine
  disjuncts (`!detail`, `!labelEditing`, `!heldLock`, `labelBusy`,
  `labelInflight.current`, `descriptionInflight.current`, `descriptionEditing`,
  `inflight.current`, `busy`) are snapshotted field-for-field into
  `isLabelSaveBlocked`; the nested lock-error predicate
  (`!heldLock && labelEditing && !labelBusy && !descriptionEditing`) moved verbatim
  into `shouldReportLabelLockError`. `detail` is typed `TemplateDetail | null`
  (object-or-null), so `!detail` and `detail == null` coincide; the added narrowing
  guard is implied-but-required (TS cannot narrow across the helper) and is
  commented inline. Snapshot-then-branch reads the same state the inline version
  read (no awaits between reads). No behavior change possible.
- Behavioral tests present and meaningful: truth table covers all nine guard
  disjuncts individually (allow-open + 3 entry blocks + 6 busy/inflight blocks),
  five lock-error matrix cases, plus a UI wiring test (mid-edit lock loss disables
  Save, keeps the editor open, fires no PUT). No string-grep assertions.
- No filesystem I/O in the change. Playwright exemption is valid per the
  WebUI/AGENTS.md pure-refactor rule; Vitest (65 tests in file) covers the surface.
- Residuals: machine analysis reports 0 findings on touched files. Preexisting
  out-of-diff complexity in the same file (`BindingExpressionCell`, open issue
  #7428) is acknowledged and linked — reuse-and-link, no duplicate filed. Parent
  residual #7399 is closed by this PR.
