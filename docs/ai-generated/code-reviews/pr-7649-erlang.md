## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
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

Recorded Codex verdict: **0 in-diff P0/P1** (1 adjudicated P2, non-blocking).
Codex review: independent LLM pass over the PR diff vs origin/main.

The warning renders correctly for mocked stale responses, but the normal editor request does not receive failed-rescan freshness information. Consequently, the advertised last-known warning remains absent in that operator workflow.

Review comment:

- [P2] Connect the stale warning to failed-rescan results — ~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-review-7649/WebUI/src/main/ts/design/TemplateSourceEditor.tsx:593-598
  After an Admin's forced rescan fails, reopening the editor still shows cached counts without this warning: `getMigrationStatus()` never requests a rescan, and `LegacyDefinitionXmlMigrationAdaptor.getStatus(false)` initializes `stale=false` when a cached report exists. The first-touch fallback does not cover this scenario either: without a previous report, a failed scan returns null and the banner uses its heuristic fallback. Preserve freshness information across status reads or supply the failed-rescan result to the editor, and test that production interaction rather than only mocking `stale:true`.

Adjudication (Erlang): non-blocking. Persisting failed ON_DEMAND rescans
server-side would mutate read state on a report-only endpoint and change the
#7636 fail-open contract; endpoint contract changes are constrained to a
rest/sitemanage PR (sibling #7646). This slice is detection/reporting only by
design (verify-first for #7638 / parent #2626). No new issue filed (no child
proposals for parent #2626 this run).

## Notes (Erlang independent verification)

- Diff read in full (11 files, +200/-3): 4 WebUI main files, 3 Vitest
  files, 1 Playwright surface spec, 1 product-docs page, 1 pre-push
  report artifact + 1 proof PNG.
- `MigrationStatus.stale` / `LiveMigrationCounts.stale` wired with
  `=== true` coercion (missing → `false`), consistent with neighboring
  `clean`/`detectionRan` handling. Stale resolves to counts (fail-open
  annotation), never hidden — matches the documented contract.
- Behavioral tests (blocking-gate requirement) present and on-point:
  unwrap stale coercion, propagation stale-true/false, banner note
  rendered on stale + absent on fresh, Playwright stale branch
  (note when `raw.stale === true`, absent otherwise).
- Change-class closure met for a WebUI product-screen slice: Vitest +
  Playwright + product-docs (`design-templates.md` stale-note bullet,
  `[x] Product documentation`). No Java change by design — REST stale
  (#7634) and sitemanage stale-flag (#7636) verified already shipping
  with tests (#7642 `LegacyDefinitionXmlMigrationAdaptorTest`).
- No file I/O / path handling in diff (TS UI only) — portability gate N/A.
  No secrets, no swallowed exceptions, no rule-file changes.
- Dual-model approval: Erlang LGTM + Codex zero in-diff P0/P1.

Cycle: stonemonkey-20261203T151051Z. PR: #7649
(#7638 slice, parent #2626, branch fix/issue-7638-next-dual-ship-exit).
