#!/bin/bash
# night-loop-tick.sh — poll entry for the unattended night-issue-prs loop.
#
# Invoked every 15 minutes by the systemd user timer (templates:
# scripts/systemd/night-issue-prs-tick.{service,timer}); an OpenCode
# automation `every` shell action calling this script is the fallback
# driver. Run only ONE driver at a time — when switching, pause the
# other (an exited OpenCode serve silently stops its ticks; systemd
# does not). Launches ONE detached iteration via
# night-loop-iteration.sh when ALL hold:
#   1. no live iteration lock (scratch/night-loop.lock with a live pid), and
#   2. the 15-minute post-finish cooldown has elapsed (scratch/night-loop.state).
#
# A live lock whose owner shows no log growth for $NIGHT_LOOP_WEDGE_SECS
# (default 2h) is treated as wedged: the tick kills it (TERM, then KILL),
# stamps the cooldown itself, and exits — the next tick relaunches after
# cooldown. The iteration emits a heartbeat alive-line every few minutes so
# silence truly means stalled, not a healthy long phase.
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
#   NIGHT_LOOP_WEDGE_SECS secs a live iteration may go without log growth
#                          before it counts as wedged and is killed (default 7200)
set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKTREE="${NIGHT_WORKTREE_PATH:-$HOME/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs}"
COOLDOWN="${NIGHT_LOOP_COOLDOWN_SECS:-900}"
MAX_BACKOFF="${NIGHT_LOOP_MAX_BACKOFF_SECS:-14400}"
LOCK_GRACE="${NIGHT_LOOP_LOCK_GRACE_SECS:-300}"
WEDGE_SECS="${NIGHT_LOOP_WEDGE_SECS:-3600}"
MAX_CYCLE_SECS="${NIGHT_LOOP_MAX_CYCLE_SECS:-14400}"
case "$COOLDOWN" in ''|*[!0-9]*) COOLDOWN=900 ;; esac
case "$MAX_BACKOFF" in ''|*[!0-9]*) MAX_BACKOFF=14400 ;; esac
case "$LOCK_GRACE" in ''|*[!0-9]*) LOCK_GRACE=300 ;; esac
case "$WEDGE_SECS" in ''|*[!0-9]*|0) WEDGE_SECS=3600 ;; esac
case "$MAX_CYCLE_SECS" in ''|*[!0-9]*) MAX_CYCLE_SECS=14400 ;; esac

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
ACTIVE_LOCK=""
for CAND_LOCK in "$LOCK" "$LEGACY_LOCK"; do
    CAND_PID="$(cat "$CAND_LOCK/pid" 2>/dev/null || true)"
    CAND_PID="${CAND_PID%% *}"
    if [ -n "$CAND_PID" ] && kill -0 "$CAND_PID" 2>/dev/null; then
        PID="$CAND_PID"
        ACTIVE_LOCK="$CAND_LOCK"
        break
    fi
done
if [ -n "$PID" ]; then
    # Wedge + hard wall-clock detection:
    # 1) No log growth for $WEDGE_SECS (default 1h) means the iteration is hung.
    # 2) Total cycle age > $MAX_CYCLE_SECS (default 4h) caps runaway cycles.
    NOW_WEDGE="$(date +%s)"
    LOG_MTIME="$(stat -c %Y "$LOG" 2>/dev/null || echo "$NOW_WEDGE")"
    case "$LOG_MTIME" in ''|*[!0-9]*) LOG_MTIME="$NOW_WEDGE" ;; esac
    LOG_AGE=$((NOW_WEDGE - LOG_MTIME))
    PID_LINE="$(cat "$ACTIVE_LOCK/pid" 2>/dev/null || true)"
    STARTED_AT="${PID_LINE#* }"
    if [ "$STARTED_AT" = "$PID_LINE" ] || [ -z "$STARTED_AT" ]; then
        STARTED_AT="$(stat -c %Y "$ACTIVE_LOCK" 2>/dev/null || echo "$NOW_WEDGE")"
    fi
    case "$STARTED_AT" in ''|*[!0-9]*) STARTED_AT="$NOW_WEDGE" ;; esac
    CYCLE_AGE=$((NOW_WEDGE - STARTED_AT))
    KILL_REASON=""
    if [ "$MAX_CYCLE_SECS" -gt 0 ] && [ "$CYCLE_AGE" -gt "$MAX_CYCLE_SECS" ]; then
        KILL_REASON="MAX_CYCLE exceeded (${CYCLE_AGE}s > ${MAX_CYCLE_SECS}s)"
    elif [ "$LOG_AGE" -gt "$WEDGE_SECS" ]; then
        KILL_REASON="WEDGED lock pid $PID live but log silent ${LOG_AGE}s (> ${WEDGE_SECS}s)"
    else
        echo "night-loop-tick: iteration running (pid $PID, age ${CYCLE_AGE}s, log_age ${LOG_AGE}s) — skip"
        exit 0
    fi
    # Past the threshold: verify the pid is really our iteration
    # before signalling (guards against PID reuse by an unrelated process).
    CMDLINE="$(tr '\0' ' ' < "/proc/$PID/cmdline" 2>/dev/null || true)"
    case "$CMDLINE" in
        *night-loop-iteration*)
            echo "night-loop-tick: $KILL_REASON — TERM process group"
            kill -TERM -- "-$PID" 2>/dev/null || kill -TERM "$PID" 2>/dev/null || true
            for _i in 1 2 3 4 5 6 7 8 9 10; do
                kill -0 "$PID" 2>/dev/null || break
                sleep 1
            done
            if kill -0 "$PID" 2>/dev/null; then
                echo "night-loop-tick: pid $PID survived TERM — KILL process group"
                kill -KILL -- "-$PID" 2>/dev/null || kill -KILL "$PID" 2>/dev/null || true
                sleep 2
            fi
            if kill -0 "$PID" 2>/dev/null; then
                # Survivor: never clear the lock or launch a duplicate —
                # defer to the next tick.
                echo "night-loop-tick: wedged pid $PID still alive after KILL — defer"
                exit 0
            fi
            # The iteration trap stamps state on TERM but never on KILL, so
            # the tick stamps it uniformly: the next tick relaunches only
            # after cooldown. Only clear locks still pointing at the killed
            # pid (never a fresh owner).
            for CAND_LOCK in "$LOCK" "$LEGACY_LOCK"; do
                CUR="$(cat "$CAND_LOCK/pid" 2>/dev/null || true)"
                CUR="${CUR%% *}"
                if [ "$CUR" = "$PID" ]; then
                    rm -rf "$CAND_LOCK"
                fi
            done
            date +%s > "$STATE"
            echo "night-loop-tick: wedged iteration $PID killed, cooldown stamped — next tick relaunches"
            exit 0
            ;;
        *)
            if [ -z "$CMDLINE" ] && kill -0 "$PID" 2>/dev/null; then
                # Unverifiable (/proc hidden?): never signal a stranger.
                echo "night-loop-tick: pid $PID live but identity unverifiable — defer"
                exit 0
            fi
            # PID recycled by an unrelated process: the lock is stale, but
            # the stranger must not be signalled. Clear only locks pointing
            # at it, stamp cooldown, and let the next tick relaunch.
            echo "night-loop-tick: lock pid $PID is not night-loop-iteration (stale/PID-reuse) — clearing without signalling"
            for CAND_LOCK in "$LOCK" "$LEGACY_LOCK"; do
                CUR="$(cat "$CAND_LOCK/pid" 2>/dev/null || true)"
                CUR="${CUR%% *}"
                if [ "$CUR" = "$PID" ]; then
                    rm -rf "$CAND_LOCK"
                fi
            done
            date +%s > "$STATE"
            exit 0
            ;;
    esac
fi
# Drain a dead legacy lock (liveness-checked: never delete a live owner's
# lock — reachable now that the wedge path above can clear the stable lock
# while a different live pid owns the legacy one).
LEGACY_PID="$(cat "$LEGACY_LOCK/pid" 2>/dev/null || true)"
LEGACY_PID="${LEGACY_PID%% *}"
if [ -d "$LEGACY_LOCK" ]; then
    if [ -n "$LEGACY_PID" ] && kill -0 "$LEGACY_PID" 2>/dev/null; then
        echo "night-loop-tick: legacy lock owned by live pid $LEGACY_PID — keep"
    else
        rm -rf "$LEGACY_LOCK"
    fi
fi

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
ZERO_YIELD=0
[ -f "$STATEDIR/night-loop.zero-yield" ] && ZERO_YIELD="$(cat "$STATEDIR/night-loop.zero-yield" 2>/dev/null || echo 0)"
case "$ZERO_YIELD" in ''|*[!0-9]*) ZERO_YIELD=0 ;; esac
EFF_COOLDOWN="$COOLDOWN"
if [ "$ZERO_YIELD" -eq 1 ]; then
    EFF_COOLDOWN=3600
elif [ "$ZERO_YIELD" -eq 2 ]; then
    EFF_COOLDOWN=7200
elif [ "$ZERO_YIELD" -ge 3 ]; then
    EFF_COOLDOWN="$MAX_BACKOFF"
fi
if [ "$ZERO_YIELD" -gt 0 ] && [ -f "$STATEDIR/night-loop.last-tip" ]; then
    LAST_TIP="$(cat "$STATEDIR/night-loop.last-tip" 2>/dev/null || true)"
    REMOTE_TIP="$(git -C "$REPO_ROOT" ls-remote --heads origin main 2>/dev/null | awk '{print $1}')"
    if [ -n "$REMOTE_TIP" ] && [ -n "$LAST_TIP" ] && [ "$REMOTE_TIP" != "$LAST_TIP" ]; then
        echo "night-loop-tick: origin/main moved — resetting idle backoff"
        EFF_COOLDOWN="$COOLDOWN"
    fi
fi
if [ $((NOW - LAST)) -lt "$EFF_COOLDOWN" ]; then
    echo "night-loop-tick: cooldown ($((NOW - LAST))s elapsed < ${EFF_COOLDOWN}s, zero_yield=${ZERO_YIELD}) — skip"
    exit 0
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
