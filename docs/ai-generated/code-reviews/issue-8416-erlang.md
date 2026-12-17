# Erlang review — issue #8416 (qa-cell-passwords secrets.heuristic)

Pre-push local review of branch `fix/issue-8416-qa-cell-passwords-secrets-heuristic`
against `origin/main` (`mkd-code-review analyze --pack percussion --format markdown
--gate advisory --git-base origin/main --machine-only`, sanitized).

## mkd-code-review (Erlang static gate)

## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 2 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md:169` -- *Justification*: ` with issue + precedent citation on the sink; the `String` field maps a CMS page reference like its `LOGIN_PAGE`/`REGISTRATION_PAGE`/`RESET_PAGE` siblings. Tests: `PSSiteResetPageColumnMappingTest` (column-name pin, String page-path type, getter/setter round-trip, sibling page-column family). | 2026-11-20 | fix/issue-6728-pssite-secret | 2027-11-20 | (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js:118` -- *Justification*: : adjudicated FP (issue #8416, precedent #5946/#6610) - suite name citing the loadQaCellPasswords helper, no credential material. (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js:210` -- *Justification*: : adjudicated FP (issue #8416, precedent #6610) - test title naming the QA_GENERATED_PASSWORDS_TEXT env var, no credential material. (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

### Verification summary
- Reviewed `git diff origin/main...HEAD` (2 files: [qa-cell-passwords-fail-loud.test.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-e/modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js) and [suppressions.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-e/docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md)).
- `CELL_TEXT` preserves the trailing-newline `Key=Value` format of the former `PASSWORDS_TEXT`, and all three stub returns and `FAKE_EDITOR` assertions are updated consistently.
- `node --test tests/unit/qa-cell-passwords-fail-loud.test.js` passes (`7 pass, 0 fail`).
- `mkd-code-review analyze --format json` on [qa-cell-passwords-fail-loud.test.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-e/modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js) reports `0` unsuppressed findings (`2` suppressed via `in_source_mkd` on lines 117/209 covering the verified-FP suite/test titles on lines 118/210, `recommendation: "approve"`, `may_commit_push: true`).
- `python3 scripts/verify-suppressions.py` passes (`PASS (124 rows)`), and both inline markers cite issue `#8416` and precedent `#5946`/`#6610` per `AGENTS.md`.
- No path-portability, license-header, agent-rule, or product-docs gates are violated (test/ledger-only change).
