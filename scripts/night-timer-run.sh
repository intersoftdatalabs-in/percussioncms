#!/usr/bin/env bash
# Timer entry point for the opencode night-issue-prs workflow: one bounded
# cycle per invocation (default --max-issues 5). Safe to trigger every 2h via
# a systemd timer — flock on tmp/night-issue-prs.lock makes overlapping
# triggers (timer vs timer, timer vs manual) exit immediately instead of
# stacking.
# Usage: scripts/night-timer-run.sh [--max-issues N] [launcher args...]
# Env: MAX_ISSUES overrides the default; MAX_PARALLEL_WORK overrides the
# Work seat count (default 1 = sequential; 2 = pilot seats, each with a
# distinct PERC_QA_CELL_SUFFIX); MODEL overrides the pinned model (when
# empty, each agent uses its .opencode/agents/<name>.md frontmatter model);
# NIGHT_REPORT_PATH is stamped per run
# so consecutive cycles don't overwrite scratch/night-report.md.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LOCK_FILE="${LOCK_FILE:-${REPO_ROOT}/tmp/night-issue-prs.lock}"
MAX_ISSUES="${MAX_ISSUES:-5}"
MAX_PARALLEL_WORK="${MAX_PARALLEL_WORK:-1}"
# Optional model override; leave empty by default so agent frontmatter routes
# non-editing phases to Iceman Contributor (with Beam Contributor fallback) and
# fixing/Work seats alternating Muse Ember / DeepSeek (A/B split). Override with
# MODEL="<provider>/<model>#<variant>" (format of `opencode run --model`).
MODEL="${MODEL:-}"

mkdir -p "${REPO_ROOT}/tmp"

# Report dir: the dedicated worktree's scratch/ (same place the manual-cycle
# reports landed), so timer reports never pollute the primary checkout.
WORKTREE_DEFAULT="${HOME}/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs"

# NOTE: no "--" separator — older util-linux flock takes <file> <command>
# directly. The trailing "$@" is expanded once by this shell into separate
# words for the inner sh, whose "$@" is then the launcher's argument list.
exec flock -n "${LOCK_FILE}" sh -c '
  STAMP=$(date -u +%Y%m%dT%H%M%SZ)
  WORKTREE="${NIGHT_WORKTREE_PATH:-'"${WORKTREE_DEFAULT}"'}"
  export NIGHT_REPORT_PATH="${WORKTREE}/scratch/night-report-${STAMP}.md"
  cd "'"${REPO_ROOT}"'"
  if [ -n "'"${MODEL}"'" ]; then
    exec python3 scripts/opencode-night-issue-prs.py --max-issues "'"${MAX_ISSUES}"'" --max-parallel-work "'"${MAX_PARALLEL_WORK}"'" --model "'"${MODEL}"'" "$@"
  else
    exec python3 scripts/opencode-night-issue-prs.py --max-issues "'"${MAX_ISSUES}"'" --max-parallel-work "'"${MAX_PARALLEL_WORK}"'" "$@"
  fi
' sh "$@"
