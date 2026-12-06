#!/bin/bash
# night-loop-iteration.sh — run ONE night-issue-prs cycle, then release the loop.
#
# Started detached by night-loop-tick.sh (setsid + nohup). Owns
# scratch/night-loop.lock for the whole run and stamps scratch/night-loop.state
# with the finish epoch on EVERY exit path (trap), so the next tick observes
# the 15-minute cooldown. Never launched directly unless you accept owning the
# single-cycle lock yourself.
#
# Unix-only (automation host). Env overrides:
#   NIGHT_WORKTREE_PATH   dedicated worktree (default below)
#   NIGHT_LOOP_MAX_ISSUES --max-issues for the cycle (default 12)
set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKTREE="${NIGHT_WORKTREE_PATH:-$HOME/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs}"
SCRATCH="$WORKTREE/scratch"
LOCK="$SCRATCH/night-loop.lock"
STATE="$SCRATCH/night-loop.state"
MAX_ISSUES="${NIGHT_LOOP_MAX_ISSUES:-12}"

mkdir -p "$LOCK"
echo $$ > "$LOCK/pid"

finish() {
    date +%s > "$STATE"
    rm -rf "$LOCK"
    echo "night-loop-iteration: finished (exit $1), cooldown stamped"
}
trap 'finish $?' EXIT

echo "night-loop-iteration: starting cycle (max-issues $MAX_ISSUES) at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 "$REPO_ROOT/scripts/opencode-night-issue-prs.py" --max-issues "$MAX_ISSUES"
