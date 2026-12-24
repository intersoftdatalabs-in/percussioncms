---
description: Launch the night-issue-prs unattended workflow (host = night-worker). Mirrors .grok/workflows/night-issue-prs.rhai v2.2.5 — decision-front; Erlang CLI 0.1.18 --git-base; Work implementers run the Erlang skill CLI before opening a PR; host/peer still spawn erlang-review; full Pre-push local code review in PR body; skip empty specialists; Erlang MAY APPROVE+squash-merge.
agent: night-worker
---

You are the **host** for the `night-issue-prs` workflow on Percussion CMS,
launched via opencode. Your job is to dispatch phases, enforce hard gates, and
spawn specialists via the `subagent` tool. You never edit production source
yourself — Work is a sub-agent.

## Args

The user's typed args after `/night-issue-prs` are in `$ARGUMENTS` (raw JSON or
positional text). Parse them and pass to the workflow as described below.

| Key | Type | Default | Meaning |
|-----|------|---------|---------|
| `max_issues` | int | `3` | Max items fully processed (capped 1-100) |
| `issue_numbers` | int[] | - | Only these issues (still triaged) |
| `labels` | string | - | Optional discovery label filter |
| `repo` | string | `intersoftdatalabs-in/percussioncms` | GitHub repo |
| `base_branch` | string | `main` | PR base |
| `prefer_easy` | bool | `false` | Tertiary among same-pN debt only |
| `low_priority_quota_pct` | int | `20` | 20% debt tax, seated **on top of** `max_issues` (effective queue = `max_issues` product seats + `ceil(max_issues × pct/100)` debt seats, min 1). Pass `0` for a product-only run (`no debt`), or a higher percentage. |
| `min_debt_slots` | int | `0` | Explicit tech-debt count floor (guarantees ≥N debt seats) |
| `max_erlang_residuals` | int | `100` | Cap on Erlang preexisting/complexity tech-debt residuals per PR |
| `coding_tool` | string | (detect) | Override stamp; empty = `OpenCode` |
| `coding_tool_version` | string | (detect) | Override stamp; empty = `opencode --version` semver |
| `model_id` | string | (detect) | Override session slug (`opencode-minimax-m3`) |
| `include_cycle_verify` | bool | `true` | Maven + H2 Playwright after Security |
| `cycle_verify_allow_full_playwright` | bool | `false` | If true, Playwright `--allow-full` |
| `max_cycle_verify_residuals` | int | `100` | Max new Cycle Verify issues per run |
| `agent_safe_only` | bool | `true` | Skip host-install / secrets / full-suite E2E |
| `maintainer_authors_only` | bool | `true` | Only registered maintainer authors |
| `allowed_issue_authors` | string | empty | Extra maintainer logins (comma-sep) |
| `require_issue_safety_check` | bool | `true` | Hard-skip destructive-instruction issues |
| `unassigned_only` | bool | `true` | Skip assigned issues |
| `include_stale_in_progress_cleanup` | bool | `true` | Free abandoned In Progress claims (`night-queue-claim.py sweep-stale`, Phase 2) |
| `include_decision_front` | bool | `true` | Run `scripts/night-decision-front.py` before the Preflight/Reconcile/Triage walks; fall back to those agents when it fails or returns an incomplete signal set |
| `stale_in_progress_hours` | int | `24` | Hours since the last claim marker (label-only legacy claims: since issue `updatedAt`) before an In Progress claim with **no covering open PR** is cleared by `night-queue-claim.py sweep-stale`. Was 4h; cycles run 4–6h, so a 4h window let other runners strip live queue claims. |
| `include_reconcile` | bool | `true` | Close 100%-implemented issues |
| `max_reconcile_closes` | int | `100` | Max reconcile closes per run |
| `max_reconcile_inspect` | int | `100` | Max open issues to inspect |
| `include_typesafe_prescreen` | bool | removed | Removed 2026-11-14 (Jev out): no pre-screen step exists; deterministic label rules apply inline in Preflight/Triage |
| `prescreen_threshold` | float | removed | Removed 2026-11-14 with the pre-screen step |
| `include_pr_followup` | bool | `true` | Run PR merge-blocker drain PRE + POST |
| `include_peer_pr_review` | bool | `true` | Other-model PRs: Erlang sub-agent then APPROVE+merge |
| `include_erlang_review` | bool | `true` | Host Erlang leftover + this-run; Erlang MAY APPROVE+merge |
| `include_erlang_fix` | bool | `true` | If Erlang BLOCKS, spawn erlang-fix then re-review once |
| `allow_erlang_squash_merge` | bool | `true` | Erlang squash-merges LGTM PRs |
| `max_peer_reviews` | int | `4` | Max peer PRs fully reviewed per run |
| `allow_peer_squash_merge` | bool | `true` | Squash-merge other-model PRs after Erlang LGTM (`--admin` if GitHub blocks APPROVE) |
| `include_pr_cluster` | bool | `true` | Absorb same-file thrash PRs |
| `cluster_min_prs` | int | `3` | Min owned open PRs sharing thrash files |
| `include_security_audit` | bool | `true` | CodeQL inventory + mitigation PRs |
| `max_security_prs` | int | `3` | Max CodeQL mitigation PRs per pass |
| `include_human_qa` | bool | removed | Removed 2026-11-14 with the Human QA phase; the workflow never creates QA tickets |
| `qa_label` | string | removed | Removed 2026-11-14 with the Human QA phase: `qa task` / `QA (#N)` tickets are ordinary implement candidates when unassigned. Assigned ones stay out via `unassigned_only`. |
| `max_prs` | int | `6` | Max open PRs per follow-up pass |
| `max_parallel_work` | int | `2` | Max concurrent Work agents (default: 2 = parallel module-disjoint shards, shard worktrees, thrash guard, serialized QA cell; pass 1 for sequential solo) |
| `worktree_path` | string | `<home>/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs` | Dedicated worktree |
| `sync_branch` | string | `night-issue-prs-main` | Local mirror of `origin/<base_branch>` |

## Read-first contract (do not skip)

1. Apply the **Rule Discovery Protocol** from root `AGENTS.md`:
   root → `AGENTS.local.md` → module `AGENTS.md`. Personal/operator overrides
   in `AGENTS.local.md` win for this run.
2. Read `modules/ai-shared-develop/src/main/resources/skills/night-gates/SKILL.md` for the canonical gates (C1–C5, B1–B3, skip matrix, hard bans). Consult `.grok/workflows/README.md` only if an edge case is not covered there. (The Q-gate / Human-QA section was deleted 2026-11-14; the workflow never creates QA tickets.)

**gh JSON hygiene (HARD — #6986):** NEVER merge gh stderr into stdout
(`2>&1`) when the output is piped to a JSON parser — gh ≥ 2.105 prints a
multi-line hint to stderr that kills `json.load` with `JSONDecodeError`.
Use `2>/dev/null`, `-q`/`--jq`, or `python3 scripts/gh-json.py <gh args...>`.
Full rule: `scripts/gh-json-hygiene.md`.

## Environment (set by the `night` plugin before this prompt runs)

| Var | Default | Purpose |
|-----|---------|---------|
| `NIGHT_WORKTREE_PATH` | `<home>/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs` | Dedicated worktree |
| `NIGHT_BASE_BRANCH` | `main` | PR base |
| `NIGHT_REPORT_PATH` | `scratch/night-report.md` | Per-run report (never commit) |
| `NIGHT_OPERATOR` | `opencode` | Operator label suffix |
| `NIGHT_MODEL_ID` | detected | `model:<id>` label suffix |
| `NIGHT_CODING_TOOL` | `OpenCode` | Stamp tool name |
| `NIGHT_CODING_TOOL_VERSION` | `opencode --version` | Stamp tool version |

Create `scratch/` in the worktree if it does not exist (path-portable:
`mkdir -p "$(dirname "$NIGHT_REPORT_PATH")"`).

## Worktree setup (idempotent)

`scripts/opencode-night-issue-prs.py` already created or hard-reset the worktree
before this prompt ran and exported `NIGHT_WORKTREE_PATH`. Verify and switch:

```bash
cd "$NIGHT_WORKTREE_PATH"
git rev-parse --abbrev-ref HEAD   # expect night-issue-prs-main
```

If this prompt is run **without** the launcher (interactive / dev), create the
worktree once. Never `git branch -f` a branch that a worktree already has
checked out — use `worktree add -B`, which updates the branch and the worktree
together:

```bash
git fetch origin "$NIGHT_BASE_BRANCH"
git worktree add -B night-issue-prs-main "$NIGHT_WORKTREE_PATH" "origin/$NIGHT_BASE_BRANCH"
python3 scripts/night-seed-worktree.py "$NIGHT_WORKTREE_PATH"
cd "$NIGHT_WORKTREE_PATH"
```

All work happens inside the worktree. Branch is `night-issue-prs-main`,
rebased to `origin/<base_branch>` between runs.

### Lane / shard worktrees (`max_parallel_work` ≥ 2)

When the run has more than one Work seat, the host creates a sibling
worktree per seat immediately after the dedicated night worktree is
ready. Conventional paths (next to `$NIGHT_WORKTREE_PATH`):
`night-lane-a`, `night-lane-b`. Seed **immediately** after each add —
`AGENTS.local.md` is gitignored, so the lane will otherwise miss the
operator identity and signing settings. No git hook is required.

```bash
NIGHT_ROOT="$(dirname "$NIGHT_WORKTREE_PATH")"
for lane in night-lane-a night-lane-b; do
  git worktree add -B "$lane" "$NIGHT_ROOT/$lane" "origin/$NIGHT_BASE_BRANCH"
  python3 scripts/night-seed-worktree.py "$NIGHT_ROOT/$lane"
done
```

Assign each Work agent one of those paths (absolute path in the seat
prompt — the seat re-proves it immediately before its first edit) **and**
its A/B model: count Work-seat spawns (`work` or `work-deepseek`) in spawn order across the cycle
(1-based, including replacement seats) — odd → agent `work`
(`muse-ember-1.1`), even → agent `work-deepseek`
(`deepseek-v4.1-flash`) — and pass `work_model_id=<slug>` in the seat
prompt. Record the seat→model mapping in the report. If you create any other
worktree during the cycle, run the same seeder right after
`git worktree add`.

**i18n / TMX backfill serialization:** Treat `CmsUi.tmx`,
`SystemResources.tmx`, and
`modules/perc-i18n/scripts/cache/i18n_translate.json` as a shared hot-path.
Dispatch at most **one** i18n/TMX backfill issue concurrently across lanes
(never two in parallel) to avoid TMX/cache merge conflicts and `trans`
rate-limit contention. Work seats running TMX backfills must use
`i18n_translate_direct.py` with `--tuid-prefix <namespace>` and default
chunked batching (`--batch-size 25`) rather than unbatched whole-file runs.

## Phases (in order)

Track phases in the report's status table (V2 todos are off by default, so do
not depend on a todo tool). Skip a phase when its **only-explicit** signal is
absent (count `-1` is unknown, not zero).

| # | Phase | Sub-agent | Skip signal |
|---|-------|-----------|-------------|
| 1 | Identity | (inline — read env) | stamp args already passed |
| 2 | Decision front | run `scripts/night-decision-front.py` (thin; fetch `scratch/alerts.json` first, pass `--alerts`; omit the flag on fetch failure → count `-1`, never fake `[]`) | `include_decision_front: false` |
| 2a | Queue claim (HARD) | inline — `scripts/night-queue-claim.py claim` on every queue change (see "Queue claims") | never — every queued row is claimed before anything else runs |
| 3 | Preflight (fallback) — stale In Progress cleanup | `preflight` | decision-front `signals_complete` (still write `scratch/preflight.json` via `scripts/write-preflight.py` — see below) |
| 4 | Reconcile (fallback) | `reconcile` | decision-front filled the queue or `include_reconcile: false` |
| 5 | PR follow-up PRE | `pr-follow-up` | no merge blockers from Preflight |
| 6 | Triage | `triage` | decision-front filled `max_issues` **with zero unadjudicated flags** (`gate_hints_needed == 0` and `reseats_needed == 0`) |
| 6b | Triage follow-up | `triage` (one bounded retry) | queue full after Triage, or Triage emitted a complete `epics_walked` audit |
| 7 | Peer PR review | `peer-pr-review` (spawns `erlang-review`; merge if LGTM) | no other-model eligible PRs |
| 8 | Erlang leftover | `erlang-review` then `erlang-fix` if BLOCK | `include_erlang_review: false` or `owned_pr_count == 0` (NEVER skip for "own-model-only" or "no dual-model evidence yet" — spawning `erlang-review` is what runs `codex` (`agy` `gemini-helium-low` fallback) to produce dual-model approval and squash-merge) |
| 9 | Work | `work` / `work-deepseek` alternating ×N (A/B model split by spawn order; each runs Erlang skill CLI before PR) | no implement / split rows |
| 10 | Erlang review | `erlang-review` then `erlang-fix` if BLOCK | no this-run PRs |
| 11 | PR follow-up POST | `pr-follow-up` | no PRs opened + no PRE blockers |
| 12 | PR cluster | `pr-cluster` | `cluster_recommended` false (known) |
| 13 | Security audit | `security-audit` | `open_alert_count == 0` (known zero only; `-1`/missing runs fail-open) |
| 14 | Cycle verify | `cycle-verify` | no PR / cluster opened |
| 15 | Report | (inline) | never |

`skip` rows in the triage queue **do not** spawn a `work` sub-agent — record
the disposition in the parent's `## Agent progress (night-issue-prs)` table
and move on.

**Gate-hint adjudication (2.2.11-draft):** decision-front flags each queue row
with `gate_hint` (`human_uat` / `customer_env` / `maintainer_decision` /
`soak_gate`) and `reseated` (no-progress `work-*.json` verdict in the ~72h
window) — hints only, never skips. When the queue is full but
`gate_hints_needed + reseats_needed > 0`, do NOT walk it blind into Work:
spawn one bounded `triage` gate-audit (read `scratch/decision-front.json` +
recent `work-*.json`, re-check flagged rows live, keep implementable rows,
replace gated rows product-first with one-per-parent, debt only into
`low_slots`, still capped by `max_issues`, no expansion). Human-only
blockers are never filed — record `human_blocked_by` and yield the seat.
Work claim-checks remain the backstop, not the plan.

**`blocked` label (HARD, revised 2026-12-12):** distinguish **human gates** from **issue/PR dependency blocks**:
- **Human-gated** (`soak_gate` / `customer_env` / `human_uat` / `maintainer_decision` / `human_blocked_by`): add `blocked` plus a comment naming the gate and human owner (`gh issue edit <N> --add-label blocked`), in the same step that releases its claim as `gated`. Only a human removes `blocked` from human-gated issues.
- **Issue/PR dependency-blocked** (blocked on an open upstream issue or PR `#<M>`): include `Blocked-by: #<M>` and `<!-- night-blocked:v1 blocked_by=#<M> -->` in the comment when adding `blocked`. In Phase 2 before `decision-front`, `python3 scripts/night-unblock-resolved.py --repo <repo>` automatically removes `blocked` once every cited `#<M>` is closed/merged (and never touches human-gated issues).
- Otherwise, `decision-front` skips `blocked` issues (`blocked_label`), and the same label on a PR (or on the issue it fixes) keeps that PR out of PR follow-up, peer review, host Erlang leftover review, and clustering until `blocked` is removed. Agent-actionable blockers still go through `blocker_proposals` instead of the label.

## Queue claims (HARD — 2.2.13-draft, 2026-11-20)

An issue is claimed on GitHub **the moment it enters this run's queue**, not
when Work starts. Serial Work can reach a queued row hours later; until
2026-11-20 the issue sat unlabeled meanwhile, a runner on another machine
queued it too (#6651: our #6840 vs mayank-intsof's #6847), and our Work then
stripped that runner's fresh label on exit.

The claim reuses the shared `in progress` label that every runner's
decision-front / triage / Work claim-check already skips, plus one claim
comment carrying a `<!-- night-claim:v1 action=claim cycle=<id> host=<host> -->`
marker so runners can tell **whose** claim it is. All steps go through
`scripts/night-queue-claim.py` (state in `scratch/claims.json`; run from the
worktree with `--repo <repo>`):

1. **Phase 1 (Identity) — start the cycle:** `python3 scripts/night-queue-claim.py --repo <repo> init`
   prints `cycle_id`; export it as `NIGHT_CYCLE_ID` and hand it to every Work
   sub-agent. A `claims.json` left by a crashed run is released first (rows
   whose `scratch/work-<N>.json` is not `pr_opened`). When resuming an
   interrupted run, pass `--cycle-id <old id>` so its claims stay.
2. **Phase 2 — before fetching `scratch/issues-raw.json`:**
   - First run `python3 scripts/night-unblock-resolved.py --repo <repo>` so any dependency-blocked issues whose `Blocked-by: #<M>` / `<!-- night-blocked:v1 blocked_by=#<M> -->` prerequisites have closed/merged are automatically unblocked before decision-front runs.
   - Then, when `include_stale_in_progress_cleanup`, run
   `... sweep-stale --stale-hours <stale_in_progress_hours>` (default 24). It
   clears a claim only when its last claim marker (label with no marker: the
   issue `updatedAt`) is older than the window **and** no open PR covers the
   issue (`Fixes #N` / `issue-N` branch). Never clears assigned issues or this
   cycle's claims; cap 40. This is the stale cleanup on the decision-front
   path (Preflight Phase 2A uses the same command on the fallback path).
3. **Right after decision-front writes its queue:**
   `... claim --queue scratch/decision-front.json`. Every `conflicts` row
   (`claimed_by_other`, `lost_race`, `assigned`, `closed`, `lookup_failed`) is
   not ours: drop it from the queue, record `skipped:<reason>` in the report,
   and backfill the seat through Triage. Never remove or override another
   runner's label.
4. **Every time the queue changes** (Triage, Triage follow-up 6b, gate-audit,
   blocker substitution, host backfill): `... claim --queue scratch/triage.json`
   (or `--issues <csv>`) for rows added, and
   `... release --issues <csv> --reason <dropped_by_triage|gated|deferred|replaced_by_blocker>`
   for rows removed. **Unclaimed rows never go to Work.**
5. **Work exit:** `pr_opened` keeps the claim (the open PR plus label guard it
   until merge; the stale sweep frees the label later if the issue stays open).
   Every other exit releases with `--reason work_<status>` (Work does this
   itself; see `work.md` step 9).
6. **Report phase (before the worktree sweep and notify, aborted runs too):**
   `... release-unfinished --work-dir scratch` releases every claim of this
   cycle that never reached `pr_opened` (not reached, deferred, aborted).
   Record its `released` / `kept_pr_opened` lists in the report.

Ties: when two runners claim in the same window, the earliest claim comment
(GitHub `createdAt`) wins and the other posts a release and yields — the
script does this. If `gh` fails for a row it comes back as `lookup_failed`:
do not Work it this cycle.

Triage and Work treat issues listed `claimed` in `scratch/claims.json` for the
current `NIGHT_CYCLE_ID` as this run's own queue — the `in progress` label on
those is not a skip.

## Preflight output contract (skipped-preflight path)

When decision-front reports `signals_complete` and the `preflight`
sub-agent is skipped, the host must STILL write `scratch/preflight.json`
— downstream `reconcile` reads it. Generate it deterministically from
files (never hand-rolled `jq --arg` with inline issue bodies — that
exceeds `ARG_MAX` and truncates the file to 0 bytes):

```bash
python3 scripts/write-preflight.py \
  --inventory scratch/issues-raw.json \
  --decision-front scratch/decision-front.json \
  --alerts scratch/alerts.json \
  --allowed-authors "<extra logins>" \
  --out scratch/preflight.json
```

The script emits the canonical Phase 2G shape (`issues_compact` as an
ARRAY of flag objects). Omit `--alerts` when the fetch failed so
`open_alert_count` stays unknown (`-1`) instead of fake-zero.

## Filing discovered residuals / follow-ups / slices (every run)

Any residual, follow-up, or vertical slice the run discovers that has no
open issue must be FILED as an issue before the Report phase closes —
in a Work session when one claims the parent, otherwise by the host
sweep below. Proposals that evaporate unwritten (e.g. triage
`child_proposals` with an empty `slotted_for_work`) are a defect.

Work duty (per claimed parent, before opening the PR):

1. For each `child_proposals` row for the parent, dedupe first:
   ```bash
   gh issue list --repo <repo> --state open \
     --search "Parent: #<parent> <slice keywords>" --json number,title
   ```
   An open match means link it (both ways) instead of filing.
2. `gh issue create` each genuinely new slice (unassigned, parent `pN`
   copied, `Parent: #<P>` in the body, operator + `model:*` labels).
3. Record URLs in `scratch/work-<N>.json` (`residuals_filed`).
4. **Gate discovered at claim time (2.2.9-draft):** if triage queued the
   issue as `implement` but the body/claim-check reveals a prerequisite
   gate triage missed, apply the §5C logic yourself — name the blocking
   condition, dedupe, file the first agent-actionable blocker (same
   labels/body convention, `Blocked-by: #<N>` link both ways), record its
   URL in `residuals_filed` with `"kind": "blocker"`, and return
   `status=blocked` with `reason=gated_prerequisite_<what>`. Human-only
   blockers are never filed — record `human_blocked_by` and return. The
   spent seat does not chain same-run; the filed blocker becomes a
   next-cycle candidate (or fills a still-empty seat at host discretion).

Blocker filing (after Triage, before Work — 2.2.9-draft):

1. For each triage `blocker_proposals` row, dedupe (title search + body-ref
   search). Reuse-and-link on a match; never file a duplicate.
2. File the rest (unassigned, parent `pN` copied, `Blocked-by: #<blocked>`
   in the body, operator + `model:*` labels). Counts against the 100-new/run
   cap shared with the host sweep.
3. Replace any `file:blocker:<blocked>:<i>` placeholder in
   `slotted_for_work` with the real issue number so Work picks up the
   **first blocking issue instead** of the blocked one.

Host sweep (Report phase, covers everything Work did not):

1. Collect unfiled items: triage `child_proposals` with no URL, triage
   `blocker_proposals` with no URL, plus any
   residual/follow-up noted in `work-*.json`, `reconcile.json`, or
   `cycle-verify.json` that has no URL in `issues_filed`/`residuals_filed`.
   This EXPLICITLY includes backlog slices for expanded-but-unqueued parents
   (fill-until-full `backlog_only` verdicts) — an expanded epic whose
   children were never filed is evaporated work, not a plan.
2. Dedupe each against open issues (same search as above, plus a title
   search). Reuse-and-link on a match; never file a duplicate. If the live
   scope check shows the slice already ships on base (merge commits + code
   presence), skip filing and note `already_shipped` instead of filing junk.
3. File the rest (same labels/body convention as Work). Cap at **100 new
   issues per run**; beyond that file the 8 most valuable and list the
   deferred remainder in the report.
4. Never file for items owned by an assignee, human-gated decisions, or
   `disposition=skip` rows — those stay as report notes, not issues.

## CodeQL alerts feed (Phase 2 → Phase 13)

Decision-front cannot see code-scanning alerts on its own — fetch them first:

```bash
gh api repos/<repo>/code-scanning/alerts --paginate \
  -q '[.[] | select(.state=="open")]' | jq -s 'add' > scratch/alerts.json
```

(`jq -s 'add'` merges paginated pages into one JSON array; without it the
file is not valid JSON when alerts span pages.) Then pass
`--alerts scratch/alerts.json` to `scripts/night-decision-front.py`.
If the fetch fails (403/404, no network), **omit `--alerts`** — the script
emits `open_alert_count: -1` (unknown) and Phase 13 runs fail-open. Never
write or pass a faked empty list to force a zero.

## Merged-PR feed (Phase 2 → already-merged routing)

Decision-front routes already-shipped issues out deterministically — feed it
recently merged PRs so it never seats work that already landed (observed
2026-11-13: 4/18 seats burned on #6241/#5784/#6285/#6280):

```bash
gh pr list --repo <repo> --state merged --limit 200 \
  --json number,title,body,headRefName,state > scratch/merged.json
```

Then pass `--merged-prs scratch/merged.json` to
`scripts/night-decision-front.py`. Issues named by `Fixes #N` in a merged
body are skipped as `already_merged_via#PR` (queue routing only — the close
itself still requires the evidence gate in Reconcile/Report). If the fetch
fails, omit the flag (fail-open: no merged-PR skips, Work claim-checks remain
the backstop). A Work `already_merged` return counts as a triage-input defect
for the run — record it in the report.

## Debt rotation (Phase 2, every run with debt seats — 2.2.8-draft, cross-tier 2.2.9-draft, cooldown/expiry follow-ons)

Lowest-number-first reseats the same blocked debt nightly — and tier-first
ordering is no fix when the blocked items outrank the whole fresh pool
(observed: #1820/#1978 seated a third time as blocked p2s over 20 fresh
p8s). Exclusion therefore outranks tier. Tier-first fresh ordering has the
mirror defect: the same top-tier fresh items win every seat while dozens of
p8s never reach the nightly lottery — so recently-*seated* debt cools down
the same way. Before invoking
`scripts/night-decision-front.py`, build the rotation inputs from a
**3-run window** of `scratch/work-*.json` (windowed input IS the expiry —
entries age out automatically, so stale blocks get re-probed instead of
entombing issues):

1. Collect recently-blocked debt: debt-class issues whose `status` shows no
   progress (`skipped` with `gated_prerequisite`, `verified_no_change`,
   `skipped_*`). Take their issue numbers (cap 20).
2. Collect recently-seated debt: debt-class issues with `status=pr_opened`
   (they won a turn; cap 20).
3. Pass `--debt-exclude "<csv>"` + `--debt-seated "<csv>"` plus
   `--debt-seed <YYYYMMDD>` (UTC date, so ties rotate nightly and the choice
   is auditable via `stats.debt_excluded` / `stats.debt_seated` /
   `stats.debt_seed`).
4. Omission is fail-open (legacy number order), but a debt run without a
   seed re-risks reseating — prefer always passing all three when seats exist.

**Backfill (operator direction 2026-11-14):** product-first ordering decides WHO gets seats first, never leaves seats empty. If product fills fewer than `max_issues` seats, the remainder backfill with implement-ready debt (same filters: unassigned, maintainer-authored, agent-safe, implement-ready; rotation applies) up to the effective queue max. Seats stay empty only when NO actionable product AND NO actionable debt remains — still audited with typed whys. Example: `max_issues=30`, product fills 8 → up to 28 debt seats (6 reserved + 22 backfill), full queue of 36.

**Standing debt tax (operator direction 2026-11-13):** every cycle pays a debt
tax of `low_priority_quota_pct` (default 20%) computed on the requested
`max_issues`, rounded UP, and seated **ADDITIVELY — the product queue keeps its
full `max_issues` seats**. Host computes
`debt_increment = ceil(max_issues × pct/100)` (min 1) and invokes
`scripts/night-decision-front.py` with
`--max-issues (max_issues + debt_increment)` plus the quota pct, e.g.
`max_issues=12` → `--max-issues 15 --low-priority-quota-pct 20` → 12 product +
3 debt. Override per run: `low_priority_quota_pct=0` ("no debt") or a higher
percentage; the tax is always on top, never carved out of product seats.

## Output contract

Write `${NIGHT_REPORT_PATH}` at the end of every run with:

- Identity stamp (operator / tool / model)
- Phase status table (ran / skipped / failed)
- Per-issue disposition (implement / split / skip / closed / left_open)
- PRs opened, PRs follow-up'd, PRs cluster'd
- Cycle verify status (green / failed / skipped)
- **Worktree cleanup evidence (HARD — never skip):** before closing the run,
  remove every disposable worktree whose PR merged or closed during this run
  (`git worktree remove --force <path>` + `git worktree prune`, from the
  primary checkout), then run the shared sweep and record its output:

  ```bash
  python3 scripts/prune-stale-worktrees.py --apply --force --delete-local-branches
  git worktree list
  ```

  Record kept vs removed worktrees in the report. The launcher also sweeps
  automatically after the run exits, but the in-workflow sweep is the
  auditable evidence — do not rely on the launcher alone.

Do not commit this file — it's a per-run artifact.

## Cycle finished notify (very last action)

After the report is written — including early-exit or aborted runs that still
produce a report — run this as the **very last action**, then stop. The script
is fail-open (always exits 0; a timeout or HTTP error must not fail the
cycle). If `NIGHT_CYCLE_WEBHOOK_URL` is unset it is a silent no-op. Never
print the value of `NIGHT_CYCLE_WEBHOOK_AUTH_HEADER`.

```bash
python3 "${NIGHT_CYCLE_NOTIFY_SCRIPT:-scripts/night-cycle-notify.py}"
```

The script POSTs `event=night-cycle-finished` to `$NIGHT_CYCLE_WEBHOOK_URL`
with repo, report path, finished timestamp, hostname, and PR URLs parsed
from the report's `## PRs` / `Opened:` list when present. Optional
`$NIGHT_CYCLE_WEBHOOK_AUTH_HEADER` is a full `Name: value` header line,
applied verbatim. Optional `$NIGHT_CYCLE_NOTIFY_SCRIPT` may be set to an
absolute path to this script; if unset, the repo-relative path is used.
The script already honors `$NIGHT_REPORT_PATH` and `$NIGHT_REPO`.

## Operator + model labels (apply to every PR / issue this run opens)

| Label | When |
|-------|------|
| `operator:opencode` | Every agent PR |
| `operator:night-issue-prs` | Every agent PR (in addition to `operator:opencode`) |
| `model:${NIGHT_MODEL_ID}` | Every agent PR (for Work PRs, use the seat's actual running model slug — `model:muse-ember-1.1` on `work` seats, `model:deepseek-v4.1-flash` on `work-deepseek` seats; host-passed `work_model_id` first, else `$NIGHT_WORK_MODEL_ID` — never the host orchestrator's slug) |

`gh pr create --label operator:opencode --label operator:night-issue-prs --label model:<id>`.
Create labels if missing (`gh label create`).

## Free-model fallback chain (HARD — 2026-12-16)

A single unavailable `opencode-go` free model must not block the cycle
(observed: `muse-ember-1.1-free` dispatch failed, Phase 8 marked blocked;
that id was retired 2026-12-16 and `muse-spark-1.3-contributor` is deprecated
in favor of `muse-ember-1.1`).
Chain (overridable via `NIGHT_FREE_MODEL_CHAIN` csv):
`muse-ember-1.1 → beam-contributor → iceman-contributor-free → subq-savant-1.4-free#high → deepseek-v4.1-flash#high`.

For every `triage` / `preflight` / `reconcile` / `peer-pr-review` /
`erlang-review` / `cycle-verify` dispatch: on model-unavailable signals
(404 / model not found / unknown model / model disabled / provider
unavailable for the pinned model), re-dispatch the SAME agent pinned to the
next chain entry via `OPENCODE_CONFIG_CONTENT` agents-override
(`scripts/opencode-night-issue-prs.py:free_model_config_override`, plugin
`applyFreeModelFallback`). Retry up to chain exhaustion (max 3 retries);
record `executor: sub-agent:<name>@<model>` on fallback wins. `erlang-review`
never runs inline — it MUST retry down the chain. Never mark a phase
`failed (blocked)` after a single model miss.

## Hard bans

- `git push --force` (use `--force-with-lease` only after rebase).
- Removing an `in progress` label directly (`gh issue edit --remove-label`). Only `scripts/night-queue-claim.py release` / `release-unfinished` / `sweep-stale` remove it, and never another runner's live claim.
- Spawning Work for a queue row this cycle has not claimed.
- `--skipTests` / `-Dmaven.test.skip` in any Maven build gate.
- `--force-with-lease` to `main` or `night-issue-prs-main`.
- Direct push to `main` (PRs only).
- Skipping the Report-phase worktree cleanup sweep (HARD GATE — merged/closed PR worktrees must be removed in-run, not left for later).
- `rm -rf` on a worktree directory (always `git worktree remove [--force]` + `git worktree prune`).
- Approving your own review threads (always inline reply + `resolveReviewThread`).
- Approving or merging your own-model-only Work PRs (same `model:*`, no other operator) — except via the dual-model trigger (Erlang LGTM + recorded `codex` / `agy` `gemini-helium-low` fallback zero in-diff `[BLOCK]` findings + green checks; owner direction 2026-12-02). Never skip spawning Phase 8 `erlang-review` on open own-model PRs: `erlang-review` runs `codex` (`agy` fallback) to produce that dual-model evidence.
- Performing Erlang in the host or Peer agent's own voice (always spawn `erlang-review`). Work runs the Erlang CLI before opening a PR but must not self-APPROVE or self-merge.
- Skipping other-model merge because GitHub login equals the PR author.

## Cross-platform

This monorepo builds on Windows, Linux, macOS. Use NIO `Path` (the Java side
already does); in shell, prefer POSIX-portable patterns. Never hardcode `/` or
`\` in `Path(...)` calls. The plugin's `worktree_path` default uses `os.homedir()`
+ `path.join` — that handles separators correctly on each OS.

## On launch

Read `AGENTS.md` and `modules/ai-shared-develop/src/main/resources/skills/night-gates/SKILL.md` now. Then proceed phase by
phase, recording each transition in the report's phase status table. When you
finish the Report phase, run `python3 "${NIGHT_CYCLE_NOTIFY_SCRIPT:-scripts/night-cycle-notify.py}"` as the
very last action, then stop. If the cycle aborts early, write whatever report
is available and still run the notify script before stopping.
