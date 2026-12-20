# Erlang pre-commit review — refill-commit-spec-pr (uncommitted diff)

- **Verdict: BLOCK** (request-changes; may commit: **no** — fix the `[BLOCK]` findings below and re-review)
- **Persona:** erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + PATTERNS.md)
- **Engine:** `mkd-code-review` 0.6.2, `--pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama; LLM stage skipped by `--machine-only`, independent `agy` review run separately below). Machine stage: 0 blocking bugs, 1 suggestion. The BLOCKs below are manual + LLM findings the machine stage cannot see (git index/branch semantics, false-green exit paths) — they override the machine `approve`.
- **Date:** 2026-12-20
- **Scope:** uncommitted diff in worktree `refill-spec-pr`, branch `fix/refill-commit-spec-pr` (HEAD == `origin/main` 2ee8cd852d9e; diff is working-tree only): `scripts/night-backlog-refill.py`, `scripts/test_night_backlog_refill.py`, `scripts/README.md`. No PR exists yet; this is the pre-commit gate.
- **Tests independently re-run by reviewer:** `python3 -m pytest scripts/test_night_backlog_refill.py -q` → **22 passed**. Passing tests do not cover the failure paths below (fake-runner happy path + `pr_create` failure only).
- **Reviewer probes:** throwaway local git repositories exercised with the real `commit_and_open_spec_pr` (real git, fake `gh`) to verify git-semantics claims; results cited per finding. No files in the reviewed worktree were edited by the reviewer except this report.

## [BLOCK] findings (in-diff bugs — hard gate)

### 1. `git commit` without pathspec sweeps in unrelated pre-staged files — `scripts/night-backlog-refill.py:464-467`

`git add -- <drafts>` stages the drafts, but `["git", "commit", "-m", title, ...]` then commits **everything in the index**, contradicting the docstring promise at `:405-407` ("commit only the `openspec/changes/refill-*/` paths"). Probe proof: with an unrelated file pre-staged before the call, the resulting docs commit contained that file alongside the draft. In the unattended night worktree the index can plausibly hold leftovers (an earlier interrupted run, a previous failed check-in attempt, runner staging) — they would be silently swept into the docs PR.

Fix: `["git", "commit", "--only", "-m", title, "-m", commit_body, "-m", footer, "--", *drafts]`, and assert the restriction in the created-PR test (ideally a real-git behavioral test).

### 2. Failed check-in still returns success, stamps cooldown, and hides the draft — `scripts/night-backlog-refill.py:666-687, 697-722`

When `commit_and_open_spec_pr()` returns `failed` (e.g. `git_push` or `pr_create` after a successful commit), `_fail()`'s restore switches back to the original branch, which **removes the committed draft files from the working tree** (they survive only on the local `docs/refill-*` branch). Meanwhile `run_refill` has already written the cooldown state file (`:667` / `:700`, before the check-in call) and still returns `(0, {"status": "refill_completed", ...})`. Probe proof (fake runner, `pr_create` boom): `rc=0`, `status=refill_completed`, `spec_pr_status=failed`, cooldown state written. The payload branch name is printed to the loop log, so this is not invisible to a human reading logs — but to any rc/status consumer it is a false green (PATTERNS hard gate), no automated retry can recover the draft (next refill cannot see it in the tree; a worktree reset/prune drops the local branch), and the 6h cooldown blocks even a fresh attempt. This defeats the function's stated contract (`:409-410`: "a failed check-in must never fail silently, because the draft is the next refill's dedupe/reconciliation baseline").

Fix: do not stamp the cooldown until the check-in succeeds, and surface `spec_pr_status == "failed"` as a non-zero exit / distinct status that cannot be mistaken for full success; covering test at `run_refill` level for the spec-failure path. (A resume/retry for "pushed but PR-create failed" would also close the duplicate-PR hole on re-run.)

### 3. Branch restore silently no-ops on detached HEAD and ignores checkout failures — `scripts/night-backlog-refill.py:428-433, 498`

`original_branch` comes from `git symbolic-ref --short -q HEAD`; on a detached HEAD it is `""` and `_restore()` does nothing. `_restore()` also discards the `git checkout` result entirely. Probe proof: detached-HEAD real-git run returned `{"status": "created", ...}` while leaving HEAD on `docs/refill-20261220-detach` — the "restored" worktree was never restored, so the next refill would run (and branch) from the docs branch. Same class: a restore checkout that fails for any reason is invisible in the returned payload.

Fix: fall back to `git rev-parse --verify HEAD` and restore via `git checkout --detach <sha>`; check `_restore()`'s return code and surface a restore failure in the result (step/error).

### 4. Porcelain v1 quoted paths are silently dropped — `scripts/night-backlog-refill.py:370-392, 413-414`

`parse_refill_draft_paths` splits the raw path on `/`, so any C-quoted porcelain path (real git quotes paths with spaces or non-ASCII bytes under default `core.quotePath`) yields `parts[0] == '"openspec'` and is skipped. Probe proof with real `git status --porcelain=v1`: both `"openspec/changes/refill-20261220-x/my draft.md"` and the non-ASCII-quoted variant are dropped by the parser. If the runner's `<slug>` contains a space or non-ASCII, **every** draft file is quoted, the function reports `no_drafts`, and the drafts stay uncommitted in the tree — the original lost-spec bug recurring through a new door. Note `-c core.quotePath=false` alone is insufficient (space paths remain quoted in this git); use `--porcelain=v1 -z` parsing (rename entries become `XY dest<TAB-less NUL>src` — dest first, no arrow) or proper C-style unquoting. Add parser tests with spaced/non-ASCII names.

### 5. Branch uniqueness checks local refs only — remote collision fails the push — `scripts/night-backlog-refill.py:445-453`

The suffix loop probes only `refs/heads/<candidate>`. Probe proof: remote `docs/refill-20261220-collide` exists (earlier PR branch), local branch pruned → `git checkout -b` succeeds locally, `git push` is rejected non-fast-forward, and the draft again vanishes from the tree on restore (compounded by finding 2). The persistent night worktree usually retains the local branch (so the local check catches same-day repeats), but worktree recreation/prune breaks that assumption — exactly the environment this host script runs in.

Fix: also probe the remote branch (e.g. `refs/remotes/origin/<candidate>` after a fetch, or `git ls-remote --heads origin <candidate>`) inside the suffix loop.

### 6. `_default_run_command` is unbounded and uncaught — exception skips restore, hang wedges the loop — `scripts/night-backlog-refill.py:365-367`

Unlike the peer `_run_cli_subprocess` in the same file (`:345-359`, timeout + `FileNotFoundError` handling), the new runner has no timeout and no exception handling: a missing `gh` at `pr_create` unwinds straight past `_fail()`/`_restore()` leaving the worktree on the docs branch, and a hung `git push`/`gh pr create` blocks the unattended loop indefinitely. Likelihood is mitigated (git/gh demonstrably exist by the time this runs in the refill flow), but the function's "returns `failed`, never silent" contract should not depend on that. Fix: catch `FileNotFoundError` → `(127, "", str(exc))` and `subprocess.TimeoutExpired` → `(124, ...)` with a timeout, mirroring `_run_cli_subprocess`.

## [NON-BLOCKING] findings

- **Branch created from HEAD, not `origin/main`** (`scripts/night-backlog-refill.py:465`): `gh pr create` targets `--base main`, so a HEAD ahead of `origin/main` would pull unrelated commits into the docs PR. The peer host script branches fresh work from `origin/main` (`scripts/nightly_i18n_refresh.py:848`). Suggestion: `git checkout -b <branch> origin/main` (untracked drafts carry over) or verify HEAD == `origin/main` first and fail loudly. Non-blocking because the night worktree is normally synced to `origin/main` before refill runs.
- **Test gaps for the new failure paths** (`scripts/test_night_backlog_refill.py:585-681`): branch-collision suffix, multi-draft branch naming, codex-success check-in, and the `git_status`/`checkout_branch`/`git_add`/`git_commit`/`git_push` failure steps are untested; the tests are fake-runner command assertions only, which is how findings 1/3/5 (real-git semantics) slipped past. The fix round for BLOCKs 1–5 should add coverage for each.
- **`branch_unique` failure omits `error`** (`scripts/night-backlog-refill.py:452`): the docstring (`:431-433`) promises failed results carry step+error; this path returns neither `error` (payload surfaces `spec_pr_error=""`). Also the suffix loop rejects when `branch`…`-10` exist without ever probing `-11` (fail-safe, just conservative). Nit-level; fix alongside finding 5.
- **Machine suggestion — cognitive complexity** (`scripts/night-backlog-refill.py:502`, rule `complexity.cognitive`, cognitive=25 > max 20): rerun the gate after the BLOCK fixes land (extracting the spec-PR outcome handling may reduce it); non-blocking suggestion only.

## Verified sound (no finding)

- Prompt changes (`:199-223`): `analysis.md` requirement with dedupe-verdict/verified-count contents, prior-committed-drafts-as-baseline audit step, and "Do NOT commit or push anything yourself: leave the draft files uncommitted … the host script checks them in" are clear and correctly worded; final-summary naming requirement is a good audit hook.
- Runner footers extracted to constants (`:67-70`) and reused consistently for commit footer and PR body (`:455`); `runner="codex"` selection correct on both paths.
- `git add -- <paths>` is dash-safe; all subprocess calls use argv lists (no shell), so draft names/titles/bodies cannot inject through a shell; `gh pr create --base main` and the `docs(openspec): …` title are correct.
- Porcelain rename handling (keep destination) and dedupe are correct for plain (unquoted) paths; non-refill changes under `openspec/changes/` are correctly filtered out.
- Dry-run path unchanged (spec step correctly skipped); `skipped_refill_failed` payloads on runner-failure paths are present (`:698`, `:727`).
- `scripts/README.md` clause matches the intended behavior (subject to the BLOCK caveats above); no rule/AGENTS files in the diff, so the human-review-of-rules gate is not triggered.

## Pre-push local code review (machine report, sanitized)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/night-backlog-refill.py:502 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `run_refill` cognitive=25 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Independent `agy --mode plan` review (read-only) run after the machine gate; sanitized verbatim below. Adjudication: BLOCKs 1–4 and 6 accepted (1, 3, 4 probe-verified against real git; 2 probe-verified at `run_refill` level); BLOCK 5 added by Erlang (remote-collision probe) extending agy's test-gap note; agy's two `[NON-BLOCKING]` items accepted as listed above.

### `[BLOCK]` Findings

1. **Unintended pre-staged files can be committed into the docs PR** — [scripts/night-backlog-refill.py:466-468](scripts/night-backlog-refill.py#L466-L468)
   `git add -- *drafts` followed by `git commit -m ...` (without pathspecs) commits **everything currently staged in the index**, not just `drafts`. If the worktree index already has staged changes from an earlier interrupted run, they are silently swept into the `docs/refill-*` commit and PR.
   **Fix:** Pass `--only -- *drafts` to `git commit` (e.g. `["git", "commit", "--only", "-m", title, "-m", commit_body, "-m", footer, "--", *drafts]`), and add a behavioral test asserting the `git commit` command restricts to `drafts`.

2. **Failed spec PR check-in still returns exit code `0` / `refill_completed` and hides committed drafts** — [scripts/night-backlog-refill.py:666-677](scripts/night-backlog-refill.py#L666-L677), [scripts/night-backlog-refill.py:699-710](scripts/night-backlog-refill.py#L699-L710)
   When `commit_and_open_spec_pr()` returns `{"status": "failed", ...}` (e.g. `git_push` or `pr_create` fails after `git_commit`), `_fail()` checks out `original_branch` (removing the committed draft from the working tree), while `run_refill()` still returns `(0, {"status": "refill_completed", ...})`. Any caller checking exit code or `status` will treat the run as successful, leaving the spec stranded on an unpushed/un-PR'd local branch that a subsequent worktree reset/cleanup will drop.
   **Fix:** Surface `spec_pr["status"] == "failed"` as a non-zero exit (or distinct `status` that callers cannot mistake for full success) and/or document/preserve the recovery branch clearly; add a test in [scripts/test_night_backlog_refill.py](scripts/test_night_backlog_refill.py) covering `run_refill` when `spec_pr` fails.

3. **Detached HEAD and branch-restore failures are silently ignored** — [scripts/night-backlog-refill.py:432-438](scripts/night-backlog-refill.py#L432-L438)
   - If `cwd` is on a detached `HEAD`, `git symbolic-ref --short -q HEAD` fails (`original_branch == ""`), so `_restore()` is a no-op and leaves the worktree on `docs/refill-*`.
   - `_restore()` discards the return code/stderr of `git checkout original_branch`. If restore fails (e.g. after a failed `git_add`/`git_commit` with dirty state), the worktree is left on the wrong branch with no error reported.
   **Fix:** Fall back to `git rev-parse --verify HEAD` when `symbolic-ref` fails (restoring with `git checkout --detach <sha>`), check `_restore()`'s return code, and include any restore failure in the returned payload.

4. **Porcelain v1 quoted paths are silently dropped** — [scripts/night-backlog-refill.py:370-393](scripts/night-backlog-refill.py#L370-L393), [scripts/night-backlog-refill.py:416-419](scripts/night-backlog-refill.py#L416-L419)
   With default `core.quotePath=true`, `git status --porcelain=v1` wraps paths containing spaces or non-ASCII characters in double quotes (`"openspec/changes/refill-..."`). `parts[0]` then becomes `'"openspec'`, causing `parse_refill_draft_paths()` to silently skip those files.
   **Fix:** Pass `-c core.quotePath=false` to `git status` (or parse `-z` NUL-delimited output).

5. **Uncaught `FileNotFoundError` in `_default_run_command` skips branch restore** — [scripts/night-backlog-refill.py:365-367](scripts/night-backlog-refill.py#L365-L367)
   Unlike `_run_cli_subprocess`, `_default_run_command` does not catch `FileNotFoundError` (or enforce a timeout). If `gh` is missing when `pr_create` runs, the exception unwinds past `_fail()` / `_restore()`, leaving the worktree on `docs/refill-*`.
   **Fix:** Catch `FileNotFoundError` (return `(127, "", str(exc))`) and `subprocess.TimeoutExpired` (with a reasonable timeout, returning `(124, "", ...)`).

---

### `[NON-BLOCKING]` Findings

1. **Branching from `HEAD` instead of `origin/main`** — [scripts/night-backlog-refill.py:465](scripts/night-backlog-refill.py#L465)
   `git checkout -b <branch>` branches from current `HEAD`, while `gh pr create` targets `--base main`. If `cwd` is ever on a branch ahead of `origin/main`, unrelated commits on `HEAD` will be included in the docs PR. Consider verifying `HEAD` matches `origin/main` or branching from `origin/main` when safe.

2. **Missing test cases for branch-collision suffix and `codex` fallback check-in** — [scripts/test_night_backlog_refill.py:585-681](scripts/test_night_backlog_refill.py#L585-L681)
   The `for suffix in range(2, 12)` branch-collision path (and exhaustion at `branch_unique`) and the `codex` fallback path calling `commit_and_open_spec_pr` are not covered by tests. Also, the `branch_unique` failure dict at [scripts/night-backlog-refill.py:456](scripts/night-backlog-refill.py#L456) omits the `"error"` key that other failure paths populate.

---

## Delta re-review addendum — fix round for the 6 BLOCKs above

- **Verdict: APPROVE** (no BLOCK findings; may commit: **yes**)
- **Date:** 2026-12-20
- **Scope:** same worktree/branch, updated uncommitted diff (`scripts/night-backlog-refill.py`, `scripts/test_night_backlog_refill.py`, `scripts/README.md`). Author evidence re-run independently: `python3 -m pytest scripts/test_night_backlog_refill.py -q` → **28 passed** (incl. the new real-git test, 0.03s).
- **Machine gate (delta):** `mkd-code-review` 0.6.2 `--pack percussion --gate advisory --git-base origin/main --machine-only` → 0 blocking bugs, 2 `complexity.cognitive` suggestions (`commit_and_open_spec_pr` cognitive=21, `run_refill` cognitive=32 — both preexisting-large functions; suggestion severity, non-blocking, see residual note below). Full sanitized machine report at the end of this addendum.
- **Independent LLM (delta):** `agy --mode plan` (`gemini-pro-orchestrator-neon`) verified all 6 fixes, zero `[BLOCK]`, one `[NON-BLOCKING]` (the `restore_error` payload-forwarding gap, independently found by Erlang too). Sanitized verbatim at the end of this addendum.

### Per-fix verification (code + real-git probes by the reviewer)

1. **Commit sweep — FIXED.** `git commit --only … -- *drafts` (`scripts/night-backlog-refill.py:528-531`). Reviewer probe with a pre-staged unrelated file: docs commit contains exactly the draft files, unrelated file remains staged afterwards, HEAD restored to the original branch. The author's real-git test (`test_commit_and_open_spec_pr_real_git_commits_only_drafts`) asserts the same behaviorally.
2. **False green — FIXED.** Cooldown stamp moved after successful check-in on both paths (`:754-761`, `:796-801`); spec failure returns rc=1 / `refill_completed_spec_pr_failed` and does not stamp. Post-commit failures (`git_push`/`pr_create`, `committed=True` at `:468-484`) no longer restore, so HEAD stays on the named docs branch. Reviewer probes: fake-runner `run_refill` push-failure → `rc=1`, distinct status, no state file; real-git push failure → `failed/git_push`, HEAD on `docs/refill-20261220-pushfail` with the draft committed there (recoverable, branch named in payload).
3. **Detached restore — FIXED.** `rev-parse HEAD` oid fallback (`:453-458`), `_restore()` checks rc and returns `restore_error` (`:460-466`), surfaced on both `_fail` (pre-commit) and success results (`:562-566`). Reviewer real-git probe: detached run ends detached at the original oid, status `created`, no `restore_error`.
4. **Quoted porcelain — FIXED.** `git status --porcelain=v1 -z` (`:439`) + NUL-token state machine consuming rename source tokens (`:385-417`). Reviewer probe: spaced (`my draft.md`) and non-ASCII (`café.md`) draft files are collected and committed; staged rename into a refill dir lands the destination; tracked-file deletion lands. Unit assert for spaced paths present.
5. **Branch uniqueness — FIXED.** Local `refs/heads/` + `git ls-remote --heads origin` probe (`:486-493`), restructured 10-attempt loop probing base…`-10` (`:495-500`), `branch_unique` now carries `error` (`:501-508`; also closes the earlier missing-error nit). Reviewer probe: remote-only collision (local pruned) correctly suffixes to `-2` and completes. `ls-remote` failure (rc!=0) degrades to "not taken" and surfaces later at push — fail-visible, acceptable.
6. **Subprocess hardening — FIXED.** 120s timeout, `FileNotFoundError`→127, `TimeoutExpired`→124 (`:365-382`), mirroring `_run_cli_subprocess`. Reviewer probe: missing binary returns `(124/127-style) 127` tuple instead of raising.

Also verified as claimed: multi-draft branch naming test (`docs/refill-<YYYYMMDD>`), codex-success check-in integration test, detached-head test, branch-collision (local + remote-only) tests, `run_refill` spec-failure test asserting rc/status/no-stamp. Tests are behavioral at the function level and one real-git end-to-end (fake gh/push only).

### [NON-BLOCKING] residuals (do not block commit)

- **`restore_error` (and `spec_pr` step) not forwarded into the `run_refill` payload** (`:740-743`, `:780-783`): `commit_and_open_spec_pr` surfaces `restore_error` in its result dict, but `run_refill` payloads carry only status/url/branch/error. A restore failure on the success path would be invisible in the printed payload (rc still 0). Practically near-unreachable (restoring to the same commit with a clean tree), and pre-commit failures still surface as rc=1 + error — hence non-blocking. One-line follow-up: add `spec_pr_restore_error` / `spec_pr_step` to both payloads.
- **Staged-rename source under `--only`** (reviewer probe): if the runner pre-stages a rename (`git mv`) *into* a refill dir, the destination is committed but the source deletion is not (source path is consumed by the parser and excluded from the pathspec), so the PR diff shows a copy-in and the old path remains as on `main`. No data loss (the old draft already exists on base; unstaged `mv` is handled via D+?? entries). Cosmetic edge; leave unless runner renames become routine.
- **Retry after post-commit failure**: if the next refill regenerates a byte-identical draft on the surviving docs branch, porcelain is clean → `no_drafts` → rc=0 with the draft still on that branch. The first failure's payload/log names the branch for manual recovery; a resume-push/PR entry check would close this fully. Follow-up, not a blocker.
- **Complexity suggestions** (machine): `run_refill` cognitive rose 25→32 with the new payload branches; `commit_and_open_spec_pr` at 21. Advisory suggestions only; worth a helper extraction in a future touch, not this commit.

### Delta machine report (sanitized)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/night-backlog-refill.py:420 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `commit_and_open_spec_pr` cognitive=21 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: scripts/night-backlog-refill.py:569 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `run_refill` cognitive=32 (max 20), cyclomatic=23 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Delta LLM review (agy / gemini-pro-orchestrator-neon, sanitized)

### Verification of Prior BLOCK Fixes

All 6 prior `[BLOCK]` items are verified fixed in the working-tree diff (`pytest scripts/test_night_backlog_refill.py -v`: **28 passed**):

1. **Scoped commit**: [night-backlog-refill.py](scripts/night-backlog-refill.py#L524-L527) uses `git commit --only ... -- *drafts`, and [test_night_backlog_refill.py](scripts/test_night_backlog_refill.py#L844-L902) verifies against real `git` that pre-staged unrelated files are not swept into the commit.
2. **Spec-PR failure handling & cooldown**: [night-backlog-refill.py](scripts/night-backlog-refill.py#L754-L761) and [L796-L801](scripts/night-backlog-refill.py#L796-L801) return `rc=1` with `status="refill_completed_spec_pr_failed"` without stamping `night-refill.state`; post-commit failures (`git_push`, `pr_create`) pass `committed=True` to `_fail` ([L466-L481](scripts/night-backlog-refill.py#L466-L481), [L532](scripts/night-backlog-refill.py#L532), [L555](scripts/night-backlog-refill.py#L555)) so `HEAD` stays on the named `docs/refill-*` branch.
3. **Detached-HEAD restore & checkout rc**: [night-backlog-refill.py](scripts/night-backlog-refill.py#L451-L464) falls back to `git rev-parse HEAD` when detached, checks `git checkout` return code, and surfaces `restore_error`.
4. **Porcelain `-z` parsing**: [night-backlog-refill.py](scripts/night-backlog-refill.py#L384-L416) and [L439](scripts/night-backlog-refill.py#L439) use `git status --porcelain=v1 -z` with NUL-token parsing and `expect_source` handling for `R`/`C` entries.
5. **Local + remote branch uniqueness**: [night-backlog-refill.py](scripts/night-backlog-refill.py#L483-L501) probes `refs/heads/<candidate>` and `git ls-remote --heads origin <candidate>` across 10 attempts and fails with `step="branch_unique"` if exhausted.
6. **Subprocess timeout & missing binary**: [night-backlog-refill.py](scripts/night-backlog-refill.py#L364-L381) enforces a 120s timeout (`rc=124`) and catches `FileNotFoundError` (`rc=127`).

### In-Diff Findings

- **[NON-BLOCKING]** [scripts/night-backlog-refill.py:737-744](scripts/night-backlog-refill.py#L737-L744) & [scripts/night-backlog-refill.py:777-784](scripts/night-backlog-refill.py#L777-L784): `commit_and_open_spec_pr` populates `result["restore_error"]` when `_restore()` fails ([L478-L480](scripts/night-backlog-refill.py#L478-L480), [L560-L561](scripts/night-backlog-refill.py#L560-L561)), but `run_refill` does not forward `spec_pr.get("restore_error", "")` into the returned JSON `payload`, so CLI callers won't see a restore failure in the emitted payload.

No `[BLOCK]` findings — **no actionable regressions**.
