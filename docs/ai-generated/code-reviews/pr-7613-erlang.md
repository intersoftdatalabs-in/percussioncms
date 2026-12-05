# Erlang review — PR #7613 (this-run, independent re-review)

- Status: clean — static gate 0 findings / 0 blocking bugs; Codex 0 in-diff P0/P1 (1 P2 recorded)
- Verdict: LGTM with P2 noted — COMMENT (no merge: own-model PR, checks not green yet)
- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7613 (fix #7609, shim-4 slice of #2626)
- Reviewer persona: erlang 0.1.1, independent of Work implementer (model:muse-spark-1.3-contributor)
- Checks snapshot at review time: Detect language changes pass; product-docs build smoke pass; signed-commits pass (ubuntu+windows); Analyze (java-kotlin) PENDING; Analyze (javascript-typescript) skipping. mergeStateStatus BLOCKED, reviewDecision REVIEW_REQUIRED.
- Residuals this run: none (machine-only 0 findings → no pre-existing bug rows in touched files; child slices #7610/#7611 already filed by Work)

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

### Codex review

Codex review: 1 in-diff finding, highest severity [P2] — zero in-diff [P0]/[P1].
Codex verdict: approve (P2 recorded as future hardening, not a merge block).

- [P2] Reject aliased backup destinations before copying — modules/perc-packages/src/main/java/com/percussion/packages/shim/PSLegacyDefinitionXmlApplyMigration.java:333-338
  If the backup directory contains an internal directory symlink, distinct inputs can overwrite the same snapshot file. For example, with `backup/rxconfig/Pages -> Widgets` and different `Pages/same.xml` and `Widgets/same.xml` inputs, both destinations pass `requireUnderRoot`, but the second copy replaces the first. Reproducing this with valid page/widget fixtures returns success and reports two backups, although the page backup contains widget XML. Preflight backup destinations for filesystem aliases, or reject symlinked backup ancestors, before copying.

Erlang assessment of the [P2]: genuine but narrow — it requires a pre-existing internal symlink inside the operator-supplied backup directory (the tool itself never creates symlinks, and the manifest gate forces a fresh backup directory per run). The output side already has the equivalent real-path + case-folded collision preflight (`preflightNoCollisions`); the backup side does not. Recorded as tech-debt hardening for a follow-up slice, not a BLOCK. Suggested fix for the follow-up: build the same `collisionKey` map over `realExistentPrefix(dest)` for every snapshot destination in `snapshotAll` before copying, and refuse on duplicates — mirroring the output preflight.

## Erlang notes (intent / closure, beyond the machines)

- Change-class closure complete for this slice: new final utility class + 15 behavioral JUnit (apply-behind-flag, backup round-trip + restore, dry-run parity, refusal cases) + runbook product-docs update (`legacy-definition-xml-upgrade-path.md` Step 3A + checklist, `definition-xml-dual-run.md` pointer). No WebUI surface (Playwright N/A), no Spring/CXF context participation, no public-signature changes (downstream: none).
- Cross-platform: path logic uses `Path`/`Files`/`realExistentPrefix` with case-folded collision keys — portable. No hardcoded separators in production paths observed.
- `docs/ai-generated/code-reviews/issue-7609-erlang.md` is committed inside this PR diff; harmless review artifact, consistent with the workflow's durable-report convention.
- Merge hold reason is purely procedural: own-model PR requires green checks for the dual-model merge trigger, and CodeQL java-kotlin was still pending at review time. No code changes requested.
