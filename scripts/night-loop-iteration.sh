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
#   NIGHT_LOOP_STATE_DIR  stable fallback for lock/state when the worktree
#                         is not yet a git work tree (default XDG cache)
#   NIGHT_LOOP_HEARTBEAT_SECS alive-line interval proving the iteration is
#                         not stalled (default 300)
set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKTREE="${NIGHT_WORKTREE_PATH:-$HOME/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs}"
# Same stable coordination dir as night-loop-tick.sh (keep in sync): the
# lock must never live under a path the launcher can relocate as an
# "orphan" mid-bootstrap.
STATEDIR="${NIGHT_LOOP_STATE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/night-issue-prs}"
LOCK="$STATEDIR/night-loop.lock"
STATE="$STATEDIR/night-loop.state"
MAX_ISSUES="${NIGHT_LOOP_MAX_ISSUES:-12}"

mkdir -p "$LOCK"
echo $$ > "$LOCK/pid"

# Heartbeat (2026-12-08): the host blocks silently on subagent turns, so
# log-silence alone cannot distinguish a healthy long phase from a hung one.
# Emit an alive line every $HEARTBEAT_SECS so the tick's wedge detector only
# fires when the iteration itself is truly stalled (no output at all).
HEARTBEAT_SECS="${NIGHT_LOOP_HEARTBEAT_SECS:-300}"
case "$HEARTBEAT_SECS" in ''|*[!0-9]*|0) HEARTBEAT_SECS=300 ;; esac
( while sleep "$HEARTBEAT_SECS"; do
    echo "night-loop-iteration: alive (pid $$) at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
done ) &
HEARTBEAT_PID="$!"

finish() {
    kill "$HEARTBEAT_PID" 2>/dev/null || true
    date +%s > "$STATE"
    rm -rf "$LOCK"
    echo "night-loop-iteration: finished (exit $1), cooldown stamped"
}
trap 'finish $?' EXIT

echo "night-loop-iteration: starting cycle (max-issues $MAX_ISSUES) at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 "$REPO_ROOT/scripts/opencode-night-issue-prs.py" --max-issues "$MAX_ISSUES"
