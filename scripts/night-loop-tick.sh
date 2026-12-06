#!/bin/bash
# night-loop-tick.sh — poll entry for the unattended night-issue-prs loop.
#
# Invoked every 15 minutes (opencode automation `every`). Launches ONE
# detached iteration via night-loop-iteration.sh when ALL hold:
#   1. no live iteration lock (scratch/night-loop.lock with a live pid), and
#   2. the 15-minute post-finish cooldown has elapsed (scratch/night-loop.state).
#
# Exits 0 in every case (running / cooldown / launched / stale-lock-cleared)
# so the poller never reports failure. The iteration itself owns the lock and
# stamps the finish time; a crashed iteration leaves a dead pid, which the
# next tick treats as stale and clears.
#
# Unix-only (automation host). Env overrides:
#   NIGHT_WORKTREE_PATH      dedicated worktree (default below)
#   NIGHT_LOOP_COOLDOWN_SECS cooldown after finish (default 900)
#   NIGHT_LOOP_LOCK_GRACE_SECS secs a pid-less lock counts as starting, not stale (default 300)
set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKTREE="${NIGHT_WORKTREE_PATH:-$HOME/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs}"
COOLDOWN="${NIGHT_LOOP_COOLDOWN_SECS:-900}"
LOCK_GRACE="${NIGHT_LOOP_LOCK_GRACE_SECS:-300}"

# One stable coordination dir for lock/state/log, whatever the worktree
# is doing (P1 2026-12-06: resolving per worktree existence flip-flops
# across bootstrap — first tick locks the fallback, later ticks lock the
# new worktree scratch and miss the running iteration. A stable dir the
# launcher never relocates cannot be moved aside as "orphan").
# Keep this block in sync with night-loop-iteration.sh.
STATEDIR="${NIGHT_LOOP_STATE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/night-issue-prs}"
LOCK="$STATEDIR/night-loop.lock"
STATE="$STATEDIR/night-loop.state"
LOG="$STATEDIR/night-loop.log"
# Pre-migration drain (2026-12-06): locks used to live under the worktree
# scratch, so a tick from the old code may still own one. A live pid
# there blocks like a live pid here; a dead one is drained — nothing
# refreshes it anymore.
LEGACY_LOCK="$WORKTREE/scratch/night-loop.lock"

mkdir -p "$STATEDIR"

# Serialize concurrent ticks (P1 2026-12-06: two ticks inspecting the same
# stale lock could both remove it and each launch a cycle — the later
# atomic mkdir does not protect the preceding removal).
exec 9>"$STATEDIR/tick.flock" || { echo "night-loop-tick: cannot open tick flock — skip"; exit 0; }
flock -n 9 || { echo "night-loop-tick: another tick deciding — skip"; exit 0; }

PID=""
for CAND_LOCK in "$LOCK" "$LEGACY_LOCK"; do
    CAND_PID="$(cat "$CAND_LOCK/pid" 2>/dev/null || true)"
    CAND_PID="${CAND_PID%% *}"
    if [ -n "$CAND_PID" ] && kill -0 "$CAND_PID" 2>/dev/null; then
        PID="$CAND_PID"
        break
    fi
done
if [ -n "$PID" ]; then
    echo "night-loop-tick: iteration running (pid $PID) — skip"
    exit 0
fi
# Drain a dead legacy lock; only the stable lock is ever refreshed now.
[ -d "$LEGACY_LOCK" ] && rm -rf "$LEGACY_LOCK"

if [ -d "$LOCK" ]; then
    # No live pid here (the scan above already returned on one): either a
    # starting iteration that has not published its pid yet, or a crashed
    # owner. Never delete a lock that is still being published (P1
    # 2026-12-06: mkdir-then-pid race let a second tick clear the lock
    # and launch an overlapping cycle). Only a lock older than the grace
    # period with no live pid counts as stale.
    PID="$(cat "$LOCK/pid" 2>/dev/null || true)"
    PID="${PID%% *}"
    LOCK_MTIME="$(stat -c %Y "$LOCK" 2>/dev/null || echo 0)"
    case "$LOCK_MTIME" in ''|*[!0-9]*) LOCK_MTIME=0 ;; esac
    NOW0="$(date +%s)"
    if [ $((NOW0 - LOCK_MTIME)) -lt "$LOCK_GRACE" ]; then
        echo "night-loop-tick: lock starting (age $((NOW0 - LOCK_MTIME))s < ${LOCK_GRACE}s, no live pid) — skip"
        exit 0
    fi
    echo "night-loop-tick: clearing stale lock (pid ${PID:-none})"
    rm -rf "$LOCK"
fi

NOW="$(date +%s)"
LAST=0
[ -f "$STATE" ] && LAST="$(cat "$STATE" 2>/dev/null || echo 0)"
case "$LAST" in ''|*[!0-9]*) LAST=0 ;; esac
if [ $((NOW - LAST)) -lt "$COOLDOWN" ]; then
    echo "night-loop-tick: cooldown ($((NOW - LAST))s elapsed < ${COOLDOWN}s) — skip"
    exit 0
fi

# Wedge detection (2026-12-01): a live lock pid with no log growth for 3h is
# hung (observed: 8h parked on a foreground StartJetty exec while the cell
# was already healthy). Notify-only: page the owner, never auto-kill, never
# start a second cycle — the owner decides: kill the hung leaf (preserve
# seat work) or kill the iteration (release the lock).
if [ -n "${PID:-}" ] && kill -0 "$PID" 2>/dev/null && [ -f "$LOG" ]; then
    LOG_MTIME="$(stat -c %Y "$LOG" 2>/dev/null || echo "$NOW")"
    case "$LOG_MTIME" in ''|*[!0-9]*) LOG_MTIME="$NOW" ;; esac
    LOG_AGE=$((NOW - LOG_MTIME))
    if [ "$LOG_AGE" -gt 10800 ]; then
        echo "night-loop-tick: WEDGED? lock pid ${PID} live but log silent ${LOG_AGE}s — owner attention needed, not starting a cycle"
        exit 0
    fi
fi

mkdir "$LOCK" 2>/dev/null || { echo "night-loop-tick: lost lock race — skip"; exit 0; }
# Release the decision flock before launching: mkdir above is the atomic
# acquisition guard from here on, and an inherited flock fd would stay
# locked in the detached iteration for the whole run (P2 2026-12-06).
exec 9>&-
# Publish synchronously so a concurrent tick never sees an empty lock
# dir and mistakes this starting iteration for a stale one. The
# iteration overwrites this with its own pid on start; this tick's pid
# is dead by the time any later tick reads it, so only the grace check
# above can misread it — and that check skips instead of deleting.
echo "$$ $(date +%s)" > "$LOCK/pid"
setsid nohup "$REPO_ROOT/scripts/night-loop-iteration.sh" >>"$LOG" 2>&1 < /dev/null &
echo "night-loop-tick: launched iteration (setsid pid $!)"
exit 0
