---
name: night-backlog-audit
description: >-
  Audit and clean up night-issue-prs / OpenCode PRs, micro-slices, and zombie
  issues on intersoftdatalabs-in/percussioncms. Use when inspecting conflicting
  night PRs, reviewing slice sizing, scanning for thrashing verified_no_change
  loops, or consolidating backlog issues.
---

# Night Backlog Audit

Use this runbook when diagnosing or cleaning up `night-issue-prs` / OpenCode
PRs and issues on `intersoftdatalabs-in/percussioncms`.

## 1. Forge Auth & Repo Safety

- Verify read-only `gh auth status --no-refresh` matches `natechadwick-intsof`
  (per `AGENTS.local.md`; never run `gh auth switch` or print tokens).
  Read the **full** output (never pipe through `tail` or `head`), because
  multi-account output lists active `natechadwick-intsof` first and inactive
  accounts last. Note: `scripts/night-seed-worktree.py` skips existing files,
  so copy updated `AGENTS.local.md` directly into existing worktrees.
- Never modify `.opencode/**`, `.grok/**`, or `AGENTS.md` and commit without
  explicit human review/approval first (root `AGENTS.md` *Human review of agent
  rules* gate).

## 2. Conflicting PR Triage (Check for Superseded Duplicates First)

Before resolving merge conflicts on a `CONFLICTING` / `DIRTY` PR (especially
when **Auto-merge** is enabled):

1. Inspect PR metadata and check `origin/main` for recent commits touching the
   same files or closing the same issue:
   ```bash
   gh pr view <PR> --repo intersoftdatalabs-in/percussioncms \
     --json number,state,mergeable,mergeStateStatus,headRefName,files,closingIssuesReferences
   git merge-tree --write-tree --messages origin/main origin/<headRefName> || true
   gh issue view <ISSUE> --repo intersoftdatalabs-in/percussioncms \
     --json state,closedByPullRequestsReferences
   ```
2. If an earlier PR already merged the fix to `main` and closed the issue,
   **close the duplicate PR** (`gh pr close <PR> --delete-branch`) instead of
   resolving conflicts and triggering auto-merge.

## 3. Active-Lane Safety Check

Before consolidating, closing, or relabeling any issue, list active work so
live `night-lane-*` workers are not disrupted:

```bash
gh issue list --repo intersoftdatalabs-in/percussioncms \
  --label "in progress" --state open -L 30 --json number,title
gh pr list --repo intersoftdatalabs-in/percussioncms \
  --state open -L 30 --json number,title,headRefName,labels
```

Leave issues with active `in progress` claims or open PRs untouched unless
explicitly asked.

## 4. Scan for Zombie & Thrashing Issues

Find open issues bouncing between `night-claim`, `verified_no_change`, and
`dropped_by_triage`:

```bash
gh issue list --repo intersoftdatalabs-in/percussioncms --state open -L 100 \
  --json number,title,labels,comments --jq '
  .[]
  | {
      number,
      title,
      labels: (.labels | map(.name)),
      claims: ([.comments[].body | select(contains("night-claim:v1 action=claim"))] | length),
      vnc: ([.comments[].body | select(test("verified_no_change|already ships|already shipped"; "i"))] | length),
      dropped: ([.comments[].body | select(contains("dropped_by_triage"))] | length)
    }
  | select(.claims >= 2 or .vnc >= 1)
  | "#\(.number) claims=\(.claims) vnc=\(.vnc) drop=\(.dropped) [\(.labels | join(","))] \(.title)"
'
```

- **100% shipped on `main`** (`verified_no_change` + no open PR/gate): close with
  proof comment.
- **Externally / human-gated** (waiting on live DTS/RDBMS cell, upstream PR,
  or human UAT): add `blocked` label + gate comment naming the gate and owner;
  for repo issue/PR dependencies, include `Blocked-by: #<M>` and
  `<!-- night-blocked:v1 blocked_by=#<M> -->` so Phase 2 auto-unblocks once `#<M>`
  resolves. Check for stale dependency blocks with:
  `python3 scripts/night-unblock-resolved.py --repo intersoftdatalabs-in/percussioncms --dry-run`.
- **Completed umbrella**: close once all acceptance criteria are verified on
  `main` and zero open children/PRs remain.
- **Epic `## Planned children` hygiene**: when closing already-shipped child
  slices under an open epic, strike them through in the parent epic body's
  `## Planned children` list so `triage` does not re-file them on empty queues.

## 5. Verify Shipped Deletions in Git (Not Untracked Disk Leftovers)

Before assuming a module or file still exists in the product, check tracked git
state rather than directory listings (`node_modules/` and `target/` can linger
locally after a module is deleted):

```bash
git ls-files <path>
git grep -n -i "<symbol>" -- "*.java" "*.ts" "*.tsx" "*.js" "*.jsp" "*.xml" ":!docs/**" ":!product-docs/**"
```

Only `rm -rf <path>` after confirming `git ls-files <path>` is empty.

## 6. Audit Slice Sizing & Micro-PRs

```bash
gh pr list --repo intersoftdatalabs-in/percussioncms --label "operator:opencode" \
  --state all -L 30 \
  --json number,title,state,additions,deletions,changedFiles \
  --jq '.[] | "#\(.number) [\(.state)] \(.changedFiles)f +\(.additions)/-\(.deletions) \(.title)"'
```

Look for 1-screen/1-panel splits, single-file `paths.hardcoded_sep` / complexity
micro-PRs, and `3-slice` drift in `.opencode/agents/` or `.grok/workflows/`.

## 7. Filing Epics, Manual Refill & Cycle-Yield Diagnostics

- **Parent epics**: Label parent epic issues with `epic` **and** include
  `Epic:` in the title (`night-backlog-refill.py` and `night-decision-front.py`
  match both the `epic` label and `EPIC_TITLE_RE`). Label child slices with
  `backlog-refill`, prefix titles with `[<EPIC>] `, and include
  `Parent: #<EPIC>` in the body.
- **Manual refill semantics**: `scripts/night-backlog-refill.py --force`
  bypasses **cooldown only**, not the low-water mark (`above_low_water` exit).
  Pass `--low-water` above `actionable_count` (plus `--target`) to force a run.
  Note that refill audits all `specs/*/tasks.md` gaps — to guarantee 100%
  coverage of a new spec, file its parent epic and child issues explicitly.
- **Low cycle-yield diagnostics**: When OpenCode cycles pick up fewer issues
  than expected, check:
  1. `NIGHT_LOOP_MAX_ISSUES` default in `scripts/night-loop-iteration.sh`
     (expected `12`).
  2. `--max-per-parent` in `scripts/night-decision-front.py` (diversity-first
     round-robin, default `4`; `1` starves cycles when open slices cluster under
     a few parent epics).
  3. Recent cycle log summaries in `~/.cache/night-issue-prs/night-loop.log`.

## 7. Diagnosing Stalled Nightly Cycles

When no PRs have merged for several hours, inspect the host loop state and
worktree scratch artifacts before auditing GitHub:

- Loop logs & state: `~/.cache/night-issue-prs/night-loop.log`, `night-loop.state`, `night-loop.zero-yield`
- Latest cycle artifacts in `~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/scratch/`:
  `decision-front.json`, `triage.json`, `night-report.md`
