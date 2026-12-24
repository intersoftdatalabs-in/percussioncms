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
#   NIGHT_GH_AUTH_SWITCH  set 0 to skip the launcher gh-account pre-flight
#                         (default 1; models must never switch themselves)
#   NIGHT_GH_ACCOUNT      required active gh account, passed explicitly to
#                         both refill (--expected-gh-account) and the
#                         launcher (--gh-account); falls back to
#                         NIGHT_EXPECTED_GH_ACCOUNT, then the launcher
#                         default (natechadwick-intsof)
set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKTREE="${NIGHT_WORKTREE_PATH:-$HOME/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs}"
# Same stable coordination dir as night-loop-tick.sh (keep in sync): the
# lock must never live under a path the launcher can relocate as an
# "orphan" mid-bootstrap.
STATEDIR="${NIGHT_LOOP_STATE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/night-issue-prs}"
LOCK="$STATEDIR/night-loop.lock"
STATE="$STATEDIR/night-loop.state"
ZERO_YIELD_FILE="$STATEDIR/night-loop.zero-yield"
LAST_TIP_FILE="$STATEDIR/night-loop.last-tip"
MAX_ISSUES="${NIGHT_LOOP_MAX_ISSUES:-12}"
CYCLE_TIMEOUT_SECS="${NIGHT_CYCLE_TIMEOUT_SECS:-14400}"

mkdir -p "$LOCK"
echo "$$ $(date +%s)" > "$LOCK/pid"

# Heartbeat (2026-12-08, progress-gated 2026-12-14): the host blocks silently
# on subagent turns, so log-silence alone cannot distinguish a healthy long
# phase from a hung one. Emit an alive line ONLY when scratch/ in the host or
# a lane worktree has seen a file write within the last 2*HEARTBEAT_SECS;
# otherwise stay silent so night-loop-tick.sh's wedge detector fires.
HEARTBEAT_SECS="${NIGHT_LOOP_HEARTBEAT_SECS:-300}"
case "$HEARTBEAT_SECS" in ''|*[!0-9]*|0) HEARTBEAT_SECS=300 ;; esac
( while sleep "$HEARTBEAT_SECS"; do
    active=1
    if command -v python3 >/dev/null 2>&1; then
        active="$(python3 - "$WORKTREE" "$((HEARTBEAT_SECS * 2))" <<'PY' 2>/dev/null || echo 1
import pathlib, sys, time
wt = pathlib.Path(sys.argv[1])
window = float(sys.argv[2])
cutoff = time.time() - window
roots = [wt / "scratch"]
parent = wt.parent
if parent.is_dir():
    for lane in parent.glob("night-lane-*"):
        roots.append(lane / "scratch")
for r in roots:
    if not r.is_dir():
        continue
    for p in r.rglob("*"):
        try:
            if p.is_file() and p.stat().st_mtime >= cutoff:
                print(1)
                raise SystemExit(0)
        except OSError:
            pass
print(0)
PY
)"
    fi
    if [ "$active" = "1" ]; then
        echo "night-loop-iteration: alive (pid $$) at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    fi
done ) &
HEARTBEAT_PID="$!"

finish() {
    local rc="$1"
    kill "$HEARTBEAT_PID" 2>/dev/null || true
    date +%s > "$STATE"
    local productive="1"
    if [ "$rc" -eq 0 ] && command -v python3 >/dev/null 2>&1; then
        productive="$(python3 - "$WORKTREE/scratch" "$CYCLE_START" <<'PY' 2>/dev/null || echo 1
import json, pathlib, sys
scratch = pathlib.Path(sys.argv[1])
start = float(sys.argv[2])
if not scratch.is_dir():
    print(1)
    raise SystemExit(0)
for p in scratch.glob("work-*.json"):
    try:
        if p.stat().st_mtime >= start:
            d = json.loads(p.read_text(encoding="utf-8"))
            if d.get("status") == "pr_opened":
                print(1)
                raise SystemExit(0)
    except Exception:
        print(1)
        raise SystemExit(0)
report = scratch / "night-report.md"
if report.is_file() and report.stat().st_mtime >= start:
    text = report.read_text(encoding="utf-8", errors="ignore")
    if "Opened: none." in text and "No issues closed this run" in text:
        print(0)
        raise SystemExit(0)
print(1)
PY
)"
    fi
    if [ "$productive" = "0" ]; then
        local prev=0
        [ -f "$ZERO_YIELD_FILE" ] && prev="$(cat "$ZERO_YIELD_FILE" 2>/dev/null || echo 0)"
        case "$prev" in ''|*[!0-9]*) prev=0 ;; esac
        local next=$((prev + 1))
        echo "$next" > "$ZERO_YIELD_FILE"
        git -C "$REPO_ROOT" rev-parse origin/main 2>/dev/null > "$LAST_TIP_FILE" || true
        echo "night-loop-iteration: zero-yield cycle #$next recorded"
    else
        echo 0 > "$ZERO_YIELD_FILE"
    fi
    rm -rf "$LOCK"
    echo "night-loop-iteration: finished (exit $rc), cooldown stamped"
}
trap 'finish $?' EXIT

CYCLE_START="$(date +%s)"
echo "night-loop-iteration: starting cycle (max-issues $MAX_ISSUES) at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
# GitHub account pre-flight (launcher process, never the model): switch the
# active gh account to the required one before backlog refill or any cycle
# `gh` write can run under a flipped identity. Failure aborts this cycle
# fast (trap stamps cooldown); the next tick retries after cooldown with NO
# model run spent. NIGHT_GH_AUTH_SWITCH=0 opts out entirely.
GH_AUTH_SWITCH_ARG=""
if [ "${NIGHT_GH_AUTH_SWITCH:-1}" = "0" ]; then
    GH_AUTH_SWITCH_ARG="--no-gh-auth-switch"
fi
# One resolved account for the whole iteration: refill's env name
# (NIGHT_EXPECTED_GH_ACCOUNT) differs from the launcher's, so resolve here
# and pass explicitly to both — never let them disagree.
GH_ACCOUNT="${NIGHT_GH_ACCOUNT:-${NIGHT_EXPECTED_GH_ACCOUNT:-natechadwick-intsof}}"
# Intentional unquoted expansion: empty when switching is on, a single flag otherwise.
# shellcheck disable=SC2086
if ! python3 "$REPO_ROOT/scripts/opencode-night-issue-prs.py" --ensure-gh-account-only --gh-account "$GH_ACCOUNT" $GH_AUTH_SWITCH_ARG; then
    echo "night-loop-iteration: gh auth pre-flight failed — aborting cycle before refill/launch"
    exit 2
fi
if [ "${NIGHT_REFILL_ENABLED:-1}" = "1" ] && command -v python3 >/dev/null 2>&1; then
    python3 "$REPO_ROOT/scripts/night-backlog-refill.py" \
        --repo "${NIGHT_REPO:-intersoftdatalabs-in/percussioncms}" \
        --worktree "$WORKTREE" \
        --state-dir "$STATEDIR" \
        --expected-gh-account "$GH_ACCOUNT" \
        || echo "night-loop-iteration: backlog refill exited non-zero (non-fatal), continuing cycle"
fi
# Intentional unquoted expansion: carries --no-gh-auth-switch when opted out.
# shellcheck disable=SC2086
python3 "$REPO_ROOT/scripts/opencode-night-issue-prs.py" --gh-account "$GH_ACCOUNT" --max-issues "$MAX_ISSUES" --cycle-timeout-secs "$CYCLE_TIMEOUT_SECS" $GH_AUTH_SWITCH_ARG
