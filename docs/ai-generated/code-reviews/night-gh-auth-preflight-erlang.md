# Erlang review — night gh-auth pre-flight (uncommitted diff)

- **Verdict: BLOCK (request-changes). Do not commit/push until BLOCK findings are fixed and re-reviewed.**
- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md` loaded)
- Engine: `mkd-code-review` 0.6.3, `--pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, no `--models`, no `--require-llm`)
- Scope: worktree branch `fix/night-gh-auth-preflight`, base `origin/main` (`0151cd4532`), uncommitted diff, 4 files — `scripts/opencode-night-issue-prs.py`, `scripts/night-loop-iteration.sh`, `scripts/test_opencode_night_issue_prs.py`, `scripts/README.md`
- Human order note: per spawning session, the human explicitly ordered this launcher pre-flight on 2026-12-23. No agent-rule files (`AGENTS.md`, skills, workflows) are in the diff; the model-facing `AGENTS.local.md` ban on model-run `gh auth switch` is preserved in design (launcher process only).
- Reviewer constraints honored: no implementation edits, no commit/push, no `gh` account switch, no live `--ensure-gh-account-only` re-run (read-only/mocked probes only, so no switch could occur).

## BLOCK findings (bug — fix before commit)

### B1. `NIGHT_GH_AUTH_SWITCH=0` opt-out does not reach the actual cycle launch

- `scripts/night-loop-iteration.sh:135-141` builds `GH_AUTH_SWITCH_ARG="--no-gh-auth-switch"` and passes it only to the `--ensure-gh-account-only` call at line 141.
- `scripts/night-loop-iteration.sh:152` — the real cycle invocation `python3 .../opencode-night-issue-prs.py --max-issues ...` does **not** receive `$GH_AUTH_SWITCH_ARG`, and the launcher honors no `NIGHT_GH_AUTH_SWITCH` env var (opt-out is flag-only, `scripts/opencode-night-issue-prs.py:703-705`).
- This contradicts the in-diff contracts: `scripts/night-loop-iteration.sh:17,134` ("opts out entirely") and `scripts/README.md:327` ("opt out with `NIGHT_GH_AUTH_SWITCH=0`").
- Consequence: with opt-out set, backlog refill runs unverified, then the launcher still switches (or aborts exit 2 when the target is unreachable) — the escape hatch is defeated in exactly the situation it exists for.
- Fix: append `$GH_AUTH_SWITCH_ARG` to the line-152 invocation (extend the `shellcheck disable=SC2086` comment), or make the launcher honor the env var; then add a behavioral shell test (see B5).

### B2. Machine gate: 3 open in-diff `paths.hardcoded_sep` bug rows in new tests

- `scripts/test_opencode_night_issue_prs.py:889`, `:901`, `:917` — `lambda _: "/usr/bin/gh"` fake for `shutil.which` (machine Issues 1–3, sanitized CLI output below).
- Functionally the fake value is only `None`-checked and never opened (subprocess is mocked), so it cannot fail on Windows — but the rows are open and unsuppressed, and repo rule is fix-first for trivial cases. Change the fake to a separator-free token (e.g. `"gh"`) in all three places. Do not add a suppression for something this cheap to fix portably.

### B3. `--ensure-gh-account-only --dry-run` still performs the switch

- `scripts/opencode-night-issue-prs.py:1367-1372` — the ensure-only branch returns before the `--dry-run` block (`:1410-1433`), so combining both flags runs the real pre-flight, including `gh auth switch`.
- Contradicts `scripts/opencode-night-issue-prs.py:75-76` ("Never runs under `--dry-run`") and `scripts/README.md` ("Never runs under `--dry-run`"). Reviewer probe (mocked `ensure_gh_account`): `main(["--ensure-gh-account-only", "--dry-run"])` called ensure once; `main(["--dry-run", ...])` alone correctly did not.
- `--dry-run` is the documented cron-wiring validation mode; it must be non-mutating for every flag combination. Fix: guard the ensure-only branch with `args.dry_run` (log the would-ensure decision, return 0) or reject the combination; add a combo test alongside `test_main_dry_run_never_runs_gh_preflight`.

### B4. `_active_gh_account` discards a parseable active account when `gh auth status` exits non-zero

- `scripts/opencode-night-issue-prs.py:684-689` returns `None` on any non-zero exit before parsing.
- Verified against local `gh auth status --help`: exit 1 occurs when **any** account/host has auth issues, while the per-account blocks (including `- Active account: true`) are still printed. This host is precisely the multi-account (personal + work) case the fix targets: an unhealthy inactive account makes status exit 1 even when the expected account is correctly active → `None` → switch attempt to the already-active account → re-verify still `None` → refuse launch. Reviewer probe confirmed: rc=1 with a parseable active block yields `None`.
- Identity (which account is active) and credential health are different questions; this pre-flight only needs identity, and later `gh` writes will surface health failures visibly. Fix: parse the combined output regardless of exit code and return `None` only when no active block parses, or scope the query (`--hostname github.com`/JSON). Add a test: status rc=1 with expected account active → pre-flight passes without switch.

### B5. Missing behavioral tests for the new shell block and the post-switch re-verify branch (strict gate)

- `scripts/night-loop-iteration.sh:130-152` (pre-flight invocation, opt-out mapping, exit-2-before-refill) has no behavioral test; `scripts/test_night_loop_guards.py` covers only `night-loop-tick.sh`. B1 is the direct cost of this gap.
- `scripts/opencode-night-issue-prs.py:752-760` (switch succeeds but re-verify shows wrong/unknown account → refuse launch) is untested; `test_ensure_gh_account_switch_failure_returns_false` (`scripts/test_opencode_night_issue_prs.py:914-922`) exits at the rc≠0 switch branch and never reaches re-verify.
- Fix: a focused shell guard test (stubbed launcher/`python3` on PATH, asserting opt-out arg reaches both calls and pre-flight failure exits 2 before refill with the trap still stamping cooldown), plus a Python case where switch rc=0 but the second status still reports the wrong account.

## Suggestions (non-blocking)

- **Pin text encoding:** `scripts/opencode-night-issue-prs.py:674-680` and `:733-739` use `text=True` with locale encoding; on Windows that is cp1252 (gh output contains `✓`). Parsing still works, but pin `encoding="utf-8", errors="replace"` for determinism across platforms.
- **Host/case determinism:** status/switch calls (`:675`, `:734`) pass no `--hostname`, and account comparison (`:717`, `:753`) is case-sensitive. On a multi-host setup `gh auth switch` is per-host, and GitHub usernames are case-insensitive with canonical display casing. Pinning `--hostname github.com` and/or case-folding the comparison removes a class of false aborts.
- **Whitespace-only env silently disables:** `resolve_gh_account` (`:644-649`) returns `"   "` for a blank-but-present `NIGHT_GH_ACCOUNT`, and `ensure_gh_account` (`:706-708`) then skips the pre-flight returning True (probe-confirmed). Strip in resolve so blank falls through to the default.
- **Lock the subprocess contract in tests:** `_fake_gh_run` (`scripts/test_opencode_night_issue_prs.py:843-855`) ignores kwargs; assert `shell=False`, `capture_output=True`, and a timeout so a future edit cannot silently regress the no-shell/no-log guarantees.
- **Env-name split:** launcher uses `NIGHT_GH_ACCOUNT` (`scripts/opencode-night-issue-prs.py:145`) while refill uses `NIGHT_EXPECTED_GH_ACCOUNT` (`scripts/night-backlog-refill.py:1062`); iteration docs (`scripts/night-loop-iteration.sh:19-20`) mention only the former. Aligning the names (or documenting both) avoids a half-overridden account pair.

## Verified good (no finding)

- **Secret safety:** both `subprocess.run` calls use list argv with `shell=False` + `capture_output=True` (`scripts/opencode-night-issue-prs.py:674-681`, `:733-740`). `_active_gh_account` combines stdout+stderr **only** for internal parsing; raw status output (which contains masked-token lines) is never logged or returned. `ensure_gh_account` logs only account names and exit codes (`:710-714`, `:720-725`, `:745-750`); the switch exception log (`:742`) interpolates the exception (cmd/errno text), not command output.
- **`gh` flag validity:** `gh auth switch -u/--user` and `gh auth status --no-refresh` verified against local `gh ... --help`. `--no-refresh` also avoids credential rotation during the read-only check.
- **Failure edges (tested):** missing `gh` → False (`:709-715`); switch rc≠0 → False (`:744-751`); already-active → no switch (exact call-list assertion); wrong account → one switch + re-verify; opt-out → zero subprocess calls (tripwire test); `main` abort-before-opencode and dry-run non-run tests present. Timeouts bounded at 60s per call; status exceptions are caught and degrade to the switch attempt with a warning, not a crash.
- **Windows safety of production code:** no new filesystem path joins; `shutil.which("gh")` resolves `gh.exe` via PATHEXT; list-argv invocation needs no shell. (Only the test fake in B2 is flagged.)
- **Iteration trap/cooldown:** pre-flight sits after `trap 'finish $?' EXIT` (`scripts/night-loop-iteration.sh:126`) and `CYCLE_START` (`:128`); exit 2 runs `finish`, which stamps the cooldown state, removes the lock, kills the heartbeat, and — because the zero-yield probe only runs on rc=0 — resets zero-yield instead of incrementing it. No model run is spent on auth failure, as intended.
- **Change-class closure:** Python tests, shell caller, and `scripts/README.md` all updated together; `night-loop-iteration.sh` is documented Unix-only automation-host code, so no `.bat`/`.cmd` companion is owed for it (the Windows `night-timer-run.cmd` path passes `%*` through to the launcher, which gains the flags).

## Evidence re-run by reviewer

- `python3 -m pytest scripts/test_opencode_night_issue_prs.py scripts/test_night_loop_guards.py -q` → **99 passed** (matches implementer evidence).
- `bash -n scripts/night-loop-iteration.sh` OK; `shellcheck` clean; `py_compile` OK on both Python files.
- Mocked probes (no real `gh` invocation): ensure-only+`--dry-run` calls ensure (B3); rc=1 status with active block parses to `None` (B4); whitespace-only `NIGHT_GH_ACCOUNT` resolves to `"   "` and ensure returns True/skip (suggestion 3).
- Live `--ensure-gh-account-only` **not** re-run by reviewer (avoided any switch risk); implementer's exit-0 evidence accepted as reported.
- **LLM review (codex/agy): skipped** — per Erlang §4a, independent LLM review runs only after the static gate is clean; the machine gate has 3 blocking in-diff rows, so no LLM tokens were spent on this diff. Re-run codex/agy after B1–B5 fixes pass the static gate.

## Preexisting residual (does not block; do not drop)

- `scripts/opencode-night-issue-prs.py:1360` — `complexity.cognitive` suggestion from the CLI (`main` cognitive=34/cyclomatic=32 > 20). Preexisting function, touched file. Residual candidate for the host to dedupe/file at PR time (suggested title `Residual: scripts/opencode-night-issue-prs.py: complexity.cognitive`, p8/tech-debt); **not filed in this review turn** because there is no PR yet (uncommitted diff) and this turn was scoped to verdict + report. Recorded here so the row does not evaporate.

## Appendix — sanitized `mkd-code-review` CLI output

## Summary

Machine analysis found **5** finding(s) (1 suppressed), **3** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 3 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 3
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: scripts/test_opencode_night_issue_prs.py:889 (in-diff)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 889)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: scripts/test_opencode_night_issue_prs.py:901 (in-diff)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 901)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: scripts/test_opencode_night_issue_prs.py:917 (in-diff)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 917)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: suggestion

- File: scripts/opencode-night-issue-prs.py:1360 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `main` cognitive=34 (max 20), cyclomatic=32 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:121` -- *Justification*: : adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join. (via in_source_mkd)

</details>

Note: the CLI Gate line "May commit/push: yes" is the advisory machine gate; the Erlang strict verdict above is **BLOCK** (in-diff bugs B1–B5), which governs.

---

# Round 2 re-review — 2026-12-23

**Verdict: BLOCK again (request-changes).** Round-1 B1–B5 are fixed and verified, and the static gate is now clean — but the §4a independent LLM review (`codex review`, run this round because the static gate is clean) returned three [P2] findings, each independently adjudicated **real and in-diff** below. Per the Erlang gate mapping, real in-diff correctness [P2]s are BLOCKs, so dual-model approval is **not** achieved this round. Do not commit/push until C1–C3 are fixed and round-3 re-review (static gate + codex) is clean.

## Round-1 findings — verification

- **B1 fixed:** `scripts/night-loop-iteration.sh` final launcher call now expands `$GH_AUTH_SWITCH_ARG`; `test_iteration_opt_out_reaches_both_launcher_calls` (`scripts/test_night_loop_guards.py:197-209`) behaviorally asserts the flag on both the ensure-only and launch calls via a stub `python3` logging argv.
- **B2 fixed:** test fakes use `"gh"`; machine gate reports 0 in-diff findings.
- **B3 fixed:** ensure-only branch checks `args.dry_run` first and returns 0 without calling `ensure_gh_account`; `test_main_ensure_only_dry_run_never_switches` covers it.
- **B4 fixed:** `_active_gh_account` parses combined output regardless of exit code, with the any-account-unhealthy rationale commented; `test_ensure_gh_account_status_rc1_still_parses_active` covers rc=1-with-active-block.
- **B5 fixed:** shell behavioral tests added (pre-flight failure exits 2 before launch, trap stamps cooldown + releases lock; opt-out propagation) and `test_ensure_gh_account_false_when_switch_does_not_stick` covers the post-switch re-verify branch. The heartbeat stdout-to-file redirect in the test harness correctly mirrors production log redirection — no finding.
- **Suggestions applied:** `encoding="utf-8", errors="replace"` pinned on both gh calls; account comparisons casefolded; `resolve_gh_account` strips whitespace and honors `$NIGHT_EXPECTED_GH_ACCOUNT` after `$NIGHT_GH_ACCOUNT`; `_fake_gh_run` asserts `shell=False`/`capture_output`/`encoding`. Remaining doc nit (non-blocking): the launcher docstring (`:71`) and `scripts/README.md` precedence lines still omit `$NIGHT_EXPECTED_GH_ACCOUNT` between `$NIGHT_GH_ACCOUNT` and the default.

## BLOCK findings (round 2, from §4a codex review — all adjudicated real)

### C1. Existing subprocess test now depends on ambient gh auth (test-isolation regression)

- `scripts/test_opencode_night_issue_prs.py:588-610` (`test_no_worktree_create_fails_when_missing`) launches the real launcher via `subprocess` **without** `--no-gh-auth-switch`. The new pre-flight (`scripts/opencode-night-issue-prs.py:1454-1459`) runs before the missing-worktree check, so on a machine where the configured account is not active the test either fails (auth error instead of `worktree missing`) or — worse — performs a real `gh auth switch` during pytest. It passes on this host only because the ambient account is already correct; codex's clean-environment verification produced 1 failure / 103 passes. A unit test must never mutate host auth config.
- Audit note: the other subprocess invocations (`:511,535,557,1181` are `--dry-run`; `:577` is `--help`) are safe — this is the only non-dry-run one.
- Fix: add `--no-gh-auth-switch` to that invocation (one line).

### C2. Documented `NIGHT_GH_ACCOUNT` override split-brains backlog refill

- `scripts/night-loop-iteration.sh:146-149` invokes refill without `--expected-gh-account`; refill's parser defaults from `NIGHT_EXPECTED_GH_ACCOUNT` only (`scripts/night-backlog-refill.py:1062`). The new iteration header (`:19-20`) and `scripts/README.md:327` document `NIGHT_GH_ACCOUNT` as the account override. Setting only that variable switches the launcher successfully, then every refill verifies against `natechadwick-intsof`, returns `auth_blocked`, and the iteration continues silently without replenishing the backlog.
- Fix: pass the resolved account to refill (`--expected-gh-account`) or make both consumers honor both env names; add a shell-test assertion on the refill argv when `NIGHT_GH_ACCOUNT` is set. Related test weakness (non-blocking, fix alongside): the round-2 shell helper sets `NIGHT_REFILL_ENABLED=0` (`scripts/test_night_loop_guards.py:161`), so the "aborts before refill" assertion at `:190` would pass even if ordering broke — enable refill in the failure test (the stub exits 0 for refill) so the not-called assertion is meaningful.

### C3. Multi-host parsing/switch mismatch — hostname pinning is required, not optional

- Parser (`scripts/opencode-night-issue-prs.py:652-672`) returns the **first** active account across all hosts in `gh auth status` output; status (`:675`) and switch (`:734`) pass no `--hostname`. With multiple hosts each having an active account: an enterprise active account listed first causes switch attempts + refusal even when the required github.com account is already active; worse, an enterprise account whose username happens to match the expected string satisfies the check while github.com is active under a different account — a false pass that defeats the pre-flight's purpose. The launcher docstring's host-agnostic rationale does not hold because `gh auth switch` without `--hostname` acts on the default host, not "the currently-active host" per section.
- Judgment on the round-2 note: pinning restricted to github.com is safe here (all night `gh` writes target github.com; a speculative enterprise runner can be served by a `--gh-host` option defaulting to `github.com`). Latent on today's single-host night host, but a real parser/switch semantic mismatch — BLOCK. Fix: scope status to the target host (e.g. `gh auth status --hostname <host>`) and switch with `--hostname <host>`; add a two-host status-output test (enterprise active first, github.com expected active → pass without switch).

## Round-2 evidence

- Reviewer re-run: `pytest scripts/test_opencode_night_issue_prs.py scripts/test_night_loop_guards.py -q` → **104 passed**; `bash -n` OK; shellcheck clean.
- Machine gate round 2: **0 blocking bugs, 0 in-diff findings**, recommendation approve (sanitized output below). Remaining rows preexisting: `complexity.cognitive` suggestion on `main` (`scripts/opencode-night-issue-prs.py:1372`, now cognitive=36) and the suppressed adjudicated FP at `:121`. The complexity row remains the PR-time residual candidate noted in round 1 (p8/tech-debt, file at PR open) — still not filed this turn (no PR yet).
- **LLM review (§4a): `codex review --base origin/main` ran to completion (exit 0)** — independent dual-model approval **not** granted: three [P2]s, all adjudicated real in-diff correctness findings above. Sanitized stdout:

### Codex review

The patch breaks an existing test and leaves account overrides inconsistent with backlog refill. Multi-host GitHub authentication is also parsed incorrectly.

Full review comments:

- [P2] Keep the existing missing-worktree test independent of GitHub auth — ~/.worktrees/intersoft-workspace-percussioncms/night-gh-auth-preflight/scripts/opencode-night-issue-prs.py:1454-1458
  The new pre-flight runs before the missing-worktree check, but `test_no_worktree_create_fails_when_missing` still invokes the launcher without opting out. On machines without the configured GitHub account, that test now fails because it receives an auth error instead of `worktree missing`; it can also attempt a real account switch during pytest. Add `--no-gh-auth-switch` to that test invocation or mock the auth boundary. Verification produced 1 failure and 103 passes.

- [P2] Pass the selected account through to backlog refill — ~/.worktrees/intersoft-workspace-percussioncms/night-gh-auth-preflight/scripts/night-loop-iteration.sh:146-149
  When an operator sets the documented `NIGHT_GH_ACCOUNT` override to another account, the pre-flight switches successfully, but backlog refill still defaults to `natechadwick-intsof`: its parser reads only `NIGHT_EXPECTED_GH_ACCOUNT`. Consequently every refill returns `auth_blocked`, and the loop continues without replenishing the backlog. Pass the resolved account as `--expected-gh-account` or normalize both consumers to the same configuration.

- [P2] Restrict active-account detection to github.com — ~/.worktrees/intersoft-workspace-percussioncms/night-gh-auth-preflight/scripts/opencode-night-issue-prs.py:668-672
  For users authenticated to both GitHub Enterprise and github.com, status output can contain multiple active accounts. This parser returns the first active account regardless of host, so an Enterprise account can cause repeated switching and eventual refusal even when the required github.com account is already active; a matching Enterprise username can also incorrectly satisfy the check. Filter account blocks by github.com and explicitly target that hostname when switching.

## Appendix — round-2 sanitized `mkd-code-review` CLI output

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/opencode-night-issue-prs.py:1372 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `main` cognitive=36 (max 20), cyclomatic=33 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:121` -- *Justification*: : adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join. (via in_source_mkd)

</details>

Note: machine gate is clean, but the Erlang verdict remains **BLOCK** on C1–C3 (codex [P2] correctness findings, independently verified) — dual-model approval requires codex/agy zero in-diff [BLOCK]s plus a clean static gate.

---

# Round 3 re-review — 2026-12-23

**Verdict: LGTM (approve). May commit/push: yes.** All round-2 findings C1–C3 verified fixed; static gate clean; independent `codex review` (run under §4a because the static gate is clean) reports **no actionable defects** — zero in-diff [BLOCK] findings. Dual-model approval achieved: Erlang LGTM + codex approval + clean static gate. No PR exists yet in this review turn (uncommitted diff on `fix/night-gh-auth-preflight`), so no forge review/merge was performed here; the parent session proceeds to commit/PR.

LLM verdict line (for PR body when opened): `LLM review (codex): No actionable defects were identified in the changes against the supplied merge base. All 107 tests in the two affected test files passed.`

## Round-2 findings — verification

- **C1 fixed:** `test_no_worktree_create_fails_when_missing` (`scripts/test_opencode_night_issue_prs.py:596-602` area) now passes `--no-gh-auth-switch`; audit confirmed the remaining subprocess launcher invocations are `--dry-run`/`--help` only. The test no longer depends on ambient gh auth and cannot switch accounts during pytest.
- **C2 fixed:** `scripts/night-loop-iteration.sh` resolves one `GH_ACCOUNT` (`NIGHT_GH_ACCOUNT` > `NIGHT_EXPECTED_GH_ACCOUNT` > `natechadwick-intsof`) and passes it explicitly to refill (`--expected-gh-account`), ensure-only, and the real launcher (`--gh-account`). The shell test helper now leaves refill enabled (stub absorbs it), sets only `NIGHT_GH_ACCOUNT=custom-acct`, and asserts refill argv carries `--expected-gh-account custom-acct` plus both launcher calls carry `--gh-account custom-acct`; the failure test now meaningfully asserts no refill call occurs after pre-flight failure.
- **C3 fixed:** `DEFAULT_GH_HOST=github.com` with `--gh-host` > `$NIGHT_GH_HOST` > default via `resolve_gh_host()` (`scripts/opencode-night-issue-prs.py:661-673`); both `gh auth status --no-refresh --hostname <host>` (`:699`) and `gh auth switch --hostname <host> -u <acct>` (`:768`) are scoped, flags re-verified against local `gh --help` by the reviewer. All `main()` call sites pass `host=resolve_gh_host(args)` (`:1423`, `:1492`) and dry-run logs include the host. Tests: host precedence, custom-host-scopes-every-call, and the two-host parse pin documenting why scoping (not parser filtering) is the protection — acceptable now that every production call is scoped.

## Round-3 evidence (reviewer re-run)

- `pytest scripts/test_opencode_night_issue_prs.py scripts/test_night_loop_guards.py -q` → **107 passed** (codex independently ran the same 107 green).
- `bash -n scripts/night-loop-iteration.sh` OK; shellcheck clean.
- Machine gate round 3: **0 blocking bugs, 0 in-diff findings**, recommendation approve (sanitized output below). Preexisting rows only: `complexity.cognitive` suggestion on `main` (`scripts/opencode-night-issue-prs.py:1404`, cognitive=36) and suppressed adjudicated FP at `:123`.
- Live `--ensure-gh-account-only` with the scoped call: implementer reports exit 0, active `natechadwick-intsof`. Reviewer did **not** re-run it live (no-switch constraint); mocked tests cover the scoped argv exactly.
- **LLM review (§4a): `codex review --base origin/main` completed exit 0 — zero [BLOCK]/[P0]–[P2] findings.** Sanitized stdout:

### Codex review

No actionable defects were identified in the changes against the supplied merge base. All 107 tests in the two affected test files passed.

## Residual non-blocking notes (do not hold the merge)

- Preexisting `complexity.cognitive` on `main` (`scripts/opencode-night-issue-prs.py:1404`) remains the PR-time residual candidate (p8/tech-debt, file/dedupe when the PR opens — not filed in this review turn; no PR yet).
- Nit: shell `GH_ACCOUNT` resolution (`${NIGHT_GH_ACCOUNT:-...}`) passes a whitespace-only value through to refill's `--expected-gh-account` while the launcher strips and falls through — pathological-env split-brain only; strip in shell if ever touched again.
- Nit: the shell fallback `natechadwick-intsof` duplicates the launcher's `DEFAULT_GH_ACCOUNT`; keep the two in sync if the default ever changes.

## Appendix — round-3 sanitized `mkd-code-review` CLI output

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: scripts/opencode-night-issue-prs.py:1404 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `main` cognitive=36 (max 20), cyclomatic=33 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:123` -- *Justification*: : adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join. (via in_source_mkd)

</details>
